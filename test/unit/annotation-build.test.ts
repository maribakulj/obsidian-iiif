import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  type AnnotationInput,
  buildAnnotationPage,
  serializeAnnotationPage,
  stableUuid,
} from "../../src/core/annotation/build.ts";
import { parseAnnotationDocument } from "../../src/core/annotation/parse.ts";

const input: AnnotationInput = {
  id: "urn:uuid:1",
  manifestUrl: "https://example.org/m",
  canvasId: "https://example.org/m/canvas/1",
  region: { x: 100, y: 200, w: 300, h: 400 },
  comment: "marginalia",
  created: "2026-04-19",
};

describe("buildAnnotationPage", () => {
  it("round-trips through the reader", () => {
    const page = buildAnnotationPage("urn:uuid:p", [
      { ...input, transcription: "In principio" },
      { ...input, id: "urn:uuid:2", manifestUrl: "https://elsewhere.org/m", region: null },
    ]);
    const { annotations, skipped } = parseAnnotationDocument(JSON.parse(serializeAnnotationPage(page)));
    assert.deepEqual(skipped, []);
    assert.deepEqual(annotations, [
      {
        id: "urn:uuid:1",
        body: "marginalia",
        transcription: "In principio",
        canvasId: input.canvasId,
        manifestId: "https://example.org/m",
        region: { unit: "pixel", ...input.region! },
        motivation: "commenting",
        created: "2026-04-19",
      },
      {
        id: "urn:uuid:2",
        body: "marginalia",
        canvasId: input.canvasId,
        manifestId: "https://elsewhere.org/m",
        region: null,
        motivation: "commenting",
        created: "2026-04-19",
      },
    ]);
  });

  it("writes no empty body", () => {
    const [a] = buildAnnotationPage("p", [{ ...input, comment: undefined }]).items;
    assert.equal(a!.body, undefined);
    assert.equal(a!.motivation, "highlighting");
  });
});

describe("stableUuid", () => {
  it("is a valid UUID that depends only on the seed", async () => {
    const a = await stableUuid("x");
    assert.match(a, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(a, await stableUuid("x"));
    assert.notEqual(a, await stableUuid("y"));
  });
});
