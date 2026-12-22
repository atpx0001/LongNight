import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CityScene } from "../dist/scene.js";
import { actorView } from "../dist/scene-depth.js";
import { streetLamps } from "../dist/street-light.js";
import { placeGateLabel, placeLabels, placeMapLabel } from "../dist/actor-labels.js";
import { FLOOR_X, FLOOR_Y } from "../dist/model.js";

const map = JSON.parse(readFileSync(new URL("../../shared/config/maps/garage-district.json", import.meta.url)));
const camera = { x: map.garage.x + map.garage.width + 65, y: map.garage.y + map.garage.height - 28 };
const wall = id => map.walls.find(rect => rect.id === id);
const sceneWith = options => Object.assign(Object.create(CityScene.prototype), {
  textures: new Map(), actors: { layout: { gate: 84, wall: 84 } }, reduceMotion: { matches: true },
}, options);

test("the warehouse hides a distant chest and its detached health bar, then just the feet", () => {
  const scene = sceneWith();
  const surfaces = scene.prism(wall("warehouse"), camera, 118, [], true).surfaces;
  const behind = x => actorView(scene.project(x, 14162, camera), 34, surfaces);
  assert.deepEqual(behind(14940), { chest: false, feet: false });
  assert.deepEqual(behind(14876), { chest: false, feet: false });
  assert.deepEqual(behind(14840), { chest: true, feet: false });
  assert.deepEqual(behind(14800), { chest: true, feet: true });
  // The same projected column below the front face is on the camera side.
  assert.deepEqual(actorView(scene.project(15120, 14420, camera), 34, surfaces), { chest: true, feet: true });
});

test("an open frame lets a character through while a solid shutter covers it", () => {
  const scene = sceneWith({ texture: () => ({}) });
  const probe = (name, rect) => {
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const eye = { x: x + 130, y };
    const gate = scene.gate(name, rect, eye);
    const point = scene.project(x - 26, y, eye);
    return actorView(point, 44, gate.surfaces);
  };
  assert.deepEqual(probe("east-passage", map.passages[0]), { chest: true, feet: true });
  assert.deepEqual(probe("west-shutter-open", map.door), { chest: true, feet: true });
  assert.deepEqual(probe("west-shutter-closed", map.door), { chest: false, feet: false });
});

test("five curb strips and wet light streaks follow the same world pan at fractional coordinates", () => {
  const lamps = streetLamps(map, true).filter(lamp => lamp.reflection &&
    ["garage-door", "garage-east-passage", "garage-north", "pharmacy-block", "warehouse"].includes(lamp.owner));
  // The camera test only needs to distinguish a world aperture from the
  // separate even-odd rain mask. Lighting geometry has its own tests.
  const path = {};
  for (const lamp of lamps) lamp.aperture = path;
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, closePath() {},
    translate() {}, transform() {}, getTransform() {}, setTransform() {},
    clip(rule) { assert.ok(rule === path || rule === "evenodd"); },
  };
  const amber = lamps.find(lamp => lamp.pool.x === 14664 && lamp.pool.y === 14448);
  const mint = lamps.find(lamp => lamp.pool.x === 14774 && lamp.pool.y === 14941);
  assert.equal(amber.reflection, "wet-amber");
  assert.equal(mint.reflection, "wet-mint");
  const scene = sceneWith({ ctx, lighting: { lamps }, texture: name => name });
  function frame(eye) {
    const draws = [];
    ctx.drawImage = (name, ...args) => {
      const [x, y] = args.length === 8 ? args.slice(4) : args;
      draws.push({ name, args, x, y });
    };
    scene.drawGroundDetails(eye, map, 96, 0, 0, 0, 0);
    return draws;
  }
  // At the east exit the northern curb is already outside the screen.
  const eye = { x: 14600, y: 14500 };
  const first = frame(eye);
  const curbs = first.slice(0, 5);
  const bases = [map.garage, wall("pharmacy-block"), wall("store-block"), wall("warehouse"), wall("north-block")];
  const rows = new Set();
  for (const { name, args } of curbs) {
    assert.equal(name, "ember/curbs");
    const row = args[1] / 384;
    rows.add(row);
    const rect = bases[row];
    const tip = scene.project(rect.x + rect.width, rect.y + rect.height, eye);
    assert.deepEqual(args, [0, row * 384, 704, 384, tip.x - 352, tip.y - 244, 704, 384]);
  }
  assert.equal(rows.size, 5);
  for (const [i, lamp] of lamps.entries()) {
    const at = scene.project(lamp.pool.x, lamp.pool.y, eye);
    assert.equal(first[i + 5].name, "ember/" + lamp.reflection);
    assert.deepEqual(first[i + 5].args, [at.x - 96, at.y - 32, 192, 144]);
  }
  const next = frame({ x: eye.x + 8.25, y: eye.y - 4.5 });
  assert.equal(first.length, next.length);
  for (const [i, { x, y }] of first.entries()) {
    assert.ok(Math.abs(next[i].x - x + 12.75 * FLOOR_X) < 1e-6);
    assert.ok(Math.abs(next[i].y - y + 3.75 * FLOOR_Y) < 1e-6);
  }
});

test("the cutaway garage excludes precipitation up to its wall cap but keeps the street wet", () => {
  const outline = [];
  let clips = 0;
  const ctx = {
    beginPath() {}, closePath() {},
    rect(...args) { assert.deepEqual(args, [0, 0, 1624, 750]); },
    moveTo(x, y) { outline.push({ x, y }); },
    lineTo(x, y) { outline.push({ x, y }); },
    clip(rule) { assert.equal(rule, "evenodd"); clips++; },
  };
  const scene = sceneWith({ ctx });
  const { garage } = map;
  scene.clipRain(camera, garage);
  const dry = (x, y, height = 0) => {
    const point = scene.project(x, y, camera);
    const screenY = point.y - height;
    return outline.reduce((inside, a, i) => {
      const b = outline[(i + 1) % outline.length];
      const crossing = (a.y > screenY) !== (b.y > screenY) &&
        point.x < a.x + (screenY - a.y) * (b.x - a.x) / (b.y - a.y);
      return crossing ? !inside : inside;
    }, false);
  };
  assert.ok(dry(garage.x + 100, garage.y + 135));
  assert.ok(dry(garage.x + 100, garage.y, 83));
  assert.ok(!dry(garage.x + 100, garage.y, 85));
  const gate = map.passages[0], middle = gate.y + gate.height / 2;
  assert.ok(dry(garage.x + garage.width - 1, middle));
  assert.ok(!dry(garage.x + garage.width + 1, middle));
  scene.clipRain({ x: 0, y: 0 }, garage);
  assert.equal(clips, 1, "no weather clip when the garage is off-screen");
});

test("the engineer label clears the local boots and a visible infected silhouette", () => {
  const leader = { id: "local", x: 812, y: 375, nameY: 92, width: 32 };
  const ally = { id: "engineer", x: 845, y: 496, nameY: 92, width: 45 };
  const labels = placeLabels([leader, ally], leader.id);
  assert.deepEqual(labels.get(leader.id), { x: 0, y: 0 });
  assert.ok(labels.get(ally.id).x > 0);
  const blocked = placeLabels([leader], leader.id, [{ x: 812, y: 283, halfWidth: 30, halfHeight: 45 }]);
  assert.ok(Math.abs(blocked.get(leader.id).x) > 50);
});

test("the east passage caption clears the gunner at the threshold in a four-person room", () => {
  const gunner = [
    { x: 1000, y: 427, halfWidth: 23, halfHeight: 15 },
    { x: 1000, y: 486, halfWidth: 29, halfHeight: 44 },
  ];
  const sign = placeGateLabel(1047, 431, 37, 1, gunner);
  assert.ok(sign.x - 37 > 1000 + 29);
  assert.deepEqual(placeGateLabel(1047, 431, 37, 1, []), { x: 1047, y: 431 });
});

test("map signs and their pointers clear both HUD edges seen in room 122985", () => {
  const wave = { x: 812, y: 79, halfWidth: 160, halfHeight: 58 };
  const roster = { x: 189, y: 125, halfWidth: 160, halfHeight: 104 };
  const panels = [wave, roster];
  const ammo = placeMapLabel(681, 113, 52, panels, true);
  assert.deepEqual(ammo, { x: 681, y: 160 });
  const west = placeMapLabel(368, 43, 30, panels);
  assert.deepEqual(west, { x: 386, y: 43 });
  assert.deepEqual(placeMapLabel(508, 311, 52, panels, true), { x: 508, y: 311 });
  assert.equal(placeMapLabel(170, 66, 30, panels), null);
  const warning = { x: 812, y: 159, halfWidth: 110, halfHeight: 16 };
  const nearWarning = placeMapLabel(681, 113, 52, [...panels, warning], true);
  // Below the warning is 85px away, just closer than the 88px left shift.
  assert.deepEqual(nearWarning, { x: 681, y: 198 });
  // Room 689678, 26.50s. The medic is moving just below the wave panel.
  const medic = { x: 686, y: 151, halfWidth: 23, halfHeight: 15 };
  assert.deepEqual(placeMapLabel(642, 113, 52, [...panels, medic], true), { x: 593, y: 113 });
});

test("the east street sign yields to an infected crossing its anchor, then returns", () => {
  const drawn = [];
  const scene = sceneWith({
    hudBounds: [], actorBounds: [], visible: () => true, project: () => ({ x: 1347, y: 545 }),
    labelWidth: () => 45, paintLabel: (text, x, y) => drawn.push([text, x, y]),
  });
  const entry = { x: 0, y: 0, side: "east" };
  scene.actorBounds.push({ x: 1336, y: 540, halfWidth: 30, halfHeight: 45 });
  scene.drawEntry(entry, camera);
  assert.equal(drawn.length, 0);
  scene.actorBounds.length = 0;
  scene.drawEntry(entry, camera);
  assert.deepEqual(drawn, [["东街口", 1347, 545]]);
});
