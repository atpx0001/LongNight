// Validate the delivered Chrome recordings. Pass --online to also read both HTTP services.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const file = path => readFile(new URL(path, import.meta.url));
const json = async path => JSON.parse(await file(path));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const online = process.argv.includes('--online');
const preview = 'http://127.0.0.1:18106/';
const original = 'http://127.0.0.1:18104/';
async function http(path, host = preview) {
  const res = await fetch(new URL(path, host));
  assert(res.ok, path);
  return Buffer.from(await res.arrayBuffer());
}

const smoke = await json('qa/smoke.json');
assert.deepEqual(smoke.errors, []);
const atlas = (await json('../../art/v4/ui-taste/marks/proof/atlas-check.json')).files;
let images = 0, frames = 0, hits = 0;
for (const [w, h] of [[1624, 750], [844, 390]]) {
  const { events, errors, assets } = await json('qa/paired-' + w + '.json');
  assert.deepEqual(errors, []);
  for (const [url, [code, sha]] of Object.entries(assets)) {
    const path = new URL(url).pathname;
    assert.equal(code, 200);
    assert.equal(hash(await file('../..' + path)), sha, path);
    if (online) assert.equal(hash(await http(path)), sha, path);
  }
  for (const [name, info] of Object.entries(atlas)) {
    assert.equal(assets[preview + 'art/v4/ui-taste/marks/' + name]?.[1], info.sha256, name);
  }
  const buttons = ['joystick', 'commander_ammo_crate', 'commander_supply_crate', 'look-button', 'interact-button', 'fire-button'];
  const buttonBoxes = view => buttons.map(id => view.targets.find(t => t.id === id)?.box);
  for (const [key, { matching, classic, taste }] of Object.entries(events)) {
    frames++;
    assert(matching, key);
    assert.equal(taste.lighting, 'webgl2');
    assert.equal(taste.skin, 'taste');
    assert.equal(classic.skin, 'classic');
    assert.deepEqual(taste.screen, [w, h]);
    assert(taste.sheets.slice(1).every(([,media]) => media === 'all'));
    assert(classic.sheets.slice(1).every(([,media]) => media === 'not all'));
    assert(!JSON.stringify([classic.icons, classic.skills]).includes('ui-taste/'), key);
    assert.deepEqual([...taste.blocked, ...taste.over, ...taste.outside, ...taste.overlaps], [], key);
    for (const [id, count] of taste.clickTests) {
      assert.equal(count, 5, key + ' ' + id);
      hits += count;
    }
    if (taste.skills.length) assert.deepEqual(buttonBoxes(taste), buttonBoxes(events.battle.taste), key);
  }
  assert.deepEqual(events.growth.taste.skills.map(b => b.boxState), ['available', 'waiting']);
  assert(events.warning.taste.skills.every(b => b.state === 'cooldown' && !b.boxState));
  for (const key of ['lobby', 'squad', 'battle', 'growth', 'warning', 'settlement']) {
    const pair = [];
    for (const side of ['baseline', 'final']) {
      const name = side + '/' + w + '/' + key + '.png';
      const png = await file(name);
      assert.equal(png.readUInt32BE(16), w);
      assert.equal(png.readUInt32BE(20), h);
      if (online) assert.equal(hash(await http(name)), hash(png), name);
      pair.push(hash(png));
      images++;
    }
    assert.notEqual(...pair);
  }
}

const support = await json('live/234592/check.json');
const result = support.trace.find(t => t.step === 'claimed');
assert.equal(result.skills[0].boxState, 'claimed');
assert.equal(result.skills[1].waitingReason, 'voucher_capacity');
const recovery = await json('live/517281/check.json');
assert(recovery.restored.samePlayer && recovery.restored.sameRoom);
assert(recovery.firstNew.tick < recovery.restored.after.tick);
assert(recovery.restored.before.ammo > recovery.restored.after.ammo);
assert(recovery.restored.before.x !== recovery.restored.after.x);
assert.equal(recovery.trace.find(t => t.step === 'restored').notice, '');
const field = await json('live/726929/check.json');
assert.equal(field.details.end.bottom, 0);
assert(field.events.some(([, , e]) => e.type === 'supplyUsed'));
assert(field.acked.some(([, stat]) => stat === 'firepower'));
for (const key of ['search', 'retry', 'rescue']) {
  const { zones, spans } = field.trace.find(t => t.step === key);
  const [x, y, , height] = zones['#rescue-panel'];
  const [left, , width] = zones['#support-actions'];
  assert(x > left + width && y + height < zones['#fire-button'][1]);
  if (key !== 'rescue') assert(spans.some(line => line.text.includes('再按取消')));
}
for (const sample of (await json('qa/shift-after.json')).samples) {
  assert.equal(sample.cls, 0);
  assert.equal(sample.buttonYMotionPx, 0);
}
const guide = await json('qa/gallery-after.json');
for (const w of [844, 1624]) {
  const active = guide.filter(item => item.size === w && item.playing);
  assert.equal(new Set(active.map(item => item.name)).size, 9);
}
assert(guide.every(item => item.overflow === 0 && item.clipped.length === 0));
const win = await json('qa/settlement-win-test-844.json');
assert(win.qaOnly && win.checks.backHit);
assert.deepEqual(win.checks.viewport, [844, 390]);
assert.deepEqual(win.checks.overflow, [0, 0]);
assert.equal(win.checks.rows[0].text, '生存成功');
assert.equal(win.checks.rows.length, 7);
assert(win.checks.rows.every(row => row.lines === 1 && row.visible));
assert(win.checks.rows.slice(3).every(row => /击杀 [0-9]{3} · 经验 [0-9]{5}$/.test(row.text)));
assert.equal((await json('qa/room-914225.json')).result.outcome, 'loss');
if (online) {
  for (const [path, sha] of Object.entries(smoke.hashes)) {
    assert.equal(hash(await http(path, original)), sha);
    assert.equal(hash(await http(path)), sha);
  }
  assert(!(await http('/', original)).toString().includes('__taste'));
  assert((await http('/')).toString().includes('data-ui="taste"'));
  assert.equal(hash(await http('/compare')), hash(await file('compare.html')));
}
console.log({ images, frames, hits, atlases: Object.keys(atlas).length, guideMotions: 18, testWinRows: 4, online });
