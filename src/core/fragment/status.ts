import { comparableService } from "../annotation/extract.ts";
import type { ImageInfo } from "../iiif/image-info.ts";
import type { IIIFManifest } from "../iiif/types.ts";
import type { Fragment, UpstreamStatus } from "./types.ts";

export interface FragmentCheck {
  status: UpstreamStatus;
  /** Why it is not `unchanged`, as a sentence. */
  reason?: string;
}

/**
 * Compare a fragment with its source as it is now.
 *
 * @param then the manifest the fragment was made from, when archived
 * @param info today's `info.json` of the image, when it was fetched
 */
export function checkFragment(
  f: Fragment,
  now: IIIFManifest,
  then: IIIFManifest | null,
  info?: ImageInfo,
): FragmentCheck {
  const canvas = now.canvases.find((c) => c.id === f.canvas);
  if (!canvas) return { status: "removed", reason: "The page is no longer in the manifest" };

  if (f.imageService) {
    const wanted = comparableService(f.imageService);
    const services = (canvas.images ?? []).map((i) => i.service?.id);
    if (!services.some((s) => s && comparableService(s) === wanted)) {
      return { status: "changed", reason: "The page now shows another image" };
    }
  }
  const before = then?.canvases.find((c) => c.id === f.canvas);
  if (before && (before.width !== canvas.width || before.height !== canvas.height)) {
    return { status: "changed", reason: "The dimensions of the page have changed" };
  }
  if (!f.imageService && before && before.imageUrl !== canvas.imageUrl) {
    return { status: "changed", reason: "The page now shows another image" };
  }
  if (info && f.imageSize && (info.width !== f.imageSize.w || info.height !== f.imageSize.h)) {
    return { status: "changed", reason: "The image was replaced by one of another size" };
  }
  return { status: "unchanged" };
}
