/**
 * Normalized internal IIIF model.
 *
 * Parser output always conforms to these types regardless of whether the
 * source manifest is IIIF Presentation API v2.1 or v3.0. The rest of the
 * plugin should never see raw manifest JSON.
 */

export type IIIFVersion = "2" | "3";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface IIIFMetadataPair {
  label: string;
  value: string;
  /** The same label in the other languages the manifest provides. */
  labelVariants?: string[];
}

export interface IIIFImageService {
  /** Base URL for the Image API (no trailing slash, no `/info.json`). */
  id: string;
  /** E.g. `ImageService2`, `ImageService3`; absent when not declared. */
  type?: string;
  /** Compliance level string (e.g. `level2`, or full URI in v2). */
  profile?: string;
}

export interface IIIFResource {
  id: string;
  label?: string;
  format?: string;
  profile?: string;
  type?: string;
}

/**
 * One image painted onto a canvas. A canvas has several when it offers
 * a choice (natural light, X-ray…) or assembles separate images.
 */
export interface IIIFPaintedImage {
  label?: string;
  service?: IIIFImageService;
  imageUrl?: string;
  /** Where the image sits on the canvas; absent = the whole canvas. */
  target?: Rect;
  /** Part of the image that is shown; absent = the whole image. */
  crop?: Rect & { unit: "pixel" | "percent" };
  /** Why regions cannot be mapped to this image, as a sentence. */
  unmappable?: string;
}

/** Annotations attached to a canvas, embedded or to be fetched. */
export interface IIIFAnnotationSource {
  id: string;
  label?: string;
  /** Present when the page is embedded in the manifest. */
  embedded?: unknown;
}

export interface IIIFCanvas {
  id: string;
  label: string;
  /** The institution gave no label: this one is ours, from the rank. */
  unnamed?: boolean;
  width: number;
  height: number;
  /** Preferred way to build Image API URLs. */
  imageService?: IIIFImageService;
  /** Fallback: a direct image URL when no service is declared. */
  imageUrl?: string;
  thumbnail?: string;
  seeAlso: IIIFResource[];
  rendering?: IIIFResource[];
  /** Every painted image; `imageService` is that of the first one. */
  images?: IIIFPaintedImage[];
  annotations?: IIIFAnnotationSource[];
}

export interface IIIFManifest {
  id: string;
  version: IIIFVersion;
  label: string;
  summary?: string;
  metadata: IIIFMetadataPair[];
  thumbnail?: string;
  /** License/rights URI. */
  rights?: string;
  /** v3 `requiredStatement`, or v2 `attribution` mapped in. */
  requiredStatement?: IIIFMetadataPair;
  /** Public page of the object, to be read by people. */
  homepage?: string;
  /** v3 provider label, if any. */
  provider?: string;
  canvases: IIIFCanvas[];
  rendering: IIIFResource[];
  seeAlso: IIIFResource[];
  /** Original manifest JSON for advanced consumers. Not serialized. */
  raw: unknown;
}

export interface IIIFCollectionEntry {
  id: string;
  type: "Manifest" | "Collection";
  label: string;
  thumbnail?: string;
}

export interface IIIFCollection {
  id: string;
  version: IIIFVersion;
  label: string;
  summary?: string;
  items: IIIFCollectionEntry[];
  raw: unknown;
}
