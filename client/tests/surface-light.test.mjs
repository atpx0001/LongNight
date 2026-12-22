import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DistrictVision } from "../dist/scene-vision.js";
import { CityScene } from "../dist/scene.js";
import { actorIds, sets, flashLamp, albedos, touches } from "../dist/surface-model.js";
import { streetLamps, weight } from "../dist/street-light.js";
import { streetPreview } from "../web-assets.mjs";
import { StreetPreview } from "../dist/street-preview.js";

const data = JSON.parse(await streetPreview());
const { map } = data;
const walls = [...map.walls, map.door];
const camera = { x: 14543, y: 14439, id: "one" };
const frame = { players: [camera], map };
const aim = { x: -.6, y: -.8 };
const sight = new DistrictVision(camera, aim, 730, 60, walls);
const event = { from: camera, at: { x: 14498, y: 14379 }, cue: { kind: "fire", actorId: camera.id } };
const pulse = (age, effect = event, eye = sight) => flashLamp(frame, effect, age, eye, walls);
const read = path => readFileSync(new URL("../../art/v4/" + path, import.meta.url));
const size = path => {
  const bytes = read(path);
  assert.equal(bytes.toString("ascii", 1, 4), "PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test("all environment surfaces, Spine pages and cover match their source UVs", () => {
  const manifest = JSON.parse(read("environment/lighting-lab/index.json"));
  assert.deepEqual(sets.slice().sort(), Object.keys(manifest.textures).sort());
  for (const id of sets) {
    const entry = manifest.textures[id];
    const base = "environment/lighting-lab/";
    const whole = size(base + entry.source);
    assert.equal(entry.albedo, albedos.has(id) ? id + "-albedo.png" : entry.source);
    assert.equal(entry.normal, id + "-normal.png");
    assert.equal(entry.material, id + "-material.png");
    assert.deepEqual(size(base + entry.albedo), whole);
    assert.deepEqual(size(base + entry.normal), whole);
    assert.deepEqual(size(base + entry.material), whole);
    assert.ok(whole[0] <= 704 && whole[1] <= (id === "curbs" ? 1920 : 384));
  }
  assert.equal(sets.length, 32);
  assert.equal(albedos.size, 7);
  assert.equal(actorIds.length, 9);
  for (const id of [...actorIds, "garage-night"]) {
    for (const map of ["normal", "material"]) {
      assert.deepEqual(size("lighting-lab/actors/" + id + "-" + map + ".png"), size(id === "garage-night" ? "../v3/menu/garage-night.png" : "spine/" + id + ".png"));
    }
  }
});

test("an accepted fire cue reaches the first 30 Hz frame, decays and expires at 110 ms", () => {
  const lamp = pulse(32);
  assert.equal(lamp.power, pulse(0).power);
  assert.ok(lamp.power > pulse(64).power && pulse(64).power > pulse(96).power);
  assert.equal(pulse(110), undefined);
  assert.equal(pulse(-1), undefined);
  assert.equal(pulse(32, { ...event, cue: { kind: "support", actorId: camera.id } }), undefined);
  assert.equal(pulse(32, { ...event, cue: { kind: "fire", actorId: "hidden" } }), undefined);
  assert.equal(pulse(5, event, new DistrictVision(camera, { x: 1, y: 0 }, 730, 60, walls)), undefined);
  assert.equal(pulse(32, { ...event, at: { x: 14419, y: 14341 } }), undefined);
  assert.equal(flashLamp(frame, event, 32, undefined, walls), undefined);
  const near = pulse(32, { ...event, at: { x: camera.x - 6, y: camera.y - 8 } });
  assert.ok(Math.abs(Math.hypot(near.x-camera.x, near.y-camera.y) - 9) < 1e-6);
});

test("district lamps follow facade fixtures, van and real walls block the flash", () => {
  const lamps = streetLamps(map, true);
  const fixtures = owner => lamps.filter(l => l.owner === owner).map(l => [l.x, l.y, l.height]);
  assert.deepEqual(fixtures("store-block"), [[13905,14971,77], [14078,14971,34]]);
  assert.deepEqual(fixtures("north-block"), [[13659,14296,85], [13794,14296,85]]);
  assert.deepEqual(fixtures("warehouse"), [[15014,14406,88], [15137,14406,89]]);
  assert.equal(map.walls.length, 19);
  assert.equal(map.roads.length, 15);
  const far = map.walls.filter(w => w.id.startsWith("landmark-"));
  assert.equal(far.length, 8);
  for (const w of far) assert.deepEqual(fixtures(w.id), [[w.x + 144,w.y + 192,42]]);
  const light = pulse(32);
  const van = walls.find(w => w.id === "garage-repair-van");
  const north = walls.find(w => w.id === "garage-north");
  assert.ok(touches(light, van) && touches(light, north));
  assert.ok(!touches(light, walls.find(w => w.id === "pharmacy-block")));
  assert.ok(weight(light, { x: 14510, y: 14386 }) > 0);
  for (const p of [{ x: 14452, y: 14315 }, { x: 14540, y: 14289 }]) {
    assert.ok(weight({ ...light, blockers: [] }, p) > 0);
    assert.equal(weight(light, p), 0);
  }
  // Isolate the van from the wall that touches its far side.
  assert.equal(weight({ ...light, blockers: [van] }, { x: 14452, y: 14315 }), 0);
});

test("a brute is drawn according to its foot point, including while the player is turning", () => {
  const demo = new StreetPreview(data, "probe");
  const target = demo.frame.enemies.find(e => e.kindId === "zombie_brute");
  const angle = Math.atan2(target.y - demo.player.y, target.x - demo.player.x);
  const scene = Object.create(CityScene.prototype);
  for (const [degrees, included] of [[59.95, true], [60, true], [60.05, false], [179, false], [0, true]]) {
    const a = angle + degrees * Math.PI / 180;
    scene.setFrame({ ...demo.frame, vision: { range: 730, facing: { x: Math.cos(a), y: Math.sin(a) } } });
    assert.equal(scene.frame.enemies.some(e => e.id === target.id), included);
    assert.equal(scene.effectIsVisible({ at: target }), included);
  }
});
