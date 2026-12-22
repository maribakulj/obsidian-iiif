import type { Rect } from "../iiif/types.ts";
import { sha256 } from "../util/hash.ts";
import {
  WEB_ANNOTATION_CONTEXT,
  type AnnotationPage,
  type TextualBody,
  type WebAnnotation,
} from "./types.ts";

export interface AnnotationInput {
  /** Stable identifier: exporting twice must give the same one. */
  id: string;
  manifestUrl: string;
  canvasId: string;
  /** Which image of the canvas, when it has several. */
  imageService?: string;
  /** Canvas coordinates; null for the whole canvas. */
  region: Rect | null;
  comment?: string;
  transcription?: string;
  created?: string;
}

/** Annotations may come from several manifests: each names its own. */
export function buildAnnotationPage(pageId: string, inputs: AnnotationInput[]): AnnotationPage {
  return {
    "@context": WEB_ANNOTATION_CONTEXT,
    id: pageId,
    type: "AnnotationPage",
    items: inputs.map(buildAnnotation),
  };
}

function buildAnnotation(a: AnnotationInput): WebAnnotation {
  const body: TextualBody[] = [];
  if (a.comment) {
    body.push({ type: "TextualBody", value: a.comment, format: "text/plain", purpose: "commenting" });
  }
  if (a.transcription) {
    body.push({ type: "TextualBody", value: a.transcription, format: "text/plain", purpose: "supplementing" });
  }
  return {
    id: a.id,
    type: "Annotation",
    motivation: body.length > 0 ? "commenting" : "highlighting",
    ...(a.created ? { created: a.created } : {}),
    ...(body.length > 0 ? { body } : {}),
    target: {
      type: "SpecificResource",
      source: {
        id: a.canvasId,
        type: "Canvas",
        partOf: [{ id: a.manifestUrl, type: "Manifest" }],
        ...(a.imageService ? { service: [{ id: a.imageService, type: "ImageService" }] } : {}),
      },
      ...(a.region
        ? {
            selector: {
              type: "FragmentSelector",
              conformsTo: "http://www.w3.org/TR/media-frags/",
              value: formatXywh(a.region),
            },
          }
        : {}),
    },
  };
}

export function formatXywh(r: Rect): string {
  return `xywh=${r.x},${r.y},${r.w},${r.h}`;
}

export function serializeAnnotationPage(page: AnnotationPage): string {
  return JSON.stringify(page, null, 2) + "\n";
}

/** UUID derived from content: the same seed always gives the same id. */
export async function stableUuid(seed: string): Promise<string> {
  const h = await sha256(seed);
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
