import type { StreetLamp } from "./actor-light.js";
import type { MapRectangle } from "./protocol.js";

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

function pool(ctx: Paint, x: number, y: number, radius: number, color: string, lamps?: StreetLamp[]): void {
  lamps?.push({ x, y, radius, color });
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, color + "85");
  glow.addColorStop(.5, color + "38");
  glow.addColorStop(1, color + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
}

export function buildingBase(ctx: Paint, wall: MapRectangle, lamps?: StreetLamp[]): void {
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
  if (!large) return;
  const light = id === "pharmacy-block" ? "#2eebcd" : id === "warehouse" ? "#ff8a38" :
    id === "store-block" ? "#ffa341" : "#669adb";
  const front = y + height;
  for (const part of [.24, .76]) {
    const lx = x + part * width;
    pool(ctx, lx, front, 151, light, lamps);
    // Fragmented display-window reflections stay flat on the ground plane.
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = light + (i < 3 ? "47" : "25");
      ctx.fillRect(lx - 22 + ((i * 17) % 31), front + 3 + i * 7, i % 3 ? 12 : 26, 3);
    }
  }
}

export function garageLighting(ctx: Paint, garage: MapRectangle, lamps?: StreetLamp[]): void {
  const { x, y, width, height } = garage;
  pool(ctx, x + 16, y + height * .47, 176, "#ff873f", lamps);
  pool(ctx, x + width - 12, y + height * .5, 162, "#21efda", lamps);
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

// The puddles are already painted in screen perspective. Only project
// their world anchors. They receive the same fog as the tiles and shops.
export function roadPaint(ctx: Paint, road: MapRectangle): void {
  const horizontal = road.width >= road.height;
  const length = horizontal ? road.width : road.height;
  const across = horizontal ? road.height : road.width;
  if (length < 2 * across || across > 150) return;
  ctx.save();
  ctx.translate(road.x, road.y);
  if (!horizontal) ctx.transform(0, 1, 1, 0, 0, 0);
  ctx.fillStyle = "#c1d5dd70";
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

export function drizzle(ctx: Paint, width: number, height: number, ms: number): void {
  // Sparse dashes, below sprites and labels.
  const t = ms / 1000;
  ctx.save();
  ctx.strokeStyle = "#acdcff3a";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 1; i < 124; i++) {
    const y = (i * 317 + t * (405 + i % 4 * 83)) % (height + 22) - 11;
    const x = ((i * 263 + width - (t * 43) % width) % width) | 0;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 1, y + (i % 3 ? 6 : 11));
  }
  ctx.stroke();
  ctx.restore();
}
