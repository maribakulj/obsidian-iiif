import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { manifestAddress, placeOf } from "../../src/core/iiif/address.ts";
import { regionUrl } from "../../src/core/note/region-snippet.ts";
import { parseImageInfo } from "../../src/core/iiif/image-info.ts";
import { readWebPage } from "../../src/core/iiif/web-page.ts";
import { loadManifest, openAddress } from "../../src/vault/sources.ts";
import { bench, v3Manifest } from "../support/vault.ts";

const OPEN = "https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/12148";
const record = readFileSync("test/fixtures/real/mandragore-record.html", "utf8");

/** Manifest whose canvases are named as those of BnF. */
function bnf(id: string, base: string, pages: number): Record<string, unknown> {
  const m = v3Manifest(id, "Merveilles", { canvases: pages });
  m.items.forEach((c, i) => void (c["id"] = `${base}/f${i + 1}`));
  return m;
}

describe("Mandragore", () => {
  const RECORD = "https://mandragore.bnf.fr/ark:/12148/cgfbt929183";
  const manifest = `${OPEN}/btv1b8414998d/manifest.json`;

  it("a record opens the page, the place of the illumination and its subject", async () => {
    const t = bench();
    t.web[RECORD] = record;
    t.web[manifest] = bnf(manifest, `${OPEN}/btv1b8414998d`, 40);
    const s = await openAddress(t.ctx, `${RECORD};jsessionid=6CB926`);
    assert.equal(s.url, manifest);
    assert.equal(s.start!.canvas.id, `${OPEN}/btv1b8414998d/f36`);
    assert.deepEqual(s.start!.box, { x: 216, y: 389, w: 1009, h: 1255 });
    assert.equal(s.start!.caption, "Supplément turc 1063, f. 17v, Récolte de la mandragore");
    assert.deepEqual(t.requests, [RECORD, manifest]);
  });

  it("an image that Gallica does not have comes from Mandragore", async () => {
    const t = bench();
    const own = "https://mandragore.bnf.fr/ark:/12148/btv1b78374733/manifest.json";
    t.web[own] = bnf(own, "https://mandragore.bnf.fr/iiif/ark:/12148/btv1b78374733", 1);
    const s = await openAddress(t.ctx, "https://mandragore.bnf.fr/mirador/ark:/12148/btv1b78374733/f1");
    assert.equal(s.url, own);
    assert.ok(s.start);
    // Its server speaks version 1, where “default” gives an empty answer.
    const info = parseImageInfo({
      "@context": "http://library.stanford.edu/iiif/image-api/1.1/context.json",
      profile: "http://library.stanford.edu/iiif/image-api/1.1/compliance.html#level2",
      width: 5659,
      height: 7030,
    });
    assert.equal(regionUrl("https://x.org/1", { x: 1, y: 2, w: 900, h: 90 }, 600, info), "https://x.org/1/1,2,900,90/600,/0/native.jpg");
  });

  it("explains a record without an image, and a list", () => {
    assert.throws(() => readWebPage("<p>Notice</p>", RECORD), /no digitized image/);
    const two = record + '<a href="https://mandragore.bnf.fr/mirador/ark:/12148/btv1b1/f2">';
    assert.throws(() => readWebPage(two, RECORD), /several manuscripts/);
    const pages = record + '<a href="https://mandragore.bnf.fr/mirador/ark:/12148/btv1b8414998d/f40">';
    const place = readWebPage(pages, RECORD);
    assert.deepEqual([place.view, place.box, place.caption], [undefined, undefined, undefined]);
  });
});

describe("reading rooms", () => {
  it("whose address leads to the manifest", () => {
    for (const [url, wanted, view] of [
      ["https://digital.bodleian.ox.ac.uk/objects/ae9f6cca-ae5c-4149-8fe4-95e6eca1f73c/surfaces/x/", "https://iiif.bodleian.ox.ac.uk/iiif/manifest/ae9f6cca-ae5c-4149-8fe4-95e6eca1f73c.json", undefined],
      ["https://www.digitale-sammlungen.de/en/view/bsb00109032?q=a&page=5", "https://api.digitale-sammlungen.de/iiif/presentation/v2/bsb00109032/manifest", "5"],
      ["https://digi.ub.uni-heidelberg.de/diglit/cpg848/0011/image,info", "https://digi.ub.uni-heidelberg.de/diglit/iiif/cpg848/manifest.json", "0011"],
      ["https://cudl.lib.cam.ac.uk/view/MS-ADD-03996/7", "https://cudl.lib.cam.ac.uk/iiif/MS-ADD-03996", "7"],
      ["https://archive.org/details/abc_12/page/n5/mode/2up", "https://iiif.archive.org/iiif/abc_12/manifest.json", undefined],
      ["https://collections.library.yale.edu/catalog/2005512", "https://collections.library.yale.edu/manifests/2005512", undefined],
      ["https://bvmm.irht.cnrs.fr/consult/consult.php?reproductionId=16423", "https://bvmm.irht.cnrs.fr/iiif/16423/manifest", undefined],
    ] as const) {
      assert.deepEqual([placeOf(url)?.manifests[0], placeOf(url)?.view], [wanted, view], url);
      assert.equal(manifestAddress(wanted), wanted, "a manifest is left alone");
    }
  });
});

describe("any other page", () => {
  const PAGE = "https://lib.org/ms/0390";
  const found = (html: string): string => readWebPage(html, PAGE).manifests[0]!;

  it("is searched for its manifest", () => {
    const M = "https://lib.org/iiif/0390/manifest.json";
    for (const html of [
      `<a href="${M}">IIIF</a>`,
      `<a href='/iiif/0390/manifest.json'>`,
      `<link rel="manifest" href="/site/manifest.json"><a href="${M}">`,
      `<script>v = {"manifestId":"https:\\/\\/lib.org\\/iiif\\/0390\\/manifest.json"}</script>`,
      `<a href="https://projectmirador.org/embed/?a=1&amp;manifest=${encodeURIComponent(M)}">`,
      `<a href="${M}"> <a href="https://lib.org/iiif/0391/manifest.json">`,
      `<a href="${M}"> <script src="/assets/manifest.json"></script> <a href="https://lib.org/iiif/.../manifest.json">`,
    ]) {
      assert.equal(found(html), M, html);
    }
    assert.equal(found('<a href="https://lib.org/iiif/manifest/ab12">'), "https://lib.org/iiif/manifest/ab12");
  });

  it("keeps the page of Gallica it speaks of", () => {
    const place = readWebPage(
      `<a href="https://gallica.bnf.fr/iiif/ark:/12148/btv1b8419245d/manifest.json?iiif-content=eyJ">
       <a href="https://gallica.bnf.fr/ark:/12148/btv1b8419245d/f229.image">`,
      PAGE,
    );
    assert.deepEqual(place, { manifests: [`${OPEN}/btv1b8419245d/manifest.json`], view: "229" });
  });

  it("says so when there is none, or several", () => {
    assert.throws(() => found('<link rel="manifest" href="/site.webmanifest">'), /does not say where/);
    assert.throws(() => found('<a href="/iiif/1/manifest"> <a href="/iiif/2/manifest">'), /several documents/);
  });

  it("only when the user gives the address, never for one that was saved", async () => {
    const t = bench();
    t.web[PAGE] = '<a href="/iiif/0390/manifest.json">';
    t.web["https://lib.org/iiif/0390/manifest.json"] = v3Manifest("https://lib.org/iiif/0390/manifest.json", "Psautier");
    assert.equal((await openAddress(t.ctx, PAGE)).manifest.label, "Psautier");
    await assert.rejects(loadManifest(t.ctx, PAGE), /web page, not IIIF data/);
  });
});
