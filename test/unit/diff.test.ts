import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { diffCanvases, diffFields } from "../../src/core/iiif/diff.ts";
import type { IIIFCanvas, IIIFManifest } from "../../src/core/iiif/types.ts";

function canvas(id: string, label: string, over: Partial<IIIFCanvas> = {}): IIIFCanvas {
  return { id, label, width: 10, height: 10, seeAlso: [], ...over };
}

function manifest(...canvases: IIIFCanvas[]): IIIFManifest {
  return {
    id: "https://example.org/m",
    version: "3",
    label: "Manifest",
    metadata: [],
    canvases,
    rendering: [],
    seeAlso: [],
    raw: null,
  };
}

describe("diffCanvases", () => {
  it("finds nothing between identical manifests", () => {
    const m = manifest(canvas("c1", "f. 1r"));
    assert.deepEqual(diffCanvases(m, m), { added: [], removed: [], relabeled: [], reimaged: [] });
  });

  it("separates added, removed, relabeled and reimaged canvases", () => {
    const d = diffCanvases(
      manifest(canvas("c1", "one"), canvas("c2", "two"), canvas("c4", "four")),
      manifest(canvas("c1", "one bis"), canvas("c3", "three"), canvas("c4", "four", { width: 20 })),
    );
    assert.deepEqual(d, {
      added: [{ id: "c3", label: "three" }],
      removed: [{ id: "c2", label: "two" }],
      relabeled: [{ id: "c1", from: "one", to: "one bis" }],
      reimaged: [{ id: "c4", label: "four" }],
    });
  });
});

describe("pages without a label", () => {
  const at = (n: number): IIIFManifest => manifest(canvas("c1", `Image ${n}`, { unnamed: true }));

  it("are not reported as renamed when they only moved", () => {
    assert.deepEqual(diffCanvases(at(34), at(32)).relabeled, []);
  });

  it("are not confused with an institution that writes “Image 12” itself", () => {
    const own = (n: number): IIIFManifest => manifest(canvas("c1", `Image ${n}`));
    assert.equal(diffCanvases(own(12), own(14)).relabeled.length, 1);
  });

  it("are reported once the institution names them", () => {
    assert.equal(diffCanvases(at(34), manifest(canvas("c1", "f. 17v"))).relabeled.length, 1);
  });
});

describe("diffFields", () => {
  const base = { title: "Old", place: "Paris", canvas_count: 3 };

  it("says nothing when the institution changed nothing, even if I did", () => {
    assert.deepEqual(diffFields(base, { ...base, place: "Rouen" }, base), []);
  });

  it("proposes the new value of a field I left alone", () => {
    assert.deepEqual(diffFields(base, base, { ...base, title: "New" }), [
      { field: "title", mine: "Old", theirs: "New", kind: "update" },
    ]);
  });

  it("flags a field changed on both sides", () => {
    const [c] = diffFields(base, { ...base, place: "Rouen" }, { ...base, place: "Lyon" });
    assert.deepEqual(c, { field: "place", mine: "Rouen", theirs: "Lyon", kind: "conflict" });
  });

  it("does not bring back a property I deleted", () => {
    assert.deepEqual(diffFields(base, { title: "Old", canvas_count: 3 }, base), []);
  });

  it("proposes a new field, and never the loss of one", () => {
    const d = diffFields(base, base, { title: "Old", canvas_count: 3, date: "1450" });
    assert.deepEqual(d, [{ field: "date", mine: undefined, theirs: "1450", kind: "update" }]);
  });

  it("without an earlier copy, treats every difference as mine to decide", () => {
    const d = diffFields(null, { title: "Corrected", canvas_count: 3 }, base);
    assert.deepEqual(d.map((c) => [c.field, c.kind]), [["title", "conflict"], ["place", "update"]]);
  });
});
