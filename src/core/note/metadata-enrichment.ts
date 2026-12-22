import type { IIIFMetadataPair } from "../iiif/types.ts";

/**
 * Map institution-specific metadata labels onto a small set of
 * frontmatter keys, so one query works across manifests.
 *
 * `place` means the place of origin of the object. A bare "Location"
 * usually means where the object is kept today, so it gets its own key.
 */
const ALIASES: Array<[canonical: string, labels: readonly string[]]> = [
  ["date", [
    "date", "dated", "datation", "date statement", "date of origin", "origin date",
    "date of creation", "creation date", "date created", "published/created date",
    "publication date", "date de publication", "date de creation",
    "datum", "datierung", "zeit", "entstehungszeit", "erscheinungsdatum", "data", "fecha",
  ]],
  ["place", [
    "place", "lieu", "origin", "origine", "place of origin", "origin place",
    "place of production", "place of creation", "lieu d'origine", "lieu de production",
    "lieu de creation", "ort", "entstehungsort", "luogo", "luogo di origine", "lugar",
    "lugar de origen",
  ]],
  ["shelfmark", [
    "shelfmark", "cote", "callnumber", "call number", "pressmark", "signature", "classmark",
    "object number", "accession number", "inventory number", "numero d'inventaire",
    "signatur", "inventarnummer", "segnatura", "signatura",
  ]],
  ["creator", [
    "creator", "creators", "author", "authors", "author(s)", "auteur", "auteurs", "createur",
    "artist", "artiste", "artist/maker", "maker", "scribe", "urheber", "verfasser", "autor",
    "autore", "kunstler",
  ]],
  ["subject", ["subject", "subjects", "sujet", "sujets", "topic", "theme", "thema", "schlagwort"]],
  ["language", ["language", "languages", "langue", "langues", "sprache", "lingua", "idioma"]],
  ["material", ["material", "materials", "support", "medium", "materiau", "materiaux", "beschreibstoff", "materiale"]],
  ["extent", [
    "extent", "dimensions", "taille", "size", "physical description", "description physique",
    "umfang", "etendue",
  ]],
  ["period", ["period", "periode", "century", "siecle", "era", "epoche"]],
  ["repository", [
    "repository", "holding institution", "holding", "institution", "physical location",
    "collection name", "etablissement de conservation", "institution de conservation",
    "besitzende institution",
  ]],
  ["location", ["location", "current location", "lieu de conservation", "aufbewahrungsort"]],
];

/** Every key the enrichment can produce, in output order. */
export const CANONICAL_KEYS: readonly string[] = ALIASES.map(([k]) => k);

/**
 * Extract canonical frontmatter entries from a manifest's metadata.
 * The first matching pair wins.
 */
export function enrichFrontmatter(metadata: IIIFMetadataPair[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [canonical, labels] of ALIASES) {
    const found = findValue(metadata, labels);
    if (found !== undefined) out[canonical] = found;
  }
  return out;
}

/** The title given among the metadata, which the label may differ from. */
export function titleInMetadata(metadata: IIIFMetadataPair[]): string | undefined {
  return findValue(metadata, ["title", "titre", "titel", "titolo", "titulo"]);
}

function findValue(metadata: IIIFMetadataPair[], labels: readonly string[]): string | undefined {
  return metadata.find((p) =>
    [p.label, ...(p.labelVariants ?? [])].some((l) => labels.includes(normalize(l))),
  )?.value;
}

function normalize(s: string): string {
  const base = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’ʼ]/g, "'")
    .replace(/_/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .replace(/\s*:\s*$/, "")
    .trim();
  // "Place of Origin (English)" → "place of origin", but keep "author(s)".
  return base.replace(/\s+\([^)]*\)$/, "");
}
