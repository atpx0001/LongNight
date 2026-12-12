import type { Vector } from "./model.js";

interface Nameplate extends Vector {
  id: string;
  nameY: number;
  width: number;
}

interface Region extends Vector {
  owner?: string;
  halfWidth: number;
  halfHeight: number;
}

// Use visible teammates only. The resulting shifts apply to the name and
// health bar together, never to the body, the collision circle or the camera.
export function placeLabels(anchors: Nameplate[], selfId: string): Map<string, Vector> {
  const offsets = new Map<string, Vector>();
  if (anchors.length < 2) return offsets;
  const occupied: Region[] = anchors.map(a => ({
    owner: a.id, x: a.x, y: a.y - a.nameY * .54, halfWidth: 21, halfHeight: a.nameY * .31,
  }));
  const order = [...anchors].sort((a, b) => Number(b.id === selfId) - Number(a.id === selfId) ||
    a.y - b.y || a.id.localeCompare(b.id));
  const ownX = order[0].x;
  for (const a of order) {
    const side = a.x < ownX ? -1 : 1;
    const halfWidth = Math.max(23, a.width / 2 + 3);
    const sideStep = Math.min(140 - halfWidth, Math.max(54, halfWidth + 25));
    const trials = [[0, 0], [0, -22], [side * sideStep, 0], [-side * sideStep, 0],
      [side * sideStep, -22], [-side * sideStep, -22]];
    let best = { x: 0, y: 0 };
    let score = Infinity;
    for (const [dx, dy] of trials) {
      const x = a.x + dx, y = a.y - a.nameY + dy;
      let overlap = 0;
      for (const area of occupied) {
        if (area.owner === a.id) continue;
        overlap += Math.max(0, halfWidth + area.halfWidth - Math.abs(x - area.x)) *
          Math.max(0, 15 + area.halfHeight - Math.abs(y - area.y));
      }
      if (overlap < score) {
        score = overlap;
        best = { x: dx, y: dy };
      }
      if (score === 0) break;
    }
    offsets.set(a.id, best);
    occupied.push({ x: a.x + best.x, y: a.y - a.nameY + best.y, halfWidth, halfHeight: 15 });
  }
  return offsets;
}
