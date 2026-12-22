import { fragment, maxLights, maxOccluders, maxShadows, vertex } from "./surface-shaders.js";
import { actorIds, flashLamp, albedos, sets, touches } from "./surface-model.js";
import { weight, type StreetLamp } from "./street-light.js";
import { vanAnchor } from "./repair-van.js";
import type { MapRectangle } from "./protocol.js";
import type { Vector } from "./model.js";
import type { RegionPainter, SpineFrame } from "./spine-actor.js";
import type { Operator, SceneEffect, SceneFrame } from "./scene.js";
import type { DistrictVision } from "./scene-vision.js";

type Details = (ctx: CanvasRenderingContext2D, rect: MapRectangle) => void;
type Pulse = { light: StreetLamp; actor: Operator; muzzle?: Vector };
const studio: StreetLamp[] = [
  { x: -68, y: 70, height: 84, color: "#ffb862", power: .76 },
  { x: 79, y: -79, height: 70, color: "#63efdd", power: .68 },
].map(p => ({ ...p, pool: p, origin: p, radius: 245, owner: "studio", blockers: [] }));
// The target holds a curb strip or six full-size posed characters (3 × 2).
const width = 768, height = 448;
type Maps = { normal: HTMLImageElement; material: HTMLImageElement; albedo?: HTMLImageElement };
type Patch = { ctx: CanvasRenderingContext2D; frame: number; area: MapRectangle };
const enum Kind { Ground, South, East, Van, Actor, Roof, MetalRoof, Curb, Prop, Cover }

function expand(rect: MapRectangle, d: number): MapRectangle {
  return { id: rect.id, x: rect.x - d, y: rect.y - d, width: rect.width + d * 2, height: rect.height + d * 2 };
}

async function image(path: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = path + ".png";
  await img.decode();
  return img;
}

async function material(id: string): Promise<Maps> {
  const folder = actorIds.includes(id) || id === "garage-night" ? "lighting-lab/actors" : "environment/lighting-lab";
  const url = "./art/v4/" + folder + "/" + id;
  const [normal, data, albedo] = await Promise.all([
    image(url + "-normal"), image(url + "-material"), albedos.has(id) ? image(url + "-albedo") : undefined,
  ]);
  return { normal, material: data, albedo };
}

function program(gl: WebGL2RenderingContext): WebGLProgram {
  const result = gl.createProgram()!;
  for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(stage)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? "shader");
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result) ?? "link");
  gl.useProgram(result);
  return result;
}

// One shared offscreen context. Static receivers are shaded in their own UV
// space only on a door/map change. The moving camera never invalidates them.
export class SurfaceLight {
  private readonly maps = new Map<string, Maps>();
  private readonly textures = new Map<string, WebGLTexture[]>();
  private readonly cache = new Map<string, Patch>();
  private readonly transient = new Map<string, Patch>();
  private readonly loc: Record<string, WebGLUniformLocation | null> = {};
  private readonly lightData = new Float32Array(16 * maxLights);
  private readonly shadows = new Float32Array(4 * maxShadows);
  private readonly blockers = new Float32Array(4 * maxOccluders);
  private readonly actorRect = { id: "actor", x: 0, y: 0, width: 0, height: 0 };
  private lamps: StreetLamp[] = [];
  private readonly pulses: Pulse[] = [];
  private readonly brush = document.createElement("canvas").getContext("2d")!;
  private readonly ink: WebGLTexture;
  private warming = false;
  private requests?: (() => void)[];
  private menu?: [HTMLCanvasElement, HTMLCanvasElement];
  private frame = 0;
  private floors = false;
  private error = "";

  constructor(private readonly gl: WebGL2RenderingContext, private readonly notify: () => void) {
    const shader = program(gl);
    for (const key of ["Base", "Normal", "Material", "Transform", "Source", "Dimensions", "Offset",
      "Rect", "Anchor", "Height", "Alpha", "Surface", "Count", "Light", "Shadow", "Sight", "Cone", "Wall", "Walls", "Muzzle", "Tile", "Paint", "Detail"]) {
      this.loc[key] = gl.getUniformLocation(shader, "u" + key);
    }
    gl.uniform1i(this.loc.Base, 0);
    gl.uniform1i(this.loc.Normal, 1);
    gl.uniform1i(this.loc.Material, 2);
    gl.uniform1i(this.loc.Detail, 3);
    gl.activeTexture(gl.TEXTURE3);
    this.ink = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.ink);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  async prepare(): Promise<void> {
    await Promise.all([...sets, ...actorIds, "garage-night"].map(async id => {
      try {
        this.maps.set(id, await material(id));
      } catch {
        this.error = this.error || id;
        console.warn("材质缺失，保留原画", id);
      }
    }));
    this.checkFloors();
    if (!this.maps.size) throw Error("材质不可用");
  }

  // Spread texture uploads across lobby frames. No map, predicted frame or
  // extra image download is needed. Entering a match cancels this work and
  // any remaining images bind normally at the point they are first used.
  warm(source: (id: string) => HTMLImageElement | undefined, idle: () => boolean): void {
    if (this.warming || !idle()) return;
    const queue = [...sets, ...actorIds].filter(id => this.maps.has(id) && !this.textures.has(id));
    if (!queue.length) return;
    this.warming = true;
    let i = 0;
    const next = () => {
      if (!idle() || this.gl.isContextLost()) {
        this.warming = false;
        return;
      }
      const until = performance.now() + 3;
      do {
        const id = queue[i++];
        const image = source(id);
        if (image?.naturalWidth && !this.textures.has(id)) this.bind(id, image);
      } while (i < queue.length && performance.now() < until);
      if (i < queue.length) requestAnimationFrame(next);
      else this.warming = false;
    };
    requestAnimationFrame(next);
  }

  // Gather only static visible receivers through the normal projection. Four
  // passes per display frame keep the first battle frame off the GPU queue.
  warmDistrict(lamps: StreetLamp[], visit: () => void, idle: () => boolean): void {
    const jobs: (() => void)[] = [];
    this.selectLights(lamps);
    this.requests = jobs;
    try { visit(); } finally { this.requests = undefined; }
    let i = 0;
    const next = () => {
      if (!idle() || this.lamps !== lamps || this.gl.isContextLost()) return;
      const end = Math.min(i + 4, jobs.length);
      while (i < end) jobs[i++]();
      if (i < jobs.length) requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }

  private selectLights(lamps: StreetLamp[]): void {
    this.pulses.length = 0;
    if (this.lamps === lamps) return;
    this.lamps = lamps;
    this.cache.clear();
    this.transient.clear();
  }

  // A shutter transition changes the fixture on the shutter and any light
  // whose rays can meet this blocker. Keep all other street plates. The
  // geometry check in ActorLighting excludes a room or map layout change.
  shutterChanged(before: StreetLamp[], after: StreetLamp[], doorId: string): void {
    if (this.lamps !== before) return;
    this.lamps = after;
    const affected = [...before, ...after].filter(lamp =>
      lamp.owner === doorId || lamp.blockers.some(wall => wall.id === doorId));
    for (const patch of this.cache.values()) {
      if (affected.some(lamp => touches(lamp, patch.area))) patch.frame = -1;
    }
    // Transient plates are always regenerated on their next active frame.
  }

  get incomplete(): boolean { return this.error !== ""; }
  private checkFloors(): void {
    this.floors = ["asphalt", "pavement", "garage-floor"].every(id => this.maps.has(id));
  }

  replaces(): boolean { return this.floors; }

  begin(frame: SceneFrame, lamps: StreetLamp[], sight: DistrictVision | undefined,
        effects: readonly { value: SceneEffect; created: number }[], visible: (e: SceneEffect) => boolean,
        offset: (actor: Operator) => Vector | undefined): void {
    this.frame++;
    this.selectLights(lamps);
    const { map, vision } = frame;
    const self = frame.players.find(p => p.id === frame.selfId);
    if (!map || !self || !vision || !effects.length) return;
    const now = performance.now();
    const walls = frame.door?.closed === false ? map.walls : [...map.walls, map.door];
    // One current socket per visible operator. Never reuse last frame's
    // emitters when the player turns, a shot expires, or a door closes.
    for (let i = effects.length - 1; i >= 0 && this.pulses.length < 4; --i) {
      const { value, created } = effects[i];
      if (value.cue?.kind !== "fire" || now - created >= 110 || !visible(value)) continue;
      const actor = frame.players.find(p => p.id === value.cue!.actorId);
      if (!actor || this.pulses.some(p => p.actor === actor)) continue;
      const light = flashLamp(frame, value, now - created, sight, walls);
      if (!light) continue;
      const muzzle = offset(actor);
      if (muzzle) light.height = Math.max(20, -muzzle.y + (light.x - actor.x + light.y - actor.y) * .5);
      this.pulses.push({ light, actor, muzzle });
    }
    if (!this.pulses.length) return;
    const { gl, loc } = this;
    let count = 0;
    for (const w of walls) {
      if (w.x > self.x + vision.range || w.x + w.width < self.x - vision.range ||
          w.y > self.y + vision.range || w.y + w.height < self.y - vision.range) continue;
      if (count === maxOccluders) {
        this.pulses.length = 0;
        return;
      }
      this.blockers.set([w.x, w.y, w.width, w.height], count++ * 4);
    }
    if (count) gl.uniform4fv(loc.Wall, this.blockers, 0, count * 4);
    gl.uniform1i(loc.Walls, count);
    gl.uniform4f(loc.Sight, self.x, self.y, vision.facing.x, vision.facing.y);
    gl.uniform2f(loc.Cone, vision.range, Math.cos((map.vision?.halfAngleDeg ?? 60) * Math.PI / 180));
  }

  private bind(id: string, image: HTMLImageElement): boolean {
    const { gl } = this;
    let bound = this.textures.get(id);
    if (!bound) {
      const maps = this.maps.get(id);
      if (!maps) return false;
      const layers = [maps.albedo ?? image, maps.normal, maps.material];
      if (layers.some(layer => layer.naturalWidth !== image.naturalWidth || layer.naturalHeight !== image.naturalHeight)) {
        this.maps.delete(id);
        this.error = id;
        this.checkFloors();
        this.notify();
        return false;
      }
      bound = layers.map((layer, i) => {
        const texture = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
        return texture;
      });
      this.textures.set(id, bound);
    } else {
      for (let i = 0; i < bound.length; ++i) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, bound[i]);
      }
    }
    return true;
  }

  private lights(rect: MapRectangle, kind: Kind, gallery: boolean): void {
    const { gl, loc, lightData, shadows } = this;
    const actor = kind === Kind.Actor || kind === Kind.Prop;
    const sources = gallery ? studio : this.lamps;
    let count = 0, n = 0;
    // A curb may extend beyond the footprint. Every fragment still has
    // to pass the exact world-space attenuation and blocker tests.
    const area = kind === Kind.Curb ? expand(rect, 80) : rect;
    for (let i = gallery ? 0 : -this.pulses.length; i < sources.length && count < maxLights; i++) {
      const pulse = i < 0 ? this.pulses[-i - 1] : undefined;
      const light = pulse?.light ?? sources[i];
      if (!touches(light, area)) continue;
      const power = actor ? weight(light, rect) : light.power;
      if (!power) continue;
      const start = n;
      if (!actor) {
        if (n + light.blockers.length > maxShadows) continue;
        for (const w of light.blockers) {
          // Start/end on the exposed side of the receiver, not inside it.
          if (w.id === rect.id && (kind === Kind.Van ||
              (kind === Kind.East && light.origin.x >= w.x + w.width) ||
              (kind === Kind.South && light.origin.y >= w.y + w.height))) continue;
          shadows.set([w.x, w.y, w.width, w.height], 4 * n++);
        }
      }
      const rgb = parseInt(light.color.slice(1), 16);
      const index = 16 * count++;
      lightData.set([light.x, light.y, light.height * Math.SQRT2, light.radius,
        (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, power,
        light.pool.x, light.pool.y, light.origin.x, light.origin.y,
        light.face === "east" ? 1 : light.face === "south" ? 2 : 0, start, n,
        pulse ? (kind === Kind.Actor && pulse.actor.x === rect.x && pulse.actor.y === rect.y ? 2 : 1) : 0], index);
    }
    gl.uniform1i(loc.Count, count);
    if (count) gl.uniform4fv(loc.Light, lightData, 0, count * 16);
    if (n) gl.uniform4fv(loc.Shadow, shadows, 0, n * 4);
  }

  private target(ctx: CanvasRenderingContext2D, image: HTMLImageElement, kind: Kind, rect: MapRectangle, gallery = false, cell = 0): void {
    const { gl, loc } = this;
    const { width, height } = ctx.canvas;
    const x = (cell % 3) * width, y = gl.drawingBufferHeight - (1 + Math.floor(cell / 3)) * height;
    gl.viewport(x, y, width, height);
    gl.scissor(x, y, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(loc.Surface, kind);
    gl.uniform4f(loc.Dimensions, width, height, image.naturalWidth, image.naturalHeight);
    gl.uniform4f(loc.Rect, rect.x, rect.y, rect.width, rect.height);
    gl.uniform4f(loc.Tile, 1, 1, 0, 0);
    gl.uniform1i(loc.Paint, 0);
    this.lights(rect, kind, gallery);
  }

  private readonly region: RegionPainter = (sx, sy, width, rows, a, b, c, d, x, y, alpha) => {
    const { gl, loc } = this;
    gl.uniform4f(loc.Source, sx, sy, width, rows);
    gl.uniform4f(loc.Transform, a, b, c, d);
    gl.uniform2f(loc.Offset, x + this.pivotX, y + this.pivotY);
    gl.uniform1f(loc.Alpha, alpha);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  private pivotX = 0;
  private pivotY = 0;

  private copy(ctx: CanvasRenderingContext2D): void {
    const { width, height } = ctx.canvas;
    ctx.drawImage(this.gl.canvas, 0, 0, width, height, 0, 0, width, height);
  }

  pose(ctx: CanvasRenderingContext2D, frame: SpineFrame, at: Vector, x: number, y: number, scale: number, gallery = false, cell?: number): boolean {
    const { actor } = frame;
    if (!this.bind(actor.id, actor.image)) return false;
    this.actorRect.x = at.x;
    this.actorRect.y = at.y;
    this.target(ctx, actor.image, Kind.Actor, this.actorRect, gallery, cell);
    this.gl.uniform4f(this.loc.Anchor, x, y, scale, frame.mirror ? -1 : 1);
    // Use the rig's own belt height in atlas pixels. Prone poses and the
    // field-guide studio have no standing, floor-facing lamp gradient.
    this.gl.uniform1f(this.loc.Height, gallery || frame.clip.name.startsWith("downed") ? 0 : actor.waist);
    const muzzle = gallery ? undefined : this.pulses.find(p => at.x === p.actor.x && at.y === p.actor.y)?.muzzle;
    this.gl.uniform2f(this.loc.Muzzle, muzzle?.x ?? 0, -(muzzle?.y ?? 0));
    this.pivotX = x;
    this.pivotY = y;
    actor.paint(ctx, frame, x, y, this.region);
    if (cell === undefined) this.copy(ctx);
    return true;
  }

  copyGroup(ctx: CanvasRenderingContext2D): void {
    ctx.globalCompositeOperation = "copy";
    this.copy(ctx);
  }

  floor(id: string, image: HTMLImageElement, rect: MapRectangle, detail?: Details) {
    if (!this.floors) return;
    return this.patch(id, image, rect, Kind.Ground, 0, detail);
  }

  wall(name: string, image: HTMLImageElement, rect: MapRectangle, face: "east" | "south", height: number) {
    return this.patch(name.replace(/^ember\//, ""), image, rect, face === "east" ? Kind.East : Kind.South, height);
  }

  van(image: HTMLImageElement, rect: MapRectangle) {
    return this.patch("repair-van", image, rect, Kind.Van, 0);
  }

  roof(id: string, image: HTMLImageElement, rect: MapRectangle, height: number, detail?: Details) {
    return this.patch(id, image, rect, id === "metal-roof" ? Kind.MetalRoof : Kind.Roof, height, detail);
  }

  curb(image: HTMLImageElement, rect: MapRectangle, row: number) {
    return this.patch("curbs", image, rect, Kind.Curb, 0, undefined, row);
  }

  prop(id: string, image: HTMLImageElement, at: Vector) {
    return this.patch(id, image, { id, x: at.x, y: at.y, width: 0, height: 0 }, Kind.Prop, 0);
  }

  // Bake the two endpoints of the beacon sweep once on the GPU. Both
  // passes use the original painting's registration and the same crew rig.
  cover(image: HTMLImageElement) {
    if (this.menu) return this.menu;
    const { gl, loc } = this;
    if (!this.bind("garage-night", image)) return;
    const w = image.naturalWidth, h = image.naturalHeight;
    gl.canvas.width = w;
    gl.canvas.height = h;
    const render = (beacon: number) => {
      const sheet = document.createElement("canvas");
      sheet.width = w;
      sheet.height = h;
      const ctx = sheet.getContext("2d")!;
      this.target(ctx, image, Kind.Cover, this.actorRect, true);
      gl.uniform1f(loc.Height, beacon);
      this.pivotX = this.pivotY = 0;
      this.region(0, 0, w, h, 1, 0, 0, 1, 0, 0, 1);
      this.copy(ctx);
      return sheet;
    };
    try {
      this.menu = [render(0), render(1)];
    } finally {
      gl.canvas.width = width;
      gl.canvas.height = height;
      // The menu only needs the shaded pair from here on.
      for (const texture of this.textures.get("garage-night")!) gl.deleteTexture(texture);
      this.textures.delete("garage-night");
      this.maps.delete("garage-night");
    }
    return this.menu;
  }

  private patch(id: string, image: HTMLImageElement, rect: MapRectangle, kind: Kind, elevation: number,
                detail?: Details, row = 0) {
    if (!this.maps.has(id)) return;
    if (this.requests) {
      this.requests.push(() => this.patch(id, image, rect, kind, elevation, detail, row));
      return;
    }
    const { gl, loc } = this;
    const area = kind === Kind.Curb ? expand(rect, 80) : rect;
    const dynamic = kind !== Kind.Roof && kind !== Kind.MetalRoof && this.pulses.some(p => touches(p.light, area));
    const store = dynamic ? this.transient : this.cache;
    const shared = kind === Kind.Ground && !detail && !dynamic && !this.lamps.some(l => touches(l, rect));
    const key = shared ? id : [id, rect.id, rect.x, rect.y, kind, row, elevation].join(":");
    const wall = id === "metal-wall" || id === "concrete";
    const metal = kind === Kind.MetalRoof;
    const w = wall ? (kind === Kind.East ? rect.height : rect.width) : metal ? rect.width : image.naturalWidth;
    const h = wall ? elevation : metal ? rect.height : kind === Kind.Curb ? 384 : image.naturalHeight;
    if (w > width || h > height || !w || !h) return;
    let patch = store.get(key);
    if (!patch) {
      const sheet = document.createElement("canvas");
      sheet.width = w;
      sheet.height = h;
      const ctx = sheet.getContext("2d");
      if (!ctx) return;
      patch = { ctx, frame: -1, area };
      // Keep tiles currently on screen. Do not accumulate an entire district.
      if (store.size >= (dynamic ? 24 : 98)) store.delete(store.keys().next().value!);
      store.set(key, patch);
    } else if (patch.frame !== this.frame) {
      store.delete(key);
      store.set(key, patch);
    }
    const { ctx } = patch;
    if (patch.frame < 0 || (dynamic && patch.frame !== this.frame)) {
      if (!this.bind(id, image)) return;
      this.target(ctx, image, kind, rect);
      gl.uniform1f(loc.Height, elevation);
      if (wall || metal) {
        gl.uniform4f(loc.Dimensions, w, h, w, h);
        gl.uniform4f(loc.Tile, w / 96, metal ? h / 64 : 1, metal ? rect.x % 96 / 96 : 0, metal ? rect.y % 64 / 64 : 0);
      }
      if (kind === Kind.Prop) gl.uniform4f(loc.Anchor, h / 2, h === 32 ? 26 : 32, 1, 1);
      else gl.uniform4f(loc.Anchor, vanAnchor.x, vanAnchor.y, 1, 1);
      if (detail) {
        const brush = this.brush;
        if (brush.canvas.width !== w || brush.canvas.height !== h) {
          brush.canvas.width = w;
          brush.canvas.height = h;
        }
        brush.clearRect(0, 0, w, h);
        brush.save();
        brush.translate(-rect.x, -rect.y);
        detail(brush, rect);
        brush.restore();
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.ink);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, brush.canvas);
        gl.uniform1i(loc.Paint, 1);
      }
      this.pivotX = this.pivotY = 0;
      this.region(0, row * h, w, h, 1, 0, 0, 1, 0, 0, 1);
      ctx.globalCompositeOperation = "copy";
      this.copy(ctx);
    }
    patch.frame = this.frame;
    return ctx.canvas;
  }
}

export function createSurface(use: (surface?: SurfaceLight) => void): void {
  const buffer = document.createElement("canvas");
  buffer.width = width;
  buffer.height = height;
  const gl = buffer.getContext("webgl2", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return use();
  let generation = 0;
  const start = async () => {
    const job = ++generation;
    try {
      const surface = new SurfaceLight(gl, () => use(surface));
      await surface.prepare();
      if (job === generation && !gl.isContextLost()) use(surface);
    } catch (error) {
      console.warn("材质初始化失败，使用 Canvas 2D", error);
      if (job === generation) use();
    }
  };
  buffer.addEventListener("webglcontextlost", e => { e.preventDefault(); generation++; use(); });
  buffer.addEventListener("webglcontextrestored", start);
  void start();
}
