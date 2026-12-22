import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import type { InsertionPoint } from "./insertion.ts";
import { mdQuote } from "../core/text/markdown.ts";
import { imageToCanvas } from "../core/iiif/canvas-geometry.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet, regionUrl } from "../core/note/region-snippet.ts";
import { CanvasBrowserModal } from "../ui/canvas-browser/CanvasBrowserModal.ts";
import { RegionPickerModal, type RegionSelection } from "../ui/region-picker/RegionPickerModal.ts";
import { InsertTranscriptModal } from "../ui/transcript-modal/InsertTranscriptModal.ts";
import { createFragment, embedOf, findSamePlace } from "../vault/fragments.ts";
import { loadImageInfo } from "../vault/image-info.ts";
import { loadActiveManifest } from "./activeNote.ts";

/** @param shared address received from another app, instead of the active note */
export async function runInsertRegion(
  ctx: PluginContext,
  at: InsertionPoint,
  shared?: string,
): Promise<void> {
  const source = shared === undefined ? await loadActiveManifest(ctx) : null;
  const onInsert = async (s: RegionSelection): Promise<void> => {
    const width = ctx.settings.regionInsertWidth;
    if (s.asFragment) {
      const { same, reuse } = findSamePlace(ctx, s);
      if (reuse) new Notice(`You already have a note for this region: ${reuse.basename}. It was inserted.`);
      else if (same) new Notice(`“${same.basename}” shows the same region. Your text went into a new note.`);
      const file =
        reuse ??
        (await createFragment(ctx, {
          source: s.source,
          canvas: s.canvas,
          region: imageToCanvas(s.region, s.geometry),
          service: s.service,
          info: s.info,
          imageRegion: s.region,
          caption: s.caption,
          transcription: s.transcription,
        }));
      if (at.nowhere) {
        await ctx.app.workspace.getLeaf(false).openFile(file);
        new Notice("No note was open, so here is the note of this detail. Embed it wherever you need it.");
      } else await at.insert(embedOf(ctx, file, at.path));
      return;
    }
    // Ask for the image once: a refusal must show now, not in the note.
    await ctx.http.image(regionUrl(s.service, s.region, width, s.info));
    const image = buildRegionSnippet({
      service: s.service,
      region: s.region,
      width,
      info: s.info,
      caption: s.caption,
    });
    await at.insert(s.transcription ? `${image}\n\n${mdQuote(s.transcription)}\n` : image);
  };
  new RegionPickerModal(ctx, source, onInsert, shared).open();
}

export async function runInsertCanvas(ctx: PluginContext, at: InsertionPoint): Promise<void> {
  const source = await loadActiveManifest(ctx);
  new CanvasBrowserModal(ctx, source, async (canvases) => {
    const width = ctx.settings.regionInsertWidth;
    const snippets = await Promise.all(
      canvases.map(async (canvas) => {
        const service = canvas.imageService?.id;
        // Without `info.json` the declared canvas size is the next best limit.
        const info = service ? await loadImageInfo(ctx, service).catch(() => undefined) : undefined;
        return buildCanvasSnippet(canvas, { width, info });
      }),
    );
    await at.insert(snippets.join("\n\n") + "\n");
  }).open();
}

export async function runInsertTranscript(ctx: PluginContext, at: InsertionPoint): Promise<void> {
  const source = await loadActiveManifest(ctx);
  new InsertTranscriptModal(ctx, source, (text) => at.insert(text)).open();
}
