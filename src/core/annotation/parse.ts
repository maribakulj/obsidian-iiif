/**
 * Read a Web Annotation document (page, single annotation, array, IIIF
 * version 2 annotation list, or a manifest with embedded annotations)
 * into a flat list. Whatever cannot be used is reported, never dropped
 * in silence.
 */

import { htmlToText } from "../text/html.ts";
import { idOf, isObject, readPartOf, readTargets, str, type TargetRegion } from "./target.ts";

export class AnnotationParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnnotationParseError";
  }
}

export interface ParsedAnnotation {
  id?: string;
  /** First textual body, as plain text; may be empty. */
  body: string;
  /** Transcribed text (`supplementing` purpose), when separate from the body. */
  transcription?: string;
  canvasId: string;
  manifestId?: string;
  /** Image the annotation was made on, when it says so. */
  imageService?: string;
  /** Null when the annotation is about the whole canvas. */
  region: TargetRegion | null;
  /** The region is the bounding box of a more complex shape. */
  approximate?: boolean;
  motivation?: string;
  created?: string;
}

export interface SkippedAnnotation {
  id?: string;
  reason: string;
}

export interface AnnotationDocument {
  annotations: ParsedAnnotation[];
  skipped: SkippedAnnotation[];
}

export function parseAnnotationDocument(raw: unknown): AnnotationDocument {
  const documents = (Array.isArray(raw) ? raw : [raw]).filter(isObject);
  if (documents.length === 0) {
    throw new AnnotationParseError("the document is not a JSON object or a list of objects");
  }
  const out: AnnotationDocument = { annotations: [], skipped: [] };
  for (const doc of documents) {
    const inherited = readPartOf(doc) ?? (typeOf(doc) === "Manifest" ? idOf(doc) : undefined);
    for (const a of collectAnnotations(doc)) readOne(a, inherited, out);
  }
  return out;
}

function collectAnnotations(doc: Record<string, unknown>): Record<string, unknown>[] {
  const nested = (v: unknown): Record<string, unknown>[] =>
    (Array.isArray(v) ? v : v == null ? [] : [v]).filter(isObject);
  switch (typeOf(doc)) {
    case "Annotation":
      return [doc];
    case "AnnotationPage":
    case "AnnotationList":
      return nested(doc["items"] ?? doc["resources"]);
    case "AnnotationCollection":
      return nested(doc["items"] ?? doc["first"]).flatMap(collectAnnotations);
    case "Manifest":
      return nested(doc["items"])
        .flatMap((canvas) => nested(canvas["annotations"]))
        .flatMap(collectAnnotations);
    default:
      return doc["target"] ?? doc["on"] ? [doc] : [];
  }
}

/** Type without its v2 prefix (`sc:AnnotationList` → `AnnotationList`). */
function typeOf(doc: Record<string, unknown>): string {
  const t = doc["type"] ?? doc["@type"];
  return (str(Array.isArray(t) ? t[0] : t) ?? "").replace(/^\w+:/, "");
}

function readOne(
  anno: Record<string, unknown>,
  inheritedManifest: string | undefined,
  out: AnnotationDocument,
): void {
  const id = idOf(anno);
  const targets = readTargets(anno["target"] ?? anno["on"]);
  if (targets.length === 0) {
    out.skipped.push({ id, reason: "no readable target" });
    return;
  }
  const motivation = readMotivation(anno["motivation"]);
  const { body, transcription } = readBodies(anno["body"] ?? anno["resource"] ?? anno["bodyValue"]);
  for (const t of targets) {
    if (t.unreadableSelector) {
      out.skipped.push({ id, reason: "region written in an unsupported form" });
      continue;
    }
    out.annotations.push({
      id,
      body,
      ...(transcription ? { transcription } : {}),
      canvasId: t.canvasId,
      manifestId: t.manifestId ?? inheritedManifest,
      region: t.region,
      ...(t.imageService ? { imageService: t.imageService } : {}),
      ...(t.approximate ? { approximate: true } : {}),
      motivation,
      created: str(anno["created"]),
    });
  }
}

function readBodies(raw: unknown): { body: string; transcription?: string } {
  let body = "";
  let tag = "";
  let transcription: string | undefined;
  for (const b of Array.isArray(raw) ? raw : [raw]) {
    const o = isObject(b) ? b : undefined;
    const value = typeof b === "string" ? b : str(o?.["value"] ?? o?.["chars"] ?? o?.["cnt:chars"]);
    if (!value) continue;
    // Declared plain text is taken literally: scholars write <erat>.
    const plain = str(o?.["format"])?.toLowerCase().startsWith("text/plain");
    const text = plain ? value : htmlToText(value);
    const purpose = str(o?.["purpose"]);
    if (purpose === "tagging") tag ||= text;
    else if (purpose === "supplementing") transcription ??= text;
    else body ||= text;
  }
  return { body: body || tag, transcription };
}

function readMotivation(raw: unknown): string | undefined {
  const first: unknown = Array.isArray(raw) ? raw[0] : raw;
  return str(first)?.toLowerCase().replace(/^\w+:/, "");
}
