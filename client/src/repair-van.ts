import { surface, type Scenery, type Surface } from "./scene-depth.js";
import { sampleLight, type StreetLamp } from "./street-light.js";
import type { MapRectangle } from "./protocol.js";
import type { Vector } from "./model.js";

export const vanAnchor = { x: 96, y: 140 };

interface VanMaterial {
  image: CanvasImageSource;
  alpha?: Uint8ClampedArray;
}

// One source, already projected. Bake the receiver response once per light
// layout. Sample outside the bumper so the van does not shadow its own nose.
export function vanMaterial(body: HTMLImageElement, rect: MapRectangle, lamps: StreetLamp[]): VanMaterial {
  const sheet = document.createElement("canvas");
  sheet.width = body.naturalWidth;
  sheet.height = body.naturalHeight;
  // This tiny mask is read on the CPU once per lighting layout. A GPU-backed
  // readback would also wait for every queued street tile in the first frame.
  const ctx = sheet.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { image: body };
  ctx.drawImage(body, 0, 0);
  const { color, strength } = sampleLight(lamps, { x: rect.x + rect.width + 12, y: rect.y + rect.height / 2 });
  const wash = ctx.createLinearGradient(43, 134, 149, 68);
  wash.addColorStop(0, "#0c1b3742");
  wash.addColorStop(.45, "#10233c0a");
  wash.addColorStop(1, color + Math.round(48 * strength).toString(16).padStart(2, "0"));
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  return { image: sheet, alpha: ctx.getImageData(0, 0, sheet.width, sheet.height).data };
}

// Each vertical column inherits its depth from the near edge of the real
// footprint. Draw one continuous image, using the same alpha for both masks.
export function vanScenery(rect: MapRectangle, ground: Vector[], material: VanMaterial): Scenery {
  const x = (ground[0].x + ground[2].x) / 2 - vanAnchor.x;
  const y = (ground[0].y + ground[2].y) / 2 - vanAnchor.y;
  const paint = (ctx: CanvasRenderingContext2D) => ctx.drawImage(material.image, x, y);
  const covers = (u: number, v: number) => {
    const ix = Math.floor(u - x), iy = Math.floor(v - y);
    return !material.alpha || (ix >= 0 && ix < 192 && iy >= 0 && iy < 208 && material.alpha[4 * (iy * 192 + ix) + 3] > 100);
  };
  const face = (a: Vector, b: Vector, draw: Surface["draw"]) => {
    const cell = surface([
      { ...a, depth: a.y }, { ...b, depth: b.y },
      { x: b.x, y, depth: b.y }, { x: a.x, y, depth: a.y },
    ], draw, paint);
    cell.covers = covers;
    return cell;
  };
  return { footprint: rect, surfaces: [face(ground[3], ground[2], paint), face(ground[2], ground[1], () => {})] };
}

// The wall-visibility pass returns alternating faces and narrow wall caps.
// Keep only the visible base intervals and intersect the entire silhouette
// once. Two antialiased clips could leave a hairline on the shared column.
export function revealVanFaces(ctx: CanvasRenderingContext2D, faces: Vector[][], footprint: Vector[], van: Scenery): void {
  if (!faces.length) return;
  const clipBand = (height: number) => {
    ctx.beginPath();
    for (let i = 0; i < faces.length; i += 2) {
      const [first, last] = faces[i];
      // Consistent winding also covers overlapping rays at the far corner.
      const a = first.x < last.x ? first : last;
      const b = a === first ? last : first;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x, b.y - height);
      ctx.lineTo(a.x, a.y - height);
      ctx.closePath();
    }
    ctx.clip();
  };
  ctx.save();
  clipBand(208);
  van.surfaces[0].mask?.(ctx);
  // The bumper is raised above the ground. Only expose the contact strip
  // inside the solid footprint. No floor beyond this obstacle is uncovered.
  clipBand(27);
  ctx.beginPath();
  for (const p of footprint) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = "black";
  ctx.fill();
  ctx.restore();
}
