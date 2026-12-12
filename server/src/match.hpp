#pragma once

#include "config.hpp"
#include "district.hpp"

#include <array>
#include <cstdint>
#include <deque>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <vector>

namespace longnight {

using Milliseconds = std::int64_t;

struct StartingPlayer {
    std::string id, classId;
    Point position;
    bool connected;
};

enum class AllocationError { none, duplicate, noPoints, capped, unavailable };
enum class SkillError {
    none, unavailable, downed, notOwned, duplicate, cooldown, invalidTarget,
    noHealTarget, exhausted, deployLimit, voucherFull,
};

class Match {
public:
    Match(std::shared_ptr<const Config> config, const std::vector<StartingPlayer>& startingPlayers);

    void move(std::string_view playerId, Point direction);
    void look(std::string_view playerId, bool held, Point direction);
    void fire(std::string_view playerId, bool held, Point direction);
    void interact(std::string_view playerId, bool held);
    AllocationError allocate(std::string_view playerId, Stat stat, const std::string& requestId,
                             Json::Object& response);
    SkillError useSkill(std::string_view playerId, const std::string& skillId,
                        const std::string& requestId, Json::Object& response);
    void setConnected(std::string_view playerId, bool connected);
    void removePlayer(std::string_view playerId);
    void advanceTo(Milliseconds targetMs);
    void spawnEnemy(std::string_view kindId, Side entry, Point position, int waveIndex = -1);

    Milliseconds elapsedMs() const { return elapsedMs_; }
    bool ended() const { return !resultReason_.empty(); }
    Json::Object snapshot(bool includeEvents, std::string_view viewerId = {}) const;
    const Json& mapDisplay() const { return district_.display(); }
    void clearEvents() { events_.clear(); deadEnemyPositions_.clear(); }

private:
    struct Rescue {
        std::string targetId;
        Milliseconds startedAt;
    };

    struct Search {
        std::size_t index;
        Milliseconds startedAt;
        bool useVoucher;
    };

    struct ActiveSkillUse {
        Milliseconds readyAt = 0;
        std::optional<int> usesRemaining;
    };

    struct Player {
        std::string id, classId;
        const ClassDefinition* definition = nullptr;
        Point position;
        int hp = 0, ammo = 0;
        bool connected = false, hurt = false, interactPressed = false, interactDown = false;
        Point direction, aim, lookDirection, facing{1, 0};
        Milliseconds moveUntil = -1, fireUntil = -1, interactUntil = -1, lookUntil = -1;
        Milliseconds shootAfter = 0, dryNoticeAfter = 0, interactPressedAt = 0;
        std::optional<Rescue> rescue;
        std::optional<Search> search;
        std::int64_t xp = 0;
        int level = 1, unspentPoints = 0, kills = 0;
        std::array<int, statNames.size()> stats{};
        std::set<std::string, std::less<>> spentRequests, castRequests;
        std::vector<ActiveSkillUse> activeSkillUses;
    };

    struct Swing {
        std::string playerId;
        bool door;
        Milliseconds startedAt, resolvesAt;
    };

    struct Charge {
        std::string targetId;
        Point from, to, direction;
        Milliseconds startedAt, endsAt;
        bool active = false;
        std::set<std::string, std::less<>> hitPlayers;
    };

    enum class EnemySource { preplaced, wandering, wave };

    struct Enemy {
        std::string id, kindId, targetId, markedBy;
        const EnemyDefinition* definition = nullptr;
        Point position, waypoint, home, roamDirection;
        EnemySource source = EnemySource::wandering;
        Side entry = Side::west;
        int hp = 0, bonusDamage = 0, waveIndex = -1;
        Milliseconds markedUntil = 0, slowedUntil = 0, swingAfter = 0, chargeAfter = 0, replanAt = 0;
        Milliseconds roamElapsed = 0, roamTurnAt = 0;
        std::uint64_t randomState = 0;
        double slowMultiplier = 1;
        bool plannedWithClosedDoor = true;
        std::optional<Swing> swing;
        std::optional<Charge> charge;
    };

    struct Field {
        std::string id, ownerId, skillId;
        Point position;
        double radius, speedMultiplier;
        Milliseconds expiresAt;
    };

    struct SupportObject {
        std::string id, ownerId, skillId;
        SupportKind kind;
        Point position;
        double pickupRange;
        int amount;
        Milliseconds availableAt, expiresAt;
        std::optional<Milliseconds> claimedAt;
        std::string claimedBy;
    };

    struct Slowdown { double multiplier; Milliseconds until; };

    Player* getPlayer(std::string_view id);
    const Player* getPlayer(std::string_view id) const;
    const Player* nearestDowned(const Player& helper) const;
    std::optional<std::size_t> nearestSupply(const Player& player) const;
    static void clearInput(Player& player);
    const Player* healTarget(const Player& caster, const FieldHeal& skill) const;
    SkillError checkSupportEffect(const Player& player, std::string_view skillId, const SkillEffect& effect) const;
    bool voucherRoomFor(int amount) const;
    bool canClaimSupport(const SupportObject& support) const;
    Json::Array activeSkills(const Player& player) const;
    Json::Array fieldSnapshots(const Player* viewer) const;
    Json::Array supportSnapshots(const Player* viewer) const;
    std::optional<std::size_t> nearestSupport(const Player& player, Milliseconds pressedAt) const;
    void claimSupport(Player& player, std::size_t index);
    void updateSupportObjects();
    Slowdown effectiveSlowdown(const Enemy& enemy) const;

    int maxHp(const Player& player) const;
    double moveSpeed(const Player& player) const;
    int damage(const Player& player, const HitscanShot& weapon) const;
    Json progression(const Player& player) const;
    void awardKill(Player& killer, const Enemy& enemy);
    double boosted(double base, const Player& player, Stat stat) const;

    void step();
    void spawnScheduledEnemies();
    Enemy makeEnemy(std::string_view kindId, Side entry, Point position, EnemySource source, int waveIndex = -1);
    const Player* nearestStanding(Point position, double range, bool onlineOnly) const;
    void initPreplaced();
    void updateDormant(bool advancePatrol);
    void roam(Enemy& enemy);
    void recordPressure();
    std::optional<Point> reinforcementPoint(Side side, const std::vector<Point>& reserved) const;
    using Cell = std::pair<int, int>;
    Cell cellAt(Point position) const;
    std::vector<Cell> dormantCells(Point position, double range) const;
    std::vector<Cell> viewCells(const Player* viewer) const;
    bool seenOnScreen(Point position) const;
    bool canSee(const Player& viewer, Point position) const;
    bool canSeePlayer(const Player* viewer, std::string_view playerId) const;
    bool canSeeDoor(const Player& viewer) const;
    Json enemySnapshot(const Enemy& enemy, bool active, const Player* viewer) const;
    Json::Array visibleEvents(const Player& viewer, const std::set<std::string_view>& visibleEnemyIds) const;
    void updatePlayerMovement();
    void fireShots();
    void shoot(Player& player, const HitscanShot& weapon);
    void applyOnHit(const Player& player, Enemy& enemy);
    void updateEnemies();
    void resolveSwing(Enemy& enemy, const MeleeSwing& skill);
    bool startCharge(Enemy& enemy, const Player& target, const ChargeAttack& skill);
    void advanceCharge(Enemy& enemy, const ChargeAttack& skill);
    void hurtPlayer(Player& target, const Enemy& enemy, std::string_view attackKind, int amount);
    bool reaches(Point from, Point target, double range, bool closed) const;
    bool reachesDoor(Point from, double range) const;

    void updateInteractions();
    bool supplyActive(std::size_t index) const;
    bool canUseSupply(const Player& player, std::size_t index) const;
    void startSearch(Player& player, std::size_t index);
    void cancelSearch(Player& player, std::string_view reason);
    void advanceSearch(Player& player);
    void useSupply(Player& player, std::size_t index, bool useVoucher);
    void checkResult();

    bool doorClosed() const { return doorHitsRemaining_ > 0; }

    std::shared_ptr<const Config> config_;
    const LevelDefinition& level_;
    const District& district_;
    std::vector<Player> players_;
    std::vector<Enemy> enemies_;
    std::map<Cell, std::vector<Enemy>> dormant_;
    std::map<std::string, Point, std::less<>> deadEnemyPositions_;
    double maxRoamRadius_ = 0, maxAlertRange_ = 0, maxHitRadius_ = 0;
    int reinforcementAlive_ = 0;
    std::set<std::string, std::less<>> nearEnemyIds_;
    std::optional<Milliseconds> firstNearbyAtMs_;
    Milliseconds nearbyEmptyMs_ = 0, longestNearbyEmptyMs_ = 0, currentNearbyEmptyMs_ = 0, noActiveEnemiesMs_ = 0;
    std::vector<Field> fields_;
    std::vector<SupportObject> supports_;
    Json::Array events_, departed_;
    std::array<Milliseconds, baseSupplySites.size()> supplyAvailableAt_{};
    std::array<bool, baseSupplySites.size()> voucherUsedInCooldown_{};
    std::size_t ammoRouteIndex_ = 0;
    struct WaveState { std::size_t nextBatch = 0; int planned = 0, spawned = 0, enqueued = 0, spawnedBatches = 0; };
    struct PendingBatch { const WaveBatch* batch; int waveIndex; };
    std::vector<WaveState> waveState_;
    std::deque<PendingBatch> pendingBatches_;
    Milliseconds elapsedMs_ = 0, deltaMs_ = simulationStepMs;
    std::size_t nextWandering_ = 0;
    std::uint64_t tick_ = 0;
    int startingPlayers_;
    int wanderingPlanned_ = 0, wanderingSpawned_ = 0, doorHitsRemaining_ = 3, teamKills_ = 0;
    int searchesCompleted_ = 0, teamSupplyVouchers_ = 0;
    std::uint64_t nextEnemyId_ = 1, nextSupportId_ = 1;
    std::string_view resultReason_;
};

} // namespace longnight
