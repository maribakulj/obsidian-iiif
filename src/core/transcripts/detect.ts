import type { IIIFManifest, IIIFResource } from "../iiif/types.ts";
import type { TranscriptFormat, TranscriptSource } from "./types.ts";

/** Guess the format from the declared type and profile, then the address. */
export function detectTranscriptFormat(resource: IIIFResource): TranscriptFormat {
  const format = (resource.format ?? "").toLowerCase();
  const profile = (resource.profile ?? "").toLowerCase();
  const url = resource.id.toLowerCase();
  const path = url.replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "");

  // Archives and unrelated formats never hold directly readable text.
  if (/\.(gz|zip|bz2|pdf|json)$/.test(path) || /pdf|zip|json/.test(format)) return "unknown";

  if (/hocr/.test(profile) || /hocr/.test(format)) return "hocr";
  if (/\.hocr$|[^a-z]hocr([^a-z]|$)/.test(path)) return "hocr";
  if (/\balto\b|\/alto/.test(profile) || format === "application/alto+xml") return "alto";
  // "alto" as a word of the path, not as part of a name such as "paloalto".
  if (/(^|[^a-z])alto([^a-z]|$)/.test(path)) return "alto";

  if (/\.log$|_log\.txt$/.test(path)) return "unknown";
  if (format === "text/plain" || path.endsWith(".txt")) return "plain";
  return "unknown";
}

/**
 * Collect the text files a manifest declares, in document order. Both
 * `seeAlso` (ALTO, hOCR) and `rendering` (plain text, as at the Internet
 * Archive or Wellcome) are used by institutions.
 */
export function collectTranscripts(manifest: IIIFManifest): TranscriptSource[] {
  const out: TranscriptSource[] = [];
  const seen = new Set<string>();
  const add = (resources: IIIFResource[], scope: TranscriptSource["scope"]): void => {
    for (const resource of resources) {
      if (seen.has(resource.id)) continue;
      seen.add(resource.id);
      out.push({ resource, format: detectTranscriptFormat(resource), scope });
    }
  };
  add([...manifest.seeAlso, ...manifest.rendering], { kind: "manifest" });
  manifest.canvases.forEach((canvas, canvasIndex) =>
    add([...canvas.seeAlso, ...(canvas.rendering ?? [])], {
      kind: "canvas",
      canvasId: canvas.id,
      canvasLabel: canvas.label,
      canvasIndex,
    }),
  );
  return out;
}
