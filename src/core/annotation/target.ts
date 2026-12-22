import type { Rect } from "../iiif/types.ts";
import { decodeEntities } from "../text/entities.ts";

/** A region as written in an annotation; percentages need canvas size. */
export interface TargetRegion extends Rect {
  unit: "pixel" | "percent";
}

export interface AnnotationTargetInfo {
  canvasId: string;
  manifestId?: string;
  region: TargetRegion | null;
  /** Image service of the image the annotation was made on. */
  imageService?: string;
  /** The selector was a shape: `region` is only its bounding box. */
  approximate?: boolean;
  /** A selector was present but could not be understood. */
  unreadableSelector?: boolean;
}

/**
 * Read an annotation target (v3 `target`, v2 `on`) in any of the shapes
 * found in the wild: URI with fragment, SpecificResource whose `source`
 * is a string or an object, one selector or a list of them.
 * An annotation with several targets yields several entries.
 */
export function readTargets(raw: unknown): AnnotationTargetInfo[] {
  if (Array.isArray(raw)) return raw.flatMap(readTargets);
  const one = readTarget(raw);
  return one ? [one] : [];
}

function readTarget(raw: unknown): AnnotationTargetInfo | null {
  if (typeof raw === "string") return fromUri(raw, undefined);
  if (!isObject(raw)) return null;

  const sourceRaw = raw["source"] ?? raw["full"];
  const source = isObject(sourceRaw) ? idOf(sourceRaw) : str(sourceRaw) ?? idOf(raw);
  if (!source) return null;
  const manifestId =
    readPartOf(raw) ?? (isObject(sourceRaw) ? readPartOf(sourceRaw) : undefined);
  const base = fromUri(source, manifestId);
  const image = isObject(sourceRaw) ? firstId(sourceRaw["service"]) : undefined;
  if (image) base.imageService = image;

  const selectors = flattenSelectors(raw["selector"]);
  if (selectors.length === 0) return base;
  let shape: TargetRegion | null = null;
  for (const s of selectors) {
    if (typeof s === "string") {
      const r = readXywh(s);
      if (r) return { ...base, region: r };
      continue;
    }
    const value = str(s["value"]) ?? str(s["chars"]);
    if (!value) continue;
    const r = readXywh(value);
    if (r) return { ...base, region: r };
    if (/<svg|<path|<polygon/i.test(value)) shape ??= svgBounds(value);
  }
  if (shape) return { ...base, region: shape, approximate: true };
  return base.region ? base : { ...base, unreadableSelector: true };
}

/** v2 wraps alternatives in `oa:Choice` with `default` and `item`. */
function flattenSelectors(raw: unknown): Array<string | Record<string, unknown>> {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw.flatMap(flattenSelectors);
  if (typeof raw === "string") return [raw];
  if (!isObject(raw)) return [];
  if (raw["default"] || raw["item"]) {
    return [...flattenSelectors(raw["default"]), ...flattenSelectors(raw["item"])];
  }
  return [raw];
}

function fromUri(uri: string, manifestId: string | undefined): AnnotationTargetInfo {
  const hash = uri.lastIndexOf("#");
  if (hash < 0) return { canvasId: uri, manifestId, region: null };
  const region = readXywh(uri.slice(hash + 1));
  // Some canvas ids legitimately contain a `#`: only strip media fragments.
  return region
    ? { canvasId: uri.slice(0, hash), manifestId, region }
    : { canvasId: uri, manifestId, region: null };
}

const NUM = "(-?\\d+(?:\\.\\d+)?)";
const XYWH = new RegExp(`(?:^|[#&?])xywh=(?:(pixel|percent|pct):)?${NUM},${NUM},${NUM},${NUM}`);

export function readXywh(value: string): TargetRegion | null {
  const m = value.match(XYWH);
  if (!m) return null;
  const unit = m[1] === "percent" || m[1] === "pct" ? "percent" : "pixel";
  const [x, y, w, h] = [m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number];
  if (w <= 0 || h <= 0) return null;
  return { unit, x, y, w, h };
}

/** Turn a target region into whole canvas units, inside the canvas. */
export function resolveRegion(r: TargetRegion, canvas: { width: number; height: number }): Rect | null {
  const known = canvas.width > 0 && canvas.height > 0;
  if (r.unit === "percent" && !known) return null;
  const sx = r.unit === "percent" ? canvas.width / 100 : 1;
  const sy = r.unit === "percent" ? canvas.height / 100 : 1;
  const x0 = Math.max(0, Math.round(r.x * sx));
  const y0 = Math.max(0, Math.round(r.y * sy));
  let x1 = Math.max(x0 + 1, Math.round((r.x + r.w) * sx));
  let y1 = Math.max(y0 + 1, Math.round((r.y + r.h) * sy));
  if (known) {
    if (x0 >= canvas.width || y0 >= canvas.height) return null;
    x1 = Math.min(x1, canvas.width);
    y1 = Math.min(y1, canvas.height);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Bounding box of the shapes in an SVG selector. Handles paths,
 * polygons, rectangles, circles and ellipses. Control points of curves
 * count as extremes, so the box may be slightly generous, never short.
 */
export function svgBounds(svg: string): TargetRegion | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const push = (x: number, y: number): void => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x);
      ys.push(y);
    }
  };
  for (const m of svg.matchAll(/<(path|polygon|polyline|rect|circle|ellipse|line)\b([^>]*)>/gi)) {
    const attr = (name: string): string | undefined => {
      const a = m[2]!.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
      return a ? decodeEntities(a[1] ?? a[2] ?? "") : undefined;
    };
    const n = (name: string): number => parseFloat(attr(name) ?? "0");
    switch (m[1]!.toLowerCase()) {
      case "path":
        pathPoints(attr("d") ?? "", push);
        break;
      case "polygon":
      case "polyline": {
        const v = numbers(attr("points") ?? "");
        for (let i = 0; i + 1 < v.length; i += 2) push(v[i]!, v[i + 1]!);
        break;
      }
      case "rect":
        push(n("x"), n("y"));
        push(n("x") + n("width"), n("y") + n("height"));
        break;
      case "line":
        push(n("x1"), n("y1"));
        push(n("x2"), n("y2"));
        break;
      default: {
        const rx = attr("r") ? n("r") : n("rx");
        const ry = attr("r") ? n("r") : n("ry");
        push(n("cx") - rx, n("cy") - ry);
        push(n("cx") + rx, n("cy") + ry);
      }
    }
  }
  if (xs.length === 0) return null;
  const x = xs.reduce((a, b) => Math.min(a, b));
  const y = ys.reduce((a, b) => Math.min(a, b));
  const w = xs.reduce((a, b) => Math.max(a, b)) - x;
  const h = ys.reduce((a, b) => Math.max(a, b)) - y;
  return w > 0 && h > 0 ? { unit: "pixel", x, y, w, h } : null;
}

const PATH_ARITY: Record<string, number> = { m: 2, l: 2, t: 2, q: 4, s: 4, c: 6, a: 7, h: 1, v: 1 };

function pathPoints(d: string, push: (x: number, y: number) => void): void {
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const seg of d.matchAll(/([a-zA-Z])([^a-df-zA-DF-Z]*)/g)) {
    const cmd = seg[1]!;
    const lower = cmd.toLowerCase();
    if (lower === "z") {
      cx = sx;
      cy = sy;
      continue;
    }
    const arity = PATH_ARITY[lower];
    if (!arity) continue;
    const rel = cmd === lower;
    const v = numbers(seg[2]!);
    for (let i = 0; i + arity <= v.length; i += arity) {
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      if (lower === "h") cx = ox + v[i]!;
      else if (lower === "v") cy = oy + v[i]!;
      else if (lower === "a") {
        cx = ox + v[i + 5]!;
        cy = oy + v[i + 6]!;
      } else {
        for (let k = 0; k < arity - 2; k += 2) push(ox + v[i + k]!, oy + v[i + k + 1]!);
        cx = ox + v[i + arity - 2]!;
        cy = oy + v[i + arity - 1]!;
      }
      if (lower === "m" && i === 0) {
        sx = cx;
        sy = cy;
      }
      push(cx, cy);
    }
  }
}

function numbers(s: string): number[] {
  return (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
}

export function readPartOf(raw: unknown): string | undefined {
  return isObject(raw) ? firstId(raw["partOf"] ?? raw["within"]) : undefined;
}

function firstId(p: unknown): string | undefined {
  const first: unknown = Array.isArray(p) ? p[0] : p;
  return str(first) ?? (isObject(first) ? idOf(first) : undefined);
}

export function idOf(o: Record<string, unknown>): string | undefined {
  return str(o["id"]) ?? str(o["@id"]);
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}
