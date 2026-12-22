import type { Rect } from "../iiif/types.ts";

/**
 * A detail of a digitized object, kept as a note. The properties of the
 * note are the reference; its text is only a readable rendering of them.
 */
export interface Fragment {
  /** Stable identifier, usually `urn:uuid:…`. */
  id: string;
  manifest: string;
  canvas: string;
  canvasLabel: string;
  /** Canvas coordinates; null = the whole canvas. */
  region: Rect | null;
  imageService?: string;
  /** The same region in native pixels, exactly as it was drawn. */
  imageRegion?: Rect;
  /** Native size of the image when the fragment was made. */
  imageSize?: { w: number; h: number };
  caption: string;
  transcription?: string;
  /** ISO date. */
  retrieved: string;
  manifestSha256?: string;
}

/** `unchanged`, or what happened to the source since. */
export type UpstreamStatus = "unchanged" | "changed" | "removed";
