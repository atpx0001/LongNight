import type { SupportKind } from "./protocol.js";

type Pair = readonly [number, number];

export interface ArtImage {
  path: string;
  size: Pair;
}

export interface ArtStrip extends ArtImage {
  cell: Pair;
  anchor: Pair;
}

interface ActorArt {
  walk: ArtImage;
  fire: ArtImage & { muzzleFirstFrame: { FL: Pair; BL: Pair } };
  downed: ArtImage;
  support: ArtImage;
  static: ArtImage;
}

export interface SupportArt {
  version: number;
  classes: Record<string, ActorArt>;
  objects: Record<SupportKind, ArtStrip & { states: Record<"waiting" | "available" | "claimed", number> }> & {
    slow_field: ArtStrip & { states: Record<"waiting" | "available" | "expired", number> };
  };
  fx: {
    heal: ArtStrip & { frames: number[] };
    slow_field_range: ArtImage & { anchor: Pair; radiusPx: number };
  };
}

export async function readSupportArt(): Promise<SupportArt | undefined> {
  try {
    const response = await fetch("./art/v2/support-classes-art.json");
    if (!response.ok) return;
    const art = await response.json() as SupportArt;
    if (art?.version === 1 && art.classes && art.objects && art.fx) return art;
  } catch {
    // Canvas fallbacks are available while the art pack cannot be loaded.
  }
}

export function loadArtImage(asset: ArtImage, ready: (image: HTMLImageElement) => void): void {
  const image = new Image();
  image.addEventListener("load", () => {
    if (image.naturalWidth === asset.size[0] && image.naturalHeight === asset.size[1]) ready(image);
  });
  image.src = "./art/v2/" + asset.path;
}
