import { Notice, TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { stableUuid } from "../core/annotation/build.ts";
import {
  type AnnotationDocument,
  type ParsedAnnotation,
  parseAnnotationDocument,
} from "../core/annotation/parse.ts";
import type { InsertionPoint } from "./insertion.ts";
import { mdInline } from "../core/text/markdown.ts";
import { formatError } from "../core/util/errors.ts";
import { confirm } from "../ui/shared/confirm.ts";
import { createFragment, embedOf, listFragments } from "../vault/fragments.ts";
import { type LoadedManifest, loadManifest } from "../vault/sources.ts";
import { loadActiveManifest } from "./activeNote.ts";
import { placeAnnotation, placedToEmbed } from "./annotationEmbeds.ts";

/** Beyond this, ask first and leave the images on their server. */
const MANY = 20;

/**
 * Insert the annotations of a document at the cursor, as fragments or as
 * plain images according to the settings. What has no known place is
 * written as a quotation with the reason.
 */
export async function runImportAnnotations(
  ctx: PluginContext,
  at: InsertionPoint,
  source: string,
): Promise<void> {
  let progress = new Notice("Reading annotations…", 0);
  try {
    const doc = parseAnnotationDocument(await readSource(ctx, source.trim()));
    const n = doc.annotations.length;
    if (n === 0) {
      new Notice(`No usable annotation in this document.${skippedSummary(doc)}`);
      return;
    }
    const asFragments = ctx.settings.regionsAsFragments;
    if (asFragments && n > MANY) {
      progress.hide();
      const go = await confirm(ctx.app, {
        title: `Import ${n} annotations?`,
        text: `This creates ${n} notes in “${ctx.settings.fragmentFolder}”. The images are not copied: they stay on the server of the institution.`,
        action: `Create ${n} notes`,
      });
      if (!go) return;
      progress = new Notice(`Importing ${n} annotations…`, 0);
    }
    const known = new Map(listFragments(ctx).map((f) => [f.fragment.id, f.file]));
    const manifests = await manifestResolver(ctx);
    const counts = { created: 0, known: 0, quoted: 0 };
    const lines: string[] = [];

    for (const a of doc.annotations) {
      const id = asFragments ? await identify(a, n > 1 ? doc.annotations : []) : "";
      const existing = known.get(id);
      if (existing) {
        counts.known++;
        lines.push(embedOf(ctx, existing, at.path));
        continue;
      }
      const loaded = await manifests(a.manifestId, a.canvasId);
      let problem: string;
      const placed = await placeAnnotation(ctx, a, loaded?.manifest ?? null);
      if ("problem" in placed) problem = placed.problem;
      else if (!asFragments || !loaded) {
        lines.push(placedToEmbed(placed, ctx.settings.regionInsertWidth));
        continue;
      } else {
        try {
          const file = await createFragment(ctx, {
            ...placed,
            source: loaded,
            id,
            transcription: a.transcription,
            localCopy: n > MANY ? false : undefined,
          });
          known.set(id, file);
          counts.created++;
          lines.push(embedOf(ctx, file, at.path));
          continue;
        } catch (e) {
          problem = (e as Error).message;
        }
      }
      counts.quoted++;
      const text = mdInline(a.body || a.transcription || "(no text)");
      lines.push(`> ${text}\n> _Not shown: ${mdInline(problem)}._ ${mdInline(a.canvasId)}`);
    }
    await at.insert(lines.join("\n\n") + "\n");
    const details = [
      counts.known > 0 ? `${counts.known} already in your vault` : "",
      counts.quoted > 0 ? `${counts.quoted} as text only` : "",
    ].filter(Boolean);
    new Notice(
      `Inserted ${n} annotation${n === 1 ? "" : "s"}` +
        (details.length > 0 ? ` (${details.join(", ")}).` : ".") +
        skippedSummary(doc),
    );
  } catch (e) {
    new Notice(`Import failed. ${formatError(e)}`);
  } finally {
    progress.hide();
  }
}

/**
 * Keep the identifier of the annotation when it is a full address, valid
 * everywhere. One that is missing, local to its file ("anno-1") or shared
 * by several targets is replaced by one drawn from the content.
 */
async function identify(a: ParsedAnnotation, all: ParsedAnnotation[]): Promise<string> {
  const shared = all.filter((o) => o.id === a.id).length > 1;
  if (a.id && /^[a-z][a-z0-9+.-]*:\S/i.test(a.id) && !shared) return a.id;
  return stableUuid(JSON.stringify([a.id, a.canvasId, a.region, a.body, a.transcription]));
}

function skippedSummary(doc: AnnotationDocument): string {
  if (doc.skipped.length === 0) return "";
  const reasons = [...new Set(doc.skipped.map((s) => s.reason))].join(", ");
  return ` ${doc.skipped.length} could not be read (${reasons}).`;
}

async function readSource(ctx: PluginContext, source: string): Promise<unknown> {
  if (/^https?:\/\//i.test(source)) return (await ctx.http.json(source)).data;
  const file = ctx.app.vault.getAbstractFileByPath(source);
  if (!(file instanceof TFile)) throw new Error(`no file at “${source}” in this vault`);
  try {
    return JSON.parse(await ctx.app.vault.read(file)) as unknown;
  } catch {
    throw new Error(`“${source}” is not valid JSON`);
  }
}

type ManifestResolver = (id: string | undefined, canvasId: string) => Promise<LoadedManifest | null>;

/**
 * An annotation usually names its manifest. When it does not, the
 * manifest of the active note is used.
 */
async function manifestResolver(ctx: PluginContext): Promise<ManifestResolver> {
  const active = await loadActiveManifest(ctx);
  const failed = new Set<string>();
  return async (id, canvasId) => {
    if (active?.manifest.canvases.some((c) => c.id === canvasId)) return active;
    if (!id || id === active?.url || id === active?.manifest.id) return active;
    if (failed.has(id)) return null;
    try {
      return await loadManifest(ctx, id);
    } catch {
      failed.add(id);
      return null;
    }
  };
}
