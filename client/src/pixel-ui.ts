// Small pixel graphics shared by the menus, HUD and result screen.
import type { ArrivalSide } from "./protocol.js";

const sheets = { hud: 5, waves: 6, support: 8, actions: 8, skills: 18, roles: 6 } as const;
export type IconName = readonly [sheet: keyof typeof sheets, column: number];

export const icons = {
  ammo: ["hud", 2], aim: ["hud", 3], hand: ["hud", 4],
  search: ["waves", 0], searching: ["waves", 1],
  firepower: ["waves", 3], vitality: ["waves", 4], mobility: ["waves", 5],
  heal: ["support", 0], slow_field: ["support", 1], ammo_crate: ["support", 2], supply_crate: ["support", 3],
  voucher: ["support", 4],
  look: ["actions", 0], rescue: ["actions", 1],
} as const satisfies Record<string, IconName>;

export function setIcon(node: HTMLElement, [sheet, column]: IconName): void {
  if (node.dataset.icon === sheet + column) return;
  node.dataset.icon = sheet + column;
  node.classList.add("icon");
  node.setAttribute("aria-hidden", "true");
  node.style.setProperty("--sheet", "var(--" + sheet + "-icons)");
  node.style.setProperty("--columns", String(sheets[sheet]));
  node.style.setProperty("--column", String(column));
}

const shapes = {
  moon: ["..###...", ".###....", "###.....", "###.....", "###....#", "####..##", ".######.", "..####.."],
  sun: ["#....##....#", ".#........#.", "....####....", "..########..", ".##########.", "############"],
  chevron: ["##...", ".##..", "..##.", "...##", "...##", "..##.", ".##..", "##..."],
} as const;

export function shape(name: keyof typeof shapes): SVGSVGElement {
  const rows = shapes[name];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 " + rows[0].length + " " + rows.length);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(name);
  path.setAttribute("d", rows.flatMap((row, y) => [...row].map((cell, x) =>
    cell === "#" ? "M" + x + " " + y + "h1v1h-1z" : "")).join(""));
  svg.append(path);
  return svg;
}

export interface DiscLook {
  fill: string;
  top?: string;
  rim: string;
  /** Lit part of the rim, clockwise from the top. */
  ring?: number;
  /** Part of the face still covered by a cooldown. */
  shade?: number;
  alpha?: number;
}

// Round controls are drawn on a coarse grid, two interface units per cell,
// and scaled up without smoothing to match the street and the portraits.
export function paintDisc(canvas: HTMLCanvasElement, diameter: number, look: DiscLook): void {
  const cells = Math.round(diameter / 2);
  const { fill, top = fill, rim, alpha = 1 } = look;
  const quantize = (part: number) => Math.round(Math.max(0, Math.min(1, part)) * 60) / 60;
  const ring = quantize(look.ring ?? 1), shade = quantize(look.shade ?? 0);
  const key = [cells, fill, top, rim, ring, shade, alpha].join();
  if (canvas.dataset.look === key) return;
  canvas.dataset.look = key;
  canvas.width = canvas.height = cells;
  const context = canvas.getContext("2d");
  if (!context) return;
  const radius = cells / 2;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const dx = x + .5 - radius, dy = y + .5 - radius;
      const depth = radius - Math.hypot(dx, dy);
      if (depth < 0) continue;
      const turn = (Math.atan2(dx, -dy) / Math.PI / 2 + 1) % 1;
      context.globalAlpha = depth < 3 ? 1 : alpha;
      context.fillStyle = depth < 1 ? "#050a14" : depth < 3 ? (turn < ring ? rim : "#2a3b50")
        : turn < shade ? "#070d18" : dy < -cells * .12 ? top : fill;
      context.fillRect(x, y, 1, 1);
    }
  }
}

export interface NightWave {
  startsAtMs: number;
  state: "done" | "now" | "next" | "later";
}

/** The match as one line: the moon walks from dusk to sunrise past each wave. */
export class NightLine {
  private readonly moon = shape("moon");
  private ticks: HTMLElement[] = [];

  constructor(private readonly root: HTMLElement) {
    const ahead = document.createElement("span");
    ahead.className = "ahead";
    root.prepend(ahead, this.moon, shape("sun"));
  }

  show(elapsedMs: number, durationMs: number, waves: readonly NightWave[]): void {
    const part = (ms: number) => Math.max(0, Math.min(1, ms / Math.max(1, durationMs))) * 100 + "%";
    if (this.ticks.length !== waves.length) {
      for (const tick of this.ticks) tick.remove();
      this.ticks = waves.map(() => document.createElement("span"));
      this.moon.before(...this.ticks);
    }
    waves.forEach((wave, index) => {
      const tick = this.ticks[index];
      tick.className = "tick " + wave.state;
      tick.style.left = part(wave.startsAtMs);
    });
    this.root.style.setProperty("--now", part(elapsedMs));
    this.moon.toggleAttribute("hidden", elapsedMs >= durationMs);
  }
}

export function clock(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

export function gateName(sides: readonly ArrivalSide[]): string {
  return sides.length > 1 ? "东西两侧" : sides[0] === "west" ? "西街口" : "东街口";
}
