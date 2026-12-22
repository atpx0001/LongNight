import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { actorLayout } from "../dist/actor-art.js";
import { placeLabels } from "../dist/actor-labels.js";
import { OpenGate } from "../dist/gate-frame.js";
import { CityScene } from "../dist/scene.js";
import { actorView, behindRoof } from "../dist/scene-depth.js";
import { soleSpans } from "../dist/spine-actor.js";

const map = JSON.parse(readFileSync(new URL("../../shared/config/maps/garage-district.json", import.meta.url)));
const wall = map.walls.find(w => w.id === "garage-east-south");
const scene = Object.assign(Object.create(CityScene.prototype), {
  textures: new Map(), actors: { layout: actorLayout.v4 },
});

test("the cap and the narrow front wall cover the lower body continuously during the recorded step", () => {
  // The three frames occupy different subpixel positions at the end of the wall.
  for (const [x, y, right, firstCoveredRow] of [
    [14605.915, 14445.389, 814.46, 346],
    [14590.161, 14442.686, 823.68, 349],
    [14582.261, 14441.330, 828.31, 353],
  ]) {
    const eye = { x, y };
    const { surfaces } = scene.building(wall, eye);
    const foot = scene.project(x, y, eye);
    assert.ok(Math.abs(surfaces[0].bounds.right - right) < .01);
    assert.deepEqual(actorView(foot, 44, surfaces), { feet: false, chest: true });
    assert.deepEqual(actorView({ x: right + 1, y: foot.y }, 44, surfaces), { feet: true, chest: true });
    for (let row = firstCoveredRow - 1; row <= foot.y; row++) {
      assert.equal(actorView(foot, foot.y - row, surfaces).chest, row < firstCoveredRow, String(x) + " row " + row);
    }
  }
  const street = { x: 14693, y: 14525 };
  assert.deepEqual(actorView(scene.project(street.x, street.y, street), 44, scene.building(wall, street).surfaces),
    { feet: true, chest: true });
});

test("local cutaway clears only the rail at head level and respects the real gate aperture", () => {
  const source = { naturalWidth: 208, naturalHeight: 168 };
  const gate = new OpenGate({ naturalWidth: 0 }, true);
  // Synthetic alpha for a lintel, two jambs and a partly transparent center.
  const pixels = new Uint8ClampedArray(source.naturalWidth * source.naturalHeight * 4);
  for (let v = 0; v < source.naturalHeight; v++) {
    for (let u = 0; u < source.naturalWidth; u++) {
      pixels[4 * (v * source.naturalWidth + u) + 3] = v < 24 || u < 17 || u >= 192 ? 255 : 0;
    }
  }
  Object.assign(gate, { source, alpha: pixels });
  const start = { x: 156, y: 400 }, end = { x: 52, y: 452 };
  assert.equal(gate.covers(.5, .8), false);
  assert.equal(gate.covers(.5, .05), true);
  gate.add(start, end, 84, { x: 104, y: 380 }, 1);
  assert.equal(gate.covers(.5, .05), false);
  assert.equal(gate.covers(.14, .05), true);
  assert.equal(gate.covers(.97, .85), true);
  gate.begin();
  gate.add(start, end, 84, { x: 104, y: 446 }, 1);
  assert.equal(gate.covers(.5, .05), true);
});

test("a stance finds two independent contact spans, skipping atlas padding and fringe alpha", () => {
  const pitch = 22;
  const region = { x: 3, y: 2, width: 16, height: 14 };
  const rgba = new Uint8ClampedArray(pitch * 18 * 4);
  const pixel = (x, y, alpha) => { rgba[((region.y + y) * pitch + region.x + x) * 4 + 3] = alpha; };
  assert.deepEqual(soleSpans(rgba, pitch, region, true), []);
  for (let i = 1; i < 5; i++) pixel(i, 10, 255);
  for (let i = 9; i < 15; i++) pixel(i, 8, 255);
  pixel(6, 13, 60);
  pixel(0, 3, 255);
  const feet = soleSpans(rgba, pitch, region, true);
  assert.deepEqual(feet, [
    { x: 3, y: 11, width: 4, weight: 1 },
    { x: 12, y: 9, width: 6, weight: 1 },
  ]);
  assert.deepEqual(soleSpans(rgba, pitch, { ...region, width: 8 }, false), [feet[0]]);
});

test("a covered player's only bearing stays centered when a nearby enemy enters view", () => {
  const mark = { id: "self", x: 812, y: 375, nameY: 92, width: 96, pinned: true };
  const near = { x: 765, y: 286, halfWidth: 23, halfHeight: 45 };
  assert.deepEqual(placeLabels([mark], mark.id, [near]).get(mark.id), { x: 0, y: 0 });
  const ally = { ...mark, id: "ally", pinned: false };
  assert.notDeepEqual(placeLabels([ally, mark], mark.id).get(ally.id), { x: 0, y: 0 });
});

test("the behind-building heading is stable under broad roofs and absent at wall caps and partially visible bodies", () => {
  const blocked = (rect, eye, scale) => behindRoof(scene.project(eye.x, eye.y, eye), scale, scene.building(rect, eye).surfaces);
  for (const block of map.walls.filter(w => Math.min(w.width, w.height) > 25 && w.id !== "garage-repair-van")) {
    for (const scale of [1, 1.12]) {
      const states = [];
      for (let offset = 100; offset >= 20; offset--) {
        states.push(blocked(block, { x: block.x - offset, y: block.y + 8 }, scale));
      }
      assert.equal(states[0], false, block.id);
      assert.equal(states.at(-1), true, block.id);
      assert.equal(states.filter((v, i) => i && v !== states[i - 1]).length, 1, block.id);
      assert.equal(blocked(block, { x: block.x + block.width + 20, y: block.y + 8 }, scale), false);
    }
  }
  for (const [x, y] of [[14605.915, 14445.389], [14582.261, 14441.330], [14624, 14542]]) {
    assert.equal(blocked(wall, { x, y }, 1), false);
  }
});
