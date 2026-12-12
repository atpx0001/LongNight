import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { botClasses, createBot } from '../index.mjs';
import { navigation } from '../navigation.mjs';

function catalog(folder) {
  const dir = new URL('../../config/' + folder + '/', import.meta.url);
  return readdirSync(dir).filter(n => n.endsWith('.json')).map(n => JSON.parse(readFileSync(new URL(n, dir))));
}

const level = { id: 'test', progression: { stats: { firepower: { cap: 3 }, vitality: { cap: 3 }, mobility: { cap: 3 } } } };
const config = { classes: catalog('classes'), skills: catalog('skills'), enemies: catalog('enemies'), levels: [level] };
const mate = { playerId: 'ally', classId: 'gunner', x: 565, y: 515, hp: 125, maxHp: 125, ammo: 60, connected: true };
const enemy = (id, x, y, fields = {}) => ({ enemyId: id, kindId: 'zombie_common', x, y, hp: 100, maxHp: 100,
  markedUntilMs: 0, slowedUntilMs: 0, targetPlayerId: 'ally', state: 'active', ...fields });
const input = (commands, type) => commands.find(command => command.type === 'player.' + type);

function seat(classId, locked = config) {
  const room = { roomCode: '123456', configVersion: 'test', config: locked, levelId: 'test', selfPlayerId: 'me',
    players: [{ playerId: 'me', classId }, { playerId: 'ally', classId: 'gunner' }] };
  const def = locked.classes.find(c => c.id === classId);
  const own = locked.skills.filter(s => def.skillIds.includes(s.id));
  const skills = own.filter(s => s.kind === 'active' && s.effectType !== 'hitscanShot').map(s => ({
    skillId: s.id, state: 'ready', readyAtMs: 0, remainingMs: 0, blockedReason: null, usesRemaining: s.params.usesPerMatch ?? null,
  }));
  const player = { playerId: 'me', classId, x: 500, y: 500, facing: { x: 1, y: 0 },
    hp: def.maxHp, maxHp: def.maxHp, ammo: def.startingAmmo, damage: own.find(s => s.effectType === 'hitscanShot').params.damage,
    activeSkills: skills, connected: true };
  const bot = createBot(room);
  return { skills, act(ms, { self, allies = [], ...rest } = {}) {
    return bot.step({ type: ms === 0 ? 'match.started' : 'match.state', roomCode: room.roomCode, configVersion: 'test',
      tick: Math.floor(ms / 50), elapsedMs: ms, world: { width: 2400, height: 2000 },
      map: ms === 0 ? { walls: [], playerRadius: 18, vision: { halfAngleDeg: 60 } } : undefined,
      players: [{ ...player, ...self }, ...allies], enemies: [], ...rest });
  } };
}

test('each room class has a separate policy and only emits game inputs', () => {
  assert.deepEqual([...botClasses].sort(), config.classes.map(c => c.id).sort());
  for (const id of botClasses) {
    const outputs = seat(id).act(0, { enemies: [enemy('seen', 760, 515)] });
    assert.equal(input(outputs, 'fire').held, true, id);
    for (const cmd of outputs) {
      assert.match(cmd.type, /^player\.(move|fire|look|interact|allocate|useSkill)$/);
      if ('dx' in cmd) assert(Math.hypot(cmd.dx, cmd.dy) <= 1.000001);
      if (cmd.type === 'player.useSkill') assert.deepEqual(Object.keys(cmd).sort(), ['requestId', 'skillId', 'type']);
    }
  }
});

test('assault spreads marks, sniper interrupts a windup, gunner retargets before a slow expires', () => {
  const first = enemy('nearest', 735, 500);
  const other = enemy('other', 695, 710);
  const aimedAtOther = (id, a, b) => {
    const fire = input(seat(id).act(0, { allies: [mate], enemies: [a, b] }), 'fire');
    assert(fire.held && fire.dy > 0.65, id);
  };
  aimedAtOther('assault', { ...first, markedUntilMs: 2400, markedByPlayerId: 'me' }, other);
  aimedAtOther('sniper', first, { ...other, action: { kind: 'charge', phase: 'windup' } });
  aimedAtOther('gunner', { ...first, slowedUntilMs: 1200 }, other);
});

test('fire stops when a target leaves the personal snapshot, including between decision ticks', () => {
  const s = seat('sniper');
  assert(input(s.act(0, { enemies: [enemy('seen', 860, 510)] }), 'fire').held);
  const lost = s.act(50, { team: [{ playerId: 'ally', hp: 12, maxHp: 125, downed: false }] });
  assert.equal(input(lost, 'fire').held, false);
  assert(input(lost, 'look').held);
  assert.deepEqual(s.act(50), []);
  assert.deepEqual(s.act(200, { roomCode: '000000' }), []);
  assert.deepEqual(s.act(200, { self: { downed: true } }), []);
  assert.deepEqual(s.act(300, { self: { connected: false } }), []);
  assert.deepEqual(s.act(400, { type: 'match.ended' }), []);
  assert.deepEqual(s.act(500), []);
});

test('room configuration controls weapon range, support identity and upgrade caps', () => {
  const locked = structuredClone(config);
  locked.skills.find(s => s.id === 'medic_carbine').params.range = 90;
  locked.skills.find(s => s.id === 'medic_heal').id = 'first_aid_v2';
  locked.classes.find(c => c.id === 'medic').skillIds = ['medic_carbine', 'first_aid_v2'];
  locked.levels[0].progression.stats.mobility.cap = 0;
  const commands = seat('medic', locked).act(0, { enemies: [enemy('far', 800, 500)],
    self: { hp: 70, progression: { unspentPoints: 1, stats: { firepower: 0, mobility: 0, vitality: 0 } } } });
  assert.equal(input(commands, 'fire').held, false);
  assert.equal(input(commands, 'useSkill').skillId, 'first_aid_v2');
  assert.equal(input(commands, 'allocate').stat, 'vitality');
});

test('medic treats visible wounds and approaches a patient outside the configured range', () => {
  const hidden = seat('medic').act(0, { team: [{ playerId: 'ally', hp: 5, maxHp: 125 }] });
  assert.equal(input(hidden, 'useSkill'), undefined);
  const s = seat('medic'), patient = { ...mate, hp: 55 };
  const approach = s.act(0, { allies: [{ ...patient, x: 840 }],
    self: { activeSkills: s.skills.map(slot => ({ ...slot, blockedReason: 'no_heal_target' })) } });
  assert(input(approach, 'move').dx > 0.95);
  assert.equal(input(approach, 'useSkill'), undefined);
  const heal = input(s.act(100, { allies: [patient] }), 'useSkill');
  assert.equal(heal.skillId, 'medic_heal');
  assert.equal(input(s.act(200, { allies: [patient] }), 'useSkill'), undefined);
});

test('engineer covers an approaching enemy and avoids an overlapping live field', () => {
  const enemies = [enemy('runner', 752, 500)];
  assert.equal(input(seat('engineer').act(0, { enemies }), 'useSkill').skillId, 'engineer_slow_device');
  const protectedZone = { x: 495, y: 504, radius: 110, expiresAtMs: 10000 };
  assert.equal(input(seat('engineer').act(0, { enemies, slowFields: [protectedZone] }), 'useSkill'), undefined);
  assert.equal(input(seat('engineer').act(0), 'useSkill'), undefined);
});

test('commander calls each crate independently and respects blocks, charges and public voucher cap', () => {
  const s = seat('commander');
  const ammo = input(s.act(0, { allies: [{ ...mate, ammo: 2 }] }), 'useSkill');
  const supply = input(s.act(100, { allies: [mate], teamSupplyVouchers: 0, teamSupplyVoucherCap: 2 }), 'useSkill');
  assert.equal(ammo.skillId, 'commander_ammo_crate');
  assert.equal(supply.skillId, 'commander_supply_crate');
  assert.notEqual(ammo.requestId, supply.requestId);
  const full = s.act(1200, { self: { ammo: 0, activeSkills: s.skills.map(slot =>
    slot.skillId === ammo.skillId ? { ...slot, usesRemaining: 0, state: 'exhausted' } : slot) },
    teamSupplyVouchers: 2, teamSupplyVoucherCap: 2 });
  assert.equal(input(full, 'useSkill'), undefined);
  const blocked = s.act(1400, { self: { ammo: 0, activeSkills: s.skills.map(slot => ({ ...slot, blockedReason: 'max_active' })) } });
  assert.equal(input(blocked, 'useSkill'), undefined);
});

test('search and crate pickup use a press edge, while rescue holds and keeps facing the casualty', () => {
  const site = { supplyId: 'seen-ammo', x: 570, y: 515, kind: 'ammo', availableAtMs: 30000, voucherAvailable: true };
  const s = seat('gunner');
  const start = s.act(0, { self: { ammo: 2, interaction: { kind: 'ammo', targetId: site.supplyId } },
    supplies: [site], teamSupplyVouchers: 1 });
  assert.equal(input(start, 'interact').held, true);
  for (const ms of [100, 700, 1400]) {
    const searching = s.act(ms, { self: { ammo: 2, search: { supplyId: site.supplyId } }, supplies: [site] });
    assert(!input(searching, 'interact')?.held);
    assert.equal(input(searching, 'move').dx, 0);
  }
  const box = { supportId: 'box', kind: 'supply_crate', state: 'available', x: 510, y: 505, pickupRange: 100, expiresAtMs: 9000 };
  const pick = s.act(1700, { self: { interaction: { kind: 'support', targetId: 'box' } }, supportObjects: [box] });
  assert.equal(input(pick, 'interact').held, true);
  for (let ms = 1800; ms <= 4900; ms += 100) {
    const rescue = s.act(ms, { allies: [{ ...mate, downed: true, hp: 0 }], supportObjects: [box],
      enemies: [enemy('distant', 910, 500)], self: { interaction: { kind: 'rescue', targetId: 'ally' } } });
    assert(input(rescue, 'interact').held && input(rescue, 'look').held);
    assert.equal(input(rescue, 'fire').held, false);
  }
  assert.equal(input(s.act(5000), 'interact').held, false);
});

test('a closed door blocks shots and routes movement around its padded footprint', () => {
  const from = { x: 500, y: 500 }, to = { x: 800, y: 500 };
  const map = { walls: [], door: { x: 600, y: 420, width: 20, height: 140 }, playerRadius: 18 };
  const world = { width: 2000, height: 2000 };
  const closed = navigation(map, world, true), open = navigation(map, world, false);
  assert.equal(closed.clear(from, to), false);
  const turn = closed.waypoint(from, to);
  assert(turn && closed.canWalk(from, turn) && turn.y !== to.y);
  assert.deepEqual(open.waypoint(from, to), to);
  const s = seat('sniper'), enemies = [enemy('target', to.x, to.y)];
  assert.equal(input(s.act(0, { enemies, map, door: { closed: true } }), 'fire').held, false);
  assert.equal(input(s.act(100, { enemies, door: { closed: false } }), 'fire').held, true);
});

test('an ammo route sends the bot to the current waypoint and clears stale exact site memory', () => {
  const s = seat('gunner');
  const low = { ammo: 2 };
  const east = { supplyId: 'east-ammo', side: 'east', x: 740, y: 560 };
  const west = { supplyId: 'west-ammo', side: 'west', x: 300, y: 500 };
  const seenEast = { supplyId: east.supplyId, kind: 'ammo', x: 650, y: 500, active: true, availableAtMs: 0 };
  const seenWest = { supplyId: west.supplyId, kind: 'ammo', x: 210, y: 500, active: true, availableAtMs: 0 };
  assert.equal(input(s.act(0, { self: low, ammoWaypoint: east, supplies: [seenEast] }), 'move').dy, 0);
  const switched = s.act(100, { self: low, ammoWaypoint: west, supplies: [{ ...seenEast, active: false }] });
  assert.ok(input(switched, 'move').dx < 0);
  assert.equal(input(switched, 'interact'), undefined);
  const scout = s.act(200, { self: { ...low, x: west.x }, ammoWaypoint: west });
  assert.ok(input(scout, 'look').dx < 0);
  const search = s.act(300, { self: { ...low, x: west.x, interaction: { kind: 'ammo', targetId: west.supplyId } },
    ammoWaypoint: west, supplies: [seenWest] });
  assert.equal(input(search, 'interact').held, true);
  const returnEast = s.act(400, { self: low, ammoWaypoint: east });
  assert.ok(input(returnEast, 'move').dx > 0 && input(returnEast, 'move').dy > 0);
  assert.equal(input(returnEast, 'interact').held, false);
});

test('a stocked commander leaves the opening ammo crate for a teammate, then retrieves an unclaimed box', () => {
  const box = { supportId: 'ammo', ownerPlayerId: 'me', kind: 'ammo_crate', state: 'available',
    x: 516, y: 508, pickupRange: 100, availableAtMs: 0, expiresAtMs: 20000 };
  const self = { interaction: { kind: 'support', targetId: 'ammo' } };
  const frame = { self, supportObjects: [box], team: [{ playerId: 'ally', connected: true, downed: false }] };
  const commander = seat('commander');
  assert.equal(input(commander.act(0, frame), 'interact'), undefined);
  const gunner = seat('gunner');
  assert(input(gunner.act(0, { self, supportObjects: [{ ...box, ownerPlayerId: 'other' }] }), 'interact').held);
  assert(input(commander.act(5200, frame), 'interact').held);
});
