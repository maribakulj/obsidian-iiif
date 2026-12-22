import type { PluginContext } from "../context.ts";
import { type AnnotationInput, stableUuid } from "../core/annotation/build.ts";
import { extractIIIFEmbeds, findCanvasByService, stripFrontmatter } from "../core/annotation/extract.ts";
import { regionToPixels } from "../core/annotation/image-api-parser.ts";
import type { ParsedAnnotation } from "../core/annotation/parse.ts";
import { resolveRegion } from "../core/annotation/target.ts";
import { canvasToImage, geometryOf, imageToCanvas } from "../core/iiif/canvas-geometry.ts";
import type { ImageInfo } from "../core/iiif/image-info.ts";
import type { IIIFCanvas, IIIFManifest, Rect } from "../core/iiif/types.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet } from "../core/note/region-snippet.ts";
import { loadImageInfo } from "../vault/image-info.ts";

export interface EmbedExport {
  annotations: AnnotationInput[];
  /** Embeds whose image belongs to no known manifest. */
  foreign: number;
  /** Embeds whose native size could not be checked. */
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
      let size = { w: canvas.width, h: canvas.height };
      try {
        const info = await loadImageInfo(ctx, e.parts.service);
        size = { w: info.width, h: info.height };
      } catch {
        out.unverified++;
      }
      const pixels = regionToPixels(e.region, size);
      region = pixels && imageToCanvas(pixels, geometryOf(canvas, canvas.images?.[imageIndex], size));
    }
    // Same passage, same caption, same rank: same identifier every time.
    const seed = JSON.stringify([manifestUrl, canvas.id, region, e.caption]);
    const rank = seen.get(seed) ?? 0;
    seen.set(seed, rank + 1);
    out.annotations.push({
      id: await stableUuid(rank > 0 ? `${seed}#${rank}` : seed),
      manifestUrl,
      canvasId: canvas.id,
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

/** Find where an annotation goes, or say why it is impossible. */
export async function placeAnnotation(
  ctx: PluginContext,
  a: ParsedAnnotation,
  manifest: IIIFManifest | null,
): Promise<PlacedAnnotation | { problem: string }> {
  if (!manifest) return { problem: "its manifest could not be loaded" };
  const canvas = manifest.canvases.find((c) => c.id === a.canvasId);
  if (!canvas) return { problem: "its canvas is not in the manifest" };
  const painted = canvas.images?.[0];
  const service = canvas.imageService?.id;
  const caption = a.body || a.transcription || canvas.label;
  try {
    const info = service ? await loadImageInfo(ctx, service) : undefined;
    if (!a.region) return { canvas, region: null, service, info, caption };
    if (!service || !info?.canCrop) return { problem: "the image server cannot crop a region" };
    if (painted?.rotated) return { problem: "the manifest shows this image rotated" };
    const region = resolveRegion(a.region, canvas);
    const size = { w: info.width, h: info.height };
    const imageRegion = region && canvasToImage(region, geometryOf(canvas, painted, size));
    if (!region || !imageRegion) return { problem: "its region lies outside the image" };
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
