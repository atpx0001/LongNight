import { WalkingPose, type Locomotion } from "./locomotion.js";
import {
  AtlasAttachmentLoader, MixBlend, MixDirection, Physics, RegionAttachment, Skeleton,
  SkeletonJson, TextureAtlas, type Animation, type Event as SpineEvent, type TextureAtlasRegion,
} from "@esotericsoftware/spine-core";

export type ActorAction = "idle" | "walk" | "fire" | "support" | "windup" | "swipe" | "charge" | "slam" | "hit" | "downed";

export interface Footprint {
  x: number;
  y: number;
  width: number;
  weight: number;
}

// Find the painted sole, not the atlas rectangle (the standing art has
// transparent padding). Stance holds both boots, a walking slot just one.
export function soleSpans(data: Uint8ClampedArray, pitch: number,
                          region: { x: number; y: number; width: number; height: number },
                          stance: boolean): Footprint[] {
  const result: Footprint[] = [];
  const { x, y, height, width } = region;
  const parts = stance ? 2 : 1;
  for (let i = 0; i < parts; i++) {
    const from = Math.floor(i * width / parts), end = Math.floor((i + 1) * width / parts);
    let bottom = 0, left = end, right = from;
    for (let v = height - 1; v >= 0 && (!bottom || v >= bottom - 5); v--) {
      for (let u = from; u < end; u++) {
        if (data[((y + v) * pitch + x + u) * 4 + 3] < 96) continue;
        bottom ||= v + 1;
        left = Math.min(left, u);
        right = Math.max(right, u + 1);
      }
    }
    if (bottom && right > left) result.push({ x: (left + right) / 2, y: bottom, width: right - left, weight: 1 });
  }
  return result;
}

function measureFeet(image: HTMLImageElement, atlas: TextureAtlas) {
  const soles = new Map<TextureAtlasRegion, Footprint[]>();
  if (typeof document === "undefined") return soles;
  const source = document.createElement("canvas");
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return soles;
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, source.width, source.height);
  for (const region of atlas.regions) {
    if (region.name.endsWith("-boot") || region.name.endsWith("-stance")) {
      soles.set(region, soleSpans(data, source.width, region, region.name.endsWith("-stance")));
    }
  }
  return soles;
}

export interface SpineFrame {
  actor: SpineActor;
  clip: Animation;
  phase: number;
  mirror: boolean;
  gait?: Locomotion;
  contacts?: Footprint[];
}

// A material pass can consume exactly the same cropped regions and fitted
// joints as the 2D path. The transform maps source pixels onto the pose.
export type RegionPainter = (sx: number, sy: number, width: number, rows: number,
  a: number, b: number, c: number, d: number, x: number, y: number, alpha: number) => void;

export class SpineActor {
  readonly id: string;
  readonly waist: number;
  private readonly skeleton: Skeleton;
  private readonly walks = new Map<Animation, WalkingPose>();
  private readonly clips: Map<string, Animation>;
  private readonly vertices = new Float32Array(8);
  private readonly events: SpineEvent[] = [];
  private readonly soles: Map<TextureAtlasRegion, Footprint[]>;

  constructor(atlasText: string, json: string, readonly image: HTMLImageElement, pageName: string) {
    this.id = pageName.replace(/\.png$/, "");
    const atlas = new TextureAtlas(atlasText);
    const page = atlas.pages[0];
    if (atlas.pages.length !== 1 || page.name !== pageName || !atlas.regions.length || page.pma ||
        image.naturalWidth !== page.width || image.naturalHeight !== page.height ||
        atlas.regions.some(region => region.degrees !== 0 || region.width <= 0 || region.height <= 0 ||
          region.offsetX !== 0 || region.offsetY !== 0 ||
          region.originalWidth !== region.width || region.originalHeight !== region.height ||
          region.x < 0 || region.y < 0 || region.x + region.width > page.width || region.y + region.height > page.height)) {
      throw new Error("Invalid Spine actor atlas");
    }
    const data = new SkeletonJson(new AtlasAttachmentLoader(atlas)).readSkeletonData(json);
    if (!/^4\.2\./.test(data.version ?? "")) throw new Error("Expected Spine 4.2 skeleton");
    this.soles = measureFeet(image, atlas);
    this.waist = Math.max(24, data.findBone("pelvis")?.y ?? 60);
    this.skeleton = new Skeleton(data);
    this.clips = new Map(data.animations.map(clip => [clip.name, clip]));
    if (![this.clip("idle", false), this.clip("idle", true), this.clip("walk", false), this.clip("walk", true)]
      .every(clip => clip && clip.duration > 0)) {
      throw new Error("Spine actor is missing a directional locomotion clip");
    }
  }

  clip(action: ActorAction, back: boolean): Animation | undefined {
    return this.clips.get(action + (back ? "_BL" : "_FL")) ?? this.clips.get(action);
  }

  private sample(clip: Animation, phase: number): void {
    this.skeleton.setToSetupPose();
    this.events.length = 0;
    clip.apply(this.skeleton, -1, phase * clip.duration, false, this.events, 1, MixBlend.setup, MixDirection.mixIn);
  }

  paint(ctx: CanvasRenderingContext2D, frame: SpineFrame, x: number, y: number, regionPainter?: RegionPainter): void {
    const { skeleton } = this;
    const { gait, clip } = frame;
    const back = clip.name.endsWith("_BL");
    const walk = gait && this.clip("walk", back);
    const hips = skeleton.findBone("pelvis");
    ctx.save();
    ctx.translate(x, y);
    ctx.imageSmoothingEnabled = false;
    if (gait && walk && hips) {
      const idle = this.clip("idle", back)!;
      let pose = this.walks.get(walk);
      if (!pose) {
        this.sample(idle, 0);
        skeleton.updateWorldTransform(Physics.none);
        const standing = hips.y;
        const neckOffset = skeleton.findBone("head")!.worldX - hips.worldX;
        this.sample(walk, 0);
        skeleton.updateWorldTransform(Physics.none);
        this.walks.set(walk, pose = new WalkingPose(skeleton, hips, standing, neckOffset));
      }

      // Keep the same head, shoulders and equipment as the standing pose.
      // Only actual shot cues play recoil, even if the trigger stays held.
      const ready = gait.aiming ? this.clip("fire", back) : undefined;
      const upper = clip === walk ? ready ?? idle : clip;
      this.sample(upper, upper === idle ? gait.idlePhase ?? 0 : upper === clip ? frame.phase : 0);
      pose.apply(gait, frame.mirror);
      if (upper === idle) {
        skeleton.findSlot("stance")?.setAttachment(null);
        pose.settleUpperBody(gait, frame.mirror);
      }
      this.paintSlots(ctx, frame, pose, regionPainter);
    } else {
      this.sample(clip, frame.phase);
      this.paintSlots(ctx, frame, undefined, regionPainter);
    }
    ctx.restore();
  }

  private paintSlots(ctx: CanvasRenderingContext2D, frame: SpineFrame, walking?: WalkingPose, regionPainter?: RegionPainter): void {
    const { skeleton, vertices } = this;
    skeleton.updateWorldTransform(Physics.none);
    walking?.fitArt();
    let feet = 0;
    const opacity = ctx.globalAlpha;
    for (const slot of skeleton.drawOrder) {
      const name = slot.data.name;
      const attachment = slot.getAttachment();
      if (!slot.bone.active || !(attachment instanceof RegionAttachment)) continue;

      attachment.computeWorldVertices(slot, vertices, 0, 2);
      const region = attachment.region as TextureAtlasRegion | null;
      if (!region) continue;
      const alpha = slot.color.a * attachment.color.a * skeleton.color.a;
      if (alpha <= 0) continue;

      // Spine returns BL, TL, TR, BR in y-up coordinates. Canvas maps the
      // unrotated atlas rectangle onto those axes with y pointing down.
      const left = vertices[2], top = vertices[3];
      const { width, height } = region;
      // A moving shot keeps only the waistband of the static leg image.
      const rows = walking && name === "stance"
        ? Math.min(height, Math.ceil(attachment.y + height / 2 + 3)) : height;
      if (rows <= 0) continue;
      const a = (vertices[4] - left) / width, b = (top - vertices[5]) / width;
      const c = (vertices[0] - left) / height, d = (top - vertices[1]) / height;
      // Capture the same transform used for this exact Spine sample. Batch
      // cells have separate frames even when their skeleton is shared.
      const soles = this.soles.get(region);
      if (soles && rows === height) {
        const gait = frame.gait;
        const phase = gait ? gait.phase + (name === "near-boot" ? .5 : 0) : 0;
        const lift = gait ? Math.max(0, -Math.cos((phase - .1) * 2 * Math.PI)) * gait.weight : 0;
        for (const sole of soles) {
          const contacts = frame.contacts ??= [];
          const mark = contacts[feet] ??= { ...sole };
          mark.x = a * sole.x + c * sole.y + left;
          mark.y = b * sole.x + d * sole.y - top + lift * 9;
          mark.width = Math.max(10, Math.abs(a) * sole.width);
          mark.weight = alpha * (1 - .9 * lift);
          feet++;
        }
      }
      if (regionPainter) {
        regionPainter(region.x, region.y, width, rows, a, b, c, d, left, -top, alpha);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = opacity * alpha;
      ctx.transform(a, b, c, d, left, -top);
      ctx.drawImage(this.image, region.x, region.y, width, rows, 0, 0, width, rows);
      ctx.restore();
    }
    if (frame.contacts) frame.contacts.length = feet;
  }
}

function readText(path: string): Promise<string> {
  return fetch(path).then(response => {
    if (!response.ok) throw new Error(path + " (" + response.status + ")");
    return response.text();
  });
}

function readImage(path: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image), { once: true });
    image.addEventListener("error", () => reject(new Error(path)), { once: true });
    image.src = path;
  });
}

export async function loadSpineActor(id: string): Promise<SpineActor> {
  const path = "./art/v4/spine/" + id;
  const [atlas, skeleton, image] = await Promise.all([
    readText(path + ".atlas"), readText(path + ".json"), readImage(path + ".png"),
  ]);
  return new SpineActor(atlas, skeleton, image, id + ".png");
}
