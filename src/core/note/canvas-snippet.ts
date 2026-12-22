import { geometryOf, visibleImageArea } from "../iiif/canvas-geometry.ts";
import { buildImageUrl } from "../iiif/image-api.ts";
import type { ImageInfo } from "../iiif/image-info.ts";
import type { IIIFCanvas } from "../iiif/types.ts";
import { mdImage, mdUrl } from "../text/markdown.ts";
import { regionUrl } from "./region-snippet.ts";

export interface CanvasSnippetOptions {
  /** Desired width in pixels; reduced to what the server can deliver. */
  width: number;
  info?: ImageInfo;
  caption?: string;
}

/**
 * Markdown embed of a whole canvas. Without an image service, the
 * static image or the thumbnail is used as is.
 */
export function buildCanvasSnippet(canvas: IIIFCanvas, opts: CanvasSnippetOptions): string {
  const url = canvasImageUrl(canvas, opts);
  if (!url) throw new Error(`“${canvas.label}” has no image that can be displayed`);
  return mdImage(opts.caption ?? canvas.label, mdUrl(url));
}

export function canvasImageUrl(canvas: IIIFCanvas, opts: CanvasSnippetOptions): string | undefined {
  const service = canvas.imageService?.id;
  if (!service) return canvas.imageUrl ?? canvas.thumbnail;
  const painted = canvas.images?.find((i) => i.service?.id === service);
  if (opts.info) {
    const size = { w: opts.info.width, h: opts.info.height };
    const shown = visibleImageArea(geometryOf(canvas, painted, size));
    return regionUrl(service, shown, opts.width, opts.info);
  }
  if (painted?.crop?.unit === "pixel") return regionUrl(service, painted.crop, opts.width);
  const w = canvas.width > 0 ? Math.min(opts.width, canvas.width) : opts.width;
  return buildImageUrl({ service, size: { kind: "width", w } });
}
