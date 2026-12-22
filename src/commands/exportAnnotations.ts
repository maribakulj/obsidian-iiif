import { type CachedMetadata, getLinkpath, Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import {
  type AnnotationInput,
  buildAnnotationPage,
  serializeAnnotationPage,
  stableUuid,
} from "../core/annotation/build.ts";
import { findCanvasByService } from "../core/annotation/extract.ts";
import type { IIIFManifest } from "../core/iiif/types.ts";
import { formatError } from "../core/util/errors.ts";
import { createUnique } from "../vault/files.ts";
import { type FragmentNote, fragmentOf, listFragments } from "../vault/fragments.ts";
import { frontmatterOf, listSourceNotes, loadManifest, readArchive, textField } from "../vault/sources.ts";
import { embedsToAnnotations, type ServiceLookup } from "./annotationEmbeds.ts";

/**
 * Write `<note>.annotations.json`: the fragments the note is about, or
 * links to, and its plain IIIF images. They may come from any number of
 * manifests.
 */
export async function runExportAnnotations(ctx: PluginContext): Promise<void> {
  const file = ctx.app.workspace.getActiveFile();
  if (file?.extension !== "md") {
    new Notice("Open a note first.");
    return;
  }
  const progress = new Notice("Preparing annotations…", 0);
  try {
    const fragments = fragmentsOfNote(ctx, file).map(toAnnotation);
    const plain = fragmentOf(ctx, file)
      ? { annotations: [], foreign: 0, unverified: 0 }
      : await embedsToAnnotations(
          ctx,
          await ctx.app.vault.read(file),
          serviceLookup(ctx, file),
          textField(frontmatterOf(ctx, file), "iiif_thumbnail"),
        );
    const all = [...fragments, ...plain.annotations];
    if (all.length === 0) {
      new Notice(
        plain.foreign > 0
          ? `Nothing exported: the ${plain.foreign} image(s) of this note belong to no manifest in your vault.`
          : plain.unverified > 0
            ? `Nothing exported: the ${plain.unverified} region(s) of this note could not be placed on their page.`
            : "This note contains no fragment and no IIIF image to export.",
      );
      return;
    }
    const page = buildAnnotationPage(await stableUuid(`page#${file.path}`), all);
    const written = await createUnique(
      ctx.app.vault,
      file.parent?.path === "/" ? "" : (file.parent?.path ?? ""),
      `${file.basename}.annotations`,
      ".json",
      serializeAnnotationPage(page),
    );
    const parts = [`Exported ${all.length} annotation${all.length === 1 ? "" : "s"} to ${written.path}.`];
    if (plain.foreign) parts.push(`${plain.foreign} image(s) belonging to no manifest in your vault were left out.`);
    if (plain.unverified) parts.push(`${plain.unverified} region(s) were left out: their image could not be measured, or they lie outside it.`);
    new Notice(parts.join(" "));
  } catch (e) {
    new Notice(`Export failed. ${formatError(e)}`);
  } finally {
    progress.hide();
  }
}

/** The note itself, all fragments of a source, or those it links to. */
function fragmentsOfNote(ctx: PluginContext, file: TFile): FragmentNote[] {
  const own = fragmentOf(ctx, file);
  if (own) return [{ file, fragment: own }];
  const url = textField(frontmatterOf(ctx, file), "iiif_manifest");
  const found = new Map<string, FragmentNote>();
  if (url) {
    for (const n of listFragments(ctx)) if (n.fragment.manifest === url) found.set(n.file.path, n);
  }
  const { metadataCache } = ctx.app;
  const cache: CachedMetadata | null = metadataCache.getFileCache(file);
  for (const { link } of [...(cache?.embeds ?? []), ...(cache?.links ?? [])]) {
    const target = metadataCache.getFirstLinkpathDest(getLinkpath(link), file.path);
    const fragment = target && fragmentOf(ctx, target);
    if (fragment) found.set(target.path, { file: target, fragment });
  }
  return [...found.values()];
}

function toAnnotation({ fragment: f }: FragmentNote): AnnotationInput {
  return {
    id: f.id,
    manifestUrl: f.manifest,
    canvasId: f.canvas,
    imageService: f.imageService,
    region: f.region,
    comment: f.caption || undefined,
    transcription: f.transcription,
    created: f.retrieved || undefined,
  };
}

/** The manifest of the note first, then the copies kept in the vault. */
function serviceLookup(ctx: PluginContext, file: TFile): ServiceLookup {
  type Known = { manifest: IIIFManifest; url: string };
  const own = textField(frontmatterOf(ctx, file), "iiif_manifest");
  const others = listSourceNotes(ctx).filter((s) => s.url !== own);
  const loaded: Known[] = [];
  let ownPending = own;
  return async (service) => {
    if (ownPending) {
      const url = ownPending;
      ownPending = undefined;
      loaded.push({ manifest: (await loadManifest(ctx, url)).manifest, url });
    }
    for (;;) {
      const known = loaded.find((k) => findCanvasByService(k.manifest, service));
      if (known) return known;
      const next = others.shift();
      if (!next) return null;
      const hash = textField(frontmatterOf(ctx, next.file), "manifest_sha256");
      const manifest = await readArchive(ctx, hash);
      if (manifest) loaded.push({ manifest, url: next.url });
    }
  };
}
