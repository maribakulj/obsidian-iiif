import { Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { buildManifestNote } from "../core/note/builder.ts";
import { buildFilename } from "../core/note/filename.ts";
import { pickHeaderThumbnailUrl } from "../core/note/thumbnail-selector.ts";
import { formatError } from "../core/util/errors.ts";
import { ensureFolder, reservePath } from "../vault/files.ts";
import { saveImage } from "../vault/images.ts";
import { archiveManifest, findSourceNote, type LoadedManifest } from "../vault/sources.ts";

export interface ImportOptions {
  /** Used by the collection import to group notes with their index. */
  folder?: string;
  parentCollection?: { url: string; indexNoteStem: string };
}

export interface ImportResult {
  file: TFile;
  /** False when the vault already had a note for this manifest. */
  created: boolean;
}

/** Turn a manifest into a note, unless the vault already has one for it. */
export async function importManifestToVault(
  ctx: PluginContext,
  source: LoadedManifest,
  opts: ImportOptions = {},
): Promise<ImportResult> {
  const { manifest, url, text } = source;
  const { settings } = ctx;
  const { vault } = ctx.app;
  const known = findSourceNote(ctx, url, manifest.id);
  if (known) return { file: known, created: false };

  const folder = await ensureFolder(vault, opts.folder ?? settings.folder);
  const slot = reservePath(vault, folder, buildFilename(settings.filenameTemplate, manifest), ".md");
  try {
    let thumbnail: string | undefined;
    const remote = pickHeaderThumbnailUrl(manifest, settings.thumbnailWidth);
    if (settings.snapshotThumbnails && remote) {
      try {
        const saved = await saveImage(ctx, {
          url: remote,
          stem: `${slot.stem}-thumb`,
          noteFolder: folder,
        });
        thumbnail = saved.relativePath;
      } catch (e) {
        new Notice(`Thumbnail not copied, the note links to the remote one. ${formatError(e)}`);
      }
    }
    const archive = await archiveManifest(ctx, slot.stem, text);
    const content = buildManifestNote(manifest, {
      manifestUrl: url,
      importedAt: new Date(),
      thumbnailWidth: settings.thumbnailWidth,
      insertCanvasTable: settings.insertCanvasTable,
      maxCanvasesInTable: settings.maxCanvasesInTable,
      headerThumbnailOverride: thumbnail,
      archive,
      parentCollection: opts.parentCollection,
    });
    return { file: await vault.create(slot.path, content), created: true };
  } finally {
    slot.release();
  }
}

/** Import from the modal: tell the user what happened and open the note. */
export async function handleImport(ctx: PluginContext, source: LoadedManifest): Promise<void> {
  const { file, created } = await importManifestToVault(ctx, source);
  new Notice(created ? `Imported: ${file.basename}` : `Already in your vault: ${file.basename}`);
  if (ctx.settings.openAfterImport || !created) {
    await ctx.app.workspace.getLeaf(false).openFile(file);
  }
}
