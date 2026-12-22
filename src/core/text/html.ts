import { decodeEntities } from "./entities.ts";

const TAG = /<\/?[a-zA-Z][^>]*>/;

/**
 * IIIF allows a small HTML subset in summaries and metadata values.
 * Reduce it to plain text: line breaks and link targets are kept,
 * everything else is dropped. Text without markup is returned as is.
 */
export function htmlToText(s: string): string {
  if (!TAG.test(s)) return s.includes("&") ? decodeEntities(s) : s;
  const text = s
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(
      /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi,
      (_all, dq: string | undefined, sq: string | undefined, inner: string) => {
        const href = (dq ?? sq ?? "").trim();
        const label = inner.replace(/<[^>]+>/g, "").trim();
        if (!/^https?:\/\//i.test(href) || label === href) return label;
        return label ? `${label} (${href})` : href;
      },
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr)\s*>/gi, "\n")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "");
  return decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
