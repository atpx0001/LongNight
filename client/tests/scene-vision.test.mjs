import assert from "node:assert/strict";
import { test } from "node:test";
import { DistrictVision } from "../dist/scene-vision.js";

const origin = { x: 14200, y: 14200 };
const east = { x: 1, y: 0 };
const door = { id: "shutter", x: 14300, y: 14160, width: 20, height: 80 };

test("world cone includes the 60-degree boundary and turns at the same foot point", () => {
  const vision = new DistrictVision(origin, east, 640, 60, []);
  assert(vision.sees({ x: origin.x + 100, y: origin.y + 100 * Math.sqrt(3) }));
  assert(!vision.sees({ x: origin.x + 100, y: origin.y + 174 }));
  const teammate = { x: origin.x + 155, y: origin.y };
  assert(vision.sees(teammate));
  assert(!new DistrictVision(origin, { x: -1, y: 0 }, 640, 60, []).sees(teammate));
});

test("maximum range is in world units and the design viewport still cuts the cone", () => {
  const bearing = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
  const at = (distance) => ({ x: origin.x + distance * bearing.x, y: origin.y + distance * bearing.y });
  const engineer = new DistrictVision(origin, bearing, 480, 60, []);
  const sniper = new DistrictVision(origin, bearing, 870, 60, []);
  assert(engineer.sees(at(480)));
  assert(!engineer.sees(at(650)));
  assert(sniper.sees(at(650)));
  assert(!sniper.sees(at(813)));
});

test("the near shutter face is visible, the far face is blocked, and the open gap passes sight", () => {
  const closed = new DistrictVision(origin, east, 640, 60, [door]);
  const nearEdge = [{ x: 14300, y: 14160 }, { x: 14300, y: 14240 }];
  assert.equal(closed.visibleParts(...nearEdge).length, 1);
  assert(closed.sees({ x: 14300, y: 14200 }));
  assert(!closed.sees({ x: 14320, y: 14200 }));
  const beyond = { x: 14400, y: 14200 };
  assert(!closed.sees(beyond));
  assert(new DistrictVision(origin, east, 640, 60, []).sees(beyond));
});

test("a tracer between lit points cannot cross the shadow of a wall corner", () => {
  const vision = new DistrictVision(origin, east, 640, 60, [door]);
  const from = { x: 14400, y: 14075 };
  const to = { x: 14400, y: 14325 };
  assert(vision.sees(from) && vision.sees(to));
  assert.equal(vision.visibleParts(from, to).length, 2);
});
