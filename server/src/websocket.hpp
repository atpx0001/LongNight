#pragma once

#include <chrono>
#include <cstdint>
#include <functional>
#include <string>
#include <string_view>

namespace longnight {

using Clock = std::chrono::steady_clock;

class WebSocket {
public:
    explicit WebSocket(int fd);
    ~WebSocket();
    WebSocket(const WebSocket&) = delete;
    WebSocket& operator=(const WebSocket&) = delete;

    using OnText = std::function<void(std::string_view)>;

    short pollEvents() const;
    bool disconnected() const;
    bool dead() const;
    void maintain(Clock::time_point now);
    void receive(const OnText& onText);
    void flush();
    void sendText(std::string_view text);
    void abort() { state_ = State::dead; }

private:
    enum class State { upgrading, open, closing, dead };

    std::size_t upgrade();
    std::size_t readFrame(std::string_view bytes, const OnText& onText);
    void handleFrame(unsigned opcode, bool final, std::string payload, const OnText& onText);
    void queueFrame(unsigned opcode, std::string_view payload);
    void finishWith(std::string_view bytes);
    void closeWith(std::uint16_t code);
    bool reserveOutput(std::size_t bytes);

    int fd_;
    State state_ = State::upgrading;
    Clock::time_point deadline_;
    bool awaitingPong_ = false;
    bool fragmented_ = false;
    std::string input_;
    std::string fragments_;
    std::string output_;
    std::size_t outputOffset_ = 0;
};

} // namespace longnight
