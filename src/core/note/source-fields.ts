import type { IIIFManifest } from "../iiif/types.ts";
import { enrichFrontmatter } from "./metadata-enrichment.ts";
import { pickHeaderThumbnailUrl } from "./thumbnail-selector.ts";

/** Beyond this it is a legal notice, which the body of the note has. */
const MAX_ATTRIBUTION = 120;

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
  if (manifest.homepage) out.homepage = manifest.homepage;
  if (manifest.provider) out.provider = oneLine(manifest.provider);
  const attribution = oneLine(manifest.requiredStatement?.value.trim().split("\n")[0] ?? "");
  if (!manifest.provider && attribution && attribution.length <= MAX_ATTRIBUTION) {
    out.attribution = attribution;
  }
  if (manifest.rights) out.rights = manifest.rights;
  for (const [key, value] of Object.entries(enrichFrontmatter(manifest.metadata))) {
    out[key] ??= oneLine(value);
  }
  return out;
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
