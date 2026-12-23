import type { IIIFImageApiVersion, IIIFSize } from "./image-api.ts";
import type { Dim } from "./region-math.ts";

/**
 * What a server says about one image in its `info.json`. This is the
 * only reliable source for native dimensions: canvases and image bodies
 * often declare the size of a derivative.
 */
export interface ImageInfo {
  width: number;
  height: number;
  apiVersion: IIIFImageApiVersion;
  /** Whether arbitrary pixel regions can be requested. */
  canCrop: boolean;
  /** Whether arbitrary widths can be requested. */
  canResize: boolean;
  maxWidth?: number;
  maxHeight?: number;
  maxArea?: number;
  sizes: Array<{ width: number; height: number }>;
}

export class ImageInfoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageInfoError";
  }
}

export function parseImageInfo(raw: unknown): ImageInfo {
  if (typeof raw !== "object" || raw === null) {
    throw new ImageInfoError("info.json is not a JSON object");
  }
  const o = raw as Record<string, unknown>;
  const width = positive(o["width"]);
  const height = positive(o["height"]);
  if (!width || !height) throw new ImageInfoError("info.json declares no image dimensions");

  const profile = Array.isArray(o["profile"]) ? o["profile"] : [o["profile"]];
  const context = JSON.stringify(o["@context"] ?? "");
  const apiVersion: IIIFImageApiVersion =
    context.includes("/image/3/") || o["type"] === "ImageService3"
      ? "3"
      : /image-api\/1|\/image\/1\//.test(context)
        ? "1"
        : "2";

  let level: number | undefined;
  const features = new Set<string>();
  // v2 nests the limits in the second member of `profile`.
  let limits: Record<string, unknown> = o;
  for (const p of profile) {
    if (typeof p === "string") {
      const m = p.match(/level\s*([012])/i);
      if (m) level = Number(m[1]);
    } else if (typeof p === "object" && p !== null) {
      const po = p as Record<string, unknown>;
      limits = { ...po, ...limits };
      for (const f of strings(po["supports"])) features.add(f);
    }
  }
  for (const f of strings(o["extraFeatures"])) features.add(f);

  const maxWidth = positive(limits["maxWidth"]);
  return {
    width,
    height,
    apiVersion,
    canCrop: level !== 0 || features.has("regionByPx"),
    canResize: level !== 0 || features.has("sizeByW"),
    maxWidth,
    // "If maxWidth is specified and maxHeight is not, the maximum height
    // is the same" (Image API 2.1 and 3.0).
    maxHeight: positive(limits["maxHeight"]) ?? maxWidth,
    maxArea: positive(limits["maxArea"]),
    sizes: Array.isArray(o["sizes"])
      ? o["sizes"].flatMap((s: unknown) => {
          const so = (s ?? {}) as Record<string, unknown>;
          const w = positive(so["width"]);
          const h = positive(so["height"]);
          return w && h ? [{ width: w, height: h }] : [];
        })
      : [],
  };
}

/**
 * Size to request for a region: as close to `desiredWidth` as the
 * server allows, and never larger than the region itself. Image API 3
 * servers answer 400 to an upscaled request.
 */
export function fitSize(region: Dim, desiredWidth: number, info: ImageInfo): IIIFSize {
  const isFull = region.w === info.width && region.h === info.height;
  if (!info.canResize) {
    const best = isFull ? closestSize(info.sizes, desiredWidth) : undefined;
    if (best) {
      return info.apiVersion === "3"
        ? { kind: "exact", w: best.width, h: best.height }
        : { kind: "width", w: best.width };
    }
    return info.apiVersion === "3" ? { kind: "max" } : { kind: "full" };
  }
  let w = Math.min(desiredWidth, region.w);
  const ratio = region.h / region.w;
  if (info.maxWidth) w = Math.min(w, info.maxWidth);
  if (info.maxHeight) w = Math.min(w, info.maxHeight / ratio);
  if (info.maxArea) w = Math.min(w, Math.sqrt(info.maxArea / ratio));
  return { kind: "width", w: Math.max(1, Math.floor(w)) };
}

function closestSize(
  sizes: ImageInfo["sizes"],
  desired: number,
): ImageInfo["sizes"][number] | undefined {
  const sorted = [...sizes].sort((a, b) => a.width - b.width);
  return sorted.find((s) => s.width >= desired) ?? sorted[sorted.length - 1];
}

function positive(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
