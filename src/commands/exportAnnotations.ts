import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { buildAnnotationPage, serializeAnnotationPage, stableUuid } from "../core/annotation/build.ts";
import { formatError } from "../core/util/errors.ts";
import { createUnique } from "../vault/files.ts";
import { loadManifest, textField } from "../vault/sources.ts";
import { requireActiveSource } from "./activeNote.ts";
import { embedsToAnnotations } from "./annotationEmbeds.ts";

/** Write the IIIF embeds of the note as `<note>.annotations.json`. */
export async function runExportAnnotations(ctx: PluginContext): Promise<void> {
  const active = requireActiveSource(ctx);
  if (!active) return;
  const { file, fm, url } = active;
  const progress = new Notice("Preparing annotations…", 0);
  try {
    const { manifest } = await loadManifest(ctx, url);
    const content = await ctx.app.vault.read(file);
    const found = await embedsToAnnotations(ctx, content, manifest, url, textField(fm, "iiif_thumbnail"));
    if (found.annotations.length === 0) {
      new Notice(
        found.foreign > 0
          ? `Nothing exported: ${found.foreign} image(s) belong to another manifest.`
          : "This note contains no IIIF image to export.",
      );
      return;
    }
    const page = buildAnnotationPage(await stableUuid(`${url}#${file.path}`), found.annotations);
    const written = await createUnique(
      ctx.app.vault,
      file.parent?.path === "/" ? "" : (file.parent?.path ?? ""),
      `${file.basename}.annotations`,
      ".json",
      serializeAnnotationPage(page),
    );
    const n = found.annotations.length;
    const parts = [`Exported ${n} annotation${n === 1 ? "" : "s"} to ${written.path}.`];
    if (found.foreign) parts.push(`${found.foreign} image(s) from another manifest were left out.`);
    if (found.unverified) parts.push(`${found.unverified} region(s) could not be checked against the image size.`);
    new Notice(parts.join(" "));
  } catch (e) {
    new Notice(`Export failed. ${formatError(e)}`);
  } finally {
    progress.hide();
  }
}
