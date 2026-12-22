import type { TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import type { IIIFCollection, IIIFCollectionEntry } from "../core/iiif/types.ts";
import {
  buildCollectionIndexNote,
  type CollectionImportReport,
} from "../core/note/collection-builder.ts";
import { sanitize } from "../core/note/filename.ts";
import { formatError } from "../core/util/errors.ts";
import { mapLimit } from "../core/util/map-limit.ts";
import { ensureFolder, reservePath } from "../vault/files.ts";
import { loadManifest } from "../vault/sources.ts";
import { importManifestToVault } from "./importManifest.ts";

const CONCURRENCY = 3;

export interface CollectionImportResult {
  reports: CollectionImportReport[];
  indexFile: TFile;
}

/**
 * Import every manifest of a collection into its own folder, then write
 * an index note. Sub-collections are listed, not followed. When `signal`
 * aborts, what was imported stays and the index says what is missing.
 */
export async function importCollection(
  ctx: PluginContext,
  collection: IIIFCollection,
  collectionUrl: string,
  opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<CollectionImportResult> {
  const { vault } = ctx.app;
  const stem = sanitize(collection.label) || "IIIF collection";
  const root = await ensureFolder(vault, ctx.settings.folder);
  const folder = await ensureFolder(vault, root ? `${root}/${stem}` : stem);
  // Reserved first: a manifest may well have the title of the collection.
  const index = reservePath(vault, folder, stem, ".md");
  try {
    const indexNoteStem = index.path.replace(/\.md$/, "");
    const reports = await mapLimit(
      collection.items,
      CONCURRENCY,
      (entry) => importEntry(ctx, entry, folder, { url: collectionUrl, indexNoteStem }, opts.signal),
      opts.onProgress,
    );
    const content = buildCollectionIndexNote(collection, {
      collectionUrl,
      importedAt: new Date(),
      reports,
    });
    return { reports, indexFile: await vault.create(index.path, content) };
  } finally {
    index.release();
  }
}

async function importEntry(
  ctx: PluginContext,
  entry: IIIFCollectionEntry,
  folder: string,
  parentCollection: { url: string; indexNoteStem: string },
  signal?: AbortSignal,
): Promise<CollectionImportReport> {
  if (entry.type !== "Manifest") return { entry, status: "skipped" };
  if (signal?.aborted) return { entry, status: "cancelled" };
  try {
    const source = await loadManifest(ctx, entry.id, { signal });
    const { file, created } = await importManifestToVault(ctx, source, { folder, parentCollection });
    return {
      entry,
      status: created ? "imported" : "existing",
      notePath: file.path.replace(/\.md$/, ""),
    };
  } catch (e) {
    if (signal?.aborted) return { entry, status: "cancelled" };
    return { entry, status: "failed", errorMessage: formatError(e) };
  }
}
