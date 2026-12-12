#include "config.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <limits>
#include <set>
#include <utility>

#if defined(__APPLE__)
#include <CommonCrypto/CommonDigest.h>
#else
#include <openssl/sha.h>
#endif

namespace longnight {
namespace {

namespace fs = std::filesystem;
constexpr std::size_t maxFileBytes = 64 * 1024;
constexpr std::size_t maxCatalogBytes = 192 * 1024;

bool lowercase(char ch) { return ch >= 'a' && ch <= 'z'; }

bool validId(std::string_view id, bool allowHyphen = false) {
    return !id.empty() && lowercase(id.front()) &&
           std::all_of(id.begin(), id.end(), [allowHyphen](char ch) {
               return lowercase(ch) || (ch >= '0' && ch <= '9') || ch == '_' || (allowHyphen && ch == '-');
           });
}

struct Definition {
    std::string path, id;
    Json json;

    [[noreturn]] void invalid(std::string field, std::string message) const {
        throw ConfigError(path, std::move(field), std::move(message));
    }

    const std::string& text(std::string_view field) const {
        const auto* value = json.get<std::string>(field);
        if (value == nullptr || value->find_first_not_of(" \t\n\r") == std::string::npos) {
            invalid(std::string(field), "Expected nonempty text.");
        }
        return *value;
    }

    std::vector<std::string> skillIds() const {
        const auto* items = json.get<Json::Array>("skillIds");
        if (items == nullptr || items->empty()) {
            invalid("skillIds", "Expected a nonempty list of skill IDs.");
        }
        std::set<std::string> unique;
        std::vector<std::string> ids;
        for (const auto& item : *items) {
            const auto field = "skillIds[" + std::to_string(ids.size()) + ']';
            const auto* id = item.as<std::string>();
            if (id == nullptr || !validId(*id)) invalid(field, "Expected a valid skill ID.");
            if (!unique.insert(*id).second) invalid(field, "Duplicate skill ID '" + *id + "'.");
            ids.push_back(*id);
        }
        return ids;
    }
};

struct Numbers {
    const Definition& definition;
    const Json& object;
    std::string prefix;

    double nonnegative(std::string_view name) const {
        const auto* value = object.get<double>(name);
        if (value == nullptr || *value < 0) {
            definition.invalid(prefix + std::string(name), "Expected a finite nonnegative number.");
        }
        return *value;
    }

    double positive(std::string_view name) const {
        const auto* result = object.get<double>(name);
        if (result == nullptr || *result <= 0) {
            definition.invalid(std::string(prefix) + std::string(name), "Expected a finite positive number.");
        }
        return *result;
    }

    int integer(std::string_view name, int minimum, int maximum = std::numeric_limits<int>::max()) const {
        const auto* value = object.get<double>(name);
        if (value == nullptr || *value < minimum || *value > maximum ||
            std::trunc(*value) != *value) {
            definition.invalid(std::string(prefix) + std::string(name),
                               "Expected an integer from " + std::to_string(minimum) +
                               " through " + std::to_string(maximum) + '.');
        }
        return static_cast<int>(*value);
    }
};

std::string digest(std::string_view bytes) {
    std::array<unsigned char, 32> hash{};
#if defined(__APPLE__)
    CC_SHA256(bytes.data(), static_cast<CC_LONG>(bytes.size()), hash.data());
#else
    SHA256(reinterpret_cast<const unsigned char*>(bytes.data()), bytes.size(), hash.data());
#endif
    constexpr std::string_view hex = "0123456789abcdef";
    std::string version;
    version.reserve(2 * hash.size());
    for (const auto byte : hash) {
        version += hex[byte >> 4];
        version += hex[byte & 15];
    }
    return version;
}

std::vector<Definition> readDirectory(const fs::path& root, std::string_view category,
                                      std::string& versionInput, std::set<std::string>& ids) {
    const auto directory = root / category;
    std::vector<fs::path> paths;
    try {
        for (const auto& entry : fs::directory_iterator(directory)) {
            if (entry.path().extension() == ".json") {
                if (!entry.is_regular_file()) {
                    throw ConfigError(std::string(category) + '/' + entry.path().filename().string(),
                                      "$", "Expected a regular JSON file.");
                }
                paths.push_back(entry.path());
            }
        }
    } catch (const fs::filesystem_error& error) {
        throw ConfigError(std::string(category), "$", error.code().message());
    }
    if (paths.empty()) throw ConfigError(std::string(category), "$", "No JSON definitions found.");
    std::sort(paths.begin(), paths.end());
    std::vector<Definition> definitions;
    for (const auto& path : paths) {
        const std::string relative = std::string(category) + '/' + path.filename().string();
        std::ifstream stream(path, std::ios::binary);
        if (!stream) throw ConfigError(relative, "$", "Unable to open the file.");
        std::string bytes(maxFileBytes + 1, '\0');
        stream.read(bytes.data(), static_cast<std::streamsize>(bytes.size()));
        bytes.resize(static_cast<std::size_t>(stream.gcount()));
        if (stream.bad() || bytes.size() > maxFileBytes) {
            throw ConfigError(relative, "$", "Unable to read JSON within the 64 KiB file limit.");
        }
        versionInput += relative + '\0' + std::to_string(bytes.size()) + '\0';
        versionInput += bytes;
        if (versionInput.size() > maxCatalogBytes) {
            throw ConfigError(relative, "$", "Configuration set exceeds the 192 KiB limit.");
        }
        if (!validUtf8(bytes)) throw ConfigError(relative, "$", "Expected UTF-8 text.");
        auto json = parseJson(bytes);
        if (!json || json->as<Json::Object>() == nullptr) {
            throw ConfigError(relative, "$", "Expected a JSON object with unique keys.");
        }
        Definition definition{relative, path.stem().string(), std::move(*json)};
        const auto& id = definition.text("id");
        if (!validId(id, category == "maps") || id != definition.id) {
            definition.invalid("id", "Expected a lowercase ID matching the JSON filename.");
        }
        if (!ids.insert(id).second) definition.invalid("id", "Duplicate definition ID '" + id + "'.");
        definition.text("name");
        definition.text("description");
        definitions.push_back(std::move(definition));
    }
    return definitions;
}

SkillEffect readSkill(const Definition& definition) {
    const auto& effect = definition.text("effectType");
    const auto& kind = definition.text("kind");
    const auto* params = definition.json.find("params");
    if (params == nullptr || params->as<Json::Object>() == nullptr) {
        definition.invalid("params", "Expected an object.");
    }
    const auto requireKind = [&](std::string_view expected) {
        if (kind != expected) definition.invalid("kind", "Expected " + std::string(expected) + " for " + effect + '.');
    };
    const Numbers values{definition, *params, "params."};
    if (effect == "hitscanShot") {
        requireKind("active");
        return HitscanShot{values.integer("damage", 1), values.integer("ammoCost", 1),
                           values.positive("range"), values.integer("cooldownMs", 1)};
    }
    if (effect == "markOnHit") {
        requireKind("passive");
        return MarkOnHit{values.integer("durationMs", 1), values.integer("bonusDamage", 1)};
    }
    if (effect == "interruptOnHit") {
        requireKind("passive");
        return InterruptOnHit{values.integer("lockoutMs", 1)};
    }
    if (effect == "slowOnHit") {
        requireKind("passive");
        const auto multiplier = values.positive("speedMultiplier");
        if (multiplier >= 1) definition.invalid("params.speedMultiplier", "Expected a number strictly below 1.");
        return SlowOnHit{values.integer("durationMs", 1), multiplier};
    }
    if (effect == "pursue") {
        requireKind("passive");
        return Pursue{params->find("aggroRange") ? values.positive("aggroRange") : 4000};
    }
    if (effect == "meleeSwing") {
        requireKind("active");
        const bool* heavy = params->get<bool>("heavy");
        if (heavy == nullptr && params->find("heavy") != nullptr) {
            definition.invalid("params.heavy", "Expected a boolean.");
        }
        return MeleeSwing{values.integer("damage", 1), values.positive("range"),
                          values.integer("windupMs", 1), values.integer("cooldownMs", 1),
                          values.integer("doorHits", 0), heavy != nullptr && *heavy};
    }
    if (effect == "chargeAttack") {
        requireKind("active");
        return ChargeAttack{values.integer("damage", 1), values.integer("windupMs", 1),
                            values.integer("recoveryMs", 1), values.positive("triggerRange"),
                            values.positive("length"), values.positive("speed"), values.positive("hitRadius")};
    }
    if (effect == "fieldHeal") {
        requireKind("active");
        return FieldHeal{{values.integer("cooldownMs", 1)}, values.positive("range"),
                         values.integer("healAmount", 1)};
    }
    if (effect == "deploySlowDevice") {
        requireKind("active");
        const auto multiplier = values.positive("speedMultiplier");
        if (multiplier >= 1) definition.invalid("params.speedMultiplier", "Expected a number strictly below 1.");
        return DeploySlowField{{values.integer("cooldownMs", 1)}, values.positive("radius"), multiplier,
                               values.integer("durationMs", 1), values.integer("maxActive", 1)};
    }
    if (effect == "deployAmmoCrate" || effect == "deploySupplyCrate") {
        requireKind("active");
        const auto isSupply = effect == "deploySupplyCrate";
        const auto cap = isSupply ? values.integer("teamVoucherCap", 1) : 0;
        const auto amount = isSupply ? values.integer("voucherAmount", 1, cap) : values.integer("ammoAmount", 1);
        return DeployCrate{{values.integer("cooldownMs", 1), values.integer("usesPerMatch", 1)},
                           isSupply ? SupportKind::supply : SupportKind::ammo, values.positive("pickupRange"),
                           amount, values.integer("delayMs", 0), values.integer("durationMs", 1),
                           values.integer("maxActive", 1), cap};
    }
    definition.invalid("effectType", "Unsupported effect type '" + effect + "'.");
}

const SkillEffect& referencedSkill(const Config& config, const Definition& definition,
                                   const std::string& id, std::size_t index) {
    const auto found = config.skills.find(id);
    if (found == config.skills.end()) {
        definition.invalid("skillIds[" + std::to_string(index) + ']', "Unknown skill ID '" + id + "'.");
    }
    return found->second;
}

ClassDefinition readClass(const Definition& definition, const Config& config) {
    const Numbers stats{definition, definition.json, ""};
    ClassDefinition result{stats.integer("maxHp", 40), stats.positive("moveSpeed"),
                           definition.json.find("visionRange") ? stats.positive("visionRange") : 0,
                           stats.integer("startingAmmo", 0), {}, {}, {}};
    const auto skillIds = definition.skillIds();
    for (std::size_t i = 0; i < skillIds.size(); ++i) {
        const auto& id = skillIds[i];
        const auto& effect = referencedSkill(config, definition, id, i);
        if (std::holds_alternative<HitscanShot>(effect) && result.shotId.empty()) {
            result.shotId = id;
        } else if (std::holds_alternative<MarkOnHit>(effect) || std::holds_alternative<InterruptOnHit>(effect) ||
                   std::holds_alternative<SlowOnHit>(effect)) {
            result.onHitIds.push_back(id);
        } else if (supportTiming(effect) != nullptr) {
            result.activeSkillIds.push_back(id);
        } else {
            definition.invalid("skillIds[" + std::to_string(i) + ']',
                               "A class can use one hitscanShot, on-hit passives and active support skills.");
        }
    }
    if (result.shotId.empty()) definition.invalid("skillIds", "A class requires a hitscanShot.");
    return result;
}

EnemyDefinition readEnemy(const Definition& definition, const Config& config) {
    const Numbers stats{definition, definition.json, ""};
    EnemyDefinition result{stats.integer("maxHp", 1), stats.positive("moveSpeed"),
                           stats.positive("hitRadius"), stats.integer("xpReward", 1), {}, {}, {},
                           definition.json.find("aggroRange") ? stats.positive("aggroRange") : 0, std::nullopt};
    if (const auto* data = definition.json.find("roam")) {
        const Numbers roam{definition, *data, "roam."};
        const auto minTurn = roam.integer("turnMinMs", 50);
        result.roam = Roam{roam.positive("speed"), roam.positive("radius"), minTurn,
                           roam.integer("turnMaxMs", minTurn)};
    }
    const auto skillIds = definition.skillIds();
    for (std::size_t i = 0; i < skillIds.size(); ++i) {
        const auto& id = skillIds[i];
        const auto& effect = referencedSkill(config, definition, id, i);
        if (std::holds_alternative<Pursue>(effect) && result.pursuitId.empty()) {
            result.pursuitId = id;
        } else if (std::holds_alternative<MeleeSwing>(effect) && result.meleeId.empty()) {
            result.meleeId = id;
        } else if (std::holds_alternative<ChargeAttack>(effect) && result.chargeId.empty()) {
            result.chargeId = id;
        } else {
            definition.invalid("skillIds[" + std::to_string(i) + ']',
                               "An enemy can use one pursue, one meleeSwing and one chargeAttack.");
        }
    }
    if (result.pursuitId.empty() || result.meleeId.empty()) {
        definition.invalid("skillIds", "An enemy requires pursue and meleeSwing.");
    }
    return result;
}

const Json& objectField(const Definition& definition, const Json& data,
                        std::string_view key, std::string_view prefix = {}) {
    const auto* found = data.find(key);
    if (found == nullptr || found->as<Json::Object>() == nullptr) {
        definition.invalid(std::string(prefix) + std::string(key), "Expected an object.");
    }
    return *found;
}

const Json::Array& arrayField(const Definition& definition, const Json& data, std::string_view key,
                             std::string_view prefix = {}) {
    const auto* found = data.get<Json::Array>(key);
    if (found == nullptr || found->empty()) {
        definition.invalid(std::string(prefix) + std::string(key), "Expected a nonempty array.");
    }
    return *found;
}

std::string indexed(std::string_view key, std::size_t index) {
    return std::string(key) + '[' + std::to_string(index) + ']';
}

Side readSide(const Definition& definition, const std::string* text, const std::string& field) {
    if (text != nullptr && *text == "west") return Side::west;
    if (text != nullptr && *text == "east") return Side::east;
    definition.invalid(field, "Expected west or east.");
}

int alignedTime(const Numbers& values, std::string_view key, int minimum) {
    const auto ms = values.integer(key, minimum);
    if (ms % simulationStepMs != 0) values.definition.invalid(std::string(values.prefix) + std::string(key),
                                                  "Expected time aligned to a 50 ms simulation step.");
    return ms;
}

const std::string& enemyId(const Definition& level, const Config& config, const std::string* id,
                           const std::string& path) {
    if (id == nullptr || config.enemies.find(*id) == config.enemies.end()) {
        level.invalid(path, id == nullptr ? "Expected an enemy ID." : "Unknown enemy ID '" + *id + "'.");
    }
    return *id;
}

std::vector<WaveBatch> readBatches(const Definition& level, const Config& config, const Json::Array& batches,
                                   const std::string& path, int start, int duration,
                                   const std::vector<Side>* sides = nullptr) {
    std::vector<WaveBatch> result;
    int previousAt = start;
    for (std::size_t j = 0; j < batches.size(); ++j) {
        const auto context = indexed(path, j);
        const Numbers values{level, batches[j], context + '.'};
        const int at = alignedTime(values, "atMs", start);
        if ((sides && j == 0 && at != start) || at < previousAt || at >= duration) {
            level.invalid(context + ".atMs", "Expected ordered batches before dawn and the first main batch at the wave start.");
        }
        previousAt = at;
        WaveBatch batch{at, {}};
        const auto& groups = arrayField(level, batches[j], "groups", context + '.');
        if (groups.size() > 32) level.invalid(context + ".groups", "Too many spawn groups.");
        for (std::size_t k = 0; k < groups.size(); ++k) {
            const auto field = indexed(context + ".groups", k);
            const Numbers counts{level, groups[k], field + '.'};
            const auto side = readSide(level, groups[k].get<std::string>("side"), field + ".side");
            if (sides && std::find(sides->begin(), sides->end(), side) == sides->end()) {
                level.invalid(field + ".side", "This entrance is absent from the wave warning.");
            }
            const auto base = counts.integer("baseCount", 0, 32);
            const auto extra = counts.integer("extraPerPlayer", 0, 16);
            if (base == 0 && extra == 0) level.invalid(field, "Enemy group must add at least one spawn.");
            batch.groups.push_back({enemyId(level, config, groups[k].get<std::string>("enemyId"), field + ".enemyId"),
                                    side, base, extra});
        }
        if (batch.count(2) <= 0) level.invalid(context + ".groups", "Two players must receive a nonempty batch.");
        result.push_back(std::move(batch));
    }
    return result;
}

std::vector<WaveBatch> readWandering(const Definition& level, const Config& config, int durationMs) {
    const auto& object = objectField(level, level.json, "wandering");
    if (object.find("batches")) {
        return readBatches(level, config, arrayField(level, object, "batches", "wandering."),
                           "wandering.batches", 0, durationMs);
    }
    const Numbers values{level, object, "wandering."};
    const auto& kind = enemyId(level, config, object.get<std::string>("enemyId"), "wandering.enemyId");
    const auto start = alignedTime(values, "startsAtMs", 0);
    const auto interval = alignedTime(values, "intervalMs", 50);
    const auto ends = alignedTime(values, "endsBeforeMs", 50);
    if (ends > durationMs || ends <= start || (ends - start) / interval > 10000) {
        level.invalid("wandering.endsBeforeMs", "Expected a bounded schedule after the start and no later than dawn.");
    }
    std::vector<Side> sides;
    const auto& names = arrayField(level, object, "sides", "wandering.");
    for (std::size_t i = 0; i < names.size(); ++i) {
        sides.push_back(readSide(level, names[i].as<std::string>(), indexed("wandering.sides", i)));
    }
    std::vector<WaveBatch> result;
    for (std::int64_t time = start; time < ends; time += interval) {
        const auto side = sides[result.size() % sides.size()];
        result.push_back({static_cast<int>(time), {{kind, side, 1, 0}}});
    }
    return result;
}

std::vector<WaveDefinition> readWaves(const Definition& level, const Config& config, int duration) {
    const auto& data = arrayField(level, level.json, "waves");
    std::vector<WaveDefinition> result;
    int previousStart = -1;
    for (std::size_t i = 0; i < data.size(); ++i) {
        const auto path = indexed("waves", i);
        const Numbers values{level, data[i], path + '.'};
        const int start = alignedTime(values, "startsAtMs", 50);
        const int warning = alignedTime(values, "warningAtMs", 0);
        if (start >= duration || warning >= start || warning < previousStart) {
            level.invalid(path + ".warningAtMs", "Expected an ordered warning and a wave before dawn.");
        }
        previousStart = start;
        WaveDefinition wave{start, warning, {}, {}};
        const auto& sides = arrayField(level, data[i], "sides", path + '.');
        for (std::size_t sideIndex = 0; sideIndex < sides.size(); ++sideIndex) {
            const auto field = indexed(path + ".sides", sideIndex);
            const auto side = readSide(level, sides[sideIndex].as<std::string>(), field);
            if (std::find(wave.sides.begin(), wave.sides.end(), side) != wave.sides.end()) {
                level.invalid(field, "Repeated wave entrance.");
            }
            wave.sides.push_back(side);
        }
        wave.batches = readBatches(level, config, arrayField(level, data[i], "batches", path + '.'),
                                 path + ".batches", start, duration, &wave.sides);
        std::set<Side> used;
        for (const auto& batch : wave.batches) for (const auto& group : batch.groups) used.insert(group.side);
        if (used.size() != wave.sides.size()) level.invalid(path + ".sides", "Warning lists an unused entrance.");
        result.push_back(std::move(wave));
    }
    return result;
}

ProgressionDefinition readProgression(const Definition& level) {
    const auto& object = objectField(level, level.json, "progression");
    const Numbers values{level, object, "progression."};
    ProgressionDefinition result{{}, values.integer("pointsPerLevel", 1, 100), {}};
    const auto& thresholds = arrayField(level, object, "thresholds", "progression.");
    int previous = 0;
    for (std::size_t i = 0; i < thresholds.size(); ++i) {
        const auto* value = thresholds[i].as<double>();
        if (value == nullptr || *value <= previous || *value > std::numeric_limits<int>::max() ||
            std::trunc(*value) != *value) {
            level.invalid(indexed("progression.thresholds", i), "Expected a strictly increasing integer XP threshold.");
        }
        previous = static_cast<int>(*value);
        result.thresholds.push_back(previous);
    }
    const auto& stats = objectField(level, object, "stats", "progression.");
    for (std::size_t i = 0; i < statNames.size(); ++i) {
        const auto stat = statNames[i];
        const std::string prefix = "progression.stats." + std::string(stat) + '.';
        const auto& definition = objectField(level, stats, stat, "progression.stats.");
        const Numbers numbers{level, definition, prefix};
        auto& rule = result.stats[i];
        rule.cap = numbers.integer("cap", 1, 100);
        rule.flatBonus = numbers.nonnegative("flatBonus");
        rule.rateBonus = numbers.nonnegative("rateBonus");
        if (rule.flatBonus == 0 && rule.rateBonus == 0) level.invalid(prefix + "flatBonus", "Attribute needs a nonzero effect.");
    }
    return result;
}

std::array<SearchDefinition, baseSupplySites.size()> readSearch(const Definition& level) {
    const auto& data = objectField(level, level.json, "supplies");
    for (const auto& entry : *data.as<Json::Object>()) {
        const auto& id = entry.first;
        const auto found = std::find_if(baseSupplySites.begin(), baseSupplySites.end(), [&id](const SupplySite& site) {
            return site.id == id;
        });
        if (found == baseSupplySites.end()) level.invalid("supplies." + id, "Unknown map supply ID.");
    }

    std::array<SearchDefinition, baseSupplySites.size()> result{};
    for (std::size_t i = 0; i < baseSupplySites.size(); ++i) {
        const auto id = baseSupplySites[i].id;
        const auto& object = objectField(level, data, id, "supplies.");
        const Numbers stats{level, object, "supplies." + std::string(id) + '.'};
        result[i] = SearchDefinition{alignedTime(stats, "durationMs", 50), alignedTime(stats, "cooldownMs", 50),
                                     stats.integer("amount", 1, std::numeric_limits<int>::max() / 4),
                                     stats.positive("range")};
    }
    return result;
}

Point readPoint(const Numbers& values, Point world, double margin = 0) {
    const Point point{values.nonnegative("x"), values.nonnegative("y")};
    if (point.x < margin || point.x > world.x - margin) {
        values.definition.invalid(values.prefix + "x", "Point is outside the world.");
    }
    if (point.y < margin || point.y > world.y - margin) {
        values.definition.invalid(values.prefix + "y", "Point is outside the world.");
    }
    return point;
}

Rectangle readRectangle(const Numbers& values, Point world) {
    const auto* id = values.object.get<std::string>("id");
    if (id == nullptr || !validId(*id, true)) values.definition.invalid(values.prefix + "id", "Expected a rectangle ID.");
    const auto at = readPoint(values, world);
    const auto width = values.positive("width"), height = values.positive("height");
    if (width > world.x - at.x) values.definition.invalid(values.prefix + "width", "Rectangle exceeds world width.");
    if (height > world.y - at.y) values.definition.invalid(values.prefix + "height", "Rectangle exceeds world height.");
    return {*id, at.x, at.y, width, height};
}

std::shared_ptr<const District> readMap(const Definition& map) {
    const auto& grid = objectField(map, map.json, "grid");
    const Numbers cells{map, grid, "grid."};
    MapLayout layout{};
    layout.id = map.id;
    layout.grid = {cells.integer("columns", 32, 1024), cells.integer("rows", 32, 1024),
                   cells.integer("tileSize", 16, 256), cells.integer("chunkSize", 4, 64)};
    const Point world{double(layout.grid.columns * layout.grid.tileSize), double(layout.grid.rows * layout.grid.tileSize)};
    layout.garage = readRectangle({map, objectField(map, map.json, "garage"), "garage."}, world);
    layout.door = readRectangle({map, objectField(map, map.json, "door"), "door."}, world);

    std::set<std::string> rectangleIds{layout.garage.id, layout.door.id};
    if (rectangleIds.size() != 2) map.invalid("door.id", "Repeated map rectangle ID.");
    const auto readRectangles = [&](std::string_view name, std::size_t limit) {
        const auto* data = map.json.get<Json::Array>(name);
        if (data == nullptr || data->size() > limit) map.invalid(std::string(name), "Expected a bounded rectangle array.");
        std::vector<Rectangle> result;
        for (std::size_t i = 0; i < data->size(); ++i) {
            const auto field = indexed(name, i);
            auto rect = readRectangle({map, (*data)[i], field + '.'}, world);
            if (!rectangleIds.insert(rect.id).second) map.invalid(field + ".id", "Repeated map rectangle ID.");
            result.push_back(std::move(rect));
        }
        return result;
    };
    layout.walls = readRectangles("walls", 64);
    layout.passages = readRectangles("passages", 16);
    layout.roads = readRectangles("roads", 128);
    const auto aligned = [&](double value) { return std::fmod(value, layout.grid.tileSize) == 0; };
    for (std::size_t i = 0; i < layout.roads.size(); ++i) {
        const auto& road = layout.roads[i];
        if (!aligned(road.x) || !aligned(road.y) || !aligned(road.width) || !aligned(road.height)) {
            map.invalid(indexed("roads", i), "Road rectangle must align to whole tiles.");
        }
    }
    const Numbers settings{map, map.json, ""};
    layout.playerRadius = settings.integer("playerRadius", 1, 128);
    layout.enemyRadius = settings.integer("enemyRadius", 1, 128);
    const Numbers start{map, objectField(map, map.json, "playerSpawn"), "playerSpawn."};
    layout.startCenter = readPoint(start, world, layout.playerRadius);
    layout.spacing = start.positive("spacing");
    layout.fullRoomSpacing = start.positive("fullRoomSpacing");

    const auto& supplies = arrayField(map, map.json, "supplies");
    std::set<std::size_t> sites;
    for (std::size_t i = 0; i < supplies.size(); ++i) {
        const auto field = indexed("supplies", i);
        const auto* id = supplies[i].get<std::string>("supplyId");
        const auto site = std::find_if(baseSupplySites.begin(), baseSupplySites.end(), [&](const SupplySite& value) {
            return id != nullptr && value.id == *id;
        });
        if (site == baseSupplySites.end()) map.invalid(field + ".supplyId", "Unknown map supply ID.");
        const auto index = static_cast<std::size_t>(site - baseSupplySites.begin());
        if (!sites.insert(index).second) map.invalid(field + ".supplyId", "Repeated map supply ID.");
        const auto* kind = supplies[i].get<std::string>("kind");
        if (kind == nullptr || *kind != supplyKindName(site->kind)) map.invalid(field + ".kind", "Wrong supply kind for this ID.");
        layout.supplies[index] = {site->id, site->kind, readPoint({map, supplies[i], field + '.'}, world)};
    }
    if (sites.size() != baseSupplySites.size()) map.invalid("supplies", "Every map supply ID is required.");
    const auto& entries = arrayField(map, map.json, "entries");
    if (entries.size() != 2) map.invalid("entries", "Both west and east references are required.");
    std::set<Side> sides;
    for (std::size_t i = 0; i < entries.size(); ++i) {
        const auto field = indexed("entries", i);
        const auto side = readSide(map, entries[i].get<std::string>("side"), field + ".side");
        if (!sides.insert(side).second) map.invalid(field + ".side", "Repeated entrance side.");
        layout.entries[side == Side::west ? 0 : 1] = readPoint({map, entries[i], field + '.'}, world, layout.enemyRadius);
    }

    auto district = std::make_shared<District>(std::move(layout));
    for (int players = 2; players <= 4; ++players) {
        const auto spacing = players == 4 ? district->fullRoomSpacing : district->spacing;
        for (int i = 0; i < players; ++i) {
            const auto seat = district->startCenter + Point{(i - (players - 1) / 2.0) * spacing, 0};
            if (!district->openGround(seat, true, district->playerRadius)) {
                map.invalid("playerSpawn", "All player seats must fit on unobstructed ground.");
            }
        }
    }
    for (const auto& site : district->supplies) {
        if (!district->openGround(site.position, true)) map.invalid("supplies", "Supply point is obstructed.");
    }
    return district;
}

std::vector<PreplacedGroup> readPreplaced(const Definition& level, const Config& config, const District& district) {
    const auto& groups = arrayField(level, level.json, "preplaced");
    const Point world{double(district.width()), double(district.height())};
    std::set<std::string> unique;
    std::vector<PreplacedGroup> result;
    std::size_t totalPoints = 0;
    for (std::size_t i = 0; i < groups.size(); ++i) {
        const auto field = indexed("preplaced", i);
        const auto& group = groups[i];
        const auto* id = group.get<std::string>("id");
        if (id == nullptr || !validId(*id) || !unique.insert(*id).second) {
            level.invalid(field + ".id", "Expected a unique preplaced group ID.");
        }
        const auto& kind = enemyId(level, config, group.get<std::string>("enemyId"), field + ".enemyId");
        if (!config.enemies.at(kind).roam || config.enemies.at(kind).aggroRange == 0) {
            level.invalid(field + ".enemyId", "Preplaced enemies must define roam and aggroRange.");
        }
        const Numbers values{level, group, field + '.'};
        PreplacedGroup parsed{kind, values.integer("baseCount", 0, 2048),
                              values.integer("extraPerPlayer", 0, 2048), {}};
        const auto& points = arrayField(level, group, "points", field + '.');
        totalPoints += points.size();
        if (totalPoints > 4096 || parsed.count(4) == 0 || points.size() < static_cast<std::size_t>(parsed.count(4))) {
            level.invalid(field + ".points", "Expected enough spawn points for up to four players, with at most 4096 per level.");
        }
        for (std::size_t j = 0; j < points.size(); ++j) {
            const auto item = indexed(field + ".points", j);
            const auto point = readPoint({level, points[j], item + '.'}, world, district.enemyRadius);
            if (!district.openGround(point, true, district.enemyRadius)) level.invalid(item, "Preplaced spawn is obstructed.");
            parsed.points.push_back(point);
        }
        result.push_back(std::move(parsed));
    }
    return result;
}

SpawnRules readSpawnRules(const Definition& level, const District& district) {
    const Numbers values{level, objectField(level, level.json, "spawnRules"), "spawnRules."};
    const SpawnRules rules{values.positive("minPlayerDistance"), values.positive("maxPlayerDistance"),
                           values.positive("localRadius"), values.integer("localAlivePerPlayer", 1, 64)};
    if (rules.minPlayerDistance >= rules.maxPlayerDistance ||
        rules.maxPlayerDistance > std::min(district.width(), district.height()) / 2.0) {
        level.invalid("spawnRules.maxPlayerDistance", "Expected a spawn distance above the minimum and within the map.");
    }
    if (rules.localRadius < rules.maxPlayerDistance) {
        level.invalid("spawnRules.localRadius", "Expected a radius covering every new spawn.");
    }
    return rules;
}

std::array<AmmoWaypoint, 2> readAmmoRoute(const Definition& level, const LevelDefinition& result) {
    const auto& route = arrayField(level, level.json, "ammoRoute");
    if (!result.map || route.size() != 2) {
        level.invalid("ammoRoute", "An ammo route requires a district map and two waypoints.");
    }
    const auto& district = result.district();
    const Point world{double(district.width()), double(district.height())};
    std::array<AmmoWaypoint, 2> waypoints;
    for (std::size_t i = 0; i < waypoints.size(); ++i) {
        const auto field = indexed("ammoRoute", i);
        const auto* id = route[i].get<std::string>("supplyId");
        const auto site = std::find_if(district.supplies.begin(), district.supplies.end(), [&](const SupplySite& value) {
            return id && value.id == *id && value.kind == SupplyKind::ammo;
        });
        if (site == district.supplies.end()) level.invalid(field + ".supplyId", "Expected a map ammo supply ID.");
        const auto index = static_cast<std::size_t>(site - district.supplies.begin());
        const auto side = readSide(level, route[i].get<std::string>("side"), field + ".side");
        if (i > 0 && (index == waypoints[0].supplyIndex || side == waypoints[0].side)) {
            level.invalid(field, "Route waypoints require different ammo supplies and sides.");
        }
        const auto point = readPoint({level, route[i], field + '.'}, world, district.playerRadius);
        if (!district.openGround(site->position, true, district.playerRadius) ||
            !district.openGround(point, true, district.playerRadius) ||
            distance(point, site->position) <= result.supplies[index].range) {
            level.invalid(field, "Expected open ground and a waypoint outside the supply interaction circle.");
        }
        waypoints[i] = {index, side, point};
    }
    return waypoints;
}

LevelDefinition readLevel(const Definition& level, const Config& config) {
    const auto& mapId = level.text("mapId");
    const auto map = config.maps.find(mapId);
    auto district = map == config.maps.end() ? nullptr : map->second;
    if (!district && (mapId != "garage-district" || !config.maps.empty() ||
                      level.json.find("preplaced") || level.json.find("spawnRules"))) {
        level.invalid("mapId", "Unknown map ID.");
    }
    const Numbers values{level, level.json, ""};
    const int duration = alignedTime(values, "durationMs", 50);
    LevelDefinition result{level.id, duration, values.integer("maxAlivePerPlayer", 1, 32),
                           readWandering(level, config, duration), readWaves(level, config, duration),
                           readProgression(level), readSearch(level), std::move(district), {}, std::nullopt, std::nullopt};
    if (result.map) {
        for (const auto& entry : config.classes) {
            if (entry.second.visionRange == 0) {
                throw ConfigError("classes/" + entry.first + ".json", "visionRange", "A large map requires a positive vision range.");
            }
        }
        result.preplaced = readPreplaced(level, config, result.district());
        result.spawnRules = readSpawnRules(level, result.district());
    }
    if (level.json.find("ammoRoute")) result.ammoRoute = readAmmoRoute(level, result);
    const auto validateBatch = [&](const WaveBatch& batch, const std::string& field) {
        for (int players = 2; players <= 4; ++players) {
            const int count = batch.count(players);
            if (count > players * result.maxAlivePerPlayer ||
                (result.spawnRules && count > players * result.spawnRules->localAlivePerPlayer)) {
                level.invalid(field, "This batch cannot fit the configured spawn limits.");
            }
        }
    };
    for (std::size_t i = 0; i < result.wandering.size(); ++i) {
        validateBatch(result.wandering[i], indexed("wandering.batches", i) + ".groups");
    }
    for (std::size_t i = 0; i < result.waves.size(); ++i) {
        for (std::size_t j = 0; j < result.waves[i].batches.size(); ++j) {
            validateBatch(result.waves[i].batches[j], indexed(indexed("waves", i) + ".batches", j) + ".groups");
        }
    }
    return result;
}

Json::Array takeDisplay(std::vector<Definition>& definitions) {
    Json::Array items;
    for (auto& definition : definitions) items.push_back(std::move(definition.json));
    return items;
}

} // namespace

const SkillTiming* supportTiming(const SkillEffect& effect) {
    if (const auto* heal = std::get_if<FieldHeal>(&effect)) return &heal->timing;
    if (const auto* slow = std::get_if<DeploySlowField>(&effect)) return &slow->timing;
    if (const auto* crate = std::get_if<DeployCrate>(&effect)) return &crate->timing;
    return nullptr;
}

ConfigError::ConfigError(std::string file, std::string field, std::string message)
    : std::runtime_error(std::move(message)), file(std::move(file)), field(std::move(field)) {}

Config loadConfig(const std::filesystem::path& directory) {
    std::set<std::string> ids;
    std::string versionInput;
    auto skills = readDirectory(directory, "skills", versionInput, ids);
    auto classes = readDirectory(directory, "classes", versionInput, ids);
    auto enemies = readDirectory(directory, "enemies", versionInput, ids);
    auto levels = readDirectory(directory, "levels", versionInput, ids);
    std::vector<Definition> maps;
    std::error_code mapError;
    if (fs::exists(directory / "maps", mapError)) maps = readDirectory(directory, "maps", versionInput, ids);
    if (mapError) throw ConfigError("maps", "$", mapError.message());

    Config config;
    for (const auto& skill : skills) {
        auto effect = readSkill(skill);
        if (const auto* crate = std::get_if<DeployCrate>(&effect); crate && crate->kind == SupportKind::supply) {
            if (config.teamVoucherCap != 0 && config.teamVoucherCap != crate->teamVoucherCap) {
                skill.invalid("params.teamVoucherCap", "All supply crates must use the same team capacity.");
            }
            config.teamVoucherCap = crate->teamVoucherCap;
        }
        config.skills.emplace(skill.id, std::move(effect));
    }
    for (const auto& definition : classes) config.classes.emplace(definition.id, readClass(definition, config));
    for (const auto& definition : enemies) config.enemies.emplace(definition.id, readEnemy(definition, config));
    for (const auto& definition : maps) config.maps.emplace(definition.id, readMap(definition));
    for (auto& definition : levels) {
        config.levels.emplace(definition.id, readLevel(definition, config));
        // Spawn coordinates and upcoming route waypoints stay outside the lobby catalogue.
        auto publicLevel = *definition.json.as<Json::Object>();
        publicLevel.erase("preplaced");
        publicLevel.erase("ammoRoute");
        definition.json = std::move(publicLevel);
    }

    for (const auto id : {"assault", "sniper", "gunner"}) {
        if (config.classes.find(id) == config.classes.end()) {
            throw ConfigError("classes/" + std::string(id) + ".json", "id", "Required class is missing.");
        }
    }
    if (config.levels.find(defaultLevelId) == config.levels.end()) {
        throw ConfigError("levels/garage_night.json", "id", "Default level is missing.");
    }

    config.version = digest(versionInput);
    config.display = Json::Object{{"version", config.version}, {"classes", takeDisplay(classes)},
                                  {"enemies", takeDisplay(enemies)}, {"skills", takeDisplay(skills)},
                                  {"levels", takeDisplay(levels)}};
    return config;
}

} // namespace longnight
