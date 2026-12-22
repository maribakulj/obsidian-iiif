/** What is known of the object, from the source note or its copy. */
export interface SourceDescription {
  title?: string;
  provider?: string;
  repository?: string;
  shelfmark?: string;
  rights?: string;
  /** Public page of the object, better to cite than a data file. */
  homepage?: string;
  /** Wording the institution asks for; often its name, not always. */
  attribution?: string;
}

export interface CitationInput extends SourceDescription {
  manifest: string;
  canvasLabel?: string;
  /** The passage is only a part of the page. */
  detail?: boolean;
  /** ISO date of consultation. */
  retrieved?: string;
}

/**
 * One-line reference, e.g. `BnF, MS lat. 1173, Livre d'heures, f. 12r
 * (detail). https://…/manifest (accessed 2026-12-22). Rights: https://…`
 */
export function buildCitation(c: CitationInput): string {
  const where = [c.provider ?? c.repository, c.shelfmark, c.title?.replace(/(\p{Ll}{4})\s*\.$/u, "$1"), c.canvasLabel]
    .map((s) => s?.trim())
    .filter((s): s is string => !!s);
  const unique = where.filter((s, i) => where.indexOf(s) === i);
  const head = unique.join(", ") + (c.detail ? " (detail)" : "");
  const parts = [head, `${c.homepage ?? c.manifest}${c.retrieved ? ` (accessed ${c.retrieved})` : ""}`];
  // Said as such: it may be a legal notice rather than a name.
  if (c.attribution && !c.provider && !c.repository) parts.push(`Attribution: ${c.attribution}`);
  if (c.rights) parts.push(`Rights: ${c.rights}`);
  return parts.filter(Boolean).join(". ");
}
