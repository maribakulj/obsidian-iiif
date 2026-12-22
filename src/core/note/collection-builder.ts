import type { IIIFCollection, IIIFCollectionEntry } from "../iiif/types.ts";
import { mdBlock, mdInline, mdLink, mdUrl } from "../text/markdown.ts";
import { isoDate } from "./builder.ts";
import { serializeFrontmatter } from "./frontmatter.ts";

export type CollectionEntryStatus = "imported" | "existing" | "failed" | "skipped" | "cancelled";

export interface CollectionImportReport {
  entry: IIIFCollectionEntry;
  /** `existing` = already in the vault; `skipped` = sub-collection. */
  status: CollectionEntryStatus;
  /** Path of the note without extension, for linking. */
  notePath?: string;
  errorMessage?: string;
}

export interface BuildIndexNoteOptions {
  collectionUrl: string;
  importedAt: Date;
  reports: CollectionImportReport[];
}

/** Properties of the index that change from one run to the next. */
export function indexCounts(reports: CollectionImportReport[]): Record<string, number> {
  const count = (...s: CollectionEntryStatus[]): number =>
    reports.filter((r) => s.includes(r.status)).length;
  return {
    item_count: reports.length,
    imported_ok: count("imported", "existing"),
    imported_failed: count("failed", "cancelled"),
    sub_collections: count("skipped"),
  };
}

/** Note at the top of a collection folder: every item and its outcome. */
export function buildCollectionIndexNote(
  collection: IIIFCollection,
  opts: BuildIndexNoteOptions,
): string {
  const count = (s: CollectionEntryStatus): number =>
    opts.reports.filter((r) => r.status === s).length;
  const counts: Array<[number, string]> = [
    [count("imported"), "imported"],
    [count("existing"), "already in the vault"],
    [count("failed"), "failed"],
    [count("cancelled"), "not imported (cancelled)"],
    [count("skipped"), "sub-collections"],
  ];

  const frontmatter = serializeFrontmatter({
    iiif_collection: opts.collectionUrl,
    iiif_version: collection.version,
    title: collection.label.replace(/\s+/g, " "),
    imported: isoDate(opts.importedAt),
    ...indexCounts(opts.reports),
    tags: ["iiif", "iiif-collection"],
  });

  const sections = [
    `# ${mdInline(collection.label)}`,
    `> ${[
      `${collection.items.length} item${collection.items.length === 1 ? "" : "s"}`,
      ...counts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`),
    ].join(" · ")}`,
  ];
  if (collection.summary) sections.push("## Description", mdBlock(collection.summary));

  const manifests = opts.reports.filter((r) => r.entry.type === "Manifest");
  if (manifests.length > 0) sections.push(MANIFESTS, renderManifestTable(manifests));

  const subs = opts.reports.filter((r) => r.entry.type === "Collection");
  if (subs.length > 0) {
    sections.push(
      SUB_COLLECTIONS,
      SUBS_NOTE,
      subs.map(renderSub).join("\n"),
    );
  }
  return `---\n${frontmatter.trimEnd()}\n---\n\n${sections.join("\n\n")}\n`;
}

/** The count line exactly as written below, not a quotation of the user. */
const SUMMARY =
  /^> \d+ items?(?: · \d+ (?:imported|already in the vault|failed|not imported \(cancelled\)|sub-collections))+[ \t]*$/m;

/**
 * Complete an index after another run. Rows that were missing something
 * are filled in and new items are added; everything else, the columns and
 * remarks of the user included, stays as it is.
 */
export function updateIndexBody(old: string, fresh: string, reports: CollectionImportReport[]): string {
  const lines = old.split("\n").map((line) => {
    const r = line.trimStart().startsWith("|") && reports.find((x) => line.includes(manifestLink(x)));
    return r ? fillRow(line, r) : line;
  });
  let text = lines.join("\n");
  const missing = (r: CollectionImportReport): boolean =>
    !text.includes(`](${mdUrl(r.entry.id)})`) && !(r.notePath && linksTo(text, r.notePath));
  const rows = reports.flatMap((r, i) =>
    r.entry.type === "Manifest" && missing(r) ? [renderRow(r, i)] : [],
  );
  const subs = reports.filter((r) => r.entry.type === "Collection" && missing(r)).map(renderSub);
  text = addToSection(text, MANIFESTS, /^\s*\|/, rows, [TABLE_HEAD, TABLE_RULE]);
  text = addToSection(text, SUB_COLLECTIONS, /^\s*- /, subs, [SUBS_NOTE, ""]);
  const count = fresh.match(SUMMARY)?.[0];
  return count ? text.replace(SUMMARY, () => count) : text;
}

const MANIFESTS = "## Manifests";
const SUB_COLLECTIONS = "## Sub-collections";
const SUBS_NOTE =
  "_Not imported automatically: run the import command on an address to add it._";
const TABLE_HEAD = "| # | Label | Note | Status |";
const TABLE_RULE = "| ---: | --- | --- | --- |";

/** After the last item under a heading, or in a new section at the end. */
function addToSection(
  text: string,
  heading: string,
  item: RegExp,
  added: string[],
  intro: string[],
): string {
  if (added.length === 0) return text;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === heading);
  let last = -1;
  for (let i = start + 1; start >= 0 && i < lines.length && !/^#{1,2} /.test(lines[i]!); i++) {
    if (item.test(lines[i]!)) last = i;
    else if (last >= 0) break;
  }
  if (last < 0) return `${text.trimEnd()}\n\n${[heading, "", ...intro, ...added].join("\n")}\n`;
  lines.splice(last + 1, 0, ...added);
  return lines.join("\n");
}

/** Replace the empty note and the old status of a row, and only them. */
function fillRow(line: string, r: CollectionImportReport): string {
  // Bars and cells; an escaped bar belongs to its cell.
  const parts = line.match(/\||(?:\\.|[^|\\]|\\$)+/g) ?? [];
  const old = parts.findIndex((c) => c.includes(manifestLink(r)));
  const note = parts.map((c) => c.trim()).lastIndexOf("—", old);
  if (old < 0) return line;
  parts[old] = ` ${status(r)} `;
  if (r.notePath && note >= 0) parts[note] = ` ${tableLink(r.notePath)} `;
  return parts.join("");
}

/** By path, or by name alone once Obsidian has shortened the link. */
function linksTo(text: string, path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return [path, name].some((p) => [`[[${p}]]`, `[[${p}\\|`, `[[${p}|`].some((l) => text.includes(l)));
}

function manifestLink(r: CollectionImportReport): string {
  return mdLink("manifest", r.entry.id);
}

function renderSub(r: CollectionImportReport): string {
  return `- ${mdLink(r.entry.label, r.entry.id)}`;
}

function renderRow(r: CollectionImportReport, i: number): string {
  return `| ${i + 1} | ${mdInline(r.entry.label)} | ${r.notePath ? tableLink(r.notePath) : "—"} | ${status(r)} |`;
}

function renderManifestTable(reports: CollectionImportReport[]): string {
  return [TABLE_HEAD, TABLE_RULE, ...reports.map(renderRow)].join("\n");
}

/** Full path, because several notes may share a name. */
function tableLink(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name === path ? `[[${path}]]` : `[[${path}\\|${name}]]`;
}

function status(r: CollectionImportReport): string {
  switch (r.status) {
    case "imported":
      return "imported";
    case "existing":
      return "already in the vault";
    case "skipped":
      return "sub-collection";
    case "cancelled":
      return `cancelled, ${manifestLink(r)}`;
    case "failed":
      return `failed: ${mdInline(r.errorMessage ?? "unknown error")} ${manifestLink(r)}`;
  }
}
