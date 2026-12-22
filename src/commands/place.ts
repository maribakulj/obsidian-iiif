import { getLinkpath, MarkdownView, Notice, type TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { type FragmentNote, fragmentOf } from "../vault/fragments.ts";
import { frontmatterOf, textField } from "../vault/sources.ts";

export type Place =
  | ({ kind: "fragment" } & FragmentNote)
  | { kind: "source"; file: TFile; url: string };

/**
 * What a command is about: the fragment or source linked under the
 * cursor, else a fragment linked on that line, else the active note.
 */
export function placeInView(ctx: PluginContext): Place | null {
  const { workspace } = ctx.app;
  const active = workspace.getActiveFile();
  if (!active) return null;
  const { under, others } = linksAtCursor(ctx, active);
  if (under) return under;
  const here = placeOf(ctx, active);
  if (here?.kind === "fragment") return here;
  return others.find((p) => p.kind === "fragment") ?? here ?? others[0] ?? null;
}

const LINK = /\[\[([^\]|]+)[^\]]*\]\]|\]\(<?([^)>]+\.md)[^)]*\)/g;

function linksAtCursor(ctx: PluginContext, active: TFile): { under?: Place; others: Place[] } {
  const { workspace, metadataCache } = ctx.app;
  const editor = workspace.activeEditor?.editor;
  // In reading view the cursor is wherever it was left, out of sight.
  const reading = workspace.getActiveViewOfType(MarkdownView)?.getMode() === "preview";
  if (!editor || reading) return { others: [] };
  const { line, ch } = editor.getCursor();
  const others: Place[] = [];
  let under: Place | undefined;
  for (const m of editor.getLine(line).matchAll(LINK)) {
    // In a table the bar before the size is escaped: `[[note\\|200]]`.
    const target = getLinkpath(m[1]?.replace(/\\$/, "") ?? safeDecode(m[2] ?? ""));
    const file = metadataCache.getFirstLinkpathDest(target, active.path);
    const place = file && placeOf(ctx, file);
    if (!place) continue;
    others.push(place);
    if (m.index <= ch && ch <= m.index + m[0].length) under ??= place;
  }
  return { under, others };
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
