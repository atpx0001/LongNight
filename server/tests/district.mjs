import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from './wire-client.mjs';
import { makeLegacyFixture } from './legacy-fixture.mjs';

const binary = process.argv[2];
assert.ok(binary, 'Usage: node server/tests/district.mjs /path/to/longnight-server');
const temporary = await mkdtemp(join(tmpdir(), 'longnight-v4-wire-'));
const config = join(temporary, 'config');
const clients = [];
let child, childExit;
const first = 'e1', second = 'e2';
const enemy = (frame, id) => frame.enemies.find(part => part.enemyId === id);
const member = (frame, id) => frame.players.find(part => part.playerId === id);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

async function update(path, change) {
  const absolute = join(config, path);
  const data = JSON.parse(await readFile(absolute, 'utf8'));
  change(data);
  await writeFile(absolute, JSON.stringify(data, null, 2) + '\n');
}

async function port() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const value = socket.address().port;
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return value;
}

async function connect(endpoint) {
  const client = await Client.connect(endpoint);
  clients.push(client);
  return client;
}

async function joinPair(endpoint, label) {
  const a = await connect(endpoint), b = await connect(endpoint);
  const host = await a.request('room.create', { name: label }, 'room.state');
  const guest = await b.request('room.join', { roomCode: host.roomCode, name: label + ' guest' }, 'room.state');
  for (const client of [a, b]) await client.request('player.selectClass', { classId: 'sniper' }, 'room.state');
  return { a, b, host, guest };
}

const after = (client, tick, condition = () => true) => client.wait('match.state', s => s.tick > tick && condition(s));
const look = (client, dx, dy = 0) => client.send('player.look', { held: true, dx, dy });

async function checkGarageReload(endpoint) {
  const path = 'maps/garage-district.json';
  const original = await readFile(join(config, path), 'utf8');
  const map = JSON.parse(original);
  const van = map.walls.find(w => w.id === 'garage-repair-van');
  const north = map.walls.find(w => w.id === 'garage-north');
  assert.ok(van && van.y === north.y + north.height, 'The repair van must sit against the north wall');

  // Only the test copy loses the van. Restore the exact published bytes for the new room.
  const oldWalls = map.walls.filter(w => w.id !== van.id);
  await update(path, data => { data.walls = oldWalls; });
  const old = await joinPair(endpoint, 'Before van');
  const before = await old.a.request('match.start', {}, 'match.started');
  assert.deepEqual(before.map.walls, oldWalls);
  await writeFile(join(config, path), original);

  const current = await joinPair(endpoint, 'With van');
  const seats = [[current.a, current.host], [current.b, current.guest]];
  for (const classId of ['engineer', 'medic']) {
    const client = await connect(endpoint);
    const lobby = await client.request('room.join', { roomCode: current.host.roomCode, name: classId }, 'room.state');
    await client.request('player.selectClass', { classId }, 'room.state');
    seats.push([client, lobby]);
  }
  const start = await current.a.request('match.start', {}, 'match.started');
  assert.notEqual(start.configVersion, before.configVersion);
  for (const [i, [client, lobby]] of seats.entries()) {
    const frame = await client.wait('match.started');
    assert.equal(frame.configVersion, start.configVersion);
    assert.deepEqual(frame.map.walls, map.walls);
    const self = member(frame, lobby.selfPlayerId);
    assert.deepEqual([self.x, self.y], [14320 + i * 96, 14436], 'The four garage seats stay in formation');
  }

  async function checkContact(client, peer, lobby, initial, wall) {
    const id = lobby.selfPlayerId;
    const face = wall.y + wall.height, stop = face + map.playerRadius;
    client.send('player.move', { dx: 0, dy: -1 });
    const contact = await after(client, initial.tick, frame => member(frame, id).y === stop);
    client.send('player.move', { dx: 0, dy: 0 });
    client.send('player.fire', { held: true, dx: 0, dy: -1 });
    const fired = await after(client, contact.tick, frame => frame.events.some(e => e.type === 'shot' && e.playerId === id));
    client.send('player.fire', { held: false });
    const shot = fired.events.find(e => e.type === 'shot' && e.playerId === id);
    assert.ok(shot.blocked && shot.to.y === face);
    client.close();
    await peer.wait('room.state', frame => frame.phase === 'running' && frame.players.some(p => p.playerId === id && !p.connected));
    const resumed = await connect(endpoint);
    const room = await resumed.request('room.resume', { roomCode: lobby.roomCode, resumeToken: lobby.resumeToken }, 'room.state');
    const restored = await resumed.wait('match.started');
    assert.equal(room.selfPlayerId, id);
    assert.equal(restored.configVersion, initial.configVersion);
    assert.deepEqual(restored.map, initial.map);
    const atContact = frame => {
      const self = member(frame, id);
      assert.deepEqual([self.x, self.y], [member(initial, id).x, stop]);
    };
    assert.ok(restored.tick >= fired.tick);
    atContact(restored);
    resumed.send('player.move', { dx: 0, dy: -1 });
    atContact(await after(resumed, restored.tick + 2));
    console.log('Garage resume', lobby.roomCode, restored.configVersion, wall.id, { stop, face });
    return resumed;
  }

  const resumed = await Promise.all([
    checkContact(old.a, old.b, old.host, before, north),
    checkContact(current.b, current.a, current.guest, start, van),
  ]);
  const playing = [old.b, current.a, ...seats.slice(2).map(([client]) => client), ...resumed];
  await Promise.all(playing.map(client => client.request('room.leave', {}, 'room.left')));
  console.log('Garage four seats and both pinned rooms passed on', endpoint);
}

try {
  await cp(fileURLToPath(new URL('../../shared/config', import.meta.url)), config, { recursive: true });
  const endpoint = 'ws://127.0.0.1:' + await port() + '/ws';
  const listenPort = new URL(endpoint).port;
  child = spawn(binary, ['--port', listenPort, '--config-dir', config], { stdio: ['ignore', 'pipe', 'inherit'] });
  childExit = once(child, 'exit');
  const startup = await Promise.race([once(child.stdout, 'data'), childExit, delay(3000, [])]);
  assert.ok(String(startup[0]).includes(endpoint), 'The isolated server must announce its endpoint');

  await checkGarageReload(endpoint);
  await update('maps/garage-district.json', map => {
    map.playerSpawn.x = 5000;
    map.playerSpawn.y = 5000;
  });
  await update('skills/sniper_rifle.json', skill => { skill.params.damage = 200; });
  await update('levels/garage_night.json', level => {
    level.preplaced = [
      { id: 'fixture_west', enemyId: 'zombie_common', baseCount: 1, extraPerPlayer: 0, points: [{ x: 4390, y: 5000 }] },
      { id: 'fixture_east', enemyId: 'zombie_common', baseCount: 1, extraPerPlayer: 0, points: [{ x: 5620, y: 4970 }] },
    ];
  });

  const { a, b, host, guest } = await joinPair(endpoint, 'V4 wire');
  const aId = host.selfPlayerId, bId = guest.selfPlayerId;
  assert.ok(host.config.levels.every(level => !('preplaced' in level) && !('ammoRoute' in level)),
    'The lobby omits private spawn positions and upcoming ammo waypoints');
  const aStart = await a.request('match.start', {}, 'match.started');
  const bStart = await b.wait('match.started');
  assert.deepEqual(aStart.world, { width: 28800, height: 28800 });
  assert.deepEqual(aStart.map.vision, { halfAngleDeg: 60 });
  assert.equal(aStart.map.grid.chunkSize, 16);
  assert.ok(aStart.map.roads.length && aStart.map.walls.length);
  assert.deepEqual(aStart.map.supplies, []);
  assert.deepEqual(aStart.ammoWaypoint, { supplyId: 'loading-ammo', side: 'east', x: 15216, y: 14736 });
  assert.deepEqual(bStart.ammoWaypoint, aStart.ammoWaypoint);
  assert.deepEqual(aStart.supplies, []);
  assert.deepEqual(bStart.supplies, []);
  assert.equal(aStart.tick, 0);
  assert.equal(enemy(aStart, second).state, 'dormant');
  assert.equal(enemy(aStart, second).source, 'preplaced');
  assert.equal(enemy(aStart, first), undefined);
  assert.equal(aStart.activeEnemies, 0);
  assert.equal(aStart.reinforcementAlive, 0);
  assert.deepEqual(aStart.team, bStart.team);
  assert.equal(member(bStart, aId), undefined);
  assert.ok(!bStart.team.some(player => 'x' in player || 'facing' in player));
  await a.expectError('player.look', { held: true, dx: 0, dy: 0 }, 'INVALID_MESSAGE');

  look(a, -1);
  const left = await after(a, 0, state => enemy(state, first));
  const leftLater = await after(a, left.tick + 5, state => enemy(state, first));
  assert.ok(distance(enemy(left, first), enemy(leftLater, first)) > 8);
  assert.equal(member(leftLater, aId).ammo, member(aStart, aId).ammo);
  const away = await b.wait('match.state', state => state.tick === leftLater.tick);
  assert.equal(enemy(away, first), undefined);
  assert.equal(member(away, aId), undefined);
  look(b, -1);
  const sharedB = await after(b, leftLater.tick, state => enemy(state, first));
  const sharedA = await a.wait('match.state', state => state.tick === sharedB.tick);
  assert.deepEqual(enemy(sharedB, first), enemy(sharedA, first));

  look(b, 1);
  await after(b, sharedB.tick, state => member(state, bId).facing.x === 1);
  b.close();
  await a.wait('room.state', state => state.phase === 'running' && !state.players.find(p => p.playerId === bId).connected);
  const beforeFreeze = await after(a, sharedB.tick, state => enemy(state, first));
  const preDisconnect = a.events.findLast(state => state.type === 'match.state' && enemy(state, first)) ?? beforeFreeze;
  a.close();
  await delay(750);
  const resumedA = await connect(endpoint);
  const aRoom = await resumedA.request('room.resume', { roomCode: host.roomCode, resumeToken: host.resumeToken }, 'room.state');
  const afterFreeze = await resumedA.wait('match.started');
  assert.equal(aRoom.selfPlayerId, aId);
  assert.equal(member(afterFreeze, aId).facing.x, -1);
  assert.ok(distance(enemy(afterFreeze, first), enemy(preDisconnect, first)) < 8,
    'The background enemy cannot catch up during an all-offscreen interval');
  assert.equal(afterFreeze.enemies.filter(e => e.enemyId === first).length, 1);

  const resumedB = await connect(endpoint);
  await resumedB.request('room.resume', { roomCode: guest.roomCode, resumeToken: guest.resumeToken }, 'room.state');
  const remoteBeforeShot = await resumedB.wait('match.started');
  assert.equal(member(remoteBeforeShot, bId).facing.x, 1);
  assert.equal(enemy(remoteBeforeShot, first), undefined);
  const target = enemy(afterFreeze, first), shooter = member(afterFreeze, aId);
  const length = distance(target, shooter);
  resumedA.send('player.fire', { held: true, dx: (target.x - shooter.x) / length, dy: (target.y - shooter.y) / length });
  const hit = await after(resumedA, afterFreeze.tick, state => state.events.some(event => event.type === 'enemyKilled' && event.enemyId === first));
  resumedA.send('player.fire', { held: false });
  const hidden = await resumedB.wait('match.state', state => state.tick === hit.tick);
  assert.equal(hidden.teamKills, hit.teamKills);
  assert.equal(member(hit, aId).progression.xp, member(hidden, bId).progression.xp);
  assert.ok(!hidden.events.some(event => event.enemyId === first || event.playerId === aId || event.killerPlayerId === aId));
  console.log('V4 two connections: private views, same-tick identity, patrol freeze, resume facing and hidden combat events');

  await update('maps/garage-district.json', map => { map.grid.columns = 301; });
  await update('classes/sniper.json', data => { data.visionRange = 900; });
  const newer = await joinPair(endpoint, 'Reloaded map');
  const next = await newer.a.request('match.start', {}, 'match.started');
  assert.notEqual(next.configVersion, aStart.configVersion);
  assert.equal(next.world.width, 28896);
  assert.equal(member(next, newer.host.selfPlayerId).visionRange, 900);
  const liveOld = await after(resumedA, hit.tick);
  assert.equal(liveOld.world.width, 28800);
  assert.equal(member(liveOld, aId).visionRange, 870);
  assert.equal(liveOld.configVersion, aStart.configVersion);

  await update('levels/garage_night.json', level => { level.preplaced[0].enemyId = 'invalid_kind'; });
  const bad = await connect(endpoint);
  const error = await bad.expectError('room.create', { name: 'Invalid preplaced ref' }, 'CONFIG_INVALID');
  assert.equal(error.file, 'levels/garage_night.json');
  assert.equal(error.field, 'preplaced[0].enemyId');

  await makeLegacyFixture(config);
  const legacy = await joinPair(endpoint, 'Legacy map');
  const legacyStart = await legacy.a.request('match.start', {}, 'match.started');
  const { requestId: _, ...legacyShared } = legacyStart;
  assert.deepEqual(legacyStart.world, { width: 3200, height: 1800 });
  assert.equal(legacyStart.players.length, 2);
  assert.equal(legacyStart.team, undefined);
  assert.equal(legacyStart.map.grid, undefined);
  assert.equal(legacyStart.ammoWaypoint, undefined);
  assert.deepEqual(await legacy.b.wait('match.started'), legacyShared);
  console.log('V4 one process: live map/vision reload keeps the old room pinned, errors name the field, small maps still open');

  if (process.argv.includes('--legacy-regressions')) {
    for (const file of ['smoke.mjs', 'support.mjs']) {
      const run = spawn(process.execPath, [fileURLToPath(new URL(file, import.meta.url)), endpoint], { stdio: 'inherit' });
      assert.equal((await once(run, 'exit'))[0], 0, file + ' should pass through the same new binary');
    }
  }
} finally {
  for (const client of clients) client.close();
  if (child && child.exitCode === null) child.kill('SIGTERM');
  if (childExit) await childExit;
  await rm(temporary, { force: true, recursive: true });
}
