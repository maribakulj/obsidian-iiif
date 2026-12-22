import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { buildCitation } from "../../src/core/fragment/citation.ts";
import { buildFragmentNote } from "../../src/core/fragment/note.ts";
import { readFragment, writeFragment } from "../../src/core/fragment/properties.ts";
import type { Fragment } from "../../src/core/fragment/types.ts";

const F: Fragment = {
  id: "urn:uuid:1",
  manifest: "https://x.org/m",
  canvas: "https://x.org/c/1",
  canvasLabel: "12",
  region: { x: 1.5, y: 2, w: 3, h: 4 },
  imageService: "https://x.org/i",
  imageRegion: { x: 3, y: 4, w: 6, h: 8 },
  imageSize: { w: 100, h: 200 },
  caption: "a",
  transcription: "une\nligne",
  retrieved: "2026-12-22",
  manifestSha256: "ab",
};
const NOTE = { sourceLink: "S", source: { title: "T" }, imageTarget: "i.jpg", imageProperty: "[[i.jpg]]" };

describe("fragment properties", () => {
  it("come back identical after being written to a note", () => {
    const text = buildFragmentNote(F, NOTE);
    assert.deepEqual(readFragment(parse(text.split("---\n")[1]!) as Record<string, unknown>), F);
  });

  it("a damaged selector is not read as the whole page", () => {
    const fm = { ...writeFragment(F), selector: "xywh=oops" };
    assert.equal(readFragment(fm), null);
    assert.equal(readFragment({ ...fm, selector: undefined })!.region, null);
  });

  it("hostile captions stay text", () => {
    const text = buildFragmentNote({ ...F, caption: "](x) <% tp %>\n---\n<script>" }, NOTE);
    const body = text.split("\n---\n").slice(1).join("\n---\n");
    assert.doesNotMatch(body, /<script>|<%/);
    assert.match(body, /\(i\.jpg\)/);
  });
});

describe("citation", () => {
  it("leaves out what is unknown or repeated", () => {
    assert.equal(
      buildCitation({ title: "Bible", canvasLabel: "Bible", manifest: "https://x.org/m" }),
      "Bible. https://x.org/m",
    );
  });

  it("keeps the dots of abbreviations and ellipses", () => {
    for (const title of ["Histoire de Paris...", "Works by J. R.", "Compagnie S.A.", "Lettres, etc."]) {
      assert.ok(buildCitation({ title, canvasLabel: "4", manifest: "https://x.org/m" }).startsWith(`${title}, 4`));
    }
  });

  it("does not double the full stop that ends a title", () => {
    const text = buildCitation({ title: "Wunder / von Bolle.", canvasLabel: "4", manifest: "https://x.org/m" });
    assert.equal(text, "Wunder / von Bolle, 4. https://x.org/m");
  });
});
