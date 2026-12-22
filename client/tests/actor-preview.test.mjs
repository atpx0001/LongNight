import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actorLayout } from "../dist/actor-art.js";
import { sampleLight } from "../dist/street-light.js";
import { previewClasses } from "../dist/protocol.js";
import { placeLabels } from "../dist/actor-labels.js";
import { StreetPreview } from "../dist/street-preview.js";
import { DistrictVision } from "../dist/scene-vision.js";

const config = path => JSON.parse(readFileSync(new URL("../../shared/config/" + path + ".json", import.meta.url)));
function preview() {
  const map = { ...config("maps/garage-district"), vision: { halfAngleDeg: 60 }, supplies: [], entries: [] };
  const classes = ["commander", "medic", "engineer", "assault", "gunner", "sniper"].map(id => {
    const role = config("classes/" + id);
    return { ...role, ...config("skills/" + role.skillIds[0]).params };
  });
  const enemies = ["common", "runner", "brute"].map(id => config("enemies/zombie_" + id));
  return new StreetPreview({ map, classes, enemies }, "夜巡");
}

test("neighboring labels clear the leader and keep their own health bars attached", () => {
  const tag = (id, x, y) => ({id, x, y, width: 32, nameY: 92});
  const group = [tag("leader", 812, 375), tag("near", 821, 394), tag("away", 608, 401)];
  const placed = placeLabels(group, "leader");
  assert.deepEqual(placed.get("leader"), {x: 0, y: 0});
  assert.deepEqual(placed.get("away"), {x: 0, y: 0});
  assert(Math.abs(placed.get("near").x) >= 45);
  assert.deepEqual(placed, placeLabels(group.reverse(), "leader"));
});

test("the local street shows three infected silhouettes and hides them behind the player", () => {
  const demo = preview();
  demo.advance(0, 0);
  const { map, vision, enemies } = demo.frame;
  const visible = facing => {
    const cone = new DistrictVision(demo.player, facing, vision.range, map.vision.halfAngleDeg, [...map.walls, map.door]);
    return new Set(enemies.filter(e => cone.sees(e)).map(e => e.kindId));
  };
  assert.equal(visible(vision.facing).size, 3);
  assert.equal(visible({x: -1, y: 0}).size, 0);
});

test("holding E switches once, uses the role's JSON vision and preserves position", () => {
  const demo = preview();
  const origin = [demo.player.x, demo.player.y];
  const intent = { aim: {x: 1, y: 0}, interact: true, fire: false, look: null };
  const visited = new Set();
  for (let n = 0; n < 6; n++) {
    demo.control(intent);
    const id = demo.role.id;
    demo.control(intent);
    demo.advance(n * 40, .04);
    assert.equal(demo.player.classId, id);
    assert.equal(demo.frame.vision.range, config("classes/" + id).visionRange);
    assert.deepEqual([demo.player.x, demo.player.y], origin);
    visited.add(id);
    demo.control({...intent, interact:false});
  }
  assert.equal(visited.size, 6);
});

test("local practice respects the garage wall and effects stop at the facade", () => {
  const demo = preview();
  demo.movement = {x:-1,y:0};
  for (let i = 0; i < 30; i++) demo.advance(i * 50, .05);
  const {garage, playerRadius} = demo.frame.map;
  assert(demo.player.x >= garage.x + garage.width + playerRadius);
  const aim = {x:-1,y:0};
  demo.control({aim, interact:false, fire:true, look:null});
  const [shot] = demo.advance(1600, .04);
  assert.equal(shot.at.x, garage.x + garage.width);
  assert.equal(shot.cue.actorId, demo.frame.selfId);
  assert.equal(demo.advance(1640, .04).length, 0);
});

test("door and short walls match the v4 cast and every indexed sheet fits the actor grid", () => {
  const index = JSON.parse(readFileSync(new URL("../../art/v4/actors.json", import.meta.url)));
  const { cell, scale, anchor, gate, wall } = actorLayout.v4;
  const size = file => {
    const bytes = readFileSync(new URL("../../art/v4/" + file, import.meta.url));
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  };
  assert.deepEqual(index.cell, cell);
  assert.deepEqual(index.anchor, anchor);
  assert.equal(index.scale, scale);
  assert.equal(gate, wall);
  const keys = [...previewClasses.map(role => role.id), "zombie_common", "zombie_runner", "zombie_brute"];
  for (const id of keys) {
    const entry = index.actors[id];
    assert.deepEqual(size(entry.static), cell);
    assert(entry.height * scale < gate, id + " taller than the door");
    assert.equal(entry.actions.walk.rows, 2);
    assert.equal(entry.actions.idle.rows, 2);
    for (const frame of Object.values(entry.actions)) {
      assert.deepEqual(size(frame.path), [frame.cols * cell[0], frame.rows * cell[1]], frame.path);
    }
  }
});

test("an actor crossing a lamp changes lit side with world position and returns to ambient outside it", () => {
  const point = { x: 320, y: 500 };
  const lamp = { ...point, origin: point, pool: point, blockers: [], power: 1, height: 78, radius: 152, color: "#ff873f" };
  const sample = delta => sampleLight([lamp], {x: lamp.x + delta, y: lamp.y});
  assert.equal(sample(0).strength, 1);
  assert.equal(sample(0).color, lamp.color);
  assert.equal(sample(-55).strength, sample(55).strength);
  assert.equal(sample(-55).side, -sample(55).side);
  assert(sample(-55).side > 0);
  assert.equal(sample(152).strength, 0);
  assert.equal(sample(153).strength, 0);
  assert.equal(sampleLight([], {x: 0, y: 0}).strength, 0);
});
