import { parseAnnotationDocument } from "../annotation/parse.ts";
import { resolveRegion } from "../annotation/target.ts";
import type { HttpClient, RequestOptions } from "../http/client.ts";
import type { Dim } from "../iiif/region-math.ts";
import type { IIIFCanvas, IIIFManifest, Rect } from "../iiif/types.ts";
import { parseAlto } from "./alto.ts";
import { collectTranscripts } from "./detect.ts";
import { parseHocr } from "./hocr.ts";
import { layerToText, type TextLayer, type TextLine } from "./layer.ts";

/** Annotation pages read for one canvas at most. */
const MAX_PAGES = 3;
/** ALTO and hOCR must have the proportions of the canvas, within 3 %. */
const TOLERANCE = 0.03;
const TEXTUAL = new Set(["supplementing", "transcribing", "painting"]);

/** Where a canvas gets its positioned text from. */
export function hasPositionedText(manifest: IIIFManifest, canvas: IIIFCanvas): boolean {
  return transcriptsOf(manifest, canvas).length > 0 || (canvas.annotations ?? []).length > 0;
}

/**
 * The text of a page with its position, in canvas units. Files made by
 * the text recognition come first because they locate each word; then
 * the annotations of the canvas, which usually locate lines.
 *
 * @returns null when the institution gives no positioned text
 * @throws when everything that was declared failed to load
 */
export async function loadPageText(
  http: HttpClient,
  manifest: IIIFManifest,
  canvas: IIIFCanvas,
  size: Dim,
  opts: RequestOptions = {},
): Promise<TextLayer | null> {
  let failure: Error | undefined;
  let answered = false;
  const attempt = async (read: () => Promise<TextLayer | null>): Promise<TextLayer | null> => {
    try {
      const layer = await read();
      answered = true;
      return layer?.lines.length ? layer : null;
    } catch (e) {
      failure = e as Error;
      return null;
    }
  };

  for (const t of transcriptsOf(manifest, canvas)) {
    const layer = await attempt(async () => {
      const raw = await http.text(t.resource.id, opts);
      const pages = t.format === "alto" ? parseAlto(raw) : parseHocr(raw);
      return pages.length === 1 ? toCanvas(pages[0]!, size) : null;
    });
    if (layer) return layer;
  }
  const lines: TextLine[] = [];
  for (const page of (canvas.annotations ?? []).slice(0, MAX_PAGES)) {
    const layer = await attempt(async () => {
      const doc = page.embedded ?? (await http.json(page.id, opts)).data;
      return annotationLines(doc, canvas, size);
    });
    if (layer) lines.push(...layer.lines);
  }
  if (lines.length > 0) return { width: size.w, height: size.h, lines };
  if (failure && !answered) throw failure;
  return null;
}

/** ALTO and hOCR about this page alone. */
function transcriptsOf(manifest: IIIFManifest, canvas: IIIFCanvas) {
  return collectTranscripts(manifest).filter(
    ({ format, scope }) =>
      (format === "alto" || format === "hocr") &&
      (scope.kind === "canvas" ? scope.canvasId === canvas.id : manifest.canvases.length === 1),
  );
}

/**
 * Scale a layer to the canvas. Without a declared size, the source is
 * assumed to use canvas units, unless its text then leaves the page.
 */
export function toCanvas(layer: TextLayer, size: Dim): TextLayer | null {
  const sx = layer.width ? size.w / layer.width : 1;
  const sy = layer.height ? size.h / layer.height : 1;
  if (Math.abs(sx / sy - 1) > TOLERANCE) return null;
  const scale = (r: Rect | null): Rect | null =>
    r && { x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy };
  const lines = layer.lines
    .map((l) => ({
      ...l,
      rect: scale(l.rect),
      words: l.words.map((w) => ({ ...w, rect: scale(w.rect) })),
    }))
    .filter((l) => l.rect);
  const outside = lines.some(
    ({ rect: r }) => r!.x + r!.w > size.w * (1 + TOLERANCE) || r!.y + r!.h > size.h * (1 + TOLERANCE),
  );
  return outside ? null : { width: size.w, height: size.h, lines };
}

function annotationLines(doc: unknown, canvas: IIIFCanvas, size: Dim): TextLayer {
  const lines: TextLine[] = [];
  for (const a of parseAnnotationDocument(doc).annotations) {
    if (a.canvasId !== canvas.id || !a.region) continue;
    if (a.motivation && !TEXTUAL.has(a.motivation)) continue;
    const text = (a.transcription ?? a.body).trim();
    const rect = resolveRegion(a.region, { width: size.w, height: size.h });
    if (text && rect) lines.push({ text, rect, words: [], block: 0 });
  }
  return { width: size.w, height: size.h, lines: sideways(lines) ? [] : lines };
}

/**
 * Words of the Latin alphabet that are nearly all taller than wide: the
 * server exchanged x and y, as Gallica does (December 2026). Better no
 * position than a wrong one.
 */
function sideways(lines: TextLine[]): boolean {
  // Single words only: a column or a marginal note is rightly tall.
  const words = lines.filter((l) => /^[\p{Script=Latin}\d\p{P}]{4,}$/u.test(l.text));
  return words.length >= 5 && words.filter((l) => l.rect!.h > l.rect!.w).length > words.length * 0.8;
}

/**
 * The text inside a region: word by word when words are located, else
 * the lines that are mostly inside.
 */
export function textInRegion(layer: TextLayer, region: Rect): string {
  const lines: TextLine[] = [];
  for (const line of layer.lines) {
    if (!line.rect || !touches(line.rect, region)) continue;
    const located = line.words.length > 0 && line.words.every((w) => w.rect);
    if (!located) {
      if (mostlyInside(line.rect, region) || centreInside(region, line.rect)) lines.push(line);
      continue;
    }
    const words = line.words.filter((w) => centreInside(w.rect!, region));
    if (words.length === line.words.length) lines.push(line);
    else if (words.length > 0) {
      const cut = words[words.length - 1]!.cut === "start" ? "-" : "";
      lines.push({ ...line, words, text: words.map((w) => w.text).join(" ") + cut });
    }
  }
  return layerToText({ lines });
}

/** Whole canvas units around a line, never empty. */
export function lineRegion(line: TextLine, size: Dim): Rect | null {
  return line.rect && resolveRegion({ ...outward(line.rect), unit: "pixel" }, { width: size.w, height: size.h });
}

function outward(r: Rect): Rect {
  const x = Math.floor(r.x);
  const y = Math.floor(r.y);
  return { x, y, w: Math.ceil(r.x + r.w) - x, h: Math.ceil(r.y + r.h) - y };
}

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function touches(a: Rect, b: Rect): boolean {
  return overlap(a, b) > 0;
}

function mostlyInside(r: Rect, region: Rect): boolean {
  return overlap(r, region) >= (r.w * r.h) / 2;
}

function centreInside(r: Rect, region: Rect): boolean {
  const x = r.x + r.w / 2;
  const y = r.y + r.h / 2;
  return x >= region.x && x <= region.x + region.w && y >= region.y && y <= region.y + region.h;
}
