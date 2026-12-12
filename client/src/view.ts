import { DESIGN_HEIGHT, DESIGN_WIDTH } from "./model.js";

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing LongNight element: " + id);
  return node as T;
}

export function text(node: HTMLElement, content: string): void {
  if (node.textContent !== content) node.textContent = content;
}

// Source rectangles for the shared illustration. Faces use the actual head
// positions, which are not centered in the full-body cells.
const faces: Record<string, [number, number, number]> = {
  assault: [134, 5, 178], sniper: [529, 0, 182], gunner: [950, 6, 191],
  medic: [143, 416, 178], engineer: [530, 412, 190], commander: [952, 414, 180],
  zombie_common: [72, 842, 178], zombie_runner: [438, 857, 190], zombie_brute: [886, 836, 192],
};
export const portraitOrder = Object.keys(faces);

export function setPortrait(node: HTMLElement, id?: string, fullBody = false): void {
  if (node.dataset.actor === (id ?? "")) return;
  node.dataset.actor = id ?? "";
  const n = portraitOrder.indexOf(id ?? "");
  node.hidden = n < 0;
  if (n < 0 || !id) return;
  const [x, y, side] = fullBody
    ? [(n % 3) * 418, [0, 415, 836][Math.floor(n / 3)], 416]
    : faces[id];
  node.style.setProperty("--atlas-size", (1254 / side * 100) + "%");
  node.style.setProperty("--cut-x", x / (1254 - side) * 100 + "%");
  node.style.setProperty("--cut-y", y / (1254 - side) * 100 + "%");
}

export function fitStage(): void {
  const viewport = element("viewport");
  const stage = element("stage");
  const fit = () => {
    const style = getComputedStyle(viewport);
    const px = (value: string) => parseFloat(value) || 0;
    const availableWidth = viewport.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
    const availableHeight = viewport.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
    const width = Math.min(availableWidth, availableHeight * DESIGN_WIDTH / DESIGN_HEIGHT);
    const height = width * DESIGN_HEIGHT / DESIGN_WIDTH;
    stage.style.width = width + "px";
    stage.style.height = height + "px";
    const portrait = window.innerHeight > window.innerWidth;
    const bounded = (min: number, ideal: number, max: number) => Math.min(Math.max(ideal, min), max) + "px";
    viewport.style.setProperty("--stage-half-height", height / 2 + "px");
    viewport.style.setProperty("--field-height", bounded(34, height * .069, 44));
    viewport.style.setProperty("--joystick-size", portrait
      ? bounded(48, width * .15, 64)
      : bounded(68, width * .115, 144));
    viewport.style.setProperty("--shoot-size", bounded(46, width * .086, 102));
    viewport.style.setProperty("--interact-size", bounded(40, width * .07, 78));
  };
  fit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(viewport);
  window.addEventListener("resize", fit);
}
