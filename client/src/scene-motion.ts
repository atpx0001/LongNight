import type { SceneFrame } from "./scene.js";
import type { Vector } from "./model.js";

// Keep only the two most recent *visible* sets. The latest set decides which
// actors exist and what they are doing. Only their positions can be delayed.
export class SceneMotion {
  private previous: SceneFrame | null = null;
  private current: SceneFrame | null = null;
  private receivedAt = 0;
  private duration = 0;

  observe(frame: SceneFrame | null, now: number): void {
    const last = this.current;
    this.current = frame;
    if (!last || !frame || frame.selfId !== last.selfId || frame.map !== last.map ||
        frame.elapsedMs === undefined || last.elapsedMs === undefined ||
        frame.door?.closed !== last.door?.closed || now - this.receivedAt > 150) {
      this.previous = null;
    } else {
      const gap = frame.elapsedMs - last.elapsedMs;
      // A roster or HUD update may re-send the same tick. Keep its clock.
      if (gap === 0) return;
      this.previous = gap > 0 && gap <= 100 ? last : null;
      this.duration = Math.min(50, gap);
    }
    this.receivedAt = now;
  }

  // Return a single final sample when the interval closes. No extrapolation
  // during a missed tick, reconnect, application pause or scene change.
  sample(now: number): SceneFrame | null {
    const from = this.previous, to = this.current;
    if (!from || !to) return null;
    const t = Math.max(0, (now - this.receivedAt) / this.duration);
    if (t >= 1) {
      this.previous = null;
      return to;
    }

    function position<T extends Vector>(before: T, after: T): T {
      const dx = after.x - before.x, dy = after.y - before.y;
      // Corrections beyond a normal tick (including a 540 unit/s charge)
      // snap directly, rather than sweeping the actor through walls.
      if ((!dx && !dy) || dx * dx + dy * dy > 32 * 32) return after;
      return { ...after, x: before.x + dx * t, y: before.y + dy * t };
    }
    const players = to.players.map(player => {
      const prev = from.players.find(p => p.id === player.id);
      return prev && prev.connected === player.connected && prev.downed === player.downed &&
        prev.classId === player.classId ? position(prev, player) : player;
    });
    const enemies = to.enemies?.map(enemy => {
      const prev = from.enemies?.find(e => e.id === enemy.id);
      return prev && prev.kindId === enemy.kindId ? position(prev, enemy) : enemy;
    });
    return { ...to, players, enemies };
  }
}
