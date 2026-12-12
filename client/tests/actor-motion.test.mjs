import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stepLength } from "../dist/locomotion.js";
import { TextureAtlas } from "@esotericsoftware/spine-core";
import { SceneMotion } from "../dist/scene-motion.js";
import { ActorAnimations } from "../dist/animation.js";
import { actorLayout, spineActorIds, spineFootroom, spineHeadroom } from "../dist/actor-art.js";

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
      id, classId: id, x: 0, y: y * direction, facing: { x: 0, y: direction },
    }] }, [], t);
    const assertWalk = t => {
      const frame = pose(t);
      assert.equal(frame.clip.name, "walk_" + side);
      assert.equal(frame.mirror, side === "BL");
      const regions = take(frame).map(part => part.name);
      assert.equal(regions.filter(name => name.endsWith("-boot")).length, 2);
      assert.ok(regions.includes("idle_" + side + "-torso"));
      assert.ok(regions.includes("walk_" + side + "-pelvis"));
      assert.ok(!regions.some(name => name.endsWith("-stance")));
      return frame.phase;
    };
    observe(0, 0);
    assert.ok(take(pose(10)).some(part => part.name === "idle_" + side + "-stance"));
    observe(100, 10);
    const before = assertWalk(100);
    // Redrawing a stationary snapshot must not advance the supporting boot.
    assert.equal(assertWalk(166), before);
    observe(200, 20);
    assert.ok(assertWalk(200) > before);
    observe(300, 20);
    assert.equal(assertWalk(350), assertWalk(300));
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

const crew = spineActorIds.filter(id => !id.startsWith("zombie_"));

test("heel and toe stay fixed on the street for the entire supporting half-cycle", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    for (const back of [false, true]) for (const mirror of [false, true]) {
      const frame = actors.spineFrame(id, "walk", back, mirror);
      const flip = mirror ? -1 : 1;
      for (const scale of [.5, .56]) for (const side of ["far", "near"]) {
        for (const speed of [80, 240, 300]) for (const horizontal of [0, Math.SQRT1_2, 1]) {
          const dx = -flip * horizontal;
          const dy = (back ? -1 : 1) * Math.sqrt((1 - dx * dx) / 2);
          const foot = t => {
            const phase = (1 + t + (side === "far" ? .1 : .6)) % 1;
            frame.gait = { phase, speed, scale, weight: 1, dx, dy };
            const boot = take(frame).find(p => p.name.endsWith(side + "-boot"));
            const { cell, anchor } = actorLayout.v4;
            assert.ok(boot.corners.every(([x, y]) => x >= -anchor[0] && x < cell[0] - anchor[0] &&
              y >= -anchor[1] && y < cell[1] + spineFootroom - anchor[1]), id + " boot out of bounds at " + t);
            const distance = t * stepLength(speed);
            // The bottom corners span the sole. Add the actor's displacement
            // in projected world coordinates to undo the moving camera.
            return boot.corners.slice(2).map(([x, y]) =>
              [x * flip * scale + dx * distance, y * scale + dy * distance]);
          };
          const start = foot(-.25);
          for (let i = 1; i <= 12; i++) {
            foot(i / 24 - .25).forEach(([x, y], edge) => {
              assert.ok(Math.hypot(x - start[edge][0], y - start[edge][1]) < .001,
                [id, side, back, mirror, scale, speed, dx, i].join(" / "));
            });
          }
        }
      }
    }
  }
}));

test("boots push back throughout stance and only recover above the floor", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    for (const back of [false, true]) for (const mirror of [false, true]) {
      const frame = actors.spineFrame(id, "walk", back, mirror);
      const dx = mirror ? 1 : -1;
      for (const side of ["far", "near"]) {
        const ankle = frame.actor.skeleton.findBone(side + "-boot");
        const sample = step => {
          // Begin with the foot in front, then trace both halves of the cycle.
          const phase = ((side === "far" ? .85 : .35) + step / 24) % 1;
          frame.gait = { phase, dx, dy: 0, weight: 1, scale: .5, speed: 240 };
          take(frame);
          return { forward: ankle.worldX * (mirror ? -1 : 1) * dx, height: ankle.worldY };
        };
        const ground = sample(6).height;
        let last = sample(0);
        for (let i = 1; i <= 24; i++) {
          const foot = sample(i);
          const label = [id, back, mirror, side, i].join(" / ");
          assert.ok(i <= 12 ? foot.forward < last.forward : foot.forward > last.forward, label);
          if (i > 12 && i < 24) assert.ok(foot.height > ground + 1, label);
          if (i === 18) assert.ok(foot.height > ground + 7, label);
          last = foot;
        }
      }
    }
  }
}));

test("a planted boot opposes screen movement even when aiming across it or backing up", () => withPack(actors => {
  const id = "commander", take = recordPose(id);
  // The first two moves strafe across the aim, the last is an actual retreat.
  for (const [x, y] of [[0, 1], [0, -1], [-1, 1]]) for (const sign of [-1, 1]) {
    actors.observe(null, [], 0);
    const facing = { x: sign, y: 0 };
    for (let t = 0; t <= 300; t += 50) actors.observe({
      elapsedMs: t, players: [{ id, classId: id, x: t * x * sign * .15, y: t * y * sign * .15, facing }],
    }, [], t);
    const frame = actors.frame(id, id, 300, "active", undefined, undefined, false, 1, true);
    assert.equal(frame.mirror, sign > 0);
    const ankle = frame.actor.skeleton.findBone("far-boot");
    const screenX = phase => {
      frame.gait = { ...frame.gait, phase, contact: undefined };
      take(frame);
      return ankle.worldX * (frame.mirror ? -1 : 1);
    };
    const step = x === -1 ? screenX(.05) - screenX(.15) : screenX(.15) - screenX(.05);
    assert.ok(step * (x - y) * sign < 0, [x, y, sign].join(" / "));
  }
}));

test("interpolated movement, changes of speed, a delayed packet and braking respect each footprint", () => withPack(actors => {
  const motion = new SceneMotion();
  const id = "commander", take = recordPose(id);
  let previous, count = 0, x = 14500;
  const observe = (time, dx) => {
    x += dx;
    const snapshot = { elapsedMs: time, selfId: id, players: [{ id, classId: id, x, y: 14000 }] };
    motion.observe(snapshot, time);
    actors.observe(snapshot, [], time);
  };
  const sample = now => {
    const at = motion.sample(now)?.players[0] ?? { x, y: 14000 };
    const frame = actors.frame(id, id, now, "active", undefined, undefined, false, 1, false, at);
    const { phase, scale } = frame.gait;
    const side = phase >= .35 && phase < .85 ? "near" : "far";
    const foot = take(frame).find(part => part.name.endsWith(side + "-boot"));
    const [u, v] = foot.corners[2];
    const px = (at.x - at.y) * Math.SQRT1_2 - u * scale;
    const py = (at.x + at.y) * .5 + v * scale;
    if (previous?.side === side) {
      assert.ok(Math.hypot(px - previous.px, py - previous.py) < .001, id + " slip at " + now);
      count++;
    }
    previous = { side, px, py };
    return phase;
  };
  observe(0, 0);
  for (const [i, dx] of [5, 6, 10, 12, 15, 14, 11, 6, 3].entries()) {
    const t = (i + 1) * 50;
    observe(t, dx);
    for (const offset of [0, 13, 33, 49]) sample(t + offset);
  }
  const phase = sample(500);
  assert.equal(sample(565), phase);
  observe(575, 0);
  sample(575);
  sample(605);
  assert.ok(count >= 32);
  assert.equal(actors.frame(id, id, 710, "active").clip.name, "idle_FL");
}));

test("moving fire keeps the same foot positions as walking and returns to a single stance", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    const shot = { cue: { kind: "fire", actorId: id }, from: { x: 5, y: 0 }, at: { x: 4, y: 1 } };
    const observe = (time, x, effects = []) => actors.observe({
      elapsedMs: time, players: [{ id, classId: id, x, y: -x, facing: { x: -1, y: 1 } }],
    }, effects, time);
    for (let t = 0; t <= 300; t += 50) observe(t, -t * .15);
    const pose = () => actors.frame(id, id, 330, "active");
    const boots = parts => parts.filter(p => p.name.endsWith("-boot"));
    const walking = boots(take(pose()));
    observe(300, -45, [shot]);
    const firing = take(pose());
    assert.ok(firing.some(p => p.name.startsWith("fire_FL") && p.name.endsWith("-torso")));
    assert.equal(walking.length, 2);
    assert.deepEqual(boots(firing), walking);
    assert.equal(actors.frame(id, id, 333, "active", undefined, undefined, true).gait, undefined);
    observe(350, -45);
    const idle = actors.frame(id, id, 500, "active");
    assert.equal(idle.gait, undefined);
    assert.equal(idle.clip.name, "idle_FL");
    assert.equal(boots(take(idle)).length, 0);
  }
}));

test("the step clock follows distance, including slower movement and a reversal", () => withPack(actors => {
  const id = "commander";
  for (const speed of [80, 240, 285]) {
    actors.observe(null, [], 0);
    const step = (t, distance) => actors.observe({ elapsedMs: t, players: [
      { id, classId: id, x: -distance * Math.SQRT1_2, y: distance * Math.SQRT1_2 },
    ] }, [], t);
    for (let t = 0; t <= 300; t += 50) step(t, t * speed / 1000);
    const pose = t => actors.frame(id, id, t, "active");
    const phase = pose(300).phase;
    assert.equal(pose(350).phase, phase);
    step(350, .35 * speed);
    const delta = (pose(350).phase - phase + 1) % 1;
    assert.ok(Math.abs(delta * stepLength(speed) - .05 * speed) < .001);
    step(400, .3 * speed);
    assert.equal(pose(400).mirror, true);
    assert.ok(Math.abs((pose(400).phase - phase + 1) % 1 - 2 * delta) < .001);
  }
}));

test("walking stays at standing height with a straight support leg and a low swing at 30 Hz", () => withPack(actors => {
  const speed = 240;
  const delta = speed / (30 * stepLength(speed));
  for (const id of crew) {
    const take = recordPose(id);
    for (const back of [false, true]) {
      const frame = actors.spineFrame(id, "walk", back);
      const skeleton = frame.actor.skeleton;
      const hips = skeleton.findBone("pelvis");
      take(actors.spineFrame(id, "idle", back));
      const standing = hips.y;
      const knees = ["far-shin", "near-shin"].map(name => skeleton.findBone(name));
      for (const [dx, dy] of [[-1, 0], [0, Math.SQRT1_2], [-Math.SQRT1_2, -.5]]) {
        const angles = phase => {
          frame.phase = phase;
          frame.gait = { dx, dy, speed, weight: 1, phase, scale: .5 };
          const parts = take(frame);
          assert.ok(hips.y >= standing && hips.y <= standing + 3.1, id + " hip height");
          assert.ok(parts.some(p => p.name === (back ? "idle_BL-torso" : "idle_FL-torso")));
          assert.ok(Math.min(...knees.map(k => k.rotation)) <= 23, id + " support knee");
          return knees.map(knee => knee.rotation);
        };
        for (let i = 0; i < 48; i++) {
          const a = angles(i / 48);
          const b = angles((i / 48 + delta) % 1);
          for (let k = 0; k < 2; k++) {
            assert.ok(a[k] > 10 && a[k] < 56, [id, back, i, k, a[k]].join(" / "));
            assert.ok(Math.abs(a[k] - b[k]) < 20, [id, back, i, k, a[k], b[k]].join(" / "));
          }
        }
      }
    }
  }
}));

test("holding aim between shots keeps the raised arms without interrupting either foot", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    const shot = { cue: { kind: "fire", actorId: id }, from: { x: 0, y: 0 }, at: { x: 5, y: 0 } };
    for (let t = 0; t <= 500; t += 50) actors.observe({
      elapsedMs: t, players: [{ id, classId: id, x: t * .2, y: 0, facing: { x: 1, y: 0 } }],
    }, t === 250 ? [shot] : [], t);
    const parts = aiming => take(actors.frame(id, id, 510, "active", undefined, undefined, false, 1, aiming));
    const ready = parts(true), released = parts(false);
    const boots = items => items.filter(p => p.name.endsWith("-boot"));
    assert.ok(ready.some(p => p.name.startsWith("fire_FL") && p.name.endsWith("-torso")));
    assert.ok(released.some(p => p.name === "idle_FL-torso"));
    assert.equal(boots(ready).length, 2);
    assert.deepEqual(boots(ready), boots(released));
  }
}));

test("strafing keeps the aim side and backing up reverses the cycle continuously", () => withPack(actors => {
  const id = "commander";
  const observe = (t, x, y, facing) => actors.observe({
    elapsedMs: t, players: [{ id, classId: id, x, y, facing }],
  }, [], t);
  const pose = t => actors.frame(id, id, t, "active");
  observe(0, 0, 0, { x: 1, y: 0 });
  observe(50, -8, 8, { x: 1, y: 1 });
  assert.equal(pose(50).mirror, true);
  observe(100, 0, 0, { x: 1, y: 1 });
  assert.equal(pose(100).mirror, true);
  const before = pose(150).phase;
  observe(150, -8, 8, { x: 1, y: -1 });
  const reversed = pose(150).phase;
  assert.equal(pose(150).mirror, true);
  assert.equal(pose(200).phase, reversed);
  assert.ok(reversed >= 0 && reversed < 1);
  assert.ok((before - reversed + 1) % 1 < .2);
}));

test("standing posture also applies at low speed, during speed boosts and with reduced motion", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    for (const speed of [80, 240, 300]) {
      actors.observe(null, [], 0);
      const self = { id, classId: id, x: 0, y: 0 };
      const observe = t => actors.observe({ elapsedMs: t, players: [{ ...self, x: speed * t / 1000 }] }, [], t);
      observe(0);
      const frame = actors.frame(id, id, 0, "active");
      take(frame);
      const hips = frame.actor.skeleton.findBone("pelvis");
      const standing = hips.y;
      for (let t = 50; t <= 400; t += 50) observe(t);
      for (const reduced of [false, true]) {
        const walking = actors.frame(id, id, 423, "active", undefined, undefined, reduced);
        const regions = take(walking);
        assert.ok(hips.y >= standing);
        assert.equal(regions.filter(part => part.name.endsWith("-boot")).length, 2);
        assert.ok(regions.some(part => part.name === "idle_FL-torso"));
        if (reduced) assert.equal((walking.gait.phase * 4) % 1, 0);
      }
    }
  }
}));

test("forward steps lead with the shoulders without shifting either boot or tilting a retreat", () => withPack(actors => {
  for (const id of crew) {
    const take = recordPose(id);
    for (const back of [false, true]) for (const mirror of [false, true]) {
      const frame = actors.spineFrame(id, "walk", back, mirror);
      const rig = frame.actor.skeleton;
      const hips = rig.findBone("pelvis"), head = rig.findBone("head");
      const forward = mirror ? 1 : -1;
      const sample = (dx, speed, phase, weight = 1) => {
        frame.gait = { phase, idlePhase: phase, speed, weight, dx, dy: 0, reverse: dx * forward < 0, scale: .5 };
        const boots = take(frame).filter(part => part.name.endsWith("-boot"));
        // Bone positions are in left-facing local space before the Canvas mirror.
        return { lead: hips.worldX - head.worldX, height: hips.worldY, boots };
      };
      for (let i = 0; i < 12; i++) {
        const phase = i / 12;
        const walking = sample(forward, 240, phase);
        const slow = sample(forward, 90, phase);
        const retreat = sample(-forward, 240, phase);
        assert.ok(walking.lead > 3 && walking.lead < 13, id + " forward neck position");
        assert.ok(walking.lead >= slow.lead && slow.lead >= retreat.lead);
        assert.equal(retreat.lead, sample(0, 240, phase).lead);
        assert.equal(walking.height, retreat.height);
        assert.deepEqual(walking.boots, retreat.boots);
        assert.equal(sample(forward, 240, phase, 0).lead, sample(0, 240, phase, 0).lead);
      }
    }
  }
}));
