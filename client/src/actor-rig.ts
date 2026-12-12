import type { SpriteFrame } from "./animation.js";

// Bind pose is column zero. Separate registrations in the original 256 × 200
// artwork: split X, hip Y, screen-left knee and ankle X, right knee and ankle X,
// planted boot rotation and sole offsets. These compensate for raised toes.
const bind: Record<string, number[][]> = {
  assault:       [[130,104,106, 98,151,165,-0.54,-2,2], [126,104,103, 96,150,160,-0.78,-2,0]],
  sniper:        [[130,112,111,101,149,155,0,0,0], [124,112,111,102,148,154,-0.68,0,0]],
  gunner:        [[134,104,107,100,155,163,-0.58,-1,0], [128,103,103, 99,155,162,-0.62,0,0]],
  medic:         [[128,104,108,103,147,158,-0.3,-1,3], [125,104,105,100,144,151,-0.36,-2,0]],
  engineer:      [[130,111,107,100,149,157,-0.38,-1,1], [128,110,108,102,150,159,-0.6,2,0]],
  commander:     [[128,104,107, 99,150,164,-0.62,-1,2], [124,104,101, 94,145,157,-0.9,-1,0]],
  zombie_common: [[126,104,106,102,141,149,-0.34,0,1], [122,104,112,113,142,154,-0.14,0,0]],
  zombie_runner: [[125,108,106,102,139,154,0,0,0], [124,108,104,100,138,151,-0.42,0,0]],
  zombie_brute:  [[126,104,101, 93,149,161,0,1,0], [130,110,113,114,148,155,0,0,4]],
};

// Half excursion, toe clearance, vertical hip travel, breaths per second.
const gait: Record<string, number[]> = {
  assault: [28,13,3,.37], sniper: [25,11,2,.27], gunner: [26,10,4,.32],
  medic: [25,13,3,.4], engineer: [24,11,3,.33], commander: [28,13,3,.3],
  zombie_common: [19,8,4,.48], zombie_runner: [28,19,5,.61], zombie_brute: [20,8,5,.24],
};

// The hem follows the actual clothing and exposed hands. One path per view,
// reused directly by Canvas. In particular the bag and belt stay with the hips.
const hem: Record<string, string[]> = {
  assault: ["M48 101H107Q115 109 128 107L151 102H195","M48 107H107L126 108L147 100H195"],
  sniper: ["M48 111H92V129L107 118L115 127L116 148H185V105H195","M48 108H106L125 126L135 130L144 121L155 124L172 140H195"],
  gunner: ["M48 117H110L121 109L134 106Q154 112 158 103H195","M48 109H96L108 108L129 107Q148 112 156 103H195"],
  medic: ["M48 106H121L135 106L141 110L152 106H195","M48 104H115V108H131L140 105H195"],
  engineer: ["M48 107H99Q112 111 126 110L136 111L145 130L155 132L171 124H195","M48 111H132L137 124L160 126H195"],
  commander: ["M48 105H110L129 103Q149 110 155 106H195","M48 103H110L124 105L145 104H195"],
  zombie_common: ["M48 121H95V105L123 107L138 106L135 113L135 120L139 119L140 125L147 125L154 116V108H195","M48 128H100V104L121 106L140 101H195"],
  zombie_runner: ["M48 122H94V111L121 111L138 112L134 124L126 132V138H130L132 135L130 144L134 145L136 140L136 147H140L141 141L143 146L145 141L144 127L154 114H195","M48 129H95V105L121 104L129 119L140 108L157 123H195"],
  zombie_brute: ["M48 132H84V102Q106 107 115 103L129 108Q149 115 157 108L160 117L162 116L165 111L162 120L168 127H195","M48 137H90V112L109 118L135 117L153 109H195"],
};
const masks = new Map<string, Path2D>();
function path(d: string): Path2D {
  let mask = masks.get(d);
  if (!mask) {
    mask = new Path2D(d);
    masks.set(d,mask);
  }
  return mask;
}
const tau = Math.PI * 2;
const { sin, cos, atan2, hypot } = Math;
const ease = (v: number) => v * v * (3 - 2 * v);

export function drawActorRig(ctx: CanvasRenderingContext2D, frame: SpriteFrame): void {
  const { image, column, row } = frame;
  const m = frame.motion;
  const registration = m && bind[m.skin]?.[row];
  if (!m || !registration || m.action === "downed") {
    ctx.drawImage(image, column * 256, row * 200, 256, 200, 0, 0, 256, 200);
    return;
  }

  const { skin, action, phase: p, stride, move } = m;
  const [split, hip, kl, al, kr, ar, pitch, leftY, rightY] = registration;
  const [step, lift, dip, rate] = gait[skin];
  const heavy = skin === "zombie_brute", runner = skin === "zombie_runner";
  const common = skin === "zombie_common", cloak = skin === "sniper";
  const walk = action === "walk";
  const c = walk ? 0 : column;
  const breath = tau * (m.time * rate + m.seed);
  const beat = stride * tau;

  if (walk) {
    const sway = sin(beat) * move;
    const dx = (heavy ? 3 : 1.7) * sway;
    const dy = (dip * (.5 + .5 * cos(2 * beat - .65)) + (heavy ? 2 : 1)) * move;
    const knee = cloak || (heavy && row) ? 137 : 130;
    const ankle = 151;
    const span = cloak ? 16 : heavy && row ? 14 : step;
    // In the left-facing atlas the front view exposes the screen-right hip.
    // The back view exposes the other hip. Mirroring happens after compositing.
    const nearRight = row === 0;
    const lane = Math.min(4, span / 6);
    // Backing cut from the trousers. It moves with the pelvis under both
    // femurs, so opening the stride cannot expose the background at the belt.
    const width = heavy ? 29 : runner || common ? 17 : 21;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.beginPath();
    ctx.ellipse(split,hip+1,width,heavy ? 14 : 11,0,0,tau);
    ctx.clip();
    ctx.drawImage(image,split-width,row*200+hip-15,width*2,30,split-width,hip-13,width*2,30);
    ctx.restore();
    // A planted foot travels back at constant speed relative to the root.
    // On the swing it rolls off the toe and passes with a bent knee.
    function leg(right: boolean) {
      const side = right ? 1 : -1;
      const u = (stride + (right ? .5 : 0)) % 1;
      const planted = runner ? .42 : common || heavy ? .57 : .51;
      const swing = Math.max(0, (u - planted) / (1 - planted));
      const travel = swing > 0 ? 1 - 2 * ease(swing) : 2 * u / planted - 1;
      const arc = sin(Math.PI * swing);
      const hx = split + side * (heavy ? 12 : 9);
      const kx = right ? kr : kl, ax = right ? ar : al;
      const tx = hx + dx, ty = hip + dy;
      // A narrow lateral stance keeps the crossing step close to the open
      // step in length. Depth is independent of how high the boot swings.
      const ground = (right ? rightY : leftY) - (right === nearRight ? 0 : 3);
      const fx = ax + (split + side * lane + span * travel - ax) * move;
      const fy = ankle + (ground - (lift + 2) * arc) * move;
      const upper = hypot(kx - hx, knee - hip);
      const lower = hypot(ax - kx, ankle - knee);
      const reach = hypot(fx - tx, fy - ty);
      const bend = Math.acos(Math.max(-1, Math.min(1,
        (upper * upper + reach * reach - lower * lower) / (2 * upper * reach))));
      const thigh = atan2(fy - ty, fx - tx) + bend;
      const jx = tx + upper * cos(thigh), jy = ty + upper * sin(thigh);
      const shin = atan2(fy - jy, fx - jx);
      const r = right && (runner || common) ? 1 : row;
      const minX = right ? split : common ? 103 : runner ? 96 : heavy ? 86 : 80;
      const maxX = right ? heavy && !row ? 159 : cloak ? 160 : 180 : cloak ? 118 : split;
      // Capsule-shaped ends overlap at the joints. The knee masks stop
      // the adjacent shin or hanging equipment rotating into the air.
      function bone(x: number, y: number, bx: number, by: number, len: number,
        src: number, angle: number, radius: number, top: number, end: number) {
        ctx.save();
        ctx.translate(bx,by);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.roundRect(-radius, -radius, len + 2 * radius, 2 * radius, radius);
        ctx.clip();
        ctx.rotate(-src);
        ctx.translate(-x,-y);
        if (skin === "gunner" && !right && !row) ctx.clip(path("M111 96V117H80V158H145V96Z"));
        if (skin === "medic") ctx.clip(path(row ? "M85 108H175V160H85Z" : "M80 102H138V111H172V160H80Z"));
        if (skin === "engineer" && right && x === kx) ctx.clip(path("M125 130H172V160H125Z"));
        if (runner && right) ctx.clip(path("M124 110L130 117L141 111L149 120L170 121V161H124Z"));
        ctx.drawImage(image, minX, r*200+top, maxX-minX, end-top, minX, top, maxX-minX, end-top);
        ctx.restore();
      }
      const roll = (right ? 0 : pitch) - .22 * arc;
      const toe = ax-13;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(roll * move);
      ctx.translate(-ax,-ankle);
      if (!right) ctx.clip(path("M50 139H"+toe+"L"+(ax-7)+" 148H134V169H50Z"));
      const shoeX = right ? ax-11 : ax-33, shoeY = right ? 149 : pitch <= -.55 ? 139 : 147;
      ctx.drawImage(image,shoeX,r*200+shoeY,47,169-shoeY,shoeX,shoeY,47,169-shoeY);
      ctx.restore();
      const radius = heavy ? 16 : common || runner || cloak ? 10 : 13;
      bone(kx,knee,jx,jy,lower,atan2(ankle-knee,ax-kx),shin,radius-2,knee-7,ankle+4);
      const top = skin === "gunner" ? 100 : hip-7;
      if (right && skin === "engineer") {
        // The red tool bag covers the entire far thigh in the bind pose.
        // Borrow the exposed trouser panel from the other leg underneath.
        ctx.save();
        ctx.translate(tx,ty);
        ctx.rotate(thigh-atan2(knee-hip,kl-split+9));
        ctx.translate(9-split,-hip);
        ctx.beginPath();
        ctx.roundRect(kl-10,hip-5,split-kl+10,knee-hip+13,10);
        ctx.clip();
        ctx.drawImage(image,kl-10,r*200+hip-5,split-kl+10,knee-hip+13,kl-10,hip-5,split-kl+10,knee-hip+13);
        ctx.restore();
      } else bone(hx,hip,tx,ty,upper,atan2(knee-hip,kx-hx),thigh,radius,top,knee+7);
    }
    // Paint the entire far leg first, including its foot, throughout the cycle.
    leg(!nearRight);
    leg(nearRight);
    const tilt = (.035 * sway + .017 * sin(2 * beat) * move) * (common || heavy ? 1.5 : 1);
    const line = hem[skin][row];
    const mask = path(line + "V0H48Z");
    ctx.save();
    ctx.translate(split + dx,hip + dy);
    ctx.rotate(tilt);
    ctx.translate(-split,-hip);
    ctx.clip(mask);
    ctx.drawImage(image,48,row*200,147,147,48,0,147,147);
    ctx.restore();
    return;
  }

  // Keep both boots in the same drawing while the weight shifts above them.
  // When the original pose changes, ease into the change on one side of the
  // cut and out of the counter-pose on the other. A planted palm is a contact.
  let pivot = skin === "engineer" || cloak || common || heavy || runner ? 132 : 115;
  let tilt = .018 * sin(breath);
  let rise = -1.3 * sin(breath - .5);
  let lean = .7 * cos(breath);
  let feet = c, arm = 0, elbow = 0, level = 0, size = 0;
  const pulse = sin(Math.PI * p);
  const ramp = (x: number) => ease(Math.max(0,Math.min(1,x)));
  if (action === "fire") {
    pivot = 100;
    const kick = sin(Math.PI * Math.sqrt(p)) * (1 - p);
    tilt = .04 * kick;
    lean = (cloak ? 4 : 2) * kick;
    rise = -kick;
  } else if (action === "support") {
    const t = ramp(3*p-c);
    if (skin === "engineer") {
      pivot = 115;
      // Fold over the hips. Leave both the device and the fingers with it.
      tilt = [-.18*t, .12*(1-t), -.12*(1-t)][c];
      rise = [8*t, -3+4*pulse, 5*(1-t)][c];
      lean = -pulse;
    } else {
      const medic = skin === "medic";
      pivot = medic ? 111 : row ? 136 : 129;
      feet = 1;
      lean = (medic ? row ? [-3,0,1] : [-7,0,-4] : row ? [9,0,-7] : [3,0,-4])[c];
      tilt = (medic ? -.08 : -.035)*pulse;
      rise = 2*pulse;
      if (medic && c === 1) {
        arm = -.64*(1-sin(Math.PI*t));
        elbow = 94;
        level = row ? 74 : 80;
        size = 18;
      }
    }
  } else if (action === "windup") {
    const coil = ramp(p/.35);
    const tension = ramp((p-.35)/.65);
    tilt = (runner ? -.095 : .04) * (c ? 2*tension-1 : coil) + .007 * sin(3*tau*p);
    lean = (runner ? -2 : 2)*coil;
    rise = runner ? (c ? -2+4*tension : 5*coil) : c ? 2*(1-tension) : -3*coil;
    pivot = heavy ? 104 : 135;
    if (heavy) feet = 1;
  } else if (action === "hit") {
    const follow = c ? ramp(2*p-1) : ramp(3*p-.5);
    pivot = c ? 150 : runner ? 138 : 129;
    tilt = c ? .16*(1-follow) : .025*sin(2*tau*p)-.165*follow;
    lean = c ? 2*(1-follow) : -2*follow;
    rise = c ? -1+2*follow : 3*follow;
  } else if (action === "swipe" || action === "slam") {
    const t = ramp(heavy ? 4*p-c : c ? (p-.375)/.625 : p/.375);
    pivot = c ? 120 : 115;
    lean = -2*pulse;
    tilt = c === 0 ? -.13*t : c === 1 ? .05*(1-t) : c === 2 ? .035*t : -.1*(1-t);
    rise = c === 0 ? 5*t : c === 1 ? -2+4*t : c === 2 ? 2-t : 5*(1-t);
    if (!c) {
      // The extended forearm leads the downward arc, ahead of the torso.
      arm = (.22 - t) * (heavy ? .81 : 1.18);
      elbow = heavy ? 91 : 90;
      level = heavy ? row ? 69 : 78 : row ? 63 : 66;
      size = 23;
    }
  } else if (action === "charge") {
    // Keep the trailing hand above the split on both charge rows.
    pivot = 137;
    tilt = -.055 * sin(2 * tau * p);
    rise = 2 * cos(2 * tau * p);
    lean = -2*pulse;
  }
  const seam = pivot - (action === "hit" ? 7 : 4);
  ctx.drawImage(image, feet*256, row*200+seam, 256, 200-seam, 0, seam, 256, 200-seam);
  ctx.save();
  ctx.translate(128+lean,pivot+rise);
  ctx.rotate(tilt);
  ctx.translate(-128,-pivot);
  if (elbow) {
    const y = level-size;
    // The inner end overlaps the shoulder. Exclude the source arm completely
    // from the moving torso, including when it crosses the body silhouette.
    ctx.save();
    ctx.translate(elbow, level);
    ctx.rotate(arm);
    ctx.drawImage(image, c*256+25, row*200+y, elbow-20, size*2, 25-elbow, -size, elbow-20, size*2);
    ctx.restore();
    ctx.beginPath();
    ctx.rect(0,0,256,y);
    ctx.rect(elbow-3,y,259-elbow,size*2);
    ctx.rect(0,y+2*size,256,200-y-2*size);
    ctx.clip();
  }
  ctx.drawImage(image,c*256,row*200,256,pivot+3,0,0,256,pivot+3);
  ctx.restore();
}
