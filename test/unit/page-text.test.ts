import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpClient } from "../../src/core/http/client.ts";
import { parseManifest } from "../../src/core/iiif/parser.ts";
import type { IIIFManifest, Rect } from "../../src/core/iiif/types.ts";
import type { TextLayer, TextLine } from "../../src/core/transcripts/layer.ts";
import { lineRegion, loadPageText, textInRegion, toCanvas } from "../../src/core/transcripts/page-text.ts";
import { real, realText } from "../support/fixtures.ts";

const encode = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;

/** Client that serves the given addresses and refuses the others. */
function serve(web: Record<string, string>): HttpClient {
  return new HttpClient({
    sleep: () => Promise.resolve(),
    request: async ({ url }) => {
      const text = web[url] ?? "";
      return { status: url in web ? 200 : 404, headers: {}, text, arrayBuffer: encode(text) };
    },
  });
}

function word(text: string, x: number, extra = {}) {
  return { text, rect: { x, y: 0, w: 10, h: 10 }, ...extra };
}

describe("text of real pages", () => {
  const last = (m: IIIFManifest) => m.canvases[m.canvases.length - 1]!;
  const sizeOf = (c: { width: number; height: number }) => ({ w: c.width, h: c.height });

  it("Wellcome: ALTO", async () => {
    const m = parseManifest(real("wellcome"));
    const c = last(m);
    const layer = await loadPageText(serve({ [c.seeAlso[0]!.id]: realText("wellcome.alto.xml") }), m, c, sizeOf(c));
    // Same place as in the annotations Wellcome publishes for this page.
    assert.deepEqual(lineRegion(layer!.lines[0]!, sizeOf(c)), { x: 111, y: 171, w: 2142, h: 70 });
    assert.match(layer!.lines[0]!.text, /^Schon die Gelehrten vergangener Zeiten/);
    const first = layer!.lines[0]!.words[0]!.rect!;
    assert.equal(textInRegion(layer!, first), "Schon");
  });

  it("Munich: hOCR", async () => {
    const m = parseManifest(real("munich-mdz"));
    const c = last(m);
    const layer = await loadPageText(serve({ [c.seeAlso[0]!.id]: realText("munich-mdz.hocr") }), m, c, sizeOf(c));
    assert.equal(layer!.lines[0]!.text, "Inhalts Verzeichniß");
    for (const l of layer!.lines) assert.equal(textInRegion(layer!, lineRegion(l, sizeOf(c))!), l.text);
  });

  it("falls back to annotations when the ALTO file is missing", async () => {
    const m = parseManifest(real("wellcome"));
    const c = last(m);
    const page = {
      type: "AnnotationPage",
      items: [
        { type: "Annotation", motivation: "supplementing", body: { type: "TextualBody", value: "Zeile" }, target: `${c.id}#xywh=1,2,30,4` },
        { type: "Annotation", motivation: "commenting", body: { type: "TextualBody", value: "a remark" }, target: `${c.id}#xywh=1,2,30,4` },
      ],
    };
    const http = serve({ [c.annotations![0]!.id]: JSON.stringify(page) });
    const layer = await loadPageText(http, m, c, sizeOf(c));
    assert.deepEqual(layer!.lines.map((l) => l.text), ["Zeile"]);
    await assert.rejects(loadPageText(serve({}), m, c, sizeOf(c)), /Not found|404/i);
  });
});

describe("tall annotations", () => {
  it("are kept when they hold a column or a marginal note", async () => {
    const id = "https://x.org/c";
    const page = {
      id: "https://x.org/a",
      type: "AnnotationPage",
      items: [["Paris, 3 janvier. Le ministre a reçu", "40,100,280,1200"], ["nota", "900,100,30,90"]].map(([value, at]) => ({
        type: "Annotation", motivation: "supplementing", body: { type: "TextualBody", value }, target: `${id}#xywh=${at}`,
      })),
    };
    const m = parseManifest({
      "@context": "http://iiif.io/api/presentation/3/context.json", id: "https://x.org/m", type: "Manifest", label: { none: ["M"] },
      items: [{ id, type: "Canvas", width: 1000, height: 1400, items: [], annotations: [page] }],
    });
    const layer = await loadPageText(serve({}), m, m.canvases[0]!, { w: 1000, h: 1400 });
    assert.equal(layer!.lines.length, 2);
  });
});

describe("scaling to the canvas", () => {
  const layer = (width: number | undefined, height: number | undefined, rect: Rect): TextLayer => ({
    width,
    height,
    lines: [{ text: "a", rect, words: [], block: 0 }],
  });
  const size = { w: 1000, h: 1400 };

  it("uses the size declared by the file, whatever its unit", () => {
    const l = toCanvas(layer(2000, 2800, { x: 200, y: 400, w: 600, h: 80 }), size)!;
    assert.deepEqual(l.lines[0]!.rect, { x: 100, y: 200, w: 300, h: 40 });
  });

  it("gives up when the text belongs to another picture", () => {
    assert.equal(toCanvas(layer(2800, 2000, { x: 0, y: 0, w: 10, h: 10 }), size), null);
    assert.equal(toCanvas(layer(undefined, undefined, { x: 3000, y: 0, w: 10, h: 10 }), size), null);
  });
});

describe("text in a region", () => {
  const line = (text: string, y: number, words: TextLine["words"] = []): TextLine => ({
    text,
    rect: { x: 0, y, w: 100, h: 10 },
    words: words.map((w) => ({ ...w, rect: { ...w.rect!, y } })),
    block: 0,
  });

  it("takes only the words inside", () => {
    const layer = { lines: [line("un deux trois", 0, [word("un", 0), word("deux", 40), word("trois", 80)])] };
    assert.equal(textInRegion(layer, { x: 30, y: 0, w: 40, h: 10 }), "deux");
  });

  it("makes a word cut over two selected lines whole again", () => {
    const layer = {
      lines: [
        line("la mai-", 0, [word("la", 0), word("mai", 40, { cut: "start" })]),
        line("son rouge", 20, [word("son", 0, { cut: "end" }), word("rouge", 40)]),
      ],
    };
    assert.equal(textInRegion(layer, { x: 0, y: 0, w: 100, h: 40 }), "la maison\nrouge");
    assert.equal(textInRegion(layer, { x: 0, y: 0, w: 100, h: 12 }), "la mai-");
  });

  it("without word positions, takes lines mostly inside, or the line around a small region", () => {
    const layer = { lines: [line("un", 0), line("deux", 20)] };
    assert.equal(textInRegion(layer, { x: 0, y: 0, w: 60, h: 22 }), "un");
    assert.equal(textInRegion(layer, { x: 40, y: 22, w: 5, h: 5 }), "deux");
    assert.equal(textInRegion(layer, { x: 40, y: 12, w: 5, h: 5 }), "");
  });
});
