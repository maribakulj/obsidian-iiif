import type { SourceFields } from "../note/source-fields.ts";
import type { IIIFCanvas, IIIFManifest } from "./types.ts";

export interface CanvasRef {
  id: string;
  label: string;
}

export interface CanvasDiff {
  added: CanvasRef[];
  removed: CanvasRef[];
  relabeled: Array<{ id: string; from: string; to: string }>;
  /** Same canvas, other image or other size: old regions may be off. */
  reimaged: CanvasRef[];
}

const UNNAMED = /^Image \d+$/;

export function diffCanvases(from: IIIFManifest, to: IIIFManifest): CanvasDiff {
  const before = new Map(from.canvases.map((c) => [c.id, c]));
  const after = new Map(to.canvases.map((c) => [c.id, c]));
  const out: CanvasDiff = { added: [], removed: [], relabeled: [], reimaged: [] };
  for (const [id, c] of after) {
    const prev = before.get(id);
    if (!prev) {
      out.added.push({ id, label: c.label });
      continue;
    }
    // "Image 12" is our own name for a page without one: it only moved.
    const named = !(UNNAMED.test(prev.label) && UNNAMED.test(c.label));
    if (named && prev.label !== c.label) out.relabeled.push({ id, from: prev.label, to: c.label });
    if (imageKey(prev) !== imageKey(c)) out.reimaged.push({ id, label: c.label });
  }
  for (const [id, c] of before) if (!after.has(id)) out.removed.push({ id, label: c.label });
  return out;
}

function imageKey(c: IIIFCanvas): string {
  const images = (c.images ?? []).map((i) => i.service?.id ?? i.imageUrl ?? "");
  return JSON.stringify([c.width, c.height, c.imageService?.id ?? c.imageUrl, ...images]);
}

export interface FieldChange {
  field: string;
  /** Value in the note today. */
  mine: string | undefined;
  /** Value in the manifest today. */
  theirs: string | undefined;
  /**
   * `update`: the note still holds the old manifest value, or nothing.
   * `conflict`: the note holds a value the manifest never gave.
   */
  kind: "update" | "conflict";
}

/**
 * Three-way comparison: what the manifest said when the note was last
 * synchronized (`base`), what the note says, what the manifest says now.
 * Only changes made by the institution are proposed. Without a base, a
 * difference may be a correction by the researcher, hence a conflict.
 */
export function diffFields(
  base: SourceFields | null,
  mine: Record<string, unknown>,
  theirs: SourceFields,
): FieldChange[] {
  const out: FieldChange[] = [];
  for (const field of new Set([...Object.keys(theirs), ...Object.keys(base ?? {})])) {
    const now = text(theirs[field]);
    const old = text(base?.[field]);
    const own = text(mine[field]);
    if (own === now || (base && now === old)) continue;
    // A field the manifest no longer provides is not a reason to lose it.
    if (now === undefined) continue;
    const untouched = own === undefined ? old === undefined : base !== null && own === old;
    out.push({ field, mine: own, theirs: now, kind: untouched ? "update" : "conflict" });
  }
  return out;
}

function text(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = Array.isArray(v)
    ? v.map(String).join("; ")
    : typeof v === "string"
      ? v
      : JSON.stringify(v);
  return s.trim() === "" ? undefined : s;
}
