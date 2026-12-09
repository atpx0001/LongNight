#include "match.hpp"

#include <algorithm>
#include <cmath>

namespace longnight {
namespace {

constexpr double tolerance = 1e-7;

std::optional<Point> positionOf(const Json& object) {
    const auto* x = object.get<double>("x");
    const auto* y = object.get<double>("y");
    return x && y ? std::optional<Point>{{*x, *y}} : std::nullopt;
}

} // namespace

bool Match::canSee(const Player& viewer, Point position) const {
    if (!district_.large()) return true;
    const auto delta = position - viewer.position;
    const auto range = magnitude(delta);
    if (range <= tolerance) return true;
    if (range > viewer.definition->visionRange + tolerance || !visibleGround(viewer.position, position)) return false;
    const double facing = delta.x * viewer.facing.x + delta.y * viewer.facing.y;
    if (facing + tolerance < 0.5 * range) return false;
    return district_.obstructionDistance(viewer.position, delta * (1 / range), range, doorClosed()) + tolerance >= range;
}

bool Match::canSeePlayer(const Player* viewer, std::string_view playerId) const {
    if (viewer == nullptr || viewer->id == playerId) return true;
    const auto* player = getPlayer(playerId);
    return player != nullptr && canSee(*viewer, player->position);
}

bool Match::canSeeDoor(const Player& viewer) const {
    const auto& door = district_.door;
    const auto x = std::clamp(viewer.position.x, door.x, door.x + door.width);
    const auto y = std::clamp(viewer.position.y, door.y, door.y + door.height);
    return canSee(viewer, {x, y});
}

Json::Array Match::visibleEvents(const Player& viewer, const std::set<std::string_view>& visibleEnemyIds) const {
    Json::Array visible;
    const auto seesEnemy = [&](std::string_view id) {
        if (visibleEnemyIds.count(id) != 0) return true;
        const auto found = deadEnemyPositions_.find(id);
        return found != deadEnemyPositions_.end() && canSee(viewer, found->second);
    };
    const auto seesPoint = [&](const Json* object) {
        if (!object) return false;
        const auto position = positionOf(*object);
        return position && canSee(viewer, *position);
    };

    for (const auto& event : events_) {
        bool actorsVisible = true;
        for (const auto key : {"playerId", "targetPlayerId", "killerPlayerId"}) {
            if (const auto* id = event.get<std::string>(key); id && !canSeePlayer(&viewer, *id)) {
                actorsVisible = false;
                break;
            }
        }
        if (!actorsVisible) continue;
        if (const auto at = positionOf(event); at && !canSee(viewer, *at)) continue;
        const auto* enemy = event.get<std::string>("enemyId");
        const auto* type = event.get<std::string>("type");
        if (*type == "shot") {
            if (!seesPoint(event.find("from"))) continue;
            const bool endVisible = seesPoint(event.find("to"));
            const bool hitVisible = !enemy || seesEnemy(*enemy);
            if (endVisible && hitVisible) {
                visible.push_back(event);
            } else {
                auto muzzle = *event.as<Json::Object>();
                muzzle.insert_or_assign("to", *event.find("from"));
                muzzle.insert_or_assign("enemyId", Json{});
                muzzle.insert_or_assign("damage", 0);
                muzzle.insert_or_assign("bonusDamage", 0);
                muzzle.insert_or_assign("blocked", false);
                visible.emplace_back(std::move(muzzle));
            }
            continue;
        }
        if (enemy && !seesEnemy(*enemy)) continue;
        if (event.get<std::string>("doorId") && !canSeeDoor(viewer)) continue;
        if (const auto* siteId = event.get<std::string>("supplyId")) {
            const auto& sites = district_.supplies;
            const auto site = std::find_if(sites.begin(), sites.end(), [&](const SupplySite& candidate) {
                return candidate.id == *siteId;
            });
            if (site == sites.end() || !canSee(viewer, site->position)) continue;
        }
        if (const auto* supportId = event.get<std::string>("supportId")) {
            const auto support = std::find_if(supports_.begin(), supports_.end(), [&](const SupportObject& candidate) {
                return candidate.id == *supportId;
            });
            if (support == supports_.end() || !canSee(viewer, support->position)) continue;
        }
        visible.push_back(event);
    }
    return visible;
}

} // namespace longnight
