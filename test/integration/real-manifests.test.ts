import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { extractIIIFEmbeds } from "../../src/core/annotation/extract.ts";
import { parseAnnotationDocument } from "../../src/core/annotation/parse.ts";
import { parseCollection, parseManifest } from "../../src/core/iiif/parser.ts";
import { buildManifestNote } from "../../src/core/note/builder.ts";
import { buildCanvasSnippet } from "../../src/core/note/canvas-snippet.ts";
import { deriveSourceFields } from "../../src/core/note/source-fields.ts";
import { hocrToText } from "../../src/core/transcripts/hocr.ts";
import { collectTranscripts } from "../../src/core/transcripts/detect.ts";
import { real, realManifests, realText } from "../support/fixtures.ts";

const opts = {
  manifestUrl: "https://example.org/m",
  importedAt: new Date(2026, 3, 19),
  thumbnailWidth: 400,
  insertCanvasTable: true,
  maxCanvasesInTable: 50,
};

describe("every real manifest", () => {
  for (const [name, raw] of realManifests()) {
    it(name, () => {
      const m = parseManifest(raw, { preferredLanguages: ["en"] });
      assert.ok(m.canvases.length > 0);
      for (const c of m.canvases) assert.ok(c.imageService ?? c.imageUrl, `no image: ${c.id}`);

      const note = buildManifestNote(m, opts);
      const [, yaml, body] = note.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)!;
      // What is written is exactly what is read back.
      const fm = parse(yaml!) as Record<string, unknown>;
      for (const [k, v] of Object.entries(deriveSourceFields(m, 400))) {
        assert.equal(String(fm[k]), String(v), k);
      }
      assert.equal(fm["title"], m.label.replace(/\s+/g, " ").trim());
      assert.doesNotMatch(body!.replace(/\\</g, ""), /<\/?[a-z]/i, "raw HTML in the note");

      const snippets = m.canvases.map((c) => buildCanvasSnippet(c, { width: 800 }));
      const found = extractIIIFEmbeds(snippets.join("\n\n"));
      assert.deepEqual(found.map((e) => e.caption), m.canvases.map((c) => c.label.trim()));
    });
  }
});

describe("particular shapes", () => {
  it("offers every image of a choice", () => {
    const [c] = parseManifest(real("cookbook-choice")).canvases;
    assert.deepEqual(c!.images!.map((i) => i.label), ["Natural Light", "X-Ray"]);
  });

  it("knows where each image of a composition sits", () => {
    const [c] = parseManifest(real("cookbook-composition")).canvases;
    assert.equal(c!.images!.length, 2);
    assert.equal(c!.images![0]!.target, undefined);
    assert.deepEqual(c!.images![1]!.target, { x: 3949, y: 994, w: 1091, h: 1232 });
  });

  it("reads the lines of a newspaper page", () => {
    const { annotations, skipped } = parseAnnotationDocument(real("cookbook-newspaper-lines"));
    assert.equal(annotations.length, 12);
    assert.equal(skipped.length, 0);
    assert.ok(annotations.every((a) => a.region && a.body));
  });

  it("reads an annotation drawn as a shape", () => {
    const { annotations } = parseAnnotationDocument(real("cookbook-shape-annotation"));
    assert.equal(annotations.length, 1);
    assert.ok(annotations[0]!.region!.w > 0);
    assert.equal(annotations[0]!.approximate, true);
  });

  it("finds the texts of the Internet Archive and Munich", () => {
    const formats = (name: string): string[] =>
      collectTranscripts(parseManifest(real(name)))
        .filter((t) => t.format !== "unknown")
        .map((t) => `${t.format} ${t.resource.id.split("/").pop()}`);
    assert.deepEqual(formats("internet-archive").sort(), [
      "hocr platowithenglish04platuoft_hocr.html",
      "plain platowithenglish04platuoft_djvu.txt",
    ]);
    assert.ok(formats("munich-mdz").some((f) => f.startsWith("hocr")));
    assert.ok(formats("wellcome").some((f) => f.startsWith("alto")));
  });

  it("reads Tesseract output, single quotes included", () => {
    const text = hocrToText(realText("tesseract.hocr"));
    assert.ok(text.length > 10);
    assert.doesNotMatch(text, /[<>]|bbox/);
  });

  it("reads a real version 2 collection", () => {
    const c = parseCollection(real("e-codices-collection"));
    assert.ok(c.items.length >= 5);
  });
});
