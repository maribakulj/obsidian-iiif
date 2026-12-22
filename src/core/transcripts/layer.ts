import type { Rect } from "../iiif/types.ts";

export interface TextWord {
  text: string;
  rect: Rect | null;
  /** The word is cut by the end of the line. */
  cut?: "start" | "end";
  /** The whole word, when the source gives it. */
  whole?: string;
}

export interface TextLine {
  /** Text as printed, hyphen included. */
  text: string;
  rect: Rect | null;
  words: TextWord[];
  /** Index of the paragraph or block the line belongs to. */
  block: number;
}

/** Text of one page with, when known, the position of lines and words. */
export interface TextLayer {
  /** Size of the coordinate space, in the units of the source. */
  width?: number;
  height?: number;
  lines: TextLine[];
}

/**
 * Reading text: a blank line between blocks, and words cut at the end
 * of a line made whole again.
 */
export function layerToText(layer: TextLayer): string {
  const out: string[] = [];
  let carried = false;
  for (const [i, line] of layer.lines.entries()) {
    const next = layer.lines[i + 1];
    let text = line.text;
    if (carried) text = text.replace(/^\s*\S+\s*/, "");
    carried = false;
    const last = line.words[line.words.length - 1];
    const follow = next?.words[0];
    if (last?.cut === "start" && follow && (follow.cut === "end" || !follow.cut)) {
      const whole = last.whole ?? last.text + follow.text;
      text = text.replace(/\S+\s*$/, "") + whole;
      carried = true;
    }
    if (i > 0 && line.block !== layer.lines[i - 1]!.block) out.push("");
    if (text.trim().length > 0) out.push(text.trimEnd());
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function layersToText(layers: TextLayer[]): string {
  return layers.map(layerToText).filter((t) => t.length > 0).join("\n\n");
}

export function unionRect(rects: Array<Rect | null>): Rect | null {
  const known = rects.filter((r): r is Rect => r !== null);
  if (known.length === 0) return null;
  const x = Math.min(...known.map((r) => r.x));
  const y = Math.min(...known.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...known.map((r) => r.x + r.w)) - x,
    h: Math.max(...known.map((r) => r.y + r.h)) - y,
  };
}
