#include "match.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <utility>

namespace longnight {
namespace {

constexpr Milliseconds inputLifetimeMs = 500;
constexpr Milliseconds rescueDurationMs = 3000;
constexpr double interactRange = 120;

std::size_t statIndex(Stat stat) { return static_cast<std::size_t>(stat); }

int roundedStat(double value) {
    return static_cast<int>(std::round(std::min(value, double(std::numeric_limits<int>::max()))));
}

double coordinate(double value) {
    return std::round(value * 1000) / 1000;
}

Json pointDisplay(Point position) {
    return Json::Object{{"x", coordinate(position.x)}, {"y", coordinate(position.y)}};
}

double circleEntry(Point from, Point direction, Point center, double radius) {
    const Point delta = center - from;
    const double along = delta.x * direction.x + delta.y * direction.y;
    const double across = std::abs(delta.x * direction.y - delta.y * direction.x);
    if (across > radius) return std::numeric_limits<double>::infinity();
    const double halfChord = std::sqrt((radius - across) * (radius + across));
    if (along + halfChord < 0) return std::numeric_limits<double>::infinity();
    return std::max(0.0, along - halfChord);
}

} // namespace

Match::Match(std::shared_ptr<const Config> config, const std::vector<StartingPlayer>& startingPlayers)
    : config_(std::move(config)), level_(config_->levels.at(std::string(defaultLevelId))), district_(level_.district()),
      waveState_(level_.waves.size()),
      startingPlayers_(static_cast<int>(startingPlayers.size())) {
    for (std::size_t i = 0; i < level_.waves.size(); ++i) {
        for (const auto& batch : level_.waves[i].batches) waveState_[i].planned += batch.count(startingPlayers_);
    }
    for (const auto& batch : level_.wandering) wanderingPlanned_ += batch.count(startingPlayers_);
    players_.reserve(startingPlayers.size());
    for (const auto& start : startingPlayers) {
        const auto& definition = config_->classes.at(start.classId);
        Player player;
        player.id = start.id;
        player.classId = start.classId;
        player.definition = &definition;
        player.position = start.position;
        player.hp = definition.maxHp;
        player.ammo = definition.startingAmmo;
        player.connected = start.connected;
        for (const auto& id : definition.activeSkillIds) {
            const auto maxUses = supportTiming(config_->skills.at(id))->usesPerMatch;
            player.activeSkillUses.push_back({0, maxUses == 0 ? std::nullopt : std::optional<int>(maxUses)});
        }
        players_.push_back(std::move(player));
    }
    for (const auto& entry : config_->enemies) maxHitRadius_ = std::max(maxHitRadius_, entry.second.hitRadius);
    initPreplaced();
    updateDormant(false);
    spawnScheduledEnemies();
    recordPressure();
}

Match::Player* Match::getPlayer(std::string_view id) {
    const auto found = std::find_if(players_.begin(), players_.end(), [id](const Player& p) { return p.id == id; });
    return found == players_.end() ? nullptr : &*found;
}

const Match::Player* Match::getPlayer(std::string_view id) const {
    const auto found = std::find_if(players_.begin(), players_.end(), [id](const Player& p) { return p.id == id; });
    return found == players_.end() ? nullptr : &*found;
}

void Match::clearInput(Player& player) {
    player.moveUntil = player.fireUntil = player.interactUntil = player.lookUntil = -1;
    player.interactPressed = player.interactDown = false;
    player.rescue.reset();
}

void Match::move(std::string_view playerId, Point direction) {
    auto* player = getPlayer(playerId);
    if (player == nullptr || player->hp == 0 || !player->connected || ended()) return;
    player->direction = direction * (1 / std::max(1.0, magnitude(direction)));
    player->moveUntil = elapsedMs_ + inputLifetimeMs;
}

void Match::fire(std::string_view playerId, bool held, Point direction) {
    auto* player = getPlayer(playerId);
    if (player == nullptr || player->hp == 0 || !player->connected || ended()) return;
    player->aim = unit(direction);
    player->fireUntil = held ? elapsedMs_ + inputLifetimeMs : -1;
    if (held && magnitude(player->aim) > 0) player->facing = player->aim;
}

void Match::look(std::string_view playerId, bool held, Point direction) {
    auto* player = getPlayer(playerId);
    if (player == nullptr || player->hp == 0 || !player->connected || ended()) return;
    player->lookDirection = unit(direction);
    player->lookUntil = held && magnitude(player->lookDirection) > 0 ? elapsedMs_ + inputLifetimeMs : -1;
    if (player->lookUntil >= elapsedMs_ && (player->fireUntil < elapsedMs_ || magnitude(player->aim) == 0)) {
        player->facing = player->lookDirection;
    }
}

void Match::interact(std::string_view playerId, bool held) {
    auto* player = getPlayer(playerId);
    if (player == nullptr || player->hp == 0 || !player->connected || ended()) return;
    if (held) {
        if (!player->interactDown) {
            player->interactPressed = true;
            player->interactPressedAt = elapsedMs_;
        }
        player->interactDown = true;
        player->interactUntil = elapsedMs_ + inputLifetimeMs;
    } else {
        player->interactDown = false;
        player->interactUntil = -1;
        player->rescue.reset();
    }
}

void Match::setConnected(std::string_view playerId, bool connected) {
    auto* player = getPlayer(playerId);
    if (player == nullptr) return;
    player->connected = connected;
    if (!connected) {
        clearInput(*player);
        cancelSearch(*player, "offline");
    }
}

void Match::removePlayer(std::string_view playerId) {
    const auto found = std::find_if(players_.begin(), players_.end(), [playerId](const Player& player) {
        return player.id == playerId;
    });
    if (found == players_.end()) return;
    departed_.emplace_back(Json::Object{{"playerId", found->id}, {"progression", progression(*found)}});
    players_.erase(found);
    for (auto& player : players_) {
        if (player.rescue && player.rescue->targetId == playerId) player.rescue.reset();
    }
    checkResult();
}

double Match::boosted(double base, const Player& player, Stat stat) const {
    const auto index = statIndex(stat);
    const auto& rule = level_.progression.stats[index];
    const int points = player.stats[index];
    return std::min(base * (1 + rule.rateBonus * points) + rule.flatBonus * points,
                    std::numeric_limits<double>::max());
}

int Match::maxHp(const Player& player) const {
    return roundedStat(boosted(player.definition->maxHp, player, Stat::vitality));
}

double Match::moveSpeed(const Player& player) const {
    return boosted(player.definition->moveSpeed, player, Stat::mobility);
}

int Match::damage(const Player& player, const HitscanShot& weapon) const {
    return roundedStat(boosted(weapon.damage, player, Stat::firepower));
}

Json Match::progression(const Player& player) const {
    Json::Object stats;
    for (std::size_t i = 0; i < statNames.size(); ++i) stats.emplace(statNames[i], player.stats[i]);
    const auto& thresholds = level_.progression.thresholds;
    const auto next = static_cast<std::size_t>(player.level - 1);
    return Json::Object{{"level", player.level}, {"xp", player.xp}, {"kills", player.kills},
                        {"unspentPoints", player.unspentPoints}, {"stats", std::move(stats)},
                        {"nextLevelXp", next < thresholds.size() ? Json(thresholds[next]) : Json{}}};
}

AllocationError Match::allocate(std::string_view playerId, Stat stat, const std::string& requestId,
                                Json::Object& response) {
    auto* player = getPlayer(playerId);
    if (player == nullptr || !player->connected || ended()) return AllocationError::unavailable;
    if (player->spentRequests.find(requestId) != player->spentRequests.end()) return AllocationError::duplicate;
    if (player->unspentPoints == 0) return AllocationError::noPoints;
    const auto index = statIndex(stat);
    if (player->stats[index] >= level_.progression.stats[index].cap) return AllocationError::capped;

    const int oldHp = maxHp(*player);
    player->spentRequests.insert(requestId);
    ++player->stats[index];
    --player->unspentPoints;
    const int newHp = maxHp(*player);
    if (player->hp > 0) player->hp += newHp - oldHp;

    const auto& weapon = std::get<HitscanShot>(config_->skills.at(player->definition->shotId));
    response = {{"playerId", player->id}, {"stat", statNames[index]}, {"progression", progression(*player)},
                {"damage", damage(*player, weapon)}, {"maxHp", newHp}, {"moveSpeed", moveSpeed(*player)}};
    return AllocationError::none;
}

void Match::awardKill(Player& killer, const Enemy& enemy) {
    ++killer.kills;
    ++teamKills_;
    if (district_.large()) deadEnemyPositions_.emplace(enemy.id, enemy.position);
    const auto reward = enemy.definition->xpReward;
    events_.emplace_back(Json::Object{{"type", "enemyKilled"}, {"enemyId", enemy.id}, {"kindId", enemy.kindId},
                                      {"killerPlayerId", killer.id}, {"xpPerPlayer", reward}});
    const auto& rules = level_.progression;
    for (auto& player : players_) {
        player.xp += reward;
        auto next = static_cast<std::size_t>(player.level - 1);
        while (next < rules.thresholds.size() && player.xp >= rules.thresholds[next]) {
            ++next;
            ++player.level;
            player.unspentPoints += rules.pointsPerLevel;
            events_.emplace_back(Json::Object{{"type", "levelUp"}, {"playerId", player.id},
                                              {"level", player.level}, {"unspentPoints", player.unspentPoints}});
        }
    }
}

void Match::advanceTo(Milliseconds targetMs) {
    const auto bounded = std::min<Milliseconds>(targetMs, level_.durationMs);
    while (!ended() && elapsedMs_ < bounded) {
        const auto next = std::min<Milliseconds>(elapsedMs_ + simulationStepMs, level_.durationMs);
        if (next > bounded) break;
        deltaMs_ = next - elapsedMs_;
        elapsedMs_ = next;
        ++tick_;
        step();
    }
}

void Match::step() {
    updateSupportObjects();
    updatePlayerMovement();
    updateDormant(true);
    spawnScheduledEnemies();
    fireShots();
    updateEnemies();
    updateInteractions();
    recordPressure();
    checkResult();
    enemies_.erase(std::remove_if(enemies_.begin(), enemies_.end(), [&](const Enemy& enemy) {
        if (enemy.hp != 0) return false;
        if (enemy.source != EnemySource::preplaced) --reinforcementAlive_;
        return true;
    }), enemies_.end());
}

void Match::spawnScheduledEnemies() {
    if (elapsedMs_ >= level_.durationMs) return;

    for (std::size_t i = 0; i < level_.waves.size(); ++i) {
        const auto& batches = level_.waves[i].batches;
        auto& state = waveState_[i];
        while (state.nextBatch < batches.size() && batches[state.nextBatch].atMs <= elapsedMs_) {
            const auto& batch = batches[state.nextBatch++];
            state.enqueued += batch.count(startingPlayers_);
            pendingBatches_.push_back({&batch, static_cast<int>(i)});
        }
    }
    while (nextWandering_ < level_.wandering.size() && level_.wandering[nextWandering_].atMs <= elapsedMs_) {
        pendingBatches_.push_back({&level_.wandering[nextWandering_++], -1});
    }

    const int cap = startingPlayers_ * level_.maxAlivePerPlayer;
    while (!pendingBatches_.empty()) {
        const auto& entry = pendingBatches_.front();
        const int required = entry.batch->count(startingPlayers_);
        if (reinforcementAlive_ + required > cap) break;
        if (level_.spawnRules) {
            const auto& rules = *level_.spawnRules;
            const auto nearby = std::count_if(enemies_.begin(), enemies_.end(), [&](const Enemy& enemy) {
                return enemy.hp > 0 && nearestStanding(enemy.position, rules.localRadius, true) != nullptr;
            });
            if (nearby + required > startingPlayers_ * rules.localAlivePerPlayer) break;
        }

        std::vector<Point> positions;
        positions.reserve(static_cast<std::size_t>(required));
        const auto place = [&](Side side, double offset) {
            const auto point = level_.spawnRules ? reinforcementPoint(side, positions) :
                std::optional<Point>(district_.spawnEntry(side) + Point{0, offset});
            if (point) positions.push_back(*point);
        };
        std::array<int, 2> counts{}, used{};
        for (const auto& group : entry.batch->groups) {
            counts[group.side == Side::west ? 0 : 1] += group.count(startingPlayers_);
        }
        for (const auto& group : entry.batch->groups) {
            const auto sideIndex = group.side == Side::west ? 0 : 1;
            for (int i = 0; i < group.count(startingPlayers_); ++i) {
                const auto offset = (used[sideIndex]++ - (counts[sideIndex] - 1) / 2.0) * spawnSpacing;
                place(group.side, offset);
            }
        }
        if (positions.size() != static_cast<std::size_t>(required)) break;
        std::size_t index = 0;
        for (const auto& group : entry.batch->groups) {
            for (int i = 0; i < group.count(startingPlayers_); ++i) {
                spawnEnemy(group.enemyId, group.side, positions[index++], entry.waveIndex);
            }
        }
        if (entry.waveIndex >= 0) {
            auto& wave = waveState_[static_cast<std::size_t>(entry.waveIndex)];
            wave.spawned += required;
            ++wave.spawnedBatches;
        } else {
            wanderingSpawned_ += required;
        }
        pendingBatches_.pop_front();
    }
}

void Match::updatePlayerMovement() {
    for (auto& player : players_) {
        player.hurt = false;
        if (player.hp == 0 || !player.connected) continue;
        const bool moving = elapsedMs_ <= player.moveUntil && magnitude(player.direction) > 0;
        if (elapsedMs_ <= player.fireUntil && magnitude(player.aim) > 0) {
            player.facing = player.aim;
        } else if (elapsedMs_ <= player.lookUntil) {
            player.facing = player.lookDirection;
        } else if (moving) {
            player.facing = unit(player.direction);
        }
        if (!moving) continue;
        const auto travel = moveSpeed(player) * (deltaMs_ / 1000.0);
        player.position = district_.slide(player.position, player.direction * travel, district_.playerRadius, doorClosed());
    }
}

void Match::fireShots() {
    for (auto& player : players_) {
        if (player.hp == 0 || !player.connected || elapsedMs_ > player.fireUntil ||
            (player.aim.x == 0 && player.aim.y == 0) || elapsedMs_ < player.shootAfter) {
            continue;
        }
        const auto& weapon = std::get<HitscanShot>(config_->skills.at(player.definition->shotId));
        if (player.ammo < weapon.ammoCost) {
            if (elapsedMs_ >= player.dryNoticeAfter) {
                events_.emplace_back(Json::Object{{"type", "emptyAmmo"}, {"playerId", player.id},
                                                  {"skillId", player.definition->shotId}});
                player.dryNoticeAfter = elapsedMs_ + 500;
            }
            continue;
        }
        shoot(player, weapon);
    }
}

void Match::shoot(Player& player, const HitscanShot& weapon) {
    player.ammo -= weapon.ammoCost;
    player.shootAfter = elapsedMs_ + weapon.cooldownMs;
    const auto blockedAt = district_.obstructionDistance(player.position, player.aim, weapon.range, doorClosed());
    double reach = std::min(weapon.range, blockedAt);
    Enemy* hitEnemy = nullptr;
    const auto consider = [&](Enemy& enemy) {
        if (enemy.hp == 0) return;
        const auto hitAt = circleEntry(player.position, player.aim, enemy.position, enemy.definition->hitRadius);
        if (hitAt <= reach && hitAt < blockedAt &&
            (hitEnemy == nullptr || hitAt < reach || enemy.id < hitEnemy->id)) {
            hitEnemy = &enemy;
            reach = hitAt;
        }
    };
    for (auto& enemy : enemies_) consider(enemy);
    for (const auto cell : dormantCells(player.position, reach + maxHitRadius_ + maxRoamRadius_)) {
        for (auto& enemy : dormant_.at(cell)) consider(enemy);
    }

    std::int64_t damage = 0;
    int bonusDamage = 0;
    if (hitEnemy != nullptr) {
        damage = this->damage(player, weapon);
        if (hitEnemy->markedUntil > elapsedMs_ && hitEnemy->markedBy != player.id) {
            bonusDamage = hitEnemy->bonusDamage;
            damage += bonusDamage;
            hitEnemy->markedUntil = 0;
            hitEnemy->markedBy.clear();
        }
        hitEnemy->hp = static_cast<int>(std::max<std::int64_t>(0, hitEnemy->hp - damage));
        if (hitEnemy->hp > 0) applyOnHit(player, *hitEnemy);
    }

    events_.emplace_back(Json::Object{
        {"type", "shot"}, {"playerId", player.id}, {"skillId", player.definition->shotId},
        {"enemyId", hitEnemy == nullptr ? Json{} : Json(hitEnemy->id)}, {"damage", damage},
        {"bonusDamage", bonusDamage}, {"blocked", hitEnemy == nullptr && std::isfinite(blockedAt)},
        {"from", pointDisplay(player.position)}, {"to", pointDisplay(player.position + player.aim * reach)},
    });
    if (hitEnemy != nullptr && hitEnemy->hp == 0) awardKill(player, *hitEnemy);
}

void Match::applyOnHit(const Player& player, Enemy& enemy) {
    for (const auto& skillId : player.definition->onHitIds) {
        const auto& effect = config_->skills.at(skillId);
        if (const auto* mark = std::get_if<MarkOnHit>(&effect)) {
            enemy.markedBy = player.id;
            enemy.markedUntil = elapsedMs_ + mark->durationMs;
            enemy.bonusDamage = mark->bonusDamage;
        } else if (const auto* slow = std::get_if<SlowOnHit>(&effect)) {
            enemy.slowedUntil = elapsedMs_ + slow->durationMs;
            enemy.slowMultiplier = slow->speedMultiplier;
        } else if (const auto* interrupt = std::get_if<InterruptOnHit>(&effect);
                   interrupt && (enemy.swing || (enemy.charge && !enemy.charge->active))) {
            enemy.swing.reset();
            enemy.charge.reset();
            enemy.swingAfter = std::max(enemy.swingAfter, elapsedMs_ + interrupt->lockoutMs);
            events_.emplace_back(Json::Object{{"type", "enemyInterrupted"}, {"playerId", player.id},
                                              {"enemyId", enemy.id}, {"skillId", skillId},
                                              {"untilMs", enemy.swingAfter}});
        }
    }
}

bool Match::reaches(Point from, Point target, double range, bool closed) const {
    const auto delta = target - from;
    const auto length = magnitude(delta);
    return length <= range && !std::isfinite(district_.obstructionDistance(from, unit(delta), length, closed));
}

bool Match::reachesDoor(Point from, double range) const {
    if (!doorClosed() || from.x >= district_.door.x) return false;
    const Point closest{district_.door.x, std::clamp(from.y, district_.door.y, district_.door.y + district_.door.height)};
    return reaches(from, closest, range, false);
}

void Match::updateEnemies() {
    for (auto& enemy : enemies_) {
        if (enemy.hp == 0) continue;
        const auto& skill = std::get<MeleeSwing>(config_->skills.at(enemy.definition->meleeId));
        const auto* target = getPlayer(enemy.targetId);
        if (district_.large() && (target == nullptr || target->hp == 0)) {
            target = nearestStanding(enemy.position, std::numeric_limits<double>::infinity(), true);
            enemy.targetId = target ? target->id : std::string{};
            enemy.replanAt = 0;
            enemy.charge.reset();
            enemy.swing.reset();
        }
        if (enemy.charge) {
            advanceCharge(enemy, std::get<ChargeAttack>(config_->skills.at(enemy.definition->chargeId)));
            continue;
        }
        if (enemy.swing) {
            if (elapsedMs_ >= enemy.swing->resolvesAt) resolveSwing(enemy, skill);
            continue;
        }
        if (!district_.large()) {
            const auto& pursue = std::get<Pursue>(config_->skills.at(enemy.definition->pursuitId));
            if (!target || target->hp == 0 || distance(enemy.position, target->position) > pursue.aggroRange) {
                target = nearestStanding(enemy.position, pursue.aggroRange, false);
                enemy.targetId = target ? target->id : std::string{};
                enemy.replanAt = 0;
            }
        }
        if (!target) continue;
        if (!enemy.definition->chargeId.empty() && distance(enemy.position, target->position) > skill.range &&
            elapsedMs_ >= std::max(enemy.swingAfter, enemy.chargeAfter)) {
            const auto& charge = std::get<ChargeAttack>(config_->skills.at(enemy.definition->chargeId));
            if (startCharge(enemy, *target, charge)) continue;
        }

        const bool attackDoor = enemy.entry == Side::west && skill.doorHits > 0 &&
                                doorClosed() && district_.insideGarage(target->position);
        const bool inReach = attackDoor ? reachesDoor(enemy.position, skill.range)
                                        : reaches(enemy.position, target->position, skill.range, doorClosed());
        if (inReach) {
            if (elapsedMs_ >= enemy.swingAfter) {
                enemy.swing = Swing{attackDoor ? std::string{} : target->id, attackDoor,
                                    elapsedMs_, elapsedMs_ + skill.windupMs};
            }
            continue;
        }

        const Point goal = attackDoor ? district_.doorApproach : target->position;
        if (elapsedMs_ >= enemy.replanAt || enemy.plannedWithClosedDoor != doorClosed() ||
            distance(enemy.position, enemy.waypoint) < 2) {
            enemy.waypoint = district_.nextWaypoint(enemy.position, goal, doorClosed());
            enemy.plannedWithClosedDoor = doorClosed();
            enemy.replanAt = elapsedMs_ + 250;
        }
        const auto direction = enemy.waypoint - enemy.position;
        const auto slowdown = effectiveSlowdown(enemy).multiplier;
        const auto travel = enemy.definition->moveSpeed * slowdown * (deltaMs_ / 1000.0);
        enemy.position = district_.slide(enemy.position, unit(direction) * std::min(travel, magnitude(direction)),
                               district_.enemyRadius, doorClosed());
    }
}

bool Match::startCharge(Enemy& enemy, const Player& target, const ChargeAttack& skill) {
    if (!reaches(enemy.position, target.position, skill.triggerRange, doorClosed())) return false;

    const Point heading = unit(target.position - enemy.position);
    const auto travel = district_.straightTravel(enemy.position, heading, skill.length, district_.enemyRadius, doorClosed());
    if (travel < skill.hitRadius) return false;

    enemy.charge = Charge{target.id, enemy.position, enemy.position + heading * travel, heading,
                          elapsedMs_, elapsedMs_ + skill.windupMs, false, {}};
    return true;
}

void Match::advanceCharge(Enemy& enemy, const ChargeAttack& skill) {
    auto& charge = *enemy.charge;
    const auto slowdown = effectiveSlowdown(enemy).multiplier;
    const auto speed = skill.speed * slowdown;
    const auto remaining = distance(enemy.position, charge.to);
    const auto remainingTime = [&](double travel) {
        return static_cast<Milliseconds>(std::min(std::ceil(travel / speed * 1000),
                                                  double(std::numeric_limits<int>::max())));
    };
    if (!charge.active) {
        if (elapsedMs_ >= charge.endsAt) {
            charge.active = true;
            charge.startedAt = elapsedMs_;
            charge.endsAt = elapsedMs_ + remainingTime(remaining);
        }
        return;
    }

    const auto step = std::min(remaining, speed * (deltaMs_ / 1000.0));
    const double travel = district_.straightTravel(enemy.position, charge.direction, step, district_.enemyRadius, doorClosed());
    const auto from = enemy.position;
    enemy.position = enemy.position + charge.direction * travel;
    for (auto& player : players_) {
        if (player.hp == 0 || charge.hitPlayers.find(player.id) != charge.hitPlayers.end()) continue;
        const auto offset = player.position - from;
        const auto along = std::clamp(offset.x * charge.direction.x + offset.y * charge.direction.y, 0.0, travel);
        const auto closest = from + charge.direction * along;
        if (reaches(closest, player.position, skill.hitRadius, doorClosed())) {
            charge.hitPlayers.insert(player.id);
            hurtPlayer(player, enemy, "charge", skill.damage);
        }
    }

    if (travel + 0.01 >= remaining || travel + 0.01 < step) {
        if (charge.hitPlayers.empty()) {
            events_.emplace_back(Json::Object{{"type", "enemySwingMiss"}, {"enemyId", enemy.id},
                                              {"skillId", enemy.definition->chargeId}, {"attackKind", "charge"}});
        }
        enemy.charge.reset();
        enemy.chargeAfter = elapsedMs_ + skill.recoveryMs;
        enemy.replanAt = 0;
    } else {
        charge.endsAt = elapsedMs_ + remainingTime(remaining - travel);
    }
}

void Match::hurtPlayer(Player& target, const Enemy& enemy, std::string_view attackKind, int amount) {
    target.hp = std::max(0, target.hp - amount);
    target.hurt = true;
    cancelSearch(target, "damaged");
    if (target.hp == 0) clearInput(target);
    const auto& skillId = attackKind == "charge" ? enemy.definition->chargeId : enemy.definition->meleeId;
    events_.emplace_back(Json::Object{{"type", "enemyAttack"}, {"enemyId", enemy.id},
                                      {"skillId", skillId}, {"playerId", target.id},
                                      {"damage", amount}, {"attackKind", attackKind}});
}

void Match::resolveSwing(Enemy& enemy, const MeleeSwing& skill) {
    const auto swing = std::move(*enemy.swing);
    enemy.swing.reset();
    enemy.swingAfter = elapsedMs_ + skill.cooldownMs;
    const auto kind = skill.heavy ? "heavy" : "melee";
    if (swing.door && reachesDoor(enemy.position, skill.range)) {
        doorHitsRemaining_ = std::max(0, doorHitsRemaining_ - skill.doorHits);
        events_.emplace_back(Json::Object{{"type", "doorHit"}, {"enemyId", enemy.id},
                                          {"skillId", enemy.definition->meleeId}, {"attackKind", kind},
                                          {"doorId", district_.door.id}, {"hitsRemaining", doorHitsRemaining_}});
        return;
    }
    auto* target = getPlayer(swing.playerId);
    if (!swing.door && target != nullptr && target->hp > 0 &&
        reaches(enemy.position, target->position, skill.range, doorClosed())) {
        hurtPlayer(*target, enemy, kind, skill.damage);
        return;
    }
    events_.emplace_back(Json::Object{{"type", "enemySwingMiss"}, {"enemyId", enemy.id},
                                      {"skillId", enemy.definition->meleeId}, {"attackKind", kind}});
}

const Match::Player* Match::nearestDowned(const Player& helper) const {
    const Player* target = nullptr;
    double nearest = interactRange;
    for (const auto& player : players_) {
        const auto separation = distance(helper.position, player.position);
        if (player.hp == 0 && separation <= nearest && canSee(helper, player.position) &&
            (target == nullptr || separation < nearest)) {
            nearest = separation;
            target = &player;
        }
    }
    return target;
}

bool Match::supplyActive(std::size_t index) const {
    return !level_.ammoRoute || district_.supplies[index].kind == SupplyKind::medical ||
           index == (*level_.ammoRoute)[ammoRouteIndex_].supplyIndex;
}

bool Match::canUseSupply(const Player& player, std::size_t index) const {
    if (district_.supplies[index].kind == SupplyKind::ammo) {
        return supplyActive(index) && player.ammo < std::numeric_limits<int>::max();
    }
    return player.hp > 0 && player.hp < maxHp(player);
}

std::optional<std::size_t> Match::nearestSupply(const Player& player) const {
    std::optional<std::size_t> found;
    double nearest = std::numeric_limits<double>::infinity();
    bool foundOrdinary = false;
    for (std::size_t i = 0; i < district_.supplies.size(); ++i) {
        const bool ordinary = supplyAvailableAt_[i] <= elapsedMs_;
        if ((!ordinary && (foundOrdinary || teamSupplyVouchers_ == 0 || voucherUsedInCooldown_[i])) ||
            !canUseSupply(player, i) || !canSee(player, district_.supplies[i].position)) continue;
        const auto separation = distance(player.position, district_.supplies[i].position);
        if (separation <= level_.supplies[i].range &&
            ((ordinary && !foundOrdinary) || separation < nearest)) {
            found = i;
            nearest = separation;
            foundOrdinary = ordinary;
        }
    }
    return found;
}

void Match::startSearch(Player& player, std::size_t index) {
    const bool useVoucher = supplyAvailableAt_[index] > elapsedMs_;
    player.search = Search{index, elapsedMs_, useVoucher};
    events_.emplace_back(Json::Object{{"type", "searchStarted"}, {"playerId", player.id},
                                      {"supplyId", district_.supplies[index].id}, {"useVoucher", useVoucher}});
}

void Match::cancelSearch(Player& player, std::string_view reason) {
    if (!player.search) return;
    const auto index = player.search->index;
    player.search.reset();
    events_.emplace_back(Json::Object{{"type", "searchCancelled"}, {"playerId", player.id},
                                      {"supplyId", district_.supplies[index].id}, {"reason", reason}});
}

void Match::advanceSearch(Player& player) {
    if (!player.search) return;
    const auto index = player.search->index;
    const auto& rule = level_.supplies[index];
    if (distance(player.position, district_.supplies[index].position) > rule.range) {
        cancelSearch(player, "out_of_range");
    } else if (!canUseSupply(player, index)) {
        cancelSearch(player, "taken");
    } else if (elapsedMs_ - player.search->startedAt >= rule.durationMs) {
        const bool cooling = supplyAvailableAt_[index] > elapsedMs_;
        if (cooling && (!player.search->useVoucher || voucherUsedInCooldown_[index])) {
            cancelSearch(player, "taken");
        } else if (cooling && teamSupplyVouchers_ == 0) {
            cancelSearch(player, "no_voucher");
        } else {
            useSupply(player, index, cooling);
        }
    }
}

void Match::useSupply(Player& player, std::size_t index, bool useVoucher) {
    const auto& site = district_.supplies[index];
    const auto& rule = level_.supplies[index];
    int amount;
    if (site.kind == SupplyKind::ammo) {
        amount = std::min(startingPlayers_ * rule.amount, std::numeric_limits<int>::max() - player.ammo);
        player.ammo += amount;
    } else {
        amount = std::min(rule.amount, maxHp(player) - player.hp);
        player.hp += amount;
    }

    // Reward, wallet debit, and cooldown are applied in the same simulation step.
    if (useVoucher) {
        --teamSupplyVouchers_;
        voucherUsedInCooldown_[index] = true;
    } else {
        supplyAvailableAt_[index] = elapsedMs_ + rule.cooldownMs;
        voucherUsedInCooldown_[index] = false;
    }
    if (level_.ammoRoute && site.kind == SupplyKind::ammo) {
        ammoRouteIndex_ = (ammoRouteIndex_ + 1) % level_.ammoRoute->size();
    }
    player.search.reset();
    ++searchesCompleted_;
    events_.emplace_back(Json::Object{{"type", "supplyUsed"}, {"playerId", player.id}, {"supplyId", site.id},
                                      {"amount", amount}, {"usedVoucher", useVoucher},
                                      {"teamSupplyVouchers", teamSupplyVouchers_}});
    for (auto& member : players_) {
        if (member.search && member.search->index == index) cancelSearch(member, "taken");
    }
}

void Match::updateInteractions() {
    struct TapTarget { bool cancel; std::optional<std::size_t> support; };
    std::vector<TapTarget> tapTargets;
    tapTargets.reserve(players_.size());
    for (const auto& player : players_) {
        tapTargets.push_back({player.search.has_value(),
                              player.interactPressed && !player.search ? nearestSupport(player, player.interactPressedAt) : std::nullopt});
    }

    std::vector<Player*> readyToRevive;
    for (std::size_t i = 0; i < players_.size(); ++i) {
        auto& player = players_[i];
        if (player.hp == 0 || !player.connected) continue;
        const bool held = elapsedMs_ <= player.interactUntil;
        const bool pressed = std::exchange(player.interactPressed, false);
        if (const auto* target = (held || pressed) ? nearestDowned(player) : nullptr) {
            cancelSearch(player, "rescue");
            if (!held || player.hurt) {
                player.rescue.reset();
                continue;
            }
            if (!player.rescue || player.rescue->targetId != target->id) {
                player.rescue = Rescue{target->id, elapsedMs_};
            } else if (elapsedMs_ - player.rescue->startedAt >= rescueDurationMs) {
                readyToRevive.push_back(&player);
            }
        } else {
            player.rescue.reset();
            if (pressed && !player.hurt) {
                if (tapTargets[i].cancel) cancelSearch(player, "cancelled");
                else if (tapTargets[i].support) claimSupport(player, *tapTargets[i].support);
                else if (const auto index = nearestSupply(player)) startSearch(player, *index);
            }
            advanceSearch(player);
        }
    }

    for (auto* rescuer : readyToRevive) {
        auto* target = getPlayer(rescuer->rescue->targetId);
        if (target != nullptr && target->hp == 0) {
            target->hp = 40;
            events_.emplace_back(Json::Object{{"type", "revived"}, {"playerId", rescuer->id},
                                              {"targetPlayerId", target->id}});
        }
    }
    for (auto& player : players_) {
        if (!player.rescue) continue;
        const auto* target = getPlayer(player.rescue->targetId);
        if (target == nullptr || target->hp > 0) player.rescue.reset();
    }
}

void Match::checkResult() {
    if (ended()) return;
    if (players_.empty()) {
        resultReason_ = "team_left";
    } else if (std::none_of(players_.begin(), players_.end(), [](const Player& player) { return player.hp > 0; })) {
        resultReason_ = "team_down";
    } else if (elapsedMs_ == level_.durationMs) {
        resultReason_ = "dawn";
    }
}

Json Match::enemySnapshot(const Enemy& enemy, bool active, const Player* viewer) const {
    Json swing, action;
    if (enemy.swing) {
        const auto target = !enemy.swing->door && canSeePlayer(viewer, enemy.swing->playerId)
            ? Json(enemy.swing->playerId) : Json{};
        const auto door = enemy.swing->door && (!viewer || canSeeDoor(*viewer)) ? Json(district_.door.id) : Json{};
        swing = Json::Object{{"targetPlayerId", target}, {"doorId", door},
                             {"startedAtMs", enemy.swing->startedAt}, {"resolvesAtMs", enemy.swing->resolvesAt},
                             {"skillId", enemy.definition->meleeId}};
        const auto& definition = std::get<MeleeSwing>(config_->skills.at(enemy.definition->meleeId));
        action = Json::Object{{"kind", definition.heavy ? "heavy" : "melee"},
                              {"phase", "windup"}, {"skillId", enemy.definition->meleeId},
                              {"targetPlayerId", target}, {"doorId", door},
                              {"startedAtMs", enemy.swing->startedAt}, {"endsAtMs", enemy.swing->resolvesAt}};
    } else if (enemy.charge) {
        const auto& plan = *enemy.charge;
        const auto& skill = std::get<ChargeAttack>(config_->skills.at(enemy.definition->chargeId));
        Json::Object charge{{"kind", "charge"}, {"phase", plan.active ? "active" : "windup"},
                              {"skillId", enemy.definition->chargeId},
                              {"targetPlayerId", canSeePlayer(viewer, plan.targetId) ? Json(plan.targetId) : Json{}},
                              {"doorId", Json{}}, {"startedAtMs", plan.startedAt}, {"endsAtMs", plan.endsAt},
                              {"radius", skill.hitRadius}};
        if (!viewer || (canSee(*viewer, plan.from) && canSee(*viewer, plan.to))) {
            charge.emplace("from", pointDisplay(plan.from));
            charge.emplace("to", pointDisplay(plan.to));
        }
        action = std::move(charge);
    }
    const bool marked = enemy.markedUntil > elapsedMs_;
    const auto slowdown = effectiveSlowdown(enemy);
    return Json::Object{
        {"enemyId", enemy.id}, {"kindId", enemy.kindId}, {"x", coordinate(enemy.position.x)},
        {"y", coordinate(enemy.position.y)}, {"hp", enemy.hp}, {"maxHp", enemy.definition->maxHp},
        {"targetPlayerId", !enemy.targetId.empty() && canSeePlayer(viewer, enemy.targetId) ? Json(enemy.targetId) : Json{}},
        {"source", enemy.source == EnemySource::preplaced ? "preplaced" : enemy.source == EnemySource::wave ? "wave" : "wandering"},
        {"state", active ? "active" : "dormant"}, {"swing", std::move(swing)},
        {"action", std::move(action)},
        {"markedUntilMs", marked ? enemy.markedUntil : 0}, {"markedByPlayerId", marked && canSeePlayer(viewer, enemy.markedBy) ? Json(enemy.markedBy) : Json{}},
        {"slowedUntilMs", slowdown.until}, {"slowMultiplier", slowdown.multiplier},
    };
}

Json::Object Match::snapshot(bool includeEvents, std::string_view viewerId) const {
    const auto* viewer = district_.large() && !viewerId.empty() ? getPlayer(viewerId) : nullptr;
    const auto visible = [&](Point position) { return viewer == nullptr || canSee(*viewer, position); };
    Json::Array playerData, team, enemyData, supplies, waveData;
    for (const auto& player : players_) {
        if (district_.large()) {
            team.emplace_back(Json::Object{{"playerId", player.id}, {"classId", player.classId}, {"connected", player.connected},
                                           {"hp", player.hp}, {"maxHp", maxHp(player)}, {"downed", player.hp == 0},
                                           {"level", player.level}});
        }
        if (!canSeePlayer(viewer, player.id)) continue;
        Json rescue, interaction, search;
        if (player.rescue && !ended() && canSeePlayer(viewer, player.rescue->targetId)) {
            rescue = Json::Object{{"targetPlayerId", player.rescue->targetId},
                                  {"elapsedMs", elapsedMs_ - player.rescue->startedAt},
                                  {"requiredMs", rescueDurationMs}};
        }
        if (player.hp > 0 && player.connected && !ended() && (viewer == nullptr || player.id == viewer->id)) {
            if (const auto* downed = nearestDowned(player)) {
                interaction = Json::Object{{"kind", "rescue"}, {"targetId", downed->id}};
            } else if (player.search) {
                const auto& supply = district_.supplies[player.search->index];
                if (visible(supply.position)) interaction = Json::Object{{"kind", supplyKindName(supply.kind)}, {"targetId", supply.id}};
            } else if (const auto support = nearestSupport(player, elapsedMs_)) {
                interaction = Json::Object{{"kind", "support"}, {"targetId", supports_[*support].id}};
            } else if (const auto index = nearestSupply(player)) {
                const auto& supply = district_.supplies[*index];
                interaction = Json::Object{{"kind", supplyKindName(supply.kind)}, {"targetId", supply.id}};
            }
        }
        if (player.search && !ended() && visible(district_.supplies[player.search->index].position)) {
            const auto index = player.search->index;
            search = Json::Object{{"supplyId", district_.supplies[index].id}, {"startedAtMs", player.search->startedAt},
                                  {"elapsedMs", elapsedMs_ - player.search->startedAt},
                                  {"requiredMs", level_.supplies[index].durationMs},
                                  {"useVoucher", player.search->useVoucher}};
        }
        const auto& weapon = std::get<HitscanShot>(config_->skills.at(player.definition->shotId));
        Json::Object data{
            {"playerId", player.id}, {"classId", player.classId}, {"x", coordinate(player.position.x)},
            {"y", coordinate(player.position.y)}, {"hp", player.hp}, {"maxHp", maxHp(player)},
            {"moveSpeed", moveSpeed(player)}, {"damage", damage(player, weapon)}, {"progression", progression(player)},
            {"ammo", player.ammo}, {"downed", player.hp == 0}, {"connected", player.connected},
            {"rescue", std::move(rescue)}, {"interaction", std::move(interaction)}, {"search", std::move(search)},
            {"activeSkills", activeSkills(player)},
        };
        if (district_.large()) {
            data.emplace("facing", Json::Object{{"x", player.facing.x}, {"y", player.facing.y}});
            data.emplace("visionRange", player.definition->visionRange);
        }
        playerData.emplace_back(std::move(data));
    }
    std::vector<int> alive(level_.waves.size());
    std::set<std::string_view> visibleEnemyIds;
    const auto addEnemy = [&](const Enemy& enemy, bool active) {
        if (enemy.hp == 0 || !visible(enemy.position)) return;
        visibleEnemyIds.insert(enemy.id);
        enemyData.push_back(enemySnapshot(enemy, active, viewer));
    };
    for (const auto& enemy : enemies_) {
        if (enemy.waveIndex >= 0) ++alive[static_cast<std::size_t>(enemy.waveIndex)];
        addEnemy(enemy, true);
    }
    for (const auto& cell : viewCells(viewer)) {
        for (const auto& enemy : dormant_.at(cell)) {
            if (viewer || seenOnScreen(enemy.position)) addEnemy(enemy, false);
        }
    }
    for (std::size_t i = 0; i < district_.supplies.size(); ++i) {
        const auto& supply = district_.supplies[i];
        if (!visible(supply.position)) continue;
        Json::Object site{
            {"supplyId", supply.id}, {"kind", supplyKindName(supply.kind)},
            {"x", supply.position.x}, {"y", supply.position.y}, {"availableAtMs", supplyAvailableAt_[i]},
            {"remainingMs", std::max<Milliseconds>(0, supplyAvailableAt_[i] - elapsedMs_)},
            {"searchMs", level_.supplies[i].durationMs},
            {"voucherAvailable", supplyAvailableAt_[i] > elapsedMs_ && supplyActive(i) &&
                                 !voucherUsedInCooldown_[i] && teamSupplyVouchers_ > 0},
        };
        if (level_.ammoRoute && supply.kind == SupplyKind::ammo) site.emplace("active", supplyActive(i));
        supplies.emplace_back(std::move(site));
    }
    Json warning;
    int wavesCleared = 0;
    for (std::size_t i = 0; i < level_.waves.size(); ++i) {
        const auto& wave = level_.waves[i];
        const auto& state = waveState_[i];
        Json::Array sides;
        for (const auto side : wave.sides) sides.emplace_back(sideName(side));
        const auto primarySide = sideName(wave.sides.front());
        waveData.emplace_back(Json::Object{
            {"number", i + 1}, {"side", primarySide}, {"sides", sides}, {"startsAtMs", wave.startsAtMs},
            {"planned", state.planned}, {"spawned", state.spawned}, {"batches", wave.batches.size()},
            {"spawnedBatches", state.spawnedBatches}, {"alive", alive[i]},
            {"queued", state.enqueued - state.spawned},
        });
        if (!ended() && elapsedMs_ >= wave.warningAtMs && elapsedMs_ < wave.startsAtMs) {
            warning = Json::Object{{"wave", i + 1}, {"side", primarySide}, {"sides", std::move(sides)},
                                   {"spawnsAtMs", wave.startsAtMs}};
        }
        if (state.spawned == state.planned && alive[i] == 0) ++wavesCleared;
    }
    Json result;
    if (ended()) {
        Json::Array stats = departed_;
        for (const auto& player : players_) {
            stats.emplace_back(Json::Object{{"playerId", player.id}, {"progression", progression(player)}});
        }
        result = Json::Object{{"outcome", resultReason_ == "dawn" ? "win" : "loss"}, {"reason", resultReason_},
                              {"teamKills", teamKills_}, {"wavesCleared", wavesCleared},
                              {"searchesCompleted", searchesCompleted_}, {"players", std::move(stats)},
                              {"pressure", Json::Object{{"nearbyEmptyMs", nearbyEmptyMs_},
                                                        {"longestNearbyEmptyMs", longestNearbyEmptyMs_},
                                                        {"noActiveEnemiesMs", noActiveEnemiesMs_},
                                                        {"uniqueNearbyEnemies", nearEnemyIds_.size()},
                                                        {"firstNearbyAtMs", firstNearbyAtMs_ ? Json(*firstNearbyAtMs_) : Json{}}}}};
    }

    int queuedSpawns = 0;
    for (const auto& batch : pendingBatches_) queuedSpawns += batch.batch->count(startingPlayers_);
    Json::Object state{
        {"tick", tick_}, {"elapsedMs", elapsedMs_}, {"levelId", level_.id}, {"durationMs", level_.durationMs},
        {"remainingMs", level_.durationMs - elapsedMs_}, {"world", Json::Object{{"width", district_.width()}, {"height", district_.height()}}},
        {"players", std::move(playerData)}, {"enemies", std::move(enemyData)}, {"supplies", std::move(supplies)},
        {"door", Json::Object{{"id", district_.door.id}, {"closed", doorClosed()}, {"hitsRemaining", doorHitsRemaining_}}},
        {"startingPlayers", startingPlayers_}, {"waves", std::move(waveData)}, {"teamKills", teamKills_},
        {"maxAliveEnemies", startingPlayers_ * level_.maxAlivePerPlayer}, {"queuedSpawns", queuedSpawns},
        {"searchesCompleted", searchesCompleted_},
        {"teamSupplyVouchers", teamSupplyVouchers_}, {"teamSupplyVoucherCap", config_->teamVoucherCap},
        {"slowFields", fieldSnapshots(viewer)}, {"supportObjects", supportSnapshots(viewer)},
        {"warning", std::move(warning)}, {"wanderingSpawned", wanderingSpawned_}, {"wanderingPlanned", wanderingPlanned_},
        {"reinforcementAlive", reinforcementAlive_}, {"activeEnemies", enemies_.size()},
        {"events", includeEvents ? (viewer ? Json(visibleEvents(*viewer, visibleEnemyIds)) : Json(events_)) : Json(Json::Array{})}, {"result", std::move(result)},
    };
    if (level_.ammoRoute) {
        const auto& waypoint = (*level_.ammoRoute)[ammoRouteIndex_];
        state.emplace("ammoWaypoint", Json::Object{
            {"supplyId", district_.supplies[waypoint.supplyIndex].id}, {"side", sideName(waypoint.side)},
            {"x", waypoint.position.x}, {"y", waypoint.position.y},
        });
    }
    if (district_.large()) state.emplace("team", std::move(team));
    return state;
}

} // namespace longnight
