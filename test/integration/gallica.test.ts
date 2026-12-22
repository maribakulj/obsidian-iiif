import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCitation } from "../../src/core/fragment/citation.ts";
import { HttpClient } from "../../src/core/http/client.ts";
import { manifestAddress } from "../../src/core/iiif/address.ts";
import { parseManifest } from "../../src/core/iiif/parser.ts";
import { deriveSourceFields } from "../../src/core/note/source-fields.ts";
import { lineRegion, loadPageText } from "../../src/core/transcripts/page-text.ts";
import { describeSource } from "../../src/vault/fragments.ts";
import { real, realText } from "../support/fixtures.ts";

const API = "https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/12148";
const manifest = parseManifest(real("gallica"));
const page = manifest.canvases[0]!;
const size = { w: page.width, h: page.height };

function serve(web: Record<string, string>): HttpClient {
  return new HttpClient({
    sleep: () => Promise.resolve(),
    request: async ({ url }) => ({
      status: url in web ? 200 : 404,
      headers: {},
      text: web[url] ?? "",
      arrayBuffer: new ArrayBuffer(0),
    }),
  });
}

describe("Gallica", () => {
  it("cites title, shelfmark, page and permanent address", () => {
    const text = buildCitation({
      ...describeSource(deriveSourceFields(manifest, 400)),
      manifest: manifest.id,
      canvasLabel: manifest.canvases[1]!.label,
    });
    assert.equal(
      text,
      "BNF Gallica, Bibliothèque nationale de France, département Littérature et art, 4-Z-1628 (A,2), " +
        "Oeuvres complètes de Victor Hugo. Roman. 2 / [publiées par Paul Meurice, puis par Gustave Simon], 9. " +
        "https://gallica.bnf.fr/ark:/12148/bpt6k1264641j. Rights: http://rightsstatements.org/vocab/NoC-NC/1.0/",
    );
  });

  it("places the words where ALTO says", async () => {
    const http = serve({ [page.seeAlso[0]!.id]: realText("gallica.alto.xml") });
    const layer = await loadPageText(http, manifest, page, size);
    assert.equal(layer!.lines[0]!.text, "VICTOR HUGO");
    assert.deepEqual(lineRegion(layer!.lines[0]!, size), { x: 800, y: 640, w: 992, h: 108 });
  });

  it("does not trust its annotations, whose x and y are exchanged", async () => {
    const http = serve({ [page.annotations![0]!.id]: JSON.stringify(real("gallica.annotations")) });
    assert.equal(await loadPageText(http, manifest, page, size), null);
  });

  it("finds the manifest of a page of the reading room", () => {
    const wanted = `${API}/btv1b8449691v/manifest.json`;
    for (const end of ["", "/", "/f12.item", ".image", "/f12.item.zoom", ".r=bible?rk=21459;2", ","]) {
      assert.equal(manifestAddress(` https://gallica.bnf.fr/ark:/12148/btv1b8449691v${end} `), wanted);
    }
    for (const form of ["gallica.bnf.fr/ark:/12148/", "https://gallica.bnf.fr/ark:12148/", "https://gallica.bnf.fr/ark%3A/12148/"]) {
      assert.equal(manifestAddress(`${form}btv1b8449691v`), wanted);
    }
    for (const other of [
      "https://gallica.bnf.fr/iiif/ark:/12148/btv1b8449691v/manifest.json",
      "https://gallica.bnf.fr/ark:/12148/cb34355551z/date",
      wanted,
    ]) {
      assert.equal(manifestAddress(other), other);
    }
  });
});
