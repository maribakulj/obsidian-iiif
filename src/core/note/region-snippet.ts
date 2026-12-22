import { buildImageUrl } from "../iiif/image-api.ts";
import { fitSize, type ImageInfo } from "../iiif/image-info.ts";
import type { Rect } from "../iiif/types.ts";
import { mdImage, mdUrl } from "../text/markdown.ts";

/** Image API address of a region, never wider than the region itself. */
export function regionUrl(service: string, region: Rect, width: number, info?: ImageInfo): string {
  return buildImageUrl({
    service,
    region: isWhole(region, info) ? { kind: "full" } : { kind: "absolute", ...region },
    size: info ? fitSize(region, width, info) : { kind: "width", w: Math.min(width, region.w) },
    apiVersion: info?.apiVersion,
  });
}

export function buildRegionSnippet(opts: {
  service: string;
  /** Region in native image pixels. */
  region: Rect;
  width: number;
  info?: ImageInfo;
  caption?: string;
}): string {
  return mdImage(opts.caption ?? "", mdUrl(regionUrl(opts.service, opts.region, opts.width, opts.info)));
}

function isWhole(r: Rect, info: ImageInfo | undefined): boolean {
  return !!info && r.x === 0 && r.y === 0 && r.w === info.width && r.h === info.height;
}
