import { DESIGN_HEIGHT, DESIGN_WIDTH } from "./model.js";

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing LongNight element: " + id);
  return node as T;
}

export function text(node: HTMLElement, content: string): void {
  if (node.textContent !== content) node.textContent = content;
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
    viewport.style.setProperty("--heading-size", portrait ? "43px" : bounded(30, width * .059, 78));
    viewport.style.setProperty("--panel-space", bounded(8, height * .023, 20));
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
