import { getLinkpath, Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { type FragmentNote, fragmentOf } from "../vault/fragments.ts";
import { frontmatterOf, textField } from "../vault/sources.ts";

export type Place =
  | ({ kind: "fragment" } & FragmentNote)
  | { kind: "source"; file: TFile; url: string };

/**
 * What a command is about: the active note, or else the fragment or
 * source linked on the line where the cursor is.
 */
export function placeInView(ctx: PluginContext): Place | null {
  const { workspace, metadataCache } = ctx.app;
  const active = workspace.getActiveFile();
  if (!active) return null;
  const here = placeOf(ctx, active);
  if (here) return here;
  const editor = workspace.activeEditor?.editor;
  if (!editor) return null;
  const { line, ch } = editor.getCursor();
  const links = [...editor.getLine(line).matchAll(/\[\[([^\]|]+)[^\]]*\]\]|\]\(<?([^)>]+\.md)[^)]*\)/g)];
  // The link under the cursor first, then the others from the left.
  const under = links.find((m) => m.index <= ch && ch <= m.index + m[0].length);
  for (const m of under ? [under, ...links] : links) {
    const target = getLinkpath(m[1] ?? safeDecode(m[2] ?? ""));
    const file = metadataCache.getFirstLinkpathDest(target, active.path);
    const place = file && placeOf(ctx, file);
    if (place) return place;
  }
  return null;
}

export function requirePlace(ctx: PluginContext): Place | null {
  const place = placeInView(ctx);
  if (!place) new Notice("Open a IIIF note, or put the cursor on a line that links to one.");
  return place;
}

function placeOf(ctx: PluginContext, file: TFile): Place | null {
  const fragment = fragmentOf(ctx, file);
  if (fragment) return { kind: "fragment", file, fragment };
  const url = textField(frontmatterOf(ctx, file), "iiif_manifest");
  return url ? { kind: "source", file, url } : null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
