import { spineActorIds } from "./actor-art.js";
import type { MapRectangle } from "./protocol.js";
import type { SceneEffect, SceneFrame } from "./scene.js";
import type { DistrictVision } from "./scene-vision.js";
import type { StreetLamp } from "./street-light.js";
import type { Vector } from "./model.js";

export const actorIds: readonly string[] = spineActorIds;
export const sets = [
  "repair-van", "garage-north", "garage-south", "garage-floor", "garage-east-north", "garage-east-south",
  "east-passage", "west-shutter-open", "west-shutter-closed", "asphalt", "pavement", "curbs",
  ...["store", "pharmacy", "warehouse", "north"].flatMap(id => ["east", "south", "roof"].map(face => id + "-" + face)),
  "metal-wall", "concrete", "metal-roof",
  "ammo-crate", "medical-crate", "commander-ammo", "commander-supplies", "engineer-device",
];
export const albedos = new Set([
  "garage-north", "garage-east-north", "garage-east-south", "pharmacy-east", "warehouse-south",
  "store-south", "west-shutter-closed",
]);

export function touches(lamp: StreetLamp, rect: MapRectangle): boolean {
  const { pool, radius } = lamp;
  const x = Math.max(rect.x - pool.x, pool.x - rect.x - rect.width, 0);
  const y = Math.max(rect.y - pool.y, pool.y - rect.y - rect.height, 0);
  return x * x + y * y < radius * radius;
}

// Only an accepted fire cue, with its source and segment still visible this
// frame, can cast light. Place it slightly ahead of the shooter, never past
// a wall hit. Check the origin again when the interpolated shooter moves.
export function flashLamp(frame: SceneFrame, effect: SceneEffect, age: number,
                          sight: DistrictVision | undefined, walls: readonly MapRectangle[]): StreetLamp | undefined {
  if (effect.cue?.kind !== "fire" || age < 0 || age >= 110 || !effect.from) return;
  const shooter = frame.players.find(p => p.id === effect.cue!.actorId);
  if (!shooter || (frame.map?.vision && !sight)) return;
  const clear = (p: Vector) => !sight || sight.sees(p);
  if (!clear(shooter) || !clear(effect.from) || !clear(effect.at)) return;
  const dx = effect.at.x - effect.from.x, dy = effect.at.y - effect.from.y;
  const distance = Math.hypot(dx, dy);
  const reach = Math.min(32, Math.max(distance - 1, 0)) / (distance || 1);
  const x = effect.from.x + dx * reach, y = effect.from.y + dy * reach;
  const origin = { x, y };
  if (!clear(origin)) return;
  const radius = 145;
  return { owner: "flash", x, y, origin, pool: origin, radius, height: 39,
    color: "#ffd399", power: 1.62 * Math.min(1, (110 - age) / 76) ** 1.55,
    blockers: walls.filter(w => w.x < x + radius && w.x + w.width > x - radius &&
      w.y < y + radius && w.y + w.height > y - radius) };
}
