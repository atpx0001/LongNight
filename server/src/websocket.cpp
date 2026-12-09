#include "websocket.hpp"
#include "json.hpp"

#include <algorithm>
#include <array>
#include <cerrno>
#include <utility>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#if defined(__APPLE__)
#include <CommonCrypto/CommonDigest.h>
#else
#include <openssl/sha.h>
#endif

namespace longnight {
namespace {

using namespace std::chrono_literals;

constexpr std::size_t maxHeader = 8 * 1024;
constexpr std::size_t maxMessage = 8 * 1024;
constexpr std::size_t maxQueued = 512 * 1024;
constexpr auto upgradeTimeout = 5s;
constexpr auto closeTimeout = 5s;
constexpr auto pingInterval = 20s;
constexpr auto pongTimeout = 10s;
constexpr std::string_view pingPayload = "longnight";
constexpr std::string_view base64Digits =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

bool equalHeader(std::string_view value, std::string_view lower) {
    if (value.size() != lower.size()) return false;
    return std::equal(value.begin(), value.end(), lower.begin(), [](char a, char b) {
        return (a >= 'A' && a <= 'Z' ? a + ('a' - 'A') : a) == b;
    });
}

std::string_view trimHttp(std::string_view value) {
    const auto first = value.find_first_not_of(" \t");
    if (first == std::string_view::npos) return {};
    return value.substr(first, value.find_last_not_of(" \t") - first + 1);
}

bool hasToken(std::string_view value, std::string_view token) {
    for (;;) {
        const auto comma = value.find(',');
        if (equalHeader(trimHttp(value.substr(0, comma)), token)) return true;
        if (comma == std::string_view::npos) return false;
        value.remove_prefix(comma + 1);
    }
}

std::string_view readLine(std::string_view& request) {
    const auto end = request.find("\r\n");
    if (end == std::string_view::npos) {
        request = {};
        return {};
    }
    const auto line = request.substr(0, end);
    request.remove_prefix(end + 2);
    return line;
}

bool validKey(std::string_view key) {
    return key.size() == 24 && key.substr(22) == "==" &&
           key.substr(0, 22).find_first_not_of(base64Digits) == std::string_view::npos &&
           base64Digits.find(key[21]) % 16 == 0;
}

std::string_view upgradeKey(std::string_view request) {
    if (readLine(request) != "GET /ws HTTP/1.1") return {};
    bool connection = false, upgrade = false, host = false, version = false;
    std::string_view key;
    while (!request.empty()) {
        const auto line = readLine(request);
        const auto colon = line.find(':');
        if (colon == 0 || colon == std::string_view::npos || line.find_first_of(" \t") < colon) return {};
        const auto name = line.substr(0, colon);
        const auto value = trimHttp(line.substr(colon + 1));
        if (equalHeader(name, "connection")) {
            connection |= hasToken(value, "upgrade");
        } else if (equalHeader(name, "upgrade")) {
            upgrade |= hasToken(value, "websocket");
        } else if (equalHeader(name, "host")) {
            if (host || value.empty()) return {};
            host = true;
        } else if (equalHeader(name, "sec-websocket-version")) {
            if (version || value != "13") return {};
            version = true;
        } else if (equalHeader(name, "sec-websocket-key")) {
            if (!key.empty() || !validKey(value)) return {};
            key = value;
        }
    }
    return connection && upgrade && host && version ? key : std::string_view{};
}

std::string handshakeResponse(std::string_view key) {
    std::string input(key);
    input += "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    std::array<unsigned char, 20> digest{};
#if defined(__APPLE__)
    // The WebSocket upgrade requires SHA-1 for Sec-WebSocket-Accept.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    CC_SHA1(input.data(), static_cast<CC_LONG>(input.size()), digest.data());
#pragma clang diagnostic pop
#else
    SHA1(reinterpret_cast<const unsigned char*>(input.data()), input.size(), digest.data());
#endif

    std::string response = "HTTP/1.1 101 Switching Protocols\r\n"
                           "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ";
    for (std::size_t pos = 0; pos < digest.size(); pos += 3) {
        const auto a = digest[pos];
        const auto b = pos + 1 < digest.size() ? digest[pos + 1] : 0;
        const auto c = pos + 2 < digest.size() ? digest[pos + 2] : 0;
        response += base64Digits[a >> 2];
        response += base64Digits[((a & 3) << 4) | (b >> 4)];
        response += pos + 1 < digest.size() ? base64Digits[((b & 15) << 2) | (c >> 6)] : '=';
        response += pos + 2 < digest.size() ? base64Digits[c & 63] : '=';
    }
    response += "\r\n\r\n";
    return response;
}

unsigned byte(char ch) {
    return static_cast<unsigned char>(ch);
}

bool validCloseCode(unsigned code) {
    return (code >= 1000 && code <= 1014 && code != 1004 && code != 1005 && code != 1006) ||
           (code >= 3000 && code < 5000);
}

bool retryIo() {
    return errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK;
}

} // namespace

WebSocket::WebSocket(int fd) : fd_(fd), deadline_(Clock::now() + upgradeTimeout) {}

WebSocket::~WebSocket() {
    close(fd_);
}

short WebSocket::pollEvents() const {
    short events = disconnected() ? 0 : POLLIN;
    if (outputOffset_ < output_.size()) events |= POLLOUT;
    return events;
}

bool WebSocket::disconnected() const {
    return state_ == State::dead || state_ == State::closing;
}

bool WebSocket::dead() const {
    return state_ == State::dead;
}

void WebSocket::maintain(Clock::time_point now) {
    if (now < deadline_ || dead()) return;
    if (state_ != State::open || awaitingPong_) {
        abort();
        return;
    }
    queueFrame(9, pingPayload);
    awaitingPong_ = true;
    deadline_ = now + pongTimeout;
}

void WebSocket::receive(const OnText& onText) {
    if (disconnected()) return;
    std::array<char, 16 * 1024> buffer;
    const auto count = recv(fd_, buffer.data(), buffer.size(), 0);
    if (count < 0 && retryIo()) return;
    if (count <= 0) {
        abort();
        return;
    }
    input_.append(buffer.data(), static_cast<std::size_t>(count));

    auto used = state_ == State::upgrading ? upgrade() : 0;
    while (state_ == State::open && used < input_.size()) {
        const auto frameBytes = readFrame(std::string_view(input_).substr(used), onText);
        if (frameBytes == 0) break;
        used += frameBytes;
    }
    input_.erase(0, used);
}

void WebSocket::flush() {
    if (dead() || outputOffset_ == output_.size()) return;
    const auto count = send(fd_, output_.data() + outputOffset_, output_.size() - outputOffset_, 0);
    if (count < 0 && retryIo()) return;
    if (count <= 0) {
        abort();
        return;
    }
    outputOffset_ += static_cast<std::size_t>(count);
    if (outputOffset_ == output_.size()) {
        output_.clear();
        outputOffset_ = 0;
        if (state_ == State::closing) abort();
    }
}

void WebSocket::sendText(std::string_view text) {
    if (state_ == State::open) queueFrame(1, text);
}

std::size_t WebSocket::upgrade() {
    const auto end = input_.find("\r\n\r\n");
    if (end == std::string::npos && input_.size() < maxHeader) return 0;
    const auto key = end != std::string::npos && end + 4 <= maxHeader
        ? upgradeKey(std::string_view(input_).substr(0, end + 2)) : std::string_view{};
    if (key.empty()) {
        finishWith("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return input_.size();
    }
    output_ = handshakeResponse(key);
    state_ = State::open;
    deadline_ = Clock::now() + pingInterval;
    return end + 4;
}

std::size_t WebSocket::readFrame(std::string_view bytes, const OnText& onText) {
    if (bytes.size() < 2) return 0;
    const auto first = byte(bytes[0]);
    const auto second = byte(bytes[1]);
    const auto opcode = first & 15;
    const bool final = (first & 0x80) != 0;
    const bool control = (opcode & 8) != 0;
    const auto shortLength = second & 127;

    if ((first & 0x70) || !(second & 0x80) || (opcode > 2 && opcode < 8) || opcode > 10 ||
        (control && (!final || shortLength > 125))) {
        closeWith(1002);
        return 0;
    }

    std::size_t payloadOffset = 2;
    std::uint64_t length = shortLength;
    if (shortLength >= 126) {
        const auto extended = shortLength == 126 ? 2u : 8u;
        if (bytes.size() < 2 + extended) return 0;
        length = 0;
        for (unsigned i = 0; i < extended; ++i) length = (length << 8) | byte(bytes[2 + i]);
        if (length < 126 || (extended == 8 && (length <= 65535 || length >> 63))) {
            closeWith(1002);
            return 0;
        }
        payloadOffset += extended;
    }
    if (length > maxMessage || (!control && fragments_.size() + length > maxMessage)) {
        closeWith(1009);
        return 0;
    }

    const auto mask = payloadOffset;
    payloadOffset += 4;
    if (bytes.size() < payloadOffset + length) return 0;
    std::string payload(static_cast<std::size_t>(length), '\0');
    for (std::size_t i = 0; i < payload.size(); ++i) {
        payload[i] = static_cast<char>(byte(bytes[payloadOffset + i]) ^ byte(bytes[mask + i % 4]));
    }
    handleFrame(opcode, final, std::move(payload), onText);
    return payloadOffset + static_cast<std::size_t>(length);
}

void WebSocket::handleFrame(unsigned opcode, bool final, std::string payload, const OnText& onText) {
    if (opcode == 8) {
        if (payload.size() == 1 || (payload.size() >= 2 && !validCloseCode(byte(payload[0]) * 256 + byte(payload[1])))) {
            closeWith(1002);
        } else if (payload.size() >= 2 && !validUtf8(std::string_view(payload).substr(2))) {
            closeWith(1007);
        } else {
            queueFrame(8, payload);
            if (!dead()) {
                state_ = State::closing;
                deadline_ = Clock::now() + closeTimeout;
            }
        }
        return;
    }
    if (opcode == 9) {
        queueFrame(10, payload);
        return;
    }
    if (opcode == 10) {
        if (awaitingPong_ && payload == pingPayload) {
            awaitingPong_ = false;
            deadline_ = Clock::now() + pingInterval;
        }
        return;
    }
    if ((opcode == 0) != fragmented_) {
        closeWith(1002);
        return;
    }
    if (opcode == 2) {
        closeWith(1003);
        return;
    }
    if (fragmented_ || !final) {
        fragments_ += payload;
        fragmented_ = !final;
        if (!final) return;
        payload.swap(fragments_);
        fragments_.clear();
    }
    if (validUtf8(payload)) onText(payload);
    else closeWith(1007);
}

bool WebSocket::reserveOutput(std::size_t bytes) {
    if (output_.size() - outputOffset_ + bytes > maxQueued) {
        abort();
        return false;
    }
    if (outputOffset_ && output_.size() + bytes > maxQueued) {
        output_.erase(0, outputOffset_);
        outputOffset_ = 0;
    }
    return true;
}

void WebSocket::queueFrame(unsigned opcode, std::string_view payload) {
    const auto size = static_cast<std::uint64_t>(payload.size());
    const auto header = size < 126 ? 2 : size <= 65535 ? 4 : 10;
    if (!reserveOutput(payload.size() + header)) return;
    output_ += static_cast<char>(0x80 | opcode);
    if (header == 2) {
        output_ += static_cast<char>(size);
    } else {
        output_ += header == 4 ? 126 : 127;
        for (int shift = (header - 3) * 8; shift >= 0; shift -= 8) {
            output_ += static_cast<char>((size >> shift) & 255);
        }
    }
    output_.append(payload);
}

void WebSocket::finishWith(std::string_view bytes) {
    output_.append(bytes);
    state_ = State::closing;
    deadline_ = Clock::now() + closeTimeout;
}

void WebSocket::closeWith(std::uint16_t code) {
    const char payload[] = {static_cast<char>(code >> 8), static_cast<char>(code & 255)};
    queueFrame(8, std::string_view(payload, 2));
    if (!dead()) {
        state_ = State::closing;
        deadline_ = Clock::now() + closeTimeout;
    }
}

} // namespace longnight
