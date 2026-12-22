import { activeSurface, onLightingChange } from "./lighting.js";
import type { SurfaceLight } from "./surface-light.js";
import { createCoverRig, litCoverCrew } from "./cover-rig.js";
import { element } from "./view.js";

type Paint = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const beaconPeriod = 2.8;
const fraction = (n: number) => n - Math.floor(n);
const pixel = (n: number) => Math.round(n * 0.5) * 2;

// Positions are in garage-night.png coordinates. Weather stays on the original 2×2 pixel grid.
function glow(ctx: Paint, x: number, y: number, radius: number, color: string, intensity: number) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, color + "00");
  ctx.fillStyle = light;
  ctx.globalAlpha = intensity;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function garage(ctx: Paint, t: number, neon: number, beacon: number) {
  // Slow blades seen through the air conditioner's fixed grille.
  ctx.save();
  ctx.translate(1010, 132);
  ctx.scale(0.61, 1);
  ctx.fillStyle = "#0d1025";
  ctx.globalAlpha = 0.62;
  ctx.rotate(t * 1.6);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(tau / 4);
    ctx.fillRect(-4, 5, 10, 15);
    ctx.fillRect(0, 11, 9, 6);
  }
  ctx.restore();

  glow(ctx, 750, 264, 76, "#ffac41", 0.24 + 0.10 * Math.sin(3 * t));
  glow(ctx, 878, 295, 56, "#ffb84a", 0.25 + 0.09 * Math.sin(4 * t));
  ctx.globalAlpha = 0.78 * (1 - neon);
  ctx.fillStyle = "#032a39";
  ctx.fillRect(1150, 164, 24, 70);
  ctx.fillRect(1128, 186, 22, 26);
  ctx.fillRect(1174, 184, 22, 26);
  glow(ctx, 1162, 198, 88, "#21ffde", 0.46 * neon);

  // The amber reflector revolves inside the dome, facing the viewer once per turn.
  const turn = tau * t / beaconPeriod;
  ctx.fillStyle = "#8c3208";
  ctx.globalAlpha = 0.55 * (1 - beacon);
  ctx.fillRect(1442, 290, 24, 22);
  ctx.fillStyle = "#fff4a3";
  ctx.globalAlpha = 0.4 + 0.6 * beacon;
  ctx.fillRect(1452 + pixel(9 * Math.sin(turn)), 294, 6, 16);
  glow(ctx, 1454, 302, 46 + 48 * beacon, "#ff760f", 0.16 + 0.62 * beacon);
  glow(ctx, 1454, 302, 26, "#fff48e", beacon);
  const reach = pixel(88 * beacon);
  ctx.globalAlpha = 0.66 * beacon;
  ctx.fillStyle = "#ffdb78";
  ctx.fillRect(1454 - reach, 302, 2 * reach, 2);
  glow(ctx, 1584, 482, 58, "#ffb445", 0.23 + 0.21 * beacon);
}

// Break reflected lights into short runs, leaving dry gaps for boots, cases and curb.
const puddles: [number, number, number, number, string, ("neon" | "beacon")?][] = [
  // center, half-width, top, bottom, light
  [678, 64, 612, 808, "#ffc061"], [746, 26, 604, 648, "#ffe395"],
  [820, 54, 782, 852, "#32ffe3", "neon"], [1138, 92, 798, 852, "#ffad68"],
  [1600, 42, 592, 690, "#ffd480", "beacon"], [1674, 32, 482, 652, "#ffbd80"],
  [1720, 46, 572, 756, "#56fffa"], [1796, 26, 482, 596, "#ffb574"],
];

function wetStreet(ctx: Paint, t: number, neon: number, beacon: number) {
  for (const [x, w, top, bottom, color, source] of puddles) {
    ctx.fillStyle = color;
    const light = source === "neon" ? neon : source === "beacon" ? 0.48 + beacon : 1;
    for (let i = 0; i < (bottom - top) / 4; i++) {
      const phase = x + i * 73.7;
      const wave = Math.sin(t * 4 + phase);
      ctx.globalAlpha = (0.24 + 0.22 * wave) * light;
      const left = x + Math.cos(phase) * w * 0.65 + 9 * Math.sin(t * 3 + phase);
      ctx.fillRect(pixel(left), top + i * 4, pixel(16 + wave * 12), 2);
    }
  }

  // Impacts throw two droplets, then spread into flat, broken rings.
  for (let i = 0; i < 36; i++) {
    const clock = t * (0.68 + 0.13 * (i % 4)) + i * 0.373;
    const age = fraction(clock) * 1.7;
    if (age >= 1) continue;
    const [cx, w, top, bottom, color] = puddles[i % puddles.length];
    const seed = Math.floor(clock) * 79.3 + 17.1 * i;
    const x = pixel(cx + Math.sin(seed) * w * 0.8);
    const y = pixel(top + 4 + (bottom - top - 8) * fraction(seed * 1.31));
    const r = pixel((y > 610 ? 22 : 12) * Math.sqrt(age));
    const h = pixel(r * 0.22);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85 * (1 - age);
    if (age < 0.32) {
      const lift = pixel(Math.sin(age * 10) * 8);
      ctx.fillRect(x - r / 2, y - lift, 2, 4);
      ctx.fillRect(x + r / 2, y - lift * 0.6, 2, 2);
    }
    ctx.fillRect(x - r, y, r / 3, 2);
    ctx.fillRect(x + r * 0.66, y, r / 3, 2);
    ctx.fillRect(x - r * 0.5, y + h, r, 2);
    ctx.fillRect(x - r * 0.4, y - h, r * 0.7, 2);
  }
}

function rain(ctx: Paint, t: number) {
  const wind = 14 * Math.sin(t * 1.3);
  for (let i = 0; i < 384; i++) {
    const near = i % 5 === 0;
    const fall = t * (near ? 1.15 : 0.65) * (1 + (i % 7) * 0.045) + i * 0.618;
    const x = pixel(1890 * fraction(i * 0.75488 - fall * 0.063) + wind);
    const y = pixel(fraction(fall) * 920 - 56);
    // Keep most of the rain behind the garage, van and survivors.
    const sheltered = x < 1580 && y > (x < 1060 ? 132 : 256);
    if (!near && sheltered) continue;
    const warm = Math.abs(x - 790) < 190 && y > 180;
    ctx.fillStyle = warm ? "#ffe7b2" : "#b6ddff";
    ctx.globalAlpha = (near ? 0.52 : 0.28) * (x < 580 ? 0.22 : sheltered ? 0.60 : 1);
    const step = near ? 14 : 10;
    const length = near ? 3 : 1 + i % 2;
    for (let j = 0; j < length; j++) ctx.fillRect(x - 2 * j, y + step * j, 2, step);
  }
}

function steam(ctx: Paint, t: number) {
  // Puff from the warm storm drain, curling to the left as it clears the grate.
  for (let i = 0; i < 14; i++) {
    const age = fraction(t / 3.2 + i / 14);
    const x = 1284 + 32 * Math.sin(i * 12.8) - 42 * age + 14 * Math.sin(8 * age + t);
    const y = 816 - 136 * age;
    glow(ctx, x, y, 20 + 46 * age, "#cae3ff", 0.095 * Math.sin(age * Math.PI));
  }
}

export function setupCover() {
  const canvas = element<HTMLCanvasElement>("cover-fx");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let lit: ReturnType<SurfaceLight["cover"]>;
  const clear = (beacon = 0) => {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (lit) {
      ctx.drawImage(lit[0], 0, 0);
      if (beacon > .005) {
        ctx.globalAlpha = beacon;
        ctx.drawImage(lit[1], 0, 0);
        ctx.globalAlpha = 1;
      }
    }
  };
  const art = element<HTMLImageElement>("cover-art");
  let drawCrew: ReturnType<typeof litCoverCrew> | undefined;

  const menu = element("menu");
  const entry = element("entry-view");
  const guide = element<HTMLDialogElement>("field-guide");
  const toggle = element<HTMLButtonElement>("cover-toggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let paused: boolean;
  let request: number | undefined;
  let start = 0;
  let frame = -1;
  let seconds = 0;

  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    const t = Math.max(0, (now - start) / 1000);
    const next = Math.floor(t * 30);
    if (frame === next) return;
    frame = next;
    seconds = t;
    const beacon = Math.pow((1 + Math.cos(tau * t / beaconPeriod)) / 2, 6);
    const hum = t % 6.8;
    const dip = Math.max(0, 1 - Math.abs(hum - 4) / 0.14, 0.65 - Math.abs(hum - 4.32) / 0.16);
    const neon = 0.89 + 0.10 * Math.sin(t * 2.6) - 0.78 * dip;
    clear(beacon);
    garage(ctx, t, neon, beacon);
    if (!drawCrew && art.complete && art.naturalWidth === canvas.width && art.naturalHeight === canvas.height) {
      drawCrew = lit ? litCoverCrew(lit) : createCoverRig(art);
    }
    if (drawCrew) {
      ctx.save();
      ctx.globalAlpha = 1;
      drawCrew(ctx, t, beacon);
      ctx.restore();
    }
    wetStreet(ctx, t, neon, beacon);
    steam(ctx, t);
    rain(ctx, t);
  };

  const sync = () => {
    const active = !paused && !document.hidden && !menu.hidden && !entry.hidden && !guide.open;
    if (active && request === undefined) {
      start = performance.now() - seconds * 1000;
      frame = -1;
      request = requestAnimationFrame(tick);
    } else if (!active && request !== undefined) {
      cancelAnimationFrame(request);
      request = undefined;
      clear();
    }
  };

  function setPaused(value: boolean) {
    paused = value;
    toggle.classList.toggle("paused", paused);
    toggle.title = paused ? "播放封面动画" : "暂停封面动画";
    toggle.setAttribute("aria-label", toggle.title);
    sync();
  }

  let poster: string | undefined;
  const refresh = () => {
    if (!art.complete || !art.naturalWidth) return;
    const pair = activeSurface?.cover(art);
    if (pair === lit) return;
    lit = pair;
    drawCrew = undefined;
    clear();
    // The guide uses the same background, underneath its existing CSS
    // overlays. No portrait, text, icon or control passes through the shader.
    if (poster) URL.revokeObjectURL(poster);
    poster = undefined;
    guide.style.removeProperty("--guide-street");
    pair?.[0].toBlob(blob => {
      if (blob && pair === lit) {
        poster = URL.createObjectURL(blob);
        guide.style.setProperty("--guide-street", "url(" + poster + ")");
      }
    });
  };
  art.addEventListener("load", refresh);
  onLightingChange(refresh);

  const observer = new MutationObserver(sync);
  observer.observe(menu, { attributeFilter: ["hidden"] });
  observer.observe(entry, { attributeFilter: ["hidden"] });
  observer.observe(guide, { attributeFilter: ["open"] });
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", () => setPaused(reduced.matches));
  toggle.addEventListener("click", () => setPaused(!paused));
  toggle.hidden = false;
  setPaused(reduced.matches);
}
