#pragma once

#include "json.hpp"

#include <array>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace longnight {

struct Point {
    double x = 0;
    double y = 0;
};

Point operator+(Point left, Point right);
Point operator-(Point left, Point right);
Point operator*(Point point, double scale);
double magnitude(Point point);
double distance(Point a, Point b);
Point unit(Point point);

struct Rectangle {
    std::string id;
    double x;
    double y;
    double width;
    double height;
};

enum class SupplyKind { ammo, medical };
enum class Side { west, east };

struct SupplySite {
    std::string_view id;
    SupplyKind kind;
    Point position;
};

struct WorldGrid {
    int columns = 0, rows = 0, tileSize = 96, chunkSize = 16;
};

inline constexpr int legacyWorldWidth = 3200;
inline constexpr int legacyWorldHeight = 1800;
inline constexpr double playerRadius = 18;
inline constexpr double enemyRadius = 16;
inline constexpr double projectionX = 0.7071067811865475244;
inline constexpr double cameraGroundReach = (812 / projectionX + 750) / 2;
inline constexpr double nearbyEnemyRange = 600;
inline constexpr double spawnSpacing = 35;
inline constexpr std::array<SupplySite, 3> baseSupplySites{{
    {"store-ammo", SupplyKind::ammo, {1450, 1210}},
    {"loading-ammo", SupplyKind::ammo, {2140, 990}},
    {"pharmacy-medical", SupplyKind::medical, {1780, 1218}},
}};

struct MapLayout {
    std::string id;
    WorldGrid grid;
    Rectangle garage, door;
    Point startCenter;
    double spacing, fullRoomSpacing, playerRadius, enemyRadius;
    std::array<SupplySite, baseSupplySites.size()> supplies;
    std::array<Point, 2> entries;
    std::vector<Rectangle> walls, passages, roads;
};

std::string_view sideName(Side side);
std::string_view supplyKindName(SupplyKind kind);
bool visibleGround(Point camera, Point ground);

class District {
public:
    explicit District(MapLayout layout);

    bool large() const { return grid.columns > 0; }
    int width() const { return large() ? grid.columns * grid.tileSize : legacyWorldWidth; }
    int height() const { return large() ? grid.rows * grid.tileSize : legacyWorldHeight; }
    int chunkUnits() const { return grid.chunkSize * grid.tileSize; }
    Point spawnEntry(Side side) const;
    Point slide(Point from, Point offset, double radius, bool doorClosed) const;
    double obstructionDistance(Point from, Point direction, double reach, bool doorClosed) const;
    double straightTravel(Point from, Point direction, double reach, double radius, bool doorClosed) const;
    bool openGround(Point point, bool doorClosed, double radius = 0) const;
    bool insideGarage(Point point) const;
    Point nextWaypoint(Point from, Point goal, bool doorClosed) const;
    const Json& display() const { return display_; }

    const std::string id;
    const WorldGrid grid;
    const Rectangle garage, door;
    const Point doorApproach, startCenter;
    const double spacing, fullRoomSpacing, playerRadius, enemyRadius;
    const std::array<SupplySite, baseSupplySites.size()> supplies;

private:
    struct Navigation;
    bool clearPath(Point from, Point to, bool doorClosed, double radius) const;

    std::array<Point, 2> entries_;
    std::array<std::vector<Rectangle>, 2> solids_;
    std::array<std::shared_ptr<const Navigation>, 2> navigation_;
    Json display_;
};

const District& legacyDistrict();

} // namespace longnight
