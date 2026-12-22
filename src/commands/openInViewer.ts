import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { buildViewerUrl, type ResolvedViewer } from "../core/viewer/url-builder.ts";
import { loadManifest } from "../vault/sources.ts";
import { requirePlace } from "./place.ts";

export async function runOpenInViewer(ctx: PluginContext): Promise<void> {
  const target = await resolveViewer(ctx);
  if (!target) return;
  window.open(target.url, "_blank");
  new Notice(
    target.exact
      ? `Opening in ${target.preset.label}…`
      : `Opening the object in ${target.preset.label}, which cannot be sent to a precise page.`,
  );
}

export async function runCopyViewerLink(ctx: PluginContext): Promise<void> {
  const target = await resolveViewer(ctx);
  if (!target) return;
  await navigator.clipboard.writeText(target.url);
  new Notice(target.exact ? "Viewer link copied." : "Link to the object copied, without the page.");
}

async function resolveViewer(ctx: PluginContext): Promise<ResolvedViewer | null> {
  const place = requirePlace(ctx);
  if (!place) return null;
  const { externalViewer: kind, customViewerUrlTemplate: customTemplate } = ctx.settings;
  if (place.kind === "source") {
    return buildViewerUrl({ kind, customTemplate, manifestUrl: place.url });
  }
  const { manifest: manifestUrl, canvas: canvasId, region } = place.fragment;
  const target = { manifestUrl, canvasId, region };
  const byRank = kind === "universal" || (kind === "custom" && customTemplate.includes("{index}"));
  const index = byRank ? await rankOf(ctx, manifestUrl, canvasId) : undefined;
  return buildViewerUrl({ kind, customTemplate, manifestUrl, place: { ...target, index } });
}

async function rankOf(ctx: PluginContext, url: string, canvasId: string): Promise<number | undefined> {
  const { manifest } = await loadManifest(ctx, url);
  const i = manifest.canvases.findIndex((c) => c.id === canvasId);
  return i >= 0 ? i : undefined;
}
