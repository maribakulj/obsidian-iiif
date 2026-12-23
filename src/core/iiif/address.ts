import type { IIIFCanvas, Rect } from "./types.ts";

/** What an address copied from a reading room shows. */
export interface Place {
  /** Addresses of its manifest, best first; the next is for a missing one. */
  manifests: string[];
  /** The page being read, as it is written in the identifier of its canvas. */
  view?: string;
  /** A detail of that page, in canvas coordinates. */
  box?: Rect;
  caption?: string;
}

const GALLICA = "https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/12148";

/**
 * Libraries whose reading room does not give its manifests, though they
 * follow from its address. Each was checked against a real document. The
 * first group is the document, the second the page.
 */
const READING_ROOMS: Array<[RegExp, (id: string) => string[]]> = [
  // api.bnf.fr, “Accéder aux images et aux manifestes IIIF”
  [
    /^gallica\.bnf\.fr\/ark:\/?12148\/(b[a-z0-9]+)(?![a-z0-9_-])(?:\/f0*(\d+)(?![a-z0-9]))?/i,
    (id) => [`${GALLICA}/${id}/manifest.json`],
  ],
  // The same documents, and older photographs which only Mandragore has.
  [
    /^mandragore\.bnf\.fr\/mirador\/ark:\/?12148\/(b[a-z0-9]+)(?![a-z0-9_-])(?:\/f0*(\d+)(?![a-z0-9]))?/i,
    (id) => [`${GALLICA}/${id}/manifest.json`, `https://mandragore.bnf.fr/ark:/12148/${id}/manifest.json`],
  ],
  [
    /^digital\.bodleian\.ox\.ac\.uk\/objects\/([0-9a-f-]{36})(?![0-9a-z-])/i,
    (id) => [`https://iiif.bodleian.ox.ac.uk/iiif/manifest/${id}.json`],
  ],
  [
    /^www\.digitale-sammlungen\.de\/\w\w\/(?:view|details)\/(bsb\d+)(?:\?(?:.*&)?page=0*(\d+))?/i,
    (id) => [`https://api.digitale-sammlungen.de/iiif/presentation/v2/${id}/manifest`],
  ],
  [
    /^digi\.ub\.uni-heidelberg\.de\/diglit\/(?!iiif)(\w+)(?:\/(\d{4})(?!\d))?/i,
    (id) => [`https://digi.ub.uni-heidelberg.de/diglit/iiif/${id}/manifest.json`],
  ],
  [
    /^cudl\.lib\.cam\.ac\.uk\/view\/([\w.-]+)(?:\/(\d+))?/i,
    (id) => [`https://cudl.lib.cam.ac.uk/iiif/${id}`],
  ],
  [/^archive\.org\/details\/([\w.-]+)/i, (id) => [`https://iiif.archive.org/iiif/${id}/manifest.json`]],
  [
    /^collections\.library\.yale\.edu\/catalog\/(\d+)/i,
    (id) => [`https://collections.library.yale.edu/manifests/${id}`],
  ],
  [
    /^bvmm\.irht\.cnrs\.fr\/consult\/consult\.php\?(?:.*&)?reproductionId=(\d+)/i,
    (id) => [`https://bvmm.irht.cnrs.fr/iiif/${id}/manifest`],
  ],
];

export function placeOf(url: string): Place | null {
  const address = url
    .trim()
    .replace(/%3A/gi, ":")
    .replace(/%2F/gi, "/")
    .replace(/^https?:\/\//i, "");
  for (const [pattern, manifests] of READING_ROOMS) {
    const m = address.match(pattern);
    if (!m) continue;
    const box = address.match(/#(\d+),(\d+),(\d+),(\d+)$/)?.slice(1).map(Number);
    return {
      manifests: manifests(m[1]!),
      view: m[2],
      ...(box && box[2]! > 0 && box[3]! > 0 ? { box: { x: box[0]!, y: box[1]!, w: box[2]!, h: box[3]! } } : {}),
    };
  }
  return null;
}

/** The manifest behind such an address. Any other is returned as it is. */
export function manifestAddress(url: string): string {
  return placeOf(url)?.manifests[0] ?? url.trim();
}

/** `…/f30/canvas`, `…/canvas/30`, `…/f30` */
export function pageAt(view: string | undefined, canvases: IIIFCanvas[]): IIIFCanvas | undefined {
  if (!view) return undefined;
  const id = new RegExp(`/(?:f|canvas/)${view}(?:/|$)`);
  return canvases.find((c) => id.test(c.id));
}
