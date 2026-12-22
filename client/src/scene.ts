import { OpenGate } from "./gate-frame.js";
import { loadPreview } from "./street-preview.js";
import { setupLighting } from "./lighting.js";
import {
  DESIGN_HEIGHT, DESIGN_WIDTH, FLOOR_X, FLOOR_Y,
  type Vector, type WorldSize,
} from "./model.js";
import type { SpineFrame } from "./spine-actor.js";
import { ActorLighting } from "./actor-light.js";
import { clipLight, drawPool, repairVanId, type StreetLamp } from "./street-light.js";
import { revealVanFaces, vanAnchor, vanMaterial, vanScenery } from "./repair-van.js";
import { placeGateLabel, placeLabels, placeMapLabel, type Region } from "./actor-labels.js";
import type { ActorVersion } from "./actor-art.js";
import { ActorAnimations, type ActorFrame, type AnimationCue } from "./animation.js";
import type {
  AmmoWaypoint, CatalogLevel, DistrictMap, DoorState, Entry, MapRectangle, MatchEnemy, SearchProgress,
  SlowField, SupplyState, SupportObject,
} from "./protocol.js";
import { loadArtImage, readSupportArt, skillArt, type ArtStrip, type SkillArt, type SupportArt } from "./support-art.js";
import { supportNames, supportObjectStatus } from "./support-hud.js";
import { behindRoof, sceneryInOrder, type Surface, SpriteDepth, surface, type ActorView, type Scenery, type WorldSprite } from "./scene-depth.js";
import { buildingBase, drizzle, garageTracks, rainRipples, roadPaint, rooftop, streetDetail, wornMarking } from "./district-art.js";
import { DistrictVision } from "./scene-vision.js";
import { SceneMotion } from "./scene-motion.js";

export interface Operator extends Vector {
  id: string;
  label: string;
  color: string;
  classId?: string;
  hpRatio?: number;
  downed?: boolean;
  level?: number;
  connected?: boolean;
  targeted?: boolean;
  facing?: Vector;
}

export interface DistrictEnemy extends Vector {
  kindId: string;
  name: string;
  id: string;
  hp: number;
  maxHp: number;
  marked: boolean;
  slowed: boolean;
  slowMultiplier: number;
  targetPlayerId?: string | null;
  state?: MatchEnemy["state"];
  swing?: MatchEnemy["swing"];
  action?: MatchEnemy["action"];
  windupProgress?: number;
  chargeProgress?: number;
}

export interface SceneEffect {
  at: Vector;
  from?: Vector;
  color: string;
  text?: string;
  hitId?: string;
  cue?: AnimationCue;
  impact?: "door" | "supply" | "revive";
  blocked?: boolean;
  bonusDamage?: number;
  searchComplete?: boolean;
  supportRadius?: number;
  heal?: boolean;
  defeatedEnemy?: { id: string; kindId: string };
}

export interface SceneFrame {
  selfId: string;
  world: WorldSize;
  elapsedMs?: number;
  players: readonly Operator[];
  map?: DistrictMap;
  vision?: { facing: Vector; range: number };
  door?: DoorState;
  enemies?: readonly DistrictEnemy[];
  supplies?: readonly SupplyState[];
  ammoWaypoint?: AmmoWaypoint;
  slowFields?: readonly SlowField[];
  supportObjects?: readonly SupportObject[];
  searches?: readonly SearchProgress[];
  searchRules?: CatalogLevel["supplies"];
  interactionTarget?: string;
}

const center = { x: DESIGN_WIDTH / 2, y: DESIGN_HEIGHT / 2 };
const enemyColors: Readonly<Record<string, string>> = {
  zombie_common: "#7b8870",
  zombie_runner: "#66d8c6",
  zombie_brute: "#d1a2e7",
};
const textureNames = [
  "asphalt", "pavement", "garage-floor", "west-shutter-closed", "west-shutter-open", "east-passage",
  "warm-threshold", "cyan-threshold", "ammo-crate", "medical-crate", "concrete", "metal-roof", "metal-wall",
  "store-front", "pharmacy-front", "warehouse-front", "north-front",
  "wet-amber", "wet-mint",
];
const storefronts: Readonly<Record<string, string>> = {
  "store-block": "store-front",
  "pharmacy-block": "pharmacy-front",
  warehouse: "warehouse-front",
  "north-block": "north-front",
};
const environment = new Set([
  ...Object.values(storefronts), "concrete", "metal-wall", "metal-roof", "asphalt", "pavement", "garage-floor",
  "wet-amber", "wet-mint",
]);
const emberBlocks = new Map([
  ["store-block", "store"], ["pharmacy-block", "pharmacy"], ["warehouse", "warehouse"], ["north-block", "north"],
]);
const emberTextures = [
  ...Array.from(emberBlocks.values()).flatMap(id => [id + "-south", id + "-east", id + "-roof"]),
  "garage-south", "garage-north", "garage-east-south", "garage-east-north",
  "east-passage", "west-shutter-closed", "west-shutter-open", "garage-floor",
  "asphalt", "pavement", "wet-sky", "wet-amber", "wet-mint", "curbs", "repair-van", "repair-van-shadow",
];
const curbRows = new Map([
  ["pharmacy-block", 1], ["store-block", 2], ["warehouse", 3], ["north-block", 4],
]);
const tile = 96;
const previewWorld = { width: 3200, height: 1800 };
const asphalt = ["#20303a", "#22323c", "#24343f"];
const pavement = ["#2b3b43", "#31434b", "#2d3e48"];
const roofs = ["#2d4753", "#35515a", "#36515d"];

function pattern(column: number, row: number): number {
  return (Math.imul(column, 73856093) ^ Math.imul(row, 19349663)) >>> 0;
}

function avenue(index: number): boolean {
  return index % 4 === 0;
}

function quad(ctx: CanvasRenderingContext2D, corners: Vector[], fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fill();
}

interface Roof {
  x: number;
  y: number;
  height: number;
  tone: number;
}

export class CityScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly vignette: CanvasGradient;
  private readonly reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly textures = new Map<string, HTMLImageElement>();
  private readonly markings?: { white: CanvasPattern | string; amber: CanvasPattern | string };
  readonly actors: ActorAnimations;
  private readonly lighting = new ActorLighting();
  private publicMap?: DistrictMap;
  private readonly crowd = new Map<Vector, SpineFrame>();
  private van?: { lamps: StreetLamp[]; material: ReturnType<typeof vanMaterial> };
  private readonly openGates = new Map<string, OpenGate>();
  private readonly spriteDepth = new SpriteDepth();
  private readonly fog = document.createElement("canvas").getContext("2d");
  private supportArt?: SupportArt;
  private skills?: { art: SkillArt; image: HTMLImageElement };
  private actorScale = 1;
  private readonly actorBounds: Region[] = [];
  private readonly hudBounds: Region[] = [];
  private readonly supportImages = new Map<string, HTMLImageElement>();
  private supportRange?: { radius: number; color: string };
  private readonly searchAtlas = new Image();
  private readonly silhouettes = new WeakMap<HTMLImageElement, HTMLCanvasElement | null>();
  private readonly motion = new SceneMotion();
  private frame: SceneFrame | null = null;
  private vision?: DistrictVision;
  private aim: Vector | null = null;
  private effects: { value: SceneEffect; created: number; body?: ActorFrame | null }[] = [];
  private pendingFrame = 0;
  private lastFrameTime = -Infinity;

  constructor(private readonly canvas: HTMLCanvasElement, actors: ActorVersion = "v4",
              panels: Iterable<HTMLElement> = []) {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("浏览器未提供 Canvas 2D");
    this.ctx = context;
    this.actors = new ActorAnimations(() => this.requestRender(), actors);
    this.vignette = context.createRadialGradient(center.x, center.y, 150, center.x, center.y, 850);
    this.vignette.addColorStop(0, "#10161e00");
    this.vignette.addColorStop(1, actors === "v4" ? "#10183430" : "#0b131e91");
    this.searchAtlas.addEventListener("load", () => this.requestRender());
    this.searchAtlas.src = "./art/v3/ui/wave-survival-icons.png";
    const loadTexture = (name: string, path: string) => {
      const image = new Image();
      image.addEventListener("load", () => this.requestRender());
      image.src = "./art/" + path + "/" + name + ".png";
      this.textures.set(name, image);
    };
    if (actors === "v4") {
      setupLighting(canvas, surface => {
        this.lighting.surface = surface;
        if (!surface) this.lighting.releaseGroups();
        if (surface) void this.actors.ready.then(() => {
          surface.warm(id => {
            if (id === "commander-ammo") return this.supportImages.get("ammo_crate");
            if (id === "commander-supplies") return this.supportImages.get("supply_crate");
            if (id === "engineer-device") return this.supportImages.get("slow_field");
            return this.texture("ember/" + id) ?? this.texture(id) ?? this.actors.spineFrame(id, "idle", false)?.actor.image;
          }, () => !this.frame && this.lighting.surface === surface);
          void this.prepareDistrict();
        });
        this.requestRender();
      });
      for (const name of emberTextures) loadTexture("ember/" + name, "v4/environment");
      this.markings = {
        white: wornMarking(context, "#d4dbea9e"),
        amber: wornMarking(context, "#e6a347d9"),
      };
    }
    for (const name of textureNames) {
      if (name === "cyan-threshold" && actors === "v4") continue;
      loadTexture(name, actors === "v4" && environment.has(name) ? "v4/environment" : "v3/scene");
    }
    void skillArt.then(art => {
      if (art) loadArtImage(art, image => {
        this.skills = { art, image };
        this.requestRender();
      });
    });
    void readSupportArt().then((art) => {
      if (!art) return;
      const redraw = () => this.requestRender();
      this.supportArt = art;
      for (const [id, image] of [...Object.entries(art.objects), ...Object.entries(art.fx)]) {
        loadArtImage(image, (ready) => { this.supportImages.set(id, ready); redraw(); });
      }
    });
    // HUD rows wrap as the roster and ammo change. Measure on layout changes
    // only and convert CSS pixels to design units, independent of device DPR.
    const layout = () => {
      this.hudBounds.length = 0;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const sx = DESIGN_WIDTH / box.width, sy = DESIGN_HEIGHT / box.height;
      for (const panel of panels) {
        const r = panel.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        this.hudBounds.push({
          x: (r.left - box.left + r.width / 2) * sx, y: (r.top - box.top + r.height / 2) * sy,
          halfWidth: r.width * sx / 2, halfHeight: r.height * sy / 2,
        });
      }
      this.requestRender();
    };
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(layout);
      observer.observe(canvas);
      for (const panel of panels) observer.observe(panel);
    }
    window.addEventListener("resize", layout);
  }

  // No predicted match or actors. A fully clipped visit queues public street
  // tiles around the garage while the cover is up. Never wait for it to play.
  private async prepareDistrict(): Promise<void> {
    const surface = this.lighting.surface;
    const idle = () => this.lighting.surface === surface && !this.frame;
    if (!surface || !idle()) return;
    if (!this.publicMap) {
      try { this.publicMap = (await loadPreview()).map; } catch { return; }
    }
    const map = this.publicMap;
    const grid = map.grid;
    if (!idle() || !grid) return;
    const camera = this.rectangleCenter(map.garage);
    this.lighting.update(map, true);
    const ctx = this.ctx;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(0, 0, 0, 0);
      ctx.clip();
      ctx.setTransform(this.canvas.width / DESIGN_WIDTH, 0, 0, this.canvas.height / DESIGN_HEIGHT, 0, 0);
      surface.warmDistrict(this.lighting.lamps, () => {
        this.drawGround(camera, { width: grid.columns * grid.tileSize, height: grid.rows * grid.tileSize }, map);
        const paint = (scenery?: Scenery) => scenery?.surfaces.forEach(face => face.draw(ctx));
        for (const wall of map.walls) {
          if (wall.id === repairVanId) paint(this.repairVan(wall, camera));
          else paint(this.building(wall, camera));
        }
        const east = this.sidePassage(map);
        if (east) paint(this.gate("east-passage", east, camera));
        paint(this.gate("west-shutter-closed", map.door, camera));
      }, idle);
    } finally { ctx.restore(); }
  }

  // The visual pass can only narrow the server-visible set. Rechecking the
  // interpolated eye position also keeps the fog anchored to the local feet.
  private setFrame(frame: SceneFrame | null): void {
    this.vision = undefined;
    this.frame = frame;
    if (frame?.map?.vision) {
      const { map, vision } = frame;
      const self = frame.players.find(({ id }) => id === frame.selfId);
      if (self && vision && map.vision) {
        const walls = frame.door?.closed === false ? map.walls : [...map.walls, map.door];
        this.vision = new DistrictVision(self, vision.facing, vision.range, map.vision.halfAngleDeg, walls);
      }
      this.frame = {
        ...frame,
        players: frame.players.filter((player) => player === self || this.sees(player)),
        enemies: frame.enemies?.filter((enemy) => this.sees(enemy)),
        supplies: frame.supplies?.filter((supply) => this.sees(supply)),
        slowFields: frame.slowFields?.filter((field) => this.sees(field)),
        supportObjects: frame.supportObjects?.filter((object) => this.sees(object)),
      };
    }
  }

  show(frame: SceneFrame | null, effects: readonly SceneEffect[] = []): void {
    const leaving = this.frame && !frame;
    this.setFrame(frame);
    if (!frame) {
      if (leaving) void this.prepareDistrict();
      this.effects = [];
      this.crowd.clear();
      this.lighting.releaseGroups();
      this.setAim(null);
    } else if (frame.map?.vision) {
      this.effects = this.effects.filter(({ value }) => this.effectIsVisible(value));
      effects = effects.filter((value) => this.effectIsVisible(value));
    }
    const created = performance.now();
    // StreetPreview already advances on animation frames.
    const smooth = this.actors.version === "v4" && !this.reduceMotion.matches && frame?.selfId !== "local";
    this.motion.observe(smooth ? this.frame : null, created);
    this.actors.observe(this.frame, effects, created);
    for (const value of effects) {
      const defeated = value.defeatedEnemy;
      const body = defeated ? this.actors.defeatedFrame(defeated.id, defeated.kindId) : undefined;
      this.effects.push({ value, created, body });
    }
    this.requestRender();
  }

  setAim(aim: Vector | null): void {
    if (aim?.x === this.aim?.x && aim?.y === this.aim?.y) return;
    this.aim = aim;
    this.requestRender();
  }

  setSupportRange(range?: { radius: number; color: string }): void {
    if (this.supportRange?.radius === range?.radius && this.supportRange?.color === range?.color) return;
    this.supportRange = range;
    this.requestRender();
  }

  private requestRender(): void {
    if (this.pendingFrame) return;
    this.pendingFrame = window.requestAnimationFrame((time) => {
      this.pendingFrame = 0;
      if (time - this.lastFrameTime >= 31) {
        this.lastFrameTime = time;
        this.render();
      } else {
        this.requestRender();
      }
      // Continue sampling joints between network snapshots, even without effects.
      if (this.effects.length || (this.frame && this.actors.version === "v4" && !this.reduceMotion.matches)) {
        this.requestRender();
      }
    });
  }

  private render(): void {
    const cssWidth = this.canvas.clientWidth;
    const cssHeight = this.canvas.clientHeight;
    if (!cssWidth || !cssHeight) return;

    // Enlarge the silhouettes on small screens without changing the camera,
    // visibility, foot position, hit area or masks in world coordinates.
    this.actorScale = cssWidth <= 1080 ? (this.actors.version === "v4" ? 1.12 : 1.25) : 1;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(cssWidth * pixelRatio);
    const height = Math.round(cssHeight * pixelRatio);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(width / DESIGN_WIDTH, 0, 0, height / DESIGN_HEIGHT, 0, 0);
    const sample = this.motion.sample(performance.now());
    if (sample) this.setFrame(sample);
    const players = this.frame?.players ?? [];
    const self = players.find((player) => player.id === this.frame?.selfId);
    const camera = self ?? { x: 750, y: 805 };
    const map = this.frame?.map;

    const passage = map ? this.sidePassage(map) : null;
    const vision = this.vision;
    const door = this.frame?.door;
    ctx.fillStyle = "#18252f";
    ctx.fillRect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);
    const supplies = this.frame?.supplies ?? [];
    const fields = this.frame?.slowFields ?? [];
    const supports = this.frame?.supportObjects ?? [];
    const elapsed = this.frame?.elapsedMs ?? 0;
    if (this.frame) this.lighting.update(map, door?.closed !== false);
    if (this.frame) this.lighting.surface?.begin(this.frame, this.lighting.lamps, this.vision, this.effects,
      effect => this.effectIsVisible(effect), shooter => this.muzzleOffset(shooter));
    const preview = this.drawGround(camera, this.frame?.world ?? previewWorld, map);
    if (map) {
      if (this.actors.version === "v3") {
        this.drawThreshold(map.door, -1, camera);
        if (passage) this.drawThreshold(passage, 1, camera);
      }
    }
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);

    ctx.save();
    this.clipVision(camera);
    const layer: WorldSprite[] = [];
    for (const supply of supplies) {
      const position = this.project(supply.x, supply.y, camera);
      if (this.visible(position)) layer.push({ position, draw: (ctx) => this.drawSupplyCrate(supply, position, ctx) });
    }
    for (const supply of supplies) this.drawSearchRange(supply, camera);
    if (self && this.supportRange) this.drawRadius(self, this.supportRange.radius, camera, this.supportRange.color);
    for (const field of fields) {
      const position = this.project(field.x, field.y, camera);
      if (!this.visible(position)) continue;
      this.drawSlowRadius(field, camera);
      layer.push({ position, draw: (ctx) => this.drawSlowDevice(field, position, ctx) });
    }
    for (const object of supports) {
      const position = this.project(object.x, object.y, camera);
      if (!this.visible(position)) continue;
      if (this.frame?.interactionTarget === object.supportId ||
          (object.state === "available" && Math.hypot(object.x - camera.x, object.y - camera.y) <= object.pickupRange * 1.5)) {
        this.drawRadius(object, object.pickupRange, camera, object.kind === "ammo_crate" ? "#eac48c" : "#b1c3fd");
      }
      layer.push({ position, draw: (ctx) => this.drawSupportBox(object, position, ctx) });
    }
    for (const enemy of this.frame?.enemies ?? []) this.drawEnemyWarning(enemy, camera);
    ctx.restore();

    const now = performance.now();
    for (const { value, body, created } of this.effects) {
      if (!body || !this.sees(value.at)) continue;
      const position = this.project(value.at.x, value.at.y, camera);
      const age = now - created;
      if (age >= 680 || !this.visible(position)) continue;
      if ("actor" in body) body.phase = this.reduceMotion.matches ? 1 : Math.min(1, age / (body.clip.duration * 1000));
      layer.push({ position, chestHeight: 11, draw: (ctx, view) => {
        ctx.save();
        this.anchorActor(ctx, position.x, position.y);
        ctx.globalAlpha *= 1 - age / 680;
        this.drawFrame(body, 0, ctx, value.at, view);
        ctx.restore();
      } });
    }
    const projected = players.map(player => ({ player, position: this.project(player.x, player.y, camera) }))
      .filter(({ position }) => this.visible(position));
    const infected = (this.frame?.enemies ?? []).map(enemy => ({ enemy, position: this.project(enemy.x, enemy.y, camera) }))
      .filter(({ position }) => this.visible(position));
    for (const { player, position } of projected) {
      let nameY = 0;
      layer.push({
        position, local: player === self, chestHeight: (player.downed ? 11 : 44) * this.actorScale,
        draw: (target, view) => { nameY = this.drawOperator(player, position, player === self, target, view); },
        label: (target) => this.drawOperatorLabel(player, position, nameY, target, labels?.get(player.id),
          player === self && behindBuilding),
      });
    }
    for (const { enemy, position } of infected) {
      layer.push({
        position, chestHeight: (enemy.kindId === "zombie_brute" ? 42 : 34) * this.actorScale,
        draw: (ctx, view) => this.drawEnemy(enemy, position,
          players.every((player) => Math.hypot(player.x - enemy.x, player.y - enemy.y) > 120), ctx, view),
      });
    }
    const scenery: Scenery[] = [];
    const litWalls: Vector[][] = [];
    let revealVan: ((mask: CanvasRenderingContext2D) => void) | undefined;
    const doorInSight = Boolean(!map?.vision || (vision && map && vision.sees({
      x: Math.max(map.door.x, Math.min(map.door.x + map.door.width, camera.x)),
      y: Math.max(map.door.y, Math.min(map.door.y + map.door.height, camera.y)),
    })));
    if (map) {
      for (const wall of map.walls) {
        if (wall.id === repairVanId) {
          const object = this.repairVan(wall, camera);
          if (object) {
            scenery.push(object);
            if (vision) {
              const faces = this.litWall(wall, camera, 208, vision);
              const footprint = this.footprint(wall, camera);
              revealVan = mask => revealVanFaces(mask, faces, footprint, object);
            }
          }
          continue;
        }
        const height = Math.min(wall.width, wall.height) <= 25 ? this.actors.layout.wall : 118;
        const object = this.building(wall, camera, height);
        if (!object) continue;
        scenery.push(object);
        if (vision) litWalls.push(...this.litWall(wall, camera, height, vision));
      }
      const solid = scenery.flatMap(object => object.surfaces);
      if (passage) {
        const gate = this.gate("east-passage", passage, camera, layer, solid);
        if (gate) scenery.push(gate);
      }
      if (door || map.vision) {
        const closed = doorInSight ? door?.closed !== false : true;
        const name = closed ? "west-shutter-closed" : "west-shutter-open";
        const gate = this.gate(name, map.door, camera, layer, solid) ??
          (closed ? this.prism(map.door, camera, this.actors.layout.gate, ["#473a30", "#5d4b37", "#987744"]) : undefined);
        if (gate) scenery.push(gate);
        if (vision && closed && doorInSight) litWalls.push(...this.litWall(map.door, camera, this.actors.layout.gate, vision));
      }
    } else {
      for (const { x, y, height, tone } of preview) {
        const object = this.prism({ id: "", x: x + 14, y: y + 14, width: 63, height: 63 },
          camera, height, ["#152730", "#233843", roofs[tone]], false, tone);
        if (object) scenery.push(object);
      }
    }
    const surfaces = sceneryInOrder(scenery).flatMap(({ surfaces }) => surfaces);
    const behindBuilding = !!self && this.actors.version === "v4" && behindRoof(center, this.actorScale, surfaces);
    const labels = this.actors.version === "v4"
      ? placeLabels(projected.map(({ player, position }) => ({
          ...position, id: player.id, pinned: player === self && behindBuilding,
          nameY: player.downed ? 33 : this.actors.layout.nameY * this.actorScale,
          width: Math.min(162, (player.label.length + (player.downed ? 4 : 0) +
            (player === self && behindBuilding ? 4 : 0)) * 16 * this.actorScale),
        })), this.frame?.selfId ?? "", infected.map(({ enemy, position }) => ({
          x: position.x, y: position.y - 37 * this.actorScale,
          halfWidth: (enemy.kindId === "zombie_brute" ? 34 : 23) * this.actorScale,
          halfHeight: 45 * this.actorScale,
        }))) : undefined;
    for (const face of surfaces) face.draw(ctx);
    if (map && !this.reduceMotion.matches) {
      ctx.save();
      this.clipRain(camera, map.garage);
      drizzle(ctx, DESIGN_WIDTH, DESIGN_HEIGHT, now, this.project(0, 0, camera));
      ctx.restore();
    }
    if (map?.vision) this.drawFog(width, height, camera, litWalls, revealVan);
    this.crowd.clear();
    if (this.lighting.surface && infected.length >= 4) {
      for (const { enemy } of infected) {
        const pose = this.actors.frame(enemy.id, enemy.kindId, now, "enemy", enemy.windupProgress,
          enemy.chargeProgress, this.reduceMotion.matches, this.actorScale, false, enemy);
        if (pose && "actor" in pose) this.crowd.set(enemy, pose);
      }
    }
    this.lighting.prepareActors(this.crowd, this.actorScale);
    this.actorBounds.length = 0;
    this.spriteDepth.draw(ctx, layer, surfaces);
    if (map) {
      if (door && (!map.vision || doorInSight)) this.drawDoorMarker(map.door, door, camera);
      for (const entry of map.entries) if (this.sees(entry)) this.drawEntry(entry, camera);
    }
    if (passage && this.sees(this.rectangleCenter(passage))) this.drawPassageMarker(passage, camera);
    for (const supply of supplies) {
      this.drawSupplyMarker(supply, camera, this.frame?.interactionTarget === supply.supplyId);
    }
    const waypoint = this.frame?.ammoWaypoint;
    if (waypoint && !supplies.some(({ supplyId }) => supplyId === waypoint.supplyId)) {
      this.drawAmmoWaypoint(waypoint, camera);
    }
    for (const field of fields) {
      const point = this.project(field.x, field.y, camera);
      if (!this.visible(point)) continue;
      const remaining = Math.max(0, Math.ceil((field.expiresAtMs - elapsed) / 1000));
      this.drawLabel("减速装置 · " + remaining + "s", point.x, point.y + 38, "#a8e2e0");
    }
    supports.forEach((object, index) => {
      const point = this.project(object.x, object.y, camera);
      if (!this.visible(point)) return;
      const overlap = supports.slice(0, index).filter((other) =>
        Math.hypot(object.x - other.x, object.y - other.y) < 43).length;
      const color = object.state === "claimed" ? "#a8e3bc" :
        object.kind === "ammo_crate" ? "#f4cc8c" : "#bbcdff";
      const recipient = players.find(({ id }) => id === object.claimedByPlayerId)?.label;
      this.drawLabel(supportNames[object.kind] + " · " + supportObjectStatus(object, elapsed) +
        (recipient ? " · " + recipient : ""), point.x, point.y + 48 + 25 * overlap, color);
    });

    this.drawEffects(camera);
    if (self && this.aim) this.drawAim(this.aim, camera);
  }

  private rectangleCenter(rect: MapRectangle): Vector {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }

  private sees(at: Vector): boolean {
    return !this.frame?.map?.vision || Boolean(this.vision?.sees(at));
  }

  private effectIsVisible(effect: SceneEffect): boolean {
    if (!this.sees(effect.at)) return false;
    const { from, at } = effect;
    if (!from || !this.vision) return true;
    if (!this.sees(from)) return false;
    if (Math.hypot(at.x - from.x, at.y - from.y) < .01) return true;
    const parts = this.vision.visibleParts(from, at);
    return parts.some(([start, end]) => Math.hypot(start.x - from.x, start.y - from.y) < .05 &&
      Math.hypot(end.x - at.x, end.y - at.y) < .05);
  }

  private clipVision(camera: Vector): void {
    if (!this.frame?.map?.vision) return;
    const ctx = this.ctx;
    ctx.beginPath();
    for (const { x, y } of this.vision?.outline ?? []) {
      const point = this.project(x, y, camera);
      ctx.lineTo(point.x, point.y);
    }
    ctx.closePath();
    ctx.clip();
  }

  private visible(position: Vector): boolean {
    return position.x >= -130 && position.x <= DESIGN_WIDTH + 130 &&
      position.y >= -100 && position.y <= DESIGN_HEIGHT + 100;
  }

  private project(x: number, y: number, camera: Vector): Vector {
    const dx = x - camera.x;
    const dy = y - camera.y;
    return { x: center.x + (dx - dy) * FLOOR_X, y: center.y + (dx + dy) * FLOOR_Y };
  }

  private drawGround(camera: Vector, world: WorldSize, map?: DistrictMap): Roof[] {
    const ctx = this.ctx;
    const size = map?.grid?.tileSize ?? tile;
    const radius = (center.x / FLOOR_X + center.y / FLOOR_Y) / 2 + size;
    const left = Math.max(0, camera.x - radius);
    const right = Math.min(world.width, camera.x + radius);
    const top = Math.max(0, camera.y - radius);
    const bottom = Math.min(world.height, camera.y + radius);
    const buildings: Roof[] = [];

    ctx.save();
    this.projectFloor(camera);
    ctx.beginPath();
    ctx.rect(0, 0, world.width, world.height);
    ctx.clip();
    const continuous = map && this.texture("ember/pavement");
    if (continuous) {
      this.texturedFloor("ember/pavement", { id: "ground", x: left, y: top, width: right - left, height: bottom - top },
        384, 384, this.sidewalk);
    }
    const rows = continuous ? 0 : Math.min(map?.grid?.rows ?? Infinity, Math.ceil(bottom / size));
    const columns = Math.min(map?.grid?.columns ?? Infinity, Math.ceil(right / size));
    for (let j = Math.floor(top / size); j < rows; j++) {
      for (let i = Math.floor(left / size); i < columns; i++) {
        const x = i * size;
        const y = j * size;
        const screen = this.project(x + size / 2, y + size / 2, camera);
        if (screen.x < -size || screen.x > DESIGN_WIDTH + size ||
            screen.y < -size || screen.y > DESIGN_HEIGHT + 2 * size) continue;
        const hash = pattern(i, j);
        const throughStreet = map?.entries[0]?.y;
        const streetX = !map?.roads && (throughStreet === undefined ? avenue(j) : Math.floor(throughStreet / size) === j);
        const streetY = !map && avenue(i);
        ctx.fillStyle = (streetX || streetY ? asphalt : pavement)[hash % 3];
        ctx.fillRect(x, y, size + .5, size + .5);
        const texture = this.texture(streetX || streetY ? "asphalt" : "pavement");
        if (texture) ctx.drawImage(texture, x, y, size + .5, size + .5);

        if (streetX || streetY) {
          this.drawRoadTile(x, y, streetX, streetY);
        } else {
          if (texture && size === tile) streetDetail(ctx, x, y, hash);
          if (!map && hash % 7 < 3 && x + 77 <= world.width && y + 77 <= world.height) {
            buildings.push({ x, y, height: 16 + hash % 35, tone: hash % 3 });
          }
        }
      }
    }
    if (map?.roads) this.drawRoads(map.roads, left, right, top, bottom, size);
    if (map && this.intersectsGround(map.garage, left, right, top, bottom)) {
      const { garage } = map;
      ctx.fillStyle = "#34454c";
      ctx.fillRect(garage.x, garage.y, garage.width, garage.height);
      const floor = this.texture("ember/garage-floor");
      const lit = floor && this.lighting.surface?.floor("garage-floor", floor, garage, brush => garageTracks(brush, map));
      if (floor) ctx.drawImage(lit ?? floor,
        garage.x, garage.y, garage.width, garage.height);
      else this.texturedFloor("garage-floor", garage, size, size);
      if (!lit) garageTracks(ctx, map);
    }
    for (const wall of map?.walls ?? []) {
      if (wall.id !== repairVanId && this.intersectsGround(wall, left - size, right + size, top - size, bottom + size)) {
        buildingBase(ctx, wall);
      }
    }
    for (const lamp of this.lighting.lamps) {
      if (this.lighting.surface?.replaces()) continue;
      const { x, y, radius } = lamp;
      if (x + radius > left && x - radius < right && y + radius > top && y - radius < bottom) drawPool(ctx, lamp);
    }
    ctx.strokeStyle = "#687d82";
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, world.width, world.height);
    ctx.restore();

    if (map) this.drawGroundDetails(camera, map, size, left, right, top, bottom);
    return buildings;
  }

  private drawGroundDetails(camera: Vector, map: DistrictMap, size: number, left: number,
                            right: number, top: number, bottom: number): void {
    const ctx = this.ctx;
    ctx.save();
    // Each transparent strip fits the entire footprint. Its origin is the
    // projected southeast corner, including for the six separate garage walls.
    const curbs = this.texture("ember/curbs");
    if (curbs) {
      const drawCurb = (rect: MapRectangle, row: number) => {
        const tip = this.project(rect.x + rect.width, rect.y + rect.height, camera);
        const x = tip.x - 352, y = tip.y - 244;
        if (x < -704 || y < -384 || x > DESIGN_WIDTH || y > DESIGN_HEIGHT) return;
        const lit = this.lighting.surface?.curb(curbs, rect, row);
        if (lit) ctx.drawImage(lit, x, y);
        else ctx.drawImage(curbs, 0, row * 384, 704, 384, x, y, 704, 384);
      };
      drawCurb(map.garage, 0);
      for (const wall of map.walls) {
        const row = curbRows.get(wall.id);
        if (row !== undefined) drawCurb(wall, row);
      }
    }
    const now = performance.now();
    const sky = this.texture("ember/wet-sky");
    // The puddle art is already in perspective. Project its origin once and
    // keep the reflected light running vertically down the wet street.
    for (const lamp of this.lighting.lamps) {
      if (!lamp.reflection) continue;
      const at = this.project(lamp.pool.x, lamp.pool.y, camera);
      if (at.x < -112 || at.x > DESIGN_WIDTH + 112 || at.y < -130 || at.y > DESIGN_HEIGHT + 40) continue;
      const texture = this.texture("ember/" + lamp.reflection);
      ctx.save();
      const screen = ctx.getTransform();
      this.projectFloor(camera);
      clipLight(ctx, lamp);
      ctx.setTransform(screen);
      ctx.globalAlpha = this.lighting.surface?.replaces() ?
        .32 * Math.sqrt(lamp.power) : lamp.reflection === "wet-sky" ? .4 : .61;
      if (texture) ctx.drawImage(texture, at.x - 96, at.y - 32, 192, 144);
      else {
        const old = this.texture(lamp.reflection);
        if (old) ctx.drawImage(old, at.x - 96, at.y - 16, 192, 96);
      }
      ctx.restore();
    }
    this.clipRain(camera, map.garage);
    if (!this.reduceMotion.matches) {
      for (const lamp of this.lighting.lamps) {
        if (!lamp.reflection) continue;
        const at = this.project(lamp.pool.x, lamp.pool.y, camera);
        if (this.visible(at)) rainRipples(ctx, at, now, Math.floor(lamp.x + lamp.y), lamp.color);
      }
    }
    if (sky) {
      const { garage } = map;
      const at = this.project(garage.x + garage.width + 181, garage.y + garage.height - 111, camera);
      ctx.globalAlpha = .45;
      ctx.drawImage(sky, at.x - 96, at.y - 32);
    }
    // Use the tile hash for the locations, never a random camera offset.
    for (let j = Math.floor(top / size); j * size < bottom; j++) {
      for (let i = Math.floor(left / size); i * size < right; i++) {
        const h = pattern(i, j);
        if (h % 11 !== 2) continue;
        const x = i * size + (h >>> 8) % size, y = j * size + (h >>> 16) % size;
        const at = this.project(x, y, camera);
        if (!this.visible(at)) continue;
        if (sky && h % 3 === 0) {
          const scale = .6 + .2 * (h % 4);
          ctx.globalAlpha = .17 + .04 * (h % 6);
          ctx.drawImage(sky, at.x - 96 * scale, at.y - 32 * scale, 192 * scale, 144 * scale);
        }
        if (!this.reduceMotion.matches) rainRipples(ctx, at, now, h % 1024, "#a1bfe5");
      }
    }
    ctx.restore();
  }

  // The garage has a cutaway ceiling. Subtract its projected volume from
  // both weather passes, including the raised back wall above the floor.
  private clipRain(camera: Vector, garage: MapRectangle): void {
    const [back, right, front, left] = this.footprint(garage, camera);
    const height = this.actors.layout.wall;
    if (right.x < 0 || left.x > DESIGN_WIDTH || front.y < 0 || back.y - height > DESIGN_HEIGHT) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);
    ctx.moveTo(back.x, back.y - height);
    ctx.lineTo(right.x, right.y - height);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(front.x, front.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(left.x, left.y - height);
    ctx.closePath();
    ctx.clip("evenodd");
  }

  private repairVan(wall: MapRectangle, camera: Vector): Scenery | undefined {
    const point = this.project(wall.x + wall.width / 2, wall.y + wall.height / 2, camera);
    const body = this.texture("ember/repair-van");
    if (!body || point.x < -96 || point.x > DESIGN_WIDTH + 96 || point.y < -68 || point.y > DESIGN_HEIGHT + 140) return;
    const { lamps } = this.lighting;
    if (this.van?.lamps !== lamps) this.van = { lamps, material: vanMaterial(body, wall, lamps) };
    const shadow = this.texture("ember/repair-van-shadow");
    if (shadow) this.ctx.drawImage(shadow, point.x - vanAnchor.x, point.y - vanAnchor.y);
    const lit = this.lighting.surface?.van(body, wall);
    const material = lit ? { image: lit, alpha: this.van.material.alpha } : this.van.material;
    return vanScenery(wall, this.footprint(wall, camera), material);
  }

  private intersectsGround(rect: MapRectangle, left: number, right: number, top: number, bottom: number): boolean {
    return rect.x < right && rect.x + rect.width > left && rect.y < bottom && rect.y + rect.height > top;
  }

  private drawRoads(roads: readonly MapRectangle[], left: number, right: number, top: number, bottom: number, size: number): void {
    const ctx = this.ctx;
    for (const road of roads) {
      if (!this.intersectsGround(road, left, right, top, bottom)) continue;
      const x = Math.max(road.x, left);
      const y = Math.max(road.y, top);
      const width = Math.min(road.x + road.width, right) - x;
      const height = Math.min(road.y + road.height, bottom) - y;
      ctx.fillStyle = asphalt[0];
      ctx.fillRect(x, y, width, height);
      const asphaltTexture = this.markings && this.texture("ember/asphalt");
      const span = asphaltTexture ? 384 : size;
      const bounds = { id: road.id, x, y, width, height };
      const paint = (brush: CanvasRenderingContext2D, box: MapRectangle) => this.roadMarkings(brush, road, box, size);
      const included = this.texturedFloor(asphaltTexture ? "ember/asphalt" : "asphalt", bounds, span, span, paint);
      if (!included) paint(ctx, bounds);
    }
  }

  private sidewalk(ctx: CanvasRenderingContext2D, rect: MapRectangle): void {
    for (let y = rect.y; y < rect.y + rect.height; y += tile) {
      for (let x = rect.x; x < rect.x + rect.width; x += tile) {
        const h = pattern(x / tile, y / tile);
        // Most drains already live in the painted curb strips. Reserve a
        // few low-contrast details for the unpainted stretches in between.
        if (h % 23 === 0 && h % 5 !== 1) continue;
        ctx.globalAlpha = h % 23 === 0 ? .38 : .63;
        streetDetail(ctx, x, y, h);
      }
    }
  }

  private roadMarkings(ctx: CanvasRenderingContext2D, road: MapRectangle, box: MapRectangle, size: number): void {
    const { x, y, width, height } = box;
    const horizontal = road.width >= road.height;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.fillStyle = this.markings?.white ?? "#4b6283";
    ctx.globalAlpha = .46;
    if (horizontal) {
      const laneWidth = Math.min(5, road.height * .12);
      ctx.fillRect(x, road.y, width, laneWidth);
      ctx.fillRect(x, road.y + road.height - laneWidth, width, laneWidth);
    } else {
      const laneWidth = Math.min(5, road.width * .12);
      ctx.fillRect(road.x, y, laneWidth, height);
      ctx.fillRect(road.x + road.width - laneWidth, y, laneWidth, height);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.markings?.amber ?? "#dcb673";
    ctx.lineWidth = 3.5;
    ctx.setLineDash([size * .35, size * .65]);
    // Continue the dash pattern from the road's world origin after viewport clipping.
    ctx.lineDashOffset = (horizontal ? x - road.x : y - road.y) % size;
    ctx.beginPath();
    if (horizontal) {
      const middle = road.y + road.height / 2;
      ctx.moveTo(x, middle);
      ctx.lineTo(x + width, middle);
    } else {
      const middle = road.x + road.width / 2;
      ctx.moveTo(middle, y);
      ctx.lineTo(middle, y + height);
    }
    if (road.id !== "loading-link") ctx.stroke();
    roadPaint(ctx, road, this.markings?.white);
    ctx.restore();
  }

  private texture(name: string): HTMLImageElement | undefined {
    const image = this.textures.get(name);
    return image?.naturalWidth ? image : undefined;
  }

  private projectFloor(camera: Vector, height = 0): void {
    const ctx = this.ctx;
    ctx.translate(center.x, center.y - height);
    ctx.transform(FLOOR_X, FLOOR_Y, -FLOOR_X, FLOOR_Y, 0, 0);
    ctx.translate(-camera.x, -camera.y);
  }

  private texturedFloor(name: string, rect: MapRectangle, width: number, height: number,
                        detail?: (ctx: CanvasRenderingContext2D, rect: MapRectangle) => void): boolean {
    const image = this.texture(name);
    if (!image) return false;
    let painted = true;
    const ctx = this.ctx;
    const m = this.lighting.surface && ctx.getTransform();
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    for (let y = Math.floor(rect.y / height) * height; y < rect.y + rect.height; y += height) {
      for (let x = Math.floor(rect.x / width) * width; x < rect.x + rect.width; x += width) {
        if (m) {
          // Use the clipped tile (often just a strip of road) and the true
          // floor transform, including canvas pixel ratio, for culling.
          const left = Math.max(x, rect.x), top = Math.max(y, rect.y);
          const right = Math.min(x + width, rect.x + rect.width);
          const bottom = Math.min(y + height, rect.y + rect.height);
          if (m.a * right + m.c * top + m.e < -1 || m.a * left + m.c * bottom + m.e > ctx.canvas.width + 1 ||
              m.b * right + m.d * bottom + m.f < -1 || m.b * left + m.d * top + m.f > ctx.canvas.height + 1) continue;
        }
        const plate = this.lighting.surface && (name === "ember/asphalt" || name === "ember/pavement")
          ? this.lighting.surface.floor(name.slice(6), image, { id: rect.id, x, y, width, height }, detail) : undefined;
        if (!plate) painted = false;
        ctx.drawImage(plate ?? image, x, y, width + .25, height + .25);
      }
    }
    ctx.restore();
    return painted;
  }

  private facade(
    name: string, start: Vector, end: Vector, height: number, worldLength: number, repeat: boolean,
    ctx: CanvasRenderingContext2D, receiver?: MapRectangle, face?: "east" | "south",
    filter?: (image: HTMLImageElement | HTMLCanvasElement) => HTMLImageElement | HTMLCanvasElement,
  ): boolean {
    const image = this.texture(name);
    if (!image || worldLength <= 0) return false;
    ctx.save();
    if (image.naturalWidth >= 128 && (environment.has(name) || name.startsWith("ember/"))) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
    }
    ctx.transform((end.x - start.x) / worldLength, (end.y - start.y) / worldLength, 0, 1,
      start.x, start.y - height);
    const lit = receiver && face && this.lighting.surface?.wall(name, image, receiver, face, height);
    if (repeat && !lit) {
      for (let offset = 0; offset < worldLength; offset += 96) {
        const width = Math.min(96, worldLength - offset);
        ctx.drawImage(image, 0, 0, image.naturalWidth * width / 96, image.naturalHeight,
          offset, 0, width, height);
      }
    } else {
      const sheet = lit ?? image;
      ctx.drawImage(filter ? filter(sheet) : sheet, 0, 0, worldLength, height);
    }
    if (!lit && receiver && face) {
      // Keep the painted lamp cores. A small bounce on this face only
      // cannot wash over a foreground actor, roof or closed gate.
      ctx.beginPath();
      ctx.rect(0, 0, worldLength, height);
      ctx.clip();
      ctx.globalCompositeOperation = "screen";
      for (const lamp of this.lighting.lamps) {
        if (lamp.owner !== receiver.id || lamp.face !== face) continue;
        const x = face === "south" ? lamp.x - receiver.x : lamp.y - receiver.y;
        const y = height - lamp.height;
        const radius = lamp.radius * .30;
        const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
        halo.addColorStop(0, lamp.color + "29");
        halo.addColorStop(1, lamp.color + "00");
        ctx.fillStyle = halo;
        ctx.globalAlpha = lamp.power;
        ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
      }
    }
    ctx.restore();
    return true;
  }

  private drawRoadTile(x: number, y: number, streetX: boolean, streetY: boolean): void {
    const ctx = this.ctx;
    if (streetX && streetY) {
      ctx.fillStyle = "#687373";
      for (let offset = 20; offset < tile - 16; offset += 11) {
        ctx.fillRect(x + 8, y + offset, 10, 4);
        ctx.fillRect(x + offset, y + 8, 4, 10);
      }
      return;
    }

    ctx.fillStyle = "#40525a";
    if (streetX) {
      ctx.fillRect(x, y, tile, 9);
      ctx.fillRect(x, y + tile - 9, tile, 9);
      ctx.fillStyle = "#8d7d56";
      ctx.fillRect(x + 31, y + tile / 2 - 1, 34, 2);
    } else {
      ctx.fillRect(x, y, 9, tile);
      ctx.fillRect(x + tile - 9, y, 9, tile);
      ctx.fillStyle = "#8d7d56";
      ctx.fillRect(x + tile / 2 - 1, y + 31, 2, 34);
    }
  }

  private anchorActor(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    if (this.actors.version === "v3") return ctx.translate(x, y);
    // Keep the same texel alignment in the direct and wall-masked passes.
    const { a, d } = ctx.getTransform();
    ctx.translate(Math.round(x * a) / a, Math.round(y * d) / d);
  }

  private groundActor(ctx: CanvasRenderingContext2D, width: number, color: string, emphasized: boolean): void {
    ctx.save();
    ctx.scale(this.actorScale, this.actorScale);
    // A short, muted status tick leaves the actual soles and cast shadow clear.
    ctx.globalAlpha *= emphasized ? .64 : .17;
    ctx.lineWidth = emphasized ? 1.65 : 1;
    ctx.strokeStyle = color;
    ctx.beginPath();
    const gap = emphasized ? .22 : .34;
    ctx.ellipse(0, 0, width, 8, 0, gap * Math.PI, (1 - gap) * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  private drawOperator(player: Operator, position: Vector, isSelf: boolean, ctx: CanvasRenderingContext2D, view: ActorView): number {
    ctx.save();
    this.anchorActor(ctx, position.x, position.y);

    if (player.connected === false) ctx.globalAlpha = .57;
    if (player.downed) {
      ctx.strokeStyle = player.targeted ? "#f0c674" : "#ee9f90";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(14, 0, 28, 9, 0, 0, 2 * Math.PI);
      ctx.stroke();
      const downed = player.classId && this.actors.frame(
        player.id, player.classId, performance.now(), "downed", undefined, undefined, this.reduceMotion.matches, this.actorScale,
      );
      if (downed) this.drawFrame(downed, 0, ctx, player, view);
      else {
        ctx.save();
        ctx.rotate(Math.PI / 2);
        if (!this.drawStatic(player.classId, false, 0, ctx)) {
          ctx.fillStyle = "#ee9f90";
          ctx.fillRect(-9, -40, 17, 40);
        }
        ctx.restore();
      }
      ctx.restore();
      return this.actors.version === "v4" ? -33 : -27;
    }

    if (this.actors.version === "v4") {
      if (view.feet) this.groundActor(ctx, 19, player.color, isSelf);
    } else {
      ctx.fillStyle = "#0b121bce";
      ctx.beginPath();
      ctx.ellipse(0, 3, 18, 8, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = player.color;
      ctx.lineWidth = isSelf ? 2.5 : 1.5;
      ctx.stroke();
    }

    const drawn = this.drawActor(player, player.classId, "active", ctx, view);
    if (!drawn) {
      ctx.fillStyle = player.color;
      ctx.fillRect(-9, -12, 18, 19);
      ctx.fillStyle = "#cad4cc";
      ctx.beginPath();
      ctx.arc(0, -22, 7, 0, 2 * Math.PI);
      ctx.fill();
    }

    if (isSelf && this.actors.version !== "v4") {
      quad(ctx, [{ x: -6, y: 25 }, { x: 6, y: 25 }, { x: 0, y: 19 }], player.color);
    }
    const labelY = drawn ? -this.actors.layout.nameY * this.actorScale : -46;

    ctx.restore();
    return labelY;
  }

  // A heading tab belongs to the local health bar. It rotates with the
  // projected world vector, independently of the four animation facings.
  private drawHeading(ctx: CanvasRenderingContext2D, x: number, y: number, facing: Vector): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2((facing.x + facing.y) * FLOOR_Y, (facing.x - facing.y) * FLOOR_X));
    ctx.scale(this.actorScale, this.actorScale);
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.strokeStyle = "#061022";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.fillStyle = "#ffdf87";
    ctx.fill();
    ctx.restore();
  }

  private drawOperatorLabel(player: Operator, position: Vector, y: number, ctx: CanvasRenderingContext2D,
                            offset?: Vector, behindBuilding = false): void {
    ctx.save();
    if (player.connected === false) ctx.globalAlpha = .57;
    const self = player.id === this.frame?.selfId;
    const label = player.label + (player.downed ? " · 倒地" : "") + (behindBuilding ? " · 楼后" : "");
    const left = Math.round(position.x + (player.downed ? 18 : 0) + (offset?.x ?? 0));
    const baseline = Math.round(position.y + y + (offset?.y ?? 0));
    // SpriteDepth omits this callback for actors obscured by a building.
    // A hidden player must not push a sign aside and give away their position.
    this.actorBounds.push(
      { x: left, y: baseline, halfWidth: Math.max(23, Math.min(86, label.length * 8 * this.actorScale)), halfHeight: 15 },
      { x: position.x, y: position.y + y * .36, halfWidth: 29 * this.actorScale, halfHeight: -y * .48 },
    );
    if (offset && (offset.x || offset.y)) {
      ctx.strokeStyle = player.color + "a0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(left, baseline + 8);
      ctx.lineTo(position.x, position.y + y + 13);
      ctx.stroke();
    }
    if (!player.downed && player.hpRatio !== undefined) {
      this.drawHealthBar(left - 20, baseline + 8, 40, player.hpRatio, player.color, ctx);
      if (self && this.actors.version === "v4") {
        // The local pointer belongs to the nameplate, never to a wall face.
        quad(ctx, [{ x: left - 4, y: baseline + 12 }, { x: left + 4, y: baseline + 12 },
          { x: left, y: baseline + 16 }], player.color);
        const direction = player.facing ?? this.frame?.vision?.facing;
        if (behindBuilding && direction) this.drawHeading(ctx, left + 33, baseline + 11, direction);
      }
    }
    ctx.font = (self ? "800 " : "700 ") + Math.round((self ? 16 : 15) * this.actorScale) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#060f25";
    ctx.strokeText(label, left, baseline, 168);
    ctx.fillStyle = player.downed ? "#ff9884" : self ? "#ffdf87" : "#dbeef6";
    ctx.fillText(label, left, baseline, 168);
    ctx.restore();
  }

  private drawActor(
    actor: Vector & { id: string }, skin: string | undefined, pose: "active" | "enemy", ctx: CanvasRenderingContext2D,
    view: ActorView, windup?: number, charge?: number,
  ): boolean {
    if (!skin) return false;
    const { id } = actor;
    const now = performance.now();
    const lastHit = this.effects.find(({ value, created }) => value.hitId === id && now - created < 125);
    const flash = lastHit ? .87 * (1 - (now - lastHit.created) / 125) : 0;
    const aiming = this.aim !== null && id === this.frame?.selfId;
    const frame = this.crowd.get(actor) ??
      this.actors.frame(id, skin, now, pose, windup, charge, this.reduceMotion.matches, this.actorScale, aiming, actor);
    if (frame) {
      this.drawFrame(frame, flash, ctx, actor, view);
      return true;
    }
    const facing = this.actors.facing(id);
    const mirror = pose === "enemy" && this.actors.version === "v3" ? !facing.mirror : facing.mirror;
    return this.drawStatic(skin, mirror, flash, ctx, actor, view);
  }

  private drawFrame(frame: ActorFrame, flash: number, ctx: CanvasRenderingContext2D, at?: Vector, view?: ActorView): void {
    if (at && this.actors.version === "v4" && this.lighting.paint(ctx, at, frame, this.actorScale, flash, view)) return;
    if ("actor" in frame) {
      ctx.save();
      const scale = this.actors.layout.scale * this.actorScale;
      ctx.scale(frame.mirror ? -scale : scale, scale);
      frame.actor.paint(ctx, frame, 0, 0);
      ctx.restore();
      return;
    }
    const { image, row, column, mirror } = frame;
    const { cell: [w, h], anchor: [x, y], scale } = this.actors.layout;
    this.drawSprite(ctx, image, column * w, row * h, w, h, x, y, scale, mirror, flash);
  }

  private drawStatic(id: string | undefined, mirror: boolean, flash: number, ctx: CanvasRenderingContext2D,
                     at?: Vector, view?: ActorView): boolean {
    const image = id ? this.actors.stills.get(id) : undefined;
    if (!image?.naturalWidth) return false;
    if (this.actors.version === "v4") this.drawFrame({ image, column: 0, row: 0, mirror }, flash, ctx, at, view);
    else this.drawSprite(ctx, image, 0, 0, 512, 768, 256, 700, .2, mirror, flash);
    return true;
  }

  private drawSprite(ctx: CanvasRenderingContext2D, image: HTMLImageElement, u: number, v: number,
                     w: number, h: number, x: number, y: number, scale: number, mirror: boolean, flash: number): void {
    ctx.save();
    const density = scale * this.actorScale;
    ctx.scale(mirror ? -density : density, density);
    // Sample the full-resolution artwork when shrinking it. The feet,
    // flashes and depth mask all stay registered to the same world point.
    if (this.actors.version === "v4") {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
    }
    ctx.drawImage(image, u, v, w, h, -x, -y, w, h);
    if (flash > 0) {
      const mask = this.silhouette(image);
      if (mask) {
        ctx.globalAlpha *= flash;
        ctx.drawImage(mask, u, v, w, h, -x, -y, w, h);
      }
    }
    ctx.restore();
  }

  private silhouette(image: HTMLImageElement): HTMLCanvasElement | null {
    const cached = this.silhouettes.get(image);
    if (cached !== undefined) return cached;
    const mask = document.createElement("canvas");
    mask.width = image.naturalWidth;
    mask.height = image.naturalHeight;
    const ctx = mask.getContext("2d");
    if (!ctx) {
      this.silhouettes.set(image, null);
      return null;
    }
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#fff9dc";
    ctx.fillRect(0, 0, mask.width, mask.height);
    this.silhouettes.set(image, mask);
    return mask;
  }

  private footprint(rect: MapRectangle, camera: Vector): Vector[] {
    return [
      this.project(rect.x, rect.y, camera),
      this.project(rect.x + rect.width, rect.y, camera),
      this.project(rect.x + rect.width, rect.y + rect.height, camera),
      this.project(rect.x, rect.y + rect.height, camera),
    ];
  }

  private building(wall: MapRectangle, camera: Vector,
                   height = Math.min(wall.width, wall.height) <= 25 ? this.actors.layout.wall : 118) {
    return this.prism(wall, camera, height, ["#172c37", "#2e4551", "#4a6170"], true);
  }

  private prism(
    rect: MapRectangle, camera: Vector, height: number, colors: readonly [string, string, string],
    textured = false, previewTone?: number,
  ): Scenery | undefined {
    const ground = this.footprint(rect, camera).map((point) => ({ ...point, depth: point.y }));
    const top = ground.map((point) => ({ ...point, y: point.y - height }));
    if (ground[2].y < 0 || top[0].y > DESIGN_HEIGHT ||
        ground[1].x < 0 || ground[3].x > DESIGN_WIDTH) return;

    const east = [top[1], ground[1], ground[2], top[2]];
    const south = [top[2], ground[2], ground[3], top[3]];
    const shop = Object.prototype.hasOwnProperty.call(storefronts, rect.id) ? storefronts[rect.id] : undefined;
    const block = emberBlocks.get(rect.id);
    const side = block ? block + "-east" : rect.id;
    const front = block ? block + "-south" : rect.id;
    const eastArt = rect.height > 25 && this.texture("ember/" + side) ? "ember/" + side : undefined;
    const southArt = rect.width > 25 && this.texture("ember/" + front) ? "ember/" + front : undefined;
    const roof = block && this.texture("ember/" + block + "-roof");
    const faces = [
      surface(east, (ctx) => {
        if (!textured || !this.facade(eastArt ?? "metal-wall", ground[1], ground[2], height, rect.height, !eastArt, ctx, rect, "east")) {
          quad(ctx, east, colors[0]);
        }
      }),
      surface(south, (ctx) => {
        if (!textured || !this.facade(southArt ?? shop ?? "concrete", ground[3], ground[2], height, rect.width, !southArt && !shop, ctx, rect, "south")) {
          quad(ctx, south, colors[1]);
        }
        if (previewTone !== undefined) {
          ctx.fillStyle = previewTone === 0 ? "#767750" : "#3f5660";
          for (const offset of [18, 39, 60]) {
            const x = ground[3].x + offset;
            const y = ground[3].y + offset * FLOOR_Y / FLOOR_X - height * .54;
            ctx.fillRect(x - 3, y - 2, 6, 3);
          }
        }
      }),
      surface(top, (ctx) => {
        if (roof) {
          quad(ctx, top, "#1a2841");
          const lit = this.lighting.surface?.roof(block + "-roof", roof, rect, height);
          ctx.drawImage(lit ?? roof, top[3].x, top[0].y, top[1].x - top[3].x, top[2].y - top[0].y);
          return;
        }
        quad(ctx, top, colors[2]);
        if (textured) {
          // Scenery is drawn once on the main canvas. Sprite masks reuse the
          // same polygon without replaying the roof material.
          ctx.save();
          this.projectFloor(camera, height);
          const metal = this.texture("metal-roof");
          const lit = metal && this.lighting.surface?.roof("metal-roof", metal, rect, height, rooftop);
          if (lit) ctx.drawImage(lit, rect.x, rect.y, rect.width, rect.height);
          else {
            this.texturedFloor("metal-roof", rect, 96, 64);
            rooftop(ctx, rect);
          }
          ctx.restore();
        }
        ctx.strokeStyle = "#7d8c8a";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(top[3].x, top[3].y);
        ctx.lineTo(top[0].x, top[0].y);
        ctx.lineTo(top[1].x, top[1].y);
        ctx.stroke();
      }),
    ];
    // Thin wall caps, lintels, posts and the repair van remain solid.
    faces[2].roof = textured && Math.min(rect.width, rect.height) > 25;
    return { footprint: rect, surfaces: faces };
  }

  private litWall(rect: MapRectangle, camera: Vector, height: number, vision: DistrictVision): Vector[][] {
    const { x, y } = rect;
    const east = x + rect.width;
    const south = y + rect.height;
    const nearEdges: { from: Vector; to: Vector; inward: Vector }[] = [];
    if (camera.x <= x || camera.x >= east) {
      const wallX = camera.x <= x ? x : east;
      nearEdges.push({ from: { x: wallX, y }, to: { x: wallX, y: south }, inward: { x: camera.x <= x ? 4 : -4, y: 0 } });
    }
    if (camera.y <= y || camera.y >= south) {
      const wallY = camera.y <= y ? y : south;
      nearEdges.push({ from: { x, y: wallY }, to: { x: east, y: wallY }, inward: { x: 0, y: camera.y <= y ? 4 : -4 } });
    }
    const raised = (point: Vector): Vector => ({ x: point.x, y: point.y - height });
    return nearEdges.flatMap(({ from, to, inward }) => vision.visibleParts(from, to).flatMap(([a, b]) => {
      const first = this.project(a.x, a.y, camera);
      const last = this.project(b.x, b.y, camera);
      const capStart = this.project(a.x + inward.x, a.y + inward.y, camera);
      const capEnd = this.project(b.x + inward.x, b.y + inward.y, camera);
      return [
        [first, last, raised(last), raised(first)],
        [raised(first), raised(last), raised(capEnd), raised(capStart)],
      ];
    }));
  }

  private drawFog(width: number, height: number, camera: Vector, wallFaces: readonly Vector[][],
                  revealVan?: (mask: CanvasRenderingContext2D) => void): void {
    const mask = this.fog;
    if (!mask) return;
    if (mask.canvas.width !== width) mask.canvas.width = width;
    if (mask.canvas.height !== height) mask.canvas.height = height;
    mask.setTransform(1, 0, 0, 1, 0, 0);
    mask.globalCompositeOperation = "copy";
    mask.fillStyle = "rgba(0,0,0,0.5)";
    mask.fillRect(0, 0, width, height);

    // Erasing the lit ground and wall faces from one mask keeps their overlap
    // from darkening either side of a visible corner.
    mask.globalCompositeOperation = "destination-out";
    mask.setTransform(width / DESIGN_WIDTH, 0, 0, height / DESIGN_HEIGHT, 0, 0);
    const outline = this.vision?.outline;
    if (outline?.length) {
      quad(mask, outline.map(({ x, y }) => this.project(x, y, camera)), "black");
      for (const face of wallFaces) quad(mask, face, "black");
      revealVan?.(mask);
    }
    this.ctx.drawImage(mask.canvas, 0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);
  }

  private gate(name: string, rect: MapRectangle, camera: Vector,
               bodies: readonly WorldSprite[] = [], solid?: readonly Surface[]): Scenery | undefined {
    const texture = this.texture("ember/" + name) ? "ember/" + name : name;
    const image = this.texture(texture);
    if (!image) return;
    const x = rect.x + rect.width / 2;
    const start = this.project(x, rect.y, camera);
    const end = this.project(x, rect.y + rect.height, camera);
    const height = this.actors.layout.gate;
    if (start.x < 0 || end.x > DESIGN_WIDTH || end.y < 0 || start.y - height > DESIGN_HEIGHT) return;
    const closed = name === "west-shutter-closed";
    let opening: OpenGate | undefined;
    if (!closed && this.actors.version === "v4" && texture.startsWith("ember/")) {
      opening = this.openGates.get(texture);
      if (!opening || opening.source !== image) {
        opening = new OpenGate(image, name === "east-passage");
        this.openGates.set(texture, opening);
      }
      opening.begin();
      for (const body of bodies) {
        if (!body.chestHeight) continue;
        opening.add(start, end, height, body.position, this.actorScale, body.local ? undefined : solid);
      }
    }
    const receiver = { ...rect, x, width: 0 };
    let cache: HTMLImageElement | HTMLCanvasElement | undefined;
    const rail = opening && ((sheet: HTMLImageElement | HTMLCanvasElement) => cache ??= opening.image(sheet));
    const draw = (ctx: CanvasRenderingContext2D) => {
      this.facade(texture, start, end, height, rect.height, false, ctx,
        this.lighting.surface ? receiver : undefined, "east", rail);
    };
    const panel = surface([
      { ...start, depth: start.y }, { ...end, depth: end.y },
      { x: end.x, y: end.y - height, depth: end.y }, { x: start.x, y: start.y - height, depth: start.y },
    ], draw, draw, !closed);
    if (!closed) panel.covers = (px, py) => {
      const u = (px - start.x) / (end.x - start.x);
      return opening?.covers(u, 1 + (py - start.y - (end.y - start.y) * u) / height) ?? false;
    };
    return { footprint: { ...rect, x, width: 0 }, surfaces: [panel] };
  }

  private drawDoorMarker(rect: MapRectangle, door: DoorState, camera: Vector): void {
    const point = this.project(rect.x + rect.width / 2, rect.y + rect.height / 2, camera);
    if (this.visible(point)) {
      const at = placeGateLabel(point.x - 51, point.y - this.actors.layout.gate - 18, 54, -1, this.actorBounds);
      this.drawLabel(door.closed ? "卷帘门 · " + door.hitsRemaining : "卷帘门已破开",
        at.x, at.y, door.closed ? "#f4cd87" : "#b3eade");
    }
  }

  private drawThreshold(rect: MapRectangle, outward: -1 | 1, camera: Vector): void {
    const image = this.texture(outward < 0 ? "warm-threshold" : "cyan-threshold");
    if (!image) return;
    const ctx = this.ctx;
    ctx.save();
    this.projectFloor(camera);
    ctx.translate(outward < 0 ? rect.x : rect.x + rect.width, rect.y + rect.height / 2);
    ctx.transform(0, 1, outward, 0, 0, 0);
    ctx.drawImage(image, -52, 0, 104, 64);
    ctx.restore();
  }

  private drawPassageMarker(rect: MapRectangle, camera: Vector): void {
    const point = this.project(rect.x + rect.width / 2, rect.y + rect.height / 2, camera);
    if (!this.visible(point)) return;
    const at = placeGateLabel(point.x + 36, point.y - this.actors.layout.gate - 8, 37, 1, this.actorBounds);
    this.drawLabel("东侧通道", at.x, at.y, "#ffda98");
  }

  private sidePassage(map: DistrictMap): MapRectangle | null {
    if (map.passages) return map.passages.find(({ id }) => id === "garage-east-passage") ?? map.passages[0] ?? null;
    const { garage } = map;
    const east = garage.x + garage.width;
    const edges = map.walls.filter((wall) => wall.x + wall.width === east && wall.x > garage.x &&
      wall.y >= garage.y && wall.y + wall.height <= garage.y + garage.height);
    edges.sort((first, second) => first.y - second.y);
    for (let index = 1; index < edges.length; index++) {
      const before = edges[index - 1];
      const after = edges[index];
      const y = before.y + before.height;
      if (y < after.y) {
        return { id: "side-passage", x: before.x, y, width: before.width, height: after.y - y };
      }
    }
    return null;
  }

  private drawEntry(entry: Entry, camera: Vector): void {
    const { x, y } = this.project(entry.x, entry.y, camera);
    if (this.visible({ x, y })) this.drawLabel(entry.side === "west" ? "西街口" : "东街口", x, y, "#bcc7cd", "entry");
  }

  private drawRadius(at: Vector, radius: number, camera: Vector, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    this.projectFloor(camera);
    ctx.strokeStyle = color + "b0";
    ctx.fillStyle = color + "18";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawSlowRadius(field: SlowField, camera: Vector): void {
    const image = this.supportImages.get("slow_field_range");
    const art = this.supportArt?.fx.slow_field_range;
    if (!image || !art) {
      this.drawRadius(field, field.radius, camera, "#8ddfcf");
      return;
    }
    const ctx = this.ctx;
    const scale = field.radius / art.radiusPx;
    ctx.save();
    this.projectFloor(camera);
    ctx.drawImage(image, field.x - art.anchor[0] * scale, field.y - art.anchor[1] * scale,
      art.size[0] * scale, art.size[1] * scale);
    ctx.restore();
  }

  private drawSupportBox(object: SupportObject, point: Vector, ctx: CanvasRenderingContext2D): void {
    const art = this.supportArt?.objects[object.kind];
    const image = this.supportImages.get(object.kind);
    if (art && image) {
      const id = object.kind === "ammo_crate" ? "commander-ammo" : "commander-supplies";
      this.drawArtCell(this.lighting.surface?.prop(id, image, object) ?? image, art, art.states[object.state], point, ctx);
    } else {
      ctx.fillStyle = object.state === "claimed" ? "#657876" :
        object.kind === "ammo_crate" ? "#b7894b" : "#8093c8";
      ctx.fillRect(point.x - 13, point.y - 20, 26, 20);
    }
  }

  private drawSlowDevice(at: Vector, point: Vector, ctx: CanvasRenderingContext2D): void {
    const art = this.supportArt?.objects.slow_field;
    const image = this.supportImages.get("slow_field");
    if (art && image) this.drawArtCell(this.lighting.surface?.prop("engineer-device", image, at) ?? image,
      art, art.states.available, point, ctx);
    else {
      ctx.fillStyle = "#86d4cd";
      ctx.fillRect(point.x - 10, point.y - 13, 20, 13);
    }
  }

  private drawArtCell(
    image: CanvasImageSource, art: ArtStrip, column: number, point: Vector, ctx = this.ctx,
  ): void {
    const [width, height] = art.cell;
    const [anchorX, anchorY] = art.anchor;
    ctx.drawImage(image, column * width, 0, width, height,
      point.x - anchorX, point.y - anchorY, width, height);
  }

  private drawSearchRange(supply: SupplyState, camera: Vector): void {
    const range = this.frame?.searchRules?.[supply.supplyId]?.range;
    if (!range || supply.active === false || (supply.remainingMs > 0 && !supply.voucherAvailable) ||
        Math.hypot(supply.x - camera.x, supply.y - camera.y) > range * 1.9) return;
    if (supply.voucherAvailable) {
      this.drawRadius(supply, range, camera, "#a9bdf5");
      return;
    }
    const selected = this.frame?.interactionTarget === supply.supplyId;
    const ctx = this.ctx;
    ctx.save();
    this.projectFloor(camera);
    ctx.strokeStyle = selected ? "#e6c286c7" : "#bccaad79";
    ctx.fillStyle = selected ? "#e6c28617" : "#bccaad0b";
    ctx.lineWidth = 1.8;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.arc(supply.x, supply.y, range, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawSearchIcon(column: number, x: number, y: number): void {
    if (this.searchAtlas.naturalWidth !== 192) return;
    this.ctx.drawImage(this.searchAtlas, column * 32, 0, 32, 32, x - 10, y - 10, 20, 20);
  }

  private drawEnemyWarning(enemy: DistrictEnemy, camera: Vector): void {
    const action = enemy.action;
    if (!action) return;
    const ctx = this.ctx;
    const { from, to, radius } = action;
    if (action.kind === "charge" && from && to && radius) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      if (!length) return;
      const nx = -dy * radius / length;
      const ny = dx * radius / length;
      const corners = [
        this.project(from.x + nx, from.y + ny, camera), this.project(to.x + nx, to.y + ny, camera),
        this.project(to.x - nx, to.y - ny, camera), this.project(from.x - nx, from.y - ny, camera),
      ];
      const active = action.phase === "active";
      ctx.save();
      quad(ctx, corners, active ? "#ed8f4e40" : "#e9753754");
      ctx.strokeStyle = active ? "#ffca91bd" : "#ffe4a9f4";
      ctx.lineWidth = active ? 2 : 3;
      ctx.setLineDash(active ? [] : [13, 6]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
      const start = this.project(from.x, from.y, camera);
      const end = this.project(to.x, to.y, camera);
      ctx.translate(end.x, end.y);
      ctx.rotate(Math.atan2(end.y - start.y, end.x - start.x));
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-15, -9);
      ctx.lineTo(0, 0);
      ctx.lineTo(-15, 9);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (action.kind !== "heavy") return;
    const door = action.doorId ? this.frame?.map?.door : undefined;
    if (door) {
      quad(ctx, this.footprint(door, camera), "#fd886b95");
      return;
    }
    const target = this.frame?.players.find((player) => player.id === action.targetPlayerId);
    if (!target) return;
    const point = this.project(target.x, target.y, camera);
    ctx.save();
    ctx.strokeStyle = "#f79a81";
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.ellipse(point.x, point.y, 30, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSupplyCrate(supply: SupplyState, { x, y }: Vector, ctx: CanvasRenderingContext2D): void {
    const id = supply.kind === "medical" ? "medical-crate" : "ammo-crate";
    const image = this.texture(id);
    ctx.save();
    if (supply.active === false) ctx.globalAlpha = .44;
    else if (supply.remainingMs > 0) ctx.globalAlpha = supply.voucherAvailable ? .82 : .54;
    if (image) ctx.drawImage(this.lighting.surface?.prop(id, image, supply) ?? image, x - 16, y - 26, 32, 32);
    else {
      ctx.fillStyle = supply.kind === "medical" ? "#60a18b" : "#ad8848";
      ctx.fillRect(x - 11, y - 17, 22, 17);
    }
    ctx.restore();
  }

  private drawSupplyMarker(supply: SupplyState, camera: Vector, selected: boolean): void {
    const { x, y } = this.project(supply.x, supply.y, camera);
    if (!this.visible({ x, y })) return;
    if (supply.active === false) {
      this.drawLabel("弹药已换点", x, y - 30, "#a5b2bc");
      return;
    }
    const ctx = this.ctx;
    const medical = supply.kind === "medical";
    const ready = supply.remainingMs === 0;
    const color = ready ? (medical ? "#92dfc1" : "#f0c674") : supply.voucherAvailable ? "#bdceff" : "#a5b2bc";
    if (selected) {
      ctx.strokeStyle = "#fff0c2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 17, 7, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }
    const search = this.frame?.searches?.filter((entry) => entry.supplyId === supply.supplyId)
      .sort((left, right) => right.elapsedMs - left.elapsedMs)[0];
    if ((ready || supply.voucherAvailable) && this.frame?.searchRules?.[supply.supplyId]) {
      this.drawSearchIcon(search ? 1 : 0, x + 26, y - 13);
    }
    if (search) {
      ctx.strokeStyle = search.useVoucher ? "#a9bdf5" : "#f0c674";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const fraction = Math.min(1, search.elapsedMs / search.requiredMs);
      ctx.ellipse(x, y + 1, 24, 10, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction);
      ctx.stroke();
    }
    const label = medical ? "＋ 医疗" : "弹药";
    const time = Math.ceil(supply.remainingMs / 1000) + "s";
    this.drawLabel(ready ? label : label + " · " + (supply.voucherAvailable ? "可用券 · " : "") + time, x, y - 30, color);
  }

  private drawAmmoWaypoint(waypoint: AmmoWaypoint, camera: Vector): void {
    const projected = this.project(waypoint.x, waypoint.y, camera);
    const dx = projected.x - center.x;
    const dy = projected.y - center.y;
    const scale = Math.min(1, (center.x - 108) / Math.abs(dx), (center.y - 130) / Math.abs(dy));
    const x = center.x + dx * scale;
    const y = center.y + dy * scale;
    const direction = scale === 1 ? Math.PI / 2 : Math.atan2(dy, dx);
    this.drawLabel(waypoint.side === "east" ? "东侧弹药路标" : "西侧弹药路标", x, y - 17, "#f0c674", direction);
  }

  private drawEnemy(
    enemy: DistrictEnemy, { x, y }: Vector, showName: boolean, ctx: CanvasRenderingContext2D, view: ActorView,
  ): void {
    ctx.save();
    this.anchorActor(ctx, x, y);
    const speciesColor = enemyColors[enemy.kindId] ?? "#7b8870";
    const marker = enemy.marked ? "#f0c674" : enemy.slowed ? "#8bd7ca" : speciesColor;
    if (this.actors.version === "v4") {
      if (view.feet) this.groundActor(ctx, enemy.kindId === "zombie_brute" ? 25 : 19, marker, enemy.marked || enemy.slowed);
    } else {
      ctx.fillStyle = "#101619df";
      ctx.beginPath();
      ctx.ellipse(0, 7, 22, 10, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = marker;
      ctx.stroke();
    }
    // Dormant enemies use the subdued health bar below. Their bodies
    // stay opaque over bright road paint, just like pursuing enemies.

    const drawn = this.drawActor(enemy, enemy.kindId, "enemy", ctx, view, enemy.windupProgress, enemy.chargeProgress);
    if (!drawn) {
      ctx.fillStyle = "#557161";
      ctx.fillRect(-9, -20, 18, 23);
      ctx.fillStyle = "#abb895";
      ctx.beginPath();
      ctx.arc(0, -25, 6, 0, 2 * Math.PI);
      ctx.fill();
    }
    if (enemy.windupProgress !== undefined) {
      const reach = 1 - enemy.windupProgress * .4;
      ctx.strokeStyle = enemy.action?.kind === "charge" ? "#f7bd70" : "#ff987d";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 7, 34 * reach, 18 * reach, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }

    const { enemyY, bruteY } = this.actors.layout;
    const labelY = drawn ? -(enemy.kindId === "zombie_brute" ? bruteY : enemyY) * this.actorScale : -46;
    if (view.chest) {
      this.actorBounds.push({
        x, y: y + labelY * .45, halfWidth: 30 * this.actorScale, halfHeight: -labelY * .55,
      });
      this.drawHealthBar(-18, labelY + 8, 36, enemy.hp / enemy.maxHp, enemy.state === "dormant" ? "#a3a68a" : "#db9478", ctx);
    }
    if (enemy.marked) {
      ctx.strokeStyle = "#f0c674";
      ctx.lineWidth = 2;
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(20 * x, -24 + y * 19);
          ctx.lineTo(26 * x, -24 + y * 19);
          ctx.lineTo(26 * x, -24 + y * 13);
          ctx.stroke();
        }
      }
    }
    if (enemy.slowed) {
      ctx.strokeStyle = "#8bd7ca";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(19, -5);
      ctx.lineTo(25, 1);
      ctx.lineTo(31, -5);
      ctx.moveTo(19, 0);
      ctx.lineTo(25, 6);
      ctx.lineTo(31, 0);
      ctx.stroke();
    }
    const action = enemy.action;
    const warning = action?.kind === "charge" ? (action.phase === "windup" ? "冲锋预警" : "冲锋")
      : action?.kind === "heavy" ? "重击蓄势" : "";
    if (warning || (showName && enemy.windupProgress !== undefined)) {
      const label = warning || enemy.name + " · 蓄势";
      this.paintLabel(label, 0, labelY - 4, "#f4cd87", ctx);
      const id = action?.skillId ?? enemy.swing?.skillId;
      const column = id && this.skills?.art.icons[id];
      if (this.skills && typeof column === "number") {
        const { image, art } = this.skills;
        const [w, h] = art.cell;
        const left = -Math.min(ctx.measureText(label).width, 248) / 2 - 29;
        ctx.fillStyle = "#0c172ce8";
        ctx.fillRect(left, labelY - 20, 22, 22);
        ctx.drawImage(image, column * w, 0, w, h, left + 2, labelY - 18, 18, 18);
      }
    }
    ctx.restore();
  }

  private drawHealthBar(x: number, y: number, width: number, ratio: number, color: string, ctx: CanvasRenderingContext2D): void {
    const pixels = Math.round(width * Math.max(0, Math.min(ratio, 1)));
    ctx.fillStyle = "#081027";
    ctx.fillRect(x - 1, y - 1, width + 2, 6);
    ctx.fillStyle = "#47263c";
    ctx.fillRect(x, y, width, 4);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, pixels, 4);
    ctx.fillStyle = "#ffffff47";
    ctx.fillRect(x, y, pixels, 1);
  }

  private drawLabel(text: string, x: number, y: number, color: string, route?: number | "entry"): void {
    const ctx = this.ctx;
    const width = this.labelWidth(text, ctx);
    // A street caption or displaced ammo pointer can sit over a moving
    // character. Only visible actors and nameplates reserve space here.
    const bounds = route === undefined ? this.hudBounds : this.hudBounds.concat(this.actorBounds);
    const at = placeMapLabel(x, y, width / 2 + 7, bounds, typeof route === "number");
    if (!at) return;
    if (typeof route === "number") {
      ctx.save();
      ctx.translate(at.x, at.y + 17);
      ctx.rotate(route);
      quad(ctx, [{ x: 11, y: 0 }, { x: -5, y: 7 }, { x: -2, y: 0 }, { x: -5, y: -7 }], color);
      ctx.restore();
    }
    this.paintLabel(text, at.x, at.y, color, ctx, width);
  }

  private labelWidth(text: string, ctx: CanvasRenderingContext2D): number {
    ctx.font = "700 15px system-ui, sans-serif";
    return Math.min(ctx.measureText(text).width, 248);
  }

  private paintLabel(text: string, x: number, y: number, color: string, ctx: CanvasRenderingContext2D,
                     width = this.labelWidth(text, ctx)): void {
    ctx.textAlign = "center";
    ctx.fillStyle = "#0c172ce8";
    ctx.fillRect(x - width / 2 - 7, y - 16, width + 14, 22);
    ctx.fillStyle = color;
    ctx.fillRect(x - width / 2 - 7, y - 16, 2, 22);
    ctx.fillText(text, x, y, 248);
  }

  private drawAim(aim: Vector, camera: Vector): void {
    const at = { x: camera.x + aim.x * 104, y: camera.y + aim.y * 104 };
    if (!this.sees(at)) return;
    const target = this.project(at.x, at.y, camera);
    const ctx = this.ctx;
    const angle = Math.atan2(target.y - center.y, target.x - center.x);
    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.rotate(angle);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#f4d48cae";
    ctx.beginPath();
    ctx.moveTo(-7, -8);
    ctx.lineTo(5, 0);
    ctx.lineTo(-7, 8);
    ctx.stroke();
    ctx.restore();
  }

  private drawEffects(camera: Vector): void {
    const now = performance.now();
    this.effects = this.effects.filter(({ value, created }) => {
      const duration = value.searchComplete ? 1050 : value.defeatedEnemy ? 680 :
        value.text ? 540 : value.impact === "revive" ? 220 :
        value.impact === "supply" ? 180 : value.impact === "door" ? 140 :
        value.cue?.kind === "swipe" || value.cue?.kind === "support" ? 320 : 110;
      return now - created < duration;
    });
    const ctx = this.ctx;
    for (const { value, created } of this.effects) {
      if (!this.sees(value.at)) continue;
      const at = this.project(value.at.x, value.at.y, camera);
      const age = now - created;
      ctx.save();
      if (value.from && age < 110) this.drawShot(value, camera, at, age);
      if (!this.visible(at)) {
        ctx.restore();
        continue;
      }

      if (value.cue?.kind === "swipe" && age < 160) {
        const image = this.actors.fx("claw-swipe");
        if (image) {
          this.drawFx(image, age < 60 ? 0 : 1, 64, 48, 12, 24,
            { x: at.x, y: at.y - 18 }, this.actors.swipeAngle(value.cue.actorId));
        }
      }
      if (value.supportRadius && age < 315) {
        ctx.save();
        this.clipVision(camera);
        ctx.globalAlpha = 1 - age / 315;
        this.drawRadius(value.at, value.supportRadius, camera, value.color);
        ctx.restore();
      }
      if (value.heal && age < 360) {
        const art = this.supportArt?.fx.heal;
        const image = this.supportImages.get("heal");
        if (art && image) this.drawArtCell(image, art, art.frames[Math.floor(age / 120)], at);
        else this.drawRadius(value.at, 27, camera, value.color);
      }
      if ((value.hitId || value.blocked || value.impact === "door") && age < 140) this.drawImpact(at, age);
      if (value.searchComplete) this.drawSearchIcon(2, at.x + 26, at.y - 13);
      if ((value.impact === "revive" && age < 220) || (value.impact === "supply" && age < 180)) {
        const progress = age / (value.impact === "revive" ? 220 : 180);
        ctx.strokeStyle = value.color;
        ctx.globalAlpha = 1 - progress;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(at.x, at.y, 15 + progress * 17, 7 + progress * 8, 0, 0, 2 * Math.PI);
        ctx.stroke();
      }
      if (value.text) {
        const progress = age / 540;
        const offset = at.x < center.x ? -26 : 26;
        const x = at.x + offset;
        const y = at.y - (this.actors.version === "v4" ? 73 : 39) - progress * 25;
        ctx.globalAlpha = 1 - progress * .85;
        ctx.font = "700 21px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#101821";
        ctx.strokeText(value.text, x, y, 170);
        ctx.fillStyle = value.color;
        ctx.fillText(value.text, x, y, 170);
        if (value.bonusDamage) {
          const bonus = "附伤 +" + value.bonusDamage;
          ctx.font = "700 16px system-ui, sans-serif";
          const bonusX = x + Math.sign(offset) * 11;
          ctx.strokeText(bonus, bonusX, y - 20, 130);
          ctx.fillStyle = "#ffe39a";
          ctx.fillText(bonus, bonusX, y - 20, 130);
        }
      }
      ctx.restore();
    }
  }

  private muzzleOffset(shooter: Operator): Vector | undefined {
    const facing = this.actors.fireFacing(shooter.id);
    const anchor = shooter.classId && facing && this.actors.muzzle(shooter.classId, facing.back);
    if (!anchor || !facing) return;
    return { x: anchor.x * (facing.mirror ? -1 : 1) * this.actorScale, y: anchor.y * this.actorScale };
  }

  private drawShot(effect: SceneEffect, camera: Vector, at: Vector, age: number): void {
    const ctx = this.ctx;
    const shooter = this.frame?.players.find(({ id }) => id === effect.cue?.actorId);
    // Keep the flash on the displayed pose, without moving the confirmed hit.
    const from = this.actors.version === "v4" && shooter ? shooter : effect.from;
    if (!from || !this.effectIsVisible({ ...effect, from })) return;
    const origin = this.project(from.x, from.y, camera);
    const facing = shooter ? this.actors.fireFacing(shooter.id) : undefined;
    const anchor = shooter && this.muzzleOffset(shooter);
    const muzzle = anchor
      ? { x: origin.x + anchor.x, y: origin.y + anchor.y }
      : { x: origin.x, y: origin.y - 16 };
    const ray = { x: at.x - origin.x, y: at.y - origin.y };
    const rayLength = Math.hypot(ray.x, ray.y);
    const angle = rayLength > .1 ? Math.atan2(ray.y, ray.x) : facing?.angle ?? 0;
    const flash = this.actors.fx("muzzle-flash");
    if (flash && age < 80) this.drawFx(flash, age < 35 ? 0 : 1, 32, 24, 4, 12, muzzle, angle);
    if (rayLength > .1 && (at.x - muzzle.x) * ray.x + (at.y - muzzle.y) * ray.y > 0) {
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = .89 * (1 - age / 110);
      ctx.beginPath();
      ctx.moveTo(muzzle.x, muzzle.y);
      ctx.lineTo(at.x, at.y - 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawFx(
    image: HTMLImageElement, column: number, width: number, height: number, anchorX: number, anchorY: number,
    point: Vector, angle: number,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    ctx.drawImage(image, column * width, 0, width, height, -anchorX, -anchorY, width, height);
    ctx.restore();
  }

  private drawImpact({ x, y }: Vector, age: number): void {
    const ctx = this.ctx;
    const strength = 1 - age / 140;
    const glow = ctx.createRadialGradient(x, y - 14, 0, x, y - 14, 17);
    glow.addColorStop(0, "#fff4c299");
    glow.addColorStop(1, "#fbb86600");
    ctx.globalAlpha = strength * .8;
    ctx.fillStyle = glow;
    ctx.fillRect(x - 17, y - 31, 34, 34);
    const spread = 6 + (1 - strength) * 16;
    ctx.globalAlpha = strength;
    ctx.fillStyle = "#ffdc74";
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3 + .3;
      ctx.fillRect(Math.round(x + Math.cos(angle) * spread), Math.round(y - 14 + Math.sin(angle) * spread),
        i % 2 ? 2 : 4, i % 2 ? 4 : 2);
    }
  }

}
