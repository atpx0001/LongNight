#include "game.hpp"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <map>
#include <stdexcept>

namespace {

using namespace longnight;
using namespace std::chrono_literals;

void require(bool condition, std::string_view description) {
    if (!condition) throw std::runtime_error(std::string(description));
}

const Json& field(const Json& value, std::string_view key) {
    const auto* found = value.find(key);
    if (found == nullptr) throw std::runtime_error("Missing field " + std::string(key));
    return *found;
}

double number(const Json& value, std::string_view key) {
    const auto* found = value.get<double>(key);
    if (found == nullptr) throw std::runtime_error("Expected number " + std::string(key));
    return *found;
}

bool boolean(const Json& value, std::string_view key) {
    return *field(value, key).as<bool>();
}

const std::string& text(const Json& value, std::string_view key) {
    return *field(value, key).as<std::string>();
}

bool isNull(const Json& value) { return value.as<std::monostate>() != nullptr; }

const Json::Array& array(const Json& value, std::string_view key) {
    return *field(value, key).as<Json::Array>();
}

Json frame(const Match& match) { return match.snapshot(true); }

const Json& player(const Json& state, std::string_view id) {
    for (const auto& item : array(state, "players")) {
        if (text(item, "playerId") == id) return item;
    }
    throw std::runtime_error("Missing simulation player " + std::string(id));
}

const Json& enemy(const Json& state) { return array(state, "enemies").at(0); }

const Json& event(const Json& state, std::string_view type) {
    for (const auto& item : array(state, "events")) {
        if (text(item, "type") == type) return item;
    }
    throw std::runtime_error("Missing simulation event " + std::string(type));
}

std::size_t countEvents(const Json& state, std::string_view type) {
    const auto& events = array(state, "events");
    return std::count_if(events.begin(), events.end(), [type](const Json& item) {
        return text(item, "type") == type;
    });
}

Point position(const Json& item) { return {number(item, "x"), number(item, "y")}; }

void shot(Match& match, std::string_view shooter, Point aim) {
    match.clearEvents();
    match.fire(shooter, true, aim);
    match.advanceTo(match.elapsedMs() + simulationStepMs);
    match.fire(shooter, false, {});
}

void shootTarget(Match& match, std::string_view shooter) {
    const auto state = frame(match);
    shot(match, shooter, unit(position(enemy(state)) - position(player(state, shooter))));
}

std::shared_ptr<Config> quietConfig(const std::shared_ptr<const Config>& config, double aggro = 1) {
    auto copy = std::make_shared<Config>(*config);
    std::get<Pursue>(copy->skills.at("zombie_pursuit")).aggroRange = aggro;
    return copy;
}

std::shared_ptr<const Config> legacyRules(const std::shared_ptr<const Config>& current) {
    std::ifstream file(LONGNIGHT_TEST_DIR "/fixtures/legacy-level.json");
    const std::string encoded((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    const auto fixture = parseJson(encoded);
    require(fixture.has_value(), "The legacy schedule fixture is valid JSON");

    auto copy = std::make_shared<Config>(*current);
    auto& level = copy->levels.at(std::string(defaultLevelId));
    level.map.reset();
    level.preplaced.clear();
    level.spawnRules.reset();
    level.ammoRoute.reset();
    level.maxAlivePerPlayer = number(*fixture, "maxAlivePerPlayer");
    level.waves.clear();
    for (const auto& wave : array(*fixture, "waves")) {
        WaveDefinition parsed{int(number(wave, "startsAtMs")), int(number(wave, "warningAtMs")), {}, {}};
        for (const auto& side : array(wave, "sides")) {
            parsed.sides.push_back(*side.as<std::string>() == "west" ? Side::west : Side::east);
        }
        for (const auto& batch : array(wave, "batches")) {
            WaveBatch parsedBatch{int(number(batch, "atMs")), {}};
            for (const auto& group : array(batch, "groups")) {
                parsedBatch.groups.push_back({text(group, "enemyId"), text(group, "side") == "west" ? Side::west : Side::east,
                                              int(number(group, "baseCount")), int(number(group, "extraPerPlayer"))});
            }
            parsed.batches.push_back(std::move(parsedBatch));
        }
        level.waves.push_back(std::move(parsed));
    }
    const auto& wandering = field(*fixture, "wandering");
    level.wandering.clear();
    int side = 0;
    for (auto time = int(number(wandering, "startsAtMs")); time < number(wandering, "endsBeforeMs");
         time += int(number(wandering, "intervalMs"))) {
        const auto& name = *array(wandering, "sides")[side++ % 2].as<std::string>();
        level.wandering.push_back({time, {{text(wandering, "enemyId"), name == "west" ? Side::west : Side::east, 1, 0}}});
    }
    const auto& supplies = legacyDistrict().supplies;
    for (std::size_t i = 0; i < supplies.size(); ++i) {
        const auto& rule = field(field(*fixture, "supplies"), supplies[i].id);
        level.supplies[i] = {int(number(rule, "durationMs")), int(number(rule, "cooldownMs")),
                             int(number(rule, "amount")), number(rule, "range")};
    }
    return copy;
}

void checkMovement(const std::shared_ptr<const Config>& config) {
    require(legacyDistrict().slide({1350, 900}, {300, 0}, playerRadius, true).x == 1382, "Closed west door blocks movement");
    require(legacyDistrict().slide({1350, 900}, {300, 0}, playerRadius, false).x == 1650, "Open west door is passable");
    require(legacyDistrict().slide({1600, 900}, {400, 0}, playerRadius, true).x == 2000, "East passage is always open");
    require(legacyDistrict().slide({1600, 900}, {0, -600}, playerRadius, true).y == 798, "Garage north wall prevents tunneling");

    Match match(config, {{"a", "assault", {1950, 980}, true}, {"b", "gunner", {1950, 1060}, true}});
    match.move("a", {1, 1});
    match.fire("a", true, {1, 0});
    match.advanceTo(50);
    const auto first = frame(match);
    require(std::abs(distance({1950, 980}, position(player(first, "a"))) - 12) < 0.003, "Diagonal input is normalized");
    require(number(player(first, "a"), "ammo") == 47, "Movement and fire key can act together");
    match.fire("a", false, {});
    match.advanceTo(500);
    const auto later = frame(match);
    require(number(player(later, "a"), "ammo") == 47, "Releasing aim stops fire");
    require(distance(position(player(first, "a")), position(player(later, "a"))) > 100, "Releasing fire preserves movement");
    match.advanceTo(1000);
    require(distance(position(player(later, "a")), position(player(frame(match), "a"))) == 0, "Input expiry stops movement");
}

void checkWavesAndDoor(const std::shared_ptr<const Config>& config) {
    const auto quiet = quietConfig(config);
    const auto& level = quiet->levels.at(std::string(defaultLevelId));
    require(level.durationMs == 480000 && level.waves.size() == 6, "The formal level has six waves and lasts 480 seconds");
    constexpr std::array<int, 6> batches{2, 3, 4, 5, 6, 7};
    for (int size = 2; size <= 4; ++size) {
        std::vector<StartingPlayer> starters;
        for (int i = 0; i < size; ++i) {
            starters.push_back({std::to_string(i), "assault", {1480.0 + 70 * i, 900}, true});
        }
        Match match(quiet, starters);
        match.advanceTo(20000);
        auto state = frame(match);
        require(number(state, "wanderingSpawned") == 1 && number(enemy(state), "x") == 180,
                "First wandering enemy enters from west at twenty seconds");
        match.setConnected("0", false);
        match.removePlayer("0");

        for (std::size_t i = 0; i < level.waves.size(); ++i) {
            const auto& wave = level.waves[i];
            match.advanceTo(wave.warningAtMs - 50);
            require(isNull(field(frame(match), "warning")), "Wave warning starts at the configured step");
            match.advanceTo(wave.warningAtMs);
            state = frame(match);
            const auto& warning = field(state, "warning");
            require(number(warning, "wave") == i + 1 && number(warning, "spawnsAtMs") == wave.startsAtMs &&
                    wave.startsAtMs - wave.warningAtMs == 10000, "Six waves warn ten seconds before starting");
            require(array(warning, "sides").size() == (i >= 4 ? 2 : 1), "Last waves warn from both entrances");
            match.advanceTo(wave.startsAtMs);
            state = frame(match);
            const auto& scheduled = array(state, "waves")[i];
            require(isNull(field(state, "warning")) && number(scheduled, "planned") == size * batches[i],
                    "Planned wave size uses the original player count");
            require(array(state, "enemies").size() <= 5u * size &&
                    std::fmod(number(scheduled, "spawned"), size) == 0, "Enemy cap admits only whole batches");
        }
        match.advanceTo(level.durationMs);
        state = frame(match);
        require(number(state, "startingPlayers") == size && number(state, "maxAliveEnemies") == 5 * size &&
                number(state, "queuedSpawns") > 0 && array(state, "enemies").size() <= 5u * size,
                "At dawn queued spawns are retained in the tally without exceeding the whole-room cap");
    }

    auto limited = quietConfig(config);
    limited->levels.at(std::string(defaultLevelId)).maxAlivePerPlayer = 1;
    std::get<HitscanShot>(limited->skills.at("assault_rifle")).damage = 250;
    Match queue(limited, {{"a", "assault", {350, 900}, true}, {"b", "assault", {360, 900}, true}});
    queue.advanceTo(75000);
    auto queued = frame(queue);
    require(number(queued, "queuedSpawns") == 5 && array(queued, "enemies").size() == 1,
            "Later wandering spawn cannot skip a whole batch waiting for two slots");
    shootTarget(queue, "a");
    require(array(frame(queue), "enemies").empty(), "A slot freed by a kill is not refilled during the same step");
    queue.advanceTo(75100);
    queued = frame(queue);
    require(number(array(queued, "waves")[0], "spawned") == 2 && number(queued, "wanderingSpawned") == 1 &&
            array(queued, "enemies").size() == 2, "Oldest queued wave gets the first whole-batch refill");
    shootTarget(queue, "b");
    queue.advanceTo(75200);
    queued = frame(queue);
    require(number(array(queued, "waves")[0], "spawned") == 2 && array(queued, "enemies").size() == 1,
            "One free slot does not split the next batch");

    Match door(config, {{"a", "assault", {1540, 900}, true}, {"b", "sniper", {1660, 900}, true}});
    door.spawnEnemy(commonEnemyId, Side::west, legacyDistrict().spawnEntry(Side::west));
    Milliseconds firstWindup = 0;
    std::vector<Milliseconds> hits;
    for (Milliseconds time = 50; time <= 16000 && hits.size() < 3; time += 50) {
        door.clearEvents();
        door.advanceTo(time);
        const auto state = frame(door);
        const auto& swing = field(enemy(state), "swing");
        if (!isNull(swing) && firstWindup == 0) {
            firstWindup = time;
            require(text(swing, "doorId") == legacyDistrict().door.id, "West enemy winds up on the door");
        }
        if (countEvents(state, "doorHit") == 0) continue;
        hits.push_back(time - firstWindup);
        require(number(field(state, "door"), "hitsRemaining") == 3 - hits.size(), "Door records each hit");
        require(boolean(field(state, "door"), "closed") == (hits.size() < 3), "The third hit opens the door");
    }
    require(hits == std::vector<Milliseconds>({600, 2400, 4200}), "Three door hits use the configured attack cadence");
}

void checkFullWaveComposition(const std::shared_ptr<const Config>& config) {
    auto quiet = quietConfig(config);
    auto& level = quiet->levels.at(std::string(defaultLevelId));
    level.maxAlivePerPlayer = 32;
    constexpr std::array<std::array<int, 3>, 3> expected{{{{37, 18, 6}}, {{50, 30, 8}}, {{63, 42, 10}}}};
    for (int size = 2; size <= 4; ++size) {
        std::vector<StartingPlayer> starters;
        for (int i = 0; i < size; ++i) {
            starters.push_back({std::to_string(i), "assault", {1480.0 + 70 * i, 900}, true});
        }
        Match match(quiet, starters);
        match.advanceTo(level.waves.back().batches.back().atMs);
        const auto state = frame(match);
        std::array<int, 3> counts{};
        for (const auto& enemy : array(state, "enemies")) {
            const auto& id = text(enemy, "kindId");
            if (id == "zombie_common") ++counts[0];
            if (id == "zombie_runner") ++counts[1];
            if (id == "zombie_brute") ++counts[2];
        }
        require(counts == expected[size - 2] && number(state, "wanderingSpawned") == 7,
                "All six wave compositions and wandering totals agree with the level definition");
    }
}

void checkCombat(const std::shared_ptr<const Config>& config) {
    const std::vector<StartingPlayer> assaultPair{{"a", "assault", {1980, 990}, true},
                                                    {"s", "sniper", {1940, 1040}, true}};
    Match marked(config, assaultPair);
    marked.spawnEnemy(commonEnemyId, Side::east, {2480, 990});
    shootTarget(marked, "a");
    auto state = frame(marked);
    require(number(player(state, "a"), "ammo") == 47 && number(enemy(state), "hp") == 70,
            "Assault shot spends one round and deals 30");
    require(text(enemy(state), "markedByPlayerId") == "a" && number(enemy(state), "markedUntilMs") == 2550,
            "Assault marks the surviving target for 2500 ms");
    shootTarget(marked, "a");
    require(number(player(frame(marked), "a"), "ammo") == 47, "Fire within cooldown consumes no ammo");
    marked.advanceTo(450);
    shot(marked, "a", {-1, 0});
    state = frame(marked);
    require(number(player(state, "a"), "ammo") == 46 && number(enemy(state), "hp") == 70 &&
            number(enemy(state), "markedUntilMs") == 2550, "Miss spends ammo and preserves the prior mark");
    marked.advanceTo(1000);
    shootTarget(marked, "s");
    state = frame(marked);
    require(array(state, "enemies").empty() && number(player(state, "s"), "ammo") == 23 &&
            number(event(state, "shot"), "damage") == 80 && number(event(state, "shot"), "bonusDamage") == 18,
            "The sniper consumes its teammate's mark for 18 extra damage");
    Match markExpiry(config, assaultPair);
    markExpiry.spawnEnemy(commonEnemyId, Side::east, {2480, 990});
    shootTarget(markExpiry, "a");
    markExpiry.advanceTo(2550);
    require(number(enemy(frame(markExpiry)), "markedUntilMs") == 0, "Mark expires at its server deadline");
    shootTarget(markExpiry, "s");
    require(number(enemy(frame(markExpiry)), "hp") == 8, "A shot after expiry receives no bonus");
    Match refreshMark(config, assaultPair);
    refreshMark.spawnEnemy(commonEnemyId, Side::east, {2480, 990});
    shootTarget(refreshMark, "a");
    refreshMark.advanceTo(450);
    shootTarget(refreshMark, "a");
    state = frame(refreshMark);
    require(number(enemy(state), "hp") == 40 && number(enemy(state), "markedUntilMs") == 3000 &&
            number(event(state, "shot"), "bonusDamage") == 0, "The marker refreshes their own mark without using it");

    const std::vector<StartingPlayer> sniperPair{{"s", "sniper", {2000, 990}, true},
                                                   {"a", "assault", {2350, 990}, true}};
    for (const bool interrupt : {false, true}) {
        Match melee(config, sniperPair);
        melee.spawnEnemy(commonEnemyId, Side::east, {2400, 990});
        melee.advanceTo(50);
        require(number(field(enemy(frame(melee)), "swing"), "resolvesAtMs") == 650, "Enemy winds up for 600 ms");
        melee.advanceTo(200);
        if (interrupt) shootTarget(melee, "s");
        else shot(melee, "s", {0, -1});
        state = frame(melee);
        require(number(player(state, "s"), "ammo") == 23, "Sniper spends one round");
        require(number(enemy(state), "hp") == (interrupt ? 38 : 100), "Sniper does 62 on hit");
        if (interrupt) {
            require(isNull(field(enemy(state), "swing")) && number(event(state, "enemyInterrupted"), "untilMs") == 1850,
                    "Sniper cancels windup and exposes its lockout");
        }
        melee.advanceTo(650);
        state = frame(melee);
        require(number(player(state, "a"), "hp") == (interrupt ? 110 : 86), "Only an uninterrupted swing deals 24");
        melee.advanceTo(1800);
        require(isNull(field(enemy(frame(melee)), "swing")), "Enemy cannot start before lockout or cooldown");
        melee.advanceTo(1850);
        require(!isNull(field(enemy(frame(melee)), "swing")), "Enemy recovers on the next eligible simulation step");
    }

    Match slow(config, {{"g", "gunner", {1980, 990}, true}, {"a", "assault", {1940, 1040}, true}});
    slow.spawnEnemy(commonEnemyId, Side::east, {2400, 990});
    shootTarget(slow, "g");
    state = frame(slow);
    require(number(player(state, "g"), "ammo") == 65 && number(enemy(state), "hp") == 82 &&
            number(enemy(state), "slowMultiplier") == 0.6 && number(enemy(state), "slowedUntilMs") == 1250,
            "Gunner does 18 and applies configured 60 percent move speed for 1200 ms");
    const double firstX = number(enemy(state), "x");
    slow.advanceTo(1050);
    require(std::abs(firstX - number(enemy(frame(slow)), "x") - 90) < 0.001, "Slow changes actual enemy speed");
    slow.advanceTo(1250);
    require(number(enemy(frame(slow)), "slowMultiplier") == 1, "Slow expires on its deadline");

    for (const auto& [classId, definition] : config->classes) {
        for (const bool useDoor : {false, true}) {
            const Point from = useDoor ? Point{1300, 900} : Point{1560, 680};
            const Point target = useDoor ? Point{1500, 900} : Point{1560, 880};
            Match blocked(config, {{"a", classId, from, true}, {"b", "assault", from - Point{30, 30}, true}});
            blocked.spawnEnemy(commonEnemyId, Side::east, target);
            shootTarget(blocked, "a");
            state = frame(blocked);
            require(number(player(state, "a"), "ammo") == definition.startingAmmo - std::get<HitscanShot>(config->skills.at(definition.shotId)).ammoCost,
                    "Obstructed shot still spends one round");
            require(number(enemy(state), "hp") == 100 && boolean(event(state, "shot"), "blocked") &&
                    number(field(state, "door"), "hitsRemaining") == 3, "Walls and closed door stop bullets without door damage");
        }
    }
}

void checkSpecialEnemies(const std::shared_ptr<const Config>& config) {
    const std::vector<StartingPlayer> defenders{{"a", "assault", {2650, 990}, true},
                                                 {"b", "gunner", {2650, 1100}, true}};
    for (const bool sidestep : {false, true}) {
        Match runner(config, defenders);
        runner.spawnEnemy("zombie_runner", Side::east, {2400, 990});
        runner.advanceTo(50);
        const auto telegraph = field(enemy(frame(runner)), "action");
        require(text(telegraph, "kind") == "charge" && text(telegraph, "phase") == "windup" &&
                number(telegraph, "endsAtMs") - number(telegraph, "startedAtMs") == 650,
                "Runner telegraphs a 650 ms charge");
        if (sidestep) {
            runner.move("a", {0, 1});
            runner.advanceTo(500);
            runner.move("a", {0, 0});
        }
        runner.advanceTo(700);
        auto action = field(enemy(frame(runner)), "action");
        require(text(action, "phase") == "active" && field(action, "to").dump() == field(telegraph, "to").dump(),
                "Runner locks the warned line through the active charge");
        runner.advanceTo(1300);
        auto state = frame(runner);
        require(number(player(state, "a"), "hp") == (sidestep ? 110 : 86) &&
                number(player(state, "b"), "hp") == 125, "Side-stepping avoids the locked path");
        if (sidestep) require(text(event(state, "enemySwingMiss"), "attackKind") == "charge", "A dodged charge reports a miss");
        else require(text(event(state, "enemyAttack"), "skillId") == "zombie_runner_charge" &&
                     countEvents(state, "enemyAttack") == 1, "Charge hits once per victim using its own skill");
    }

    Match interrupted(config, {{"s", "sniper", {2000, 990}, true}, {"a", "assault", {2650, 990}, true}});
    interrupted.spawnEnemy("zombie_runner", Side::east, {2400, 990});
    interrupted.advanceTo(50);
    shootTarget(interrupted, "s");
    auto state = frame(interrupted);
    require(number(enemy(state), "hp") == 10 && isNull(field(enemy(state), "action")) &&
            countEvents(state, "enemyInterrupted") == 1, "Sniper can cancel the charge during windup");

    Match cover(config, {{"a", "assault", {1325, 900}, true}, {"b", "sniper", {1460, 900}, true}});
    cover.spawnEnemy("zombie_runner", Side::west, {1125, 900});
    cover.advanceTo(50);
    const auto charge = field(enemy(frame(cover)), "action");
    require(number(field(charge, "to"), "x") < 1400, "Charge telegraph stops at a closed door");
    cover.move("a", {0, 1});
    cover.advanceTo(500);
    cover.move("a", {0, 0});
    cover.advanceTo(1300);
    state = frame(cover);
    require(number(player(state, "b"), "hp") == 90 && number(field(state, "door"), "hitsRemaining") == 3,
            "Charge cannot hurt someone behind a closed door or damage the door");

    for (const bool retreat : {false, true}) {
        Match brute(config, {{"a", "assault", {2385, 990}, true}, {"b", "sniper", {2500, 1100}, true}});
        brute.spawnEnemy("zombie_brute", Side::east, {2320, 990});
        brute.advanceTo(50);
        const auto warning = field(enemy(frame(brute)), "action");
        require(text(warning, "kind") == "heavy" && number(warning, "endsAtMs") == 1150,
                "The heavy attack winds up for 1100 ms");
        if (retreat) brute.move("a", {1, 0});
        brute.advanceTo(1150);
        require(number(player(frame(brute), "a"), "hp") == (retreat ? 110 : 70), "Heavy attack rechecks range");
    }

    Match door(config, {{"a", "assault", {1540, 900}, true}, {"b", "sniper", {1660, 900}, true}});
    door.spawnEnemy("zombie_brute", Side::west, {1360, 900});
    door.advanceTo(1150);
    require(number(field(frame(door), "door"), "hitsRemaining") == 1, "Heavy attack removes two door tiers");
    door.advanceTo(3900);
    require(!boolean(field(frame(door), "door"), "closed"), "The second heavy attack breaks the shutter");
}

void tapInteraction(Match& match, std::string_view id) {
    match.interact(id, true);
    match.interact(id, false);
}

void holdInteraction(Match& match, std::initializer_list<std::string_view> helpers, Milliseconds duration) {
    const auto end = match.elapsedMs() + duration;
    while (match.elapsedMs() < end) {
        for (const auto id : helpers) match.interact(id, true);
        const auto before = match.elapsedMs();
        match.advanceTo(std::min(end, before + 100));
        require(match.elapsedMs() > before, "Rescue fixture ended before the planned hold");
    }
}

void checkSuppliesAndRescue(const std::shared_ptr<const Config>& config) {
    const std::vector<StartingPlayer> pair{{"a", "assault", {1450, 1210}, true},
                                           {"b", "sniper", {1460, 1210}, true}};
    Match supplies(quietConfig(config), pair);
    tapInteraction(supplies, "a");
    tapInteraction(supplies, "b");
    supplies.advanceTo(50);
    auto state = frame(supplies);
    require(number(field(player(state, "a"), "search"), "requiredMs") == 2400 &&
            number(player(state, "a"), "ammo") == 48, "A tap opens a 2400 ms search without granting ammo");
    supplies.advanceTo(2400);
    require(number(player(frame(supplies), "a"), "ammo") == 48, "Release keeps search active until its deadline");
    supplies.advanceTo(2450);
    state = frame(supplies);
    require(number(player(state, "a"), "ammo") == 96 && number(player(state, "b"), "ammo") == 24 &&
            number(state, "searchesCompleted") == 1, "Simultaneous completion gives 48 rounds to just the winner");
    require(countEvents(state, "supplyUsed") == 1 && number(array(state, "supplies")[0], "remainingMs") == 65000 &&
            text(event(state, "searchCancelled"), "reason") == "taken", "A contest consumes the site once");
    supplies.advanceTo(67350);
    tapInteraction(supplies, "b");
    supplies.advanceTo(67400);
    require(isNull(field(player(frame(supplies), "b"), "search")), "Cooldown prevents starting another search");
    supplies.advanceTo(67450);
    tapInteraction(supplies, "b");
    supplies.advanceTo(69900);
    require(number(player(frame(supplies), "b"), "ammo") == 72, "A new search after cooldown can earn another reward");

    for (const std::string reason : {"cancelled", "out_of_range", "damaged", "offline"}) {
        Match search(config, pair);
        if (reason == "damaged") search.spawnEnemy(commonEnemyId, Side::east, {1420, 1210});
        search.interact("a", true);
        search.advanceTo(50);
        search.interact("a", true);
        search.advanceTo(100);
        require(!isNull(field(player(frame(search), "a"), "search")), "Repeated held input does not cancel search");
        search.interact("a", false);
        if (reason == "cancelled") tapInteraction(search, "a");
        if (reason == "offline") search.setConnected("a", false);
        if (reason == "out_of_range") {
            search.move("a", {0, -1});
            search.advanceTo(500);
            search.move("a", {0, -1});
        }
        search.advanceTo(700);
        state = frame(search);
        require(isNull(field(player(state, "a"), "search")) && text(event(state, "searchCancelled"), "reason") == reason &&
                number(state, "searchesCompleted") == 0 && number(array(state, "supplies")[0], "remainingMs") == 0,
                "Interrupted search has no payout or cooldown");
    }

    auto medicineConfig = std::make_shared<Config>(*config);
    std::get<MeleeSwing>(medicineConfig->skills.at("zombie_swipe")).cooldownMs = 5000;
    Match medicine(medicineConfig, {{"a", "assault", {1780, 1218}, true}, {"b", "sniper", {1940, 1060}, true}});
    tapInteraction(medicine, "a");
    medicine.advanceTo(50);
    require(isNull(field(player(frame(medicine), "a"), "search")), "Full health preserves the medical point");
    medicine.spawnEnemy(commonEnemyId, Side::east, {1760, 1218});
    medicine.advanceTo(700);
    require(number(player(frame(medicine), "a"), "hp") == 86, "The medical fixture has a wounded player");
    tapInteraction(medicine, "a");
    medicine.advanceTo(2950);
    state = frame(medicine);
    require(number(player(state, "a"), "hp") == 110 && number(player(state, "b"), "hp") == 90 &&
            number(event(state, "supplyUsed"), "amount") == 24, "Medical search heals its owner to configured maximum HP");

    auto rescueConfig = quietConfig(config, 34);
    std::get<MeleeSwing>(rescueConfig->skills.at("zombie_swipe")).damage = 110;
    const std::vector<StartingPlayer> rescuers{{"a", "assault", {1450, 1210}, true},
                                               {"b", "gunner", {1500, 1210}, true},
                                               {"c", "sniper", {1470, 1160}, true}};
    Match revive(rescueConfig, rescuers);
    revive.spawnEnemy(commonEnemyId, Side::east, {1420, 1210});
    revive.advanceTo(650);
    state = frame(revive);
    require(boolean(player(state, "a"), "downed") && text(field(player(state, "b"), "interaction"), "kind") == "rescue",
            "An overlapping downed player takes priority over an ammo point");
    holdInteraction(revive, {"b"}, 1500);
    require(number(field(player(frame(revive), "b"), "rescue"), "elapsedMs") == 1450, "Holding interaction advances rescue");
    revive.interact("b", false);
    revive.advanceTo(revive.elapsedMs() + 50);
    require(isNull(field(player(frame(revive), "b"), "rescue")), "Releasing clears all rescue progress");

    revive.clearEvents();
    holdInteraction(revive, {"b", "c"}, 3050);
    state = frame(revive);
    require(number(player(state, "a"), "hp") == 40 && countEvents(state, "revived") == 1,
            "Two completed rescues restore one player once at 40 HP");
    require(number(array(state, "supplies")[0], "remainingMs") == 0, "The overlapping supply remains usable");

    Match hurt(rescueConfig, rescuers);
    hurt.spawnEnemy(commonEnemyId, Side::east, {1420, 1210});
    hurt.advanceTo(650);
    holdInteraction(hurt, {"b"}, 1000);
    hurt.spawnEnemy(commonEnemyId, Side::east, {1510, 1210});
    holdInteraction(hurt, {"b"}, 650);
    state = frame(hurt);
    require(number(player(state, "b"), "hp") == 15 && isNull(field(player(state, "b"), "rescue")),
            "Taking damage while rescuing resets the hold");
}

const Json& ability(const Json& state, std::string_view playerId, std::string_view skillId) {
    for (const auto& item : array(player(state, playerId), "activeSkills")) {
        if (text(item, "skillId") == skillId) return item;
    }
    throw std::runtime_error("Missing skill state " + std::string(skillId));
}

const Json& supportOf(const Json& state, std::string_view owner, std::string_view kind) {
    for (const auto& item : array(state, "supportObjects")) {
        if (text(item, "ownerPlayerId") == owner && text(item, "kind") == kind) return item;
    }
    throw std::runtime_error("Missing support object");
}

void checkHealingAndDevices(const std::shared_ptr<const Config>& config) {
    for (const auto id : {"assault", "sniper", "gunner", "medic", "engineer", "commander"}) {
        require(config->classes.find(id) != config->classes.end(), "All six formal classes are available");
    }
    auto quiet = quietConfig(config, 25);
    Match heal(quiet, {{"m", "medic", {2200, 990}, true}, {"e", "engineer", {2260, 960}, true},
                       {"c", "commander", {2320, 990}, true}});
    Json::Object ack;
    require(heal.useSkill("e", "medic_heal", "wrong", ack) == SkillError::notOwned,
            "Active support cannot be used by another class");
    require(heal.useSkill("m", "medic_heal", "heal", ack) == SkillError::noHealTarget &&
            text(ability(frame(heal), "m", "medic_heal"), "blockedReason") == "no_heal_target",
            "Full-health team exposes the failed-target state and does not consume cooldown");
    for (const auto point : {Point{2190, 990}, Point{2185, 990}, Point{2260, 950}, Point{2330, 990}}) {
        heal.spawnEnemy(commonEnemyId, Side::east, point);
    }
    heal.advanceTo(650);
    require(heal.useSkill("m", "medic_heal", "heal", ack) == SkillError::none &&
            text(Json(ack), "targetPlayerId") == "c" && number(Json(ack), "amount") == 24,
            "Healing chooses the lowest ally HP fraction and caps the gain");
    const auto healed = frame(heal);
    require(number(player(healed, "c"), "hp") == 100 && number(player(healed, "e"), "hp") == 91 &&
            number(player(healed, "m"), "hp") == 57 && number(player(healed, "m"), "ammo") == 48,
            "A lower self HP fraction does not override an ally and no ammunition is spent");
    heal.setConnected("m", false);
    heal.setConnected("m", true);
    require(heal.useSkill("m", "medic_heal", "heal", ack) == SkillError::duplicate &&
            heal.useSkill("m", "medic_heal", "second", ack) == SkillError::cooldown,
            "Heal cooldown and request deduplication survive reconnect");

    for (const bool sameDistance : {false, true}) {
        const Point a{sameDistance ? 2250.0 : 2300.0, 990};
        Match tie(quiet, {{"m", "medic", {2200, 990}, true}, {"a", "commander", a, true},
                          {"b", "commander", {2150, 990}, true}});
        tie.spawnEnemy(commonEnemyId, Side::east, a + Point{10, 0});
        tie.spawnEnemy(commonEnemyId, Side::east, {2140, 990});
        tie.advanceTo(650);
        ack.clear();
        require(tie.useSkill("m", "medic_heal", "heal", ack) == SkillError::none &&
                text(Json(ack), "targetPlayerId") == (sameDistance ? "a" : "b"),
                "Equal HP fractions use distance and then original join order");
    }

    Match covered(quiet, {{"m", "medic", {1365, 900}, true}, {"c", "commander", {1460, 900}, true}});
    covered.spawnEnemy(commonEnemyId, Side::east, {1355, 900});
    covered.spawnEnemy(commonEnemyId, Side::east, {1470, 900});
    covered.advanceTo(650);
    ack.clear();
    require(covered.useSkill("m", "medic_heal", "self", ack) == SkillError::none &&
            text(Json(ack), "targetPlayerId") == "m", "Closed garage door blocks ally healing and allows self fallback");

    auto lethal = quietConfig(config, 25);
    std::get<MeleeSwing>(lethal->skills.at("zombie_swipe")).damage = 120;
    Match downed(lethal, {{"m", "medic", {2200, 990}, true}, {"c", "commander", {2320, 990}, true}});
    downed.spawnEnemy(commonEnemyId, Side::east, {2190, 990});
    downed.advanceTo(650);
    require(downed.useSkill("m", "medic_heal", "downed", ack) == SkillError::downed,
            "A downed caster cannot use a support skill");

    Match device(config, {{"e", "engineer", {2140, 990}, true}, {"g", "gunner", {2160, 990}, true},
                          {"second", "engineer", {2140, 990}, true}});
    device.spawnEnemy(commonEnemyId, Side::east, {2060, 990});
    ack.clear();
    require(device.useSkill("e", "engineer_slow_device", "device", ack) == SkillError::none,
            "Engineer places its configured device");
    device.advanceTo(50);
    auto state = frame(device);
    require(number(array(state, "slowFields")[0], "x") == 2140 &&
            std::abs(number(enemy(state), "x") - 2064.875) < 0.001 &&
            number(enemy(state), "slowMultiplier") == 0.65, "Foot placement changes authoritative enemy speed");
    ack.clear();
    require(device.useSkill("second", "engineer_slow_device", "device", ack) == SkillError::none,
            "A second engineer can deploy into the same area");
    device.advanceTo(100);
    state = frame(device);
    require(array(state, "slowFields").size() == 2 && number(enemy(state), "slowMultiplier") == 0.65 &&
            std::abs(number(enemy(state), "x") - 2069.75) < 0.001,
            "Two overlapping fields slow the enemy once");
    shootTarget(device, "g");
    require(number(enemy(frame(device)), "slowMultiplier") == 0.6 && number(player(frame(device), "e"), "ammo") == 54,
            "Overlapping hit and device slow use the stronger effect");

    for (const auto time : {500, 900, 1350}) {
        device.move("e", {1, 0});
        device.advanceTo(time);
    }
    require(number(enemy(frame(device)), "slowMultiplier") == 0.65,
            "Expired hit slow leaves the field slowdown in effect");
    device.move("e", {});
    device.advanceTo(2350);
    state = frame(device);
    const auto xAfterExit = number(enemy(state), "x");
    require(xAfterExit > 2250 && array(state, "slowFields").size() == 2 &&
            number(enemy(state), "slowMultiplier") == 1, "Leaving the radius restores speed before either field expires");
    device.advanceTo(2400);
    require(std::abs(number(enemy(frame(device)), "x") - xAfterExit - 7.5) < 0.001,
            "An enemy outside the field pursues at full speed");

    auto deployLimit = quietConfig(config);
    std::get<DeploySlowField>(deployLimit->skills.at("engineer_slow_device")).timing.cooldownMs = 50;
    Match obstacle(deployLimit, {{"e", "engineer", {1365, 900}, true}, {"g", "gunner", {1480, 900}, true}});
    obstacle.spawnEnemy(commonEnemyId, Side::east, {1460, 900});
    ack.clear();
    require(obstacle.useSkill("e", "engineer_slow_device", "first", ack) == SkillError::none, "Device deployed");
    obstacle.advanceTo(50);
    require(obstacle.useSkill("e", "engineer_slow_device", "above-cap", ack) == SkillError::deployLimit &&
            number(enemy(frame(obstacle)), "slowMultiplier") == 1, "Device limit and closed-door blocking are authoritative");
    obstacle.advanceTo(10000);
    require(array(frame(obstacle), "slowFields").empty(), "Device is removed on the expiry step");
}

void checkDropTimers(const std::shared_ptr<const Config>& config) {
    Match match(quietConfig(config), {{"c", "commander", {2000, 900}, true}, {"a", "assault", {2000, 900}, true}});
    Json::Object ack;
    require(match.useSkill("c", "commander_ammo_crate", "ammo", ack) == SkillError::none, "Ammo crate called");
    ack.clear();
    require(match.useSkill("c", "commander_supply_crate", "supply", ack) == SkillError::none, "Supply crate called");
    auto state = frame(match);
    const auto& ammo = supportOf(state, "c", "ammo_crate");
    const auto& supply = supportOf(state, "c", "supply_crate");
    require(text(ammo, "state") == "waiting" && number(ammo, "availableAtMs") == 600 &&
            number(ammo, "expiresAtMs") == 20600 && text(supply, "state") == "waiting" &&
            number(supply, "availableAtMs") == 1000 && number(supply, "expiresAtMs") == 26000,
            "Delivery and expiry use the actual crate settings");

    match.advanceTo(550);
    match.interact("a", true);
    match.advanceTo(600);
    state = frame(match);
    require(text(supportOf(state, "c", "ammo_crate"), "state") == "available" &&
            number(player(state, "a"), "ammo") == 48 && number(state, "teamSupplyVouchers") == 0,
            "A press just before landing cannot claim on the landing step");
    match.interact("a", true);
    match.advanceTo(650);
    require(number(player(frame(match), "a"), "ammo") == 48, "Holding the input cannot claim after landing");
    match.interact("a", false);
    tapInteraction(match, "a");
    match.advanceTo(700);
    require(number(player(frame(match), "a"), "ammo") == 66, "A fresh press after landing claims ammunition");

    match.advanceTo(950);
    tapInteraction(match, "a");
    match.advanceTo(1000);
    require(number(frame(match), "teamSupplyVouchers") == 0, "A premature supply tap does not award a voucher");
    tapInteraction(match, "a");
    match.advanceTo(1050);
    require(number(frame(match), "teamSupplyVouchers") == 1, "A fresh press after supply landing grants the voucher");
    match.advanceTo(20600);
    require(array(frame(match), "supportObjects").size() == 1, "Ammo box expires twenty seconds from landing");
    match.advanceTo(26000);
    require(array(frame(match), "supportObjects").empty(), "Supply box expires twenty-five seconds from landing");
}

void checkCratesAndVouchers(const std::shared_ptr<const Config>& config) {
    Match match(quietConfig(config), {{"a", "commander", {1450, 1210}, true}, {"b", "commander", {1450, 1210}, true},
                                     {"c", "commander", {1450, 1210}, true}, {"d", "commander", {1450, 1210}, true}});
    Json::Object ack;
    for (const auto id : {"a", "b", "c"}) {
        ack.clear();
        require(match.useSkill(id, "commander_supply_crate", "supply", ack) == SkillError::none &&
                number(Json(ack), "usesRemaining") == 2, "Independent supply casts debit personal quantities");
    }
    ack.clear();
    require(match.useSkill("a", "commander_ammo_crate", "ammo", ack) == SkillError::none &&
            number(Json(ack), "usesRemaining") == 3, "Ammo uses and cooldown are independent of the supply skill");
    match.advanceTo(1000);
    tapInteraction(match, "a");
    tapInteraction(match, "b");
    match.advanceTo(1050);
    auto state = frame(match);
    require(number(player(state, "a"), "ammo") == 60 && number(player(state, "b"), "ammo") == 42 &&
            countEvents(state, "supportClaimed") == 1 && isNull(field(player(state, "b"), "search")) &&
            text(supportOf(state, "a", "ammo_crate"), "state") == "claimed",
            "Same-distance ammo wins and a contested tap cannot fall back to map search");
    tapInteraction(match, "a");
    match.advanceTo(1100);
    tapInteraction(match, "a");
    match.advanceTo(1150);
    state = frame(match);
    require(number(state, "teamSupplyVouchers") == 2 &&
            text(supportOf(state, "c", "supply_crate"), "waitingReason") == "voucher_capacity" &&
            match.useSkill("d", "commander_supply_crate", "blocked", ack) == SkillError::voucherFull &&
            number(ability(state, "d", "commander_supply_crate"), "usesRemaining") == 3,
            "Full inventory makes spilled crates wait and rejects new supply casts without charging uses");

    tapInteraction(match, "a");
    match.advanceTo(3600);
    state = frame(match);
    const auto cooldown = number(array(state, "supplies")[0], "availableAtMs");
    require(number(state, "teamSupplyVouchers") == 2 && number(player(state, "a"), "ammo") == 156 &&
            boolean(array(state, "supplies")[0], "voucherAvailable"), "Ordinary search pays without spending a voucher");
    match.clearEvents();
    tapInteraction(match, "a");
    tapInteraction(match, "b");
    match.advanceTo(3650);
    state = frame(match);
    require(boolean(field(player(state, "a"), "search"), "useVoucher") && number(state, "teamSupplyVouchers") == 2,
            "Voucher searches do not predebit inventory");
    match.advanceTo(6050);
    state = frame(match);
    require(number(state, "teamSupplyVouchers") == 1 && countEvents(state, "supplyUsed") == 1 &&
            boolean(event(state, "supplyUsed"), "usedVoucher") &&
            number(array(state, "supplies")[0], "availableAtMs") == cooldown &&
            !boolean(array(state, "supplies")[0], "voucherAvailable") &&
            text(supportOf(state, "c", "supply_crate"), "state") == "available",
            "One contest winner spends one voucher without shifting cooldown and releases the waiting crate");
    tapInteraction(match, "b");
    match.advanceTo(6100);
    tapInteraction(match, "b");
    match.advanceTo(6150);
    require(number(frame(match), "teamSupplyVouchers") == 2 && isNull(field(player(frame(match), "b"), "search")),
            "Any further tap cannot redeem twice in the same natural cooldown");

    Match limits(quietConfig(config), {{"a", "commander", {1500, 900}, true}, {"b", "assault", {1650, 900}, true}});
    for (int i = 0; i < 4; ++i) {
        limits.advanceTo(i * 65000);
        ack.clear();
        require(limits.useSkill("a", "commander_ammo_crate", "ammo-" + std::to_string(i), ack) == SkillError::none,
                "Full personal ammo allowances are usable");
    }
    limits.advanceTo(260000);
    state = frame(limits);
    require(limits.useSkill("a", "commander_ammo_crate", "exhausted", ack) == SkillError::exhausted &&
            text(ability(state, "a", "commander_ammo_crate"), "state") == "exhausted" &&
            array(state, "supportObjects").empty(), "Expiry removes boxes and never refunds an exhausted entitlement");
}

void checkVoucherEdges(const std::shared_ptr<const Config>& config) {
    auto fixture = quietConfig(config);
    auto& supplies = fixture->levels.at(std::string(defaultLevelId)).supplies;
    supplies[0].durationMs = supplies[1].durationMs = 100;
    supplies[0].cooldownMs = 4000;
    Match race(fixture, {{"a", "assault", {1450, 1210}, true}, {"b", "gunner", {2140, 990}, true},
                         {"c", "commander", {1450, 1210}, true}});
    tapInteraction(race, "a");
    tapInteraction(race, "b");
    race.advanceTo(150);
    Json::Object ack;
    require(race.useSkill("c", "commander_supply_crate", "one", ack) == SkillError::none,
            "Fixture supplies one shared voucher");
    race.advanceTo(1150);
    tapInteraction(race, "c");
    race.advanceTo(1200);
    tapInteraction(race, "b");
    race.advanceTo(1250);
    race.setConnected("b", false);
    race.setConnected("b", true);
    require(number(frame(race), "teamSupplyVouchers") == 1 &&
            isNull(field(player(frame(race), "b"), "search")), "Interrupted voucher search reserves nothing");

    tapInteraction(race, "a");
    tapInteraction(race, "b");
    race.advanceTo(1300);
    race.clearEvents();
    race.advanceTo(1400);
    auto state = frame(race);
    require(number(state, "teamSupplyVouchers") == 0 && countEvents(state, "supplyUsed") == 1 &&
            text(event(state, "supplyUsed"), "playerId") == "a" && text(event(state, "searchCancelled"), "reason") == "no_voucher",
            "Different sites competing for the final voucher award only the first join-order completion");

    auto expiresConfig = quietConfig(config);
    auto& store = expiresConfig->levels.at(std::string(defaultLevelId)).supplies[0];
    store.durationMs = 100;
    store.cooldownMs = 1400;
    Match expires(expiresConfig, {{"a", "assault", {1450, 1210}, true}, {"c", "commander", {1450, 1210}, true}});
    tapInteraction(expires, "a");
    expires.advanceTo(150);
    ack.clear();
    require(expires.useSkill("c", "commander_supply_crate", "start", ack) == SkillError::none, "One voucher deployed");
    expires.advanceTo(1150);
    tapInteraction(expires, "c");
    expires.advanceTo(1450);
    tapInteraction(expires, "a");
    expires.advanceTo(1500);
    require(boolean(field(player(frame(expires), "a"), "search"), "useVoucher"),
            "Search started during the last fifty milliseconds of cooldown");
    expires.clearEvents();
    expires.advanceTo(1600);
    state = frame(expires);
    require(number(state, "teamSupplyVouchers") == 1 && !boolean(event(state, "supplyUsed"), "usedVoucher") &&
            number(array(state, "supplies")[0], "availableAtMs") == 3000,
            "Natural recovery before completion leaves the voucher in stock and starts a new cooldown");

    auto hurtConfig = quietConfig(config, 25);
    hurtConfig->levels.at(std::string(defaultLevelId)).supplies[0].durationMs = 1000;
    Match hurt(hurtConfig, {{"a", "assault", {1450, 1210}, true}, {"c", "commander", {1510, 1210}, true}});
    tapInteraction(hurt, "a");
    hurt.advanceTo(1050);
    ack.clear();
    require(hurt.useSkill("c", "commander_supply_crate", "start", ack) == SkillError::none,
            "Commander can deploy a voucher beside a cooling supply site");
    hurt.advanceTo(2050);
    tapInteraction(hurt, "c");
    hurt.advanceTo(2100);
    tapInteraction(hurt, "a");
    hurt.advanceTo(2150);
    require(boolean(field(player(frame(hurt), "a"), "search"), "useVoucher"),
            "Assault starts a voucher search after a teammate's pickup");
    hurt.clearEvents();
    hurt.spawnEnemy(commonEnemyId, Side::east, {1440, 1210});
    hurt.advanceTo(3150);
    state = frame(hurt);
    require(isNull(field(player(state, "a"), "search")) && number(player(state, "a"), "ammo") == 96 &&
            number(player(state, "a"), "hp") == 86 && number(state, "teamSupplyVouchers") == 1 &&
            countEvents(state, "supplyUsed") == 0 &&
            text(event(state, "searchCancelled"), "reason") == "damaged",
            "Enemy damage interrupts voucher search without dispensing the reward or spending the voucher");
}

void checkProgression(const std::shared_ptr<const Config>& config) {
    auto quiet = quietConfig(config);
    quiet->enemies.at("zombie_common").maxHp = 1;
    const std::vector<StartingPlayer> pair{{"a", "assault", {2210, 990}, true},
                                           {"b", "sniper", {2190, 990}, true}};
    Match match(quiet, pair);
    Json::Object response;
    require(match.allocate("a", Stat::mobility, "first", response) == AllocationError::noPoints,
            "Allocation with zero points cannot spend");

    const auto killOne = [&](std::string_view who) {
        match.spawnEnemy(commonEnemyId, Side::east, {2420, 990});
        shootTarget(match, who);
    };
    killOne("a");
    killOne("b");
    match.setConnected("b", false);
    match.advanceTo(400);
    killOne("a");
    auto state = frame(match);
    const auto a = field(player(state, "a"), "progression");
    const auto b = field(player(state, "b"), "progression");
    require(number(state, "teamKills") == 3 && number(a, "xp") == 30 && number(b, "xp") == 30 &&
            number(a, "kills") == 2 && number(b, "kills") == 1 &&
            number(a, "unspentPoints") == 1 && number(b, "unspentPoints") == 1,
            "Three kills award both teammates XP while personal kills follow the final hit");

    require(match.allocate("a", Stat::firepower, "first", response) == AllocationError::none &&
            number(Json(response), "damage") == 34, "One firepower point really raises the base shot from 30 to 34");
    require(match.allocate("a", Stat::mobility, "extra", response) == AllocationError::noPoints,
            "One personal point cannot be spent twice with different IDs");
    match.setConnected("a", false);
    match.setConnected("a", true);
    require(match.allocate("a", Stat::vitality, "first", response) == AllocationError::duplicate,
            "Reconnect keeps the record of successful allocation requests");
    match.setConnected("b", true);
    require(match.allocate("b", Stat::vitality, "health", response) == AllocationError::none &&
            number(Json(response), "maxHp") == 106 && number(player(frame(match), "b"), "hp") == 106,
            "Vitality raises actual maximum and current health for the allocating player");

    for (int i = 0; i < 5; ++i) {
        match.advanceTo(match.elapsedMs() + 400);
        killOne("a");
        require(number(event(frame(match), "shot"), "damage") == 34, "Firepower is applied to real shots");
    }
    require(match.allocate("a", Stat::mobility, "move", response) == AllocationError::none &&
            std::abs(number(Json(response), "moveSpeed") - 256.8) < 0.0001,
            "Mobility updates the effective movement speed");
    const auto before = position(player(frame(match), "a"));
    match.move("a", {1, 0});
    match.advanceTo(match.elapsedMs() + 50);
    require(std::abs(position(player(frame(match), "a")).x - before.x - 12.84) < 0.001,
            "Mobility affects authoritative distance per step");

    match.removePlayer("b");
    match.advanceTo(match.elapsedMs() + 400);
    killOne("a");
    match.removePlayer("a");
    state = frame(match);
    const auto& settled = array(field(state, "result"), "players");
    require(number(field(state, "result"), "teamKills") == 9 && settled.size() == 2 &&
            number(field(settled[0], "progression"), "xp") == 80 &&
            number(field(settled[0], "progression"), "kills") == 1,
            "A departed player stops gaining XP and retains their score in the result");

    auto cap = quietConfig(config);
    cap->enemies.at("zombie_common").maxHp = 1;
    cap->levels.at(std::string(defaultLevelId)).progression.thresholds = {2, 4, 6, 8, 10};
    Match capped(cap, pair);
    capped.spawnEnemy(commonEnemyId, Side::east, {2420, 990});
    shootTarget(capped, "a");
    for (const std::string id : {"cap-1", "cap-2", "cap-3"}) {
        require(capped.allocate("a", Stat::firepower, id, response) == AllocationError::none, "Each rank up to three can be allocated");
    }
    require(capped.allocate("a", Stat::firepower, "cap-4", response) == AllocationError::capped &&
            number(field(player(frame(capped), "a"), "progression"), "unspentPoints") == 2 &&
            isNull(field(field(player(frame(capped), "a"), "progression"), "nextLevelXp")),
            "Capped rank rejects without spending and max level has no further threshold");
}

void checkFourPlayerFinalWave(const std::shared_ptr<const Config>& config) {
    auto quiet = quietConfig(config);
    quiet->levels.at(std::string(defaultLevelId)).maxAlivePerPlayer = 30;
    Match match(quiet, {
        {"a", "assault", {1456, 900}, true}, {"g", "gunner", {1552, 900}, true},
        {"s", "sniper", {1648, 900}, true}, {"b", "assault", {1744, 900}, true},
    });
    const auto& lastWave = quiet->levels.at(std::string(defaultLevelId)).waves.back();
    match.advanceTo(lastWave.startsAtMs - simulationStepMs);
    const auto before = frame(match);
    for (const auto id : {"a", "g", "s", "b"}) {
        match.move(id, {0, 1});
        match.fire(id, true, {-1, 0});
    }
    match.advanceTo(lastWave.startsAtMs);
    const auto first = frame(match);
    require(number(array(first, "waves")[5], "spawned") == 4 && countEvents(first, "shot") == 4,
            "All four players can fire when the final wave starts");
    for (const auto id : {"a", "g", "s", "b"}) {
        require(number(player(first, id), "y") > number(player(before, id), "y"),
                "Movement proceeds for all four players during firing");
        match.fire(id, false, {});
    }
    match.advanceTo(lastWave.batches.back().atMs);
    require(number(array(frame(match), "waves")[5], "spawned") == 28,
            "The four-player final wave reaches 28 enemies");
    match.advanceTo(config->levels.at(std::string(defaultLevelId)).durationMs);
    require(text(field(frame(match), "result"), "outcome") == "win", "Four-player simulation reaches the dawn clock");
}

void checkResults(const std::shared_ptr<const Config>& config) {
    auto decisive = quietConfig(config, 32);
    auto& melee = std::get<MeleeSwing>(decisive->skills.at("zombie_swipe"));
    melee.windupMs = 50;
    melee.damage = 150;
    const std::vector<StartingPlayer> players{{"a", "assault", {500, 300}, true},
                                              {"b", "sniper", {2000, 1200}, true}};
    for (const bool fallsAtDawn : {false, true}) {
        Match match(decisive, players);
        match.spawnEnemy(commonEnemyId, Side::east, {510, 300});
        match.advanceTo(config->levels.at(std::string(defaultLevelId)).durationMs - 100);
        require(!match.ended() && boolean(player(frame(match), "a"), "downed"), "Standing teammate keeps the team in the game");
        if (fallsAtDawn) match.spawnEnemy(commonEnemyId, Side::east, {2010, 1200});
        match.advanceTo(config->levels.at(std::string(defaultLevelId)).durationMs);
        const auto state = frame(match);
        const auto& result = field(state, "result");
        require(number(state, "remainingMs") == 0 && text(result, "outcome") == (fallsAtDawn ? "loss" : "win"),
                "If the last player falls on the dawn step it is a loss, otherwise the whole team wins");
        require(text(result, "reason") == (fallsAtDawn ? "team_down" : "dawn"), "Dawn resolution exposes its reason");
    }
    Match early(decisive, players);
    early.spawnEnemy(commonEnemyId, Side::east, {510, 300});
    early.spawnEnemy(commonEnemyId, Side::east, {2010, 1200});
    early.advanceTo(config->levels.at(std::string(defaultLevelId)).durationMs);
    require(early.ended() && early.elapsedMs() == 100 && text(field(frame(early), "result"), "reason") == "team_down",
            "A team wipe ends the match immediately");
    Match leaving(decisive, players);
    leaving.removePlayer("a");
    leaving.removePlayer("b");
    require(leaving.ended() && text(field(frame(leaving), "result"), "reason") == "team_left",
            "The last permanent departure ends the match");
}

struct Transcript {
    void receive(int connection, std::string_view text) {
        const auto message = parseJson(text);
        require(bool(message), "Server sends valid JSON");
        byClient[connection].push_back(*message);
    }

    Json last(int connection, std::string_view type) const {
        const auto& messages = byClient.at(connection);
        const auto found = std::find_if(messages.rbegin(), messages.rend(), [type](const Json& item) {
            return text(item, "type") == type;
        });
        if (found == messages.rend()) throw std::runtime_error("No message of type " + std::string(type));
        return *found;
    }

    std::map<int, std::vector<Json>> byClient;
};

void checkReconnect(const std::filesystem::path& directory) {
    Transcript wire;
    Game game(directory, [&wire](int connection, std::string_view response) { wire.receive(connection, response); });
    const Game::Clock::time_point base = Game::Clock::time_point{} + 1h;
    const auto send = [&](int connection, Milliseconds ms, Json::Object message) {
        game.receive(connection, Json(std::move(message)).dump(), base + std::chrono::milliseconds(ms));
    };
    send(1, 0, {{"type", "room.create"}, {"name", "Host"}});
    const auto created = wire.last(1, "room.state");
    const auto code = text(created, "roomCode");
    const auto host = text(created, "selfPlayerId");
    const auto token = text(created, "resumeToken");
    send(2, 0, {{"type", "room.join"}, {"name", "Guest"}, {"roomCode", code}});
    const auto joined = wire.last(2, "room.state");
    const auto guest = text(joined, "selfPlayerId");
    const auto guestToken = text(joined, "resumeToken");
    require(token.size() == 32 && guestToken != token && joined.dump().find(token) == std::string::npos,
            "Session tokens are per player and only sent to their recipients");
    send(1, 0, {{"type", "player.selectClass"}, {"classId", "assault"}});
    send(2, 0, {{"type", "player.selectClass"}, {"classId", "sniper"}});
    send(1, 0, {{"type", "match.start"}});
    send(1, 0, {{"type", "player.move"}, {"dx", 1}, {"dy", 0}});
    game.update(base + 200ms);
    const auto before = wire.last(1, "match.state");
    const auto guestBefore = wire.last(2, "match.state");
    require(field(before, "ammoWaypoint").dump() == field(guestBefore, "ammoWaypoint").dump() &&
            array(before, "supplies").empty() && array(guestBefore, "supplies").empty(),
            "Game broadcasts the same coarse waypoint to both connections while the exact sites remain hidden");
    send(1, 200, {{"type", "player.look"}, {"held", true}, {"dx", 0}, {"dy", -1}});
    game.disconnect(1, base + 200ms);
    const auto hostChange = wire.last(2, "room.state");
    require(text(hostChange, "hostPlayerId") == guest && !boolean(player(hostChange, host), "connected"),
            "On disconnect, the earliest online player becomes host");
    send(2, 250, {{"type", "player.move"}, {"dx", -1}, {"dy", 0}});
    game.update(base + 1000ms);
    const auto offline = wire.last(2, "match.state");
    require(number(offline, "elapsedMs") == 1000 && array(offline, "team").size() == 2 &&
            number(player(guestBefore, guest), "x") > number(player(offline, guest), "x"),
            "Offline avatar stops while the other player's movement and clock continue");

    send(3, 1000, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", token}, {"requestId", "resume"}});
    const auto resumedRoom = wire.last(3, "room.state");
    const auto resumed = wire.last(3, "match.started");
    require(text(resumedRoom, "selfPlayerId") == host && text(resumedRoom, "hostPlayerId") == guest &&
            text(resumedRoom, "resumeToken") == token && text(resumedRoom, "requestId") == "resume",
            "Resume preserves the same participant and current host");
    require(number(resumed, "elapsedMs") == 1000 && array(resumed, "team").size() == 2 &&
            number(player(resumed, host), "x") == number(player(before, host), "x") &&
            number(player(resumed, host), "ammo") == number(player(before, host), "ammo") &&
            number(field(player(resumed, host), "facing"), "y") == -1 &&
            boolean(player(resumed, host), "connected") && !isNull(field(resumed, "map")),
            "Resume preserves position, inventory and facing and returns the locked map");
    send(4, 1000, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", token}});
    require(text(wire.last(4, "error"), "code") == "SESSION_ACTIVE", "A second connection cannot duplicate a live avatar");

    game.disconnect(2, base + 1100ms);
    game.disconnect(3, base + 1100ms);
    game.update(base + 1500ms);
    send(2, 1500, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", guestToken}});
    send(3, 1500, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", token}});
    require(text(wire.last(2, "room.state"), "selfPlayerId") == guest &&
            number(wire.last(2, "match.started"), "elapsedMs") == 1500,
            "All offline players keep their own windows while the running clock advances");

    game.disconnect(3, base + 2s);
    game.update(base + 62050ms);
    send(4, 62050, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", token}});
    require(text(wire.last(4, "error"), "code") == "RESUME_EXPIRED", "The old token is rejected after sixty seconds");
    const auto roomAfterExpiry = wire.last(2, "room.state");
    require(array(roomAfterExpiry, "players").size() == 1, "Expired avatars are removed from the retained roster");

    game.disconnect(2, base + 63000ms);
    game.update(base + 64000ms);
    send(5, 64000, {{"type", "room.resume"}, {"roomCode", code}, {"resumeToken", guestToken}});
    const auto guestRestored = wire.last(5, "room.state");
    require(text(guestRestored, "selfPlayerId") == guest, "The last retained player resumes their original character");
    if (text(guestRestored, "phase") == "running") {
        require(number(wire.last(5, "match.started"), "elapsedMs") == 64000,
                "The original clock continues after the last player temporarily disconnects");
    } else {
        require(!isNull(field(wire.last(5, "match.ended"), "result")),
                "A player returning after defeat can recover the original result");
    }

    game.update(base + 480s);
    const auto final = wire.last(5, "match.ended");
    const auto countFinals = [&wire]() {
        const auto& messages = wire.byClient.at(5);
        return std::count_if(messages.begin(), messages.end(), [](const Json& message) {
            return text(message, "type") == "match.ended";
        });
    };
    game.update(base + 481s);
    require(countFinals() == 1 && !isNull(field(final, "result")), "A connected player receives one final result");
    send(5, 481000, {{"type", "room.leave"}});
    send(5, 481000, {{"type", "room.create"}, {"name", "Next game"}});
    require(text(wire.last(5, "room.state"), "phase") == "lobby", "The player can leave and start a new lobby");
}

std::shared_ptr<Config> districtFixture(const std::shared_ptr<const Config>& current) {
    auto copy = std::make_shared<Config>(*current);
    auto& level = copy->levels.at(std::string(defaultLevelId));
    level.preplaced.clear();
    level.wandering.clear();
    level.waves.clear();
    return copy;
}

const Json* enemyBy(const Json& state, std::string_view id) {
    for (const auto& item : array(state, "enemies")) if (text(item, "enemyId") == id) return &item;
    return nullptr;
}

const Json& knownEnemy(const Json& state, std::string_view id) {
    const auto* entry = enemyBy(state, id);
    if (!entry) throw std::runtime_error("Missing expected enemy " + std::string(id));
    return *entry;
}

const LevelDefinition& districtLevel(const Config& config) {
    return config.levels.at(std::string(defaultLevelId));
}

void checkRepairVan(const std::shared_ptr<const Config>& config) {
    const auto fixture = districtFixture(config);
    const auto& district = districtLevel(*fixture).district();
    const auto& walls = array(district.display(), "walls");
    const auto van = std::find_if(walls.begin(), walls.end(), [](const Json& wall) {
        return text(wall, "id") == "garage-repair-van";
    });
    require(van != walls.end() && number(*van, "x") == 14344 && number(*van, "y") == 14316 &&
            number(*van, "width") == 144 && number(*van, "height") == 64,
            "The published garage wall list must contain the approved repair van footprint");

    const Point west{14314, 14348}, east{14544, 14348}, aisle{14314, 14436};
    const double r = district.playerRadius;
    for (bool closed : {false, true}) {
        require(district.slide({14416, 14436}, {0, -200}, r, closed).y == 14380 + r &&
                district.slide(west, {300, 0}, r, closed).x == 14344 - r &&
                district.slide(east, {-300, 0}, r, closed).x == 14488 + r,
                "The van blocks the south side and both ends, even on long moves");
        require(district.slide(aisle, {0, -200}, r, closed).y == 14316 + r &&
                district.slide(aisle, {398, 0}, r, closed).x == 14712,
                "The west gap reaches the north wall and the spawn aisle still leads through the east passage");
        require(district.slide(aisle, {-94, 0}, r, closed).x == (closed ? 14284 + r : 14220) &&
                std::isfinite(district.obstructionDistance(aisle, {-1, 0}, 94, closed)) == closed,
                "Only the west shutter gates movement and sight along the spawn aisle");
        const auto travel = district.straightTravel(east, {-1, 0}, 300, district.enemyRadius, closed);
        require(std::abs(east.x - travel - (14488 + district.enemyRadius)) < 0.01,
                "A charge stops at the van with enemy clearance regardless of shutter state");
    }

    Match chase(fixture, {{"west", "sniper", west, true}});
    chase.spawnEnemy(commonEnemyId, Side::east, east);
    shot(chase, "west", {1, 0});
    const Json view(chase.snapshot(true, "west"));
    const auto& blocked = event(view, "shot");
    require(!enemyBy(view, "e1") && boolean(blocked, "blocked") && number(blocked, "damage") == 0 &&
            number(field(blocked, "to"), "x") == 14344 &&
            number(enemy(frame(chase)), "hp") == fixture->enemies.at(std::string(commonEnemyId)).maxHp,
            "The near face is visible and stops a shot without exposing or damaging the enemy beyond the van");

    bool passedSouth = false, reached = false;
    for (int ms = simulationStepMs; ms <= 5000; ms += simulationStepMs) {
        chase.advanceTo(ms);
        const auto state = frame(chase);
        const auto& foe = knownEnemy(state, "e1");
        const auto at = position(foe);
        require(district.openGround(at, true, district.enemyRadius - 0.001),
                "The pursuing enemy must keep its entire footprint outside the van and walls");
        if (at.x >= 14344 && at.x <= 14488 && at.y >= 14380 + district.enemyRadius) passedSouth = true;
        if (!isNull(field(foe, "swing"))) {
            reached = text(field(foe, "swing"), "targetPlayerId") == "west" && at.x < 14344;
            break;
        }
    }
    require(passedSouth && reached, "The enemy must round the south side and reach the player in the west gap");

    Match clear(fixture, {{"west", "sniper", aisle, true}});
    clear.spawnEnemy(commonEnemyId, Side::east, {east.x, aisle.y});
    shot(clear, "west", {1, 0});
    const Json openView(clear.snapshot(true, "west"));
    require(enemyBy(openView, "e1") && number(event(openView, "shot"), "damage") > 0,
            "The same sight line and shot remain clear south of the van");
}

void checkDistrictVision(const std::shared_ptr<const Config>& config) {
    const auto base = districtFixture(config);
    const Point at{5000, 5000};
    const Point forward = unit({1, -1}), orthogonal = unit({1, 1});
    const auto offAxis = [&](double radius, double degrees) {
        const double radians = degrees * 3.14159265358979323846 / 180;
        return at + forward * (radius * std::cos(radians)) + orthogonal * (radius * std::sin(radians));
    };
    Match vision(base, {{"e", "engineer", at, true}, {"s", "sniper", at, true},
                         {"b", "medic", at - forward * 310, true}});
    for (const auto point : {offAxis(480, 0), offAxis(481, 0), offAxis(340, 60), offAxis(340, -60),
                             offAxis(340, 61), offAxis(340, -61), offAxis(700, 0), offAxis(340, 180)}) {
        vision.spawnEnemy(commonEnemyId, Side::east, point);
    }
    vision.look("e", true, forward);
    vision.look("s", true, forward);
    vision.look("b", true, forward * -1);
    const Json engineered(vision.snapshot(true, "e")), scoped(vision.snapshot(true, "s")), back(vision.snapshot(true, "b"));
    require(enemyBy(engineered, "e1") && !enemyBy(engineered, "e2") && enemyBy(scoped, "e2") &&
            !enemyBy(engineered, "e7") && enemyBy(scoped, "e7"), "Class sight ranges include the boundary and differ by class");
    require(enemyBy(engineered, "e3") && enemyBy(engineered, "e4") && !enemyBy(engineered, "e5") && !enemyBy(engineered, "e6"),
            "Both sixty-degree boundaries are inclusive in world coordinates");
    require(!enemyBy(engineered, "e8") && enemyBy(back, "e8") && array(engineered, "team").size() == 3 &&
            array(engineered, "players").size() == 2 && !array(engineered, "team")[2].find("x"),
            "Opposite views are independent and the common roster has no poses");
    require(knownEnemy(engineered, "e1").dump() == knownEnemy(scoped, "e1").dump(),
            "Shared visibility carries the same instance at the same instant");

    const auto ammo = number(player(engineered, "e"), "ammo");
    vision.move("e", {0, 1});
    vision.advanceTo(50);
    auto state = Json(vision.snapshot(true, "e"));
    require(number(field(player(state, "e"), "facing"), "x") > 0 &&
            number(player(state, "e"), "y") > at.y && number(player(state, "e"), "ammo") == ammo,
            "Explicit look defeats movement facing while movement and ammunition preserve their rules");
    vision.fire("e", true, {-1, 0});
    vision.advanceTo(100);
    require(number(field(player(Json(vision.snapshot(true, "e")), "e"), "facing"), "x") == -1,
            "A held shot takes facing priority");
    vision.fire("e", false, {});
    vision.look("e", false, {});
    vision.advanceTo(150);
    require(number(field(player(Json(vision.snapshot(true, "e")), "e"), "facing"), "y") == 1,
            "Movement recovers facing when both directional actions end");
    vision.move("e", {});
    vision.advanceTo(800);
    require(number(field(player(Json(vision.snapshot(true, "e")), "e"), "facing"), "y") == 1,
            "Standing still preserves the last direction");

    const auto& district = districtLevel(*base).district();
    const auto doorY = district.door.y + district.door.height / 2;
    const Point observer{district.door.x - 200, doorY};
    Match gate(base, {{"west", "sniper", observer, true},
                     {"inside", "assault", {district.door.x + 55, doorY}, true}});
    gate.spawnEnemy("zombie_brute", Side::west, {district.door.x - 26, doorY});
    auto before = Json(gate.snapshot(true, "west"));
    require(array(before, "players").size() == 1 && array(before, "team").size() == 2 && enemyBy(before, "e1"),
            "A closed door blocks the teammate beyond it while its near side remains visible");
    gate.advanceTo(12000);
    auto opened = Json(gate.snapshot(true, "west"));
    require(!boolean(field(opened, "door"), "closed") && array(opened, "players").size() == 2,
            "The broken door restores the line of sight");
}

void checkPersistentEnemies(const std::shared_ptr<const Config>& config) {
    auto base = districtFixture(config);
    auto& level = base->levels.at(std::string(defaultLevelId));
    level.preplaced = {{std::string(commonEnemyId), 4, 0, {{4400, 5000}, {13600, 6000}, {22580, 19500}, {24600, 25800}}}};
    const std::vector<StartingPlayer> observers{
        {"a", "sniper", {5000, 5000}, true}, {"b", "sniper", {13000, 6000}, true},
        {"c", "sniper", {22000, 19500}, true}, {"d", "sniper", {24000, 25800}, true}
    };
    Match roam(base, observers);
    const auto initial = frame(roam);
    require(number(initial, "reinforcementAlive") == 0 && array(initial, "enemies").size() == 4 &&
            text(knownEnemy(initial, "e1"), "state") == "dormant" && !enemyBy(Json(roam.snapshot(true, "a")), "e1"),
            "All four camera regions contain persistent dormant enemies and the one behind a camera is hidden");
    roam.advanceTo(600);
    const auto patrolled = frame(roam);
    for (const auto id : {"e1", "e2", "e3", "e4"}) {
        require(distance(position(knownEnemy(initial, id)), position(knownEnemy(patrolled, id))) > 1,
                "Each camera region advances its patrol, even behind an observer");
    }
    roam.setConnected("a", false);
    roam.advanceTo(4600);
    const auto outside = frame(roam);
    require(!enemyBy(outside, "e1") &&
            distance(position(knownEnemy(patrolled, "e2")), position(knownEnemy(outside, "e2"))) > 1,
            "A distant observer keeps the other local patrol active without advancing the offscreen one");
    roam.setConnected("a", true);
    roam.look("a", true, {-1, 0});
    auto returned = Json(roam.snapshot(true, "a"));
    require(position(knownEnemy(returned, "e1")).x == position(knownEnemy(patrolled, "e1")).x &&
            position(knownEnemy(returned, "e1")).y == position(knownEnemy(patrolled, "e1")).y &&
            array(returned, "enemies").size() == 1, "Return reveals exactly the same instance at the frozen coordinates");
    roam.advanceTo(4650);
    require(distance(position(knownEnemy(Json(roam.snapshot(true, "a")), "e1")), position(knownEnemy(returned, "e1"))) < 3,
            "Resuming patrol advances one step without catching up for offscreen time");
    Match replay(base, observers);
    replay.advanceTo(600);
    require(position(knownEnemy(frame(replay), "e1")).x == position(knownEnemy(patrolled, "e1")).x &&
            position(knownEnemy(frame(replay), "e1")).y == position(knownEnemy(patrolled, "e1")).y,
            "Identical simulation and visibility produce identical patrol positions");

    const double alert = base->enemies.at(std::string(commonEnemyId)).aggroRange;
    level.preplaced = {{std::string(commonEnemyId), 1, 0, {{5000, 5000}}}};
    Match outsideAlert(base, {{"a", "assault", {5000 + alert + 1, 5000}, true},
                             {"b", "assault", {4550, 5000}, true}});
    require(text(knownEnemy(frame(outsideAlert), "e1"), "state") == "dormant", "Alert excludes the point immediately outside");
    Match locked(base, {{"a", "assault", {5000 + alert, 5000}, true}, {"b", "assault", {4550, 5000}, true}});
    require(text(knownEnemy(frame(locked), "e1"), "targetPlayerId") == "a" && !enemyBy(Json(locked.snapshot(true, "a")), "e1"),
            "World-distance activation includes the boundary behind a player without disclosing the enemy");
    locked.move("b", {1, 0});
    for (int time = 0; time < 5000; time += 500) {
        locked.move("a", {1, 0});
        locked.advanceTo(time + 500);
        if (time == 0) {
            const auto closer = frame(locked);
            const auto enemyPosition = position(knownEnemy(closer, "e1"));
            require(distance(enemyPosition, position(player(closer, "b"))) < distance(enemyPosition, position(player(closer, "a"))) &&
                    text(knownEnemy(closer, "e1"), "targetPlayerId") == "a",
                    "An intervening closer player cannot steal the lock");
        }
    }
    const auto chase = frame(locked);
    const auto chased = position(knownEnemy(chase, "e1"));
    require(distance(chased, position(player(chase, "a"))) > 750 &&
            distance(chased, position(player(chase, "b"))) > 0 &&
            text(knownEnemy(chase, "e1"), "targetPlayerId") == "a",
            "The active enemy follows across screen and alert boundaries without searching for another target");
    locked.setConnected("a", false);
    locked.setConnected("b", false);
    locked.advanceTo(5100);
    require(text(knownEnemy(frame(locked), "e1"), "targetPlayerId") == "a",
            "The original offline but standing avatar keeps the lock");
    locked.removePlayer("a");
    locked.advanceTo(5200);
    const auto unassigned = frame(locked);
    require(text(knownEnemy(unassigned, "e1"), "state") == "active" &&
            isNull(field(knownEnemy(unassigned, "e1"), "targetPlayerId")), "An activated enemy waits without a valid target");
    locked.setConnected("b", true);
    locked.advanceTo(5250);
    require(text(knownEnemy(frame(locked), "e1"), "targetPlayerId") == "b", "The same enemy takes an available replacement");

    auto lethal = districtFixture(config);
    lethal->levels.at(std::string(defaultLevelId)).preplaced = {{std::string(commonEnemyId), 1, 0, {{5030, 5000}}}};
    auto& swipe = std::get<MeleeSwing>(lethal->skills.at("zombie_swipe"));
    swipe.damage = 400;
    swipe.windupMs = 50;
    Match downed(lethal, {{"a", "assault", {5000, 5000}, true}, {"b", "assault", {5250, 5000}, true}});
    downed.advanceTo(150);
    const auto after = frame(downed);
    require(boolean(player(after, "a"), "downed") && text(knownEnemy(after, "e1"), "targetPlayerId") == "b",
            "The original target falling also permits reassignment");
}

void checkFogSupport(const std::shared_ptr<const Config>& config) {
    auto copy = districtFixture(config);
    copy->levels.at(std::string(defaultLevelId)).ammoRoute.reset();
    const auto& district = districtLevel(*copy).district();
    const auto site = district.supplies[1].position;
    Match match(copy, {{"a", "engineer", site + Point{-90, 0}, true},
                       {"c", "commander", site + Point{-40, 0}, true},
                       {"b", "sniper", site + Point{60, 0}, true}});
    Json::Object response;
    require(match.useSkill("c", "commander_ammo_crate", "ammo", response) == SkillError::none,
            "The commander deploys an ammo crate in the fog ruleset");
    response.clear();
    require(match.useSkill("c", "commander_supply_crate", "voucher", response) == SkillError::none,
            "The commander can independently deploy the supply crate");
    auto visible = Json(match.snapshot(true, "a")), hidden = Json(match.snapshot(true, "b"));
    require(array(visible, "supportObjects").size() == 2 && array(hidden, "supportObjects").empty() &&
            array(hidden, "supplies").empty() && countEvents(hidden, "skillCast") == 0,
            "A rear-facing recipient receives neither dynamic coordinates nor box events");
    match.move("c", {-1, 0});
    match.advanceTo(1000);
    visible = Json(match.snapshot(true, "a"));
    require(array(visible, "supportObjects").size() == 2 &&
            isNull(field(array(visible, "supportObjects")[0], "ownerPlayerId")),
            "A visible box does not identify the owner once they leave the view");
    tapInteraction(match, "a");
    match.advanceTo(1050);
    tapInteraction(match, "a");
    match.advanceTo(1100);
    visible = Json(match.snapshot(true, "a"));
    require(number(player(visible, "a"), "ammo") == 72 && number(visible, "teamSupplyVouchers") == 1,
            "Both visible crates award their real resources");
    tapInteraction(match, "a");
    match.advanceTo(4150);
    visible = Json(match.snapshot(true, "a"));
    const auto deadline = number(array(visible, "supplies")[0], "availableAtMs");
    require(number(player(visible, "a"), "ammo") == 156 && number(visible, "teamSupplyVouchers") == 1,
            "Ordinary gameplay in the mapped loading zone keeps the voucher");
    tapInteraction(match, "a");
    match.advanceTo(7200);
    visible = Json(match.snapshot(true, "a"));
    require(number(player(visible, "a"), "ammo") == 240 && number(visible, "teamSupplyVouchers") == 0 &&
            number(array(visible, "supplies")[0], "availableAtMs") == deadline,
            "A successful visible voucher search rewards once and keeps the original deadline");
}

const Json* supplyBy(const Json& state, std::string_view id) {
    for (const auto& supply : array(state, "supplies")) {
        if (text(supply, "supplyId") == id) return &supply;
    }
    return nullptr;
}

const std::string& ammoWaypointId(const Json& state) {
    return text(field(state, "ammoWaypoint"), "supplyId");
}

void checkAmmoRoute(const std::shared_ptr<const Config>& config) {
    const auto fixture = districtFixture(config);
    const auto& level = districtLevel(*fixture);
    const auto& route = *level.ammoRoute;
    const auto& east = level.district().supplies[route[0].supplyIndex];
    const auto& west = level.district().supplies[route[1].supplyIndex];
    Match match(fixture, {{"a", "commander", east.position + Point{-45, 0}, true},
                          {"b", "gunner", east.position + Point{65, 0}, true},
                          {"w", "engineer", west.position + Point{-50, 0}, true}});
    auto eastView = Json(match.snapshot(true, "a"));
    const auto behind = Json(match.snapshot(true, "b"));
    auto westView = Json(match.snapshot(true, "w"));
    require(east.id == "loading-ammo" && west.id == "store-ammo" &&
            position(field(eastView, "ammoWaypoint")).x == route[0].position.x &&
            field(eastView, "ammoWaypoint").dump() == field(westView, "ammoWaypoint").dump() &&
            !supplyBy(behind, east.id) && !supplyBy(westView, east.id) &&
            boolean(*supplyBy(eastView, east.id), "active") && !boolean(*supplyBy(westView, west.id), "active"),
            "The shared coarse east waypoint does not reveal exact sites outside each player's view");
    const auto tap = [&](std::string_view id) {
        tapInteraction(match, id);
        match.advanceTo(match.elapsedMs() + 50);
    };
    Json::Object ack;
    require(match.useSkill("a", "commander_supply_crate", "route-test", ack) == SkillError::none, "Voucher crate deployed");
    match.advanceTo(1000);
    tap("a");
    tap("w");
    require(number(frame(match), "teamSupplyVouchers") == 1 && isNull(field(player(frame(match), "w"), "search")),
            "The west point is locked even with a voucher before the east search");
    tap("a");
    tap("a");
    match.look("b", true, {-1, 0});
    tap("b");
    match.setConnected("b", false);
    match.setConnected("b", true);
    auto state = frame(match);
    require(ammoWaypointId(state) == east.id && number(state, "searchesCompleted") == 0 &&
            isNull(field(player(state, "a"), "search")) && isNull(field(player(state, "b"), "search")),
            "Cancel and disconnect leave the active waypoint and all awards untouched");

    match.clearEvents();
    tapInteraction(match, "a");
    tap("b");
    state = frame(match);
    require(!isNull(field(player(state, "a"), "search")) && !isNull(field(player(state, "b"), "search")),
            "The two east interactions start on the same step");
    match.advanceTo(match.elapsedMs() + level.supplies[route[0].supplyIndex].durationMs);
    state = frame(match);
    const auto naturalDeadline = number(*supplyBy(state, east.id), "availableAtMs");
    require(ammoWaypointId(state) == west.id && countEvents(state, "supplyUsed") == 1 &&
            text(event(state, "supplyUsed"), "playerId") == "a" && number(event(state, "supplyUsed"), "amount") == 84 &&
            text(event(state, "searchCancelled"), "reason") == "taken" && number(state, "teamSupplyVouchers") == 1,
            "Same-step ordinary search pays once, rotates once and preserves the voucher");
    tap("a");
    state = frame(match);
    require(isNull(field(player(state, "a"), "search")) && !boolean(*supplyBy(state, east.id), "voucherAvailable") &&
            ammoWaypointId(state) == west.id, "The cooling east point cannot take a voucher while west is active");

    tap("w");
    match.advanceTo(match.elapsedMs() + level.supplies[route[1].supplyIndex].durationMs);
    state = frame(match);
    require(ammoWaypointId(state) == east.id && number(state, "searchesCompleted") == 2 &&
            boolean(*supplyBy(state, east.id), "voucherAvailable"),
            "Success at west returns to east even while east is cooling");
    match.clearEvents();
    tapInteraction(match, "a");
    tap("b");
    require(boolean(field(player(frame(match), "a"), "search"), "useVoucher") &&
            boolean(field(player(frame(match), "b"), "search"), "useVoucher"), "Both east taps may compete for the voucher");
    match.advanceTo(match.elapsedMs() + level.supplies[route[0].supplyIndex].durationMs);
    tap("w");
    state = frame(match);
    require(ammoWaypointId(state) == west.id && number(state, "searchesCompleted") == 3 &&
            number(state, "teamSupplyVouchers") == 0 && countEvents(state, "supplyUsed") == 1 &&
            boolean(event(state, "supplyUsed"), "usedVoucher") && number(*supplyBy(state, east.id), "availableAtMs") == naturalDeadline &&
            isNull(field(player(state, "w"), "search")) && !boolean(*supplyBy(state, east.id), "active"),
            "A contested voucher pays and rotates once, retains the original cooldown, and cooling west remains selected");
}

void checkRouteMedicalAndDamage(const std::shared_ptr<const Config>& config) {
    auto fixture = districtFixture(config);
    fixture->enemies.at(std::string(commonEnemyId)).maxHp = 1;
    const auto& level = districtLevel(*fixture);
    const auto east = level.district().supplies[1].position;
    const auto medical = level.district().supplies[2].position;
    Match match(fixture, {{"east", "assault", east, true}, {"med", "commander", medical, true}});
    tapInteraction(match, "east");
    match.advanceTo(50);
    match.spawnEnemy(commonEnemyId, Side::east, east + Point{40, 0});
    match.advanceTo(700);
    require(text(event(frame(match), "searchCancelled"), "reason") == "damaged" &&
            number(frame(match), "searchesCompleted") == 0 && ammoWaypointId(frame(match)) == "loading-ammo",
            "Damage interrupts the active ammo search without rotating");
    shot(match, "east", {1, 0});

    Json::Object ack;
    require(match.useSkill("med", "commander_supply_crate", "medical-test", ack) == SkillError::none, "Medical fixture gets a voucher");
    match.advanceTo(match.elapsedMs() + 1000);
    tapInteraction(match, "med");
    match.advanceTo(match.elapsedMs() + 50);
    for (int search = 0; search < 2; ++search) {
        match.spawnEnemy(commonEnemyId, Side::east, medical + Point{40, 0});
        match.advanceTo(match.elapsedMs() + 650);
        shot(match, "med", {1, 0});
        tapInteraction(match, "med");
        match.advanceTo(match.elapsedMs() + 50 + level.supplies[2].durationMs);
        const auto state = frame(match);
        require(ammoWaypointId(state) == "loading-ammo" && number(player(state, "med"), "hp") == number(player(state, "med"), "maxHp") &&
                number(state, "teamSupplyVouchers") == 1 - search &&
                boolean(event(state, "supplyUsed"), "usedVoucher") == (search == 1),
                "Normal and voucher medical searches preserve the ammo waypoint and original medical behavior");
    }
}

void checkDistrictQueueRecovery(const std::shared_ptr<const Config>& config) {
    for (const bool globalCap : {false, true}) {
        auto fixture = districtFixture(config);
        auto& level = fixture->levels.at(std::string(defaultLevelId));
        if (globalCap) level.maxAlivePerPlayer = 1;
        else level.spawnRules->localAlivePerPlayer = 1;
        const std::string kind(commonEnemyId);
        level.waves = {{50, 0, {Side::west}, {{50, {{kind, Side::west, 2, 0}}}}}};
        level.wandering = {{50, {{kind, Side::east, 1, 0}}}};
        fixture->enemies.at(kind).maxHp = 1;
        Match match(fixture, {{"a", "assault", {25600, 25000}, true}, {"b", "assault", {25700, 25000}, true}});
        match.spawnEnemy(kind, Side::east, {25900, 25000});
        match.advanceTo(50);
        require(number(frame(match), "queuedSpawns") == 3 && number(frame(match), "reinforcementAlive") == 1,
                "The full two-unit wave waits and blocks the smaller waiting batch on the same tick");
        shot(match, "a", {1, 0});
        match.advanceTo(150);
        const auto state = frame(match);
        require(number(array(state, "waves")[0], "spawned") == 2 && number(state, "wanderingSpawned") == 0 &&
                number(state, "queuedSpawns") == 1 && number(state, "reinforcementAlive") == 2,
                "Freeing either district cap admits the complete head batch before the smaller batch");
    }
}

void checkAmmoRouteTraversal(const std::shared_ptr<const Config>& config) {
    auto fixture = std::make_shared<Config>(*config);
    auto& level = fixture->levels.at(std::string(defaultLevelId));
    const auto& district = level.district();
    const auto& east = district.supplies[1];
    const auto& west = district.supplies[0];
    const auto& medical = district.supplies[2];
    level.waves.clear();
    level.wandering.clear();
    for (auto& item : fixture->skills) {
        if (auto* swing = std::get_if<MeleeSwing>(&item.second)) swing->damage = swing->doorHits = 0;
        if (auto* charge = std::get_if<ChargeAttack>(&item.second)) charge->damage = 0;
    }
    for (int players = 2; players <= 4; ++players) {
        const auto spacing = players == 4 ? district.fullRoomSpacing : district.spacing;
        std::vector<StartingPlayer> seats;
        for (int i = 0; i < players; ++i) {
            seats.push_back({std::to_string(i), "sniper", district.startCenter + Point{(i - (players - 1) / 2.0) * spacing, 0}, true});
        }
        const Match home(fixture, seats);
        require(number(frame(home), "activeEnemies") == 0, "No relocated preplaced enemy starts inside a garage seat's alert range");
    }
    Match walk(fixture, {{"a", "sniper", district.startCenter - Point{60, 0}, true},
                         {"b", "sniper", district.startCenter + Point{60, 0}, true}});
    const auto seesAmbush = [](const Json& view) {
        const auto self = position(player(view, "a"));
        for (const auto& enemy : array(view, "enemies")) {
            if (text(enemy, "source") == "preplaced" && text(enemy, "state") == "active" &&
                distance(self, position(enemy)) <= nearbyEnemyRange) return true;
        }
        return false;
    };
    const auto travel = [&](std::initializer_list<Point> path) {
        bool encountered = false;
        for (const auto goal : path) {
            for (int step = 0; step < 200; ++step) {
                const Json view(walk.snapshot(false, "a"));
                const auto& self = player(view, "a");
                const auto delta = goal - position(self);
                if (magnitude(delta) < 1) break;
                if (step == 199) throw std::runtime_error("The closed-door route must stay traversable");
                const auto stride = number(self, "moveSpeed") * simulationStepMs / 1000;
                walk.move("a", delta * (1 / std::max(stride, magnitude(delta))));
                encountered = encountered || seesAmbush(view);
                walk.advanceTo(walk.elapsedMs() + simulationStepMs);
            }
        }
        return encountered;
    };
    require(travel({{14712, 14448}, {14712, 14640}, {15216, 14640}, {15216, 14736}, east.position - Point{35, 0}}) &&
            supplyBy(Json(walk.snapshot(false, "a")), east.id), "Moving out east reveals a preplaced ambush and the exact east supply");
    bool encounteredWest = travel({{15408, 14640}, {13920, 14640}, {13920, 14448}, west.position + Point{35, 0}});
    require(supplyBy(Json(walk.snapshot(false, "a")), west.id), "The south detour reaches the west supply");
    for (const auto facing : {Point{1, 0}, Point{0, 1}, Point{-1, 0}, Point{0, -1}}) {
        walk.look("a", true, facing);
        encounteredWest = encounteredWest || seesAmbush(Json(walk.snapshot(false, "a")));
    }
    walk.look("a", false, {});
    require(encounteredWest, "The west approach or a turn at the supply reveals a preplaced ambush");
    travel({{13920, 14448}, {13920, 14640}, {14496, 14640}, {14496, 15312}, medical.position - Point{35, 0}});
    require(supplyBy(Json(walk.snapshot(false, "a")), medical.id), "The southern medical point has a reachable detour");
    travel({{14496, 15312}, {14496, 14640}, {14712, 14640}, {14712, 14448}, district.startCenter});
    const auto retreat = frame(walk);
    require(district.insideGarage(position(player(retreat, "a"))) && boolean(field(retreat, "door"), "closed"),
            "The team can return to the garage with the west shutter still closed");
}

void checkLargeSchedule(const std::shared_ptr<const Config>& config) {
    const auto& level = districtLevel(*config);
    const auto& district = level.district();
    require(district.width() == 28800 && district.height() == 28800 && district.grid.chunkSize == 16 &&
            array(district.display(), "roads").size() > 1 && array(district.display(), "supplies").empty(),
            "Large map dimensions, sparse roads and hidden sites are authoritative");
    for (const double x : {40.0, district.width() - 40.0}) {
        for (const double y : {40.0, district.height() - 40.0}) {
            const auto dx = x < 100 ? -600 : 600, dy = y < 100 ? -600 : 600;
            const auto corner = district.slide({x, y}, {double(dx), double(dy)}, district.playerRadius, true);
            require(corner.x == (dx < 0 ? district.playerRadius : district.width() - district.playerRadius) &&
                    corner.y == (dy < 0 ? district.playerRadius : district.height() - district.playerRadius) &&
                    district.straightTravel({x, y}, unit({double(dx), double(dy)}), 300, district.enemyRadius, true) < 40,
                    "Players and charging enemies obey all four corners");
        }
    }
    std::optional<Point> remotePoint;
    for (const auto& group : level.preplaced) {
        const auto point = group.points.front();
        if (distance(point, district.startCenter) > 4500 &&
            district.openGround(point + Point{-630, 0}, true, district.playerRadius)) {
            remotePoint = point;
            break;
        }
    }
    require(remotePoint.has_value(), "The formal map includes remote discoveries");
    Match discovery(config, {{"scan", "sniper", *remotePoint + Point{-630, 0}, true},
                              {"stay", "engineer", district.startCenter, true}});
    const auto remote = Json(discovery.snapshot(true, "scan"));
    require(std::any_of(array(remote, "enemies").begin(), array(remote, "enemies").end(), [&](const Json& entry) {
        return text(entry, "source") == "preplaced" && distance(position(entry), *remotePoint) < 0.01;
    }), "A distant player can discover an actual formal preplaced enemy on the first frame");

    auto safe = std::make_shared<Config>(*config);
    for (auto& skill : safe->skills) {
        if (auto* melee = std::get_if<MeleeSwing>(&skill.second)) melee->damage = 0;
        if (auto* charge = std::get_if<ChargeAttack>(&skill.second)) charge->damage = 0;
    }
    require(!level.wandering.empty(), "The formal level has a wandering reinforcement schedule");
    require(level.waves.size() == 6 && level.wandering.size() == 120 && level.durationMs == 480000 &&
            level.maxAlivePerPlayer == 12 && level.spawnRules->localAlivePerPlayer == 16,
            "Formal schedules retain six warnings and dawn with the raised global and local caps");
    for (std::size_t i = 0; i < level.waves.size(); ++i) {
        const auto& wave = level.waves[i];
        require(wave.startsAtMs - wave.warningAtMs == 10000 &&
                wave.sides.size() == (i >= 4 ? 2u : 1u), "Ten-second wave warnings preserve the entrance count");
    }
    constexpr std::array<int, 3> expectedMain{132, 228, 324};
    constexpr std::array<int, 3> expectedBetween{120, 152, 184};
    const auto& firstBatch = level.wandering.front();
    for (int players = 2; players <= 4; ++players) {
        std::vector<StartingPlayer> party;
        for (int i = 0; i < players; ++i) party.push_back({std::to_string(i), "engineer", {25800.0 + i * 90, 25000}, true});
        const auto expectedBatchCount = [players](const WaveBatch& batch) {
            int total = 0;
            for (const auto& group : batch.groups) total += group.baseCount + (players - 2) * group.extraPerPlayer;
            return total;
        };
        int wanderingPlanned = 0;
        for (const auto& batch : level.wandering) wanderingPlanned += expectedBatchCount(batch);
        const int firstCount = expectedBatchCount(firstBatch);
        require(wanderingPlanned == expectedBetween[players - 2], "The refined candidate's wave gaps are doubled for every room size");

        Match arena(safe, party);
        arena.advanceTo(firstBatch.atMs);
        const auto first = frame(arena);
        require(number(first, "elapsedMs") == firstBatch.atMs &&
                number(first, "wanderingPlanned") == wanderingPlanned,
                "At the first configured batch time the plan reports the sum of all groups for this party size");
        require(number(first, "wanderingSpawned") == firstCount &&
                number(first, "reinforcementAlive") == firstCount,
                "The first configured batch arrives far from the garage with the expected live reinforcement count");
        int activeWandering = 0;
        for (const auto& enemy : array(first, "enemies")) {
            if (text(enemy, "source") != "wandering") continue;
            require(text(enemy, "state") == "active", "The first wandering reinforcements are active on arrival");
            ++activeWandering;
            double closest = 30000;
            for (const auto& member : party) {
                require(!visibleGround(member.position, position(enemy)), "Spawns start outside all drawing rectangles");
                closest = std::min(closest, distance(member.position, position(enemy)));
            }
            require(closest >= level.spawnRules->minPlayerDistance - .002 &&
                    closest <= level.spawnRules->maxPlayerDistance + .002,
                    "Reinforcements obey the minimum and maximum distances in remote regions");
        }
        require(activeWandering == firstCount, "The first-batch active enemy records match the configured group count");
        arena.advanceTo(480000);
        const auto final = frame(arena);
        int planned = 0;
        for (const auto& wave : array(final, "waves")) planned += static_cast<int>(number(wave, "planned"));
        require(planned == expectedMain[players - 2] && number(final, "reinforcementAlive") <= 12 * players &&
                number(final, "queuedSpawns") > 0 && number(final, "elapsedMs") == 480000,
                "Six full plans reach dawn and unconsumed batches cannot exceed the live cap");
        const auto pressure = field(field(final, "result"), "pressure");
        require(number(pressure, "nearbyEmptyMs") > 0 && number(pressure, "nearbyEmptyMs") < 480000 &&
                number(pressure, "firstNearbyAtMs") >= firstBatch.atMs && number(pressure, "uniqueNearbyEnemies") > 0,
                "The settlement measures actual close combat instead of the dormant population");
    }
}

} // namespace

int main(int argc, char** argv) {
    try {
        require(argc == 2, "Expected one argument with the config directory");
        const auto current = std::make_shared<const Config>(loadConfig(argv[1]));
        const auto original = legacyRules(current);
        checkRepairVan(current);
        std::cout << "Repair van  solid footprint, west gap, doors, visibility, shot, charge and enemy detour\n";
        checkDistrictVision(current);
        checkPersistentEnemies(current);
        checkFogSupport(current);
        checkAmmoRoute(current);
        checkRouteMedicalAndDamage(current);
        checkAmmoRouteTraversal(current);
        checkDistrictQueueRecovery(current);
        checkLargeSchedule(current);
        std::cout << "Garage route  doubled 2/3/4 plans, placement, queue recovery, closed-door travel, fog and atomic searches\n";
        std::cout << "V4  large map, individual fog, deterministic patrol, target locks, reinforcements and pressure\n";
        std::cout << "Config " << original->version << '\n';
        checkMovement(original);
        std::cout << "A02  collision, movement and independent fire input\n";
        checkWavesAndDoor(original);
        checkFullWaveComposition(original);
        std::cout << "A03  six waves, all 2/3/4-player compositions, capped FIFO and door hits\n";
        checkCombat(original);
        checkSpecialEnemies(original);
        std::cout << "A04  class skills, ordinary attacks, charge dodge and interruption, heavy attack and cover\n";
        checkSuppliesAndRescue(original);
        std::cout << "A05  timed search, atomic payout, interruptions, shared cooldown and rescue\n";
        checkResults(original);
        std::cout << "A06  dawn, team wipe and same-step loss\n";
        checkReconnect(argv[1]);
        std::cout << "A07  restore, expiry, host transfer and continued clock\n";
        checkFourPlayerFinalWave(original);
        std::cout << "A08  simulated four-player final wave, simultaneous fire and movement\n";
        checkProgression(original);
        std::cout << "A10  shared XP, individual kills, capped allocation, real stats and reconnect retention\n";
        checkHealingAndDevices(original);
        checkDropTimers(original);
        checkCratesAndVouchers(original);
        checkVoucherEdges(original);
        std::cout << "Support  six classes, healing priority, device effects, independent crates, voucher atomicity and interruption\n";
    } catch (const std::exception& error) {
        std::cerr << "Rule verification failed: " << error.what() << '\n';
        return 1;
    }
}
