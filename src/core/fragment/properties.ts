import { formatXywh } from "../annotation/build.ts";
import { readXywh } from "../annotation/target.ts";
import type { Rect } from "../iiif/types.ts";
import type { Frontmatter } from "../note/frontmatter.ts";
import type { Fragment } from "./types.ts";

export const FRAGMENT_TYPE = "iiif-fragment";

export function writeFragment(f: Fragment): Frontmatter {
  return {
    type: FRAGMENT_TYPE,
    fragment_id: f.id,
    caption: f.caption || undefined,
    transcription: f.transcription,
    manifest: f.manifest,
    canvas: f.canvas,
    canvas_label: f.canvasLabel,
    selector: f.region ? formatXywh(f.region) : undefined,
    image_service: f.imageService,
    image_region: f.imageRegion
      ? [f.imageRegion.x, f.imageRegion.y, f.imageRegion.w, f.imageRegion.h].join(",")
      : undefined,
    image_size: f.imageSize ? `${f.imageSize.w},${f.imageSize.h}` : undefined,
    retrieved: f.retrieved,
    manifest_sha256: f.manifestSha256,
  };
}

/** Null when the properties do not describe a usable fragment. */
export function readFragment(fm: Record<string, unknown>): Fragment | null {
  if (fm["type"] !== FRAGMENT_TYPE) return null;
  const text = (key: string): string | undefined => {
    const v = fm[key];
    if (typeof v === "number") return String(v);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const id = text("fragment_id");
  const manifest = text("manifest");
  const canvas = text("canvas");
  if (!id || !manifest || !canvas) return null;

  const selector = text("selector");
  const region = selector ? readXywh(selector) : null;
  // A damaged selector must not silently become "the whole page".
  if (selector && region?.unit !== "pixel") return null;
  const image = numbers(text("image_region"), 4);
  const size = numbers(text("image_size"), 2);
  return {
    id,
    manifest,
    canvas,
    canvasLabel: text("canvas_label") ?? "",
    region: region ? rect([region.x, region.y, region.w, region.h]) : null,
    imageService: text("image_service"),
    imageRegion: image ? rect(image) : undefined,
    imageSize: size ? { w: size[0]!, h: size[1]! } : undefined,
    caption: text("caption") ?? "",
    transcription: text("transcription"),
    retrieved: text("retrieved") ?? "",
    manifestSha256: text("manifest_sha256"),
  };
}

function numbers(s: string | undefined, count: number): number[] | undefined {
  const n = s?.split(",").map(Number);
  return n?.length === count && n.every((v) => Number.isInteger(v) && v >= 0) ? n : undefined;
}

function rect(n: number[]): Rect {
  return { x: n[0]!, y: n[1]!, w: n[2]!, h: n[3]! };
}
