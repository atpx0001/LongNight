import { FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { SceneEffect, SceneFrame } from "./scene.js";
import { loadArtImage } from "./support-art.js";
import { actorLayout, readActors, spineActorIds, type ActorIndex, type ActorVersion } from "./actor-art.js";
import type { ActorAction, SpineActor, SpineFrame } from "./spine-actor.js";

export interface AnimationCue {
  kind: "fire" | "swipe" | "interrupt" | "support";
  actorId: string;
}

interface Facing {
  back: boolean;
  mirror: boolean;
  angle: number;
}

interface ActionFrame {
  at: number;
  facing: Facing;
}

interface ActorTrack {
  position: Vector;
  elapsed: number;
  moving: boolean;
  stride: number;
  sampledAt: number;
  speed: number;
  transitionAt: number;
  moveFrom: number;
  seed: number;
  actionMs?: number;
  facing: Facing;
  windupEnd?: number;
  windupFacing?: Facing;
  fire?: ActionFrame;
  support?: ActionFrame;
  swipe?: ActionFrame;
  hitAt?: number;
  downedAt?: number;
  spine?: SpineFrame;
}

export interface SpriteFrame {
  image: HTMLImageElement;
  column: number;
  row: number;
  mirror: boolean;
  motion?: {
    skin: string;
    action: string;
    phase: number;  // Normalized action time, including between network snapshots.
    stride: number; // One cycle covers both feet.
    move: number;
    time: number;
    seed: number;
  };
}

export type ActorFrame = SpriteFrame | SpineFrame;

const settled: Facing = { back: false, mirror: false, angle: Math.PI };
const timings: Readonly<Record<string, readonly [number, number]>> = {
  assault: [50, 50],
  sniper: [60, 80],
  gunner: [40, 60],
  medic: [48, 58],
  engineer: [40, 52],
  commander: [53, 58],
};
const runner = "zombie_runner";
const brute = "zombie_brute";
const strideTransition = 115;

export function strideDuration(skin: string): number {
  return skin === brute ? 980 : skin === "zombie_common" ? 600 : 400;
}

// The preview can slow down a clip but should change the artwork on the same beats.
export function poseColumn(action: string, phase: number, columns: number): number {
  if (action === "windup") return phase < .35 ? 0 : 1;
  if (action === "swipe") return phase < .375 ? 0 : 1;
  return Math.min(columns - 1, Math.floor(phase * columns));
}

function variation(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x9e3779b1);
  return (hash >>> 0) / 4294967296;
}

function movement(track: ActorTrack, now: number): number {
  const t = Math.min(1, Math.max(0, (now - track.transitionAt) / strideTransition));
  return track.moveFrom + (Number(track.moving) - track.moveFrom) * t * t * (3 - 2 * t);
}

// Integral of the same speed curve, in milliseconds of a full-speed stride.
function rampDistance(age: number): number {
  const t = Math.min(1, Math.max(0, age / strideTransition));
  return strideTransition * t * t * t * (1 - .5 * t) + Math.max(0, age - strideTransition);
}

// Between two updates advance only the pose. Never predict collision or visibility.
function strideClock(track: ActorTrack, now: number): number {
  const dt = Math.min(200, Math.max(0, now - track.sampledAt));
  const age = track.sampledAt - track.transitionAt;
  const ramp = rampDistance(age + dt) - rampDistance(age);
  return track.stride + track.speed * (track.moveFrom * dt + (Number(track.moving) - track.moveFrom) * ramp);
}

function fireTiming(skin: string): readonly [number, number] {
  return Object.prototype.hasOwnProperty.call(timings, skin) ? timings[skin] : timings.assault;
}

function steppedPhase(action: ActorAction, column: number, skin: string): number {
  if (action === "idle") return 0;
  if (action === "downed") return 1;
  if (action === "windup") return column * .35;
  if (action === "swipe") return column * .375;
  if (action === "hit") return column / 2;
  if (action === "support") return column / 3;
  if (action === "fire") {
    const [first, second] = fireTiming(skin);
    return column * first / (first + second);
  }
  return column / 4;
}

function look(from: Vector, to: Vector, previous: Facing): Facing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const x = (dx - dy) * FLOOR_X;
  const y = (dx + dy) * FLOOR_Y;
  if (Math.hypot(x, y) < .1) return previous;

  return {
    back: y < -.05,
    mirror: Math.abs(x) > .05 ? x > 0 : previous.mirror,
    angle: Math.atan2(y, x),
  };
}

export class ActorAnimations {
  private readonly tracks = new Map<string, ActorTrack>();
  private readonly sheets = new Map<string, HTMLImageElement>();
  private readonly spines = new Map<string, SpineActor>();

  readonly stills = new Map<string, HTMLImageElement>();
  readonly layout;
  readonly ready: Promise<void>;
  private index?: ActorIndex;

  constructor(onLoad: () => void, readonly version: ActorVersion) {
    this.layout = actorLayout[version];
    const [w, h] = this.layout.cell;
    const load = (key: string, path: string, size: [number, number], pack = version, target = this.sheets) => {
      loadArtImage({ path, size }, image => {
        target.set(key, image);
        onLoad();
      }, pack);
    };
    load("muzzle-flash", "fx/muzzle-flash.png", [64, 24], "v3");
    load("claw-swipe", "fx/claw-swipe.png", [128, 48], "v3");
    const indexReady = readActors(version).then(index => {
      if (!index) return;
      this.index = index;
      if (version !== "v3") return;
      for (const [id, actor] of Object.entries(index.actors)) {
        load(id, actor.static, [512, 768], version, this.stills);
        for (const [name, action] of Object.entries(actor.actions)) {
          load(id + "-" + name, action.path, [action.cols * w, action.rows * h]);
        }
      }
    }).catch(() => { /* The scene can still draw its fallback silhouettes. */ });
    this.ready = version === "v4" ? Promise.all([indexReady, this.loadSpines(onLoad)]).then(() => undefined) : indexReady;
  }

  private async loadSpines(onLoad: () => void): Promise<void> {
    const runtime = await import("./spine-actor.js").catch(() => undefined);
    await Promise.all(spineActorIds.map(async id => {
      const actor = await runtime?.loadSpineActor(id).catch(() => undefined);
      if (actor) {
        this.spines.set(id, actor);
        onLoad();
      } else {
        loadArtImage({ path: "sprites/" + id + ".png", size: this.layout.cell }, image => {
          this.stills.set(id, image);
          onLoad();
        }, "v4");
      }
    }));
  }

  sheet(skin: string, action: string): HTMLImageElement | undefined {
    return this.sheets.get(skin + "-" + action);
  }

  spineFrame(skin: string, action: ActorAction, back: boolean, mirror = false): SpineFrame | null {
    const actor = this.spines.get(skin);
    const clip = actor?.clip(action, back);
    return actor && clip ? { actor, clip, phase: 0, mirror } : null;
  }

  muzzle(skin: string, back: boolean): Vector | undefined {
    const at = this.index?.muzzle?.[skin]?.[back ? "BL" : "FL"];
    if (!at) return;
    const { anchor, scale } = this.layout;
    return { x: (at[0] - anchor[0]) * scale, y: (at[1] - anchor[1]) * scale };
  }

  fx(name: "muzzle-flash" | "claw-swipe"): HTMLImageElement | undefined {
    return this.sheets.get(name);
  }

  observe(frame: SceneFrame | null, effects: readonly SceneEffect[], now: number): void {
    if (!frame) {
      this.tracks.clear();
      return;
    }

    const elapsed = frame.elapsedMs ?? now;
    const current = new Set<string>();
    for (const player of frame.players) {
      const track = this.advance(player.id, player, elapsed, now, 1);
      current.add(player.id);
      if (player.facing) {
        track.facing = look(player, { x: player.x + player.facing.x, y: player.y + player.facing.y }, track.facing);
      }
      if (player.downed) {
        track.downedAt ??= now;
        track.moving = false;
        track.moveFrom = 0;
        track.fire = track.support = undefined;
      } else track.downedAt = undefined;
    }
    for (const enemy of frame.enemies ?? []) {
      const track = this.advance(enemy.id, enemy, elapsed, now, enemy.slowMultiplier);
      track.actionMs = enemy.action ? enemy.action.endsAtMs - enemy.action.startedAtMs
        : enemy.swing?.startedAtMs !== undefined ? enemy.swing.resolvesAtMs - enemy.swing.startedAtMs : undefined;
      current.add(enemy.id);
      const charge = enemy.action?.kind === "charge" ? enemy.action : null;
      if (charge?.from && charge.to) {
        track.facing = look(charge.from, charge.to, track.facing);
        track.windupFacing = track.facing;
      } else if (enemy.swing) {
        if (track.windupEnd !== enemy.swing.resolvesAtMs) {
          const door = enemy.swing.doorId ? frame.map?.door : undefined;
          const target = door
            ? { x: door.x + door.width / 2, y: door.y + door.height / 2 }
            : frame.players.find(({ id }) => id === enemy.swing?.targetPlayerId);
          track.windupFacing = target ? look(enemy, target, track.facing) : track.facing;
          track.windupEnd = enemy.swing.resolvesAtMs;
          track.swipe = undefined;
        }
        track.facing = track.windupFacing ?? track.facing;
      } else if (!track.moving) {
        const target = frame.players.find(({ id }) => id === enemy.targetPlayerId);
        if (target) track.facing = look(enemy, target, track.facing);
      }
    }

    for (const effect of effects) {
      if (effect.hitId) {
        const hit = this.tracks.get(effect.hitId);
        if (hit) hit.hitAt = now;
      }
      if (effect.defeatedEnemy && this.tracks.has(effect.defeatedEnemy.id)) {
        current.add(effect.defeatedEnemy.id);
      }
      const cue = effect.cue;
      const track = cue && this.tracks.get(cue.actorId);
      if (!cue || !track) continue;
      if (cue.kind === "fire" && effect.from) {
        track.facing = look(effect.from, effect.at, track.facing);
        track.fire = { at: now, facing: track.facing };
      } else if (cue.kind === "support") {
        track.support = { at: now, facing: look(track.position, effect.at, track.facing) };
      } else if (cue.kind === "swipe") {
        track.swipe = { at: now, facing: track.windupFacing ?? track.facing };
      } else if (cue.kind === "interrupt") {
        track.swipe = undefined;
        track.windupEnd = undefined;
        track.windupFacing = undefined;
      }
    }

    for (const id of this.tracks.keys()) {
      if (!current.has(id)) this.tracks.delete(id);
    }
  }

  private advance(id: string, position: Vector, elapsed: number, now: number, speedRatio: number): ActorTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = {
        position: { ...position }, elapsed, moving: false, stride: 0, facing: settled,
        sampledAt: now, speed: speedRatio, transitionAt: now, moveFrom: 0, seed: variation(id),
      };
      this.tracks.set(id, track);
      return track;
    }

    if (elapsed > track.elapsed) {
      const distance = Math.hypot(position.x - track.position.x, position.y - track.position.y);
      const moving = distance > .1;
      if (moving) track.facing = look(track.position, position, track.facing);
      if (this.version === "v4") {
        track.stride = strideClock(track, now);
        if (track.moving !== moving) {
          track.moveFrom = movement(track, now);
          track.transitionAt = now;
        }
      } else if (moving) {
        track.stride = track.moving ? track.stride + (elapsed - track.elapsed) * speedRatio : 0;
      }
      track.sampledAt = now;
      track.speed = speedRatio;
      track.moving = moving;
      track.position = { x: position.x, y: position.y };
      track.elapsed = elapsed;
    }
    return track;
  }

  frame(
    id: string, skin: string, now: number, pose: "active" | "downed" | "enemy",
    windupProgress?: number, chargeProgress?: number, reducedMotion = false,
  ): ActorFrame | null {
    const track = this.tracks.get(id);
    if (!track) return null;
    let action: ActorAction = "walk";
    let facing = track.facing;
    const spine = this.version === "v4";
    const cycle = strideDuration(skin);
    const stride = ((spine ? strideClock(track, now) : track.stride) % cycle) / cycle;
    const move = spine ? movement(track, now) : Number(track.moving);
    let column = track.moving || move > 0 ? Math.floor(stride * 4) : 0;
    let phase = stride;
    if (pose === "downed") {
      action = "downed";
      column = 0;
    } else if (pose === "enemy") {
      const swipeAge = track.swipe ? now - track.swipe.at : Number.POSITIVE_INFINITY;
      const hitAge = track.hitAt === undefined ? Number.POSITIVE_INFINITY : now - track.hitAt;
      const lead = spine && track.actionMs && track.actionMs > 0
        ? Math.min(200, Math.max(0, now - track.sampledAt)) / track.actionMs : 0;
      if (chargeProgress !== undefined) {
        action = "charge";
        phase = Math.min(1, chargeProgress + lead);
        column = poseColumn(action, phase, 4);
      } else if (windupProgress !== undefined) {
        action = "windup";
        phase = Math.min(1, windupProgress + lead);
        column = poseColumn(action, phase, 2);
      } else if (track.swipe && swipeAge < (skin === brute ? 320 : 160) && skin !== runner) {
        action = skin === brute ? "slam" : "swipe";
        phase = swipeAge / (skin === brute ? 320 : 160);
        column = poseColumn(action, phase, skin === brute ? 4 : 2);
        facing = track.swipe.facing;
      } else if (hitAge < 140 && (skin === runner || skin === brute)) {
        action = "hit";
        phase = hitAge / 140;
        column = hitAge < 70 ? 0 : 1;
      }
    } else if (track.support && now - track.support.at < 315 &&
        (spine ? this.spines.get(skin)?.clip("support", track.support.facing.back) : this.sheet(skin, "support")) &&
        track.support.at >= (track.fire?.at ?? -1)) {
      action = "support";
      phase = (now - track.support.at) / 315;
      column = Math.floor((now - track.support.at) / 105);
      facing = track.support.facing;
    } else if (track.fire) {
      const timing = fireTiming(skin);
      const age = now - track.fire.at;
      if (age < timing[0] + timing[1]) {
        action = "fire";
        phase = age / (timing[0] + timing[1]);
        column = age < timing[0] ? 0 : 1;
        facing = track.fire.facing;
      }
    }
    if (spine) {
      if (!track.moving && move === 0 && action === "walk") action = "idle";
      const actor = this.spines.get(skin);
      const clip = actor?.clip(action, facing.back);
      if (!actor || !clip) return null;
      const frame = track.spine ??= { actor, clip, phase: 0, mirror: facing.mirror };
      frame.actor = actor;
      frame.clip = clip;
      frame.mirror = facing.mirror;
      const duration = clip.duration * 1000;
      if (reducedMotion) frame.phase = steppedPhase(action, column, skin);
      else if (action === "idle") frame.phase = (now / duration + track.seed) % 1;
      else if (action === "downed") frame.phase = Math.min(1, (now - (track.downedAt ?? now)) / duration);
      else frame.phase = phase;
      return frame;
    }
    const image = this.sheet(skin, action);
    if (!image) return null;
    const row = pose === "downed" || !facing.back ? 0 : 1;
    return { image, column, row, mirror: facing.mirror };
  }

  defeatedFrame(id: string, skin: string): ActorFrame | null {
    const facing = this.facing(id);
    if (this.version === "v4") return this.spineFrame(skin, "downed", facing.back, facing.mirror);
    const image = this.sheets.get(skin + "-downed");
    return image ? { image, column: 0, row: facing.back ? 1 : 0, mirror: facing.mirror } : null;
  }

  facing(id: string): Facing {
    return this.tracks.get(id)?.facing ?? settled;
  }

  fireFacing(id: string): Facing {
    const track = this.tracks.get(id);
    return track?.fire?.facing ?? track?.facing ?? settled;
  }

  swipeAngle(id: string): number {
    const track = this.tracks.get(id);
    return (track?.swipe?.facing ?? track?.windupFacing ?? track?.facing ?? settled).angle;
  }
}
