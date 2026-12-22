import type { PluginContext } from "../context.ts";
import { extensionFromUrl, relativize } from "../core/snapshot/paths.ts";
import { ensureFolder, reservePath } from "./files.ts";

export interface SavedImage {
  path: string;
  /** Path to write in a note located in `noteFolder`. */
  relativePath: string;
}

/** Store a remote image in the attachment folder, never over another. */
export async function saveImage(
  ctx: PluginContext,
  args: { url: string; stem: string; noteFolder: string; data?: ArrayBuffer },
): Promise<SavedImage> {
  const data = args.data ?? (await ctx.http.image(args.url));
  const { vault } = ctx.app;
  const folder = await ensureFolder(vault, ctx.settings.snapshotAttachmentFolder);
  const r = reservePath(vault, folder, args.stem, extensionFromUrl(args.url));
  try {
    const file = await vault.createBinary(r.path, data);
    return { path: file.path, relativePath: relativize(file.path, args.noteFolder) };
  } finally {
    r.release();
  }
}
