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
    item_count: collection.items.length,
    imported: isoDate(opts.importedAt),
    imported_ok: count("imported") + count("existing"),
    imported_failed: count("failed") + count("cancelled"),
    sub_collections: count("skipped"),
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

function renderManifestTable(reports: CollectionImportReport[]): string {
  const rows = reports.map(
    (r, i) =>
      `| ${i + 1} | ${mdInline(r.entry.label)} | ${r.notePath ? tableLink(r.notePath) : "—"} | ${status(r)} |`,
  );
  return ["| # | Label | Note | Status |", "| ---: | --- | --- | --- |", ...rows].join("\n");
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
