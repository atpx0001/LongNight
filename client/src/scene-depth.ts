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
  covers?(x: number, y: number): boolean;
  decoration?: boolean;
  roof?: boolean;
}

export interface Scenery {
  footprint: MapRectangle;
  surfaces: readonly Surface[];
}

export interface WorldSprite {
  position: Vector;
  local?: boolean;
  chestHeight?: number;
  draw(ctx: CanvasRenderingContext2D, view: ActorView): void;
  label?: Paint;
}

export interface ActorView {
  feet: boolean;
  chest: boolean;
  finishFloor?: () => void;
}

const unobstructed = { feet: true, chest: true };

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

// The pixel mask below clips the visible part of the body. Also test the
// attachment points, so a separate bar or reflection cannot peek around a roof
// when the part it belongs to is hidden. Open gate trim has an alpha aperture.
export function actorView(position: Vector, chestHeight: number, foreground: readonly Surface[]): ActorView {
  let feet = true, chest = true;
  const depth = position.y + .01;
  for (const face of foreground) {
    if (face.near <= depth || position.x < face.bounds.left || position.x > face.bounds.right) continue;
    const points = clipInFront(face, depth);
    // A face clipped against the foot plane is convex. Its intersection with
    // the actor's vertical axis is one interval even on a long sloping wall.
    let top = Infinity, bottom = -Infinity;
    let from = points[points.length - 1];
    for (const to of points) {
      if ((from.x <= position.x) !== (to.x <= position.x)) {
        const y = from.y + (to.y - from.y) * (position.x - from.x) / (to.x - from.x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      from = to;
    }
    const covered = (y: number) => y >= top && y <= bottom && (!face.covers || face.covers(position.x, y));
    if (covered(position.y)) feet = false;
    if (covered(position.y - chestHeight)) chest = false;
    if (!feet && !chest) break;
  }
  return { feet, chest };
}

// The local nameplate needs a heading only after a broad roof has swallowed
// the standing silhouette. Use fixed head and shoulder probes, independent of
// the current gait, so turning or lifting a boot cannot toggle the caption.
export function behindRoof(position: Vector, scale: number, surfaces: readonly Surface[]): boolean {
  const halfWidth = 10 * scale;
  const height = 68 * scale;
  const y = position.y;
  for (const face of surfaces) {
    if (!face.roof || face.near <= y || face.bounds.top > y - height ||
        face.bounds.left > position.x - halfWidth || face.bounds.right < position.x + halfWidth) continue;
    const roof = [face];
    if (actorView({ x: position.x - halfWidth, y }, height, roof).chest ||
        actorView({ x: position.x + halfWidth, y }, height, roof).chest) continue;
    const view = actorView(position, 44 * scale, surfaces);
    if (!view.chest && !view.feet) return true;
  }
  return false;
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
    const foreground: Surface[] = [];
    let atGround: Surface[] | undefined;
    for (const face of surfaces) {
      if (!intersects(bounds, face.bounds)) continue;
      if (face.near > depth) foreground.push(face);
      // At the feet, each ground pixel has its own depth. A cast toward
      // a wall can reach its base even when the actor stands in front.
      if (item.chestHeight && face.far < depth && face.near > depth - 40 &&
          face.bounds.left < position.x + 70 && face.bounds.right > position.x - 70 &&
          face.bounds.top < depth + spriteBottom) (atGround ??= []).push(face);
    }
    const view = item.chestHeight && foreground.length ? actorView(position, item.chestHeight, foreground) : unobstructed;
    // Every body is subject to the same wall, post, vehicle and roof mask.
    // Only the local identification stays readable behind solid cover.
    const label = item.local || view.chest ? item.label : undefined;
    const separate = !!label && (item.local || foreground.some((face) => face.decoration));
    const x = Math.floor(bounds.left * scaleX);
    const y = Math.floor(bounds.top * scaleY);
    const width = Math.ceil(spriteHalfWidth * 2 * scaleX) + 1;
    const height = Math.ceil((spriteTop + spriteBottom) * scaleY) + 1;
    const { actor, coverage } = this;
    const target = (foreground.length || atGround) && actor && coverage ? actor : ctx;
    if (target !== ctx) this.prepare(target, width, height, scaleX, scaleY, x, y);
    const finishFloor = atGround && coverage && target !== ctx ? () => {
      this.prepare(coverage, width, height, scaleX, scaleY, x, y);
      this.subtract(target, coverage, -Infinity, atGround);
    } : undefined;
    item.draw(target, finishFloor ? { ...view, finishFloor } : view);
    if (!separate) label?.(target);
    if (target !== ctx && coverage) {
      this.composite(ctx, target, coverage, foreground, depth, scaleX, scaleY, x, y);
    }
    if (label && separate) {
      const walls = item.local ? [] : foreground.filter(face => !face.decoration);
      if (walls.length && actor && coverage) {
        this.prepare(actor, width, height, scaleX, scaleY, x, y);
        label(actor);
        this.composite(ctx, actor, coverage, walls, depth, scaleX, scaleY, x, y);
      } else label(ctx);
    }
  }

  private composite(
    ctx: CanvasRenderingContext2D, actor: CanvasRenderingContext2D, coverage: CanvasRenderingContext2D,
    faces: readonly Surface[], depth: number, scaleX: number, scaleY: number, x: number, y: number,
  ): void {
    if (faces.length) {
      this.prepare(coverage, actor.canvas.width, actor.canvas.height, scaleX, scaleY, x, y);
      this.subtract(actor, coverage, depth, faces);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(actor.canvas, x, y);
    ctx.restore();
  }

  private subtract(
    actor: CanvasRenderingContext2D, coverage: CanvasRenderingContext2D, depth: number, foreground: readonly Surface[],
  ): void {
    coverage.fillStyle = "white";
    for (let index = 0; index < foreground.length;) {
      const face = foreground[index];
      coverage.beginPath();
      // Union adjoining cap and wall edges before rasterizing. Separate
      // antialiased fills leave a line of body pixels at shared edges.
      do {
        const polygon = clipInFront(foreground[index++], depth);
        if (polygon.length < 3) continue;
        coverage.moveTo(polygon[0].x, polygon[0].y);
        for (let i = 1; i < polygon.length; i++) coverage.lineTo(polygon[i].x, polygon[i].y);
        coverage.closePath();
      } while (index < foreground.length && foreground[index].mask === face.mask);
      if (face.mask) {
        coverage.save();
        coverage.clip();
        face.mask(coverage);
        coverage.restore();
      } else {
        coverage.fill();
      }
    }

    actor.save();
    actor.setTransform(1, 0, 0, 1, 0, 0);
    actor.globalAlpha = 1;
    actor.globalCompositeOperation = "destination-out";
    actor.drawImage(coverage.canvas, 0, 0);
    actor.restore();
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
