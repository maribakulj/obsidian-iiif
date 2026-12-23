import { TFile, TFolder, type Vault } from "obsidian";
import type { PluginContext } from "../context.ts";
import { HttpError, type RequestOptions } from "../core/http/client.ts";
import { manifestAddress, pageAt, type Place, placeOf } from "../core/iiif/address.ts";
import { parseManifest } from "../core/iiif/parser.ts";
import type { IIIFCanvas, IIIFManifest, Rect } from "../core/iiif/types.ts";
import { readWebPage } from "../core/iiif/web-page.ts";
import { sha256 } from "../core/util/hash.ts";
import { ensureFolder } from "./files.ts";

export interface LoadedManifest {
  manifest: IIIFManifest;
  url: string;
  /** Exact text received from the server. */
  text: string;
  /** What the address showed, when it was that of a page being read. */
  start?: { canvas: IIIFCanvas; box?: Rect; caption?: string };
}

export async function loadManifest(
  ctx: PluginContext,
  url: string,
  opts: RequestOptions = {},
): Promise<LoadedManifest> {
  const address = manifestAddress(url);
  const { data, text } = await ctx.http.json(address, opts);
  const manifest = parseManifest(data, { preferredLanguages: ctx.settings.preferredLanguages });
  return { manifest, url: address, text };
}

/**
 * Open what the user is looking at: the address of a manifest, of a
 * reading room, or of any page that links its manifest. Only for an
 * address the user gives. A saved one goes through `loadManifest`, which
 * never replaces a document by another.
 */
export async function openAddress(
  ctx: PluginContext,
  url: string,
  opts: RequestOptions = {},
): Promise<LoadedManifest> {
  const place = placeOf(url);
  if (place) return openPlace(ctx, place, opts);
  // The number of a visit has no place in a request.
  const address = url.trim().replace(/;jsessionid=[^?#]*/i, "");
  try {
    return await loadManifest(ctx, address, opts);
  } catch (e) {
    if (!(e instanceof HttpError) || !e.page) throw e;
    return openPlace(ctx, readWebPage(e.page, address), opts);
  }
}

async function openPlace(ctx: PluginContext, place: Place, opts: RequestOptions): Promise<LoadedManifest> {
  const [best, ...others] = place.manifests;
  let source: LoadedManifest;
  try {
    source = await loadManifest(ctx, best!, opts);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404 || others.length === 0) throw e;
    return openPlace(ctx, { ...place, manifests: others }, opts);
  }
  const canvas = pageAt(place.view, source.manifest.canvases);
  return canvas ? { ...source, start: { canvas, box: place.box, caption: place.caption } } : source;
}

// ---------- Source notes ----------

export function frontmatterOf(ctx: PluginContext, file: TFile): Record<string, unknown> {
  return ctx.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
}

export function textField(fm: Record<string, unknown>, key: string): string | undefined {
  const v = fm[key];
  if (typeof v === "number") return String(v);
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;
}

export interface SourceNote {
  file: TFile;
  url: string;
  title: string;
  /** Address of a picture that can be shown. */
  thumbnail?: string;
}

/** Every note created by a manifest import, wherever it was moved; last used first. */
export function listSourceNotes(ctx: PluginContext): SourceNote[] {
  const out: SourceNote[] = [];
  const used = new Map<string, number>();
  const use = (url: string, file: TFile): void =>
    void used.set(comparable(url), Math.max(used.get(comparable(url)) ?? 0, file.stat.ctime));
  for (const file of ctx.app.vault.getMarkdownFiles()) {
    const fm = frontmatterOf(ctx, file);
    const url = textField(fm, "iiif_manifest");
    if (url) {
      out.push({ file, url, title: textField(fm, "title") ?? file.basename, thumbnail: thumbnailOf(ctx, file, fm) });
    }
    const quoted = url ?? textField(fm, "manifest");
    if (quoted) use(quoted, file);
  }
  const when = (n: SourceNote): number => used.get(comparable(n.url)) ?? 0;
  return out.sort((a, b) => when(b) - when(a) || a.title.localeCompare(b.title));
}

function thumbnailOf(ctx: PluginContext, file: TFile, fm: Record<string, unknown>): string | undefined {
  const copy = textField(fm, "iiif_thumbnail_local");
  const local = copy && ctx.app.metadataCache.getFirstLinkpathDest(copy, file.path);
  if (local) return ctx.app.vault.getResourcePath(local);
  const remote = textField(fm, "iiif_thumbnail");
  return remote && /^https?:/i.test(remote) ? remote : undefined;
}

/** An address of a library the plugin knows, or of a document of the vault. */
export function isTrustedAddress(ctx: PluginContext, url: string): boolean {
  return (
    placeOf(url) !== null ||
    /^https:\/\/mandragore\.bnf\.fr\//i.test(url.trim()) ||
    findSourceNote(ctx, url.trim()) !== null
  );
}

/**
 * Notes written in this session. Obsidian indexes a new file a moment
 * after it is created; until then only this list knows about it.
 */
const written = new WeakMap<Vault, Map<string, TFile>>();

export function rememberSourceNote(ctx: PluginContext, urls: string[], file: TFile): void {
  const { vault } = ctx.app;
  const known = written.get(vault) ?? new Map<string, TFile>();
  written.set(vault, known);
  for (const url of urls) known.set(comparable(url), file);
}

export function findSourceNote(ctx: PluginContext, url: string, id?: string): TFile | null {
  const wanted = new Set([comparable(url), ...(id ? [comparable(id)] : [])]);
  for (const key of wanted) {
    const file = written.get(ctx.app.vault)?.get(key);
    const indexed = file && ctx.app.metadataCache.getFileCache(file) != null;
    if (file && !indexed && ctx.app.vault.getAbstractFileByPath(file.path) === file) return file;
  }
  for (const file of ctx.app.vault.getMarkdownFiles()) {
    const fm = frontmatterOf(ctx, file);
    for (const key of ["iiif_manifest", "iiif_id"]) {
      const v = textField(fm, key);
      if (v && wanted.has(comparable(v))) return file;
    }
  }
  return null;
}

function comparable(url: string): string {
  return url.trim().replace(/^https?:/i, "").replace(/\/+$/, "");
}

// ---------- Archived manifests ----------

export interface ArchivedManifest {
  path: string;
  sha256: string;
}

/**
 * Keep the manifest exactly as received. The file name carries the
 * start of its SHA-256, so the same content is only ever stored once.
 */
export async function archiveManifest(
  ctx: PluginContext,
  stem: string,
  text: string,
): Promise<ArchivedManifest> {
  const { vault } = ctx.app;
  const hash = await sha256(text);
  const known = findArchive(ctx, hash);
  if (known) return { path: known.path, sha256: hash };
  const folder = await ensureFolder(vault, ctx.settings.manifestFolder);
  const path = `${folder ? folder + "/" : ""}${stem}--${hash.slice(0, 12)}.json`;
  try {
    await vault.create(path, text);
  } catch (e) {
    // Two notes built from the same content at the same time share the copy.
    if (!/exist/i.test((e as Error).message)) throw e;
  }
  return { path, sha256: hash };
}

/** Found by its hash, so that moving or renaming the note is harmless. */
function findArchive(ctx: PluginContext, hash: string): TFile | null {
  const suffix = `--${hash.slice(0, 12)}.json`;
  const folder = ctx.app.vault.getAbstractFileByPath(ctx.settings.manifestFolder);
  const near = folder instanceof TFolder ? folder.children : [];
  for (const f of [...near, ...ctx.app.vault.getFiles()]) {
    if (f instanceof TFile && f.path.endsWith(suffix)) return f;
  }
  return null;
}

/** The archived manifest with that SHA-256, if the vault still has it. */
export async function readArchive(
  ctx: PluginContext,
  hash: string | undefined,
): Promise<IIIFManifest | null> {
  const file = hash ? findArchive(ctx, hash) : null;
  if (!file) return null;
  try {
    const text = await ctx.app.vault.read(file);
    return parseManifest(JSON.parse(text), {
      preferredLanguages: ctx.settings.preferredLanguages,
    });
  } catch {
    return null;
  }
}
