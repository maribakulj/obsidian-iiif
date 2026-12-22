import { Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { type CanvasDiff, diffCanvases, diffFields, type FieldChange } from "../core/iiif/diff.ts";
import { isoDate } from "../core/note/builder.ts";
import { deriveSourceFields } from "../core/note/source-fields.ts";
import type { IIIFManifest } from "../core/iiif/types.ts";
import { checkFragment, type FragmentCheck } from "../core/fragment/status.ts";
import { formatError } from "../core/util/errors.ts";
import { RefreshSummaryModal } from "../ui/refresh-modal/RefreshSummaryModal.ts";
import {
  archiveManifest,
  type LoadedManifest,
  loadManifest,
  readArchive,
  textField,
} from "../vault/sources.ts";
import { type FragmentNote, listFragments } from "../vault/fragments.ts";
import { writeStatus } from "./checkFragment.ts";
import { requireActiveSource } from "./activeNote.ts";

export interface RefreshReport {
  file: TFile;
  url: string;
  /** Null when no earlier copy exists: canvases cannot be compared. */
  canvases: CanvasDiff | null;
  fields: FieldChange[];
  /** Fragments of this source, with what happened to each. */
  fragments: Array<FragmentNote & { check: FragmentCheck }>;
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
    const old = await readArchive(ctx, textField(fm, "manifest_sha256"));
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
      fragments: await checkFragments(ctx, url, fresh.manifest),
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

async function checkFragments(
  ctx: PluginContext,
  url: string,
  now: IIIFManifest,
): Promise<RefreshReport["fragments"]> {
  const archives = new Map<string | undefined, IIIFManifest | null>();
  const out: RefreshReport["fragments"] = [];
  for (const note of listFragments(ctx)) {
    if (note.fragment.manifest !== url) continue;
    const hash = note.fragment.manifestSha256;
    if (!archives.has(hash)) archives.set(hash, await readArchive(ctx, hash));
    out.push({ ...note, check: checkFragment(note.fragment, now, archives.get(hash) ?? null) });
  }
  return out;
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
  for (const f of report.fragments) await writeStatus(ctx, f, f.check, { imageChecked: false });
  new Notice("Note brought up to date.");
}
