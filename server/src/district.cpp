#include "district.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <vector>

namespace longnight {
namespace {

const std::vector<Rectangle> baseWalls{
    {"garage-north", 1400, 760, 400, 20},
    {"garage-south", 1400, 1040, 400, 20},
    {"garage-west-north", 1400, 780, 20, 62},
    {"garage-west-south", 1400, 958, 20, 82},
    {"garage-east-north", 1780, 780, 20, 80},
    {"garage-east-south", 1780, 964, 20, 76},
    {"store-block", 1035, 1180, 250, 255},
    {"pharmacy-block", 1670, 1300, 240, 210},
    {"warehouse", 2080, 650, 270, 220},
    {"north-block", 690, 525, 370, 235},
};

constexpr double infinity = std::numeric_limits<double>::infinity();

Rectangle expanded(const Rectangle& rect, double margin) {
    return {{}, rect.x - margin, rect.y - margin, rect.width + 2 * margin, rect.height + 2 * margin};
}

bool contains(const Rectangle& rect, Point point) {
    return point.x >= rect.x && point.x <= rect.x + rect.width &&
           point.y >= rect.y && point.y <= rect.y + rect.height;
}

double contact(double start, double target, double low, double high) {
    if (start <= low && target > low) return low;
    if (start >= high && target < high) return high;
    return target;
}

bool clipAxis(double start, double direction, double low, double high, double& first, double& last) {
    if (std::abs(direction) < 1e-9) return start >= low && start <= high;
    double enter = (low - start) / direction;
    double exit = (high - start) / direction;
    if (enter > exit) std::swap(enter, exit);
    first = std::max(first, enter);
    last = std::min(last, exit);
    return first <= last;
}

double hit(const Rectangle& rect, Point from, Point direction, double reach) {
    double first = 0;
    double last = reach;
    if (clipAxis(from.x, direction.x, rect.x, rect.x + rect.width, first, last) &&
        clipAxis(from.y, direction.y, rect.y, rect.y + rect.height, first, last)) {
        return first;
    }
    return infinity;
}

Json rectangleDisplay(const Rectangle& rect) {
    return Json::Object{{"id", rect.id}, {"x", rect.x}, {"y", rect.y},
                        {"width", rect.width}, {"height", rect.height}};
}

} // namespace

Point operator+(Point a, Point b) { return {a.x + b.x, a.y + b.y}; }
Point operator-(Point a, Point b) { return {a.x - b.x, a.y - b.y}; }
Point operator*(Point point, double scale) { return {point.x * scale, point.y * scale}; }
double magnitude(Point point) { return std::hypot(point.x, point.y); }
double distance(Point a, Point b) { return magnitude(a - b); }
Point unit(Point point) {
    const auto length = magnitude(point);
    return length == 0 ? Point{} : point * (1 / length);
}

std::string_view sideName(Side side) { return side == Side::west ? "west" : "east"; }
std::string_view supplyKindName(SupplyKind kind) { return kind == SupplyKind::ammo ? "ammo" : "medical"; }

bool visibleGround(Point camera, Point ground) {
    const auto delta = ground - camera;
    return std::abs((delta.x - delta.y) * projectionX) <= 812 && std::abs(delta.x + delta.y) <= 750;
}

struct District::Navigation {
    Navigation(const District& district, bool doorClosed) {
        const double clearance = district.enemyRadius - 0.25;
        const auto& walls = district.solids_[doorClosed];
        for (const auto& solid : walls) {
            const auto rect = expanded(solid, clearance + 2);
            for (const double x : {rect.x, rect.x + rect.width}) {
                for (const double y : {rect.y, rect.y + rect.height}) {
                    if (district.openGround({x, y}, doorClosed, clearance)) points.push_back({x, y});
                }
            }
        }
        links.assign(points.size(), std::vector<double>(points.size(), infinity));
        for (std::size_t i = 0; i < points.size(); ++i) {
            for (std::size_t j = 0; j < i; ++j) {
                if (district.clearPath(points[i], points[j], doorClosed, clearance)) {
                    links[i][j] = links[j][i] = distance(points[i], points[j]);
                }
            }
        }
    }

    std::vector<Point> points;
    std::vector<std::vector<double>> links;
};

District::District(MapLayout layout)
    : id(std::move(layout.id)), grid(layout.grid), garage(std::move(layout.garage)), door(std::move(layout.door)),
      doorApproach{door.x - layout.enemyRadius - 4, door.y + door.height / 2}, startCenter(layout.startCenter),
      spacing(layout.spacing), fullRoomSpacing(layout.fullRoomSpacing),
      playerRadius(layout.playerRadius), enemyRadius(layout.enemyRadius),
      supplies(layout.supplies), entries_(layout.entries) {
    solids_[false] = std::move(layout.walls);
    solids_[true] = solids_[false];
    solids_[true].push_back(door);
    navigation_[false] = std::make_shared<Navigation>(*this, false);
    navigation_[true] = std::make_shared<Navigation>(*this, true);

    Json::Array wallList, supplyList, entryList;
    for (const auto& wall : solids_[false]) wallList.push_back(rectangleDisplay(wall));
    for (const auto& supply : supplies) {
        supplyList.emplace_back(Json::Object{{"supplyId", supply.id}, {"kind", supplyKindName(supply.kind)},
                                             {"x", supply.position.x}, {"y", supply.position.y}});
    }
    for (const auto side : {Side::west, Side::east}) {
        const auto pos = spawnEntry(side);
        entryList.emplace_back(Json::Object{{"side", sideName(side)}, {"x", pos.x}, {"y", pos.y}});
    }
    Json::Object map{{"id", id}, {"garage", rectangleDisplay(garage)},
                     {"door", rectangleDisplay(door)}, {"walls", std::move(wallList)},
                     {"supplies", std::move(supplyList)}, {"entries", std::move(entryList)},
                     {"playerRadius", playerRadius}, {"enemyRadius", enemyRadius}};
    if (large()) {
        map.emplace("grid", Json::Object{{"columns", grid.columns}, {"rows", grid.rows},
                                         {"tileSize", grid.tileSize}, {"chunkSize", grid.chunkSize}});
        Json::Array roadList, passageList;
        for (const auto& road : layout.roads) roadList.push_back(rectangleDisplay(road));
        for (const auto& passage : layout.passages) passageList.push_back(rectangleDisplay(passage));
        map.emplace("roads", std::move(roadList));
        map.emplace("passages", std::move(passageList));
        map.emplace("vision", Json::Object{{"halfAngleDeg", 60}});
        map.insert_or_assign("supplies", Json::Array{});
    }
    display_ = std::move(map);
}

Point District::spawnEntry(Side side) const { return entries_[side == Side::west ? 0 : 1]; }

bool District::clearPath(Point from, Point to, bool doorClosed, double radius) const {
    const auto& walls = solids_[doorClosed];
    return std::none_of(walls.begin(), walls.end(), [&](const Rectangle& wall) {
        return std::isfinite(hit(expanded(wall, radius), from, to - from, 1));
    });
}

Point District::slide(Point from, Point offset, double radius, bool doorClosed) const {
    Point target{std::clamp(from.x + offset.x, radius, width() - radius),
                 std::clamp(from.y + offset.y, radius, height() - radius)};
    for (const auto& solid : solids_[doorClosed]) {
        const auto rect = expanded(solid, radius);
        if (from.y > rect.y && from.y < rect.y + rect.height) {
            target.x = contact(from.x, target.x, rect.x, rect.x + rect.width);
        }
    }
    for (const auto& solid : solids_[doorClosed]) {
        const auto rect = expanded(solid, radius);
        if (target.x > rect.x && target.x < rect.x + rect.width) {
            target.y = contact(from.y, target.y, rect.y, rect.y + rect.height);
        }
    }
    return target;
}

double District::obstructionDistance(Point from, Point direction, double reach, bool doorClosed) const {
    double closest = infinity;
    for (const auto& solid : solids_[doorClosed]) {
        closest = std::min(closest, hit(solid, from, direction, reach));
    }
    return closest;
}

double District::straightTravel(Point from, Point direction, double reach, double radius, bool doorClosed) const {
    double clear = reach;
    if (direction.x > 0) clear = std::min(clear, (width() - radius - from.x) / direction.x);
    if (direction.x < 0) clear = std::min(clear, (radius - from.x) / direction.x);
    if (direction.y > 0) clear = std::min(clear, (height() - radius - from.y) / direction.y);
    if (direction.y < 0) clear = std::min(clear, (radius - from.y) / direction.y);
    clear = std::max(0.0, clear);
    for (const auto& solid : solids_[doorClosed]) {
        // Keep contact with a wall from trapping motion parallel to that wall.
        const auto padded = expanded(solid, radius - 0.001);
        clear = std::min(clear, hit(padded, from, direction, clear));
    }
    return std::max(0.0, clear - 0.001 * (clear < reach));
}

bool District::openGround(Point point, bool doorClosed, double radius) const {
    if (!std::isfinite(point.x) || !std::isfinite(point.y) ||
        point.x < radius || point.x > width() - radius ||
        point.y < radius || point.y > height() - radius) return false;
    const auto& walls = solids_[doorClosed];
    return std::none_of(walls.begin(), walls.end(), [&](const Rectangle& wall) {
        return contains(expanded(wall, radius), point);
    });
}

bool District::insideGarage(Point point) const {
    return point.x > garage.x && point.x < garage.x + garage.width &&
           point.y > garage.y && point.y < garage.y + garage.height;
}

Point District::nextWaypoint(Point from, Point goal, bool doorClosed) const {
    // A target may be flush against its collision surface. The route can come right up to it.
    const double clearance = enemyRadius - 0.25;
    if (clearPath(from, goal, doorClosed, clearance)) return goal;

    const auto& nav = *navigation_[doorClosed];
    const auto size = nav.points.size();
    std::vector<double> costs(size, infinity);
    std::vector<std::size_t> first(size, size);
    std::vector<bool> settled(size, false);
    for (std::size_t i = 0; i < size; ++i) {
        if (clearPath(from, nav.points[i], doorClosed, clearance)) {
            costs[i] = distance(from, nav.points[i]);
            first[i] = i;
        }
    }

    double best = infinity;
    Point waypoint = from;
    for (std::size_t i = 0; i < size; ++i) {
        std::size_t nearest = size;
        double nearestCost = best;
        for (std::size_t j = 0; j < size; ++j) {
            if (!settled[j] && costs[j] < nearestCost) {
                nearest = j;
                nearestCost = costs[j];
            }
        }
        if (nearest == size) break;
        settled[nearest] = true;
        const auto remaining = distance(nav.points[nearest], goal);
        if (nearestCost + remaining < best && clearPath(nav.points[nearest], goal, doorClosed, clearance)) {
            best = nearestCost + remaining;
            waypoint = nav.points[first[nearest]];
        }
        for (std::size_t j = 0; j < size; ++j) {
            const double via = nearestCost + nav.links[nearest][j];
            if (via < costs[j]) {
                costs[j] = via;
                first[j] = first[nearest];
            }
        }
    }
    return waypoint;
}

const District& legacyDistrict() {
    static const District district(MapLayout{
        "garage-district", {}, {"garage", 1400, 760, 400, 300}, {"garage-door", 1400, 842, 20, 116},
        {1600, 900}, 120, 96, playerRadius, enemyRadius, baseSupplySites, {{{180, 900}, {3020, 900}}},
        baseWalls, {}, {}
    });
    return district;
}

} // namespace longnight
