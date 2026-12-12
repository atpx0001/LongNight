import type { Vector } from "./model.js";
import type { MapRectangle } from "./protocol.js";

interface DepthVertex extends Vector {
  depth: number;
}

interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type Paint = (ctx: CanvasRenderingContext2D) => void;

export interface Surface {
  vertices: readonly DepthVertex[];
  bounds: Bounds;
  near: number;
  far: number;
  draw: Paint;
  // Gates use the actual texture alpha so the opening is part of the mask.
  mask?: Paint;
  decoration?: boolean;
}

export interface Scenery {
  footprint: MapRectangle;
  surfaces: readonly Surface[];
}

export interface WorldSprite {
  position: Vector;
  local?: boolean;
  draw: Paint;
  label?: Paint;
}

export function surface(vertices: readonly DepthVertex[], draw: Paint, mask?: Paint, decoration?: boolean): Surface {
  const xs = vertices.map((point) => point.x);
  const ys = vertices.map((point) => point.y);
  const depths = vertices.map((point) => point.depth);
  return {
    vertices,
    bounds: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) },
    near: Math.max(...depths),
    far: Math.min(...depths),
    draw,
    mask,
    decoration,
  };
}

function behind(a: MapRectangle, b: MapRectangle): boolean {
  const overlap = a.x + a.width - a.y > b.x - b.y - b.height &&
    b.x + b.width - b.y > a.x - a.y - a.height;
  return overlap && (a.x + a.width <= b.x || a.y + a.height <= b.y);
}

export function sceneryInOrder(objects: readonly Scenery[]): Scenery[] {
  // A camera ray moves toward increasing world X and Y. For nonoverlapping
  // footprints that share a view column, either axis can separate front from back.
  const pending = [...objects].sort((a, b) =>
    a.footprint.x + a.footprint.y - b.footprint.x - b.footprint.y);
  const ordered: Scenery[] = [];
  while (pending.length) {
    const index = pending.findIndex((item) => !pending.some((other) =>
      other !== item && behind(other.footprint, item.footprint)));
    ordered.push(pending.splice(Math.max(0, index), 1)[0]);
  }
  return ordered;
}

function intersects(a: Bounds, b: Bounds): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function clipInFront(face: Surface, depth: number): readonly Vector[] {
  if (face.far >= depth) return face.vertices;
  const points: Vector[] = [];
  let from = face.vertices[face.vertices.length - 1];
  for (const to of face.vertices) {
    const fromInFront = from.depth >= depth;
    const toInFront = to.depth >= depth;
    if (fromInFront !== toInFront) {
      const fraction = (depth - from.depth) / (to.depth - from.depth);
      points.push({
        x: from.x + (to.x - from.x) * fraction,
        y: from.y + (to.y - from.y) * fraction,
      });
    }
    if (toInFront) points.push(to);
    from = to;
  }
  return points;
}

// A standing or lying sprite, including its attached health bar and name.
const spriteHalfWidth = 152;
const spriteTop = 146; // Includes the tall infected, attack warning and mobile nameplate.
const spriteBottom = 44;

export class SpriteDepth {
  private readonly actor = document.createElement("canvas").getContext("2d");
  private readonly coverage = document.createElement("canvas").getContext("2d");

  draw(ctx: CanvasRenderingContext2D, items: WorldSprite[], surfaces: readonly Surface[]): void {
    items.sort((a, b) => a.position.y - b.position.y);
    const { a: scaleX, d: scaleY } = ctx.getTransform();
    for (const item of items) this.drawItem(ctx, item, surfaces, scaleX, scaleY);
  }

  private drawItem(
    ctx: CanvasRenderingContext2D, item: WorldSprite, surfaces: readonly Surface[], scaleX: number, scaleY: number,
  ): void {
    const { position } = item;
    const depth = position.y + .01;
    const bounds = {
      left: position.x - spriteHalfWidth, right: position.x + spriteHalfWidth,
      top: position.y - spriteTop, bottom: position.y + spriteBottom,
    };
    const foreground = surfaces.filter((face) => face.near > depth && intersects(bounds, face.bounds));
    if (item.label && foreground.some((face) => face.decoration)) {
      this.paint(ctx, item.draw, item.local, depth, bounds, foreground, scaleX, scaleY);
      this.paint(ctx, item.label, item.local, depth, bounds, foreground.filter((face) => !face.decoration), scaleX, scaleY);
    } else {
      this.paint(ctx, (target) => {
        item.draw(target);
        item.label?.(target);
      }, item.local, depth, bounds, foreground, scaleX, scaleY);
    }
  }

  private paint(
    ctx: CanvasRenderingContext2D, draw: Paint, local: boolean | undefined,
    depth: number, bounds: Bounds, foreground: readonly Surface[], scaleX: number, scaleY: number,
  ): void {
    const { actor, coverage } = this;
    if (!foreground.length || !actor || !coverage) {
      draw(ctx);
      return;
    }

    const x = Math.floor(bounds.left * scaleX);
    const y = Math.floor(bounds.top * scaleY);
    const width = Math.ceil(spriteHalfWidth * 2 * scaleX) + 1;
    const height = Math.ceil((spriteTop + spriteBottom) * scaleY) + 1;
    this.prepare(actor, width, height, scaleX, scaleY, x, y);
    this.prepare(coverage, width, height, scaleX, scaleY, x, y);
    draw(actor);
    coverage.fillStyle = "white";
    for (const face of foreground) {
      const polygon = clipInFront(face, depth);
      if (polygon.length < 3) continue;
      coverage.beginPath();
      coverage.moveTo(polygon[0].x, polygon[0].y);
      for (let i = 1; i < polygon.length; i++) coverage.lineTo(polygon[i].x, polygon[i].y);
      coverage.closePath();
      if (face.mask) {
        coverage.save();
        coverage.clip();
        face.mask(coverage);
        coverage.restore();
      } else {
        coverage.fill();
      }
    }

    actor.setTransform(1, 0, 0, 1, 0, 0);
    actor.globalCompositeOperation = "destination-out";
    // Softening just the covered pixels keeps the local silhouette legible
    // without making the surrounding wall or other actors transparent.
    actor.globalAlpha = local ? .28 : 1;
    actor.drawImage(coverage.canvas, 0, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(actor.canvas, x, y);
    ctx.restore();
  }

  private prepare(
    ctx: CanvasRenderingContext2D, width: number, height: number, scaleX: number, scaleY: number, x: number, y: number,
  ): void {
    if (ctx.canvas.width !== width) ctx.canvas.width = width;
    if (ctx.canvas.height !== height) ctx.canvas.height = height;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(scaleX, 0, 0, scaleY, -x, -y);
  }
}
