import { buildThumbnailUrl } from "../iiif/image-api.ts";
import type { IIIFCanvas, IIIFManifest } from "../iiif/types.ts";

/** Header thumbnail: the declared one, else the first canvas. */
export function pickHeaderThumbnailUrl(manifest: IIIFManifest, width: number): string | undefined {
  if (manifest.thumbnail) return manifest.thumbnail;
  const first = manifest.canvases[0];
  return first ? canvasThumbnails(first, width)[0] : undefined;
}

/** Candidate thumbnail addresses, best first; later ones are fallbacks. */
export function canvasThumbnails(canvas: IIIFCanvas, width: number): string[] {
  const out: string[] = [];
  const service = canvas.imageService;
  if (service && !/level0/i.test(service.profile ?? "")) {
    const w = canvas.width > 0 ? Math.min(width, canvas.width) : width;
    out.push(buildThumbnailUrl(service.id, w));
  }
  if (canvas.thumbnail) out.push(canvas.thumbnail);
  if (canvas.imageUrl) out.push(canvas.imageUrl);
  return [...new Set(out)];
}
