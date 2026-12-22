import type { Editor } from "obsidian";
import type { PluginContext } from "../context.ts";
import { buildCanvasSnippet } from "../core/note/canvas-snippet.ts";
import { buildRegionSnippet, regionUrl } from "../core/note/region-snippet.ts";
import { CanvasBrowserModal } from "../ui/canvas-browser/CanvasBrowserModal.ts";
import { RegionPickerModal } from "../ui/region-picker/RegionPickerModal.ts";
import { InsertTranscriptModal } from "../ui/transcript-modal/InsertTranscriptModal.ts";
import { loadImageInfo } from "../vault/image-info.ts";
import { loadActiveManifest } from "./activeNote.ts";

export async function runInsertRegion(ctx: PluginContext, editor: Editor): Promise<void> {
  const source = await loadActiveManifest(ctx);
  new RegionPickerModal(ctx, source, async (s) => {
    const width = ctx.settings.regionInsertWidth;
    // Ask for the image once: a refusal must show now, not in the note.
    await ctx.http.image(regionUrl(s.service, s.region, width, s.info));
    editor.replaceSelection(
      buildRegionSnippet({ service: s.service, region: s.region, width, info: s.info, caption: s.caption }),
    );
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
