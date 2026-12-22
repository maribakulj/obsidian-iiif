import { type Editor, Notice, TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { type AnnotationDocument, parseAnnotationDocument } from "../core/annotation/parse.ts";
import type { IIIFManifest } from "../core/iiif/types.ts";
import { mdInline } from "../core/text/markdown.ts";
import { formatError } from "../core/util/errors.ts";
import { loadManifest } from "../vault/sources.ts";
import { loadActiveManifest } from "./activeNote.ts";
import { annotationToEmbed } from "./annotationEmbeds.ts";

/**
 * Insert the annotations of a document at the cursor. What cannot be
 * shown as an image is written as a quotation with the reason.
 */
export async function runImportAnnotations(
  ctx: PluginContext,
  editor: Editor,
  source: string,
): Promise<void> {
  const progress = new Notice("Reading annotations…", 0);
  try {
    const doc = parseAnnotationDocument(await readSource(ctx, source.trim()));
    if (doc.annotations.length === 0) {
      new Notice(`No usable annotation in this document.${skippedSummary(doc)}`);
      return;
    }
    const manifests = await manifestResolver(ctx);
    const lines: string[] = [];
    let quoted = 0;
    for (const a of doc.annotations) {
      const r = await annotationToEmbed(ctx, a, await manifests(a.manifestId, a.canvasId));
      if ("embed" in r) {
        lines.push(r.embed);
        continue;
      }
      quoted++;
      const text = mdInline(a.body || a.transcription || "(no text)");
      lines.push(`> ${text}\n> _Not shown: ${mdInline(r.problem)}._ ${mdInline(a.canvasId)}`);
    }
    editor.replaceSelection(lines.join("\n\n") + "\n");
    const n = doc.annotations.length;
    new Notice(
      `Inserted ${n} annotation${n === 1 ? "" : "s"}` +
        (quoted > 0 ? `, ${quoted} of them as text only.` : ".") +
        skippedSummary(doc),
    );
  } catch (e) {
    new Notice(`Import failed. ${formatError(e)}`);
  } finally {
    progress.hide();
  }
}

export function skippedSummary(doc: AnnotationDocument): string {
  if (doc.skipped.length === 0) return "";
  const reasons = [...new Set(doc.skipped.map((s) => s.reason))].join(", ");
  return ` ${doc.skipped.length} could not be read (${reasons}).`;
}

export async function readSource(ctx: PluginContext, source: string): Promise<unknown> {
  if (/^https?:\/\//i.test(source)) return (await ctx.http.json(source)).data;
  const file = ctx.app.vault.getAbstractFileByPath(source);
  if (!(file instanceof TFile)) throw new Error(`no file at “${source}” in this vault`);
  try {
    return JSON.parse(await ctx.app.vault.read(file)) as unknown;
  } catch {
    throw new Error(`“${source}” is not valid JSON`);
  }
}

type ManifestResolver = (
  id: string | undefined,
  canvasId: string,
) => Promise<IIIFManifest | null>;

/**
 * An annotation usually names its manifest. When it does not, the
 * manifest of the active note is used if it contains the canvas.
 */
async function manifestResolver(ctx: PluginContext): Promise<ManifestResolver> {
  const active = await loadActiveManifest(ctx);
  const failed = new Set<string>();
  return async (id, canvasId) => {
    if (active?.manifest.canvases.some((c) => c.id === canvasId)) return active.manifest;
    if (!id || id === active?.url || id === active?.manifest.id) return active?.manifest ?? null;
    if (failed.has(id)) return null;
    try {
      return (await loadManifest(ctx, id)).manifest;
    } catch {
      failed.add(id);
      return null;
    }
  };
}
