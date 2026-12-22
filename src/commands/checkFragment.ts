import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { checkFragment, type FragmentCheck } from "../core/fragment/status.ts";
import type { ImageInfo } from "../core/iiif/image-info.ts";
import { isoDate } from "../core/note/builder.ts";
import { loadImageInfo } from "../vault/image-info.ts";
import type { FragmentNote } from "../vault/fragments.ts";
import { loadManifest, readArchive } from "../vault/sources.ts";
import { requirePlace } from "./place.ts";

/** Ask the institution whether a fragment still shows what it showed. */
export async function runCheckFragment(ctx: PluginContext): Promise<void> {
  const place = requirePlace(ctx);
  if (!place) return;
  if (place.kind !== "fragment") {
    new Notice("This note is not a fragment. Use “Refresh this note from the institution” instead.");
    return;
  }
  const { fragment } = place;
  const progress = new Notice("Checking the source…", 0);
  try {
    const { manifest } = await loadManifest(ctx, fragment.manifest, { fresh: true });
    let info: ImageInfo | undefined;
    let unmeasured = false;
    if (fragment.imageService) {
      try {
        info = await loadImageInfo(ctx, fragment.imageService, { fresh: true });
      } catch {
        unmeasured = true;
      }
    }
    const result = checkFragment(fragment, manifest, await readArchive(ctx, fragment.manifestSha256), info);
    await writeStatus(ctx, place, result, { imageChecked: !unmeasured });
    new Notice(
      result.reason
        ? `${result.reason}.`
        : unmeasured
          ? "The page is still there, but the image server did not answer."
          : "The source has not changed.",
    );
  } finally {
    progress.hide();
  }
}

export async function writeStatus(
  ctx: PluginContext,
  note: FragmentNote,
  check: FragmentCheck,
  opts: { imageChecked: boolean } = { imageChecked: true },
): Promise<void> {
  await ctx.app.fileManager.processFrontMatter(note.file, (fm: Record<string, unknown>) => {
    // Without a look at the image, an earlier warning about it stands.
    if (!opts.imageChecked && check.status === "unchanged" && fm.upstream_status === "changed") return;
    fm.upstream_status = check.status;
    fm.checked = isoDate(new Date());
  });
}
