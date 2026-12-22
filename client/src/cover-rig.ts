// LongNight cover. All the joint and cut coordinates below are in the original
// 1846 x 852 painting. Only the cover image is needed, even for the repair layer.
type Ink = CanvasRenderingContext2D;
type Bone = { c: number; s: number; x: number; y: number };
type Cut = { sheet: HTMLCanvasElement; x: number; y: number };
const root: Bone = { c: 1, s: 0, x: 0, y: 0 };
const rad = Math.PI / 180;
const tau = 2 * Math.PI;

// Rigid body transforms. The caller's canvas may already be scaled for the display.
function pivot(parent: Bone, x: number, y: number, angle: number, dx = 0, dy = 0): Bone {
  const a = Math.cos(angle), b = Math.sin(angle);
  const c = parent.c * a - parent.s * b, s = parent.s * a + parent.c * b;
  return { c, s, x: parent.x + (parent.c - c) * x - (parent.s - s) * y + dx,
    y: parent.y + (parent.s - s) * x + (parent.c - c) * y + dy };
}

function use(ctx: Ink, p: Bone) {
  ctx.save();
  ctx.transform(p.c, p.s, -p.s, p.c, p.x, p.y);
}

function paint(ctx: Ink, p: Bone, cut: Cut) {
  use(ctx, p);
  ctx.drawImage(cut.sheet, cut.x, cut.y);
  ctx.restore();
}

// Solve shoulder and elbow in world space while the hand rests on the case / knee.
// The bend sign comes from the painted pose. No scaling of sleeves or fingers.
function arm(body: Bone, sx: number, sy: number, ex: number, ey: number, wx: number, wy: number,
             dx = 0, dy = 0): [Bone, Bone] {
  const u = ex - sx, v = ey - sy, a = wx - ex, b = wy - ey;
  const x = body.c * sx - body.s * sy + body.x, y = body.s * sx + body.c * sy + body.y;
  const tx = wx + dx - x, ty = wy + dy - y;
  const l = Math.hypot(u, v), d = Math.max(1, Math.hypot(tx, ty));
  const cos = (l*l + d*d - a*a - b*b) / (2*l*d);
  const upper = Math.atan2(ty, tx) - Math.sign(u*b - v*a) * Math.acos(Math.max(-1, Math.min(1, cos)));
  const turn = upper - Math.atan2(v, u);
  const lower = Math.atan2(ty - l * Math.sin(upper), tx - l * Math.cos(upper)) - Math.atan2(b, a);
  const shoulder = pivot(root, sx, sy, turn, x - sx, y - sy);
  return [shoulder, pivot(shoulder, ex, ey, lower - turn)];
}

function keys(t: number, times: readonly number[]): number {
  for (let i = 2; i < times.length; i += 2) {
    if (t > times[i]) continue;
    const u = (t - times[i - 2]) / (times[i] - times[i - 2]);
    return times[i - 1] + (times[i + 1] - times[i - 1]) * u * u * (3 - 2 * u);
  }
  return times[times.length - 1];
}

const listen = [0,0, 1.35,0, 1.59,-.045, 2.22,1, 2.41,.95, 3.75,.98, 4.06,1,
  4.78,.12, 5.04,0, 6.36,0, 6.92,.76, 7.65,.78, 8.52,0, 10,0];
const lean = [0,0, 1.85,0, 2.9,.24, 3.64,.18, 4.62,1, 5.1,.9, 5.6,1,
  6.8,.02, 7.45,0, 8.24,-.14, 9.35,0, 10,0];
const glance = [0,0, .78,0, 1.28,1, 2.13,.9, 2.96,0, 5.7,0, 6.17,-.56, 6.51,-.52, 7.21,0, 10,0];
const nod = [0,0, 2.49,0, 2.74,1, 3.04,.24, 3.36,.86, 3.87,0, 7.07,0, 7.37,.68, 7.65,0, 10,0];

function line(ctx: Ink, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function eye(ctx: Ink, x: number, y: number, lid: string, t: number) {
  if (t > .155) return;
  const h = t < .035 || t > .122 ? 3 : 6;
  line(ctx, lid, x, y, 12, h);
  line(ctx, "#351c2a", x, y + h - 3, 4, 2);
  line(ctx, "#351c2a", x + 4, y + h - 2, 8, 2);
}

const left = 758, top = 340, width = 770, height = 350;
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}

// Propagate the nearest intact edge into the narrow reveals once, during binding.
// The large opening under the radio and scarf needs actual van panels, not
// a continuation of the person's outline. Use clean sections of the same van.
function repair(img: HTMLImageElement | HTMLCanvasElement, mask: Ink): HTMLCanvasElement {
  const bg = canvas(width, height);
  bg.drawImage(img, -left, -top);
  const source = bg.getImageData(0, 0, width, height);
  const rgba = source.data, alpha = mask.getImageData(0, 0, width, height).data;
  const queue = new Int32Array(width * height), seen = new Uint8Array(queue.length);
  let tail = 0;
  for (let i = 0; i < queue.length; i++) {
    if (alpha[i * 4 + 3] > 32) continue;
    seen[i] = 1;
    queue[tail++] = i;
    rgba[i * 4 + 3] = 0;
  }
  const steps = [-width, -1, 1, width];
  for (let n = 0; n < tail; n++) {
    const i = queue[n];
    for (const step of steps) {
      const j = i + step;
      if (j < 0 || j >= queue.length || seen[j]) continue;
      seen[j] = 1;
      queue[tail++] = j;
      rgba[j*4] = rgba[i*4];
      rgba[j*4+1] = rgba[i*4+1];
      rgba[j*4+2] = rgba[i*4+2];
      rgba[j*4+3] = 255;
    }
  }
  bg.putImageData(source, 0, 0);
  bg.translate(-left, -top);
  bg.globalCompositeOperation = "source-atop";
  bg.imageSmoothingEnabled = false;
  const clone = (x: number, y: number, w: number, h: number, u: number, v: number) =>
    bg.drawImage(img, u, v, w, h, x, y, w, h);
  // Continue the glass across the antenna hole, then the rim, bonnet and grille.
  // A wider donor would duplicate the bright diagonal reflection and the wiper.
  line(bg, "#374d7b", 1460, 383, 28, 20);
  line(bg, "#466094", 1488, 383, 17, 20);
  line(bg, "#4b6498", 1460, 403, 45, 15);
  line(bg, "#526fa6", 1492, 403, 12, 9);
  line(bg, "#394d7a", 1460, 416, 43, 3);
  line(bg, "#1c2341", 1483, 417, 21, 3);
  // The original has a pale triangular gap below the chin. Replace it in full,
  // including the unmasked sliver between the old radio and collar.
  bg.globalCompositeOperation = "source-over";
  line(bg, "#927c9b", 1442, 419, 58, 4);
  line(bg, "#bb4b41", 1442, 423, 58, 7);
  line(bg, "#ca5942", 1442, 430, 58, 32);
  line(bg, "#b44c3e", 1454, 455, 47, 3);
  line(bg, "#d7512d", 1454, 458, 47, 4);
  line(bg, "#cf6a58", 1454, 428, 28, 2);
  line(bg, "#a14b47", 1479, 426, 10, 3);
  line(bg, "#8f4b4e", 1482, 428, 4, 3);
  line(bg, "#d36248", 1462, 435, 11, 4);
  line(bg, "#b85850", 1468, 448, 4, 12);
  line(bg, "#b45547", 1472, 453, 4, 3);
  line(bg, "#da694b", 1483, 451, 6, 4);
  clone(1490, 428, 10, 34, 1518, 428);
  clone(1464, 462, 25, 35, 1516, 462);
  clone(1489, 462, 16, 38, 1518, 462);
  bg.globalCompositeOperation = "source-atop";
  // Rebuild the shaded metal behind the ponytail, including the gaps between locks.
  line(bg, "#413958", 1030, 399, 54, 30);
  line(bg, "#604962", 1030, 429, 54, 36);
  line(bg, "#795972", 1030, 440, 54, 25);
  line(bg, "#513c57", 1041, 401, 4, 62);
  line(bg, "#5f4963", 1045, 401, 3, 62);
  line(bg, "#855e70", 1058, 433, 10, 28);
  line(bg, "#9a6e71", 1061, 441, 3, 16);
  line(bg, "#664962", 1068, 435, 8, 29);
  line(bg, "#362e47", 1076, 405, 6, 56);
  line(bg, "#9a3229", 1082, 414, 24, 26);
  line(bg, "#71303a", 1082, 440, 24, 21);
  line(bg, "#422736", 1106, 439, 10, 18);
  // Door paint, panel joint and sill behind the two loose ends of the scarf.
  line(bg, "#ca4f2a", 1266, 438, 110, 82);
  line(bg, "#c34826", 1266, 454, 56, 37);
  line(bg, "#c24a32", 1266, 486, 56, 34);
  clone(1290, 464, 33, 9, 1290, 444);
  clone(1297, 503, 19, 16, 1272, 503);
  line(bg, "#c94a33", 1271, 520, 89, 14);
  line(bg, "#ac5555", 1270, 516, 47, 3);
  line(bg, "#81352f", 1323, 438, 3, 96);
  line(bg, "#a23d29", 1326, 438, 2, 82);
  line(bg, "#12172e", 1268, 534, 79, 27);
  line(bg, "#28253c", 1278, 538, 69, 13);
  line(bg, "#5c394c", 1279, 541, 60, 5);
  line(bg, "#11132d", 1266, 513, 5, 37);
  line(bg, "#17162d", 1271, 527, 3, 20);
  return bg.canvas;
}

export function createCoverRig(img: HTMLImageElement | HTMLCanvasElement): (ctx: CanvasRenderingContext2D, t: number) => void {
  const mask = canvas(width, height);
  mask.translate(-left, -top);
  mask.lineWidth = 4;
  mask.lineJoin = "round";
  // Sprites are cropped and clipped once. Overlap at the joints stays inside the costume.
  function cut(...v: number[]): Cut {
    const xs: number[] = [], ys: number[] = [];
    const path = new Path2D();
    for (let i = 0; i < v.length; i += 2) {
      xs.push(v[i]); ys.push(v[i + 1]);
      if (!i) path.moveTo(v[i], v[i + 1]); else path.lineTo(v[i], v[i + 1]);
    }
    path.closePath();
    mask.fill(path); mask.stroke(path);
    const x = Math.min(...xs), y = Math.min(...ys);
    const ink = canvas(Math.max(...xs) - x, Math.max(...ys) - y);
    ink.save(); ink.translate(-x, -y); ink.clip(path);
    ink.drawImage(img, 0, 0);
    ink.restore();
    return { sheet: ink.canvas, x, y };
  }
  // Medic. The case and both thighs stay on the base painting.
  const pack = cut(783,608,777,602,776,594,769,588,770,568,774,561,776,549,781,545,
    790,545,796,522,804,506,812,505,816,490,824,485,847,484,870,492,868,515,
    852,553,846,568,831,586,827,597,820,613,801,617);
  const medic = cut(827,590,827,552,842,510,858,494,858,481,865,478,881,471,
    906,474,932,480,945,490,953,501,954,522,943,555,932,572,917,591,891,604,
    866,605,849,594,837,591);
  const medicHead = cut(900,486,884,479,873,476,865,475,857,468,856,455,860,448,
    861,441,870,438,877,438,882,442,887,432,893,427,903,422,921,421,927,423,
    938,423,950,431,958,440,961,448,961,456,957,460,957,471,953,472,953,483,
    950,483,949,479,947,484,930,484,924,488,918,494,911,491);
  const medSleeve = cut(849,571,838,558,834,540,839,523,849,508,859,498,869,496,
    882,501,895,515,900,545,899,565,894,583,884,588,855,589);
  const medLower = cut(851,576,858,565,874,561,887,567,893,575,889,605,
    880,632,881,653,885,661,885,674,881,674,879,679,861,678,856,673,856,663,859,648,862,626,860,588);
  const medRear = cut(943,517,950,510,962,519,968,524,975,527,982,536,985,546,
    985,561,979,568,968,568,952,558,941,551);
  const medHand = cut(974,547,977,555,976,565,965,566,936,577,927,578,921,589,
    922,599,917,601,915,604,906,604,899,598,899,585,914,566,921,560,938,557,961,546,968,544);
  // Engineer. His shoulders move forward while the gloves carry weight on the leg and bag.
  const coat = cut(1044,478,1050,464,1063,461,1081,456,1091,458,1110,448,1155,455,
    1170,461,1187,470,1196,486,1194,512,1184,548,1169,575,1153,589,1137,593,1108,591,1081,585,1062,566,1046,542);
  const hair = cut(1082,420,1072,410,1063,401,1052,401,1040,407,1037,413,
    1050,411,1045,417,1033,429,1031,442,1044,437,1044,449,1052,457,1056,448,
    1064,443,1066,457,1072,457,1074,444,1083,441,1088,428);
  const engHead = cut(1074,421,1083,416,1099,410,1115,409,1123,412,1134,411,1142,412,
    1146,410,1156,412,1162,422,1165,434,1162,440,1157,443,1158,451,1161,453,
    1161,458,1158,459,1160,472,1157,479,1150,483,1139,484,1132,490,1116,490,
    1101,476,1093,471,1083,481,1078,471,1082,457,1088,454,1076,451,1073,442);
  const engSleeve = cut(1061,463,1045,468,1034,475,1026,483,1021,501,1019,508,
    1010,515,1013,531,1005,538,1009,546,1006,559,1015,568,1027,572,1048,559,
    1066,555,1071,536,1068,507);
  const engLower = cut(1028,562,1034,552,1041,547,1055,546,1067,552,1085,568,
    1098,577,1108,588,1117,603,1122,610,1121,623,1115,625,1112,629,1101,630,1095,632,
    1086,631,1080,618,1076,603,1066,591,1047,580,1028,570);
  const engRight = cut(1170,462,1183,467,1196,473,1206,483,1213,494,1216,509,
    1216,516,1221,523,1222,537,1227,541,1231,553,1225,562,1228,572,1220,583,
    1212,585,1196,575,1171,580,1161,571,1160,551,1162,538,1160,522,1168,500);
  const engGlove = cut(1170,574,1175,569,1186,566,1199,568,1205,575,1205,583,
    1191,603,1186,614,1185,627,1183,645,1177,654,1173,658,1159,656,1147,654,
    1139,648,1138,640,1146,626,1157,616,1164,603);
  // Commander. Two ribbons share the seam underneath the collar.
  mask.lineWidth = 7;
  const streamer = cut(1375,438,1352,440,1341,449,1334,456,1325,455,1302,455,
    1293,458,1287,459,1279,466,1267,480,1267,486,1284,482,1281,499,1290,493,
    1296,493,1301,486,1316,493,1336,494,1353,479,1379,451);
  const tail = cut(1374,441,1359,452,1347,461,1339,477,1328,485,1306,493,
    1293,504,1295,512,1282,522,1271,543,1271,557,1285,543,1287,557,1300,545,
    1304,555,1308,553,1308,540,1317,522,1326,517,1329,521,1338,513,1348,502,1360,476,1376,454);
  mask.lineWidth = 4;
  // Remove the tiny chips of orange bodywork caught between the ragged edges.
  for (const { sheet } of [streamer, tail]) {
    const ink = sheet.getContext("2d")!;
    const pixels = ink.getImageData(0, 0, sheet.width, sheet.height);
    const p = pixels.data;
    for (let i = 0; i < p.length; i += 4) {
      if (p[i] > 60 && p[i] > 1.22*p[i+1] && p[i+2] < .95*p[i]) p[i+3] = 0;
    }
    ink.putImageData(pixels, 0, 0);
  }
  const tunic = cut(1363,470,1368,448,1382,435,1405,430,1418,424,1432,425,
    1439,431,1455,443,1462,454,1469,473,1472,503,1488,537,1473,545,1432,544,1405,546,1388,542,1371,528);
  const cmdHead = cut(1398,429,1399,418,1389,418,1392,412,1382,412,1386,406,
    1375,406,1384,396,1375,391,1384,387,1396,382,1396,374,1405,374,1402,371,
    1415,371,1420,366,1432,366,1441,368,1441,357,1450,362,1455,370,1468,368,
    1470,372,1464,378,1474,388,1473,395,1469,394,1468,401,1462,397,1460,403,
    1466,408,1466,411,1461,414,1461,429,1458,432,1440,430,1439,438,1426,441,1410,432);
  const cmdLeft = cut(1370,451,1384,453,1394,462,1401,483,1398,502,1390,522,
    1386,541,1382,552,1373,551,1363,548,1348,555,1335,548,1335,528,1341,524,
    1336,518,1336,509,1345,501,1349,485,1356,477);
  const cmdHand = cut(1346,550,1353,545,1367,545,1374,551,1374,570,1376,582,
    1383,601,1382,618,1375,621,1373,627,1349,627,1340,619,1340,601,1344,594,1340,584,1344,575);
  const collar = cut(1367,439,1372,425,1379,421,1398,423,1416,429,1435,435,
    1452,437,1461,442,1463,458,1451,471,1446,479,1427,493,1402,522,1407,506,
    1415,481,1416,466,1401,454,1389,448,1373,449,1367,453);
  const cmdRight = cut(1452,470,1458,460,1468,465,1472,472,1473,491,1476,496,
    1481,502,1490,505,1498,502,1503,495,1503,486,1507,488,1513,498,
    1512,515,1506,529,1494,539,1480,536,1472,518,1467,493,1456,485);
  // The arm pivots out of an open sleeve. Close the inside in shadow so no
  // part of the raised forearm is baked into the upper arm at rest.
  const sleeve = cmdRight.sheet.getContext("2d")!;
  sleeve.translate(-cmdRight.x, -cmdRight.y);
  sleeve.globalCompositeOperation = "destination-over";
  line(sleeve, "#160f22", 1474, 489, 28, 8);
  line(sleeve, "#362035", 1478, 497, 23, 6);
  line(sleeve, "#51303f", 1474, 491, 27, 15);
  line(sleeve, "#271c32", 1468, 488, 34, 20);
  line(sleeve, "#07091b", 1466, 485, 38, 23);
  const elbow = cut(1473,498,1482,503,1490,505,1497,505,1507,501,1511,502,1511,511,1504,521,1490,525,1479,516);
  const radioArm = cut(1474,471,1481,467,1496,467,1499,479,1501,483,1503,492,
    1499,500,1494,504,1488,505,1480,502,1474,496);
  const radio = cut(1464,451,1467,437,1470,429,1474,420,1477,415,1485,416,
    1494,392,1497,390,1501,392,1501,395,1498,399,1491,418,1497,424,1501,437,
    1498,451,1496,458,1499,469,1494,476,1484,477,1472,473,1469,462,1464,457);
  const plate = repair(img, mask);

  // Four rigid strips per tail. Each inherits its parent's pose and a delayed
  // angular impulse. Adjacent strips overlap by three pixels across each seam.
  function ribbon(ctx: Ink, base: Bone, sprite: Cut, t: number, low: boolean) {
    let joint = base, right = sprite.x + sprite.sheet.width;
    for (let i = 0; i < 4; i++) {
      const x = low ? 1370 - i * 24 : 1370 - i * 25;
      const y = low ? 446 + i * 24 : 445 + i * 9;
      const time = t - .105 * i - (low ? .15 : 0);
      const wave = Math.sin(3.68 * time) + .46 * Math.sin(6.7 * time) + .46 * Math.sin(1.51 * time);
      joint = pivot(joint, x, y, rad * wave * (i === 0 ? 2.8 : 1.65));
      const l = i === 3 ? sprite.x : x - (low ? 26 : 27);
      use(ctx, joint);
      ctx.drawImage(sprite.sheet, l - sprite.x, 0, right - l, sprite.sheet.height,
        l, sprite.y, right - l, sprite.sheet.height);
      ctx.restore();
      right = l + 3;
    }
  }

  return (ctx, t) => {
    const phase = t % 10;
    const tilt = keys(phase, glance), dip = keys(phase, lean);
    const up = keys(phase, listen), nodding = keys(phase, nod);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(plate, left, top);

    const m = Math.sin(tau * t / 3.64);
    const chest = pivot(root, 892, 597, rad * (.56*m + .86*tilt), .6*m, -1.95*m);
    const face = pivot(chest, 913, 478, rad * (-5.1*tilt - .94*m), tilt*1.25);
    const [ms, ml] = arm(chest, 871, 510, 885, 577, 870, 655, .75*m, -.32*m);
    const [rs, rl] = arm(chest, 939, 517, 969, 556, 925, 570, .55*m);
    paint(ctx, pivot(chest, 845, 533, -.007*m, 0, m*.65), pack);
    paint(ctx, rs, medRear);
    paint(ctx, chest, medic);
    paint(ctx, face, medicHead);
    use(ctx, face);
    eye(ctx, 926, 454, "#fba171", (t + 2.8) % 4.7);
    ctx.restore();
    paint(ctx, rl, medHand);
    paint(ctx, ms, medSleeve);
    paint(ctx, ml, medLower);

    const e = Math.sin(tau * t / 4.28 + 1.68);
    const spine = pivot(root, 1115, 572, rad * (.57*e + 3.85*dip), 1.2*dip, 6.6*dip - 1.85*e);
    const chin = pivot(spine, 1126, 473, rad * (7.8*dip - .9*e - tilt*2), 0, dip);
    const [ls, ll] = arm(spine, 1054, 479, 1028, 558, 1085, 586, 2*dip, .4*dip);
    const [es, el] = arm(spine, 1181, 486, 1195, 573, 1169, 620, -1.5*dip, .75*dip);
    paint(ctx, spine, coat);
    paint(ctx, ls, engSleeve);
    paint(ctx, es, engRight);
    paint(ctx, pivot(chin, 1077, 422, rad*(2.5*Math.sin(4.1*t) - 5*dip)), hair);
    paint(ctx, chin, engHead);
    if ((t + 1.2) % 5.5 < .145) {
      use(ctx, chin);
      line(ctx, "#ee834e", 1132, 448, 10, 4);
      line(ctx, "#ee834e", 1150, 446, 4, 6);
      line(ctx, "#381c25", 1132, 450, 10, 2);
      line(ctx, "#381c25", 1150, 450, 4, 2);
      ctx.restore();
    }
    paint(ctx, ll, engLower);
    paint(ctx, el, engGlove);

    const c = Math.sin(tau * t / 3.26 + 3.4);
    const rib = pivot(root, 1422, 537, rad*(.72*c - 1.6*up), -.6*up, -1.9*c-1.4*up);
    const head = pivot(rib, 1424, 422, rad*(-1.6*c + 3.1*up + 3.55*nodding - 3.2*tilt));
    const [cs, cl] = arm(rib, 1379, 465, 1354, 544, 1363, 599, 0, -c*.48);
    const shoulder = pivot(rib, 1457, 464, rad*(4.8*up - 2.1));
    const forearm = pivot(shoulder, 1490, 507, rad*(38 - 53*up + 1.7*c));
    const wrist = pivot(forearm, 1484, 470, rad*(-19 + 28*up + nodding*2 - c));
    ribbon(ctx, rib, streamer, t, false);
    ribbon(ctx, rib, tail, t, true);
    paint(ctx, shoulder, cmdRight);
    paint(ctx, rib, tunic);
    paint(ctx, head, cmdHead);
    use(ctx, head);
    eye(ctx, 1442, 398, "#f89b67", (t + 2.6) % 3.6);
    ctx.restore();
    paint(ctx, cs, cmdLeft);
    paint(ctx, cl, cmdHand);
    paint(ctx, rib, collar);
    paint(ctx, forearm, radioArm);
    paint(ctx, shoulder, elbow);
    paint(ctx, wrist, radio);
    if ((phase > 1.03 && phase < 3.9 || phase > 6.02 && phase < 7.79) && (phase * 4.3) % 1 < .48) {
      use(ctx, wrist);
      line(ctx, "#5fffd45c", 1493, 389, 10, 10);
      line(ctx, "#64ffe2", 1495, 391, 6, 6);
      line(ctx, "#eafffc", 1497, 392, 3, 3);
      ctx.restore();
    }
    ctx.restore();
  };
}

// Blend premultiplied poses once. Source-over twice would thicken the
// antialiased silhouette on the moving scarf and raised arm.
export function litCoverCrew(sheets: [HTMLCanvasElement, HTMLCanvasElement]) {
  const base = createCoverRig(sheets[0]), bright = createCoverRig(sheets[1]);
  const x = left - 64, y = top - 64;
  const w = width + 128, h = height + 128;
  const layer = canvas(w, h), mix = canvas(w, h);
  layer.translate(-x, -y);
  return (ctx: Ink, seconds: number, beacon: number) => {
    if (beacon <= .005) return base(ctx, seconds);
    if (beacon >= .995) return bright(ctx, seconds);
    layer.clearRect(x, y, w, h);
    base(layer, seconds);
    mix.globalCompositeOperation = "copy";
    mix.globalAlpha = 1 - beacon;
    mix.drawImage(layer.canvas, 0, 0);
    layer.clearRect(x, y, w, h);
    bright(layer, seconds);
    mix.globalCompositeOperation = "lighter";
    mix.globalAlpha = beacon;
    mix.drawImage(layer.canvas, 0, 0);
    ctx.drawImage(mix.canvas, x, y);
  };
}
