import type { Dim } from "../iiif/region-math.ts";
import type { Rect } from "../iiif/types.ts";

/**
 * Inverse of `core/iiif/image-api.ts` — given a fully-formed IIIF
 * Image API URL, recover its components. Used to translate Markdown
 * image embeds inserted by the plugin into structured data so we can
 * emit Web Annotations with proper `xywh=` fragment selectors.
 *
 * Returns null when the URL doesn't match the canonical
 *   {service}/{region}/{size}/{rotation}/{quality}.{format}
 * shape — region URLs the user typed by hand, thumbnails from a
 * `thumbnail` field, etc.
 */

const REGION_RE =
  /^(full|square|\d+,\d+,\d+,\d+|pct:\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?)$/;
const SIZE_RE =
  /^\^?(max|full|\d+,?|,\d+|\d+,\d+|!\d+,\d+|pct:\d+(?:\.\d+)?)$/;
const ROTATION_RE = /^!?\d+(?:\.\d+)?$/;
const QUALITY_RE = /^(default|color|gray|bitonal)$/;

export interface ImageApiParts {
  service: string;
  region: string;
  size: string;
  rotation: string;
  quality: string;
  format: string;
}

export interface ParsedRegion {
  kind: "full" | "square" | "absolute" | "percent";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

export function parseImageApiUrl(url: string): ImageApiParts | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 4) return null;

  const qualityFormat = segments[segments.length - 1]!;
  const rotation = segments[segments.length - 2]!;
  const size = segments[segments.length - 3]!;
  const region = segments[segments.length - 4]!;
  const dot = qualityFormat.lastIndexOf(".");
  if (dot <= 0) return null;
  const quality = qualityFormat.slice(0, dot);
  const format = qualityFormat.slice(dot + 1);

  if (!REGION_RE.test(region)) return null;
  if (!SIZE_RE.test(size)) return null;
  if (!ROTATION_RE.test(rotation)) return null;
  if (!QUALITY_RE.test(quality)) return null;
  if (!/^[a-z0-9]+$/i.test(format)) return null;

  const baseSegments = segments.slice(0, segments.length - 4);
  const basePath = baseSegments.length > 0 ? "/" + baseSegments.join("/") : "";
  const service = `${parsed.origin}${basePath}`;

  return { service, region, size, rotation, quality, format };
}

/** Decode a region segment back into a structured shape. */
export function parseRegion(segment: string): ParsedRegion | null {
  if (segment === "full") return { kind: "full" };
  if (segment === "square") return { kind: "square" };
  if (segment.startsWith("pct:")) {
    const parts = segment.slice(4).split(",").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
    return { kind: "percent", x: parts[0]!, y: parts[1]!, w: parts[2]!, h: parts[3]! };
  }
  const parts = segment.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return null;
  return { kind: "absolute", x: parts[0]!, y: parts[1]!, w: parts[2]!, h: parts[3]! };
}

/** Region in image pixels; null means the whole image. */
export function regionToPixels(region: ParsedRegion, image: Dim): Rect | null {
  const { x = 0, y = 0, w = 0, h = 0 } = region;
  switch (region.kind) {
    case "full":
      return null;
    case "square": {
      const side = Math.min(image.w, image.h);
      return {
        x: Math.floor((image.w - side) / 2),
        y: Math.floor((image.h - side) / 2),
        w: side,
        h: side,
      };
    }
    case "absolute":
      return { x, y, w, h };
    case "percent":
      return {
        x: Math.round((x * image.w) / 100),
        y: Math.round((y * image.h) / 100),
        w: Math.max(1, Math.round((w * image.w) / 100)),
        h: Math.max(1, Math.round((h * image.h) / 100)),
      };
  }
}
