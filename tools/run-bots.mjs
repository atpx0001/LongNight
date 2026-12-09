import { parseArgs } from 'node:util';
import { botClasses, createBot } from '../shared/bots/index.mjs';
import { Client } from '../server/tests/wire-client.mjs';

const usage = 'node tools/run-bots.mjs [--smoke-seconds N] [ws://127.0.0.1:8765/ws [classId classId ...]]';
const { values, positionals } = parseArgs({
  allowPositionals: true, options: { 'smoke-seconds': { type: 'string' }, help: { type: 'boolean' } },
});

function watchSeat(client, classId, stopAt, fail) {
  const complete = Promise.withResolvers();
  const report = { classId, travelled: 0, shots: 0, hits: 0, casts: {}, pickups: {}, searches: 0, revives: 0, upgrades: 0, errors: {} };
  const count = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
  let room, bot, previous, finished = false;
  // Each observer feeds exactly one socket into one bot. Only the driver sees
  // the separate per-seat reports, after decisions have already been sent.
  client.socket.addEventListener('message', ({ data }) => {
    if (finished) return;
    try {
      const msg = JSON.parse(data);
      if (msg.type === 'room.state') { room = msg; return; }
      if (msg.type === 'error') {
        if (!msg.requestId?.startsWith('bot-')) throw new Error(classId + ': ' + msg.code + ' ' + msg.message);
        count(report.errors, msg.code);
        return;
      }
      if (msg.type === 'player.skillUsed') { count(report.casts, msg.skillId); return; }
      if (msg.type === 'player.allocated') { report.upgrades++; return; }
      if (!['match.started', 'match.state', 'match.ended'].includes(msg.type)) return;
      if (msg.type === 'match.started') bot = createBot(room);
      const self = msg.players.find(p => p.playerId === room.selfPlayerId);
      if (self && previous) report.travelled += Math.hypot(self.x - previous.x, self.y - previous.y);
      previous = self;
      for (const e of msg.events ?? []) {
        if (e.playerId !== room.selfPlayerId) continue;
        if (e.type === 'shot') { report.shots++; if (e.enemyId) report.hits++; }
        if (e.type === 'supportClaimed') count(report.pickups, e.kind);
        if (e.type === 'supplyUsed') report.searches++;
        if (e.type === 'revived') report.revives++;
      }
      if (msg.type === 'match.ended' || msg.elapsedMs >= stopAt) {
        finished = true;
        report.travelled = Math.round(report.travelled);
        complete.resolve({ elapsedMs: msg.elapsedMs, result: msg.result });
        return;
      }
      for (const command of bot.step(msg)) client.socket.send(JSON.stringify(command));
    } catch (error) { fail(error); }
  });
  client.socket.addEventListener('close', () => {
    if (!finished) fail(new Error(classId + ' disconnected before the run finished'));
  });
  return { complete: complete.promise, report };
}

async function run() {
  const [endpoint = 'ws://127.0.0.1:8765/ws', ...chosen] = positionals;
  const roster = chosen.length ? chosen : ['commander', 'medic', 'engineer', 'gunner'];
  const seconds = values['smoke-seconds'];
  const stopAt = seconds === undefined ? Infinity : Number(seconds) * 1000;
  if (roster.length < 2 || roster.length > 4 || roster.some(id => !botClasses.includes(id)) ||
      (seconds !== undefined && !(Number.isFinite(stopAt) && stopAt > 0))) throw new Error(usage);

  const clients = [], seats = [];
  const failed = Promise.withResolvers();
  const wait = promise => Promise.race([promise, failed.promise]);
  let code, timer;
  try {
    for (const classId of roster) {
      const client = await Client.connect(endpoint);
      clients.push(client);
      seats.push(watchSeat(client, classId, stopAt, failed.reject));
      const join = code ? client.request('room.join', { roomCode: code, name: 'Bot ' + classId }, 'room.state')
        : client.request('room.create', { name: 'Bot ' + classId }, 'room.state');
      code = (await wait(join)).roomCode;
      await wait(client.request('player.selectClass', { classId }, 'room.state'));
    }
    const first = await wait(clients[0].request('match.start', {}, 'match.started'));
    console.log(JSON.stringify({ roomCode: code, roster, configVersion: first.configVersion, durationMs: first.durationMs }));
    timer = setTimeout(() => failed.reject(new Error('Match snapshot deadline exceeded')),
      Math.min(stopAt, first.remainingMs) + 15000);
    const finals = await wait(Promise.all(seats.map(s => s.complete)));
    const { elapsedMs, result } = finals[0];
    console.log(JSON.stringify({ roomCode: code, elapsedMs, status: result ? 'ended' : 'smoke',
      result, seats: seats.map(s => s.report) }, null, 2));
  } finally {
    clearTimeout(timer);
    for (const client of clients) {
      if (client.socket.readyState === WebSocket.OPEN) client.send('room.leave', {});
      client.close();
    }
  }
}

if (values.help) console.log(usage + '\nClasses: ' + botClasses.join(', '));
else try { await run(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
