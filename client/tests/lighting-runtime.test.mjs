import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stageAndroid } from "../package-android.mjs";
import { streetPreview } from "../web-assets.mjs";
import { CityScene } from "../dist/scene.js";
import { actorIds, albedos, sets } from "../dist/surface-model.js";

test("the package contains the exact runtime map pairs, no lab proofs or old action sheets", async () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const folder = await mkdtemp(join(tmpdir(), "longnight-lighting-test-"));
  try {
    await stageAndroid(folder);
    const expected = [];
    for (const [dir, names] of [
      ["art/v4/environment/lighting-lab", sets],
      ["art/v4/lighting-lab/actors", [...actorIds, "garage-night"]],
    ]) {
      for (const name of names) {
        for (const kind of albedos.has(name) ? ["normal", "material", "albedo"] : ["normal", "material"]) {
          expected.push(join(dir, name + "-" + kind + ".png"));
        }
      }
    }
    const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
      .filter(e => e.isFile()).map(e => relative(folder, join(e.parentPath, e.name)).replaceAll("\\", "/"));
    assert.deepEqual(files.filter(name => name.includes("lighting-lab/")).sort(), expected.map(e => e.replaceAll("\\", "/")).sort());
    for (const name of expected) {
      assert.ok((await readFile(join(root, name))).equals(await readFile(join(folder, name))), name);
    }
    assert.equal(files.some(n => n.includes("/sprites/anim/")), false);
    for (const name of ["lighting", "surface-light", "surface-model", "surface-shaders"]) {
      assert.ok(files.includes("dist/" + name + ".js"));
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("seeing an object or turning away changes the list before any material can be bound", async () => {
  const { map } = JSON.parse(await streetPreview());
  const scene = Object.create(CityScene.prototype);
  const me = { id: "own", x: 15088, y: 14636 };
  const front = { id: "ahead", x: 15088, y: 14510 };
  const rear = { id: "behind", x: 15088, y: 14668 };
  const objects = [front, rear];
  for (const sign of [-1, 1]) {
    const vision = { range: 730, facing: { x: 0, y: sign } };
    const expected = sign < 0 ? front : rear;
    scene.setFrame({ map, selfId: me.id, vision, players: [me, ...objects], supplies: objects,
      supportObjects: objects, enemies: objects, slowFields: objects });
    assert.deepEqual(scene.frame.players, [me, expected]);
    for (const group of ["supplies", "enemies", "supportObjects", "slowFields"]) {
      assert.deepEqual(scene.frame[group], [expected]);
    }
  }
});

test("Canvas opt-out stays cold, WebGL unavailability falls back without a debug button", async t => {
  const { setupLighting } = await import("../dist/lighting.js");
  const saved = ["location", "document", "window", "HTMLElement"].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  let buffers = 0;
  const listeners = {};
  Object.assign(globalThis, {
    HTMLElement: class {},
    window: { addEventListener(type, fn) { listeners[type] = fn; } },
    location: { search: "?lighting=canvas" },
    document: { createElement(tag) {
      assert.equal(tag, "canvas");
      buffers++;
      return { getContext(type) { assert.equal(type, "webgl2"); return null; } };
    } },
  });
  const canvas = { dataset: {} };
  let done;
  const fallback = new Promise(resolve => { done = resolve; });
  setupLighting(canvas, surface => {
    assert.equal(surface, undefined);
    if (canvas.dataset.lighting === "fallback") done();
  });
  assert.equal(canvas.dataset.lighting, "canvas");
  assert.equal(buffers, 0);
  listeners.keydown({ code: "KeyL", preventDefault() {} });
  await fallback;
  assert.equal(buffers, 1);
  assert.equal(canvas.dataset.lighting, "fallback");
});

// Exercise the lobby handoff separately from pixel and timing probes in Chrome.
test("only identical public geometry can reuse lobby plates, and any door change invalidates them", async () => {
  const { ActorLighting } = await import("../dist/actor-light.js");
  const { map } = JSON.parse(await streetPreview());
  const lighting = Object.create(ActorLighting.prototype);
  const update = (layout, closed = true) => {
    lighting.update(layout, closed);
    return lighting.lamps;
  };
  const first = update(map);
  const room = structuredClone(map);
  room.entries = [{ side: "east", x: 1, y: 2 }];
  room.supplies = [{ supplyId: "live", x: 3, y: 4, kind: "ammo" }];
  assert.equal(update(room), first);
  assert.equal(lighting.map, room);
  const opened = update(room, false);
  assert.notEqual(opened, first);
  assert.notEqual(update(room), opened);
  for (const mutate of [
    m => m.walls.pop(), m => m.walls[0].x++, m => m.roads[0].width++,
    m => m.grid.tileSize++, m => m.passages[0].height++, m => m.door.y++, m => m.garage.x++,
  ]) {
    const lamps = update(room);
    const next = structuredClone(room);
    mutate(next);
    assert.notEqual(update(next), lamps);
  }
});

test("lobby patch work stops as soon as a real view arrives", async t => {
  const { SurfaceLight } = await import("../dist/surface-light.js");
  const saved = globalThis.requestAnimationFrame;
  t.after(() => {
    if (saved) globalThis.requestAnimationFrame = saved;
    else delete globalThis.requestAnimationFrame;
  });
  const queue = [];
  globalThis.requestAnimationFrame = job => queue.push(job);
  const lamps = [];
  const s = Object.assign(Object.create(SurfaceLight.prototype), { lamps, pulses: [{}], gl: { isContextLost: () => false } });
  let idle = true, count = 0;
  s.warmDistrict(lamps, () => {
    for (let i = 0; i < 21; ++i) s.requests.push(() => count++);
  }, () => idle);
  assert.equal(count, 0);
  assert.equal(s.pulses.length, 0);
  queue.shift()();
  assert.equal(count, 4);
  idle = false;
  queue.shift()();
  assert.equal(count, 4);
  assert.equal(queue.length, 0);
});

test("a missing actor map does not shift live sprites into stale cells or leak a previous crowd", async t => {
  const { ActorLighting } = await import("../dist/actor-light.js");
  const saved = globalThis.document;
  t.after(() => {
    if (saved) globalThis.document = saved;
    else delete globalThis.document;
  });
  globalThis.document = { createElement: () => ({
    getContext() { return { canvas: this, drawImage() {}, fillRect() {} }; },
  }) };
  const copies = [], cells = [], sprites = new Map();
  for (let n = 0; n < 65; ++n) sprites.set({ x: n, y: 0 }, { id: n });
  const lighting = Object.assign(Object.create(ActorLighting.prototype), {
    groups: [], visible: new Map(), ink: {},
    surface: {
      pose(ink, frame, pos, ax, ay, scale, studio, cell) {
        if (frame.id === 1) return false;
        cells.push([frame.id, pos.x, cell]);
        return true;
      },
      copyGroup(ctx) { copies.push([ctx.canvas.width, ctx.canvas.height]); },
    },
  });
  lighting.prepareActors(sprites, 1);
  assert.equal(copies.length, 10);
  assert.deepEqual(copies[0], [768, 448]);
  assert.deepEqual(cells.slice(0, 3), [[0, 0, 0], [2, 2, 1], [3, 3, 2]]);
  assert.deepEqual(cells.at(-1), [60, 60, 5]);
  const frames = [...sprites.values()];
  assert.equal(lighting.visible.size, 60);
  assert.equal(lighting.visible.has(frames[1]), false);
  assert.equal(lighting.visible.has(frames[61]), false);
  lighting.prepareActors(new Map([...sprites].slice(0, 5)), 1);
  assert.equal(lighting.visible.size, 4);
  assert.equal(lighting.visible.has(frames[6]), false);
  lighting.prepareActors(new Map(), 1);
  assert.equal(lighting.visible.size, 0);
  lighting.releaseGroups();
  assert.equal(lighting.groups.length, 0);
});


test("only receivers reached by a changed shutter lamp or blocker are invalidated", async () => {
  const { SurfaceLight } = await import("../dist/surface-light.js");
  const { streetLamps } = await import("../dist/street-light.js");
  const { map } = JSON.parse(await streetPreview());
  const before = streetLamps(map, true), after = streetLamps(map, false);
  const bay = { area: map.garage, frame: 80 };
  const away = { area: map.walls.find(w => w.id === "warehouse"), frame: 80 };
  const near = { area: { x: map.door.x - 30, y: map.door.y, width: 64, height: 64 }, frame: 80 };
  const sample = Object.assign(Object.create(SurfaceLight.prototype), {
    lamps: before, cache: new Map([["floor", bay], ["west", near], ["warehouse", away]]),
    transient: new Map(), pulses: [],
  });
  sample.shutterChanged(before, after, map.door.id);
  assert.equal(sample.lamps, after);
  assert.equal(bay.frame, -1);
  assert.equal(near.frame, -1);
  assert.equal(away.frame, 80);
  const lamp = after.find(l => l.owner === "warehouse");
  const blocked = [{ ...lamp, blockers: [map.door] }];
  sample.shutterChanged(after, blocked, map.door.id);
  assert.equal(away.frame, -1);
  sample.selectLights(streetLamps(map, true));
  assert.equal(sample.cache.size, 0);
});
