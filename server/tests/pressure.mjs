import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Client } from './wire-client.mjs';

const endpoint = process.argv[2] ?? 'ws://127.0.0.1:8769/ws';
const artifact = process.argv[3];
const roles = ['commander', 'assault', 'medic', 'engineer'];
const clients = await Promise.all(roles.map(() => Client.connect(endpoint)));
const members = [];
const frames = new Map();
const reports = roles.map(classId => ({ classId, seen: new Set(), nearby: new Set(), peakVisibleActive: 0, hits: 0, damage: 0 }));
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const vector = (p, q) => {
  const length = Math.max(0.001, distance(p, q));
  return { dx: (q.x - p.x) / length, dy: (q.y - p.y) / length };
};
const nearest = (p, points) => points.reduce((best, q) => !best || distance(p, q) < distance(p, best) ? q : best, null);
let initial, map, locations, lastLogged = -1, interval;

function clearLine(from, to, margin, closed) {
  return [...map.walls, ...(closed ? [map.door] : [])].every(wall => {
    let enter = 0.00001;
    let exit = 1;
    for (const [axis, dimension] of [['x', 'width'], ['y', 'height']]) {
      const low = wall[axis] - margin, high = wall[axis] + wall[dimension] + margin;
      const change = to[axis] - from[axis];
      if (Math.abs(change) < 1e-8) {
        if (from[axis] < low || from[axis] > high) return true;
      } else {
        const a = (low - from[axis]) / change, b = (high - from[axis]) / change;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
        if (enter > exit) return true;
      }
    }
    return false;
  });
}

function onFrame(index, frame) {
  const member = members[index];
  const self = frame.players.find(p => p.playerId === member.id);
  const report = reports[index];
  const shared = frames.get(frame.tick) ?? { elapsedMs: frame.elapsedMs, mask: 0, near: false };
  frames.set(frame.tick, shared);
  shared.mask |= 1 << index;
  report.peakVisibleActive = Math.max(report.peakVisibleActive, frame.enemies.filter(enemy => enemy.state === 'active').length);
  for (const enemy of frame.enemies) {
    report.seen.add(enemy.enemyId);
    if (self && !self.downed && self.connected && enemy.state === 'active' && distance(self, enemy) <= 600) {
      report.nearby.add(enemy.enemyId);
      shared.near = true;
    }
  }
  for (const event of frame.events) {
    if (event.type === 'shot' && event.playerId === member.id && event.enemyId) {
      report.hits++;
      report.damage += event.damage;
    }
  }
  member.frame = frame;
}

function act(member, index) {
  const f = member.frame;
  const p = f?.players.find(actor => actor.playerId === member.id);
  if (!p || p.downed || f.type === 'match.ended') return;
  const { client } = member;
  const t = f.elapsedMs;
  const ready = skill => p.activeSkills.some(a => a.skillId === skill && a.state === 'ready' && !a.blockedReason);
  const cast = skill => t - member.castAt > 450 && ready(skill) && (
    client.send('player.useSkill', { skillId: skill, requestId: 'skill-' + t }),
    member.castAt = t, true
  );
  const threats = f.enemies.filter(e => e.state === 'active');
  const close = nearest(p, threats);
  const threatDistance = close ? distance(p, close) : Infinity;
  const closeCharge = close?.action?.kind === 'charge' && threatDistance < 300;
  const weapon = member.weapon;
  const target = p.ammo > 0 && nearest(p, f.enemies.filter(e =>
    distance(p, e) <= weapon.range - 5 && (e.state === 'active' || p.ammo > 65)));
  const visibleMate = nearest(p, f.players.filter(q => q.playerId !== p.playerId && !q.downed));
  const revive = nearest(p, f.players.filter(q => q.downed && distance(p, q) < 175));
  const loading = locations.loading;
  const store = locations.store;

  let goal = locations.hold[index], face = null, tap = false, rescue = false;
  if (p.x < locations.exit.x - 25 && p.y < map.garage.y + map.garage.height) goal = locations.exit;
  if (p.search) goal = null;
  if (!p.search && p.ammo < 32 && p.x > locations.exit.x - 40 && threatDistance > 210) {
    const useful = f.supplies.filter(s => s.kind === 'ammo' && (s.remainingMs === 0 || s.voucherAvailable));
    const site = nearest(p, useful) ?? (member.site === 'store' ? store : loading);
    if (distance(p, site) > 105) {
      goal = site;
      if (distance(p, site) < 160 && !useful.length) {
        member.site = member.site === 'store' ? 'loading' : 'store';
        face = site;
        goal = null;
      }
    } else {
      goal = null;
      face = site;
      tap = p.interaction?.kind === 'ammo' && !f.players.some(q => q.playerId !== p.playerId && q.search?.supplyId === p.interaction.targetId);
    }
  }
  if (revive && threatDistance > 190) {
    goal = distance(p, revive) > 102 ? revive : null;
    face = revive;
    rescue = goal === null && p.interaction?.kind === 'rescue';
  }
  if (p.interaction?.kind === 'support' && !p.search && !rescue) {
    const box = f.supportObjects.find(s => s.supportId === p.interaction.targetId);
    if (box && (box.kind === 'supply_crate' || p.ammo < 55)) tap = true;
  }

  if (threatDistance < 185 || closeCharge) {
    const probes = Array.from({ length: 16 }, (_, i) => {
      const theta = i * Math.PI / 8;
      return { x: p.x + 115 * Math.cos(theta), y: p.y + 115 * Math.sin(theta) };
    });
    const valid = probes.filter(q => q.x > 25 && q.y > 25 && q.x < f.world.width - 25 &&
      q.y < f.world.height - 25 && clearLine(p, q, 17, f.door.closed));
    const score = q => Math.min(330, ...threats.map(enemy => distance(enemy, q))) -
      (visibleMate ? Math.max(0, distance(q, visibleMate) - 220) * .38 : 0) -
      Math.max(0, distance(q, loading) - 550) * .35;
    valid.sort((a, b) => score(b) - score(a));
    goal = valid[0] ?? goal;
    tap = rescue = false;
  }
  if (goal && distance(p, goal) > 22 && !clearLine(p, goal, 17, f.door.closed)) {
    goal = p.x < locations.exit.x - 14 && p.y > map.garage.y && p.y < map.garage.y + map.garage.height
      ? locations.exit : {x: Math.max(p.x, map.garage.x + map.garage.width + 45), y: p.y + 80};
  }
  client.send('player.move', goal && distance(p, goal) > 22 ? vector(p, goal) : { dx: 0, dy: 0 });
  if (target) {
    client.send('player.fire', { held: true, ...vector(p, target) });
  } else {
    client.send('player.fire', { held: false });
    const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const angle = angles[(Math.floor(t / 300) + index) % angles.length];
    if (face || !goal || distance(p, goal) < 30) {
      client.send('player.look', { held: true, ...(face ? vector(p, face) : { dx: Math.cos(angle), dy: Math.sin(angle) }) });
    } else {
      client.send('player.look', { held: false });
    }
  }

  if (rescue) {
    client.send('player.interact', { held: true });
    member.rescuing = true;
  } else if (member.rescuing || tap && t - member.tappedAt > 450) {
    if (!member.rescuing) client.send('player.interact', { held: true });
    client.send('player.interact', { held: false });
    member.tappedAt = t;
    member.rescuing = false;
  }
  if (index === 0 && t > 1800 && threatDistance > 120) {
    cast('commander_ammo_crate') || cast('commander_supply_crate');
  }
  if (index === 2) cast('medic_heal');
  if (index === 3 && (threatDistance < 260 || f.players.some(q => q.search && distance(p, q) < 120))) {
    cast('engineer_slow_device');
  }
  if (p.progression.unspentPoints && t - member.allocatedAt > 470) {
    const { stats } = p.progression;
    const stat = p.hp < 58 && stats.vitality < 3 ? 'vitality' :
      stats.firepower < 3 ? 'firepower' : stats.vitality < 3 ? 'vitality' : 'mobility';
    client.send('player.allocate', { stat, requestId: 'stat-' + t });
    member.allocatedAt = t;
  }
}

try {
  const host = await clients[0].request('room.create', { name: 'Pressure commander' }, 'room.state');
  for (const [index, client] of clients.entries()) {
    const classId = roles[index];
    const room = index === 0 ? host : await client.request('room.join', { roomCode: host.roomCode, name: 'Pressure ' + classId }, 'room.state');
    await client.request('player.selectClass', { classId }, 'room.state');
    const ids = room.config.classes.find(c => c.id === classId).skillIds;
    const weapon = room.config.skills.find(skill => ids.includes(skill.id) && skill.effectType === 'hitscanShot').params;
    members.push({ client, id: room.selfPlayerId, weapon, site: 'loading', castAt: -1000, tappedAt: -1000, allocatedAt: -1000 });
    client.socket.addEventListener('message', ({ data }) => {
      const frame = JSON.parse(data);
      if (['match.started', 'match.state', 'match.ended'].includes(frame.type)) onFrame(index, frame);
    });
  }
  initial = await clients[0].request('match.start', {}, 'match.started');
  map = initial.map;
  assert.equal(initial.durationMs, 480000);
  assert.equal(initial.team.length, 4);
  assert.deepEqual(initial.world, { width: 28800, height: 28800 });
  const gate = map.passages[0];
  const supplyOffset = { x: map.garage.x + 740, y: map.garage.y + 230 };
  locations = {
    exit: { x: gate.x + gate.width + 26, y: gate.y + gate.height / 2 },
    loading: supplyOffset,
    store: { x: map.garage.x + 50, y: map.garage.y + 450 },
    hold: [{ x: supplyOffset.x - 55, y: supplyOffset.y }, { x: supplyOffset.x + 55, y: supplyOffset.y + 70 },
      { x: supplyOffset.x - 75, y: supplyOffset.y + 55 }, { x: supplyOffset.x - 40, y: supplyOffset.y + 135 }],
  };
  console.log(JSON.stringify({ started: host.roomCode, configVersion: host.configVersion }));
  interval = setInterval(() => {
    members.forEach(act);
    const f = members[0].frame;
    const minute = Math.floor(f.elapsedMs / 60000);
    if (minute > lastLogged) {
      lastLogged = minute;
      console.log(JSON.stringify({ elapsedMs: f.elapsedMs, teamKills: f.teamKills, hp: f.team.map(p => p.hp), wave: f.waves.map(w => w.spawned) }));
    }
  }, 90);

  const finals = await Promise.all(clients.map(client => client.wait('match.ended', () => true, 495000)));
  for (const final of finals) assert.deepEqual(final.result, finals[0].result);
  const result = finals[0].result;
  let missingTicks = 0, firstVisibleAtMs = frames.get(0)?.near ? 0 : null;
  let definiteEmpty = 0, possibleEmpty = 0, definiteRun = 0, possibleRun = 0;
  let longestDefinite = 0, longestPossible = 0;
  for (let tick = 1; tick <= finals[0].tick; tick++) {
    const frame = frames.get(tick);
    const complete = frame?.mask === 15;
    if (!complete) missingTicks++;
    if (frame?.near) {
      firstVisibleAtMs ??= frame.elapsedMs;
      definiteRun = possibleRun = 0;
    } else {
      possibleEmpty += 50;
      possibleRun += 50;
      longestPossible = Math.max(longestPossible, possibleRun);
      if (complete) {
        definiteEmpty += 50;
        definiteRun += 50;
        longestDefinite = Math.max(longestDefinite, definiteRun);
      } else {
        definiteRun = 0;
      }
    }
  }
  const final = finals[0];
  const output = { room: host.roomCode, configVersion: host.configVersion, elapsedMs: final.elapsedMs, result,
    movement: 'standard WebSocket gameplay inputs',
    reinforcements: { wanderingPlanned: final.wanderingPlanned, wanderingSpawned: final.wanderingSpawned,
      waves: final.waves.map(({ planned, spawned, alive }) => ({ planned, spawned, alive })), queued: final.queuedSpawns },
    vision: { missingTicks, visibleEmptyMs: { min: definiteEmpty, max: possibleEmpty },
      longestVisibleEmptyMs: { min: longestDefinite, max: longestPossible }, firstVisibleAtMs,
      byClient: reports.map(report => ({
        classId: report.classId, seen: report.seen.size, nearby: report.nearby.size,
        peakVisibleActive: report.peakVisibleActive, hits: report.hits, damage: report.damage,
      })) },
  };
  console.log(JSON.stringify(output));
  if (artifact) writeFileSync(artifact, JSON.stringify(output, null, 2) + '\n');
  assert.equal(output.elapsedMs, 480000, 'Four real connections must play to dawn');
  assert.equal(result.outcome, 'win', 'The team must survive to dawn');
} finally {
  clearInterval(interval);
  for (const client of clients) client.close();
}
