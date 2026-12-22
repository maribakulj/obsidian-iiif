import type { TFile } from "obsidian";
import { importManifestToVault } from "../commands/importManifest.ts";
import type { PluginContext } from "../context.ts";
import type { SourceDescription } from "../core/fragment/citation.ts";
import { buildFragmentNote } from "../core/fragment/note.ts";
import { FRAGMENT_TYPE, readFragment } from "../core/fragment/properties.ts";
import type { Fragment } from "../core/fragment/types.ts";
import { comparableService } from "../core/annotation/extract.ts";
import type { ImageInfo } from "../core/iiif/image-info.ts";
import type { IIIFCanvas, Rect } from "../core/iiif/types.ts";
import { isoDate } from "../core/note/builder.ts";
import { canvasImageUrl } from "../core/note/canvas-snippet.ts";
import { sanitize, truncateBytes } from "../core/note/filename.ts";
import { regionUrl } from "../core/note/region-snippet.ts";
import { deriveSourceFields } from "../core/note/source-fields.ts";
import { mdPath, mdUrl } from "../core/text/markdown.ts";
import { ensureFolder, reservePath } from "./files.ts";
import { saveImage } from "./images.ts";
import {
  archiveManifest,
  findSourceNote,
  frontmatterOf,
  type LoadedManifest,
  textField,
} from "./sources.ts";

export interface FragmentNote {
  file: TFile;
  fragment: Fragment;
}

export function fragmentOf(ctx: PluginContext, file: TFile): Fragment | null {
  return readFragment(frontmatterOf(ctx, file));
}

export function listFragments(ctx: PluginContext): FragmentNote[] {
  const out: FragmentNote[] = [];
  for (const file of ctx.app.vault.getMarkdownFiles()) {
    const fm = frontmatterOf(ctx, file);
    if (fm["type"] !== FRAGMENT_TYPE) continue;
    const fragment = readFragment(fm);
    if (fragment) out.push({ file, fragment });
  }
  return out;
}

export function describeSource(fm: Record<string, unknown>): SourceDescription {
  return {
    title: textField(fm, "title"),
    provider: textField(fm, "provider"),
    repository: textField(fm, "repository"),
    shelfmark: textField(fm, "shelfmark"),
    rights: textField(fm, "rights"),
    homepage: textField(fm, "homepage"),
    attribution: textField(fm, "attribution"),
  };
}

/**
 * The source note speaks first, because that is where the researcher
 * corrects things. The copy kept in the fragment is the fallback.
 */
export function describeFragmentSource(ctx: PluginContext, note: FragmentNote): SourceDescription {
  const own = frontmatterOf(ctx, note.file);
  const link = textField(own, "source")?.replace(/^\[\[|\]\]$/g, "").split(/[|#]/)[0];
  const file =
    (link && ctx.app.metadataCache.getFirstLinkpathDest(link, note.file.path)) ||
    findSourceNote(ctx, note.fragment.manifest);
  const copy = { ...describeSource(own), title: textField(own, "source_title") };
  if (!file) return copy;
  const current = describeSource(frontmatterOf(ctx, file));
  return {
    title: current.title ?? copy.title,
    provider: current.provider ?? copy.provider,
    repository: current.repository ?? copy.repository,
    shelfmark: current.shelfmark ?? copy.shelfmark,
    rights: current.rights ?? copy.rights,
    homepage: current.homepage ?? copy.homepage,
    attribution: current.attribution ?? copy.attribution,
  };
}

export interface NewFragment {
  source: LoadedManifest;
  canvas: IIIFCanvas;
  /** Canvas coordinates; null = the whole canvas. */
  region: Rect | null;
  service?: string;
  info?: ImageInfo;
  /** Native pixels. */
  imageRegion?: Rect;
  caption: string;
  transcription?: string;
  /** Identifier to keep, for a fragment that comes from elsewhere. */
  id?: string;
  /** Overrides the setting, for large imports. */
  localCopy?: boolean;
}

/**
 * Write the note of a fragment, and that of its source when it has none.
 * The image is requested first, so a refusal leaves nothing behind.
 */
export async function createFragment(ctx: PluginContext, input: NewFragment): Promise<TFile> {
  const { canvas, service, info, imageRegion, source } = input;
  const { settings } = ctx;
  const { vault } = ctx.app;
  const width = settings.regionInsertWidth;
  const url =
    service && imageRegion
      ? regionUrl(service, imageRegion, width, info)
      : canvasImageUrl(canvas, { width, info });
  if (!url) throw new Error(`“${canvas.label}” has no image that can be displayed`);
  const localCopy = input.localCopy ?? settings.snapshotFragments;
  const data = localCopy ? await ctx.http.image(url) : undefined;

  const { file: sourceFile } = await importManifestToVault(ctx, source);
  const archive = await archiveManifest(ctx, sourceFile.basename, source.text);
  // The note may be too recent to be indexed: the manifest says the same.
  const indexed = describeSource(frontmatterOf(ctx, sourceFile));
  const description = indexed.title
    ? indexed
    : describeSource(deriveSourceFields(source.manifest, settings.thumbnailWidth));

  const folder = await ensureFolder(vault, settings.fragmentFolder);
  const name = sanitize(truncateBytes(input.caption.replace(/\s+/g, " "), 100));
  const stem = name || sanitize(`${sourceFile.basename}, ${canvas.label}`) || "Fragment";
  const slot = reservePath(vault, folder, stem, ".md");
  try {
    const image = data ? await saveImage(ctx, { url, stem: slot.stem, noteFolder: folder, data }) : null;
    const fragment: Fragment = {
      id: input.id ?? `urn:uuid:${crypto.randomUUID()}`,
      // The address in the source note, so that both always agree.
      manifest: textField(frontmatterOf(ctx, sourceFile), "iiif_manifest") ?? source.url,
      canvas: canvas.id,
      canvasLabel: canvas.label,
      region: input.region,
      imageService: service,
      imageRegion,
      imageSize: info ? { w: info.width, h: info.height } : undefined,
      caption: input.caption,
      transcription: input.transcription,
      retrieved: isoDate(new Date()),
      manifestSha256: archive.sha256,
    };
    const content = buildFragmentNote(fragment, {
      sourceLink: ctx.app.metadataCache.fileToLinktext(sourceFile, slot.path, true),
      source: description,
      imageTarget: image ? mdPath(image.relativePath) : mdUrl(url),
      imageProperty: image ? `[[${image.path}]]` : url,
    });
    return await vault.create(slot.path, content);
  } finally {
    slot.release();
  }
}

export interface SamePlace {
  canvas: { id: string };
  service: string;
  /** Native pixels. */
  region: Rect;
  /** What the user wrote, as opposed to what was filled in. */
  typed: { caption?: string; transcription?: string };
}

/**
 * Fragments already made of exactly the same place in the same image.
 * One is reused unless the user wrote something it does not say:
 * several readings of one detail may coexist, and no text is dropped.
 */
export function findSamePlace(
  ctx: PluginContext,
  p: SamePlace,
): { same: TFile | null; reuse: TFile | null } {
  const { caption, transcription } = p.typed;
  const found = listFragments(ctx).filter(
    ({ fragment: f }) =>
      f.canvas === p.canvas.id &&
      f.imageRegion !== undefined &&
      keyOf(f.imageRegion) === keyOf(p.region) &&
      comparableService(f.imageService ?? "") === comparableService(p.service),
  );
  const reuse = found.find(
    ({ fragment: f }) =>
      (!caption || caption === f.caption) && (!transcription || transcription === f.transcription),
  );
  return { same: found[0]?.file ?? null, reuse: reuse?.file ?? null };
}

function keyOf(r: Rect): string {
  return [r.x, r.y, r.w, r.h].join();
}

/** `![[note]]`, written the way the user configured links. */
export function embedOf(ctx: PluginContext, file: TFile, from: string): string {
  return `!${ctx.app.fileManager.generateMarkdownLink(file, from)}`;
}
