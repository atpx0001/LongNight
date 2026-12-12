import { FLOOR_X, type Vector } from "./model.js";
import type { ActorFrame } from "./animation.js";
import { actorLayout, spineFootroom, spineHeadroom } from "./actor-art.js";

export interface StreetLamp extends Vector {
  radius: number;
  color: string;
}

// The same world-space sources illuminate the ground and nearby sprites.
// Outside their falloff only the blue night light reaches the actor.
export function nearestLight(lamps: readonly StreetLamp[], at: Vector) {
  let strength = 0;
  let side = 0;
  let color = "";
  for (const source of lamps) {
    const dx = source.x - at.x, dy = source.y - at.y;
    const falloff = 1 - (dx * dx + dy * dy) / (source.radius * source.radius);
    if (falloff <= strength) continue;
    strength = falloff;
    color = source.color;
    side = Math.min(1, Math.max(-1, (dx - dy) * FLOOR_X / 72));
  }
  return { color, side, strength };
}

const { cell: [w, cellHeight], anchor: [ax, cellAnchorY], scale } = actorLayout.v4;
const h = cellHeight + spineHeadroom + spineFootroom;
const ay = cellAnchorY + spineHeadroom;

// Only this small, reusable buffer is tinted. The gallery, UI, health bars
// and the pixels outside the silhouette keep their original colors.
export class ActorLighting {
  private readonly ink = document.createElement("canvas").getContext("2d");
  private readonly shadow = document.createElement("canvas").getContext("2d");
  private readonly ambient?: CanvasGradient;
  readonly lamps: StreetLamp[] = [];

  constructor() {
    const ink = this.ink;
    if (!ink) return;
    ink.canvas.width = w;
    ink.canvas.height = h;
    // Snap the cutouts once. Only the final projection downsamples the pixel art.
    ink.imageSmoothingEnabled = false;
    if (this.shadow) {
      this.shadow.canvas.width = w;
      this.shadow.canvas.height = h;
    }
    const ambient = ink.createLinearGradient(0, 16 + spineHeadroom, 0, ay);
    ambient.addColorStop(0, "#7fa5e50a");
    ambient.addColorStop(.5, "#1b315b18");
    ambient.addColorStop(1, "#10172944");
    this.ambient = ambient;
  }

  paint(ctx: CanvasRenderingContext2D, at: Vector, frame: ActorFrame, zoom: number, flash: number): boolean {
    const ink = this.ink;
    if (!ink || !this.ambient) return false;
    const { color, side, strength } = nearestLight(this.lamps, at);
    const { mirror } = frame;
    ink.globalCompositeOperation = "source-over";
    ink.clearRect(0, 0, w, h);
    if ("actor" in frame) frame.actor.paint(ink, frame, ax, ay);
    else ink.drawImage(frame.image, frame.column * w, frame.row * cellHeight, w, cellHeight, 0, spineHeadroom, w, cellHeight);
    ctx.save();
    const size = scale * zoom;
    ctx.scale(size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    const shadow = this.shadow;
    if (strength > .05 && shadow) {
      // The cast shadow reuses this exact pose without evaluating the joints twice.
      shadow.globalCompositeOperation = "copy";
      shadow.drawImage(ink.canvas, 0, 0);
      shadow.globalCompositeOperation = "source-in";
      shadow.fillStyle = "#060d21";
      shadow.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha *= .32 * strength;
      ctx.transform(mirror ? -1 : 1, 0, side * .42, -.23, 0, 0);
      ctx.drawImage(shadow.canvas, -ax, -ay);
      ctx.restore();
    }
    ink.globalCompositeOperation = "source-atop";
    ink.fillStyle = this.ambient;
    ink.fillRect(0, 0, w, h);
    if (strength > 0) {
      // Keep light on the same side of the street as the actor turns.
      const dx = side * (mirror ? -1 : 1) * 65;
      const rim = ink.createLinearGradient(ax - dx, 132 + spineHeadroom, ax + dx, 35 + spineHeadroom);
      rim.addColorStop(0, color + "00");
      rim.addColorStop(.55, color + "13");
      rim.addColorStop(1, color + "65");
      ink.fillStyle = rim;
      ink.globalAlpha = strength;
      ink.fillRect(0, 0, w, h);
    }
    if (flash > 0) {
      ink.globalAlpha = flash;
      ink.fillStyle = "#fff9dc";
      ink.fillRect(0, 0, w, h);
    }
    ink.globalAlpha = 1;
    if (mirror) ctx.scale(-1, 1);
    ctx.drawImage(ink.canvas, -ax, -ay);
    ctx.restore();
    return true;
  }
}
