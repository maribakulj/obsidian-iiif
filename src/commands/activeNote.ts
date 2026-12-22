import { Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { formatError } from "../core/util/errors.ts";
import { fragmentOf } from "../vault/fragments.ts";
import { frontmatterOf, loadManifest, type LoadedManifest, textField } from "../vault/sources.ts";

export interface ActiveSource {
  file: TFile;
  fm: Record<string, unknown>;
  url: string;
}

/** The active note, when it describes a manifest. Explains otherwise. */
export function requireActiveSource(ctx: PluginContext): ActiveSource | null {
  const file = ctx.app.workspace.getActiveFile();
  if (!file || file.extension !== "md") {
    new Notice("Open a IIIF note first.");
    return null;
  }
  const fm = frontmatterOf(ctx, file);
  const url = textField(fm, "iiif_manifest");
  if (!url) {
    new Notice("This note has no “iiif_manifest” property.");
    return null;
  }
  return { file, fm, url };
}

/** Manifest of the active note, or null so that the caller asks for one. */
export async function loadActiveManifest(ctx: PluginContext): Promise<LoadedManifest | null> {
  const file = ctx.app.workspace.getActiveFile();
  if (!file) return null;
  const url =
    textField(frontmatterOf(ctx, file), "iiif_manifest") ?? fragmentOf(ctx, file)?.manifest;
  if (!url) return null;
  try {
    return await loadManifest(ctx, url);
  } catch (e) {
    new Notice(`Could not load the manifest of this note. ${formatError(e)}`);
    return null;
  }
}
