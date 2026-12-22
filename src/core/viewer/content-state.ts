import { formatXywh } from "../annotation/build.ts";
import type { Rect } from "../iiif/types.ts";

export interface Place {
  manifestUrl: string;
  canvasId: string;
  region: Rect | null;
}

/**
 * IIIF Content State 1.0: how a link tells a viewer which page and which
 * region to open. https://iiif.io/api/content-state/1.0/
 */
export function encodeContentState(p: Place): string {
  const json = JSON.stringify({
    id: p.canvasId + (p.region ? `#${formatXywh(p.region)}` : ""),
    type: "Canvas",
    partOf: [{ id: p.manifestUrl, type: "Manifest" }],
  });
  return btoa(encodeURIComponent(json))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
