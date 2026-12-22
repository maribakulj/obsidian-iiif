import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extensionFromUrl, relativize } from "../../src/core/snapshot/paths.ts";

describe("extensionFromUrl", () => {
  it("keeps .jpg / .png / .webp / .gif / .tif / .jp2", () => {
    assert.equal(extensionFromUrl("https://x/y/z.png"), ".png");
    assert.equal(extensionFromUrl("https://x/y/z.webp"), ".webp");
    assert.equal(extensionFromUrl("https://x/y/z.tif"), ".tif");
    assert.equal(extensionFromUrl("https://x/y/z.tiff"), ".tiff");
    assert.equal(extensionFromUrl("https://x/y/z.jp2"), ".jp2");
  });

  it("normalizes .jpeg to .jpg", () => {
    assert.equal(extensionFromUrl("https://x/y/z.JPEG"), ".jpg");
  });

  it("defaults to .jpg for Image API URLs", () => {
    assert.equal(
      extensionFromUrl("https://iiif.org/img/full/200,/0/default.jpg"),
      ".jpg",
    );
  });

  it("defaults to .jpg for URLs without a recognizable extension", () => {
    assert.equal(extensionFromUrl("https://x/y/z"), ".jpg");
    assert.equal(extensionFromUrl("not a url"), ".jpg");
  });
});

describe("relativize", () => {
  it("same folder", () => {
    assert.equal(relativize("IIIF/a.jpg", "IIIF"), "a.jpg");
  });
  it("sibling folder", () => {
    assert.equal(relativize("IIIF/_attachments/a.jpg", "IIIF"), "_attachments/a.jpg");
  });
  it("another branch", () => {
    assert.equal(relativize("shared/x/a.jpg", "other/notes"), "../../shared/x/a.jpg");
  });
  it("note at the root of the vault", () => {
    assert.equal(relativize("shared/a.jpg", ""), "shared/a.jpg");
  });
});
