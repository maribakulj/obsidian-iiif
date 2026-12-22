/**
 * Find the IIIF Image API embeds of a Markdown note, in document order.
 */

import type { IIIFCanvas, IIIFManifest } from "../iiif/types.ts";
import { readAlt } from "../text/markdown.ts";
import {
  parseImageApiUrl,
  parseRegion,
  type ImageApiParts,
  type ParsedRegion,
} from "./image-api-parser.ts";

/**
 * `![alt](url)`. Brackets in the alt text may be escaped, or merely
 * balanced as in notes written by version 1.0.
 */
const EMBED_RE =
  /!\[((?:\\.|\[(?:\\.|[^[\]\\])*\]|[^[\]\\])*)\]\(<?(https?:\/\/[^)\s>]+)>?(?:\s+"[^"]*")?\)/g;

export interface ExtractedEmbed {
  /** Caption as the user reads it: unescaped, without display size. */
  caption: string;
  url: string;
  parts: ImageApiParts;
  region: ParsedRegion;
}

export function extractIIIFEmbeds(noteBody: string, ignoreUrl?: string): ExtractedEmbed[] {
  const out: ExtractedEmbed[] = [];
  for (const m of noteBody.matchAll(EMBED_RE)) {
    const url = m[2]!;
    if (url === ignoreUrl) continue;
    const parts = parseImageApiUrl(url);
    const region = parts && parseRegion(parts.region);
    if (!parts || !region) continue;
    out.push({ caption: readAlt(m[1] ?? ""), url, parts, region });
  }
  return out;
}

/** Match an embed to its canvas through the image service. */
export function findCanvasByService(
  manifest: IIIFManifest,
  service: string,
): { canvas: IIIFCanvas; imageIndex: number } | null {
  const wanted = comparableService(service);
  for (const canvas of manifest.canvases) {
    const images = canvas.images ?? [{ service: canvas.imageService }];
    const imageIndex = images.findIndex(
      (i) => i.service && comparableService(i.service.id) === wanted,
    );
    if (imageIndex >= 0) return { canvas, imageIndex };
  }
  return null;
}

/** Ignore http/https, trailing slashes and percent-encoding. */
export function comparableService(id: string): string {
  const bare = id.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  try {
    return decodeURIComponent(bare);
  } catch {
    return bare;
  }
}

export function stripFrontmatter(content: string): string {
  const m = content.match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? content.slice(m[0].length).replace(/^\s*\n/, "") : content;
}
