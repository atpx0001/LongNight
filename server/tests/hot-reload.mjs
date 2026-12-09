import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from './wire-client.mjs';
import { makeLegacyFixture } from './legacy-fixture.mjs';

const binary = process.argv[2];
assert.ok(binary, 'Usage: node server/tests/hot-reload.mjs /path/to/longnight-server');
const original = fileURLToPath(new URL('../../shared/config', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'longnight-config-test-'));
const copied = join(temporary, 'config');
const sockets = [];
let server;
let serverExit;

async function loopbackPort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function file(relative, change) {
  const path = join(copied, relative);
  const value = JSON.parse(await readFile(path, 'utf8'));
  change(value);
  await writeFile(path, JSON.stringify(value, null, 2) + '\n');
}

async function connect(endpoint) {
  const client = await Client.connect(endpoint);
  sockets.push(client);
  return client;
}

function configValue(state, type, id) {
  return state.config[type].find((item) => item.id === id);
}

function member(snapshot, playerId) {
  return snapshot.players.find((player) => player.playerId === playerId);
}

async function formMatch(endpoint, host, lobby, hostClass = 'assault') {
  const guest = await connect(endpoint);
  const joined = await guest.request('room.join', { roomCode: lobby.roomCode, name: '第二人' }, 'room.state');
  assert.deepEqual(joined.config, lobby.config);
  await host.request('player.selectClass', { classId: hostClass }, 'room.state');
  await guest.request('player.selectClass', { classId: 'assault' }, 'room.state');
  const initial = await host.request('match.start', {}, 'match.started');
  assert.equal(initial.configVersion, lobby.configVersion);
  assert.equal(initial.levelId, lobby.levelId);
  assert.equal(initial.durationMs, configValue(lobby, 'levels', lobby.levelId).durationMs);
  assert.equal(initial.remainingMs, initial.durationMs);
  return { endpoint, host, guest, lobby, joined, initial };
}

async function moveThrough(client, id, initial) {
  let state = initial;
  // Leave via the east side, then take the street around the south wall to the west.
  for (const [x, y] of [[1900, 900], [1900, 1120], [1250, 1120], [1250, 900]]) {
    const expires = Date.now() + 9000;
    for (;;) {
      const player = member(state, id);
      const dx = x - player.x;
      const dy = y - player.y;
      if (Math.hypot(dx, dy) < 3) break;
      assert.ok(Date.now() < expires, 'Could not reach ' + [x, y]);
      const scale = Math.max(24, Math.hypot(dx, dy));
      client.send('player.move', { dx: dx / scale, dy: dy / scale });
      const previous = state.tick;
      state = await client.wait('match.state', ({ tick }) => tick > previous);
    }
    client.send('player.move', { dx: 0, dy: 0 });
  }
}

async function shoot(client, id, prior, enemyId) {
  const player = member(prior, id);
  const enemy = prior.enemies.find((entry) => entry.enemyId === enemyId);
  const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  client.send('player.fire', { held: true, dx: (enemy.x - player.x) / distance, dy: (enemy.y - player.y) / distance });
  const snapshot = await client.wait('match.state', (state) =>
    state.tick > prior.tick && state.events.some((event) => event.type === 'shot' && event.playerId === id));
  client.send('player.fire', { held: false });
  const event = snapshot.events.find((entry) => entry.type === 'shot' && entry.playerId === id);
  assert.equal(event.enemyId, enemyId);
  return { snapshot, event };
}

async function checkCombat({ endpoint, host, guest, lobby, joined, initial }, checkAllocation = false) {
  const [first, second] = initial.players;
  const maximum = configValue(lobby, 'enemies', 'zombie_common').maxHp;
  const bonus = configValue(lobby, 'skills', 'assault_mark').params.bonusDamage;
  const base = configValue(lobby, 'skills', 'assault_rifle').params.damage;
  await Promise.all([
    moveThrough(host, first.playerId, initial),
    moveThrough(guest, second.playerId, initial),
  ]);

  const ready = await host.wait('match.state',
    ({ enemies }) => enemies.length === 1 && enemies[0].x >= 820, 80000);
  const target = ready.enemies[0];
  assert.equal(target.maxHp, maximum);
  assert.equal(target.hp, maximum);
  const marked = await shoot(host, first.playerId, ready, target.enemyId);
  assert.equal(marked.event.damage, base);
  assert.equal(marked.snapshot.enemies[0].markedByPlayerId, first.playerId);

  const followed = await shoot(guest, second.playerId, marked.snapshot, target.enemyId);
  assert.equal(followed.event.damage, base + bonus);
  assert.equal(followed.event.bonusDamage, bonus);
  assert.equal(followed.snapshot.enemies[0].hp, maximum - 2 * base - bonus);
  const hostView = await host.wait('match.state', ({ tick }) => tick === followed.snapshot.tick);
  assert.deepEqual(hostView, followed.snapshot);

  if (checkAllocation) {
    const won = await shoot(host, first.playerId, followed.snapshot, target.enemyId);
    assert.equal(won.snapshot.teamKills, 1);
    const winner = member(won.snapshot, first.playerId).progression;
    const partner = member(won.snapshot, second.playerId).progression;
    assert.equal(winner.kills, 1);
    assert.equal(partner.kills, 0);
    assert.equal(winner.xp, 30);
    assert.equal(partner.xp, 30);
    const requestId = 'wire-allocation';
    guest.send('player.allocate', { stat: 'vitality', requestId });
    guest.send('player.allocate', { stat: 'vitality', requestId });
    const applied = await guest.wait('player.allocated', (message) => message.requestId === requestId);
    assert.equal(applied.progression.stats.vitality, 1);
    assert.equal(applied.progression.unspentPoints, 0);
    assert.equal(applied.maxHp, 126);
    const duplicate = await guest.wait('error', (message) => message.requestId === requestId);
    assert.equal(duplicate.code, 'DUPLICATE_ALLOCATION');
    await guest.expectError('player.allocate', { stat: 'mobility' }, 'NO_STAT_POINTS');

    guest.close();
    await host.wait('room.state', (room) => room.players.some((player) =>
      player.playerId === second.playerId && player.connected === false));
    const restored = await connect(endpoint);
    const resumed = await restored.request('room.resume', {
      roomCode: joined.roomCode, resumeToken: joined.resumeToken,
    }, 'room.state');
    assert.equal(resumed.selfPlayerId, second.playerId);
    const state = await restored.wait('match.started');
    assert.deepEqual(member(state, second.playerId).progression, applied.progression);
    restored.send('player.allocate', { stat: 'mobility', requestId });
    const retried = await restored.wait('error', (message) => message.requestId === requestId);
    assert.equal(retried.code, 'DUPLICATE_ALLOCATION');
    console.log('A10  WebSocket allocation applied once, rejected replay and overspend, and restored recorded stats');
  }
  return { maxHp: maximum, bonusDamage: followed.event.bonusDamage, finalHp: followed.snapshot.enemies[0].hp };
}

async function checkSupportTiming({ host, guest, lobby }) {
  const skillId = 'commander_ammo_crate';
  const { params } = configValue(lobby, 'skills', skillId);
  const response = await host.request('player.useSkill', { skillId }, 'player.skillUsed');
  const frame = await guest.wait('match.state', ({ supportObjects }) =>
    supportObjects.some(({ supportId }) => supportId === response.supportId));
  const crate = frame.supportObjects.find(({ supportId }) => supportId === response.supportId);
  assert.equal(crate.amount, params.ammoAmount);
  assert.equal(crate.availableAtMs - (response.readyAtMs - params.cooldownMs), params.delayMs);
  assert.equal(crate.expiresAtMs - crate.availableAtMs, params.durationMs);
  assert.equal(response.usesRemaining, params.usesPerMatch - 1);
  for (const client of [host, guest]) await client.request('room.leave', {}, 'room.left');
  return { amount: params.ammoAmount, delayMs: params.delayMs };
}

try {
  await cp(original, copied, { recursive: true });
  await makeLegacyFixture(copied);
  const port = await loopbackPort();
  const endpoint = 'ws://127.0.0.1:' + port + '/ws';
  server = spawn(binary, ['--config-dir', copied, '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  serverExit = once(server, 'exit');
  let diagnostics = '';
  server.stderr.setEncoding('utf8').on('data', (chunk) => { diagnostics += chunk; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('LongNight server failed to listen')), 5000);
    server.once('error', (error) => { clearTimeout(timer); reject(error); });
    server.stdout.setEncoding('utf8').once('data', (line) => {
      clearTimeout(timer);
      if (line.includes(endpoint)) resolve();
      else reject(new Error(line));
    });
  });

  const oldHost = await connect(endpoint);
  const originalLobby = await oldHost.request('room.create', { name: '旧房' }, 'room.state');
  const originalName = configValue(originalLobby, 'classes', 'assault').name;
  const oldSupportHost = await connect(endpoint);
  const oldSupportLobby = await oldSupportHost.request('room.create', { name: '旧版支援' }, 'room.state');
  await file('classes/assault.json', (item) => { item.name += '·热更'; });
  await file('enemies/zombie_common.json', (item) => { item.maxHp += 40; item.xpReward = 30; });
  await file('skills/assault_mark.json', (item) => { item.params.bonusDamage += 9; });
  await file('levels/garage_night.json', (item) => { item.durationMs += 10000; });
  await file('skills/commander_ammo_crate.json', (item) => {
    item.params.ammoAmount += 7;
    item.params.delayMs += 450;
  });

  const newHost = await connect(endpoint);
  const updatedLobby = await newHost.request('room.create', { name: '新房' }, 'room.state');
  assert.notEqual(updatedLobby.configVersion, originalLobby.configVersion);
  assert.equal(configValue(originalLobby, 'classes', 'assault').name, originalName);
  assert.equal(configValue(updatedLobby, 'classes', 'assault').name, originalName + '·热更');
  const newSupportHost = await connect(endpoint);
  const newSupportLobby = await newSupportHost.request('room.create', { name: '新版支援' }, 'room.state');
  const [oldRoom, newRoom, oldSupport, newSupport] = await Promise.all([
    formMatch(endpoint, oldHost, originalLobby),
    formMatch(endpoint, newHost, updatedLobby),
    formMatch(endpoint, oldSupportHost, oldSupportLobby, 'commander'),
    formMatch(endpoint, newSupportHost, newSupportLobby, 'commander'),
  ]);
  const [oldBox, newBox] = await Promise.all([checkSupportTiming(oldSupport), checkSupportTiming(newSupport)]);
  assert.equal(newBox.amount - oldBox.amount, 7);
  assert.equal(newBox.delayMs - oldBox.delayMs, 450);
  console.log('A09  deployed ammo and delivery delay pinned per room ' + JSON.stringify({ oldBox, newBox }));

  assert.equal(newRoom.initial.durationMs - oldRoom.initial.durationMs, 10000);
  const sniperPath = join(copied, 'classes/sniper.json');
  const originalSniper = await readFile(sniperPath, 'utf8');
  await file('classes/sniper.json', (item) => { item.skillIds[0] = 'missing_example'; });
  const invalid = await connect(endpoint);
  const error = await invalid.expectError('room.create', { name: '失效配置测试' }, 'CONFIG_INVALID');
  assert.equal(error.file, 'classes/sniper.json');
  assert.equal(error.field, 'skillIds[0]');
  console.log('A09  new room rejected invalid reference ' + error.file + ' [' + error.field + ']');

  await writeFile(sniperPath, originalSniper);
  const ammoPath = join(copied, 'skills/commander_ammo_crate.json');
  const validAmmo = await readFile(ammoPath, 'utf8');
  await file('skills/commander_ammo_crate.json', (item) => { item.params.delayMs = -1; });
  const badSkill = await invalid.expectError('room.create', { name: '失效支援配置' }, 'CONFIG_INVALID');
  assert.equal(badSkill.file, 'skills/commander_ammo_crate.json');
  assert.equal(badSkill.field, 'params.delayMs');
  await writeFile(ammoPath, validAmmo);
  await file('levels/garage_night.json', (item) => {
    item.waves[0].batches[0].groups[0].enemyId = 'missing_example';
  });
  const badEnemy = await invalid.expectError('room.create', { name: '失效波次引用' }, 'CONFIG_INVALID');
  assert.equal(badEnemy.file, 'levels/garage_night.json');
  assert.equal(badEnemy.field, 'waves[0].batches[0].groups[0].enemyId');
  console.log('A09  new room rejected invalid wave enemy ' + badEnemy.file + ' [' + badEnemy.field + ']');

  const [oldValues, newValues] = await Promise.all([checkCombat(oldRoom), checkCombat(newRoom, true)]);
  assert.equal(newValues.maxHp - oldValues.maxHp, 40);
  assert.equal(newValues.bonusDamage - oldValues.bonusDamage, 9);
  assert.match(diagnostics, /classes\/sniper\.json \[skillIds\[0\]\]/);
  assert.equal(server.exitCode, null);
  assert.ok(diagnostics.includes('levels/garage_night.json [waves[0].batches[0].groups[0].enemyId]'));
  console.log('A09  one server process, two clients per room, duration ' +
    oldRoom.initial.durationMs + ' ms / ' + newRoom.initial.durationMs + ' ms');
  console.log('old ' + originalLobby.configVersion + ' ' + originalName + ' ' + JSON.stringify(oldValues));
  console.log('new ' + updatedLobby.configVersion + ' ' + originalName + '·热更 ' + JSON.stringify(newValues));
} finally {
  for (const socket of sockets) socket.close();
  if (server?.pid && server.exitCode === null) server.kill('SIGTERM');
  if (serverExit) await serverExit.catch(() => {});
  await rm(temporary, { recursive: true, force: true });
}
