#include "game.hpp"

#include <algorithm>
#include <cmath>
#include <iostream>
#include <utility>

namespace longnight {
namespace {

using namespace std::chrono_literals;

constexpr std::size_t minPlayers = 2;
constexpr std::size_t maxPlayers = 4;
constexpr std::size_t maxRooms = 64;
constexpr auto resumeWindow = 60s;

bool validName(std::string_view name) {
    return name.size() <= 64 && name.find_first_not_of(' ') != std::string_view::npos &&
           std::none_of(name.begin(), name.end(), [](unsigned char ch) {
               return ch < 0x20 || ch == 0x7f;
           });
}

bool validRoomCode(std::string_view code) {
    return code.size() == 6 && code.find_first_not_of("0123456789") == std::string_view::npos;
}

constexpr std::string_view hexDigits = "0123456789abcdef";

bool validToken(std::string_view token) {
    return token.size() == 32 && token.find_first_not_of(hexDigits) == std::string_view::npos;
}

std::optional<Point> readDirection(const Json& command) {
    const auto* x = command.get<double>("dx");
    const auto* y = command.get<double>("dy");
    if (x == nullptr || y == nullptr || std::abs(*x) > 1 || std::abs(*y) > 1) return std::nullopt;
    return Point{*x, *y};
}

Json::Object envelope(std::string_view type, const std::string* requestId = nullptr) {
    Json::Object out{{"type", type}};
    if (requestId != nullptr) out.emplace("requestId", *requestId);
    return out;
}

} // namespace

Game::Game(std::filesystem::path configDir, SendText send)
    : configDir_(std::move(configDir)), send_(std::move(send)) {}

void Game::receive(int connection, std::string_view text, Clock::time_point now) {
    const auto command = parseJson(text);
    if (!command) {
        sendError(connection, nullptr, "INVALID_JSON", "Could not parse the JSON message.");
        return;
    }
    if (command->as<Json::Object>() == nullptr) {
        sendError(connection, nullptr, "INVALID_MESSAGE", "A message must be a JSON object.");
        return;
    }

    const auto* requestId = command->get<std::string>("requestId");
    if (command->find("requestId") != nullptr && (requestId == nullptr || requestId->size() > 64)) {
        sendError(connection, nullptr, "INVALID_MESSAGE", "requestId must be a string of up to 64 bytes.");
        return;
    }
    const auto* type = command->get<std::string>("type");
    if (type == nullptr || type->empty()) {
        sendError(connection, requestId, "INVALID_MESSAGE", "type must be a nonempty string.");
        return;
    }
    if (*type == "room.create" || *type == "room.join") {
        enterRoom(connection, *command, *type == "room.create", now, requestId);
        return;
    }
    if (*type == "room.resume") {
        resumeRoom(connection, *command, now, requestId);
        return;
    }
    if (*type != "room.leave" && *type != "player.selectClass" && *type != "match.start" &&
        *type != "player.move" && *type != "player.fire" && *type != "player.look" && *type != "player.interact" &&
        *type != "player.allocate" && *type != "player.useSkill") {
        sendError(connection, requestId, "UNKNOWN_TYPE", "Unknown message type.");
        return;
    }

    const auto membership = memberships_.find(connection);
    if (membership == memberships_.end()) {
        sendError(connection, requestId, "NOT_IN_ROOM", "Join a room first.");
        return;
    }
    Room& room = *membership->second;
    refresh(room, now);
    auto& member = *std::find_if(room.members.begin(), room.members.end(), [connection](const Member& entry) {
        return entry.connection == connection;
    });

    if (*type == "room.leave") {
        leaveRoom(room, member, requestId);
        return;
    }
    if (*type == "match.start") {
        startMatch(room, member, now, requestId);
        return;
    }
    if (*type == "player.selectClass") {
        if (room.phase != Phase::lobby) {
            sendError(connection, requestId, "WRONG_PHASE", "Class selection is only available in the lobby.");
            return;
        }
        const auto* classId = command->get<std::string>("classId");
        if (classId == nullptr || room.config->classes.find(*classId) == room.config->classes.end()) {
            sendError(connection, requestId, "INVALID_MESSAGE", "classId is absent from the room configuration.");
            return;
        }
        member.classId = *classId;
        broadcastRoom(room, connection, requestId);
        return;
    }
    if (room.phase != Phase::running) {
        sendError(connection, requestId, "WRONG_PHASE", "This input requires a running match.");
        return;
    }
    if (*type == "player.useSkill") {
        useSkill(room, member, *command, requestId);
        return;
    }
    if (*type == "player.allocate") {
        const auto* stat = command->get<std::string>("stat");
        const auto found = stat == nullptr ? statNames.end() : std::find(statNames.begin(), statNames.end(), *stat);
        if (requestId == nullptr || requestId->empty() || found == statNames.end()) {
            sendError(connection, requestId, "INVALID_MESSAGE",
                      "Allocation requires a nonempty requestId and a valid stat.");
            return;
        }

        Json::Object response;
        const auto outcome = room.match->allocate(member.id, static_cast<Stat>(found - statNames.begin()),
                                                  *requestId, response);
        switch (outcome) {
            case AllocationError::none:
                response.emplace("type", "player.allocated");
                response.emplace("requestId", *requestId);
                response.emplace("roomCode", room.code);
                sendJson(connection, std::move(response));
                return;
            case AllocationError::duplicate:
                sendError(connection, requestId, "DUPLICATE_ALLOCATION", "This allocation request was already applied.");
                return;
            case AllocationError::noPoints:
                sendError(connection, requestId, "NO_STAT_POINTS", "No stat points remain.");
                return;
            case AllocationError::capped:
                sendError(connection, requestId, "STAT_MAXED", "This stat is already at its maximum rank.");
                return;
            case AllocationError::unavailable:
                sendError(connection, requestId, "WRONG_PHASE", "Allocation requires a running match.");
                return;
        }
    }
    if (*type == "player.move") {
        if (const auto direction = readDirection(*command)) {
            room.match->move(member.id, *direction);
        } else {
            sendError(connection, requestId, "INVALID_MESSAGE", "dx and dy must be numbers in [-1, 1].");
        }
        return;
    }

    const auto* held = command->get<bool>("held");
    if (held == nullptr) {
        sendError(connection, requestId, "INVALID_MESSAGE", "held must be a boolean.");
        return;
    }
    if (*type == "player.interact") {
        room.match->interact(member.id, *held);
    } else {
        const auto direction = *held ? readDirection(*command) : std::optional<Point>(Point{});
        if (!direction || (*type == "player.look" && *held && magnitude(*direction) == 0)) {
            sendError(connection, requestId, "INVALID_MESSAGE", "Aim/observation requires a valid direction in [-1, 1].");
        } else if (*type == "player.look") {
            room.match->look(member.id, *held, *direction);
        } else {
            room.match->fire(member.id, *held, *direction);
        }
    }
}

void Game::useSkill(Room& room, const Member& member, const Json& command,
                    const std::string* requestId) {
    const auto* skillId = command.get<std::string>("skillId");
    if (requestId == nullptr || requestId->empty() || skillId == nullptr || skillId->empty()) {
        sendError(member.connection, requestId, "INVALID_MESSAGE", "Skill use needs a nonempty requestId and skillId.");
        return;
    }

    if (command.find("target") != nullptr) {
        sendError(member.connection, requestId, "INVALID_SKILL_TARGET", "This skill uses automatic targeting or the player's position.");
        return;
    }

    Json::Object response;
    const auto result = room.match->useSkill(member.id, *skillId, *requestId, response);
    switch (result) {
        case SkillError::none:
            response.emplace("type", "player.skillUsed");
            response.emplace("requestId", *requestId);
            response.emplace("roomCode", room.code);
            sendJson(member.connection, std::move(response));
            return;
        case SkillError::unavailable:
            sendError(member.connection, requestId, "WRONG_PHASE", "Skill use requires a connected player in a running match.");
            return;
        case SkillError::downed:
            sendError(member.connection, requestId, "PLAYER_DOWNED", "A downed player cannot use a skill.");
            return;
        case SkillError::notOwned:
            sendError(member.connection, requestId, "SKILL_NOT_AVAILABLE", "This player did not equip that active skill.");
            return;
        case SkillError::duplicate:
            sendError(member.connection, requestId, "DUPLICATE_SKILL_REQUEST", "This skill request was already applied.");
            return;
        case SkillError::cooldown:
            sendError(member.connection, requestId, "SKILL_COOLDOWN", "This active skill is on cooldown.");
            return;
        case SkillError::invalidTarget:
            sendError(member.connection, requestId, "INVALID_SKILL_TARGET", "This point cannot be targeted.");
            return;
        case SkillError::exhausted:
            sendError(member.connection, requestId, "SKILL_EXHAUSTED", "No uses of this skill remain for this match.");
            return;
        case SkillError::deployLimit:
            sendError(member.connection, requestId, "SKILL_DEPLOY_LIMIT", "This skill already has its limit of deployed objects.");
            return;
        case SkillError::voucherFull:
            sendError(member.connection, requestId, "TEAM_VOUCHER_FULL", "The team does not have enough space for this supply crate.");
            return;
        case SkillError::noHealTarget:
            sendError(member.connection, requestId, "NO_HEAL_TARGET", "No standing player needs healing in this area.");
            return;
    }
}

Game::Room* Game::findRoom(std::string_view code, Clock::time_point now) {
    const auto found = rooms_.find(code);
    if (found == rooms_.end()) return nullptr;
    Room& room = found->second;
    refresh(room, now);
    if (room.members.empty()) {
        rooms_.erase(found);
        return nullptr;
    }
    return &room;
}

void Game::enterRoom(int connection, const Json& command, bool create, Clock::time_point now,
                     const std::string* requestId) {
    if (memberships_.find(connection) != memberships_.end()) {
        sendError(connection, requestId, "ALREADY_IN_ROOM", "Leave your current room first.");
        return;
    }
    const auto* name = command.get<std::string>("name");
    if (name == nullptr || !validName(*name)) {
        sendError(connection, requestId, "INVALID_MESSAGE", "name must contain 1 to 64 bytes and a non-space character.");
        return;
    }

    Room* room;
    if (create) {
        if (rooms_.size() >= maxRooms) {
            sendError(connection, requestId, "ROOM_LIMIT", "The server has reached its room limit.");
            return;
        }
        std::shared_ptr<const Config> config;
        try {
            config = std::make_shared<const Config>(loadConfig(configDir_));
        } catch (const ConfigError& error) {
            std::cerr << "Configuration error in " << (configDir_ / error.file).string()
                      << " [" << error.field << "] " << error.what() << '\n';
            sendError(connection, requestId, "CONFIG_INVALID", error.what(), &error);
            return;
        }
        std::uniform_int_distribution<int> roomNumber(100000, 999999);
        std::string code;
        do {
            code = std::to_string(roomNumber(random_));
        } while (rooms_.find(code) != rooms_.end());
        room = &rooms_.try_emplace(code).first->second;
        room->code = std::move(code);
        room->config = std::move(config);
    } else {
        const auto* code = command.get<std::string>("roomCode");
        if (code == nullptr || !validRoomCode(*code)) {
            sendError(connection, requestId, "INVALID_MESSAGE", "roomCode must be a six-digit string.");
            return;
        }
        room = findRoom(*code, now);
        if (room == nullptr) {
            sendError(connection, requestId, "ROOM_NOT_FOUND", "Room does not exist.");
            return;
        }
        if (room->phase != Phase::lobby) {
            sendError(connection, requestId, "WRONG_PHASE", "This room has already started.");
            return;
        }
        if (room->members.size() >= maxPlayers) {
            sendError(connection, requestId, "ROOM_FULL", "This room already has four players.");
            return;
        }
    }

    Member member;
    member.connection = connection;
    member.id = "p" + std::to_string(nextPlayerId_++);
    member.name = *name;
    member.resumeToken = makeToken();
    room->members.push_back(std::move(member));
    memberships_.emplace(connection, room);
    ensureHost(*room);
    broadcastRoom(*room, connection, requestId);
}

void Game::resumeRoom(int connection, const Json& command, Clock::time_point now,
                      const std::string* requestId) {
    if (memberships_.find(connection) != memberships_.end()) {
        sendError(connection, requestId, "ALREADY_IN_ROOM", "Leave your current room first.");
        return;
    }
    const auto* code = command.get<std::string>("roomCode");
    const auto* token = command.get<std::string>("resumeToken");
    if (code == nullptr || !validRoomCode(*code) || token == nullptr || !validToken(*token)) {
        sendError(connection, requestId, "INVALID_MESSAGE", "Expected a six-digit roomCode and a resumeToken.");
        return;
    }
    Room* room = findRoom(*code, now);
    if (room != nullptr) {
        const auto member = std::find_if(room->members.begin(), room->members.end(), [token](const Member& value) {
            return value.resumeToken == *token;
        });
        if (member != room->members.end()) {
            if (member->connection >= 0) {
                sendError(connection, requestId, "SESSION_ACTIVE", "The original connection is still in the room.");
                return;
            }
            member->connection = connection;
            memberships_.emplace(connection, room);
            if (room->match) room->match->setConnected(member->id, true);
            ensureHost(*room);
            broadcastRoom(*room, connection, requestId);
            if (room->phase == Phase::running) {
                sendSnapshot(*room, "match.started", connection, nullptr, true);
            } else if (room->phase == Phase::ended) {
                sendSnapshot(*room, "match.ended", connection, nullptr, true);
            }
            return;
        }
    }
    sendError(connection, requestId, "RESUME_EXPIRED", "The session has expired or is no longer in this room.");
}

void Game::startMatch(Room& room, const Member& host, Clock::time_point now, const std::string* requestId) {
    if (room.phase != Phase::lobby) {
        sendError(host.connection, requestId, "WRONG_PHASE", "Only a lobby can start a match.");
        return;
    }
    if (room.hostId != host.id) {
        sendError(host.connection, requestId, "NOT_HOST", "Only the room host can start the match.");
        return;
    }
    if (room.members.size() < minPlayers) {
        sendError(host.connection, requestId, "NOT_ENOUGH_PLAYERS", "At least two players are required.");
        return;
    }
    if (std::any_of(room.members.begin(), room.members.end(), [](const Member& member) {
            return member.classId.empty();
        })) {
        sendError(host.connection, requestId, "CLASSES_REQUIRED", "Every player must select a class.");
        return;
    }

    std::vector<StartingPlayer> startingPlayers;
    const auto& district = room.config->levels.at(std::string(defaultLevelId)).district();
    const double spacing = room.members.size() == 4 ? district.fullRoomSpacing : district.spacing;
    Point seat = district.startCenter - Point{spacing * (room.members.size() - 1) / 2, 0};
    for (const auto& member : room.members) {
        startingPlayers.push_back({member.id, member.classId, seat, member.connection >= 0});
        seat.x += spacing;
    }
    room.match.emplace(room.config, startingPlayers);
    room.startedAt = now;
    room.phase = Phase::running;
    broadcastRoom(room);
    sendSnapshot(room, "match.started", host.connection, requestId);
}

void Game::leaveRoom(Room& room, const Member& member, const std::string* requestId) {
    const int connection = member.connection;
    const auto code = room.code;
    const auto id = member.id;
    removeMember(room, id);
    auto response = envelope("room.left", requestId);
    response.emplace("roomCode", code);
    sendJson(connection, std::move(response));

    if (room.members.empty()) {
        rooms_.erase(code);
    } else if (room.phase == Phase::running && room.match->ended()) {
        room.phase = Phase::ended;
        sendSnapshot(room, "match.ended");
        broadcastRoom(room);
    } else {
        broadcastRoom(room);
    }
}

void Game::disconnect(int connection, Clock::time_point now) {
    const auto membership = memberships_.find(connection);
    if (membership == memberships_.end()) return;
    Room& room = *membership->second;
    auto& member = *std::find_if(room.members.begin(), room.members.end(), [connection](const Member& item) {
        return item.connection == connection;
    });
    // Stop disconnected input before stepping the next simulation frame.
    memberships_.erase(membership);
    member.connection = -1;
    member.resumeDeadline = now + resumeWindow;
    if (room.match) room.match->setConnected(member.id, false);
    ensureHost(room);
    broadcastRoom(room);
}

void Game::ensureHost(Room& room) {
    const auto onlineHost = std::find_if(room.members.begin(), room.members.end(), [&room](const Member& member) {
        return member.connection >= 0 && member.id == room.hostId;
    });
    if (onlineHost != room.members.end()) return;
    const auto replacement = std::find_if(room.members.begin(), room.members.end(), [](const Member& member) {
        return member.connection >= 0;
    });
    room.hostId = replacement == room.members.end() ? std::string{} : replacement->id;
}

void Game::removeMember(Room& room, std::string_view playerId) {
    const auto found = std::find_if(room.members.begin(), room.members.end(), [playerId](const Member& member) {
        return member.id == playerId;
    });
    if (found == room.members.end()) return;
    if (found->connection >= 0) memberships_.erase(found->connection);
    if (room.match) room.match->removePlayer(playerId);
    room.members.erase(found);
    ensureHost(room);
}

void Game::refresh(Room& room, Clock::time_point now) {
    bool rosterChanged = false;
    for (;;) {
        const Member* expired = nullptr;
        for (const auto& member : room.members) {
            if (member.connection < 0 && member.resumeDeadline <= now &&
                (expired == nullptr || member.resumeDeadline < expired->resumeDeadline)) {
                expired = &member;
            }
        }
        if (expired == nullptr) break;
        advanceMatch(room, expired->resumeDeadline);
        const auto id = expired->id;
        removeMember(room, id);
        rosterChanged = true;
        if (room.members.empty()) return;
    }
    const auto previousPhase = room.phase;
    advanceMatch(room, now);
    if (rosterChanged && room.phase == previousPhase) broadcastRoom(room);
}

void Game::advanceMatch(Room& room, Clock::time_point now) {
    if (room.phase != Phase::running) return;
    const auto before = room.match->elapsedMs();
    const auto target = std::chrono::duration_cast<std::chrono::milliseconds>(now - room.startedAt).count();
    room.match->advanceTo(target);
    if (room.match->ended()) {
        room.phase = Phase::ended;
        sendSnapshot(room, "match.ended");
        broadcastRoom(room);
    } else if (room.match->elapsedMs() != before) {
        sendSnapshot(room, "match.state");
    }
}

void Game::update(Clock::time_point now) {
    for (auto it = rooms_.begin(); it != rooms_.end();) {
        refresh(it->second, now);
        if (it->second.members.empty()) it = rooms_.erase(it);
        else ++it;
    }
}

std::string Game::makeToken() {
    std::string token;
    token.reserve(32);
    for (int i = 0; i < 4; ++i) {
        const std::uint32_t value = entropy_();
        for (int shift = 28; shift >= 0; shift -= 4) token += hexDigits[(value >> shift) & 15];
    }
    return token;
}

std::string_view Game::phaseName(Phase phase) {
    switch (phase) {
        case Phase::lobby: return "lobby";
        case Phase::running: return "running";
        case Phase::ended: return "ended";
    }
    return {};
}

void Game::broadcastRoom(const Room& room, int requester, const std::string* requestId) const {
    Json::Array members;
    for (const auto& member : room.members) {
        members.emplace_back(Json::Object{
            {"playerId", member.id}, {"name", member.name},
            {"classId", member.classId.empty() ? Json{} : Json(member.classId)}, {"connected", member.connection >= 0},
        });
    }
    Json::Object common{{"type", "room.state"}, {"roomCode", room.code}, {"hostPlayerId", room.hostId},
                        {"phase", phaseName(room.phase)}, {"players", std::move(members)},
                        {"configVersion", room.config->version}, {"config", room.config->display}, {"levelId", defaultLevelId}};
    for (const auto& member : room.members) {
        if (member.connection < 0) continue;
        auto response = common;
        response.emplace("selfPlayerId", member.id);
        response.emplace("resumeToken", member.resumeToken);
        if (member.connection == requester && requestId != nullptr) response.emplace("requestId", *requestId);
        sendJson(member.connection, std::move(response));
    }
}

void Game::sendSnapshot(Room& room, std::string_view type, int requester,
                        const std::string* requestId, bool justRequester) {
    const bool hasRecipient = std::any_of(room.members.begin(), room.members.end(), [&](const Member& member) {
        return member.connection >= 0 && (!justRequester || member.connection == requester);
    });
    if (!hasRecipient) {
        if (!justRequester) room.match->clearEvents();
        return;
    }

    for (const auto& member : room.members) {
        if (member.connection < 0 || (justRequester && member.connection != requester)) continue;
        auto response = room.match->snapshot(!justRequester, member.id);
        response.emplace("type", type);
        response.emplace("roomCode", room.code);
        response.emplace("configVersion", room.config->version);
        if (type == "match.started" || justRequester) response.emplace("map", room.match->mapDisplay());
        if (member.connection == requester && requestId != nullptr) response.emplace("requestId", *requestId);
        sendJson(member.connection, std::move(response));
    }
    if (!justRequester) room.match->clearEvents();
}

void Game::sendError(int connection, const std::string* requestId, std::string_view code,
                     std::string_view message, const ConfigError* configError) const {
    auto error = envelope("error", requestId);
    error.emplace("code", code);
    error.emplace("message", message);
    if (configError != nullptr) {
        error.emplace("file", configError->file);
        error.emplace("field", configError->field);
    }
    sendJson(connection, std::move(error));
}

void Game::sendJson(int connection, Json::Object object) const {
    send_(connection, Json(std::move(object)).dump());
}

} // namespace longnight
