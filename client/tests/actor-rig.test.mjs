import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawActorRig } from "../dist/actor-rig.js";

const { actors, cell: [w, h] } = JSON.parse(readFileSync(new URL("../../art/v4/actors.json", import.meta.url)));
globalThis.Path2D ??= class {};

// Record rigid transforms and check the source rectangles against the real index.
function render(skin, action, row, phase, move = 1, mirror = false) {
  const image = actors[skin].actions[action];
  const column = Math.min(image.cols - 1, Math.floor(phase * image.cols));
  let depth = 0;
  const draws = [], transforms = [];
  function record(...values) {
    assert.ok(values.every(Number.isFinite));
    for (const n of values) transforms.push(Math.round(n * 1e6) || 0);
  }
  const ctx = {
    save() { depth++; }, restore() { assert.ok(depth-- > 0); },
    translate: record, rotate: record, rect: record, roundRect: record, ellipse: record,
    beginPath() {}, clip() {},
    drawImage(source, x, y, sw, sh, dx, dy, dw, dh) {
      assert.equal(image, source);
      assert.ok(x >= 0 && x + sw <= image.cols * w && x % w + sw <= w);
      assert.ok(y >= 0 && y + sh <= image.rows * h && y % h + sh <= h);
      assert.ok(sw > 0 && sh > 0 && dw === sw && dh === sh);
      assert.ok(Number.isFinite(dx + dy));
      draws.push([x, y, sw, sh, dx, dy]);
    },
  };
  const motion = { skin, action, phase, stride: phase, move, time: phase * 3, seed: .37 };
  drawActorRig(ctx, { image, column, row, mirror, motion });
  assert.equal(depth, 0);
  assert.ok(draws.length);
  return { draws, transforms };
}

test("every v4 action stays in its atlas cells and restores the canvas stack", () => {
  for (const [skin, { actions }] of Object.entries(actors)) {
    for (const [action, { rows }] of Object.entries(actions)) {
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i <= 24; i++) render(skin, action, row, i / 24);
      }
    }
  }
});

test("each walk cycles continuously on both views, including partial movement", () => {
  for (const skin of Object.keys(actors)) for (const row of [0, 1]) {
    for (const move of [.35, 1]) {
      const pose = t => render(skin, "walk", row, t, move);
      assert.deepEqual(pose(0), pose(1));
      const samples = Array.from({ length: 30 }, (_, i) => pose(i / 30).transforms.join());
      assert.equal(new Set(samples).size, samples.length);
    }
  }
});

test("the camera-side hip stays in front through both steps, even when mirrored", () => {
  for (const skin of Object.keys(actors)) for (const row of [0, 1]) {
    for (const mirror of [false, true]) for (const move of [.35, 1]) {
      for (let i = 0; i < 24; i++) {
        const { draws } = render(skin, "walk", row, i / 24, move, mirror);
        // Identify each complete leg by the boot it starts with, in atlas space.
        const boots = draws.filter(([, y, w, h]) => w === 47 && y % 200 + h === 169);
        assert.equal(boots.length, 2);
        const [far, near] = boots;
        assert.equal(near[0] > far[0], row === 0, skin + " row " + row + " sample " + i);
      }
    }
  }
});

test("idle breathing leaves boots planted and downed poses use one intact cell", () => {
  for (const [skin, { actions }] of Object.entries(actors)) {
    for (const row of [0, 1]) {
      const a = render(skin, "idle", row, 0), b = render(skin, "idle", row, .17);
      assert.deepEqual(a.draws[0], b.draws[0]);
      assert.notDeepEqual(a.transforms, b.transforms);
    }
    if (actions.downed) assert.deepEqual(render(skin, "downed", 0, .3).draws, [[0, 0, w, h, 0, 0]]);
  }
});
