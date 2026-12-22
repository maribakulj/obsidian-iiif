import type { IIIFCanvas } from "./types.ts";

/**
 * The manifest behind an address copied from a reading room. Gallica does
 * not show its manifests, but they follow from the identifier of the
 * document (api.bnf.fr, “Accéder aux images et aux manifestes IIIF”).
 * Any other address is returned as it is.
 */
export function manifestAddress(url: string): string {
  const id = gallica(url)?.id;
  if (!id) return url.trim();
  return `https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/12148/${id}/manifest.json`;
}

/** The page such an address shows: `…/f30.item` is the thirtieth view. */
export function pageInAddress(url: string, canvases: IIIFCanvas[]): IIIFCanvas | undefined {
  const view = gallica(url)?.view;
  return view ? canvases.find((c) => c.id.includes(`/f${view}/`)) : undefined;
}

function gallica(url: string): { id: string; view?: string } | null {
  const m = url
    .trim()
    .replace(/%3A/gi, ":")
    .replace(/%2F/gi, "/")
    .match(
      /^(?:https?:\/\/)?gallica\.bnf\.fr\/ark:\/?12148\/(b[a-z0-9]+)(?![a-z0-9_-])(?:\/f0*(\d+)(?![a-z0-9]))?/i,
    );
  return m ? { id: m[1]!, view: m[2] } : null;
}
