/**
 * Minimal YAML frontmatter serializer for the flat values we emit:
 * strings, numbers, booleans and arrays of those.
 *
 * A string is left unquoted only when it matches a short allow-list.
 * Anything else is quoted, so an unusual title can never make the whole
 * block unreadable.
 */

export type FrontmatterValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<string | number | boolean>;

export type Frontmatter = Record<string, FrontmatterValue>;

export function serializeFrontmatter(fm: Frontmatter): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(`${key}:`);
      for (const item of value) lines.push(`  - ${formatScalar(item)}`);
    } else {
      lines.push(`${key}: ${formatScalar(value)}`);
    }
  }
  return lines.length > 0 ? lines.join("\n") + "\n" : "";
}

function formatScalar(v: string | number | boolean): string {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "null";
  return formatString(v);
}

/** Starts with a letter, then only characters YAML never interprets here. */
const PLAIN = /^\p{L}(?:[\p{L}\p{M}\p{N} ._()/+–—-]*[\p{L}\p{M}\p{N}.)])?$/u;
const RESERVED = /^(true|false|null|yes|no|on|off|y|n)$/i;
/** Written bare so that Obsidian types the property as a date. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// eslint-disable-next-line no-control-regex -- control characters are what we look for
const NEEDS_ESCAPES = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufeff]|<%/;

function formatString(s: string): string {
  if (s.length === 0) return '""';
  if (NEEDS_ESCAPES.test(s)) return doubleQuoted(s);
  if (ISO_DATE.test(s)) return s;
  if (PLAIN.test(s) && !RESERVED.test(s)) return s;
  return `'${s.replace(/'/g, "''")}'`;
}

/** JSON strings are valid YAML double-quoted scalars. */
function doubleQuoted(s: string): string {
  return JSON.stringify(s)
    .replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) =>
      "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    )
    // A template tag in a title must not run when a template plugin
    // processes newly created files.
    .replace(/<%/g, "<\\x25");
}
