import type { Dim } from "./region-math.ts";
import type { IIIFCanvas, IIIFPaintedImage, Rect } from "./types.ts";

/**
 * Canvas coordinates and image pixels are two different spaces: a
 * canvas of 843×565 may be painted with an image of 9310×6237.
 * Annotations and fragments speak canvas; Image API URLs speak pixels.
 */
export interface CanvasGeometry {
  canvas: Dim;
  /** Native image size, from `info.json`. */
  image: Dim;
  target?: Rect;
  crop?: Rect;
}

export function geometryOf(
  canvas: IIIFCanvas,
  painted: IIIFPaintedImage | undefined,
  image: Dim,
): CanvasGeometry {
  const known = canvas.width > 0 && canvas.height > 0;
  return {
    canvas: known ? { w: canvas.width, h: canvas.height } : image,
    image,
    target: painted?.target,
    crop: painted?.crop && cropInPixels(painted.crop, image),
  };
}

function cropInPixels(c: NonNullable<IIIFPaintedImage["crop"]>, image: Dim): Rect {
  const sx = c.unit === "percent" ? image.w / 100 : 1;
  const sy = c.unit === "percent" ? image.h / 100 : 1;
  const [x, w] = axis(c.x * sx, c.w * sx, 0, image.w);
  const [y, h] = axis(c.y * sy, c.h * sy, 0, image.h);
  return { x, y, w, h };
}

/** The part of the image that is visible on the canvas. */
export function visibleImageArea(g: CanvasGeometry): Rect {
  return g.crop ?? { x: 0, y: 0, w: g.image.w, h: g.image.h };
}

/** Returns null when the rectangle does not touch the image. */
export function canvasToImage(r: Rect, g: CanvasGeometry): Rect | null {
  const from = g.target ?? { x: 0, y: 0, w: g.canvas.w, h: g.canvas.h };
  return project(r, from, visibleImageArea(g));
}

export function imageToCanvas(r: Rect, g: CanvasGeometry): Rect | null {
  const to = g.target ?? { x: 0, y: 0, w: g.canvas.w, h: g.canvas.h };
  return project(r, visibleImageArea(g), to);
}

/** Map edges, then clamp to the destination and keep at least one unit. */
function project(r: Rect, from: Rect, to: Rect): Rect | null {
  if (from.w <= 0 || from.h <= 0) return null;
  if (r.x >= from.x + from.w || r.y >= from.y + from.h) return null;
  if (r.x + r.w <= from.x || r.y + r.h <= from.y) return null;
  const sx = to.w / from.w;
  const sy = to.h / from.h;
  const [x, w] = axis(to.x + (r.x - from.x) * sx, r.w * sx, to.x, to.w);
  const [y, h] = axis(to.y + (r.y - from.y) * sy, r.h * sy, to.y, to.h);
  return { x, y, w, h };
}

function axis(start: number, length: number, lo: number, size: number): [number, number] {
  const hi = lo + size;
  const a = Math.min(Math.max(Math.round(start), lo), hi - 1);
  const b = Math.min(Math.max(Math.round(start + length), a + 1), hi);
  return [a, b - a];
}
