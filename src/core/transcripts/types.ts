import type { IIIFResource } from "../iiif/types.ts";

export type TranscriptFormat = "alto" | "hocr" | "plain" | "unknown";

/** A text resource declared by a manifest or by one of its canvases. */
export interface TranscriptSource {
  /** Original IIIF resource. */
  resource: IIIFResource;
  /** Detected format. `unknown` entries are skipped by the fetcher. */
  format: TranscriptFormat;
  /** Where in the manifest tree this was declared. */
  scope:
    | { kind: "manifest" }
    | { kind: "canvas"; canvasId: string; canvasLabel: string; canvasIndex: number };
}
