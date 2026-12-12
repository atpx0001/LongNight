import type { CombatIntent } from "./combat-input.js";
import type { Vector } from "./model.js";
import { classColor, type DistrictMap } from "./protocol.js";
import type { DistrictEnemy, Operator, SceneEffect, SceneFrame } from "./scene.js";
import { rayDistance } from "./scene-vision.js";

interface PreviewRole {
  id: string;
  name: string;
  description: string;
  maxHp: number;
  moveSpeed: number;
  visionRange: number;
  cooldownMs: number;
  range: number;
}

interface PreviewData {
  map: DistrictMap;
  classes: PreviewRole[];
  enemies: { id: string; name: string; description: string; maxHp: number; moveSpeed: number; hitRadius: number }[];
}

export async function loadPreview(): Promise<PreviewData> {
  const response = await fetch("./street-preview.json");
  if (!response.ok) throw new Error("preview unavailable");
  return response.json();
}

// A visual rehearsal at the east exit. Only the normal renderer and the
// public scenery are shared with matches. No room or combat state is created.
export class StreetPreview {
  readonly frame: SceneFrame;
  readonly player: Operator;
  private readonly targets: { actor: DistrictEnemy; origin: Vector; radius: number }[] = [];
  private readonly walls;
  private index = 0;
  private intent?: CombatIntent;
  private nextFlash = 0;
  movement: Vector = { x: 0, y: 0 };

  get role(): PreviewRole { return this.data.classes[this.index]; }

  constructor(private readonly data: PreviewData, name: string) {
    const { map, classes, enemies } = data;
    const start = { x: map.garage.x + map.garage.width + 65, y: map.garage.y + map.garage.height - 28 };
    const facing = { x: 3 / Math.sqrt(10), y: -1 / Math.sqrt(10) };
    const operator = (id: string, role: PreviewRole, dx: number, dy: number): Operator => ({
      id, classId: role.id, color: classColor(role.id), label: role.name,
      x: start.x + dx, y: start.y + dy, hpRatio: 1, facing,
    });
    this.player = { ...operator("local", this.role, 0, 0), label: name };
    const partners = classes.filter(({ id }) => id === "medic" || id === "engineer")
      .map((role, n) => operator(role.id, role, n ? 145 : 95, n ? 98 : -135));
    const marks = [[267, -80], [98, -254], [432, -48], [128, -409], [312, 80]];
    marks.forEach(([dx, dy], i) => {
      const kind = enemies[i] ?? enemies[0];
      const origin = { x: start.x + dx, y: start.y + dy };
      this.targets.push({ origin, radius: kind.hitRadius, actor: {
        ...origin, id: "preview-" + i, kindId: kind.id, name: kind.name,
        hp: kind.maxHp, maxHp: kind.maxHp, marked: false, slowed: false, slowMultiplier: 1,
        targetPlayerId: this.player.id,
      } });
    });
    const grid = map.grid!;
    this.frame = {
      map, selfId: this.player.id, world: { width: grid.columns * grid.tileSize, height: grid.rows * grid.tileSize },
      players: [this.player, ...partners], enemies: this.targets.map(({ actor }) => actor),
      vision: { facing, range: this.role.visionRange },
    };
    this.walls = [...map.walls, map.door];
  }

  control(intent: CombatIntent): void {
    if (intent.interact && !this.intent?.interact) {
      this.index = (this.index + 1) % this.data.classes.length;
      this.player.classId = this.role.id;
      this.player.color = classColor(this.role.id);
    }
    this.intent = intent;
    if (intent.fire || intent.look) this.player.facing = intent.fire ? intent.aim : intent.look!;
  }

  advance(now: number, seconds: number): SceneEffect[] {
    const { player, movement, intent, role } = this;
    const r = this.data.map.playerRadius;
    const moving = movement.x !== 0 || movement.y !== 0;
    if (moving) {
      if (!intent?.fire && !intent?.look) player.facing = movement;
      for (const axis of ["x", "y"] as const) {
        const previous = player[axis];
        const limit = axis === "x" ? this.frame.world.width : this.frame.world.height;
        player[axis] = Math.max(r, Math.min(limit - r, previous + movement[axis] * seconds * role.moveSpeed));
        if (this.walls.some(wall => player.x + r > wall.x && player.x - r < wall.x + wall.width &&
            player.y + r > wall.y && player.y - r < wall.y + wall.height)) player[axis] = previous;
      }
    }
    this.frame.elapsedMs = now;
    this.frame.vision = { facing: player.facing!, range: role.visionRange };
    for (const [i, { actor, origin }] of this.targets.entries()) {
      actor.x = origin.x + Math.sin(now / 850 + i * 2) * 20;
      actor.y = origin.y + Math.cos(now / 1000 + i * 4) * 13;
    }
    if (!intent?.fire || now < this.nextFlash) return [];
    this.nextFlash = now + role.cooldownMs;
    const { aim } = intent;
    // The practice targets react to the animation, without affecting HP or progression.
    let distance = Math.min(role.range, role.visionRange, 500);
    for (const wall of this.walls) distance = Math.min(distance, rayDistance(player, aim, wall));
    let hitId: string | undefined;
    for (const { actor, radius } of this.targets) {
      const dx = actor.x - player.x, dy = actor.y - player.y;
      const along = dx * aim.x + dy * aim.y;
      if (along > 0 && along < distance && Math.abs(dx * aim.y - dy * aim.x) < radius) {
        distance = along;
        hitId = actor.id;
      }
    }
    return [{ from: { x: player.x, y: player.y }, at: { x: player.x + aim.x * distance, y: player.y + aim.y * distance },
      color: "#ffdf8b", cue: { kind: "fire", actorId: player.id }, hitId }];
  }
}
