import assert from 'node:assert/strict';
import { Client } from './wire-client.mjs';

const endpoint = process.argv[2] ?? 'ws://127.0.0.1:8767/ws';
const clients = [];
const requiredClasses = ['assault', 'sniper', 'gunner', 'medic', 'engineer', 'commander'];
const ammoSkill = 'commander_ammo_crate';
const supplySkill = 'commander_supply_crate';
const loadingId = 'loading-ammo';

async function connect() {
  const client = await Client.connect(endpoint);
  clients.push(client);
  return client;
}

function tap(client) {
  client.send('player.interact', { held: true });
  client.send('player.interact', { held: false });
}

const member = (snapshot, id) => snapshot.players.find((player) => player.playerId === id);
const ability = (snapshot, id, skillId) => member(snapshot, id).activeSkills.find((skill) => skill.skillId === skillId);
const object = (snapshot, id) => snapshot.supportObjects.find((support) => support.supportId === id);
const site = (snapshot, id) => snapshot.supplies.find((supply) => supply.supplyId === id);
const after = (client, tick, predicate = () => true) =>
  client.wait('match.state', (frame) => frame.tick > tick && predicate(frame), 6500);

async function moveTo(client, id, state, x, y) {
  const deadline = Date.now() + 8000;
  for (;;) {
    const player = member(state, id);
    const dx = x - player.x;
    const dy = y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 3) break;
    assert.ok(Date.now() < deadline, 'Unable to reach the requested waypoint');
    const divisor = Math.max(24, distance);
    client.send('player.move', { dx: dx / divisor, dy: dy / divisor });
    state = await after(client, state.tick);
  }
  client.send('player.move', { dx: 0, dy: 0 });
  return state;
}

try {
  const [commander, engineer, medic] = await Promise.all([connect(), connect(), connect()]);
  const created = await commander.request('room.create', { name: 'Support host' }, 'room.state');
  const roomCode = created.roomCode;
  for (const id of requiredClasses) assert.ok(created.config.classes.some(({ id: value }) => value === id));
  await commander.expectError('player.useSkill', { skillId: ammoSkill }, 'WRONG_PHASE');
  const engineerRoom = await engineer.request('room.join', { roomCode, name: 'Engineer guest' }, 'room.state');
  const medicRoom = await medic.request('room.join', { roomCode, name: 'Medic guest' }, 'room.state');
  const commanderId = created.selfPlayerId;
  const engineerId = engineerRoom.selfPlayerId;
  for (const [client, classId] of [[commander, 'commander'], [engineer, 'engineer'], [medic, 'medic']]) {
    await client.request('player.selectClass', { classId }, 'room.state');
  }

  const initial = await commander.request('match.start', {}, 'match.started');
  assert.equal(initial.durationMs, 480000);
  assert.equal(initial.waves.length, 6);
  assert.equal(initial.teamSupplyVoucherCap, 2);
  assert.equal(ability(initial, medicRoom.selfPlayerId, 'medic_heal').blockedReason, 'no_heal_target');
  assert.deepEqual(member(initial, commanderId).activeSkills.map(({ skillId, usesRemaining }) =>
    [skillId, usesRemaining]), [[ammoSkill, 4], [supplySkill, 3]]);
  await medic.expectError('player.useSkill', { skillId: 'medic_heal' }, 'NO_HEAL_TARGET');
  await medic.expectError('player.useSkill', { skillId: ammoSkill }, 'SKILL_NOT_AVAILABLE');
  await engineer.expectError('player.useSkill', {
    skillId: 'engineer_slow_device', target: { x: 4, y: 8 },
  }, 'INVALID_SKILL_TARGET');

  const device = await engineer.request('player.useSkill', {
    skillId: 'engineer_slow_device',
  }, 'player.skillUsed');
  const fieldFrame = await after(engineer, initial.tick,
    (frame) => frame.slowFields.some(({ fieldId }) => fieldId === device.fieldId));
  const slow = fieldFrame.slowFields[0];
  assert.equal(slow.x, member(initial, engineerId).x);
  assert.equal(slow.y, member(initial, engineerId).y);
  assert.equal(slow.speedMultiplier, 0.65);
  const nearCommander = await moveTo(engineer, engineerId, fieldFrame, member(initial, commanderId).x + 55, 900);

  const supply = await commander.request('player.useSkill', { skillId: supplySkill }, 'player.skillUsed');
  const ammo = await commander.request('player.useSkill', { skillId: ammoSkill }, 'player.skillUsed');
  const waiting = await after(engineer, nearCommander.tick, (frame) => object(frame, ammo.supportId)?.state === 'waiting');
  const ammoBox = object(waiting, ammo.supportId);
  const supplyBox = object(waiting, supply.supportId);
  assert.equal(ammo.usesRemaining, 3);
  assert.equal(supply.usesRemaining, 2);
  assert.equal(ammoBox.availableAtMs, ammo.readyAtMs - 65000 + 600);
  assert.equal(supplyBox.availableAtMs, supply.readyAtMs - 105000 + 1000);
  assert.equal(ammoBox.expiresAtMs - ammoBox.availableAtMs, 20000);
  assert.equal(supplyBox.expiresAtMs - supplyBox.availableAtMs, 25000);
  assert.equal(ammoBox.x, member(waiting, commanderId).x);
  assert.equal(ammoBox.y, member(waiting, commanderId).y);
  tap(engineer);
  const preDelivery = await after(engineer, waiting.tick);
  assert.equal(member(preDelivery, engineerId).ammo, 54);
  assert.equal(preDelivery.teamSupplyVouchers, 0);
  await commander.expectError('player.useSkill', { skillId: ammoSkill }, 'SKILL_COOLDOWN');

  const landed = await after(engineer, preDelivery.tick, (frame) => object(frame, ammo.supportId)?.state === 'available');
  tap(engineer);
  const armed = await after(engineer, landed.tick, (frame) => object(frame, ammo.supportId)?.state === 'claimed');
  assert.equal(member(armed, engineerId).ammo, 72);
  assert.equal(object(armed, ammo.supportId).claimedByPlayerId, engineerId);
  assert.equal(member(armed, commanderId).ammo, 42);
  assert.deepEqual(await medic.wait('match.state', ({ tick }) => tick === armed.tick), armed);

  commander.close();
  await engineer.wait('room.state', (frame) => frame.players.some(
    ({ playerId, connected }) => playerId === commanderId && !connected));
  const restored = await connect();
  const resumed = await restored.request('room.resume', {
    roomCode, resumeToken: created.resumeToken,
  }, 'room.state');
  assert.equal(resumed.selfPlayerId, commanderId);
  const resumeFrame = await restored.wait('match.started');
  assert.equal(ability(resumeFrame, commanderId, ammoSkill).usesRemaining, 3);
  assert.equal(ability(resumeFrame, commanderId, supplySkill).usesRemaining, 2);
  assert.equal(object(resumeFrame, ammo.supportId).state, 'claimed');
  restored.send('player.useSkill', { skillId: ammoSkill, requestId: ammo.requestId });
  const replay = await restored.wait('error', ({ requestId }) => requestId === ammo.requestId);
  assert.equal(replay.code, 'DUPLICATE_SKILL_REQUEST');

  const supplyReady = await after(engineer, armed.tick, (frame) => object(frame, supply.supportId)?.state === 'available');
  tap(engineer);
  let state = await after(engineer, supplyReady.tick, (frame) => object(frame, supply.supportId)?.state === 'claimed');
  assert.equal(state.teamSupplyVouchers, 1);
  assert.equal(member(state, engineerId).ammo, 72);

  state = await moveTo(engineer, engineerId, state, 1900, 900);
  state = await moveTo(engineer, engineerId, state, 2065, 935);
  tap(engineer);
  const ordinaryStarted = await after(engineer, state.tick,
    (frame) => member(frame, engineerId).search?.supplyId === loadingId);
  assert.equal(member(ordinaryStarted, engineerId).search.useVoucher, false);
  const ordinary = await after(engineer, ordinaryStarted.tick, (frame) => frame.searchesCompleted === 1);
  const naturalDeadline = site(ordinary, loadingId).availableAtMs;
  assert.equal(ordinary.teamSupplyVouchers, 1);
  assert.equal(member(ordinary, engineerId).ammo, 156);

  tap(engineer);
  const firstVoucherSearch = await after(engineer, ordinary.tick,
    (frame) => member(frame, engineerId).search?.useVoucher === true);
  assert.equal(firstVoucherSearch.teamSupplyVouchers, 1);
  tap(engineer);
  const cancelled = await after(engineer, firstVoucherSearch.tick,
    (frame) => frame.events.some(({ type, reason }) => type === 'searchCancelled' && reason === 'cancelled'));
  assert.equal(cancelled.teamSupplyVouchers, 1);
  assert.equal(member(cancelled, engineerId).ammo, 156);
  assert.equal(site(cancelled, loadingId).availableAtMs, naturalDeadline);

  tap(engineer);
  const voucher = await after(engineer, cancelled.tick, (frame) => frame.searchesCompleted === 2);
  assert.equal(voucher.teamSupplyVouchers, 0);
  assert.equal(member(voucher, engineerId).ammo, 240);
  assert.equal(site(voucher, loadingId).availableAtMs, naturalDeadline);
  assert.equal(site(voucher, loadingId).voucherAvailable, false);
  assert.ok(voucher.events.some(({ type, usedVoucher }) => type === 'supplyUsed' && usedVoucher));
  assert.deepEqual(await medic.wait('match.state', ({ tick }) => tick === voucher.tick), voucher);

  let medicState = await medic.wait('match.state', ({ tick }) => tick >= voucher.tick);
  medicState = await moveTo(medic, medicRoom.selfPlayerId, medicState, member(medicState, commanderId).x + 90, 900);
  const wounded = await medic.wait('match.state', (frame) => {
    const ally = member(frame, commanderId);
    return frame.tick > medicState.tick && ally.hp > 0 && ally.hp < ally.maxHp &&
      ability(frame, medicRoom.selfPlayerId, 'medic_heal').blockedReason === null;
  }, 43000);
  const heal = await medic.request('player.useSkill', { skillId: 'medic_heal' }, 'player.skillUsed');
  assert.equal(heal.targetPlayerId, commanderId);
  assert.ok(heal.amount > 0);
  const healed = await after(engineer, wounded.tick,
    (frame) => frame.events.some(({ type, targetPlayerId }) => type === 'skillHealed' && targetPlayerId === commanderId));
  assert.ok(member(healed, commanderId).hp > member(wounded, commanderId).hp);
  console.log('A11  real heal restored ' + heal.amount + ' HP to the wounded teammate');

  console.log('A11  room ' + roomCode + ', six classes, delayed crates, one actual 18-round pickup, reconnect and replay');
  console.log('A11  ordinary search kept the voucher, cancellation kept it, retry consumed exactly one; original cooldown unchanged');
  console.log('Config ' + created.configVersion);
  await Promise.all([restored, engineer, medic].map((client) => client.request('room.leave', {}, 'room.left')));
} finally {
  for (const client of clients) client.close();
}
