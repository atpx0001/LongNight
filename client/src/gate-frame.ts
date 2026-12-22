import type { Vector } from "./model.js";
import type { Surface } from "./scene-depth.js";
import { actorView } from "./scene-depth.js";

interface Opening {
  // Half-open UV bounds of the overhead rail in the original 2x sheet.
  left: number;
  right: number;
  height: number;
}

interface Fade {
  u: number;
  opacity: number;
}

// A shutter in the closed position never enters this path. The jambs and
// their small brackets always retain the source alpha, including at the foot.
export class OpenGate {
  private readonly rail: Opening;
  private readonly alpha?: Uint8ClampedArray;
  private readonly buffer?: CanvasRenderingContext2D;
  private readonly cuts: Fade[] = [];

  constructor(readonly source: HTMLImageElement, east: boolean) {
    this.rail = east ? { left: 17, right: 192, height: 24 } : { left: 18, right: 215, height: 30 };
    if (!source.naturalWidth) return;
    const sheet = document.createElement("canvas");
    sheet.width = source.naturalWidth;
    sheet.height = source.naturalHeight;
    const read = sheet.getContext("2d", { willReadFrequently: true });
    if (!read) return;
    read.drawImage(source, 0, 0);
    this.alpha = read.getImageData(0, 0, sheet.width, sheet.height).data;
    const buffer = document.createElement("canvas");
    buffer.width = sheet.width;
    buffer.height = sheet.height;
    this.buffer = buffer.getContext("2d") ?? undefined;
  }

  begin(): void { this.cuts.length = 0; }

  // Work in projected coordinates. A light behind the pose needs no
  // cutaway. Ease into it only as the rail moves down across the actor.
  add(start: Vector, end: Vector, height: number, at: Vector, scale: number,
      solid?: readonly Surface[]): void {
    const t = (at.x - start.x) / (end.x - start.x);
    const dx = Math.max(-t, t - 1) * Math.abs(end.x - start.x);
    if (dx >= 30 * scale) return;
    const front = start.y + (end.y - start.y) * t - at.y;
    if (front < -17 || front > height + 28) return;
    if (solid && !actorView(at, 42 * scale, solid).chest) return;
    const ease = (k: number) => {
      const n = Math.max(0, Math.min(1, k));
      return n * n * (3 - 2 * n);
    };
    const opacity = ease((front + 17) / 36) * ease((height + 28 - front) / 27);
    this.cuts.push({ u: t * this.source.naturalWidth, opacity });
  }

  covers(u: number, v: number): boolean {
    if (!this.alpha) return false;
    const x = Math.floor(u * this.source.naturalWidth);
    const y = Math.floor(v * this.source.naturalHeight);
    if (x < 0 || y < 0 || x >= this.source.naturalWidth || y >= this.source.naturalHeight ||
        this.alpha[4 * (y * this.source.naturalWidth + x) + 3] < 100) return false;
    const { left, right, height } = this.rail;
    if (y < height && x >= left && x < right) {
      for (const cut of this.cuts) {
        if (cut.opacity > .55 && Math.abs(cut.u - x) < 46) return false;
      }
    }
    return true;
  }

  // Copy the lit texture only once for this frame. The scene and the
  // foreground mask both use this exact copy, never the cached light tile.
  image(sheet: HTMLImageElement | HTMLCanvasElement): HTMLImageElement | HTMLCanvasElement {
    const ctx = this.buffer;
    if (!ctx || !this.cuts.length) return sheet;
    ctx.globalCompositeOperation = "copy";
    ctx.globalAlpha = 1;
    ctx.drawImage(sheet, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.globalCompositeOperation = "destination-out";
    const { left, right, height } = this.rail;
    for (const { u, opacity } of this.cuts) {
      const fade = ctx.createLinearGradient(u - 74, 0, u + 74, 0);
      fade.addColorStop(0, "#0000");
      fade.addColorStop(.28, "#000");
      fade.addColorStop(.72, "#000");
      fade.addColorStop(1, "#0000");
      ctx.fillStyle = fade;
      ctx.globalAlpha = opacity;
      ctx.fillRect(left, 0, right - left, height);
    }
    return ctx.canvas;
  }
}
