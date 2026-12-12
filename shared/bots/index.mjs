import assault from './roles/assault.mjs';
import sniper from './roles/sniper.mjs';
import gunner from './roles/gunner.mjs';
import medic from './roles/medic.mjs';
import engineer from './roles/engineer.mjs';
import commander from './roles/commander.mjs';
import { direction, distance, navigation, nearest, patrolPoints } from './navigation.mjs';
import { chooseActivity, nextUpgrade, selectTarget } from './tactics.mjs';

const roles = new Map(Object.entries({ assault, sniper, gunner, medic, engineer, commander }));
export const botClasses = Object.freeze([...roles.keys()]);
const decisionMs = 100;

export function createBot(room) {
  const selfId = room.selfPlayerId;
  const slot = room.players.findIndex(p => p.playerId === selfId);
  const classId = room.players[slot]?.classId;
  const role = roles.get(classId);
  const classes = new Map(room.config?.classes.map(c => [c.id, c]));
  const definition = classes.get(classId);
  if (!role || !definition) throw new Error('Bot requires a selected room class: ' + classId);
  const enemies = new Map(room.config.enemies.map(e => [e.id, e]));
  const skills = new Map(room.config.skills.filter(s => definition.skillIds.includes(s.id)).map(s => [s.effectType, s]));
  const weapon = skills.get('hitscanShot')?.params;
  const level = room.config.levels?.find(l => l.id === room.levelId);
  const memory = { sites: new Map(), street: 0, nextStreetAt: 0 };
  const skillRetryAt = new Map();
  let map, nav, doorClosed, route, routeWaypoint;
  let lastTick = -1, lastActedAt = -Infinity, targetId = null, finished = false;
  let interactHeld = false, nextTapAt = 0, nextAllocationAt = 0;

  function step(frame) {
    if (finished || frame.roomCode !== room.roomCode || frame.configVersion !== room.configVersion ||
        !['match.started', 'match.state', 'match.ended'].includes(frame.type) || frame.tick < lastTick) return [];
    if (frame.type === 'match.ended') { finished = true; return []; }
    if (frame.tick === lastTick) return [];
    lastTick = frame.tick;

    const self = frame.players.find(p => p.playerId === selfId);
    if (frame.map) map = frame.map;
    // Dynamic lists are personal. Only fixed sites that this seat has actually
    // seen are remembered; all enemy/ally/box positions come from this frame.
    const waypointId = frame.ammoWaypoint?.supplyId;
    if (waypointId !== memory.ammoWaypointId) {
      for (const [id, site] of memory.sites) {
        if (site.kind === 'ammo') memory.sites.delete(id);
      }
      memory.ammoWaypointId = waypointId;
    }
    for (const site of frame.supplies ?? []) {
      if (site.active !== false) memory.sites.set(site.supplyId, site);
    }
    if (!self || self.downed || self.connected === false) {
      interactHeld = false;
      targetId = null;
      return [];
    }
    const now = frame.elapsedMs;
    const visible = frame.enemies ?? [];
    const lostTarget = targetId !== null && !visible.some(e => e.enemyId === targetId && e.hp > 0);
    if (now - lastActedAt < decisionMs && !lostTarget) return [];
    lastActedAt = now;
    const geometryChanged = !nav || frame.map || doorClosed !== Boolean(frame.door?.closed);
    if (geometryChanged) {
      doorClosed = Boolean(frame.door?.closed);
      nav = navigation(map, frame.world, doorClosed);
    }
    if (geometryChanged || routeWaypoint !== waypointId) {
      route = patrolPoints(map, self, nav, slot, role.forward, frame.ammoWaypoint);
      routeWaypoint = waypointId;
    }
    const mates = frame.players.filter(p => p.playerId !== selfId && p.connected !== false);
    const threats = visible.filter(e => e.state !== 'dormant' && e.hp > 0);
    const close = nearest(self, threats);
    function ready(effect) {
      const skill = skills.get(effect);
      const state = skill && self.activeSkills?.find(s => s.skillId === skill.id);
      return state?.state === 'ready' && !state.blockedReason && state.usesRemaining !== 0 &&
        state.remainingMs <= 0 && now >= state.readyAtMs && now >= (skillRetryAt.get(skill.id) ?? 0) ? skill : null;
    }
    const ctx = { self, mates, frame, now, classes, definition, enemies, skills, weapon, level, role,
      threats, threatDistance: close ? distance(self, close) : Infinity, nav, route, radius: map?.playerRadius ?? 0, ready };
    const inputs = [];
    const support = role.support?.(ctx);
    if (support) {
      inputs.push({ type: 'player.useSkill', skillId: support.id, requestId: 'bot-s-' + frame.tick });
      skillRetryAt.set(support.id, now + 800);
    }
    if (now >= nextAllocationAt) {
      const stat = nextUpgrade(self.progression, level, role.upgrades);
      if (stat) {
        inputs.push({ type: 'player.allocate', stat, requestId: 'bot-a-' + frame.tick });
        nextAllocationAt = now + 800;
      }
    }

    const activity = chooseActivity(ctx, memory);
    const goal = activity.goal;
    const waypoint = goal && distance(self, goal) > 7 && nav.waypoint(self, goal);
    const move = waypoint ? direction(self, waypoint, (self.moveSpeed ?? definition.moveSpeed) * decisionMs / 1000)
      : { dx: 0, dy: 0 };
    inputs.push({ type: 'player.move', ...move });

    const target = activity.focus ? null : selectTarget(ctx);
    targetId = target?.enemyId ?? null;
    inputs.push(target ? { type: 'player.fire', held: true, ...direction(self, target) } :
      { type: 'player.fire', held: false });
    if (map?.vision) {
      const period = frame.team?.some(p => p.downed) ? 425 : 580;
      const angle = now / period + slot * Math.PI / 2;
      const face = activity.face;
      let look = { dx: Math.cos(angle), dy: Math.sin(angle) };
      if (face) look = distance(self, face) > 0.01 ? direction(self, face) :
        { dx: self.facing?.x ?? 1, dy: self.facing?.y ?? 0 };
      inputs.push(target ? { type: 'player.look', held: false } : { type: 'player.look', held: true, ...look });
    }

    const tap = activity.interact === 'tap' && !interactHeld && now >= nextTapAt;
    const held = activity.interact === 'hold' || tap;
    if (held || interactHeld) inputs.push({ type: 'player.interact', held });
    if (tap) nextTapAt = now + 550;
    interactHeld = held;
    return inputs;
  }
  return { step };
}
