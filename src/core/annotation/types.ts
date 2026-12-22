/**
 * W3C Web Annotation Data Model: the subset the plugin writes. Targets
 * are canvases, regions are in canvas coordinates.
 *
 * Spec: https://www.w3.org/TR/annotation-model/
 */

export const WEB_ANNOTATION_CONTEXT = "http://www.w3.org/ns/anno.jsonld";

export interface TextualBody {
  type: "TextualBody";
  value: string;
  format: "text/plain";
  purpose?: "commenting" | "supplementing";
}

export interface FragmentSelector {
  type: "FragmentSelector";
  conformsTo: "http://www.w3.org/TR/media-frags/";
  /** e.g. `xywh=100,200,300,400` */
  value: string;
}

export interface AnnotationTarget {
  type: "SpecificResource";
  source: {
    id: string;
    type: "Canvas";
    partOf: Array<{ id: string; type: "Manifest" }>;
    /** The image the region was drawn on. */
    service?: Array<{ id: string; type: "ImageService" }>;
  };
  selector?: FragmentSelector;
}

export interface WebAnnotation {
  id: string;
  type: "Annotation";
  motivation: "commenting" | "highlighting";
  created?: string;
  body?: TextualBody[];
  target: AnnotationTarget;
}

export interface AnnotationPage {
  "@context": string;
  id: string;
  type: "AnnotationPage";
  items: WebAnnotation[];
}
