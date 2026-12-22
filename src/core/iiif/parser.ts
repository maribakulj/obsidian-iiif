/**
 * IIIF Presentation API parser. Presentation 2 documents are upgraded to
 * version 3 by `@iiif/parser`, so there is a single reading path below;
 * the result is the plugin's own small model (`./types.ts`).
 */

import { upgrade } from "@iiif/parser/upgrader";
import { idOf, isObject, readTargets, readXywh, resolveRegion, str } from "../annotation/target.ts";
import { enrichFrontmatter, titleInMetadata } from "../note/metadata-enrichment.ts";
import { htmlToText } from "../text/html.ts";
import { allLabels, pickLabel, type LanguagePickOptions } from "./language.ts";
import type {
  IIIFAnnotationSource,
  IIIFCanvas,
  IIIFCollection,
  IIIFCollectionEntry,
  IIIFImageService,
  IIIFManifest,
  IIIFMetadataPair,
  IIIFPaintedImage,
  IIIFResource,
  IIIFVersion,
  Rect,
} from "./types.ts";

export interface ParseOptions {
  /** Ordered BCP-47 tags preferred when resolving language maps. */
  preferredLanguages?: string[];
}

export class IIIFParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IIIFParseError";
  }
}

type Json = Record<string, unknown>;

// ---------- Entry points ----------

export function detectVersion(raw: unknown): IIIFVersion | null {
  if (!isObject(raw)) return null;
  for (const c of asArray(raw["@context"])) {
    if (typeof c !== "string") continue;
    // Presentation 4 keeps the version 3 structure for everything we read.
    if (/\/presentation\/[34]\//.test(c)) return "3";
    if (c.includes("/presentation/2/")) return "2";
  }
  if (typeof raw["type"] === "string" && typeof raw["id"] === "string") return "3";
  if (typeof raw["@type"] === "string" && typeof raw["@id"] === "string") return "2";
  return null;
}

export function detectKind(raw: unknown): "Manifest" | "Collection" | null {
  if (!isObject(raw)) return null;
  for (const ty of asArray(raw["type"] ?? raw["@type"])) {
    if (ty === "Manifest" || ty === "sc:Manifest") return "Manifest";
    if (ty === "Collection" || ty === "sc:Collection") return "Collection";
  }
  return null;
}

export function parseManifest(raw: unknown, opts: ParseOptions = {}): IIIFManifest {
  const { source, v3, version, id } = open(raw, "Manifest");
  const read = reader(opts);
  const metadata = parseMetadata(v3["metadata"], read);
  return {
    id,
    version,
    label: titleOf(read.text(v3["label"]), metadata) ?? fallbackLabelFromId(id),
    summary: read.text(v3["summary"], "\n\n"),
    metadata,
    thumbnail: parseThumbnail(v3["thumbnail"]),
    // The upgrade only keeps licences it knows: read the original field.
    rights: str(v3["rights"]) ?? str(asArray(source["license"])[0]),
    requiredStatement: parseRequiredStatement(v3["requiredStatement"], read),
    // For version 2 the upgrade invents a provider out of the logo.
    provider: version === "3" ? parseProvider(v3["provider"], read) : undefined,
    homepage: parseHomepage(v3["homepage"]),
    canvases: parseCanvases(v3["items"], read),
    rendering: parseResources(v3["rendering"], read),
    seeAlso: parseResources(v3["seeAlso"], read),
    raw,
  };
}

export function parseCollection(raw: unknown, opts: ParseOptions = {}): IIIFCollection {
  const { v3, version, id } = open(raw, "Collection");
  const read = reader(opts);
  const items: IIIFCollectionEntry[] = [];
  for (const item of asArray(v3["items"])) {
    if (!isObject(item)) continue;
    const itemId = idOf(item);
    const type = detectKind(item);
    if (!itemId || !type) continue;
    items.push({
      id: itemId,
      type,
      label: read.text(item["label"]) ?? fallbackLabelFromId(itemId),
      thumbnail: parseThumbnail(item["thumbnail"]),
    });
  }
  return {
    id,
    version,
    label: read.text(v3["label"]) ?? fallbackLabelFromId(id),
    summary: read.text(v3["summary"], "\n\n"),
    items,
    raw,
  };
}

function open(
  raw: unknown,
  expected: "Manifest" | "Collection",
): { source: Json; v3: Json; version: IIIFVersion; id: string } {
  const what = expected.toLowerCase();
  if (!isObject(raw)) throw new IIIFParseError(`${what} is not a JSON object`);
  const kind = detectKind(raw);
  if (kind !== expected) {
    const hint =
      kind === "Collection"
        ? "this address is a IIIF collection: use “Import collection” instead"
        : kind === "Manifest"
          ? "this address is a single manifest: use “Import manifest” instead"
          : `expected a ${expected}, got ${JSON.stringify(raw["type"] ?? raw["@type"] ?? "no type")}`;
    throw new IIIFParseError(hint);
  }
  const version = detectVersion(raw);
  if (version == null) throw new IIIFParseError("cannot detect the IIIF version");
  const id = idOf(raw);
  if (!id) throw new IIIFParseError(`missing ${what} id`);
  if (version === "3") return { source: raw, v3: raw, version, id };
  try {
    // The upgrade edits its input in place.
    const v3 = upgrade(structuredClone(raw)) as unknown as Json;
    return { source: raw, v3, version, id };
  } catch (e) {
    throw new IIIFParseError(`cannot read this version 2 ${what} (${(e as Error).message})`);
  }
}

// ---------- Text ----------

interface TextReader {
  text(value: unknown, joiner?: string): string | undefined;
}

function reader(opts: ParseOptions): TextReader {
  return {
    text(value, joiner) {
      const lang: LanguagePickOptions = { preferred: opts.preferredLanguages, joiner };
      const picked = pickLabel(value as never, lang);
      const text = picked == null ? "" : htmlToText(picked).trim();
      return text.length > 0 ? text : undefined;
    },
  };
}

function parseMetadata(raw: unknown, read: TextReader): IIIFMetadataPair[] {
  const out: IIIFMetadataPair[] = [];
  for (const entry of asArray(raw)) {
    if (!isObject(entry)) continue;
    const label = read.text(entry["label"]);
    const value = read.text(entry["value"]);
    if (!label || !value) continue;
    const pair: IIIFMetadataPair = { label, value };
    const variants = allLabels(entry["label"] as never).filter((l) => l !== label);
    if (variants.length > 0) pair.labelVariants = variants;
    out.push(pair);
  }
  return out;
}

function parseRequiredStatement(raw: unknown, read: TextReader): IIIFMetadataPair | undefined {
  if (!isObject(raw)) return undefined;
  const value = read.text(raw["value"]);
  return value ? { label: read.text(raw["label"]) ?? "Attribution", value } : undefined;
}

/**
 * Some libraries use the shelfmark as label and give the title among the
 * metadata: "BnF. Département des Manuscrits. Français 159".
 */
function titleOf(label: string | undefined, metadata: IIIFMetadataPair[]): string | undefined {
  const title = titleInMetadata(metadata);
  const { shelfmark } = enrichFrontmatter(metadata);
  if (!label || !title || !shelfmark) return label;
  const rest = label.replace(/^BnF[.,]\s*/, "").toLowerCase();
  const mark = shelfmark.toLowerCase();
  const same = mark === rest || (rest.length > 3 && mark.endsWith(` ${rest}`));
  return same ? title : label;
}

function parseProvider(raw: unknown, read: TextReader): string | undefined {
  const first = asArray(raw)[0];
  // Some add their postal address as further values.
  return isObject(first) ? read.text(first["label"], "\n")?.split("\n")[0] : undefined;
}

/** Version 2 `related` ends up here too, and may be a PDF or a data file. */
function parseHomepage(raw: unknown): string | undefined {
  for (const h of asArray(raw)) {
    if (!isObject(h) || !/^(text\/html.*)?$/i.test(str(h["format"]) ?? "")) continue;
    const id = idOf(h);
    if (id && /^https?:/i.test(id)) return id;
  }
  return undefined;
}

function parseThumbnail(raw: unknown): string | undefined {
  for (const t of asArray(raw)) {
    const id = str(t) ?? (isObject(t) ? idOf(t) : undefined);
    if (id) return id;
  }
  return undefined;
}

function parseResources(raw: unknown, read: TextReader): IIIFResource[] {
  const out: IIIFResource[] = [];
  for (const r of asArray(raw)) {
    if (typeof r === "string") {
      out.push({ id: r });
      continue;
    }
    if (!isObject(r)) continue;
    const id = idOf(r);
    if (!id) continue;
    out.push({
      id,
      label: read.text(r["label"]),
      format: str(r["format"]),
      profile: str(r["profile"]),
      type: str(r["type"] ?? r["@type"]),
    });
  }
  return out;
}

// ---------- Canvases ----------

function parseCanvases(raw: unknown, read: TextReader): IIIFCanvas[] {
  const out: IIIFCanvas[] = [];
  for (const [i, c] of asArray(raw).entries()) {
    if (!isObject(c)) continue;
    const id = idOf(c);
    if (!id) continue;
    const width = asInt(c["width"]) ?? 0;
    const height = asInt(c["height"]) ?? 0;
    const images = parseImages(c["items"], { width, height }, read);
    const first = images[0];
    const canvas: IIIFCanvas = {
      id,
      ...canvasLabel(read.text(c["label"]), i),
      width,
      height,
      imageService: first?.service,
      imageUrl: first?.imageUrl,
      thumbnail: parseThumbnail(c["thumbnail"]),
      seeAlso: parseResources(c["seeAlso"], read),
      rendering: parseResources(c["rendering"], read),
      images,
      annotations: parseAnnotationSources(c["annotations"], read),
    };
    out.push(canvas);
  }
  return out;
}

/** Unnumbered pages are often labelled "-", which says nothing in a citation. */
function canvasLabel(label: string | undefined, i: number): Pick<IIIFCanvas, "label" | "unnamed"> {
  const says = label && !/^[\s\p{Pd}._?…[\]()]*$/u.test(label);
  return says ? { label } : { label: `Image ${i + 1}`, unnamed: true };
}

function parseAnnotationSources(raw: unknown, read: TextReader): IIIFAnnotationSource[] {
  const out: IIIFAnnotationSource[] = [];
  for (const p of asArray(raw)) {
    if (typeof p === "string") out.push({ id: p });
    if (!isObject(p)) continue;
    const id = idOf(p);
    if (!id) continue;
    const embedded = Array.isArray(p["items"]) && p["items"].length > 0 ? p : undefined;
    out.push({ id, label: read.text(p["label"]), embedded });
  }
  return out;
}

function parseImages(
  pages: unknown,
  canvas: { width: number; height: number },
  read: TextReader,
): IIIFPaintedImage[] {
  const out: IIIFPaintedImage[] = [];
  for (const page of asArray(pages)) {
    if (!isObject(page)) continue;
    for (const anno of asArray(page["items"])) {
      if (!isObject(anno) || !asArray(anno["motivation"]).includes("painting")) continue;
      const place = readTargets(anno["target"])[0];
      const region = place?.region && resolveRegion(place.region, canvas);
      const target = region && !coversCanvas(region, canvas) ? region : undefined;
      const lost = place?.unreadableSelector || place?.approximate || (place?.region && !region);
      for (const image of bodyImages(anno["body"], read)) {
        out.push({
          ...image,
          ...(target ? { target } : {}),
          ...(lost ? { unmappable: "The manifest places this image in a way the plugin cannot read" } : {}),
        });
      }
    }
  }
  return out;
}

function coversCanvas(r: Rect, c: { width: number; height: number }): boolean {
  return r.x === 0 && r.y === 0 && r.w >= c.width && r.h >= c.height;
}

/** Flatten `Choice`, lists and cropped images into plain images. */
function bodyImages(body: unknown, read: TextReader): IIIFPaintedImage[] {
  if (Array.isArray(body)) return body.flatMap((b) => bodyImages(b, read));
  if (typeof body === "string") return [{ imageUrl: body }];
  if (!isObject(body)) return [];
  const type = str(body["type"]);
  if (type === "Choice") return asArray(body["items"]).flatMap((b) => bodyImages(b, read));
  if (body["source"] != null) {
    const shown = asArray(body["selector"]).map((s) => readCrop(s, body["source"]));
    return bodyImages(body["source"], read).map((image) => Object.assign({}, image, ...shown) as IIIFPaintedImage);
  }
  if (type && type !== "Image") return [];
  const service = extractImageService(body["service"]);
  const imageUrl = idOf(body);
  if (!service && !imageUrl) return [];
  const image: IIIFPaintedImage = { service, imageUrl };
  const label = read.text(body["label"]);
  if (label) image.label = label;
  return [image];
}

/** Which part of an image is shown: Image API or media fragment syntax. */
function readCrop(selector: unknown, source: unknown): Pick<IIIFPaintedImage, "crop" | "unmappable"> {
  const unmappable = "The manifest crops this image in a way the plugin cannot read";
  if (!isObject(selector)) return { unmappable };
  const rotation = str(selector["rotation"]) ?? selector["rotation"];
  if (rotation != null && rotation !== "0" && rotation !== 0) {
    return { unmappable: "The manifest shows this image rotated" };
  }
  const value = str(selector["value"]);
  if (value) {
    const r = readXywh(value);
    if (!r) return { unmappable };
    // Pixels of the file named by `source`, which may be a reduced copy.
    const w = isObject(source) ? asInt(source["width"]) : undefined;
    const h = isObject(source) ? asInt(source["height"]) : undefined;
    if (r.unit === "percent" || !w || !h) return { crop: r };
    const pct = { x: (r.x / w) * 100, y: (r.y / h) * 100, w: (r.w / w) * 100, h: (r.h / h) * 100 };
    return { crop: { unit: "percent", ...pct } };
  }
  const region = str(selector["region"]);
  if (!region || region === "full") return {};
  const m = region.match(/^(pct:)?([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/);
  if (!m) return { unmappable };
  const [x, y, w, h] = m.slice(2).map(Number) as [number, number, number, number];
  return w > 0 && h > 0 ? { crop: { unit: m[1] ? "percent" : "pixel", x, y, w, h } } : { unmappable };
}

/** Pick the image service among others (search, authentication…). */
function extractImageService(raw: unknown): IIIFImageService | undefined {
  const services = asArray(raw).filter(isObject);
  const isImage = (s: Json): boolean =>
    /image/i.test(
      [s["type"], s["@type"], s["@context"], ...asArray(s["profile"])]
        .filter((x) => typeof x === "string")
        .join(" "),
    );
  const pick = services.find(isImage) ?? services[0];
  const id = pick ? idOf(pick) : undefined;
  if (!pick || !id) return undefined;
  return {
    id: id.replace(/\/+$/, "").replace(/\/info\.json$/, ""),
    type: str(pick["type"] ?? pick["@type"]),
    profile: asArray(pick["profile"]).find((p): p is string => typeof p === "string"),
  };
}

// ---------- Tiny helpers ----------

function asArray(v: unknown): unknown[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function asInt(v: unknown): number | undefined {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : undefined;
}

function fallbackLabelFromId(id: string): string {
  try {
    const u = new URL(id);
    return `[${u.host}${u.pathname}]`;
  } catch {
    return id;
  }
}
