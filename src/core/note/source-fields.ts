import type { IIIFManifest } from "../iiif/types.ts";
import { enrichFrontmatter } from "./metadata-enrichment.ts";
import { pickHeaderThumbnailUrl } from "./thumbnail-selector.ts";

export type SourceFields = Record<string, string | number>;

/**
 * Frontmatter values that come from the manifest, and only those. The
 * same function serves the import and the refresh, so an unchanged
 * manifest never looks changed.
 */
export function deriveSourceFields(manifest: IIIFManifest, thumbnailWidth: number): SourceFields {
  const out: SourceFields = {
    title: oneLine(manifest.label),
    iiif_version: manifest.version,
    canvas_count: manifest.canvases.length,
  };
  const thumbnail = pickHeaderThumbnailUrl(manifest, thumbnailWidth);
  if (thumbnail) out.iiif_thumbnail = thumbnail;
  if (manifest.provider) out.provider = oneLine(manifest.provider);
  if (manifest.rights) out.rights = manifest.rights;
  for (const [key, value] of Object.entries(enrichFrontmatter(manifest.metadata))) {
    out[key] ??= oneLine(value);
  }
  return out;
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
