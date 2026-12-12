import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { TextureAtlas } from "@esotericsoftware/spine-core";
import { ActorAnimations } from "../dist/animation.js";
import { actorLayout, spineActorIds, spineHeadroom } from "../dist/actor-art.js";

const root = new URL("../../", import.meta.url);
const files = value => new URL(value, root);
const text = value => readFileSync(files(value), "utf8");
const spineFile = (id, extension) => "./art/v4/spine/" + id + "." + extension;

async function withPack(run, missing) {
  const requests = [];
  const oldImage = globalThis.Image;
  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async value => {
      requests.push(value);
      if (value === missing || !existsSync(files(value))) return { ok: false, status: 404 };
      return { ok: true, text: async () => text(value), json: async () => JSON.parse(text(value)) };
    };
    globalThis.Image = class {
      listeners = new Map();
      addEventListener(type, next) { this.listeners.set(type, next); }
      set src(value) {
        requests.push(value);
        if (value === missing || !existsSync(files(value))) {
          this.listeners.get("error")?.();
          return;
        }
        const bytes = readFileSync(files(value));
        this.naturalWidth = bytes.readUInt32BE(16);
        this.naturalHeight = bytes.readUInt32BE(20);
        this.listeners.get("load")?.();
      }
    };
    const actors = new ActorAnimations(() => {}, "v4");
    await actors.ready;
    run(actors, requests);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldImage === undefined) delete globalThis.Image;
    else globalThis.Image = oldImage;
  }
}

function recordPose(id) {
  const atlas = new TextureAtlas(text(spineFile(id, "atlas")));
  const names = new Map(atlas.regions.map(({ name, x, y }) => [x + ":" + y, name]));
  return frame => {
    let matrix;
    const parts = [];
    frame.actor.paint({
      globalAlpha: 1,
      save() {},
      restore() {},
      translate() {},
      transform(...value) { matrix = value; },
      drawImage(image, x, y, width, height) {
        const [a, b, c, d, e, f] = matrix;
        parts.push({ name: names.get(x + ":" + y), corners: [
          [e, f], [e + a * width, f + b * width], [e + c * height, f + d * height],
          [e + a * width + c * height, f + b * width + d * height],
        ] });
      },
    }, frame, 0, 0);
    return parts;
  };
}

test("v4 loads exactly nine Spine triplets and retains its muzzle landmarks", () => withPack((actors, requests) => {
  assert.deepEqual(requests.filter(value => value.startsWith("./art/v4/spine/")).sort(),
    spineActorIds.flatMap(id => ["atlas", "json", "png"].map(extension => spineFile(id, extension))).sort());
  assert.equal(requests.some(value => value.startsWith("./art/v4/sprites/")), false);
  assert.equal(actors.stills.size, 0);
  assert.ok(actors.muzzle("commander", false));
  assert.ok(actors.muzzle("commander", true));
  for (const id of spineActorIds) {
    assert.equal(actors.spineFrame(id, "walk", false).clip.name, "walk_FL");
    assert.equal(actors.spineFrame(id, "idle", true).clip.name, "idle_BL");
    assert.equal(actors.sheet(id, "walk"), undefined);
  }
}));

test("a missing atlas selects only that actor's static fallback", () => withPack((actors, requests) => {
  assert.equal(actors.spineFrame("zombie_brute", "idle", false), null);
  assert.equal(actors.stills.get("zombie_brute").naturalWidth, actorLayout.v4.cell[0]);
  assert.deepEqual(requests.filter(value => value.startsWith("./art/v4/sprites/")), ["./art/v4/sprites/zombie_brute.png"]);
  assert.ok(actors.spineFrame("zombie_runner", "idle", false));
}, spineFile("zombie_brute", "atlas")));

for (const [side, direction] of [["FL", 1], ["BL", -1]]) {
  test(side + " start and stop never paint stance and walking legs together", () => withPack(actors => {
    const id = "commander";
    const take = recordPose(id);
    const pose = t => actors.frame(id, id, t, "active");
    const observe = (t, y) => actors.observe({ elapsedMs: t, players: [{
      id, x: 0, y: y * direction, facing: { x: 0, y: direction },
    }] }, [], t);
    const assertWalk = t => {
      const frame = pose(t);
      assert.equal(frame.clip.name, "walk_" + side);
      assert.equal(frame.mirror, side === "BL");
      const regions = take(frame).map(part => part.name);
      assert.equal(regions.filter(name => name.endsWith("-boot")).length, 2);
      assert.ok(regions.every(name => name.startsWith("walk_" + side + "-")));
      return frame.phase;
    };
    observe(0, 0);
    assert.ok(take(pose(10)).some(part => part.name === "idle_" + side + "-stance"));
    observe(100, 10);
    assert.equal(assertWalk(100), 0);
    assert.ok(assertWalk(133) < assertWalk(166));
    const before = assertWalk(200);
    observe(200, 20);
    assert.equal(assertWalk(200), before);
    observe(300, 20);
    assert.ok(assertWalk(350) > assertWalk(300));
    assert.equal(pose(415).clip.name, "idle_" + side);
    assert.ok(take(pose(415)).some(part => part.name === "idle_" + side + "-stance"));
    actors.observe(null, [], 430);
    assert.equal(pose(431), null);
  }));
}

test("enemy windup and charge stay in their reported windows", () => withPack(actors => {
  const id = "b";
  const action = { kind: "heavy", phase: "windup", startedAtMs: 800, endsAtMs: 1200 };
  const enemy = { id, x: 0, y: 0, slowMultiplier: 1, action };
  actors.observe({ elapsedMs: 1100, players: [], enemies: [enemy] }, [], 20);
  const pose = t => actors.frame(id, "zombie_brute", t, "enemy", .75);
  assert.equal(pose(70).phase, .875);
  assert.equal(pose(200).phase, 1);
  assert.equal(pose(200).clip.name, "windup_FL");
  assert.equal(actors.frame(id, "zombie_brute", 200, "enemy", .75, undefined, true).phase, .35);
  actors.observe({ elapsedMs: 1200, players: [], enemies: [{ ...enemy, action: null }] }, [], 220);
  assert.equal(actors.frame(id, "zombie_brute", 225, "enemy").clip.name, "idle_FL");
  actors.observe({ elapsedMs: 1210, players: [], enemies: [{ ...enemy, action: null }] },
    [{ at: enemy, cue: { actorId: id, kind: "swipe" } }], 230);
  assert.equal(actors.frame(id, "zombie_brute", 390, "enemy").phase, .5);
  assert.equal(actors.frame(id, "zombie_brute", 550, "enemy").clip.name, "idle_FL");
  const charge = { kind: "charge", phase: "active", startedAtMs: 1300, endsAtMs: 1700,
    from: enemy, to: { x: 0, y: -1 } };
  actors.observe({ elapsedMs: 1500, players: [], enemies: [{ ...enemy, action: charge }] }, [], 600);
  const dash = actors.frame(id, "zombie_runner", 650, "enemy", undefined, .5);
  assert.equal(dash.clip.name, "charge_BL");
  assert.equal(dash.phase, .625);
}));

test("support, fire, hit and downed clips keep event timing and honor reduced motion", () => withPack(actors => {
  const id = "commander";
  const frame = (t, downed) => ({ elapsedMs: t, players: [{ id, x: t, y: 0, downed }],
    enemies: [{ id: "b", x: 0, y: 0, slowMultiplier: 1 }] });
  actors.observe(frame(0), [], 0);
  actors.observe(frame(100), [{ at: { x: 98, y: -10 }, cue: { actorId: id, kind: "support" } }], 100);
  const pose = t => actors.frame(id, id, t, "active");
  assert.equal(pose(166).clip.name, "support_BL");
  assert.equal(pose(166).mirror, true);
  assert.equal(pose(414).phase, 314 / 315);
  assert.equal(pose(415).clip.name, "walk_FL");

  const from = { x: 400, y: 0 };
  actors.observe(frame(420), [{ from, at: { x: 410, y: -20 }, cue: { actorId: id, kind: "fire" }, hitId: "b" }], 420);
  assert.equal(pose(470).clip.name, "fire_BL");
  assert.equal(pose(470).phase, 50 / 111);
  assert.equal(actors.frame(id, id, 475, "active", undefined, undefined, true).phase, 53 / 111);
  assert.equal(actors.frame("b", "zombie_brute", 500, "enemy", undefined, undefined, true).phase, .5);
  assert.equal(actors.frame("b", "zombie_brute", 560, "enemy").clip.name, "idle_FL");
  assert.equal(actors.defeatedFrame("b", "zombie_brute").clip.name, "downed_FL");

  actors.observe(frame(550, true), [], 550);
  const downed = actors.frame(id, id, 850, "downed");
  assert.equal(downed.clip.name, "downed");
  assert.ok(downed.phase > 0 && downed.phase < 1);
  assert.equal(actors.frame(id, id, 900, "downed", undefined, undefined, true).phase, 1);
  actors.observe(frame(950, false), [], 950);
  assert.equal(pose(950).clip.name, "walk_FL");
}));

test("all authored region poses fit the shared frame buffer, including brute windup and downed", () => withPack(actors => {
  const { cell: [width, height], anchor: [ax, ay] } = actorLayout.v4;
  let neededHeadroom = false;
  for (const id of spineActorIds) {
    const take = recordPose(id);
    const { animations } = JSON.parse(text(spineFile(id, "json")));
    for (const name of Object.keys(animations)) {
      const frame = actors.spineFrame(id, name.split("_")[0], name.endsWith("_BL"));
      assert.equal(frame.clip.name, name);
      for (let step = 0; step <= 100; step++) {
        frame.phase = step / 100;
        const parts = take(frame);
        assert.ok(parts.length, name);
        for (const { name: region, corners } of parts) {
          assert.ok(region);
          for (const [x, y] of corners) {
            assert.ok(x >= -ax && x < width - ax && y >= -ay - spineHeadroom && y < height - ay, id + ": " + name);
            neededHeadroom ||= y < -ay;
          }
        }
      }
    }
  }
  assert.ok(neededHeadroom);
}));
