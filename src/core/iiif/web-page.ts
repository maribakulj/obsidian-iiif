import { decodeEntities } from "../text/entities.ts";
import { htmlToText } from "../text/html.ts";
import { type Place, placeOf } from "./address.ts";

/** Why no document could be opened from a web page, for the user. */
export class WebPageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebPageError";
  }
}

/** Find the document shown by a web page: many libraries link its manifest. */
export function readWebPage(html: string, url: string): Place {
  const text = decodeEntities(html.replace(/<link\b[^>]*\brel=["']?manifest\b[^>]*>/gi, "")).replace(/\\\//g, "/");
  const links = new Set<string>();
  for (const [, link] of text.matchAll(/["'(=]((?:https?:\/)?\/[^"'<>()\s\\]+)/g)) {
    // A link to a viewer carries the address of the manifest.
    const inside = link!.match(/[?&](?:manifest|iiif-content|iiif_manifest|manifestId)=(https?[^&#]+)/i)?.[1];
    for (const l of inside ? [inside] : [link!]) {
      try {
        links.add(new URL(inside ? decodeURIComponent(l) : l, url).href);
      } catch {
        // Not an address.
      }
    }
  }
  const places = [...links].flatMap((l) => placeOf(l) ?? []);
  if (/^https?:\/\/mandragore\.bnf\.fr\//i.test(url)) return mandragore(text, places);

  const manifests = [...links].filter(isManifest).map(modernGallica);
  const found = only(pick([...new Set(manifests)], url));
  const known = placeOf(found);
  if (!known) return { manifests: [found] };
  return { ...known, view: single(places.filter((p) => p.manifests[0] === known.manifests[0]).map((p) => p.view)) };
}

function isManifest(url: string): boolean {
  const { pathname } = new URL(url);
  return (
    /(?:^|[/_])manifest(?:\.json)?\/?$|\/manifests?\/[^/]+$/i.test(pathname) &&
    !/\.(?:js|css|html?|png|svg|webmanifest)$|\/(?:assets|icons|static)\//i.test(pathname) &&
    !url.includes("...")
  );
}

/** Other sites still give the former addresses of Gallica. */
function modernGallica(url: string): string {
  return url.replace(/^https?:\/\/gallica\.bnf\.fr\/iiif\/(ark:\/12148\/[a-z0-9]+)\/manifest\.json.*$/i, "https://gallica.bnf.fr/$1");
}

/** Among several, those that share an identifier with the page. */
function pick(manifests: string[], url: string): string[] {
  if (manifests.length < 2) return manifests;
  const words = new URL(url).pathname.split("/").filter((w) => /\d/.test(w) && w.length > 3);
  const same = manifests.filter((m) => words.some((w) => m.includes(w)));
  return same.length > 0 ? same : manifests;
}

function only(manifests: string[]): string {
  if (manifests.length === 1) return manifests[0]!;
  throw new WebPageError(
    manifests.length === 0
      ? "This page does not say where its IIIF manifest is. Look on it for a IIIF logo or link, and use that address"
      : "This page shows several documents. Open the one you want and use its address",
  );
}

/**
 * A record of Mandragore links the page of the manuscript, and often the
 * exact place of the illumination on it.
 */
function mandragore(text: string, places: Place[]): Place {
  const documents = new Set(places.map((p) => p.manifests[0]));
  if (documents.size === 0) throw new WebPageError("This record of Mandragore has no digitized image");
  if (documents.size > 1) throw new WebPageError("This page of Mandragore shows several manuscripts. Open one record and use its address");
  const view = single(places.map((p) => p.view));
  const box = single(places.map((p) => (p.box ? JSON.stringify(p.box) : undefined)));
  const field = (pattern: RegExp): string => htmlToText(text.match(pattern)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const caption = [
    field(/<h2>\s*Manuscrit\s*<\/h2>[\s\S]{0,60}?<a\b[^>]*>([^<]*)/),
    field(/id="consult-titre"[\s\S]{0,60}?<h1>([\s\S]*?)<\/h1>/),
  ];
  return {
    manifests: places[0]!.manifests,
    view,
    ...(view && box ? { box: JSON.parse(box) as Place["box"] } : {}),
    ...(view && caption[1] ? { caption: caption.filter(Boolean).join(", ") } : {}),
  };
}

/** The value they all share, if there is only one. */
function single(values: Array<string | undefined>): string | undefined {
  const set = new Set(values.filter((v) => v !== undefined));
  return set.size === 1 ? [...set][0] : undefined;
}
