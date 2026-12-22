import type { SurfaceLight } from "./surface-light.js";

// Cover, guide and match share one context. Explicit Canvas starts cold:
// no GPU context and no material downloads until L is pressed.
export let activeSurface: SurfaceLight | undefined;
const listeners = new Set<() => void>();

export function onLightingChange(listener: () => void): void {
  listeners.add(listener);
  if (activeSurface) listener();
}

export function setupLighting(canvas: HTMLCanvasElement, use: (surface?: SurfaceLight) => void): void {
  let enabled = new URLSearchParams(location.search).get("lighting") !== "canvas";
  let started = false;
  let state = "loading";
  let instance: SurfaceLight | undefined;
  function refresh() {
    activeSurface = enabled ? instance : undefined;
    canvas.dataset.lighting = enabled ? state : "canvas";
    use(activeSurface);
    for (const fn of listeners) fn();
    if (enabled && !started) {
      started = true;
      void import("./surface-light.js").then(m => m.createSurface(update)).catch(error => {
        console.warn("继续使用 Canvas 2D", error);
        update();
      });
    }
  }
  function update(surface?: SurfaceLight) {
    instance = surface;
    state = !surface ? "fallback" : surface.incomplete ? "partial" : "webgl2";
    refresh();
  }
  window.addEventListener("keydown", event => {
    if (event.code !== "KeyL" || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.isComposing || (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.matches("input,textarea,select")))) return;
    event.preventDefault();
    enabled = !enabled;
    refresh();
  });
  refresh();
}
