import { FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { SceneEffect, SceneFrame } from "./scene.js";
import { loadArtImage } from "./support-art.js";
import { actorLayout, readActors, type ActorIndex, type ActorVersion } from "./actor-art.js";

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
  facing: Facing;
  windupEnd?: number;
  windupFacing?: Facing;
  fire?: ActionFrame;
  support?: ActionFrame;
  swipe?: ActionFrame;
  hitAt?: number;
}

export interface SpriteFrame {
  image: HTMLImageElement;
  column: number;
  row: number;
  mirror: boolean;
}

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

  readonly stills = new Map<string, HTMLImageElement>();
  readonly layout;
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
    void readActors(version).then(index => {
      if (!index) return;
      this.index = index;
      for (const [id, actor] of Object.entries(index.actors)) {
        load(id, actor.static, version === "v4" ? [w, h] : [512, 768], version, this.stills);
        for (const [name, action] of Object.entries(actor.actions)) {
          load(id + "-" + name, action.path, [action.cols * w, action.rows * h]);
        }
      }
    }).catch(() => { /* The scene can still draw its fallback silhouettes. */ });
  }

  sheet(skin: string, action: string): HTMLImageElement | undefined {
    return this.sheets.get(skin + "-" + action);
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
      const track = this.advance(player.id, player, elapsed, 1);
      current.add(player.id);
      if (player.facing) {
        track.facing = look(player, { x: player.x + player.facing.x, y: player.y + player.facing.y }, track.facing);
      }
      if (player.downed) {
        track.moving = false;
        track.fire = track.support = undefined;
      }
    }
    for (const enemy of frame.enemies ?? []) {
      const track = this.advance(enemy.id, enemy, elapsed, enemy.slowMultiplier);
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

  private advance(id: string, position: Vector, elapsed: number, speedRatio: number): ActorTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = { position: { ...position }, elapsed, moving: false, stride: 0, facing: settled };
      this.tracks.set(id, track);
      return track;
    }

    if (elapsed > track.elapsed) {
      const distance = Math.hypot(position.x - track.position.x, position.y - track.position.y);
      const moving = distance > .1;
      if (moving) {
        track.facing = look(track.position, position, track.facing);
        track.stride = track.moving ? track.stride + (elapsed - track.elapsed) * speedRatio : 0;
      }
      track.moving = moving;
      track.position = { x: position.x, y: position.y };
      track.elapsed = elapsed;
    }
    return track;
  }

  frame(
    id: string, skin: string, now: number, pose: "active" | "downed" | "enemy",
    windupProgress?: number, chargeProgress?: number,
  ): SpriteFrame | null {
    const track = this.tracks.get(id);
    if (!track) return null;
    let sheet = skin + "-walk";
    let facing = track.facing;
    const strideMs = pose === "enemy" ? (skin === runner ? 100 : skin === brute ? 245 : 150) : 100;
    let column = track.moving ? Math.floor(track.stride / strideMs) % 4 : 0;
    if (pose === "downed") {
      sheet = skin + "-downed";
      column = 0;
    } else if (pose === "enemy") {
      const swipeAge = track.swipe ? now - track.swipe.at : Number.POSITIVE_INFINITY;
      const hitAge = track.hitAt === undefined ? Number.POSITIVE_INFINITY : now - track.hitAt;
      if (chargeProgress !== undefined) {
        sheet = skin + "-charge";
        column = Math.min(3, Math.floor(chargeProgress * 4));
      } else if (windupProgress !== undefined) {
        sheet = skin + "-windup";
        column = windupProgress < .35 ? 0 : 1;
      } else if (track.swipe && swipeAge < (skin === brute ? 320 : 160) && skin !== runner) {
        sheet = skin + (skin === brute ? "-slam" : "-swipe");
        column = skin === brute ? Math.floor(swipeAge / 80) : swipeAge < 60 ? 0 : 1;
        facing = track.swipe.facing;
      } else if (hitAge < 140 && (skin === runner || skin === brute)) {
        sheet = skin + "-hit";
        column = hitAge < 70 ? 0 : 1;
      }
    } else if (track.support && now - track.support.at < 315 && this.sheets.has(skin + "-support") &&
        track.support.at >= (track.fire?.at ?? -1)) {
      sheet = skin + "-support";
      column = Math.floor((now - track.support.at) / 105);
      facing = track.support.facing;
    } else if (track.fire) {
      const timing = Object.prototype.hasOwnProperty.call(timings, skin) ? timings[skin] : timings.assault;
      const age = now - track.fire.at;
      if (age < timing[0] + timing[1]) {
        sheet = skin + "-fire";
        column = age < timing[0] ? 0 : 1;
        facing = track.fire.facing;
      }
    }
    if (!track.moving && sheet === skin + "-walk" && this.version === "v4") {
      const idle = this.sheets.get(skin + "-idle") ?? (!facing.back ? this.stills.get(skin) : undefined);
      if (idle) return { image: idle, column: 0, row: facing.back ? 1 : 0, mirror: facing.mirror };
    }
    const image = this.sheets.get(sheet);
    return image ? { image, column, row: pose === "downed" || !facing.back ? 0 : 1, mirror: facing.mirror } : null;
  }

  defeatedFrame(id: string, skin: string): SpriteFrame | null {
    const image = this.sheets.get(skin + "-downed");
    const facing = this.facing(id);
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
