import { test } from "node:test";
import assert from "node:assert/strict";
import { CityScene } from "../dist/scene.js";

for (const horizontal of [true, false]) {
  test((horizontal ? "horizontal" : "vertical") + " road dashes stay fixed as the camera pans", () => {
    const road = { x: 310, y: 475, width: horizontal ? 960 : 96, height: horizontal ? 96 : 960 };
    const probe = (horizontal ? road.x : road.y) + 413;
    for (const pan of [-24, 0, 12, 24, 95.75, 96, 108, 199.25]) {
      const left = road.x + (horizontal ? pan : 0);
      const top = road.y + (horizontal ? 0 : pan);
      let start, period, phase;
      const ctx = {
        save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, fillRect() {},
        translate() {}, transform() {}, lineTo() {},
        setLineDash(parts) { period = parts.reduce((a, b) => a + b, 0); },
        moveTo(x, y) { start = horizontal ? x : y; },
        stroke() {
          // Canvas advances the pattern by lineDashOffset at the clipped path start.
          phase = (probe - start + this.lineDashOffset) % period;
        },
      };
      const scene = Object.assign(Object.create(CityScene.prototype), { ctx, texturedFloor() {} });
      scene.drawRoads([road], left, left + 600, top, top + 600, 96);
      assert.equal(phase, 413 % 96, "camera offset " + pan);
    }
  });
}
