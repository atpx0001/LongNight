import { artIndex, type ArtImage } from "./support-art.js";

export type ActorVersion = "v3" | "v4";
type Point = [number, number];

interface ActorDefinition {
  static: string;
  actions: Record<string, { path: string; cols: number; rows: number }>;
}

export interface ActorIndex {
  cell: Point;
  anchor: Point;
  muzzle: Record<string, { FL: Point; BL: Point }>;
  actors: Record<string, ActorDefinition>;
}

// Each version keeps the same foot position in the world and the same action timing.
export const actorLayout = {
  v3: { cell: [128, 80], anchor: [64, 64], scale: 1, gate: 60, wall: 64, nameY: 60, enemyY: 57, bruteY: 66 },
  v4: { cell: [256, 200], anchor: [128, 168], scale: .5, gate: 84, wall: 84, nameY: 92, enemyY: 88, bruteY: 98 },
} as const;

// A raised brute arm reaches just above the original sprite cell.
export const spineHeadroom = 8;
// A boot projected downhill can extend past the original cell, especially
// if speed changes after it has landed. Leave room below the shared pivot.
export const spineFootroom = 16;
export const spineActorIds = [
  "assault", "sniper", "gunner", "medic", "engineer", "commander", "zombie_common", "zombie_runner", "zombie_brute",
] as const;

export async function readActors(version: ActorVersion): Promise<ActorIndex | undefined> {
  if (version === "v3") {
    const old = await artIndex;
    if (!old) return;
    const [w, h] = old.actorCell;
    const sources: Record<string, Record<string, ArtImage>> = { ...old.classes, ...old.enemies };
    const actors: ActorIndex["actors"] = {};
    for (const [id, { static: still, ...actions }] of Object.entries(sources)) {
      actors[id] = {
        static: still.path,
        actions: Object.fromEntries(Object.entries(actions).map(([action, asset]) =>
          [action, { path: asset.path, cols: asset.size[0] / w, rows: asset.size[1] / h }])),
      };
    }
    return {
      cell: old.actorCell, anchor: old.actorAnchor, actors,
      muzzle: Object.fromEntries(Object.keys(old.classes).map(id => [id, old.classes[id].fire.muzzleFirstFrame])),
    };
  }
  const response = await fetch("./art/v4/actors.json");
  if (!response.ok) return;
  const data = await response.json() as ActorIndex;
  const layout = actorLayout[version];
  if (!data.actors || data.cell?.[0] !== layout.cell[0] || data.cell[1] !== layout.cell[1] ||
      data.anchor?.[0] !== layout.anchor[0] || data.anchor[1] !== layout.anchor[1]) return;
  return data;
}
