import { DESIGN_HEIGHT, DESIGN_WIDTH, FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { MapRectangle } from "./protocol.js";

const tau = 2 * Math.PI;
const epsilon = 1e-6;
const wallContact = .03;

function between(a: Vector, b: Vector, fraction: number): Vector {
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
}

function cross(a: Vector, b: Vector): number {
  return a.x * b.y - a.y * b.x;
}

function delta(a: Vector, b: Vector): Vector {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function rayDistance(origin: Vector, direction: Vector, wall: MapRectangle): number {
  let enter = 0;
  let exit = Infinity;
  for (const axis of ["x", "y"] as const) {
    const min = wall[axis] - origin[axis];
    const max = min + (axis === "x" ? wall.width : wall.height);
    const speed = direction[axis];
    if (Math.abs(speed) < epsilon) {
      if (min > 0 || max < 0) return Infinity;
    } else {
      enter = Math.max(enter, Math.min(min / speed, max / speed));
      exit = Math.min(exit, Math.max(min / speed, max / speed));
    }
  }
  return enter <= exit ? enter : Infinity;
}

export class DistrictVision {
  readonly outline: readonly Vector[];
  private readonly left: number;
  private readonly right: number;
  private readonly top: number;
  private readonly bottom: number;
  private readonly walls: readonly MapRectangle[];
  private readonly bearing: number;
  private readonly halfAngle: number;

  constructor(readonly origin: Vector, facing: Vector, readonly range: number, halfAngleDeg: number,
              walls: readonly MapRectangle[]) {
    this.bearing = Math.atan2(facing.y, facing.x);
    this.halfAngle = halfAngleDeg * Math.PI / 180;
    this.walls = walls.filter((wall) => wall.x <= origin.x + range && wall.x + wall.width >= origin.x - range &&
      wall.y <= origin.y + range && wall.y + wall.height >= origin.y - range);

    const angles: number[] = [];
    const arcSteps = Math.ceil(halfAngleDeg * 2);
    for (let step = 0; step <= arcSteps; step++) {
      angles.push(-this.halfAngle + 2 * this.halfAngle * step / arcSteps);
    }
    for (const wall of this.walls) {
      for (const x of [wall.x, wall.x + wall.width]) {
        for (const y of [wall.y, wall.y + wall.height]) {
          const corner = this.relativeAngle(x - origin.x, y - origin.y);
          for (const angle of [corner - epsilon, corner, corner + epsilon]) {
            if (Math.abs(angle) < this.halfAngle) angles.push(angle);
          }
        }
      }
    }
    angles.sort((a, b) => a - b);
    this.outline = [origin, ...angles.map((angle) => {
      const direction = { x: Math.cos(angle + this.bearing), y: Math.sin(angle + this.bearing) };
      const distance = this.limit(direction);
      return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
    })];
    this.left = Math.min(...this.outline.map(({ x }) => x));
    this.right = Math.max(...this.outline.map(({ x }) => x));
    this.top = Math.min(...this.outline.map(({ y }) => y));
    this.bottom = Math.max(...this.outline.map(({ y }) => y));
  }

  sees(point: Vector): boolean {
    const { x, y } = delta(point, this.origin);
    if (Math.abs((x - y) * FLOOR_X) > DESIGN_WIDTH / 2 + epsilon ||
        Math.abs((x + y) * FLOOR_Y) > DESIGN_HEIGHT / 2 + epsilon) return false;
    const distance = Math.hypot(x, y);
    if (distance <= epsilon) return true;
    return Math.abs(this.relativeAngle(x, y)) <= this.halfAngle + epsilon &&
      distance <= this.limit({ x: x / distance, y: y / distance }) + wallContact;
  }

  // Intersect a base edge with the visibility polygon in world space before
  // projecting the vertical face. This keeps the wall visible at the ray hit.
  visibleParts(from: Vector, to: Vector): [Vector, Vector][] {
    if (Math.min(from.x, to.x) > this.right + wallContact || Math.max(from.x, to.x) < this.left - wallContact ||
        Math.min(from.y, to.y) > this.bottom + wallContact || Math.max(from.y, to.y) < this.top - wallContact) return [];
    const direction = delta(to, from);
    const lengthSquared = direction.x ** 2 + direction.y ** 2;
    if (lengthSquared <= epsilon) return [];
    const splits = [0, 1];
    let previous = this.outline[this.outline.length - 1];
    for (const point of this.outline) {
      const edge = delta(point, previous);
      const offset = delta(previous, from);
      const divisor = cross(direction, edge);
      if (Math.abs(divisor) > epsilon) {
        const at = cross(offset, edge) / divisor;
        const along = cross(offset, direction) / divisor;
        if (at > 0 && at < 1 && along >= -epsilon && along <= 1 + epsilon) splits.push(at);
      } else if (Math.abs(cross(offset, direction)) < wallContact) {
        const at = (offset.x * direction.x + offset.y * direction.y) / lengthSquared;
        if (at > 0 && at < 1) splits.push(at);
      }
      previous = point;
    }
    const sx = (direction.x - direction.y) * FLOOR_X;
    const sy = (direction.x + direction.y) * FLOOR_Y;
    const x = (from.x - this.origin.x - from.y + this.origin.y) * FLOOR_X;
    const y = (from.x - this.origin.x + from.y - this.origin.y) * FLOOR_Y;
    for (const [position, speed, bound] of [[x, sx, DESIGN_WIDTH / 2], [y, sy, DESIGN_HEIGHT / 2]]) {
      if (Math.abs(speed) < epsilon) continue;
      for (const edge of [-bound, bound]) {
        const at = (edge - position) / speed;
        if (at > 0 && at < 1) splits.push(at);
      }
    }
    splits.sort((a, b) => a - b);

    const visible: [number, number][] = [];
    for (let i = 1; i < splits.length; i++) {
      const start = splits[i - 1];
      const end = splits[i];
      if (end - start <= epsilon || !this.sees(between(from, to, (start + end) / 2))) continue;
      const last = visible[visible.length - 1];
      if (last && start - last[1] <= epsilon) last[1] = end;
      else visible.push([start, end]);
    }
    return visible.map(([start, end]) => [between(from, to, start), between(from, to, end)]);
  }

  private relativeAngle(x: number, y: number): number {
    return (Math.atan2(y, x) - this.bearing + 3 * Math.PI) % tau - Math.PI;
  }

  private limit(direction: Vector): number {
    let distance = this.range;
    for (const wall of this.walls) distance = Math.min(distance, rayDistance(this.origin, direction, wall));
    return distance;
  }
}
