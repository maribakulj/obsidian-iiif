import type { Rect } from "../iiif/types.ts";
import { layersToText, unionRect, type TextLayer, type TextLine } from "./layer.ts";
import { tokenize } from "./xml.ts";

/** Read an ALTO document: one layer per `<Page>`. */
export function parseAlto(xml: string): TextLayer[] {
  const layers: TextLayer[] = [];
  let page: TextLayer | undefined;
  let line: TextLine | undefined;
  let block = 0;
  let hyphen: string | undefined;

  const currentPage = (): TextLayer => {
    if (!page) layers.push((page = { lines: [] }));
    return page;
  };
  const endLine = (): void => {
    // The cut may be a word of its own.
    if (line && line.words.length > 1 && /^[\u00ad\u00ac]$/.test(line.words[line.words.length - 1]!.text)) {
      line.words.pop();
      hyphen ??= "-";
    }
    if (line && line.words.length > 0) {
      const last = line.words[line.words.length - 1]!;
      // Or be written inside the word, sometimes besides `<HYP>`.
      const declared = hyphen !== undefined || last.cut === "start";
      if (/.[\u00ad\u00ac]$/.test(last.text) || (declared && /.-$/.test(last.text))) {
        last.text = last.text.slice(0, -1);
        last.cut ??= "start";
      }
      line.text = line.words.map((w) => w.text).join(" ");
      if (hyphen !== undefined && !last.cut) last.cut = "start";
      if (last.cut === "start") line.text += hyphen || "-";
      line.rect ??= unionRect(line.words.map((w) => w.rect));
      currentPage().lines.push(line);
    }
    line = undefined;
    hyphen = undefined;
  };

  for (const t of tokenize(xml)) {
    if (t.type === "text") continue;
    if (t.type === "close") {
      if (t.name === "textline") endLine();
      if (t.name === "textblock") {
        endLine();
        block++;
      }
      if (t.name === "page") page = undefined;
      continue;
    }
    switch (t.name) {
      case "page":
        endLine();
        layers.push((page = {
          width: num(t.attrs["width"]) || undefined,
          height: num(t.attrs["height"]) || undefined,
          lines: [],
        }));
        break;
      case "textline":
        endLine();
        if (!t.selfClosing) line = { text: "", rect: rectOf(t.attrs), words: [], block };
        break;
      case "string": {
        const text = t.attrs["content"];
        if (!text) break;
        line ??= { text: "", rect: null, words: [], block };
        const subs = t.attrs["subs_type"]?.toLowerCase();
        line.words.push({
          text,
          rect: rectOf(t.attrs),
          ...(subs === "hyppart1" ? { cut: "start" as const } : {}),
          ...(subs === "hyppart2" ? { cut: "end" as const } : {}),
          ...(t.attrs["subs_content"] ? { whole: t.attrs["subs_content"] } : {}),
        });
        break;
      }
      case "hyp":
        hyphen = (t.attrs["content"] ?? "-").replace(/\u00ad/g, "-");
        break;
    }
  }
  endLine();
  return layers;
}

export function altoToText(xml: string): string {
  return layersToText(parseAlto(xml));
}

function rectOf(a: Record<string, string>): Rect | null {
  const [x, y, w, h] = [num(a["hpos"]), num(a["vpos"]), num(a["width"]), num(a["height"])];
  return x !== undefined && y !== undefined && w && h ? { x, y, w, h } : null;
}

function num(v: string | undefined): number | undefined {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? n : undefined;
}
