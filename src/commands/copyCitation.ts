import { Notice } from "obsidian";
import type { PluginContext } from "../context.ts";
import { buildCitation } from "../core/fragment/citation.ts";
import { describeFragmentSource, describeSource } from "../vault/fragments.ts";
import { frontmatterOf, textField } from "../vault/sources.ts";
import { requirePlace } from "./place.ts";

export async function runCopyCitation(ctx: PluginContext): Promise<void> {
  const place = requirePlace(ctx);
  if (!place) return;
  let citation: string;
  if (place.kind === "fragment") {
    const f = place.fragment;
    citation = buildCitation({
      ...describeFragmentSource(ctx, place),
      manifest: f.manifest,
      canvasLabel: f.canvasLabel,
      detail: f.region !== null,
      retrieved: f.retrieved,
    });
  } else {
    const fm = frontmatterOf(ctx, place.file);
    citation = buildCitation({
      ...describeSource(fm),
      manifest: place.url,
      retrieved: textField(fm, "refreshed") ?? textField(fm, "imported"),
    });
  }
  await navigator.clipboard.writeText(citation);
  new Notice(`Copied: ${citation}`);
}
