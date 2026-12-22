import { DESIGN_HEIGHT, DESIGN_WIDTH } from "./model.js";

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing LongNight element: " + id);
  return node as T;
}

export function text(node: HTMLElement, content: string): void {
  if (node.textContent !== content) node.textContent = content;
}

// While one thumb holds the stick, a second finger does not produce clicks, so
// in-match buttons act on press. Keyboard activation still arrives as a click.
export function onPress(button: HTMLButtonElement, action: () => void): void {
  button.addEventListener("pointerdown", (event) => {
    if (event.button === 0 && !button.disabled) action();
  });
  button.addEventListener("click", (event) => {
    if (event.detail === 0) action();
  });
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
    viewport.style.setProperty("--stage-half-height", height / 2 + "px");
    // Every control is laid out in rem, ten interface units each. One unit is
    // 1px on an 844 × 390 phone. The pixel font needs whole device pixels, so
    // larger screens grow in half steps, or in full steps at DPR 1.
    const step = devicePixelRatio >= 2 ? .5 : 1;
    const fits = width / (portrait ? 390 : 800);
    const unit = fits < 1 ? fits : Math.max(1, Math.min(fits, Math.round(width / (portrait ? 480 : 1055) / step) * step));
    document.documentElement.style.fontSize = unit * 10 + "px";
    document.documentElement.classList.toggle("roomy", viewport.clientHeight / unit > 430);
  };
  fit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(viewport);
  window.addEventListener("resize", fit);
}
