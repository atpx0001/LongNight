import { FLOOR_X, FLOOR_Y, type Vector } from "./model.js";
import type { Bone, Skeleton, Slot } from "@esotericsoftware/spine-core";

export interface Locomotion {
  // Screen-space displacement per world unit. Positive axes are right and down.
  dx: number;
  dy: number;
  speed: number;
  phase: number;
  weight: number;
  scale: number;
  reverse?: boolean; // The animation clock runs backwards while retreating.
  contact?: FootContact;
  stopping?: boolean;
  aiming?: boolean;
  idlePhase?: number;
}

// The skeleton is shared across the whole team. Keep the planted footprint
// on the player's own animation track, in projected world coordinates.
interface FootContact {
  step: number;
  rootX: number;
  rootY: number;
  point?: Vector;
  mirror: boolean;
  back: boolean;
}

// The far foot takes weight at phase .85, the near foot at .35. Keep the
// unwrapped step number so a missed cycle cannot pick up an old footprint.
export function updateContact(gait: Locomotion, cycles: number, at: Vector, mirror: boolean, back: boolean): void {
  const step = Math.floor((cycles + .15) * 2);
  let foot = gait.contact;
  if (!foot || foot.step !== step || foot.mirror !== mirror || foot.back !== back) {
    foot = gait.contact = { step, mirror, back, rootX: 0, rootY: 0 };
  }
  foot.rootX = (at.x - at.y) * FLOOR_X;
  foot.rootY = (at.x + at.y) * FLOOR_Y;
}

// Distance covered by two steps. Limit reach instead of clipping the
// displacement of a supporting foot when a speed boost is active.
export function stepLength(speed: number): number {
  return 52 + Math.min(speed, 240) / 8;
}

const tau = Math.PI * 2;
const rad = Math.PI / 180;

// The boot pivots and the depth of the near and far hips differ between
// professions and between front and back artwork. Read them at first contact.
class Leg {
  private readonly thigh: Bone;
  private readonly shin: Bone;
  private readonly boot: Bone;
  private readonly ankleX: number;
  private readonly ankleY: number;
  private readonly sole: number;
  private readonly hip: number;
  private readonly ratio: number;

  constructor(skeleton: Skeleton, private readonly side: "far" | "near", hips: Bone) {
    this.thigh = skeleton.findBone(side + "-thigh")!;
    this.shin = skeleton.findBone(side + "-shin")!;
    this.boot = skeleton.findBone(side + "-boot")!;
    this.ankleX = this.boot.worldX - hips.x;
    this.ankleY = this.boot.worldY;
    this.sole = this.boot.getWorldRotationX();
    this.hip = this.thigh.x;
    this.ratio = this.shin.x / (this.shin.x + this.boot.x);
  }

  fitArt(): void {
    // The atlas pieces overlap at rest. Stretch just the painted length
    // where the projected distance between joints would open a gap.
    fitSegment(this.thigh, this.shin.x);
    fitSegment(this.shin, this.boot.x);
  }

  place(gait: Locomotion, phase: number, sway: number, height: number, mirror: boolean): void {
    const { thigh, shin, boot } = this;
    const { weight, speed, scale } = gait;
    const t = (phase + .4) % 1 - .5;
    const angle = tau * t;
    const side = Math.abs(gait.dx);
    const stride = .42 + .58 * Math.min(1, speed / 240);
    const swing = Math.max(0, -Math.cos(angle));
    const passing = Math.sin(angle);
    // One foot supports the body for each half-cycle. Keep its entire
    // sole flat and move it by the full inverse displacement of the ground.
    const offset = Math.abs(t) <= .25 ? t : .25 * passing;
    const travel = offset * stepLength(speed) / scale * (gait.reverse ? -1 : 1);
    const lane = this.hip * (1 - .55 * side);
    thigh.x = this.hip + (lane - this.hip) * weight;
    const flip = mirror ? -1 : 1;
    const tilt = 20 * passing * swing;
    const contact = gait.contact;
    const support = contact && (contact.step & 1) === (this.side === "far" ? 0 : 1);
    // When stopping, set down the swinging boot first. The planted boot
    // stays put until it can lift and close the stance.
    const blend = gait.stopping && contact
      ? (support ? Math.min(1, 2 * weight) : Math.max(0, 2 * weight - 1)) : weight;
    let footX = this.ankleX + blend * (lane - flip * travel * gait.dx - this.ankleX);
    let footY = this.ankleY + blend * (10 * stride * swing + gait.dy * travel);
    if (support) {
      // The sole stays horizontal, so fixing the ankle also fixes both its
      // toe and heel, even if the next snapshot changes speed mid-step.
      const point = contact.point ??= {
        x: contact.rootX + flip * scale * footX,
        y: contact.rootY - scale * footY,
      };
      const hold = gait.stopping ? blend : 1;
      footX = this.ankleX + hold * (flip * (point.x - contact.rootX) / scale - this.ankleX);
      footY = this.ankleY + hold * ((contact.rootY - point.y) / scale - this.ankleY);
    }
    if (gait.stopping) footY += 7 * Math.sin(blend * Math.PI);
    const x = footX - thigh.x - sway;
    const y = footY - height;

    // Work in the projected plane. The two legs stand on different depth
    // planes, so fitting both to the raw bone length would lower the pelvis.
    const flex = Math.max(0, -Math.cos(angle + .35));
    const knee = (18 + weight * (4 * passing + 29 * stride * flex * flex)) * rad;
    const a = this.ratio, b = 1 - a;
    const length = Math.hypot(x, y) / Math.hypot(a + b * Math.cos(knee), b * Math.sin(knee));
    shin.x = a * length;
    boot.x = b * length;
    thigh.rotation = (Math.atan2(y, x) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee))) / rad;
    shin.rotation = knee / rad;
    boot.rotation = this.sole + tilt * stride * blend - thigh.rotation - shin.rotation;
  }
}

function fitSegment(bone: Bone, length: number): void {
  const factor = Math.max(1, length / bone.data.length - .1);
  bone.a *= factor;
  bone.c *= factor;
}

export class WalkingPose {
  private readonly far: Leg;
  private readonly near: Leg;
  private readonly center: number;
  private readonly parts: { slot: Slot; attachment: Slot["attachment"] }[];

  constructor(skeleton: Skeleton, private readonly hips: Bone, private readonly standing: number,
              private readonly neckOffset: number) {
    this.far = new Leg(skeleton, "far", hips);
    this.near = new Leg(skeleton, "near", hips);
    this.center = hips.x;
    this.parts = skeleton.slots.filter(({ data }) =>
      data.name === "pelvis" || /-(thigh|shin|boot)$/.test(data.name)
    ).map(slot => ({ slot, attachment: slot.getAttachment() }));
  }

  apply(gait: Locomotion, mirror: boolean): void {
    for (const { slot, attachment } of this.parts) slot.setAttachment(attachment);
    const beat = tau * (gait.phase - .1);
    const sway = Math.cos(beat) * gait.weight * 1.35;
    this.hips.x = this.center + sway;
    // Rise over the planted boot. The lowest point is the standing pose.
    this.hips.y = this.standing + gait.weight * (1.6 + 1.45 * Math.cos(2 * beat));
    this.far.place(gait, gait.phase, sway, this.hips.y, mirror);
    this.near.place(gait, gait.phase + .5, sway, this.hips.y, mirror);
  }

  // Call after Spine has positioned the children, leaving the boots unscaled.
  fitArt(): void {
    this.far.fitArt();
    this.near.fitArt();
  }

  settleUpperBody(gait: Locomotion, mirror: boolean): void {
    const beat = tau * (gait.phase - .1);
    const counter = Math.sin(beat) * gait.weight;
    const skeleton = this.hips.skeleton;
    const torso = skeleton.findBone("torso")!;
    const head = skeleton.findBone("head")!;

    // The art faces left before Canvas mirrors it. Lean only into a forward
    // step. The neck joint accounts for each view's standing posture.
    const forward = Math.max(0, Math.min(1, (mirror ? gait.dx : -gait.dx) / Math.SQRT1_2));
    const lead = 4 + 4 * Math.min(1, gait.speed / 240);
    const correction = Math.atan2(this.neckOffset + lead, head.x) / rad;
    const lean = Math.max(0, Math.min(8.5, correction)) * forward * gait.weight;
    torso.rotation += lean + .9 * counter;
    // Counter-rotate the neck and shoulders so the gaze and grip stay steady.
    head.rotation -= .72 * lean + .65 * counter;
    const arm = .7 * lean + 2 * counter;
    skeleton.findBone("near-upper")!.rotation -= arm;
    skeleton.findBone("far-upper")!.rotation -= arm;
  }
}
