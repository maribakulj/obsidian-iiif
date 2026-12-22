import { Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { type CanvasDiff, diffCanvases, diffFields, type FieldChange } from "../core/iiif/diff.ts";
import { isoDate } from "../core/note/builder.ts";
import { deriveSourceFields } from "../core/note/source-fields.ts";
import { formatError } from "../core/util/errors.ts";
import { RefreshSummaryModal } from "../ui/refresh-modal/RefreshSummaryModal.ts";
import {
  archiveManifest,
  type LoadedManifest,
  loadManifest,
  readArchivedManifest,
} from "../vault/sources.ts";
import { requireActiveSource } from "./activeNote.ts";

export interface RefreshReport {
  file: TFile;
  url: string;
  /** Null when no earlier copy exists: canvases cannot be compared. */
  canvases: CanvasDiff | null;
  fields: FieldChange[];
}

/**
 * Compare the note with the manifest as it is today. The window shows
 * the differences; nothing is written unless the user applies them, and
 * values corrected by the researcher are kept unless they say otherwise.
 */
export async function runRefreshManifest(ctx: PluginContext): Promise<void> {
  const active = requireActiveSource(ctx);
  if (!active) return;
  const { file, fm, url } = active;
  const progress = new Notice("Fetching manifest…", 0);
  let fresh: LoadedManifest;
  let report: RefreshReport;
  try {
    fresh = await loadManifest(ctx, url, { fresh: true });
    const old = await readArchivedManifest(ctx, fm);
    const width = ctx.settings.thumbnailWidth;
    report = {
      file,
      url,
      canvases: old ? diffCanvases(old, fresh.manifest) : null,
      fields: diffFields(
        old ? deriveSourceFields(old, width) : null,
        fm,
        deriveSourceFields(fresh.manifest, width),
      ),
    };
  } catch (e) {
    new Notice(`Refresh failed. ${formatError(e)}`);
    return;
  } finally {
    progress.hide();
  }
  new RefreshSummaryModal(ctx.app, report, (accepted) =>
    applyRefresh(ctx, report, fresh, accepted),
  ).open();
}

async function applyRefresh(
  ctx: PluginContext,
  report: RefreshReport,
  fresh: LoadedManifest,
  accepted: FieldChange[],
): Promise<void> {
  const { file } = report;
  const archive = await archiveManifest(ctx, file.basename, fresh.text);
  const values = deriveSourceFields(fresh.manifest, ctx.settings.thumbnailWidth);
  await ctx.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    for (const { field } of accepted) fm[field] = values[field];
    fm.iiif_id = fresh.manifest.id;
    fm.refreshed = isoDate(new Date());
    fm.manifest_sha256 = archive.sha256;
    fm.manifest_copy = `[[${archive.path}]]`;
  });
  new Notice("Note brought up to date.");
}
