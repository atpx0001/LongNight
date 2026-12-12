import assert from "node:assert/strict";
import { test } from "node:test";
import { CityScene } from "../dist/scene.js";
import { SceneMotion } from "../dist/scene-motion.js";

const frame = (time, x) => ({
  elapsedMs: time, selfId: "p1",
  players: [{ id: "p1", classId: "commander", x, y: 0 }, { id: "p2", x: 100, y: x }],
  enemies: [{ id: "e", x: 160 - x, y: 0, kindId: "zombie_common" }],
});

test("camera, partners and enemies advance together at the render rate and stop at the last snapshot", () => {
  const motion = new SceneMotion();
  motion.observe(frame(0, 0), 0);
  motion.observe(frame(50, 12), 50);
  for (const now of [50, 83]) {
    const current = motion.sample(now);
    const x = 12 * (now - 50) / 50;
    assert.ok(Math.abs(current.players[0].x - x) < .001);
    assert.equal(current.players[0].x, current.players[1].y);
    assert.equal(current.enemies[0].x, 160 - current.players[0].x);
  }
  const snapshot = frame(100, 24);
  motion.observe(snapshot, 100);
  motion.observe({ ...snapshot }, 110);
  assert.equal(motion.sample(125).players[0].x, 18);
  assert.equal(snapshot.players[0].x, 24);
  assert.equal(motion.sample(180).players[0].x, 24);
  assert.equal(motion.sample(220), null);
});

test("no ghost on disappearance or re-entry and no interpolation across teleports or room changes", () => {
  const motion = new SceneMotion();
  motion.observe(frame(100, 0), 0);
  motion.observe({ ...frame(150, 500), enemies: [] }, 50);
  const teleported = motion.sample(60);
  assert.equal(teleported.players[0].x, 500);
  assert.deepEqual(teleported.enemies, []);
  motion.observe(frame(200, 515), 100);
  assert.equal(motion.sample(105).enemies[0].x, 160 - 515);
  motion.observe(frame(250, 525), 310);
  assert.equal(motion.sample(315), null);
  motion.observe(frame(0, 0), 360);
  assert.equal(motion.sample(365), null);
  motion.observe(null, 390);
  motion.observe(frame(50, 12), 410);
  assert.equal(motion.sample(415), null);
});

test("visibility is intersected with the latest snapshot and the interpolated feet", () => {
  const map = { vision: { halfAngleDeg: 60 }, walls: [] };
  const visual = (x, facing) => ({
    ...frame(x * 5, x), map, vision: { facing: { x: facing, y: 0 }, range: 200 },
    door: { closed: false }, supplies: [{ x: 208, y: 0 }],
  });
  const scene = Object.create(CityScene.prototype);
  const motion = new SceneMotion();
  scene.setFrame(visual(0, 1));
  motion.observe(scene.frame, 0);
  scene.setFrame(visual(10, 1));
  assert.equal(scene.frame.supplies.length, 1);
  motion.observe(scene.frame, 50);
  scene.setFrame(motion.sample(75));
  assert.equal(scene.vision.origin.x, 5);
  assert.equal(scene.frame.supplies.length, 0);
  scene.setFrame(visual(20, -1));
  motion.observe(scene.frame, 100);
  const sample = motion.sample(105);
  assert.equal(sample.players.length, 1);
  assert.deepEqual(sample.enemies, []);
  assert.deepEqual(sample.supplies, []);
});

test("a moving actor's flash uses the sampled position while its impact stays at the confirmed point", () => {
  const scene = Object.create(CityScene.prototype);
  scene.setFrame(frame(50, 6));
  scene.actorScale = 1;
  scene.actors = {
    version: "v4", fx: () => ({}), fireFacing: () => ({ mirror: false }), muzzle: () => ({ x: 8, y: -20 }),
  };
  let flash, hit;
  scene.drawFx = (...args) => { flash = args[6]; };
  scene.ctx = { beginPath() {}, moveTo() {}, lineTo(x, y) { hit = { x, y }; }, stroke() {} };
  const camera = scene.frame.players[0];
  const effect = { cue: { actorId: "p1" }, from: { x: 12, y: 0 }, at: { x: 250, y: 0 } };
  const origin = scene.project(camera.x, camera.y, camera);
  const impact = scene.project(effect.at.x, effect.at.y, camera);
  scene.drawShot(effect, camera, impact, 20);
  assert.deepEqual(flash, { x: origin.x + 8, y: origin.y - 20 });
  assert.deepEqual(hit, { x: impact.x, y: impact.y - 6 });
});
