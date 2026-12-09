#include "game.hpp"
#include "websocket.hpp"

#include <algorithm>
#include <cerrno>
#include <charconv>
#include <csignal>
#include <cstdint>
#include <filesystem>
#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <vector>

#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

namespace longnight {
namespace {

using namespace std::chrono_literals;

constexpr std::size_t maxConnections = 128;
constexpr int acceptBatch = 16;

volatile std::sig_atomic_t stopping = 0;

void stop(int) {
    stopping = 1;
}

struct Options {
    std::string address = "127.0.0.1";
    std::uint16_t port = 8765;
    std::filesystem::path configDir = LONGNIGHT_DEFAULT_CONFIG_DIR;
    bool help = false;
};

class SocketFd {
public:
    explicit SocketFd(int fd) : fd_(fd) {}
    ~SocketFd() {
        if (fd_ >= 0) {
            close(fd_);
        }
    }
    SocketFd(const SocketFd&) = delete;
    SocketFd& operator=(const SocketFd&) = delete;

    int get() const { return fd_; }
    int release() {
        const int fd = fd_;
        fd_ = -1;
        return fd;
    }

private:
    int fd_;
};

Options parseOptions(int argc, char** argv) {
    Options options;
    for (int i = 1; i < argc; ++i) {
        const std::string_view option = argv[i];
        if (option == "--help") {
            options.help = true;
            return options;
        }
        if ((option != "--bind" && option != "--port" && option != "--config-dir") || i + 1 == argc) {
            throw std::invalid_argument("Expected --bind IPv4, --port PORT, --config-dir PATH, or --help.");
        }
        const std::string_view value = argv[++i];
        if (option == "--bind") {
            options.address = value;
        } else if (option == "--config-dir") {
            options.configDir = std::string(value);
        } else {
            unsigned int port = 0;
            const auto end = value.data() + value.size();
            const auto parsed = std::from_chars(value.data(), end, port);
            if (parsed.ec != std::errc{} || parsed.ptr != end || port < 1 || port > 65535) {
                throw std::invalid_argument("--port must be an integer from 1 through 65535.");
            }
            options.port = static_cast<std::uint16_t>(port);
        }
    }
    return options;
}

[[noreturn]] void failSystemCall(const char* operation) {
    throw std::system_error(errno, std::generic_category(), operation);
}

bool prepareFd(int fd) {
    const auto flags = fcntl(fd, F_GETFL, 0);
    return flags >= 0 && fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0 &&
           fcntl(fd, F_SETFD, FD_CLOEXEC) == 0;
}

int openListener(const Options& options) {
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_port = htons(options.port);
    if (inet_pton(AF_INET, options.address.c_str(), &address.sin_addr) != 1) {
        throw std::invalid_argument("--bind requires an IPv4 address.");
    }

    SocketFd fd(socket(AF_INET, SOCK_STREAM, 0));
    if (fd.get() < 0) {
        failSystemCall("socket");
    }
    const int enabled = 1;
    if (setsockopt(fd.get(), SOL_SOCKET, SO_REUSEADDR, &enabled, sizeof(enabled)) < 0) {
        failSystemCall("setsockopt SO_REUSEADDR");
    }
    if (!prepareFd(fd.get())) {
        failSystemCall("prepare listener");
    }
    if (bind(fd.get(), reinterpret_cast<const sockaddr*>(&address), sizeof(address)) < 0) {
        failSystemCall("bind");
    }
    if (listen(fd.get(), static_cast<int>(maxConnections)) < 0) {
        failSystemCall("listen");
    }
    return fd.release();
}

void acceptConnections(int listener, std::map<int, WebSocket>& sockets) {
    for (int i = 0; i < acceptBatch; ++i) {
        SocketFd fd(accept(listener, nullptr, nullptr));
        if (fd.get() < 0) {
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                return;
            }
            if (errno == EINTR || errno == ECONNABORTED) {
                continue;
            }
            failSystemCall("accept");
        }
        if (sockets.size() >= maxConnections || !prepareFd(fd.get())) {
            continue;
        }
        const int enabled = 1;
        if (setsockopt(fd.get(), IPPROTO_TCP, TCP_NODELAY, &enabled, sizeof(enabled)) < 0) {
            continue;
        }
        sockets.try_emplace(fd.get(), fd.get());
        fd.release();
    }
}

void run(const Options& options) {
    const SocketFd listener(openListener(options));
    std::map<int, WebSocket> sockets;
    Game game(std::filesystem::absolute(options.configDir).lexically_normal(), [&sockets](int connection, std::string_view text) {
        const auto found = sockets.find(connection);
        if (found != sockets.end()) {
            found->second.sendText(text);
        }
    });
    std::vector<pollfd> events;
    events.reserve(maxConnections + 1);
    auto nextTick = Clock::now() + tickPeriod;
    std::cout << "LongNight listening on ws://" << options.address << ':' << options.port
              << "/ws" << std::endl;

    while (!stopping) {
        events.clear();
        events.push_back({listener.get(), POLLIN, 0});
        for (const auto& [fd, socket] : sockets) {
            events.push_back({fd, socket.pollEvents(), 0});
        }

        const auto wait = std::max(0ms, std::chrono::ceil<std::chrono::milliseconds>(nextTick - Clock::now()));
        if (poll(events.data(), events.size(), static_cast<int>(wait.count())) < 0) {
            if (errno == EINTR) {
                continue;
            }
            failSystemCall("poll");
        }

        for (auto it = events.begin() + 1; it != events.end(); ++it) {
            if (it->revents == 0) {
                continue;
            }
            auto& socket = sockets.at(it->fd);
            if (it->revents & (POLLERR | POLLHUP | POLLNVAL)) {
                socket.abort();
                game.disconnect(it->fd);
                continue;
            }
            if (it->revents & POLLIN) {
                socket.receive([&game, connection = it->fd](std::string_view text) {
                    game.receive(connection, text, Clock::now());
                });
            }
            if (it->revents & POLLOUT) {
                socket.flush();
            }
            if (socket.disconnected()) {
                game.disconnect(it->fd);
            }
        }
        if (events.front().revents & POLLIN) {
            acceptConnections(listener.get(), sockets);
        } else if (events.front().revents != 0) {
            throw std::runtime_error("Listener stopped accepting connections.");
        }

        const auto now = Clock::now();
        const bool shouldTick = now >= nextTick;
        for (auto it = sockets.begin(); it != sockets.end();) {
            auto& socket = it->second;
            if (shouldTick) {
                socket.maintain(now);
            }
            if (socket.disconnected()) {
                game.disconnect(it->first);
            }
            if (socket.dead()) {
                it = sockets.erase(it);
            } else {
                ++it;
            }
        }

        if (shouldTick) {
            game.update(now);
            nextTick += tickPeriod * ((now - nextTick) / tickPeriod + 1);
        }
    }
}

} // namespace
} // namespace longnight

int main(int argc, char** argv) {
    try {
        const auto options = longnight::parseOptions(argc, argv);
        if (options.help) {
            std::cout << "longnight-server [--bind IPv4] [--port PORT] [--config-dir PATH]\n";
            return 0;
        }
        std::signal(SIGPIPE, SIG_IGN);
        std::signal(SIGINT, longnight::stop);
        std::signal(SIGTERM, longnight::stop);
        longnight::run(options);
    } catch (const std::exception& error) {
        std::cerr << "LongNight server error: " << error.what() << '\n';
        return 1;
    }
}
