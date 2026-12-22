import { DESIGN_HEIGHT, DESIGN_WIDTH, type Vector } from "./model.js";

interface Nameplate extends Vector {
  id: string;
  nameY: number;
  width: number;
  pinned?: boolean;
}

export interface Region extends Vector {
  owner?: string;
  halfWidth: number;
  halfHeight: number;
}

// Screen-space captions use the text baseline. An ammo pointer needs room
// for its triangle too. Keep the world anchor unchanged, move the caption
// only a short distance or suppress the entire sign if no edge is clear.
export function placeMapLabel(x: number, y: number, halfWidth: number, panels: readonly Region[],
                              pointer = false): Vector | null {
  const pad = 7;
  const above = 16, below = pointer ? 28 : 6;
  if (x < 0 || x > DESIGN_WIDTH || y < 0 || y > DESIGN_HEIGHT) return null;
  const intersects = (p: Region, cx: number, cy: number) =>
    Math.abs(cx - p.x) < p.halfWidth + halfWidth + pad &&
    cy - above < p.y + p.halfHeight + pad && cy + below > p.y - p.halfHeight - pad;
  const cx = Math.max(halfWidth + pad, Math.min(DESIGN_WIDTH - halfWidth - pad, x));
  const cy = Math.max(above + pad, Math.min(DESIGN_HEIGHT - below - pad, y));
  let best: Vector | null = null;
  let distance = pointer ? 112 : 48;
  const consider = (left: number, baseline: number) => {
    const shift = Math.abs(left - x) + Math.abs(baseline - y);
    if (shift > distance || left - halfWidth < pad || left + halfWidth > DESIGN_WIDTH - pad ||
        baseline - above < pad || baseline + below > DESIGN_HEIGHT - pad ||
        panels.some(p => intersects(p, left, baseline))) return;
    best = { x: left, y: baseline };
    distance = shift;
  };
  consider(cx, cy);
  if (best) return best;
  for (const panel of panels) {
    if (!intersects(panel, cx, cy)) continue;
    const gap = panel.halfWidth + halfWidth + pad;
    consider(panel.x - gap, cy);
    consider(panel.x + gap, cy);
    consider(cx, panel.y - panel.halfHeight - pad - below);
    consider(cx, panel.y + panel.halfHeight + pad + above);
  }
  return best;
}

// A gate caption is painted after the sprites. Keep its normal position
// unless a visible person or their health bar is in the way.
export function placeGateLabel(x: number, y: number, halfWidth: number, side: -1 | 1,
                               occupied: readonly Region[]): Vector {
  const clear = (cx: number, cy: number) => !occupied.some(area =>
    Math.abs(cx - area.x) < halfWidth + area.halfWidth + 4 &&
    Math.abs(cy - 5 - area.y) < 11 + area.halfHeight + 3);
  if (clear(x, y)) return { x, y };
  for (const offset of [36, 68, 96]) {
    if (clear(x + side * offset, y)) return { x: x + side * offset, y };
    if (clear(x, y - offset)) return { x, y: y - offset };
  }
  return { x: x + side * 96, y: y - 36 };
}

// Use visible actors only. The resulting shifts apply to the name and
// health bar together, never to the body, the collision circle or the camera.
export function placeLabels(anchors: Nameplate[], selfId: string, obstacles: readonly Region[] = []): Map<string, Vector> {
  const offsets = new Map<string, Vector>();
  if (!anchors.length || (anchors.length === 1 && !obstacles.length)) return offsets;
  const occupied: Region[] = anchors.map(a => ({
    owner: a.id, x: a.x, y: a.y - a.nameY * .36,
    halfWidth: 28, halfHeight: a.nameY * .48 + (a.id === selfId ? 12 : 0),
  }));
  occupied.push(...obstacles);
  const order = [...anchors].sort((a, b) => Number(b.id === selfId) - Number(a.id === selfId) ||
    a.y - b.y || a.id.localeCompare(b.id));
  const ownX = order[0].x;
  for (const a of order) {
    const side = a.x < ownX ? -1 : 1;
    const halfWidth = Math.max(23, a.width / 2 + 3);
    const sideStep = Math.min(140 - halfWidth, Math.max(58, halfWidth + 33));
    // When only the self label is visible it is the position reference.
    // Reserve its space first, even when turning reveals a nearby unit.
    const trials = a.pinned ? [[0, 0]] : [[0, 0], [0, -22], [side * sideStep, 0], [-side * sideStep, 0],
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
