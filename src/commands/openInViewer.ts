import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { formatError } from "../core/util/errors.ts";
import { buildViewerUrl, type ResolvedViewer } from "../core/viewer/url-builder.ts";
import { requireActiveSource } from "./activeNote.ts";

export function runOpenInViewer(ctx: PluginContext): void {
  const target = resolveViewer(ctx);
  if (!target) return;
  window.open(target.url, "_blank");
  new Notice(`Opening in ${target.preset.label}…`);
}

export async function runCopyViewerLink(ctx: PluginContext): Promise<void> {
  const target = resolveViewer(ctx);
  if (!target) return;
  await navigator.clipboard.writeText(target.url);
  new Notice("Viewer link copied.");
}

function resolveViewer(ctx: PluginContext): ResolvedViewer | null {
  const active = requireActiveSource(ctx);
  if (!active) return null;
  try {
    return buildViewerUrl({
      kind: ctx.settings.externalViewer,
      customTemplate: ctx.settings.customViewerUrlTemplate,
      manifestUrl: active.url,
    });
  } catch (e) {
    new Notice(formatError(e));
    return null;
  }
}
