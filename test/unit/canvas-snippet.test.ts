import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCanvasSnippet } from "../../src/core/note/canvas-snippet.ts";
import { parseImageInfo } from "../../src/core/iiif/image-info.ts";
import type { IIIFCanvas } from "../../src/core/iiif/types.ts";

function fakeCanvas(over: Partial<IIIFCanvas> = {}): IIIFCanvas {
  return {
    id: "https://example.org/canvas/1",
    label: "f. 1r",
    width: 3000,
    height: 4000,
    imageService: { id: "https://example.org/iiif/3/abc" },
    seeAlso: [],
    ...over,
  };
}

describe("buildCanvasSnippet", () => {
  it("uses the Image API width URL when a service is available", () => {
    const s = buildCanvasSnippet(fakeCanvas(), { width: 800 });
    assert.equal(
      s,
      "![f. 1r](https://example.org/iiif/3/abc/full/800,/0/default.jpg)",
    );
  });

  it("uses the canvas label as default caption", () => {
    const s = buildCanvasSnippet(fakeCanvas({ label: "miniature" }), { width: 400 });
    assert.ok(s.startsWith("![miniature]"));
  });

  it("overrides caption when provided", () => {
    const s = buildCanvasSnippet(fakeCanvas(), {
      width: 400,
      caption: "custom",
    });
    assert.ok(s.startsWith("![custom]"));
  });

  it("falls back to imageUrl when no service is declared", () => {
    const s = buildCanvasSnippet(
      fakeCanvas({ imageService: undefined, imageUrl: "https://example.org/static.jpg" }),
      { width: 400 },
    );
    assert.equal(s, "![f. 1r](https://example.org/static.jpg)");
  });

  it("falls back to thumbnail if no service and no imageUrl", () => {
    const s = buildCanvasSnippet(
      fakeCanvas({ imageService: undefined, imageUrl: undefined, thumbnail: "https://example.org/thumb.jpg" }),
      { width: 400 },
    );
    assert.equal(s, "![f. 1r](https://example.org/thumb.jpg)");
  });

  it("throws when the canvas has no usable URL at all", () => {
    assert.throws(() =>
      buildCanvasSnippet(
        fakeCanvas({ imageService: undefined, imageUrl: undefined, thumbnail: undefined }),
        { width: 400 },
      ),
    );
  });

  it("respects v2 size semantics (no caret, plain size)", () => {
    const s = buildCanvasSnippet(
      fakeCanvas({ imageService: { id: "https://example.org/iiif/2/abc" } }),
      { width: 400 },
    );
    assert.ok(s.includes("/full/400,/0/default.jpg"));
    assert.ok(!s.includes("^"));
  });
});

describe("buildCanvasSnippet with info.json", () => {
  const info = parseImageInfo({
    "@context": "http://iiif.io/api/image/2/context.json",
    width: 3000,
    height: 4000,
    profile: ["http://iiif.io/api/image/2/level1.json", { maxWidth: 200 }],
  });

  it("respects the maximum width the server announces", () => {
    const s = buildCanvasSnippet(fakeCanvas(), { width: 800, info });
    assert.ok(s.includes("/full/150,/0/default.jpg"), s);
  });
});
