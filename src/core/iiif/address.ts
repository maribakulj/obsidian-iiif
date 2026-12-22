/**
 * The manifest behind an address copied from a reading room. Gallica does
 * not show its manifests, but they follow from the identifier of the
 * document (api.bnf.fr, “Accéder aux images et aux manifestes IIIF”).
 * Any other address is returned as it is.
 */
export function manifestAddress(url: string): string {
  const id = url.trim().match(/^https?:\/\/gallica\.bnf\.fr\/ark:\/(12148\/b[a-z0-9]+)(?:[./?#]|$)/i)?.[1];
  if (!id) return url.trim();
  return `https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/${id}/manifest.json`;
}
