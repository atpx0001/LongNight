#include "match.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <utility>

namespace longnight {
namespace {

constexpr double pi = 3.14159265358979323846;

std::uint64_t randomWord(std::uint64_t& state) {
    auto value = (state += UINT64_C(0x9e3779b97f4a7c15));
    value = (value ^ (value >> 30)) * UINT64_C(0xbf58476d1ce4e5b9);
    value = (value ^ (value >> 27)) * UINT64_C(0x94d049bb133111eb);
    return value ^ (value >> 31);
}

} // namespace

Match::Enemy Match::makeEnemy(std::string_view kindId, Side entry, Point position, EnemySource source, int waveIndex) {
    const auto found = config_->enemies.find(kindId);
    if (found == config_->enemies.end()) throw std::logic_error("Unknown simulation enemy.");
    Enemy enemy;
    enemy.randomState = nextEnemyId_;
    enemy.id = "e" + std::to_string(nextEnemyId_++);
    enemy.kindId = kindId;
    enemy.definition = &found->second;
    enemy.position = enemy.home = position;
    enemy.entry = entry;
    enemy.hp = enemy.definition->maxHp;
    enemy.source = source;
    enemy.waveIndex = waveIndex;
    return enemy;
}

void Match::spawnEnemy(std::string_view kindId, Side entry, Point position, int waveIndex) {
    enemies_.push_back(makeEnemy(kindId, entry, position,
                                waveIndex < 0 ? EnemySource::wandering : EnemySource::wave, waveIndex));
    ++reinforcementAlive_;
}

void Match::initPreplaced() {
    for (const auto& group : level_.preplaced) {
        for (int i = 0; i < group.count(startingPlayers_); ++i) {
            const auto position = group.points[static_cast<std::size_t>(i)];
            const auto side = position.x < district_.door.x ? Side::west : Side::east;
            auto enemy = makeEnemy(group.enemyId, side, position, EnemySource::preplaced);
            maxRoamRadius_ = std::max(maxRoamRadius_, enemy.definition->roam->radius);
            maxAlertRange_ = std::max(maxAlertRange_, enemy.definition->aggroRange);
            dormant_[cellAt(position)].push_back(std::move(enemy));
        }
    }
}

Match::Cell Match::cellAt(Point position) const {
    const auto units = district_.chunkUnits();
    return {static_cast<int>(std::clamp(position.x, 0.0, district_.width() - 0.001)) / units,
            static_cast<int>(std::clamp(position.y, 0.0, district_.height() - 0.001)) / units};
}

std::vector<Match::Cell> Match::dormantCells(Point position, double range) const {
    std::vector<Cell> result;
    if (dormant_.empty()) return result;
    const auto low = cellAt(position - Point{range, range});
    const auto high = cellAt(position + Point{range, range});
    for (int x = low.first; x <= high.first; ++x) {
        auto cell = dormant_.lower_bound({x, low.second});
        while (cell != dormant_.end() && cell->first.first == x && cell->first.second <= high.second) {
            result.push_back(cell++->first);
        }
    }
    return result;
}

std::vector<Match::Cell> Match::viewCells(const Player* viewer) const {
    if (viewer) return dormantCells(viewer->position, cameraGroundReach + maxRoamRadius_);
    std::set<Cell> cells;
    for (const auto& player : players_) {
        if (!player.connected) continue;
        const auto near = dormantCells(player.position, cameraGroundReach + maxRoamRadius_);
        cells.insert(near.begin(), near.end());
    }
    return {cells.begin(), cells.end()};
}

bool Match::seenOnScreen(Point position) const {
    return std::any_of(players_.begin(), players_.end(), [&](const Player& player) {
        return player.connected && visibleGround(player.position, position);
    });
}

const Match::Player* Match::nearestStanding(Point position, double range, bool onlineOnly) const {
    const Player* nearest = nullptr;
    double closest = range;
    for (const auto& player : players_) {
        if (player.hp == 0 || (onlineOnly && !player.connected)) continue;
        const auto separation = distance(player.position, position);
        if (separation <= closest && (nearest == nullptr || separation < closest)) {
            nearest = &player;
            closest = separation;
        }
    }
    return nearest;
}

void Match::updateDormant(bool advancePatrol) {
    std::set<Cell> cells;
    const auto radius = std::max(cameraGroundReach, maxAlertRange_) + maxRoamRadius_;
    for (const auto& player : players_) {
        if (!player.connected) continue;
        const auto near = dormantCells(player.position, radius);
        cells.insert(near.begin(), near.end());
    }
    for (const auto& cell : cells) {
        auto& group = dormant_.at(cell);
        group.erase(std::remove_if(group.begin(), group.end(), [&](Enemy& enemy) {
            if (enemy.hp == 0) return true;
            if (const auto* target = nearestStanding(enemy.position, enemy.definition->aggroRange, true)) {
                enemy.targetId = target->id;
                enemies_.push_back(std::move(enemy));
                return true;
            }
            if (advancePatrol && seenOnScreen(enemy.position)) roam(enemy);
            if (const auto* target = nearestStanding(enemy.position, enemy.definition->aggroRange, true)) {
                enemy.targetId = target->id;
                enemies_.push_back(std::move(enemy));
                return true;
            }
            return false;
        }), group.end());
        if (group.empty()) dormant_.erase(cell);
    }
}

void Match::roam(Enemy& enemy) {
    const auto& rules = *enemy.definition->roam;
    if (enemy.roamElapsed >= enemy.roamTurnAt) {
        const auto angle = (randomWord(enemy.randomState) % 3600) * pi / 1800;
        enemy.roamDirection = {std::cos(angle), std::sin(angle)};
        const auto duration = static_cast<std::uint64_t>(rules.turnMaxMs - rules.turnMinMs) + 1;
        enemy.roamTurnAt = enemy.roamElapsed + rules.turnMinMs + randomWord(enemy.randomState) % duration;
    }
    const double speed = rules.speed * effectiveSlowdown(enemy).multiplier;
    const auto travel = speed * (deltaMs_ / 1000.0);
    const auto from = enemy.position;
    auto next = district_.slide(from, enemy.roamDirection * travel, district_.enemyRadius, doorClosed());
    if (distance(next, enemy.home) > rules.radius) {
        enemy.roamDirection = unit(enemy.home - from);
        next = district_.slide(from, enemy.roamDirection * std::min(travel, distance(enemy.home, from)),
                               district_.enemyRadius, doorClosed());
    }
    if (distance(next, enemy.home) <= rules.radius) enemy.position = next;
    enemy.roamElapsed += deltaMs_;
    if (distance(from, enemy.position) < 0.01) enemy.roamTurnAt = enemy.roamElapsed;
}

std::optional<Point> Match::reinforcementPoint(Side side, const std::vector<Point>& reserved) const {
    const auto& rules = *level_.spawnRules;
    std::vector<const Player*> group;
    for (const auto& player : players_) if (player.connected && player.hp > 0) group.push_back(&player);
    if (group.empty()) return std::nullopt;
    const auto landmark = district_.spawnEntry(side);
    const auto measure = [&](const Player* player) {
        const auto near = [&](Point point) { return distance(player->position, point) <= rules.localRadius; };
        const auto alive = std::count_if(enemies_.begin(), enemies_.end(), [&](const Enemy& enemy) {
            return enemy.hp > 0 && near(enemy.position);
        });
        return std::pair(alive + std::count_if(reserved.begin(), reserved.end(), near), distance(landmark, player->position));
    };
    std::stable_sort(group.begin(), group.end(), [&](const Player* a, const Player* b) { return measure(a) < measure(b); });

    const auto suitable = [&](Point point) {
        if (!district_.openGround(point, doorClosed(), district_.enemyRadius)) return false;
        if (nearestStanding(point, rules.minPlayerDistance - 1e-6, true)) return false;
        if (seenOnScreen(point)) return false;
        for (std::size_t i = 0; i < district_.supplies.size(); ++i) {
            if (distance(district_.supplies[i].position, point) <= level_.supplies[i].range) return false;
        }
        if (std::any_of(reserved.begin(), reserved.end(), [&](Point p) { return distance(p, point) < spawnSpacing; })) return false;
        if (std::any_of(enemies_.begin(), enemies_.end(), [&](const Enemy& enemy) {
            return enemy.hp > 0 && distance(enemy.position, point) < spawnSpacing;
        })) return false;
        for (const auto& cell : dormantCells(point, spawnSpacing + maxRoamRadius_)) {
            const auto& background = dormant_.at(cell);
            if (std::any_of(background.begin(), background.end(), [&](const Enemy& enemy) {
                return enemy.hp > 0 && distance(enemy.position, point) < spawnSpacing;
            })) return false;
        }
        return true;
    };

    const double sign = side == Side::west ? -1.0 : 1.0;
    for (const auto edgeSign : {sign, -sign}) {
        for (const auto* player : group) {
            const auto center = player->position;
            if ((landmark.x - center.x) * edgeSign > 0 &&
                distance(center, landmark) <= rules.maxPlayerDistance && suitable(landmark)) return landmark;
            for (int ring = 0; ring <= 4; ++ring) {
                const auto range = rules.minPlayerDistance + (rules.maxPlayerDistance - rules.minPlayerDistance) * ring / 4;
                for (const auto step : {0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6}) {
                    const auto angle = step * pi / 12;
                    const Point candidate = center + Point{std::cos(angle) * edgeSign, std::sin(angle)} * range;
                    if (suitable(candidate)) return candidate;
                }
            }
        }
    }
    return std::nullopt;
}

void Match::recordPressure() {
    bool anyActive = false;
    bool anyNearby = false;
    for (const auto& enemy : enemies_) {
        if (enemy.hp == 0) continue;
        anyActive = true;
        if (nearestStanding(enemy.position, nearbyEnemyRange, true)) {
            anyNearby = true;
            nearEnemyIds_.insert(enemy.id);
        }
    }
    const auto interval = elapsedMs_ == 0 ? 0 : deltaMs_;
    if (!anyActive) noActiveEnemiesMs_ += interval;
    if (anyNearby) {
        if (!firstNearbyAtMs_) firstNearbyAtMs_ = elapsedMs_;
        currentNearbyEmptyMs_ = 0;
    } else {
        nearbyEmptyMs_ += interval;
        currentNearbyEmptyMs_ += interval;
        longestNearbyEmptyMs_ = std::max(longestNearbyEmptyMs_, currentNearbyEmptyMs_);
    }
}

} // namespace longnight
