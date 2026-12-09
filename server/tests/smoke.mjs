import assert from 'node:assert/strict';
import { Client } from './wire-client.mjs';

const endpoint = process.argv[2] ?? 'ws://127.0.0.1:8765/ws';
const clients = [];
async function openClient() {
  const client = await Client.connect(endpoint);
  clients.push(client);
  return client;
}

function position(snapshot, id) {
  return snapshot.players.find(({ playerId }) => playerId === id);
}

async function checkLobby(size) {
  const host = await openClient();
  const roster = [host];
  const created = await host.request('room.create', { name: '房主' }, 'room.state');
  const { roomCode, hostPlayerId } = created;
  assert.match(roomCode, /^\d{6}$/);
  assert.equal(created.selfPlayerId, hostPlayerId);
  assert.equal(created.players[0].classId, null);
  for (const id of ['assault', 'sniper', 'gunner', 'medic', 'engineer', 'commander']) {
    assert.ok(created.config.classes.some((definition) => definition.id === id));
  }
  await host.request('player.selectClass', { classId: 'assault' }, 'room.state');
  await host.expectError('match.start', {}, 'NOT_ENOUGH_PLAYERS');
  await host.expectError('room.create', { name: '重复建房' }, 'ALREADY_IN_ROOM');

  for (let i = 1; i < size; ++i) {
    const guest = await openClient();
    roster.push(guest);
    const lobby = await guest.request('room.join', { roomCode, name: '队友 ' + i }, 'room.state');
    assert.equal(lobby.players.length, i + 1);
    assert.notEqual(lobby.selfPlayerId, hostPlayerId);
    assert.equal(lobby.hostPlayerId, hostPlayerId);
  }

  await roster[1].expectError('match.start', {}, 'NOT_HOST');
  await host.expectError('match.start', {}, 'CLASSES_REQUIRED');
  for (const guest of roster.slice(1)) {
    await guest.request('player.selectClass', { classId: 'assault' }, 'room.state');
  }

  const outsider = await openClient();
  if (size === 4) {
    await outsider.expectError('room.join', { roomCode, name: '第五人' }, 'ROOM_FULL');
  }
  const started = await host.request('match.start', {}, 'match.started');
  const { requestId, ...initial } = started;
  assert.ok(requestId);
  assert.equal(started.players.length, size);
  assert.equal(started.tick, 0);
  assert.equal(started.elapsedMs, 0);
  assert.equal(started.levelId, 'garage_night');
  assert.equal(started.durationMs, 480000);
  assert.equal(started.remainingMs, started.durationMs);
  assert.equal(started.maxAliveEnemies, 5 * size);
  assert.deepEqual(started.waves.map(({ planned }) => planned), [2, 3, 4, 5, 6, 7].map((batches) => batches * size));
  assert.deepEqual(started.world, { width: 3200, height: 1800 });

  for (const member of roster) {
    if (member !== host) {
      assert.deepEqual(await member.wait('match.started'), initial);
    }
    const lobby = await member.wait('room.state', ({ phase }) => phase === 'running');
    assert.equal(lobby.hostPlayerId, hostPlayerId);
    assert.deepEqual(lobby.players.map(({ playerId }) => playerId),
      initial.players.map(({ playerId }) => playerId));
    assert.ok(lobby.players.every(({ classId }) => classId === 'assault'));
  }
  await outsider.expectError('room.join', { roomCode, name: '开局后加入' }, 'WRONG_PHASE');
  outsider.close();

  console.log('A01  ' + size + ' players, room ' + roomCode + ', lobby and start rules passed');
  return { roster, started };
}

async function checkMovement([left, right], initial) {
  const [leftSpawn, rightSpawn] = initial.players;
  await left.expectError('player.move', { dx: 2, dy: 0 }, 'INVALID_MESSAGE');
  await left.expectError('player.allocate', { stat: 'firepower' }, 'NO_STAT_POINTS');
  await left.expectError('player.allocate', { stat: 'unknown' }, 'INVALID_MESSAGE');
  left.send('player.move', { dx: 1, dy: 0, x: -9999, playerId: rightSpawn.playerId });
  right.send('player.move', { dx: -1, dy: 0 });

  const crossing = await left.wait('match.state', (event) =>
    position(event, leftSpawn.playerId).x > position(event, rightSpawn.playerId).x);
  assert.deepEqual(await right.wait('match.state', ({ tick }) => tick === crossing.tick), crossing);
  assert.equal(position(crossing, leftSpawn.playerId).y, leftSpawn.y);
  assert.equal(position(crossing, rightSpawn.playerId).y, rightSpawn.y);
  assert.equal(crossing.elapsedMs + crossing.remainingMs, initial.durationMs);

  left.send('player.move', { dx: 0, dy: 0 });
  // The other player stops sending input, so the previous direction expires.
  const settled = await right.wait('match.state', ({ elapsedMs }) => elapsedMs > crossing.elapsedMs + 525);
  const later = await right.wait('match.state', ({ elapsedMs }) => elapsedMs > settled.elapsedMs + 100);
  assert.deepEqual(later.players, settled.players);
  assert.deepEqual(await left.wait('match.state', ({ tick }) => tick === later.tick), later);
  const leftDelta = position(later, leftSpawn.playerId).x - leftSpawn.x;
  const rightDelta = rightSpawn.x - position(later, rightSpawn.playerId).x;
  assert.ok(leftDelta > 60 && leftDelta <= 120);
  assert.equal(rightDelta, 120);
  assert.ok(later.remainingMs < crossing.remainingMs);

  const departed = await left.request('room.leave', {}, 'room.left');
  const remaining = await right.wait('room.state', ({ hostPlayerId }) => hostPlayerId === rightSpawn.playerId);
  assert.equal(remaining.roomCode, departed.roomCode);
  assert.equal(remaining.phase, 'running');
  assert.equal(remaining.players.length, 1);
  const afterLeave = await right.wait('match.state', ({ players }) => players.length === 1);
  assert.equal(afterLeave.players[0].playerId, rightSpawn.playerId);
  assert.ok(afterLeave.tick > later.tick);

  console.log('A02  shared crossing at tick ' + crossing.tick + ', movement ' +
    leftDelta.toFixed(1) + ' px / ' + rightDelta.toFixed(1) + ' px, stop and timeout passed');
}

try {
  const unknown = await openClient();
  await unknown.expectError('room.join', { roomCode: '000000', name: '查无此房' }, 'ROOM_NOT_FOUND');
  unknown.socket.send('{');
  assert.equal((await unknown.wait('error', ({ code }) => code === 'INVALID_JSON')).code, 'INVALID_JSON');
  unknown.socket.send('[]');
  assert.equal((await unknown.wait('error', ({ code }) => code === 'INVALID_MESSAGE')).code, 'INVALID_MESSAGE');
  unknown.close();

  const two = await checkLobby(2);
  await checkMovement(two.roster, two.started);
  for (const size of [3, 4]) {
    const { roster } = await checkLobby(size);
    roster.forEach((client) => client.close());
  }
  console.log('LongNight WebSocket smoke passed');
} finally {
  for (const client of clients) {
    client.close();
  }
}
