import { normalizePath, type TFile, TFolder, type Vault } from "obsidian";
import { sanitize, uniquify } from "../core/note/filename.ts";

/**
 * Paths promised to a file that is still being prepared. Without this,
 * two imports running side by side pick the same free name.
 */
const reserved = new WeakMap<Vault, Set<string>>();

export interface Reservation {
  path: string;
  /** File name without folder and extension. */
  stem: string;
  release(): void;
}

export function reservePath(vault: Vault, folder: string, stem: string, ext: string): Reservation {
  let held = reserved.get(vault);
  if (!held) reserved.set(vault, (held = new Set()));
  const taken = held;
  const base = normalizePath(`${folder ? folder + "/" : ""}${stem}${ext}`);
  // Most desktop file systems ignore case: "bible.md" collides with "Bible.md".
  const parent = folder ? vault.getAbstractFileByPath(folder) : vault.getRoot();
  const siblings = new Set(
    parent instanceof TFolder ? parent.children.map((c) => c.path.toLowerCase()) : [],
  );
  const path = uniquify(base, (p) => {
    const key = p.toLowerCase();
    return taken.has(key) || siblings.has(key) || vault.getAbstractFileByPath(p) != null;
  });
  const key = path.toLowerCase();
  taken.add(key);
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    path,
    stem: name.slice(0, name.length - ext.length),
    release: () => void taken.delete(key),
  };
}

/** Create a text file under a name that is free, whatever happens meanwhile. */
export async function createUnique(
  vault: Vault,
  folder: string,
  stem: string,
  ext: string,
  content: string,
): Promise<TFile> {
  const r = reservePath(vault, folder, stem, ext);
  try {
    return await vault.create(r.path, content);
  } finally {
    r.release();
  }
}

export async function ensureFolder(vault: Vault, raw: string): Promise<string> {
  const path = sanitizeFolder(raw);
  if (path === "") return "";
  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFolder) return path;
  if (existing) throw new Error(`cannot create the folder “${path}”: a file has that name`);
  try {
    await vault.createFolder(path);
  } catch (e) {
    // Another import may have created it in the meantime.
    if (!/exist/i.test((e as Error).message)) throw e;
  }
  return path;
}

/** Nested folders are allowed; each segment is sanitized. */
export function sanitizeFolder(raw: string): string {
  return raw
    .split(/[\\/]+/)
    // Leading underscores are kept: `_attachments` is a common convention.
    .map((seg) => sanitize(seg))
    .filter((s) => s.length > 0)
    .join("/");
}
