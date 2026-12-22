import { FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { DistrictMap, MapRectangle } from "./protocol.js";
import { DistrictVision } from "./scene-vision.js";

export const repairVanId = "garage-repair-van";
type Face = "east" | "south";

export interface StreetLamp extends Vector {
  radius: number;
  color: string;
  height: number;
  power: number;
  owner: string;
  face?: Face;
  reflection?: "wet-amber" | "wet-mint" | "wet-sky";
  pool: Vector;
  origin: Vector;
  blockers: readonly MapRectangle[];
  // Reused until the map or shutter changes. Stored in ground coordinates.
  aperture?: Path2D;
  irradiance?: HTMLCanvasElement;
}

function aperture(lamp: StreetLamp): Path2D {
  if (lamp.aperture) return lamp.aperture;
  const facing = lamp.face === "south" ? { x: 0, y: 1 } : { x: 1, y: 0 };
  const reach = lamp.radius + Math.hypot(lamp.pool.x - lamp.origin.x, lamp.pool.y - lamp.origin.y);
  const shape = new DistrictVision(lamp.origin, facing, reach, lamp.face ? 90 : 180, lamp.blockers);
  const path = new Path2D();
  for (const p of shape.outline) path.lineTo(p.x, p.y);
  path.closePath();
  return lamp.aperture = path;
}

// Emit from the exposed side of the fixture, even when the bulb is on
// the centre line of the shutter. The pool and the wet streak have their
// own floor anchor. Neither a shadow nor an actor is attached to that decal.
export function streetLamps(map: DistrictMap, closed: boolean): StreetLamp[] {
  const lamps: StreetLamp[] = [];
  const walls = closed ? [...map.walls, map.door] : map.walls;
  function add(owner: string, face: Face | undefined, x: number, y: number, height: number,
               radius: number, color: string, power: number, reflection?: StreetLamp["reflection"],
               pool = { x, y }, emitter = { x, y }): void {
    const origin = { x: emitter.x + (face === "east" ? .1 : 0), y: emitter.y + (face === "south" ? .1 : 0) };
    const blockers = walls.filter(w => w.id !== owner && w.x <= pool.x + radius && w.x + w.width >= pool.x - radius &&
      w.y <= pool.y + radius && w.y + w.height >= pool.y - radius);
    lamps.push({ owner, face, x, y, height, radius, color, power, reflection, pool, origin, blockers });
  }

  const { garage, door } = map;
  const passage = map.passages?.find(p => p.id === "garage-east-passage");
  const gateY = passage ? passage.y + passage.height / 2 : garage.y + garage.height / 2;
  const east = garage.x + garage.width;
  const westY = door.y + door.height / 2;
  const inside = { x: door.x + door.width, y: westY };
  add(door.id, closed ? "east" : undefined, door.x + door.width / 2, westY, 78, 123, "#ffc37a", .72,
    "wet-amber", inside, closed ? inside : undefined);
  add(passage?.id ?? "garage-east-passage", undefined, passage ? passage.x + passage.width / 2 : east,
    gateY, 78, 178, "#ffb86b", 1, "wet-amber", { x: east, y: gateY });
  // Broad skylight fills a break in the skyline, never casts a point shadow.
  add("sky", undefined, east + 181, garage.y + garage.height - 111, 0, 230, "#89afd8", .23);
  for (const wall of map.walls) {
    const { x, y, width, height, id } = wall;
    const front = y + height;
    if (id === repairVanId) continue;
    if (id === "garage-north") {
      add(id, "south", x + width * .755, front, 60, 146, "#ffae60", 1, "wet-amber",
        { x: x + width * .755, y: front + 28 });
      add(id, "south", x + width * .6475, front, 74, 108, "#ffd191", .4);
    } else if (id === "garage-east-north" || id === "garage-east-south") {
      const north = id.endsWith("north");
      add(id, "east", x + width, y + (north ? 41 : 45), north ? 62 : 67, 84, "#ffa257", .26);
    } else if (id === "garage-south") {
      for (const offset of [146, 314]) add(id, "south", x + offset, front, 62, 98, "#ffb369", .22);
    } else if (id === "pharmacy-block") {
      add(id, "east", x + width, y + 80, 99, 150, "#6bf5c4", .74);
      add(id, "east", x + width, y + 85, 42, 186, "#59d9ba", .66, "wet-mint",
        { x: x + width, y: y + height / 2 });
    } else if (id === "warehouse") {
      // Broad spill reaches the far end of the wet apron. The narrow
      // painted cores stay separate at the two measured fixture positions.
      add(id, "south", x + 70, front, 88, 190, "#ffaf59", .93, "wet-amber");
      add(id, "south", x + 193, front, 89, 190, "#ffaf59", .93, "wet-amber");
    } else if (id === "store-block") {
      add(id, "south", x + 6, front, 77, 129, "#ffb05c", .70, "wet-amber");
      add(id, "south", x + 179, front, 34, 163, "#ffbc6d", .72, "wet-amber");
    } else if (id === "north-block") {
      add(id, "south", x + 105, front, 85, 126, "#ffb56a", .42, "wet-amber");
      add(id, "south", x + 240, front, 85, 126, "#ffb56a", .47, "wet-amber");
    } else if (Math.min(width, height) > 80) {
      add(id, "south", x + width * .5, front, 42, 106, "#8dbbe9", .45, "wet-sky");
    }
  }
  return lamps;
}

function smooth(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

// Separating axes between a light ray and a rectangular blocker. The margin
// softens the clear side of jambs. No light is added on the occluded side.
export function weight(lamp: StreetLamp, at: Vector): number {
  const { origin, pool, radius, face } = lamp;
  const falloff = 1 - ((at.x - pool.x) ** 2 + (at.y - pool.y) ** 2) / (radius * radius);
  if (falloff <= 0) return 0;
  const dx = at.x - origin.x, dy = at.y - origin.y;
  if ((face === "east" && dx < 0) || (face === "south" && dy < 0)) return 0;
  let gap = 12;
  for (const w of lamp.blockers) {
    const left = w.x - origin.x, top = w.y - origin.y;
    const distance = Math.max(left - Math.max(dx, 0), Math.min(dx, 0) - left - w.width,
      top - Math.max(dy, 0), Math.min(dy, 0) - top - w.height);
    if (distance >= gap) continue;
    const across = Math.abs((left + w.width / 2) * dy - (top + w.height / 2) * dx) -
      (w.width * Math.abs(dy) + w.height * Math.abs(dx)) / 2;
    const edge = Math.max(distance, across / (Math.hypot(dx, dy) || 1));
    gap = Math.min(gap, edge);
    if (gap <= 0) return 0;
  }
  return lamp.power * falloff * falloff * smooth(gap / 12);
}

export function sampleLight(lamps: readonly StreetLamp[], at: Vector) {
  let total = 0, direct = 0, red = 0, green = 0, blue = 0;
  let side = 0, castX = 0, castY = 0;
  for (const lamp of lamps) {
    const w = weight(lamp, at);
    if (!w) continue;
    const rgb = parseInt(lamp.color.slice(1), 16);
    red += w * (rgb >> 16);
    green += w * ((rgb >> 8) & 255);
    blue += w * (rgb & 255);
    total += w;
    if (!lamp.height) continue;
    const dx = lamp.x - at.x, dy = lamp.y - at.y;
    const sx = (dx - dy) * FLOOR_X, sy = (dx + dy) * FLOOR_Y;
    const distance = Math.hypot(sx, sy, lamp.height * .56);
    direct += w;
    side += w * sx / Math.hypot(sx, lamp.height * .44);
    castX -= w * 29 * sx / distance;
    castY -= w * 24 * sy / distance;
  }
  const channel = (sum: number) => Math.round(sum / total).toString(16).padStart(2, "0");
  const color = total ? "#" + channel(red) + channel(green) + channel(blue) : "#89afd8";
  const strength = Math.min(total, 1);
  const share = Math.min(1, Math.sqrt(direct));
  const cast = share / (direct || 1);
  return {
    color, strength, side: side / (total || 1),
    castX: 6 * (1 - share) + castX * cast, castY: 5 * (1 - share) + castY * cast,
  };
}

export function wetness(garage: MapRectangle, at: Vector): number {
  const outside = Math.max(garage.x - at.x, at.x - garage.x - garage.width,
    garage.y - at.y, at.y - garage.y - garage.height);
  return smooth((outside + 8) / 36);
}

// A low-resolution, world-aligned light map per visible fixture. The first
// draw computes the same softened blocker edges as the actor sampler. A
// frame only has to project the tile, with an exact clip at solid walls.
function lightTile(lamp: StreetLamp): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  const size = Math.ceil(lamp.radius * 2 / 3);
  tile.width = tile.height = size;
  const ctx = tile.getContext("2d")!;
  const pixels = ctx.createImageData(size, size);
  const rgb = parseInt(lamp.color.slice(1), 16);
  const step = 2 * lamp.radius / size;
  const p = { x: 0, y: 0 };
  for (let row = 0; row < size; row++) {
    p.y = lamp.pool.y + (row + .5) * step - lamp.radius;
    for (let col = 0; col < size; col++) {
      p.x = lamp.pool.x + (col + .5) * step - lamp.radius;
      const i = (row * size + col) * 4;
      pixels.data[i] = rgb >> 16;
      pixels.data[i + 1] = (rgb >> 8) & 255;
      pixels.data[i + 2] = rgb & 255;
      pixels.data[i + 3] = 255 * weight(lamp, p);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return tile;
}

export function drawPool(ctx: CanvasRenderingContext2D, lamp: StreetLamp): void {
  const { radius, pool: { x, y } } = lamp;
  if (!lamp.irradiance) lamp.irradiance = lightTile(lamp);
  ctx.save();
  ctx.clip(aperture(lamp));
  ctx.globalAlpha *= .25;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lamp.irradiance, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

// Called in ground coordinates. Screen-space streaks are clipped with the
// same projected aperture, before restoring the normal canvas transform.
export function clipLight(ctx: CanvasRenderingContext2D, lamp: StreetLamp): void {
  ctx.clip(aperture(lamp));
}
