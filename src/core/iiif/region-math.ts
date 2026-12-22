/**
 * Pure math for the region picker.
 *
 * Converts between display-space rectangles (pixels on the rendered
 * thumbnail) and source-space rectangles (pixels of the original IIIF
 * canvas), and normalizes pointer drags into positive-dimension rects.
 */

export interface Point {
  x: number;
  y: number;
}

import type { Rect } from "./types.ts";
export type { Rect };

export interface Dim {
  w: number;
  h: number;
}

/** Turn a drag (start point, current point) into a positive-w/h rect. */
export function normalizeDrag(start: Point, current: Point): Rect {
  return {
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    w: Math.abs(current.x - start.x),
    h: Math.abs(current.y - start.y),
  };
}

/** Clamp a display-space rect so it stays inside the rendered thumbnail. */
export function clampRect(rect: Rect, bounds: Dim): Rect {
  const x0 = clamp(rect.x, 0, bounds.w);
  const y0 = clamp(rect.y, 0, bounds.h);
  const x1 = clamp(rect.x + rect.w, x0, bounds.w);
  const y1 = clamp(rect.y + rect.h, y0, bounds.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Convert a display-space rect (CSS px on the rendered `<img>`) into the
 * source pixel coordinates of the original IIIF canvas. Clamps to the
 * source bounds and enforces `w >= 1`, `h >= 1` so the resulting URL is
 * always valid.
 */
export function displayToSource(display: Rect, displayDim: Dim, sourceDim: Dim): Rect {
  assertPositive("displayDim.w", displayDim.w);
  assertPositive("displayDim.h", displayDim.h);
  assertPositive("sourceDim.w", sourceDim.w);
  assertPositive("sourceDim.h", sourceDim.h);
  const scaleX = sourceDim.w / displayDim.w;
  const scaleY = sourceDim.h / displayDim.h;
  const x = clamp(Math.round(display.x * scaleX), 0, sourceDim.w - 1);
  const y = clamp(Math.round(display.y * scaleY), 0, sourceDim.h - 1);
  const rawW = Math.round(display.w * scaleX);
  const rawH = Math.round(display.h * scaleY);
  const w = clamp(rawW, 1, sourceDim.w - x);
  const h = clamp(rawH, 1, sourceDim.h - y);
  return { x, y, w, h };
}

/** True when a rect is too small to bother inserting. */
export function rectIsTrivial(rect: Rect, minPx = 3): boolean {
  return rect.w < minPx || rect.h < minPx;
}

function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function assertPositive(name: string, v: number): void {
  if (!Number.isFinite(v) || v <= 0) {
    throw new Error(`${name} must be positive, got ${v}`);
  }
}
