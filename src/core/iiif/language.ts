/**
 * Resolve IIIF label/summary/metadata values to a single display string.
 *
 * Handles every shape the Presentation API allows:
 *
 *   v2: "string"
 *       ["string", "string"]
 *       { "@value": "string", "@language": "fr" }
 *       [{ "@value": "…" }, { "@value": "…" }]
 *
 *   v3: { "en": ["string"], "fr": ["string"] }        (language map)
 *       { "none": ["string"] }                        (unspecified language)
 *
 * The v3 language-selection algorithm (spec §4.1) is applied first; if
 * nothing matches, we fall through a cascade of reasonable fallbacks.
 */

export type LanguageMap = Record<string, string[]>;

export interface LanguagePickOptions {
  /** Ordered BCP-47 tags to try (e.g. `['fr', 'en']`). */
  preferred?: string[];
  /** Separator used when joining multiple strings for the same language. */
  joiner?: string;
}

interface V2LocalizedValue {
  "@value": string;
  "@language"?: string;
}

type RawValue =
  | string
  | string[]
  | V2LocalizedValue
  | V2LocalizedValue[]
  | LanguageMap
  | null
  | undefined;

const DEFAULT_JOINER = "; ";

export function pickLabel(value: RawValue, opts: LanguagePickOptions = {}): string | undefined {
  const joiner = opts.joiner ?? DEFAULT_JOINER;
  const byLang = groupByLanguage(value);
  if (byLang.size === 0) return undefined;
  for (const lang of [...(opts.preferred ?? []), "none", "en"]) {
    const match = findLanguage(byLang, lang);
    if (match) return match.join(joiner);
  }
  return [...byLang.values()][0]!.join(joiner);
}

/** Every string of a value, across languages, without duplicates. */
export function allLabels(value: RawValue): string[] {
  return [...new Set([...groupByLanguage(value).values()].flat())];
}

/** Normalize every accepted shape to language → non-empty strings. */
function groupByLanguage(value: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (lang: string, v: unknown): void => {
    if (typeof v === "number") v = String(v);
    if (typeof v !== "string" || v.trim().length === 0) return;
    const list = out.get(lang);
    // Gallica writes each page number twice.
    if (list) list.includes(v) || list.push(v);
    else out.set(lang, [v]);
  };
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (typeof v === "string" || typeof v === "number") add("none", v);
    else if (typeof v === "object" && v !== null) {
      const o = v as Record<string, unknown>;
      if ("@value" in o) {
        add(typeof o["@language"] === "string" ? o["@language"] : "none", o["@value"]);
        return;
      }
      // Some servers write `{ "en": "text" }` instead of `{ "en": ["text"] }`.
      for (const [lang, strings] of Object.entries(o)) {
        for (const s of Array.isArray(strings) ? strings : [strings]) add(lang, s);
      }
    }
  };
  visit(value);
  return out;
}

/** Exact tag first, then the same primary language (`fr` ↔ `fr-FR`). */
function findLanguage(byLang: Map<string, string[]>, wanted: string): string[] | undefined {
  const w = wanted.toLowerCase();
  for (const [lang, strings] of byLang) if (lang.toLowerCase() === w) return strings;
  const primary = w.split("-")[0];
  for (const [lang, strings] of byLang) {
    if (lang.toLowerCase().split("-")[0] === primary) return strings;
  }
  return undefined;
}
