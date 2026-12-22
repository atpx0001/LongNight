import { FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { DistrictMap, MapRectangle } from "./protocol.js";
import { sampleLight, streetLamps, wetness, type StreetLamp } from "./street-light.js";
import type { SpineFrame } from "./spine-actor.js";
import type { ActorView } from "./scene-depth.js";
import type { ActorFrame } from "./animation.js";
import type { SurfaceLight } from "./surface-light.js";
import { actorLayout, spineFootroom, spineHeadroom } from "./actor-art.js";

const { cell: [w, cellHeight], anchor: [ax, cellAnchorY], scale } = actorLayout.v4;
const h = cellHeight + spineHeadroom + spineFootroom;
const ay = cellAnchorY + spineHeadroom;

// Broken bands from the lit pose. Distances are in the actor's source pixels.
const reflectedBands = [
  [0, 10, 0, .16], [12, 9, 1, .14], [24, 19, -2, .12], [46, 12, 3, .10],
  [63, 8, 0, .08], [76, 16, -3, .06], [98, 11, 2, .045], [120, 19, 0, .03],
] as const;

// The lobby knows only the public street geometry. The live room can have
// a different layout. Never carry a cached light or street marking across it.
function sameLayout(a: DistrictMap, b: DistrictMap): boolean {
  const same = (u: MapRectangle, v: MapRectangle) => u.id === v.id && u.x === v.x && u.y === v.y &&
    u.width === v.width && u.height === v.height;
  const sameList = (u: MapRectangle[] = [], v: MapRectangle[] = []) =>
    u.length === v.length && u.every((rect, i) => same(rect, v[i]));
  return a.id === b.id && a.grid?.tileSize === b.grid?.tileSize && a.grid?.columns === b.grid?.columns &&
    a.grid?.rows === b.grid?.rows && same(a.garage, b.garage) && same(a.door, b.door) &&
    sameList(a.passages, b.passages) && sameList(a.walls, b.walls) && sameList(a.roads, b.roads);
}

type Batch = { ink: CanvasRenderingContext2D; shadow: CanvasRenderingContext2D };
type Slice = { group: Batch; x: number; y: number };
// Cap pooled sheets at 26.25 MiB per view. Overflow poses use the regular
// per-actor path at identical resolution, including their shadows.
const maxBatches = 10;

function batchContext(): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = w * 3;
  canvas.height = h * 2;
  return canvas.getContext("2d")!;
}
export class ActorLighting {
  private readonly groups: Batch[] = [];
  private readonly visible = new Map<SpineFrame, Slice>();
  private readonly ink = document.createElement("canvas").getContext("2d");
  private readonly shadow = document.createElement("canvas").getContext("2d");
  private readonly ambient?: CanvasGradient;
  private readonly sole = document.createElement("canvas").getContext("2d");
  lamps: StreetLamp[] = [];
  surface?: SurfaceLight;
  private map?: DistrictMap;
  private closed = true;

  update(map: DistrictMap | undefined, closed: boolean): void {
    if (this.map === map && this.closed === closed) return;
    const same = map && this.map && (map === this.map || sameLayout(this.map, map));
    this.map = map;
    if (same && this.closed === closed) return;
    this.closed = closed;
    const before = this.lamps;
    this.lamps = map ? streetLamps(map, closed) : [];
    if (same && map) this.surface?.shutterChanged(before, this.lamps, map.door.id);
  }

  // Shadows and reflections are floor paint. Subtract the nearby solid
  // footprints, including a van on the camera-far side of the actor.
  private clipGround(ctx: CanvasRenderingContext2D, at: Vector): void {
    if (!this.map) return;
    let clipping = false;
    const { walls, door } = this.map;
    for (let i = 0; i < walls.length + Number(this.closed); i++) {
      const rect = walls[i] ?? door;
      const x = rect.x - at.x, y = rect.y - at.y;
      if (x > 105 || y > 105 || x + rect.width < -105 || y + rect.height < -105) continue;
      if (!clipping) {
        ctx.beginPath();
        ctx.rect(-120, -90, 240, 180);
        clipping = true;
      }
      const u = (x - y) * FLOOR_X, v = (x + y) * FLOOR_Y;
      ctx.moveTo(u, v);
      ctx.lineTo(u + rect.width * FLOOR_X, v + rect.width * FLOOR_Y);
      ctx.lineTo(u + (rect.width - rect.height) * FLOOR_X, v + (rect.width + rect.height) * FLOOR_Y);
      ctx.lineTo(u - rect.height * FLOOR_X, v + rect.height * FLOOR_Y);
      ctx.closePath();
    }
    if (clipping) ctx.clip("evenodd");
  }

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
    const pad = this.sole;
    if (pad) {
      pad.canvas.width = 64;
      pad.canvas.height = 16;
      pad.scale(1, .25);
      const fade = pad.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, "#020613f5");
      fade.addColorStop(.47, "#030715dc");
      fade.addColorStop(.73, "#06091976");
      fade.addColorStop(1, "#06091900");
      pad.fillStyle = fade;
      pad.fillRect(0, 0, 64, 64);
    }
    const ambient = ink.createLinearGradient(0, 16 + spineHeadroom, 0, ay);
    ambient.addColorStop(0, "#7fa5e50a");
    ambient.addColorStop(.5, "#1b315b18");
    ambient.addColorStop(1, "#10172944");
    this.ambient = ambient;
  }

  // A footprint is fitted to the sole in the current Spine attachment.
  // The ankle can move well away from the central pivot during a stride.
  private contact(ctx: CanvasRenderingContext2D, frame: ActorFrame): void {
    if (!("actor" in frame) || !frame.contacts?.length) return;
    const pad = this.sole;
    if (!pad) return;
    ctx.save();
    const alpha = ctx.globalAlpha;
    if (frame.mirror) ctx.scale(-1, 1);
    for (const sole of frame.contacts) {
      ctx.globalAlpha = alpha * sole.weight;
      const radius = sole.width * .66 + 3;
      ctx.drawImage(pad.canvas, sole.x - radius, sole.y - 4, 2 * radius, 10);
    }
    ctx.restore();
  }

  releaseGroups(): void {
    this.groups.length = 0;
    this.visible.clear();
  }

  // One GPU-to-Canvas copy and silhouette mask per six current live poses.
  // Each cell keeps its own transform, lamp selection, visibility and feet.
  // The depth pass is still responsible for ordering and clipping every body.
  prepareActors(poses: ReadonlyMap<Vector, SpineFrame>, zoom: number): void {
    this.visible.clear();
    const { surface, ink } = this;
    if (!surface || !ink || !poses.size) return;
    let n = 0, group: Batch | undefined;
    const flush = (b: Batch) => {
      surface.copyGroup(b.ink);
      const shadow = b.shadow;
      shadow.globalCompositeOperation = "copy";
      shadow.drawImage(b.ink.canvas, 0, 0);
      shadow.globalCompositeOperation = "source-in";
      shadow.fillStyle = "#060d21";
      shadow.fillRect(0, 0, w * 3, h * 2);
    };
    for (const [at, frame] of poses) {
      if (n === 6 * maxBatches) break;
      const cell = n % 6;
      if (!surface.pose(ink, frame, at, ax, ay, scale * zoom, false, cell)) continue;
      group ??= (this.groups[n / 6] ??= { ink: batchContext(), shadow: batchContext() });
      this.visible.set(frame, { group, x: (cell % 3) * w, y: Math.floor(cell / 3) * h });
      ++n;
      if (cell === 5) { flush(group); group = undefined; }
    }
    if (group) flush(group);
  }

  paint(ctx: CanvasRenderingContext2D, at: Vector, frame: ActorFrame, zoom: number, flash: number, view?: ActorView): boolean {
    const showGround = !view || view.feet || view.chest;
    const ink = this.ink;
    if (!ink || !this.ambient) return false;
    const { color, side, strength, castX, castY } = sampleLight(this.lamps, at);
    const wet = this.map ? wetness(this.map.garage, at) : 0;
    const { mirror } = frame;
    const cell = "actor" in frame ? this.visible.get(frame) : undefined;
    const pixels = cell?.group.ink.canvas ?? ink.canvas;
    const sx = cell?.x ?? 0, sy = cell?.y ?? 0;
    let shaded = Boolean(cell);
    if (!cell) {
      ink.globalCompositeOperation = "source-over";
      ink.clearRect(0, 0, w, h);
      if ("actor" in frame) {
        shaded = !!this.surface?.pose(ink, frame, at, ax, ay, scale * zoom);
        if (!shaded) frame.actor.paint(ink, frame, ax, ay);
      } else ink.drawImage(frame.image, frame.column * w, frame.row * cellHeight, w, cellHeight, 0, spineHeadroom, w, cellHeight);
    }
    ctx.save();
    const size = scale * zoom;
    if (showGround) {
      ctx.save();
      this.clipGround(ctx, at);
    }
    ctx.scale(size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    const shadow = this.shadow;
    if (shadow && (showGround || (!shaded && strength > 0))) {
      // The cast shadow reuses this exact pose without evaluating the joints twice.
      if (!cell) {
        shadow.globalCompositeOperation = "copy";
        shadow.drawImage(ink.canvas, 0, 0);
        shadow.globalCompositeOperation = "source-in";
        shadow.fillStyle = "#060d21";
        shadow.fillRect(0, 0, w, h);
      }
      if (showGround) {
        ctx.save();
        ctx.globalAlpha *= .50 + .20 * strength;
        // Light vectors are in design pixels, the stamp uses atlas units.
        // Avoid flattening the entire cast to a single line at grazing angles.
        const skew = -castX / (74 * scale);
        const rise = -castY / (74 * scale);
        ctx.transform(mirror ? -1 : 1, 0, skew, rise, 0, 0);
        ctx.drawImage(cell?.group.shadow.canvas ?? shadow.canvas, sx, sy, w, h, -ax, -ay, w, h);
        ctx.restore();
      }
    }
    ink.globalCompositeOperation = "source-atop";
    if (!shaded) {
      ink.fillStyle = this.ambient;
      ink.fillRect(0, 0, w, h);
    }
    if (!shaded && strength > 0) {
      // Keep light on the same side of the street as the actor turns.
      const lightSide = side * (mirror ? -1 : 1);
      const dx = lightSide * 49;
      const wash = ink.createLinearGradient(ax - dx, ay - 63, ax + dx, ay - 137);
      wash.addColorStop(0, color + "00");
      wash.addColorStop(.55, color + "19");
      wash.addColorStop(1, color + "31");
      ink.fillStyle = wash;
      ink.globalAlpha = Math.pow(strength, .78);
      ink.fillRect(0, 0, w, h);
      if (wet > 0) {
        const bounce = ink.createLinearGradient(0, ay - 84, 0, ay);
        bounce.addColorStop(0, color + "00");
        bounce.addColorStop(1, color + "16");
        ink.globalAlpha = Math.sqrt(strength) * wet;
        ink.fillStyle = bounce;
        ink.fillRect(0, ay - 84, w, h - ay + 84);
      }
      if (shadow) {
        // Subtract a shifted silhouette to isolate just the lamp-facing edge.
        shadow.globalCompositeOperation = "destination-out";
        shadow.drawImage(ink.canvas, -3.5 * lightSide, 2.5);
        shadow.globalCompositeOperation = "source-in";
        shadow.fillStyle = color;
        shadow.fillRect(0, 0, w, h);
        ink.globalAlpha = .38 * Math.pow(strength, .72);
        ink.drawImage(shadow.canvas, 0, 0);
      }
    }
    if (showGround) this.contact(ctx, frame);
    if (showGround && wet) {
      if (mirror) ctx.scale(-1, 1);
      const alpha = ctx.globalAlpha;
      ctx.scale(1, -.36);
      for (const [offset, rows, shift, opacity] of reflectedBands) {
        ctx.globalAlpha = alpha * opacity * .83 * wet;
        ctx.drawImage(pixels, sx, sy + ay - offset - rows, w, rows, -ax + shift, -offset - rows, w, rows);
      }
    }
    if (showGround) {
      ctx.restore();
      view?.finishFloor?.();
      ctx.scale(size, size);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
    }
    if (mirror) ctx.scale(-1, 1);
    if (flash > 0) {
      if (cell) {
        ink.globalCompositeOperation = "copy";
        ink.drawImage(pixels, sx, sy, w, h, 0, 0, w, h);
        ink.globalCompositeOperation = "source-atop";
      }
      ink.globalAlpha = flash;
      ink.fillStyle = "#fff9dc";
      ink.fillRect(0, 0, w, h);
    }
    ink.globalAlpha = 1;
    if (flash > 0) ctx.drawImage(ink.canvas, -ax, -ay);
    else ctx.drawImage(pixels, sx, sy, w, h, -ax, -ay, w, h);
    ctx.restore();
    return true;
  }
}
