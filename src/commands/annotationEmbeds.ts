import type { PluginContext } from "../context.ts";
import { type AnnotationInput, stableUuid } from "../core/annotation/build.ts";
import { comparableService, extractIIIFEmbeds, findCanvasByService, stripFrontmatter } from "../core/annotation/extract.ts";
import { regionToPixels } from "../core/annotation/image-api-parser.ts";
import type { ParsedAnnotation } from "../core/annotation/parse.ts";
import { resolveRegion } from "../core/annotation/target.ts";
import { canvasToImage, geometryOf, imageToCanvas } from "../core/iiif/canvas-geometry.ts";
import type { ImageInfo } from "../core/iiif/image-info.ts";
import type { IIIFCanvas, IIIFManifest, IIIFPaintedImage, Rect } from "../core/iiif/types.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet } from "../core/note/region-snippet.ts";
import { loadImageInfo } from "../vault/image-info.ts";

export interface EmbedExport {
  annotations: AnnotationInput[];
  /** Embeds whose image belongs to no known manifest. */
  foreign: number;
  /** Regions left out because they could not be placed on the canvas. */
  unverified: number;
}

/** Finds which manifest an image service belongs to. */
export type ServiceLookup = (
  service: string,
) => Promise<{ manifest: IIIFManifest; url: string } | null>;

/** Describe the plain image embeds of a note as annotations. */
export async function embedsToAnnotations(
  ctx: PluginContext,
  noteContent: string,
  lookup: ServiceLookup,
  headerThumbnail: string | undefined,
): Promise<EmbedExport> {
  const out: EmbedExport = { annotations: [], foreign: 0, unverified: 0 };
  const seen = new Map<string, number>();
  for (const e of extractIIIFEmbeds(stripFrontmatter(noteContent), headerThumbnail)) {
    const source = await lookup(e.parts.service);
    const match = source && findCanvasByService(source.manifest, e.parts.service);
    if (!match) {
      out.foreign++;
      continue;
    }
    const manifestUrl = source.url;
    const { canvas, imageIndex } = match;
    let region: Rect | null = null;
    if (e.region.kind !== "full") {
      const painted = canvas.images?.[imageIndex];
      const info = await loadImageInfo(ctx, e.parts.service).catch(() => null);
      if (info && !painted?.unmappable) {
        const size = { w: info.width, h: info.height };
        const pixels = regionToPixels(e.region, size);
        region = pixels && imageToCanvas(pixels, geometryOf(canvas, painted, size));
      }
      // A guess would point to another passage, or to the whole page.
      if (!region) {
        out.unverified++;
        continue;
      }
    }
    // Same passage, same caption, same rank: same identifier every time.
    const seed = JSON.stringify([manifestUrl, canvas.id, region, e.caption]);
    const rank = seen.get(seed) ?? 0;
    seen.set(seed, rank + 1);
    out.annotations.push({
      id: await stableUuid(rank > 0 ? `${seed}#${rank}` : seed),
      manifestUrl,
      canvasId: canvas.id,
      imageService: e.parts.service,
      region,
      comment: e.caption,
    });
  }
  return out;
}

/** An annotation placed on a page we know, ready to be written. */
export interface PlacedAnnotation {
  canvas: IIIFCanvas;
  /** Canvas coordinates; null = the whole page. */
  region: Rect | null;
  service?: string;
  info?: ImageInfo;
  imageRegion?: Rect;
  caption: string;
}

/**
 * The image an annotation is about: the one it names, else the one
 * painted last over that place, else the first the canvas offers.
 */
function pickImage(
  canvas: IIIFCanvas,
  region: Rect | null,
  service: string | undefined,
): IIIFPaintedImage | undefined {
  const images = canvas.images ?? [];
  if (service) {
    const wanted = comparableService(service);
    return images.find((i) => i.service && comparableService(i.service.id) === wanted);
  }
  const over = images.filter(({ target: t }) => {
    if (!t || !region) return false;
    const x = region.x + region.w / 2;
    const y = region.y + region.h / 2;
    return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h;
  });
  return over[over.length - 1] ?? images[0];
}

/** Find where an annotation goes, or say why it is impossible. */
export async function placeAnnotation(
  ctx: PluginContext,
  a: ParsedAnnotation,
  manifest: IIIFManifest | null,
): Promise<PlacedAnnotation | { problem: string }> {
  if (!manifest) return { problem: "its manifest could not be loaded" };
  const found = manifest.canvases.find((c) => c.id === a.canvasId);
  if (!found) return { problem: "its canvas is not in the manifest" };
  const region = a.region && resolveRegion(a.region, found);
  if (a.region && !region) return { problem: "its region lies outside the canvas" };
  const painted = pickImage(found, region, a.imageService);
  if (!painted && a.imageService) return { problem: "its image is no longer on the canvas" };
  const canvas = { ...found, imageService: painted?.service, imageUrl: painted?.imageUrl };
  const service = painted?.service?.id;
  const caption = a.body || a.transcription || canvas.label;
  try {
    const info = service ? await loadImageInfo(ctx, service) : undefined;
    if (!region) return { canvas, region: null, service, info, caption };
    if (!service || !info?.canCrop) return { problem: "the image server cannot crop a region" };
    if (painted?.unmappable) return { problem: painted.unmappable };
    const size = { w: info.width, h: info.height };
    const imageRegion = canvasToImage(region, geometryOf(canvas, painted, size));
    if (!imageRegion) return { problem: "its region lies outside the image" };
    return { canvas, region, service, info, imageRegion, caption };
  } catch (e) {
    return { problem: (e as Error).message };
  }
}

export function placedToEmbed(p: PlacedAnnotation, width: number): string {
  const { service, imageRegion, info, caption } = p;
  return service && imageRegion
    ? buildRegionSnippet({ service, region: imageRegion, width, info, caption })
    : buildCanvasSnippet(p.canvas, { width, info, caption });
}
