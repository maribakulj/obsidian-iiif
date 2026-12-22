import type { PluginContext } from "../context.ts";
import { type AnnotationInput, stableUuid } from "../core/annotation/build.ts";
import { extractIIIFEmbeds, findCanvasByService, stripFrontmatter } from "../core/annotation/extract.ts";
import { regionToPixels } from "../core/annotation/image-api-parser.ts";
import type { ParsedAnnotation } from "../core/annotation/parse.ts";
import { resolveRegion } from "../core/annotation/target.ts";
import { canvasToImage, geometryOf, imageToCanvas } from "../core/iiif/canvas-geometry.ts";
import type { IIIFManifest, Rect } from "../core/iiif/types.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet } from "../core/note/region-snippet.ts";
import { loadImageInfo } from "../vault/image-info.ts";

export interface EmbedExport {
  annotations: AnnotationInput[];
  /** Embeds whose image does not belong to the manifest. */
  foreign: number;
  /** Embeds whose native size could not be checked. */
  unverified: number;
}

/** Describe the plain image embeds of a note as annotations. */
export async function embedsToAnnotations(
  ctx: PluginContext,
  noteContent: string,
  manifest: IIIFManifest,
  manifestUrl: string,
  headerThumbnail: string | undefined,
): Promise<EmbedExport> {
  const out: EmbedExport = { annotations: [], foreign: 0, unverified: 0 };
  const seen = new Map<string, number>();
  for (const e of extractIIIFEmbeds(stripFrontmatter(noteContent), headerThumbnail)) {
    const match = findCanvasByService(manifest, e.parts.service);
    if (!match) {
      out.foreign++;
      continue;
    }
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

/** Turn an annotation into an image embed, or say why it is impossible. */
export async function annotationToEmbed(
  ctx: PluginContext,
  a: ParsedAnnotation,
  manifest: IIIFManifest | null,
): Promise<{ embed: string } | { problem: string }> {
  if (!manifest) return { problem: "its manifest could not be loaded" };
  const canvas = manifest.canvases.find((c) => c.id === a.canvasId);
  if (!canvas) return { problem: "its canvas is not in the manifest" };
  const service = canvas.imageService?.id;
  const width = ctx.settings.regionInsertWidth;
  const caption = a.body || a.transcription || canvas.label;
  try {
    const info = service ? await loadImageInfo(ctx, service) : undefined;
    if (!a.region) return { embed: buildCanvasSnippet(canvas, { width, info, caption }) };
    if (!service || !info) return { problem: "the image server cannot crop a region" };
    const region = resolveRegion(a.region, canvas);
    const size = { w: info.width, h: info.height };
    const pixels = region && canvasToImage(region, geometryOf(canvas, canvas.images?.[0], size));
    if (!pixels) return { problem: "its region lies outside the image" };
    if (!info.canCrop) return { problem: "the image server cannot crop a region" };
    return { embed: buildRegionSnippet({ service, region: pixels, width, info, caption }) };
  } catch (e) {
    return { problem: (e as Error).message };
  }
}
