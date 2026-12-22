import type { IIIFManifest } from "../iiif/types.ts";

/**
 * Longest file stem, in UTF-8 bytes. File systems cap a name at 255
 * bytes; the margin leaves room for ` 12`, `-thumb.jpg`, `.annotations.json`.
 */
const MAX_STEM_BYTES = 200;

/**
 * Render a filename (without extension) from a template.
 *
 * Supported placeholders:
 *   - `{{label}}`    manifest label
 *   - `{{id}}`       last meaningful path segment of the manifest URL
 *   - `{{version}}`  IIIF version (`2` or `3`)
 */
export function buildFilename(template: string, manifest: IIIFManifest): string {
  const values: Record<string, string> = {
    label: manifest.label ?? "",
    id: lastSegment(manifest.id),
    version: manifest.version,
  };
  const raw = template.replace(/\{\{\s*(label|id|version)\s*\}\}/g, (_m, k: string) => values[k]!);
  return sanitize(raw) || "Untitled IIIF manifest";
}

/**
 * Make a string usable as a file or folder name. Separators become a
 * hyphen rather than disappearing, so `MS 1/23` and `MS 12/3` stay distinct.
 */
export function sanitize(s: string): string {
  const clean = s
    // eslint-disable-next-line no-control-regex -- control characters are what we remove
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s*[\\/|:]+\s+|\s+[\\/|:]+\s*/g, " - ")
    .replace(/[\\/|:]+/g, "-")
    .replace(/[*?"<>#^[\]]+/g, "")
    .replace(/\s+/g, " ");
  return trimEdges(truncateBytes(trimEdges(clean), MAX_STEM_BYTES));
}

/** Leading dots hide files; trailing dots and spaces are lost on Windows. */
function trimEdges(s: string): string {
  return s.replace(/^[\s.-]+/, "").replace(/[\s.-]+$/, "");
}

/** Cut to at most `max` UTF-8 bytes without splitting a character. */
export function truncateBytes(s: string, max: number): string {
  let bytes = 0;
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (bytes > max) break;
    out += ch;
  }
  return out;
}

const GENERIC_SEGMENT = /^(manifest|info|iiif|index)(\.json)?$/i;

function lastSegment(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean).map(safeDecode);
    const meaningful = parts.filter((p) => !GENERIC_SEGMENT.test(p));
    const pick = meaningful[meaningful.length - 1] ?? parts[parts.length - 1] ?? u.host;
    return pick.replace(/\.json$/i, "");
  } catch {
    return url;
  }
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Append a numeric suffix until `exists(name)` returns false.
 * Works on filenames *with* extension (`foo.md` → `foo 1.md`).
 */
export function uniquify(
  baseName: string,
  exists: (name: string) => boolean,
): string {
  if (!exists(baseName)) return baseName;
  const slash = baseName.lastIndexOf("/");
  const dot = baseName.lastIndexOf(".");
  const stem = dot > slash + 1 ? baseName.slice(0, dot) : baseName;
  const ext = dot > slash + 1 ? baseName.slice(dot) : "";
  for (let i = 1; i < 10000; i++) {
    const candidate = `${stem} ${i}${ext}`;
    if (!exists(candidate)) return candidate;
  }
  throw new Error(`could not find a free filename for ${baseName}`);
}
