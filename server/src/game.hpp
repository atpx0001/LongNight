#pragma once

#include "match.hpp"

#include <chrono>
#include <cstdint>
#include <filesystem>
#include <functional>
#include <map>
#include <random>
#include <string>
#include <string_view>
#include <vector>

namespace longnight {

inline constexpr auto tickPeriod = std::chrono::milliseconds(simulationStepMs);

class Game {
public:
    using Clock = std::chrono::steady_clock;
    using SendText = std::function<void(int, std::string_view)>;

    Game(std::filesystem::path configDir, SendText send);

    void receive(int connection, std::string_view text, Clock::time_point now);
    void disconnect(int connection, Clock::time_point now = Clock::now());
    void update(Clock::time_point now);

private:
    enum class Phase { lobby, running, ended };

    struct Member {
        int connection = -1;
        std::string id, name, classId, resumeToken;
        Clock::time_point resumeDeadline;
    };

    struct Room {
        std::string code, hostId;
        Phase phase = Phase::lobby;
        std::vector<Member> members;
        std::shared_ptr<const Config> config;
        std::optional<Match> match;
        Clock::time_point startedAt;
    };

    void enterRoom(int connection, const Json& command, bool create, Clock::time_point now,
                   const std::string* requestId);
    void useSkill(Room& room, const Member& member, const Json& command, const std::string* requestId);
    void resumeRoom(int connection, const Json& command, Clock::time_point now,
                    const std::string* requestId);
    void startMatch(Room& room, const Member& host, Clock::time_point now, const std::string* requestId);
    void leaveRoom(Room& room, const Member& member, const std::string* requestId);

    Room* findRoom(std::string_view code, Clock::time_point now);
    void refresh(Room& room, Clock::time_point now);
    void advanceMatch(Room& room, Clock::time_point now);
    void removeMember(Room& room, std::string_view playerId);
    static void ensureHost(Room& room);
    std::string makeToken();

    void broadcastRoom(const Room& room, int requester = -1,
                       const std::string* requestId = nullptr) const;
    void sendSnapshot(Room& room, std::string_view type, int requester = -1,
                      const std::string* requestId = nullptr, bool justRequester = false);
    void sendError(int connection, const std::string* requestId, std::string_view code,
                   std::string_view message, const ConfigError* configError = nullptr) const;
    void sendJson(int connection, Json::Object object) const;

    static std::string_view phaseName(Phase phase);

    std::filesystem::path configDir_;
    SendText send_;
    std::map<std::string, Room, std::less<>> rooms_;
    std::map<int, Room*> memberships_;
    std::uint64_t nextPlayerId_ = 1;
    std::random_device entropy_;
    std::mt19937 random_{entropy_()};
};

} // namespace longnight
