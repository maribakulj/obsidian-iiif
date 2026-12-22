import { type Editor, Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { mdQuote } from "../core/text/markdown.ts";
import { imageToCanvas } from "../core/iiif/canvas-geometry.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet, regionUrl } from "../core/note/region-snippet.ts";
import { CanvasBrowserModal } from "../ui/canvas-browser/CanvasBrowserModal.ts";
import { RegionPickerModal } from "../ui/region-picker/RegionPickerModal.ts";
import { InsertTranscriptModal } from "../ui/transcript-modal/InsertTranscriptModal.ts";
import { createFragment, embedOf, findSamePlace } from "../vault/fragments.ts";
import { loadImageInfo } from "../vault/image-info.ts";
import { loadActiveManifest } from "./activeNote.ts";

export async function runInsertRegion(ctx: PluginContext, editor: Editor): Promise<void> {
  const source = await loadActiveManifest(ctx);
  new RegionPickerModal(ctx, source, async (s) => {
    const width = ctx.settings.regionInsertWidth;
    if (s.asFragment) {
      const known = findSamePlace(ctx, s.canvas.id, s.region);
      if (known) new Notice(`You already have a note for this region: ${known.basename}. It was inserted.`);
      const file =
        known ??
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
      editor.replaceSelection(embedOf(ctx, file));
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
    editor.replaceSelection(s.transcription ? `${image}\n\n${mdQuote(s.transcription)}\n` : image);
  }).open();
}

export async function runInsertCanvas(ctx: PluginContext, editor: Editor): Promise<void> {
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
    editor.replaceSelection(snippets.join("\n\n") + "\n");
  }).open();
}

export async function runInsertTranscript(ctx: PluginContext, editor: Editor): Promise<void> {
  const source = await loadActiveManifest(ctx);
  new InsertTranscriptModal(ctx, source, (text) => editor.replaceSelection(text)).open();
}
