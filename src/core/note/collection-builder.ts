import type { IIIFCollection, IIIFCollectionEntry } from "../iiif/types.ts";
import { mdBlock, mdInline, mdLink } from "../text/markdown.ts";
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
  if (manifests.length > 0) sections.push("## Manifests", renderManifestTable(manifests));

  const subs = opts.reports.filter((r) => r.entry.type === "Collection");
  if (subs.length > 0) {
    sections.push(
      "## Sub-collections",
      "_Not imported automatically: run the import command on an address to add it._",
      subs.map((r) => `- ${mdLink(r.entry.label, r.entry.id)}`).join("\n"),
    );
  }
  return `---\n${frontmatter.trimEnd()}\n---\n\n${sections.join("\n\n")}\n`;
}

const TABLE_HEAD = "| # | Label | Note | Status |";
const SUMMARY = /^> \d+ items?( · .*)?$/m;

/**
 * Bring the table and the count line of an index up to date, leaving
 * everything written around them. Null when the table is gone.
 */
export function updateIndexBody(old: string, fresh: string): string | null {
  const from = tableOf(old);
  const to = tableOf(fresh);
  if (!from || !to) return null;
  const text = old.slice(0, from.start) + to.text + old.slice(from.end);
  const line = fresh.match(SUMMARY)?.[0];
  return line ? text.replace(SUMMARY, () => line) : text;
}

function tableOf(note: string): { start: number; end: number; text: string } | null {
  const start = note.indexOf(TABLE_HEAD);
  if (start < 0) return null;
  const text = note.slice(start).match(/^(?:\|.*(?:\r?\n|$))+/)![0].trimEnd();
  return { start, end: start + text.length, text };
}

function renderManifestTable(reports: CollectionImportReport[]): string {
  const rows = reports.map(
    (r, i) =>
      `| ${i + 1} | ${mdInline(r.entry.label)} | ${r.notePath ? tableLink(r.notePath) : "—"} | ${status(r)} |`,
  );
  return [TABLE_HEAD, "| ---: | --- | --- | --- |", ...rows].join("\n");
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
      return `cancelled, ${mdLink("manifest", r.entry.id)}`;
    case "failed":
      return `failed: ${mdInline(r.errorMessage ?? "unknown error")} ${mdLink("manifest", r.entry.id)}`;
  }
}
