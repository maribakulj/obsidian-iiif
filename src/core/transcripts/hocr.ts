import type { Rect } from "../iiif/types.ts";
import { layersToText, unionRect, type TextLayer, type TextLine } from "./layer.ts";
import { tokenize } from "./xml.ts";

const LINE = /\b(ocr_line|ocrx_line|ocr_header|ocr_caption|ocr_textfloat)\b/;
const VOID = new Set(["br", "img", "hr", "meta", "link", "input", "wbr", "area", "col"]);
const SKIPPED = new Set(["script", "style", "head"]);

type Role = "page" | "block" | "line" | "word" | "skip" | undefined;

/**
 * Read an hOCR document: one layer per `ocr_page`. Text outside any
 * declared line is kept as unpositioned lines when there is nothing else.
 */
export function parseHocr(html: string): TextLayer[] {
  const layers: TextLayer[] = [];
  const stack: Array<{ name: string; role: Role }> = [];
  let page: TextLayer | undefined;
  let line: TextLine | undefined;
  let word: { text: string; rect: Rect | null } | undefined;
  let loose = "";
  let block = 0;
  let skipping = 0;

  const currentPage = (): TextLayer => {
    if (!page) layers.push((page = { lines: [] }));
    return page;
  };
  const endWord = (): void => {
    const text = word?.text.replace(/\s+/g, " ").trim();
    if (word && line && text) line.words.push({ text, rect: word.rect });
    word = undefined;
  };
  const endLine = (): void => {
    endWord();
    if (line) {
      line.text = line.text.replace(/\s+/g, " ").trim();
      line.rect ??= unionRect(line.words.map((w) => w.rect));
      const last = line.words[line.words.length - 1];
      if (last && /[\u00ad¬]$/.test(last.text)) {
        last.cut = "start";
        last.text = last.text.slice(0, -1);
        line.text = line.text.slice(0, -1) + "-";
      }
      if (line.text) currentPage().lines.push(line);
    }
    line = undefined;
  };
  const end = (role: Role): void => {
    if (role === "word") endWord();
    if (role === "line") endLine();
    if (role === "block") {
      endLine();
      block++;
    }
    if (role === "page") {
      endLine();
      page = undefined;
    }
    if (role === "skip") skipping--;
  };

  for (const t of tokenize(html)) {
    if (t.type === "text") {
      if (skipping > 0) continue;
      if (word) word.text += t.text;
      if (line) line.text += t.text;
      else loose += t.text;
      continue;
    }
    if (t.type === "close") {
      const at = stack.map((e) => e.name).lastIndexOf(t.name);
      if (at < 0) continue;
      while (stack.length > at) end(stack.pop()!.role);
      if (/^(p|div|li|tr|h[1-6])$/.test(t.name)) loose += "\n";
      continue;
    }
    if (VOID.has(t.name) || t.selfClosing) {
      if (t.name === "br") {
        loose += "\n";
        if (line) {
          const { rect } = line;
          endLine();
          line = { text: "", rect, words: [], block };
        }
      }
      continue;
    }
    const cls = t.attrs["class"] ?? "";
    let role: Role;
    if (SKIPPED.has(t.name)) {
      role = "skip";
      skipping++;
    } else if (/\bocr_page\b/.test(cls)) {
      role = "page";
      endLine();
      const r = bbox(t.attrs["title"]);
      layers.push((page = {
        width: r ? r.x + r.w : undefined,
        height: r ? r.y + r.h : undefined,
        lines: [],
      }));
    } else if (/\bocr_par\b/.test(cls)) {
      role = "block";
    } else if (LINE.test(cls)) {
      role = "line";
      endLine();
      line = { text: "", rect: bbox(t.attrs["title"]), words: [], block };
    } else if (/\bocrx?_word\b/.test(cls)) {
      role = "word";
      endWord();
      word = { text: "", rect: bbox(t.attrs["title"]) };
      if (line && line.text && !/\s$/.test(line.text)) line.text += " ";
    }
    stack.push({ name: t.name, role });
  }
  endLine();

  if (layers.every((l) => l.lines.length === 0) && loose.trim()) {
    const lines = loose.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    return [{ lines: lines.map((text) => ({ text, rect: null, words: [], block: 0 })) }];
  }
  return layers;
}

export function hocrToText(html: string): string {
  return layersToText(parseHocr(html));
}

/** `title="bbox x0 y0 x1 y1; …"` */
function bbox(title: string | undefined): Rect | null {
  const m = title?.match(/\bbbox\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/);
  if (!m) return null;
  const [x0, y0, x1, y1] = m.slice(1).map(Number) as [number, number, number, number];
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
