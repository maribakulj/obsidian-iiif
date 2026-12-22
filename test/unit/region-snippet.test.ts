import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildRegionSnippet } from "../../src/core/note/region-snippet.ts";

const SVC = "https://example.org/iiif/3/ms-42-f001r";

describe("buildRegionSnippet", () => {
  it("emits a Markdown image embed with a v3 Image API URL", () => {
    const s = buildRegionSnippet({
      service: SVC,
      region: { x: 100, y: 200, w: 800, h: 600 },
      width: 500,
      caption: "marginalia",
    });
    assert.equal(
      s,
      `![marginalia](${SVC}/100,200,800,600/500,/0/default.jpg)`,
    );
  });

  it("works for v2 services too", () => {
    const s = buildRegionSnippet({
      service: "https://example.org/iiif/2/ms",
      region: { x: 0, y: 0, w: 10, h: 10 },
      width: 5,
    });
    assert.ok(s.includes("/0,0,10,10/5,/0/default.jpg"));
    // No upscale caret, no v3 prefix
    assert.ok(!s.includes("^"));
  });

  it("defaults to an empty caption when none is given", () => {
    const s = buildRegionSnippet({
      service: SVC,
      region: { x: 1, y: 2, w: 3, h: 4 },
      width: 50,
    });
    assert.ok(s.startsWith("![]("));
  });

  it("sanitizes newlines out of the caption (markdown safety)", () => {
    const s = buildRegionSnippet({
      service: SVC,
      region: { x: 0, y: 0, w: 5, h: 5 },
      width: 50,
      caption: "line one\nline two",
    });
    assert.match(s, /!\[line one line two\]/);
  });

  it("throws when source rect has zero width", () => {
    assert.throws(() =>
      buildRegionSnippet({
        service: SVC,
        region: { x: 0, y: 0, w: 0, h: 5 },
        width: 50,
      }),
    );
  });

  it("never asks for more pixels than the region has", () => {
    // Image API 3 servers answer 400 to an upscaled request.
    const s = buildRegionSnippet({ service: SVC, region: { x: 0, y: 0, w: 60, h: 20 }, width: 800 });
    assert.ok(s.includes("/0,0,60,20/60,/0/"));
  });

  it("keeps brackets of a caption readable and harmless", () => {
    const s = buildRegionSnippet({
      service: SVC,
      region: { x: 0, y: 0, w: 5, h: 5 },
      width: 5,
      caption: "Beatus [Apocalypse] f. 1",
    });
    assert.ok(s.startsWith("![Beatus \\[Apocalypse\\] f. 1]("));
  });
});
