import type { DistrictMap, MapRectangle } from "./protocol.js";
import type { Vector } from "./model.js";

// All detail is anchored in world space and painted before the single fog pass.
// It never adds a collision shape or projects objects from a player's snapshot.
type Paint = CanvasRenderingContext2D;

export function streetDetail(ctx: Paint, x: number, y: number, hash: number): void {
  const kind = hash % 23;
  if (kind > 4) return;
  x += 11 + (hash >>> 8) % 33;
  y += 11 + (hash >>> 15) % 33;
  if (kind === 0) {
    // Drain covers along the sidewalk.
    ctx.fillStyle = "#1c2949";
    ctx.fillRect(x, y, 30, 20);
    ctx.fillStyle = "#526383";
    ctx.fillRect(x + 1, y + 1, 28, 2);
    for (let i = 3; i < 28; i += 4) ctx.fillRect(x + i, y + 4, 2, 13);
  } else if (kind === 1) {
    ctx.fillStyle = "#73828c";
    ctx.fillRect(x + 8, y - 3, 7, 10);
    ctx.fillStyle = "#555f75";
    ctx.fillRect(x + 12, y - 2, 3, 9);
    ctx.fillRect(x + 16, y + 5, 7, 4);
    ctx.fillStyle = "#b07955";
    ctx.fillRect(x + 6, y + 15, 4, 3);
  } else {
    // Small broken ribbons of sky reflected in the damp pavement.
    ctx.fillStyle = "#192f508f";
    ctx.fillRect(x, y, 29, 7);
    ctx.fillRect(x + 6, y - 3, 13, 13);
    ctx.fillRect(x + 20, y + 3, 14, 2);
    ctx.fillStyle = "#658eb355";
    ctx.fillRect(x + 6, y - 3, 12, 2);
    ctx.fillRect(x + 22, y + 1, 7, 2);
    ctx.fillRect(x + 9, y + 7, 8, 2);
  }
}

export function buildingBase(ctx: Paint, wall: MapRectangle): void {
  const { x, y, width, height, id } = wall;
  const large = Math.min(width, height) > 80;
  const length = large ? 34 : 12;
  ctx.fillStyle = "#09153261";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.lineTo(x + width + length, y + length * .35);
  ctx.lineTo(x + width + length, y + height + length * .35);
  ctx.lineTo(x + length, y + height + length * .35);
  ctx.lineTo(x, y + height);
  ctx.fill();
}

export function garageTracks(ctx: Paint, { garage }: DistrictMap): void {
  const { x, y, width, height } = garage;
  // Two wheel tracks and a pair of broken chevrons at the loading bay.
  ctx.fillStyle = "#121e374c";
  for (const yOff of [-36, 32]) {
    ctx.fillRect(x + 54, y + height / 2 + yOff, width - 108, 5);
    ctx.fillRect(x + 54, y + height / 2 + yOff + 8, width - 108, 3);
  }
  ctx.fillStyle = "#ffe2a264";
  for (const dx of [0, 17]) {
    for (let j = -4; j <= 4; j++) {
      ctx.fillRect(x + width - 83 + dx - Math.abs(j) * 4, y + height / 2 + j * 4, 8, 4);
    }
  }
}

export function rooftop(ctx: Paint, wall: MapRectangle): void {
  if (wall.width < 155 || wall.height < 140) return;
  const { x, y, width, height } = wall;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#18213e";
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, width - 10, height - 10);
  ctx.strokeStyle = "#667da1";
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  const warm = wall.id === "warehouse" || wall.id === "store-block";
  const strip = warm ? "#f7a94f" : "#46dcca";
  ctx.fillStyle = strip;
  for (const side of [18, width - 41]) ctx.fillRect(side, height - 9, 23, 4);
  // Keep the equipment inside the footprint used by depth masking.
  ctx.translate(warm ? 22 : width - 99, 26);
  ctx.fillStyle = "#1b2545";
  ctx.fillRect(6, 7, 74, 48);
  ctx.fillRect(23, 44, 8, 32);
  ctx.fillRect(23, 72, 34, 7);
  ctx.fillStyle = "#576994";
  ctx.fillRect(25, 45, 3, 30);
  ctx.fillRect(26, 73, 29, 2);
  ctx.fillRect(0, 0, 74, 46);
  ctx.fillStyle = "#859cc0";
  ctx.fillRect(0, 0, 74, 3);
  ctx.fillStyle = "#212f51";
  ctx.fillRect(0, 42, 74, 5);
  // Thin vent grille and rivets, at the scale of the new window frames.
  ctx.fillStyle = "#182842";
  ctx.fillRect(45, 6, 24, 29);
  ctx.fillStyle = "#778aa3";
  for (let j = 0; j < 7; j++) ctx.fillRect(46, 7 + j * 4, 22, 1.5);
  for (const sx of [3, 70]) {
    ctx.fillRect(sx, 4, 1.5, 1.5);
    ctx.fillRect(sx, 38, 1.5, 1.5);
  }
  ctx.save();
  ctx.translate(23, 22);
  ctx.fillStyle = "#14213c";
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#93a6c4";
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = "#526788";
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.lineTo(-5, -13);
    ctx.lineTo(3, -15);
    ctx.lineTo(3, -5);
    ctx.fill();
  }
  ctx.strokeStyle = "#192944";
  for (let i = 5; i <= 16; i += 5) {
    ctx.beginPath();
    ctx.arc(0, 0, i, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#a5b6c8";
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
  ctx.fillStyle = strip;
  ctx.fillRect(62, 36, 5, 3);
  ctx.restore();
}

// Cache chipped pigment once. A fixed pattern in floor coordinates lets the
// same patches of asphalt show through the paint while the camera travels.
export function wornMarking(ctx: Paint, color: string): CanvasPattern | string {
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = 192;
  const paint = stamp.getContext("2d");
  if (!paint) return color;
  paint.fillStyle = color;
  paint.fillRect(0, 0, stamp.width, stamp.height);
  paint.globalCompositeOperation = "destination-out";
  let seed = 1723;
  const roll = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  paint.fillStyle = "#000";
  for (let i = 0; i < 3600; i++) {
    const size = i < 110 ? 6 : i < 700 ? 3 : 1;
    paint.globalAlpha = .22 + roll() * .78;
    paint.fillRect(Math.floor(roll() * 192), Math.floor(roll() * 192), 1 + Math.floor(roll() * size * 2), size);
  }
  return ctx.createPattern(stamp, "repeat") ?? color;
}

export function roadPaint(ctx: Paint, road: MapRectangle, pigment?: CanvasPattern | string): void {
  const horizontal = road.width >= road.height;
  const length = horizontal ? road.width : road.height;
  const across = horizontal ? road.height : road.width;
  if (length < 2 * across || across > 150) return;
  ctx.save();
  ctx.translate(road.x, road.y);
  if (!horizontal) ctx.transform(0, 1, 1, 0, 0, 0);
  ctx.fillStyle = pigment ?? "#c1d5dd70";
  if (road.id === "loading-link") {
    // A single crossing spans the intersection between the two main lanes.
    const span = across / 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(8, 4 + i * span, length - 16, .56 * span);
    }
    ctx.restore();
    return;
  }
  for (const offset of [26, length - 94]) {
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(offset, 12 + i * (across - 18) / 6, i === 1 ? 49 : 68, 7);
    }
  }
  // Amber curb markings run down the edges of the loading zone.
  ctx.fillStyle = "#ffc356a8";
  for (let x = 110; x < length - 110; x += 38) {
    if (x > 300 && x < length - 300) continue;
    for (let j = 0; j < 4; j++) {
      ctx.fillRect(x + j * 2, j * 2, 17, 2);
      ctx.fillRect(x + j * 2, across - j * 2 - 2, 17, 2);
    }
  }
  ctx.restore();
}

export function drizzle(ctx: Paint, width: number, height: number, ms: number, origin: Vector): void {
  // Different lengths and fall speeds keep the rain sparse at both scales.
  // Wrap in projected space. A moving camera pans past the falling drops.
  const t = ms * .001;
  const wrap = (value: number, extent: number) => value - extent * Math.floor(value / extent);
  ctx.save();
  for (let band = 0; band < 3; band++) {
    ctx.strokeStyle = rainColors[band];
    ctx.lineWidth = band === 2 ? 1.35 : 1;
    ctx.beginPath();
    for (let i = 0; i < 78 - 30 * band; i++) {
      const seed = Math.imul(i * 17 + band * 211 + 3, 0x9e3779b1) >>> 0;
      const length = 4 + band * 6 + (seed % 5);
      const travel = t * (360 + band * 152 + (seed % 113));
      const x = wrap((seed >>> 13) + origin.x - travel * .12, width + 8) - 3;
      const y = wrap((seed & 65535) + origin.y + travel, height + 26) - 23;
      ctx.moveTo(x, y);
      ctx.lineTo(x - length * .12, y + length);
    }
    ctx.stroke();
  }
  ctx.restore();
}

const rainColors = ["#b2d2f529", "#a8ccf443", "#b9deff6b"];

// Brief horizontal rings on lit puddles, drawn under buildings and fog.
export function rainRipples(ctx: Paint, at: Vector, ms: number, seed: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const clock = ms + seed * 73 + i * 379;
    const age = clock % 1130 / 330;
    if (age >= 1) continue;
    const n = Math.imul(seed + Math.floor(clock / 1130) + i * 11, 0x9e3779b1) >>> 0;
    const x = at.x + n % 70 - 35, y = at.y + 10 + (n >>> 17) % 73;
    ctx.globalAlpha = .6 * (1 - age);
    ctx.beginPath();
    ctx.ellipse(x, y, 1 + age * 8, .65 + age * 2.3, 0, .28, Math.PI * 1.86);
    ctx.stroke();
  }
  ctx.restore();
}
