import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CityScene } from "../dist/scene.js";
import { actorView, sceneryInOrder } from "../dist/scene-depth.js";
import { DistrictVision } from "../dist/scene-vision.js";
import { sampleLight, streetLamps, weight, wetness, repairVanId } from "../dist/street-light.js";
import { vanScenery } from "../dist/repair-van.js";
import { streetPreview } from "../web-assets.mjs";
import { StreetPreview } from "../dist/street-preview.js";

const map = JSON.parse(readFileSync(new URL("../../shared/config/maps/garage-district.json", import.meta.url)));
const van = map.walls.find(w => w.id === repairVanId);
const lights = streetLamps(map, true);
const street = CityScene.prototype;
const center = { x: van.x + van.width / 2, y: van.y + van.height / 2 };
const eye = { x: 14618, y: 14452 };

test("the preview uses the authoritative bay, blocks the van and leaves the normal east route clear", async () => {
  const data = JSON.parse(await streetPreview());
  assert.deepEqual(data.map.walls, map.walls);
  assert.deepEqual(van, { id: repairVanId, x: 14344, y: 14316, width: 144, height: 64 });
  const demo = new StreetPreview(data, "夜巡");
  const walk = (x, y, ticks) => {
    demo.movement = {x, y};
    for (let i = 0; i < ticks; i++) demo.advance(32 * i, .032);
  };
  walk(-Math.SQRT1_2, -Math.SQRT1_2, 20);
  walk(-1, 0, 32);
  assert.ok(demo.player.x > van.x && demo.player.x < van.x + van.width);
  walk(0, -1, 18);
  assert.ok(demo.player.y >= van.y + van.height + map.playerRadius);
  assert.ok(demo.player.y < van.y + van.height + map.playerRadius + 8);
  walk(0, 1, 6);
  walk(1, 0, 45);
  assert.ok(demo.player.x > map.garage.x + map.garage.width);
  assert.equal(lights.some(lamp => lamp.owner === repairVanId), false);
  const behind = { x: center.x, y: center.y + 90 };
  const fog = new DistrictVision(behind, {x: 0, y: -1}, 730, 60, map.walls);
  assert.equal(fog.sees(center), false);
  const old = map.walls.filter(w => w.id !== repairVanId);
  assert.equal(new DistrictVision(behind, {x: 0, y: -1}, 730, 60, old).sees(center), true);
  assert.ok(streetLamps({...map, walls: old}, true).every(lamp => !lamp.blockers.includes(van)));
});

test("van draws once in front of the north wall with a common world anchor and two column masks", () => {
  const hits = [];
  const image = {};
  const make = camera => vanScenery(van, street.footprint(van, camera), { image });
  const obj = make(eye);
  const north = map.walls.find(w => w.id === "garage-north");
  const south = map.walls.find(w => w.id === "garage-south");
  assert.deepEqual(sceneryInOrder([{footprint:south},obj,{footprint:north}]).map(s=>s.footprint), [north, van, south]);
  const ctx = { drawImage: (...args) => hits.push(args) };
  for (const camera of [eye, { x: eye.x + 5.75, y: eye.y - 12.5 }]) {
    const {surfaces} = make(camera);
    const p = street.project(center.x, center.y, camera);
    for (const face of surfaces) face.draw(ctx);
    assert.deepEqual(hits.splice(0), [[image, p.x - 96, p.y - 140]]);
    assert.equal(surfaces.length, 2);
    for (const face of surfaces) {
      face.mask(ctx);
      assert.deepEqual(hits.splice(0), [[image, p.x - 96, p.y - 140]]);
    }
  }
  const inFront = street.project(van.x + 76, van.y + van.height + 19, eye);
  assert.deepEqual(actorView(inFront, 44, obj.surfaces), { feet:true, chest:true });
  const behind = street.project(van.x - 19, van.y + 2, eye);
  assert.deepEqual(actorView(behind, 32, obj.surfaces), { feet:false, chest:false });
  const clear = vanScenery(van, street.footprint(van, eye), { image, alpha: new Uint8ClampedArray(192 * 208 * 4) });
  assert.deepEqual(actorView(behind, 32, clear.surfaces), { feet:true, chest:true });
});

test("north work area, east opening and shutter respect walls and emission sides", () => {
  const east = lights.find(l => l.owner === "garage-east-passage");
  const west = lights.find(l => l.owner === map.door.id);
  const open = streetLamps(map, false).find(l => l.owner === map.door.id);
  assert.ok(weight(east, {x:14620,y:14448}) > .5 && weight(east,{x:14710,y:14448}) > .5);
  // The first ray crosses the opening at y=14414. Moving the receiver
  // 14 units east intercepts the jamb above the opening at y=14391.
  assert.ok(weight(east,{x:14620,y:14334}) > 0);
  assert.equal(weight(east,{x:14634,y:14334}), 0);
  assert.equal(weight(west,{x:14230,y:14436}), 0);
  const expected = open.power * (1 - ((14230 - open.pool.x) / open.radius) ** 2) ** 2;
  assert.ok(Math.abs(weight(open,{x:14230,y:14436}) - expected) < 1e-6);
  assert.ok(weight(open,{x:14215,y:14436}) < expected);
  assert.equal(weight(open,{x:open.pool.x-open.radius,y:14436}), 0);
  assert.ok(weight(west,{x:14314,y:14436}) > .5);
  const bench = lights.find(l => l.owner === "garage-north" && l.height === 60);
  assert.ok(weight(bench,{x:14566,y:14369}) > .8);
  assert.equal(weight(bench,{x:14566,y:14288}), 0);
  assert.equal(weight(bench,{x:14476,y:14352}), 0);
  assert.equal(wetness(map.garage,center), 0);
  assert.equal(wetness(map.garage,{x:14720,y:14448}), 1);
});

test("the same world receiver blends both warehouse lamps continuously, including the old crossover", () => {
  const warehouse = lights.filter(l => l.owner === "warehouse");
  assert.deepEqual(warehouse.map(l => [l.x,l.y,l.height]), [[15014,14406,88],[15137,14406,89]]);
  const mid = {x:15075.5,y:14456};
  assert.equal(weight(warehouse[0],mid),weight(warehouse[1],mid));
  const cross = x => sampleLight(lights,{x,y:14456});
  let last = cross(14900);
  for(let x=14901; x<15270; x++){
    const next=cross(x);
    assert.ok(Math.hypot(next.castX-last.castX,next.castY-last.castY)<.8, "shadow jump at "+x);
    assert.ok(Math.abs(next.strength-last.strength)<.05, "falloff jump at "+x);
    last=next;
  }
  assert.equal(cross(15075).color, "#ffaf59");
  const green = sampleLight(lights,{x:14808,y:14916});
  assert.ok(green.side < 0 && green.castX > 0);
  assert.ok(green.strength > .95);
  assert.equal(sampleLight(lights,{x:14845,y:14520}).color, "#89afd8");
  const apron = sampleLight(lights, {x:15167.36,y:14532.66});
  assert.equal(apron.color, "#ffaf59");
  assert.ok(apron.strength > .22 && apron.strength < .4);
  assert.ok(apron.side > 0 && apron.castX < 0);
});
