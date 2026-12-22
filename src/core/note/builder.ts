import type { IIIFManifest, IIIFMetadataPair, IIIFResource } from "../iiif/types.ts";
import { mdBlock, mdInline, mdLink, mdPath, mdUrl } from "../text/markdown.ts";
import { serializeFrontmatter, type Frontmatter } from "./frontmatter.ts";
import { deriveSourceFields } from "./source-fields.ts";
import { canvasThumbnails, pickHeaderThumbnailUrl } from "./thumbnail-selector.ts";

export interface NoteBuilderOptions {
  /** Address the manifest was fetched from. */
  manifestUrl: string;
  importedAt: Date;
  thumbnailWidth: number;
  insertCanvasTable: boolean;
  maxCanvasesInTable: number;
  /** Local copy of the thumbnail, relative to the note. */
  headerThumbnailOverride?: string;
  /** Archived copy of the manifest this note was built from. */
  archive?: { path: string; sha256: string };
  parentCollection?: {
    url: string;
    /** Link text of the index note, without brackets. */
    indexNoteStem: string;
  };
}

export function buildManifestNote(manifest: IIIFManifest, opts: NoteBuilderOptions): string {
  return [
    "---",
    serializeFrontmatter(buildFrontmatter(manifest, opts)).trimEnd(),
    "---",
    "",
    buildBody(manifest, opts),
  ].join("\n");
}

function buildFrontmatter(manifest: IIIFManifest, opts: NoteBuilderOptions): Frontmatter {
  const { title, ...derived } = deriveSourceFields(manifest, opts.thumbnailWidth);
  return {
    iiif_manifest: opts.manifestUrl,
    iiif_id: manifest.id,
    title,
    ...derived,
    iiif_thumbnail_local: opts.headerThumbnailOverride,
    imported: isoDate(opts.importedAt),
    manifest_sha256: opts.archive?.sha256,
    manifest_copy: opts.archive ? `[[${opts.archive.path}]]` : undefined,
    parent_collection: opts.parentCollection?.url,
    collection_index: opts.parentCollection ? `[[${opts.parentCollection.indexNoteStem}]]` : undefined,
    tags: ["iiif"],
  };
}

function buildBody(manifest: IIIFManifest, opts: NoteBuilderOptions): string {
  const sections: string[] = [`# ${mdInline(manifest.label)}`];

  const subtitle = [
    manifest.provider ? mdInline(manifest.provider) : undefined,
    manifest.rights ? mdInline(manifest.rights) : undefined,
  ].filter(Boolean);
  if (subtitle.length > 0) sections.push(`> ${subtitle.join(" · ")}`);

  const remote = pickHeaderThumbnailUrl(manifest, opts.thumbnailWidth);
  if (opts.headerThumbnailOverride) sections.push(`![](${mdPath(opts.headerThumbnailOverride)})`);
  else if (remote) sections.push(`![](${mdUrl(remote)})`);

  if (manifest.summary) sections.push("## Description", mdBlock(manifest.summary));
  if (manifest.requiredStatement) {
    const { label, value } = manifest.requiredStatement;
    sections.push("## Attribution", `**${mdInline(label)}** — ${mdBlock(value)}`);
  }
  if (manifest.metadata.length > 0) {
    sections.push("## Metadata", renderMetadataTable(manifest.metadata));
  }
  if (opts.insertCanvasTable && manifest.canvases.length > 0) {
    sections.push(
      `## Canvases (${manifest.canvases.length})`,
      renderCanvasTable(manifest, opts.maxCanvasesInTable),
    );
  }
  const resources = renderResources(manifest);
  if (resources) sections.push("## Resources", resources);

  return sections.join("\n\n") + "\n";
}

function renderMetadataTable(metadata: IIIFMetadataPair[]): string {
  const rows = metadata.map((p) => `| ${mdInline(p.label)} | ${mdInline(p.value)} |`);
  return ["| | |", "| --- | --- |", ...rows].join("\n");
}

function renderCanvasTable(manifest: IIIFManifest, max: number): string {
  const rows = manifest.canvases.slice(0, max).map((c, i) => {
    const dim = c.width && c.height ? `${c.width}×${c.height}` : "—";
    const thumb = canvasThumbnails(c, 120)[0];
    return `| ${i + 1} | ${mdInline(c.label)} | ${dim} | ${thumb ? mdLink("view", thumb) : "—"} |`;
  });
  const hidden = manifest.canvases.length - max;
  const note = hidden > 0
    ? `\n\n_… ${hidden} more canvases not shown (see “Max canvases in table” in the settings)._`
    : "";
  return ["| # | Label | Dimensions | Image |", "| ---: | --- | --- | --- |", ...rows].join("\n") + note;
}

function renderResources(manifest: IIIFManifest): string | undefined {
  const row = (r: IIIFResource, fallback: string): string =>
    `- ${mdLink(r.label ?? r.format ?? fallback, r.id)}${r.format ? ` (${mdInline(r.format)})` : ""}`;
  const items = [
    ...manifest.rendering.map((r) => row(r, "Download")),
    ...manifest.seeAlso.map((r) => row(r, "See also")),
  ];
  return items.length > 0 ? items.join("\n") : undefined;
}

/** Calendar date where the user is, not in Greenwich. */
export function isoDate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
