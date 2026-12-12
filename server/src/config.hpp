#pragma once

#include "district.hpp"

#include <array>

#include <filesystem>
#include <map>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace longnight {

struct HitscanShot { int damage, ammoCost; double range; int cooldownMs; };
struct MarkOnHit { int durationMs, bonusDamage; };
struct InterruptOnHit { int lockoutMs; };
struct SlowOnHit { int durationMs; double speedMultiplier; };
struct Pursue { double aggroRange; };
struct ChargeAttack {
    int damage, windupMs, recoveryMs;
    double triggerRange, length, speed, hitRadius;
};
struct MeleeSwing {
    int damage;
    double range;
    int windupMs, cooldownMs, doorHits;
    bool heavy;
};

struct SkillTiming { int cooldownMs, usesPerMatch = 0; };
struct FieldHeal { SkillTiming timing; double range; int amount; };
struct DeploySlowField { SkillTiming timing; double radius, speedMultiplier; int durationMs, maxActive; };
enum class SupportKind { ammo, supply };
struct DeployCrate {
    SkillTiming timing;
    SupportKind kind;
    double pickupRange;
    int amount, delayMs, durationMs, maxActive, teamVoucherCap;
};

using SkillEffect = std::variant<HitscanShot, MarkOnHit, InterruptOnHit, SlowOnHit, Pursue, MeleeSwing,
                                 ChargeAttack, FieldHeal, DeploySlowField, DeployCrate>;

const SkillTiming* supportTiming(const SkillEffect& effect);

struct ClassDefinition {
    int maxHp;
    double moveSpeed, visionRange;
    int startingAmmo;
    std::string shotId;
    std::vector<std::string> onHitIds, activeSkillIds;
};

struct Roam { double speed, radius; int turnMinMs, turnMaxMs; };

struct EnemyDefinition {
    int maxHp;
    double moveSpeed, hitRadius;
    int xpReward;
    std::string pursuitId, meleeId, chargeId;
    double aggroRange;
    std::optional<Roam> roam;
};

enum class Stat { firepower, vitality, mobility };

inline constexpr std::array<std::string_view, 3> statNames{"firepower", "vitality", "mobility"};

struct StatRule {
    int cap;
    double flatBonus, rateBonus;
};

struct ProgressionDefinition {
    std::vector<int> thresholds;
    int pointsPerLevel;
    std::array<StatRule, statNames.size()> stats;
};

struct SpawnGroup {
    std::string enemyId;
    Side side;
    int baseCount, extraPerPlayer;

    int count(int startingPlayers) const { return baseCount + (startingPlayers - 2) * extraPerPlayer; }
};

struct WaveBatch {
    int atMs;
    std::vector<SpawnGroup> groups;

    int count(int startingPlayers) const {
        int total = 0;
        for (const auto& group : groups) total += group.count(startingPlayers);
        return total;
    }
};

struct WaveDefinition {
    int startsAtMs, warningAtMs;
    std::vector<Side> sides;
    std::vector<WaveBatch> batches;
};

struct SearchDefinition {
    int durationMs, cooldownMs, amount;
    double range;
};

struct AmmoWaypoint {
    std::size_t supplyIndex;
    Side side;
    Point position;
};

struct PreplacedGroup {
    std::string enemyId;
    int baseCount, extraPerPlayer;
    std::vector<Point> points;

    int count(int players) const { return baseCount + (players - 2) * extraPerPlayer; }
};

struct SpawnRules {
    double minPlayerDistance, maxPlayerDistance, localRadius;
    int localAlivePerPlayer;
};

struct LevelDefinition {
    std::string id;
    int durationMs, maxAlivePerPlayer;
    std::vector<WaveBatch> wandering;
    std::vector<WaveDefinition> waves;
    ProgressionDefinition progression;
    std::array<SearchDefinition, baseSupplySites.size()> supplies;
    std::shared_ptr<const District> map;
    std::vector<PreplacedGroup> preplaced;
    std::optional<SpawnRules> spawnRules;
    std::optional<std::array<AmmoWaypoint, 2>> ammoRoute;

    const District& district() const { return map ? *map : legacyDistrict(); }
};

struct Config {
    std::string version;
    std::map<std::string, SkillEffect, std::less<>> skills;
    std::map<std::string, ClassDefinition, std::less<>> classes;
    std::map<std::string, EnemyDefinition, std::less<>> enemies;
    std::map<std::string, LevelDefinition, std::less<>> levels;
    std::map<std::string, std::shared_ptr<const District>, std::less<>> maps;
    Json display;
    int teamVoucherCap = 0;
};

inline constexpr int simulationStepMs = 50;
inline constexpr std::string_view defaultLevelId = "garage_night";
inline constexpr std::string_view commonEnemyId = "zombie_common";

class ConfigError : public std::runtime_error {
public:
    ConfigError(std::string file, std::string field, std::string message);

    const std::string file;
    const std::string field;
};

Config loadConfig(const std::filesystem::path& directory);

} // namespace longnight
