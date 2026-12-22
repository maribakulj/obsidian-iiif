/** One test per defect found in the review of 2.1.0. */
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { runCopyCitation } from "../../src/commands/copyCitation.ts";
import { runExportAnnotations } from "../../src/commands/exportAnnotations.ts";
import { runImportAnnotations } from "../../src/commands/importAnnotations.ts";
import { importManifestToVault } from "../../src/commands/importManifest.ts";
import { insertionPoint } from "../../src/commands/insertion.ts";
import { placeInView } from "../../src/commands/place.ts";
import { checkFragment } from "../../src/core/fragment/status.ts";
import { HttpClient } from "../../src/core/http/client.ts";
import { canvasToImage, geometryOf } from "../../src/core/iiif/canvas-geometry.ts";
import { parseImageInfo } from "../../src/core/iiif/image-info.ts";
import { parseManifest } from "../../src/core/iiif/parser.ts";
import { deriveSourceFields } from "../../src/core/note/source-fields.ts";
import { mdInline } from "../../src/core/text/markdown.ts";
import { createFragment, embedOf, listFragments } from "../../src/vault/fragments.ts";
import { loadManifest } from "../../src/vault/sources.ts";
import { real } from "../support/fixtures.ts";
import { notices, type TFile } from "../support/obsidian.ts";
import { bench, fakeEditor, type TestBench, v3Info, v3Manifest } from "../support/vault.ts";

const M = "https://x.org/m";
const C = `${M}/canvas/1`;
const SMALL = { x: 10, y: 20, w: 100, h: 100 };

let copied: string[];
beforeEach(() => {
  notices.length = 0;
  copied = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: { writeText: async (s: string) => void copied.push(s) } },
  });
});

type Raw = Record<string, any>;
const painting = (m: Raw): Raw => m["items"][0].items[0].items[0];

function image(name: string): Raw {
  return {
    id: `${M}/${name}/full/max/0/default.jpg`,
    type: "Image",
    service: [{ id: `${M}/${name}`, type: "ImageService3", profile: "level2" }],
  };
}

/** One page, whose painting can be changed by the test. */
function site(edit: (m: Raw) => void = () => {}): TestBench {
  const t = bench();
  const m = v3Manifest(M, "Bible", { canvases: 2 }) as Raw;
  edit(m);
  t.web[M] = m;
  for (const s of ["image/1", "image/2", "natural", "xray", "mini"]) t.web[`${M}/${s}/info.json`] = v3Info(`${M}/${s}`);
  return t;
}

const choice = (m: Raw): void => {
  painting(m)["body"] = { type: "Choice", items: [image("natural"), image("xray")] };
};

async function make(t: TestBench, service: string, extra = {}): Promise<TFile> {
  const source = await loadManifest(t.ctx, M);
  const file = await createFragment(t.ctx, {
    source,
    canvas: source.manifest.canvases[0]!,
    region: SMALL,
    service,
    info: parseImageInfo(t.web[`${service}/info.json`]),
    imageRegion: { x: 40, y: 80, w: 400, h: 400 },
    caption: "Détail",
    ...extra,
  });
  return file as unknown as TFile;
}

async function exportOf(t: TestBench, file: unknown): Promise<string> {
  t.setActive(file);
  await runExportAnnotations(t.ctx);
  return t.vault.text(t.vault.paths().find((p) => p.endsWith(".annotations.json"))!);
}

async function importInto(t: TestBench, text: string): Promise<string> {
  await t.vault.create("in.json", text);
  const at = fakeEditor();
  await runImportAnnotations(t.ctx, at, "in.json");
  return at.text;
}

describe("defects found in review", () => {
  it("1. never writes into another note", async () => {
    const written: string[] = [];
    const [a, b] = [{ basename: "A", path: "A.md" }, { basename: "B", path: "B.md" }];
    const view = { file: a };
    const at = insertionPoint({ replaceSelection: (s: string) => written.push(s) } as never, view as never);
    await at.insert("one");
    view.file = b;
    await at.insert("two");
    assert.deepEqual([written, copied], [["one"], ["two"]]);
    assert.match(notices.at(-1)!, /You left “A”/);
  });

  it("3. export and import keep the image, on a choice and on a composition", async () => {
    const t = site(choice);
    const text = await exportOf(t, await make(t, `${M}/xray`));
    const other = site(choice);
    await importInto(other, text);
    assert.equal(listFragments(other.ctx)[0]!.fragment.imageService, `${M}/xray`);

    // Without the name of the image, the one painted on top is meant.
    const layered = site((m) =>
      m["items"][0].items[0].items.push({
        type: "Annotation",
        motivation: "painting",
        target: `${C}#xywh=500,500,200,280`,
        body: image("mini"),
      }),
    );
    const anno = { type: "Annotation", body: "m", target: { source: { id: C, partOf: [{ id: M }] }, selector: { value: "xywh=600,640,100,140" } } };
    await importInto(layered, JSON.stringify(anno));
    const f = listFragments(layered.ctx)[0]!.fragment;
    assert.equal(f.imageService, `${M}/mini`);
    assert.deepEqual(f.imageRegion, { x: 2000, y: 2800, w: 2000, h: 2800 });
  });

  it("4. keeps angle brackets of plain text", async () => {
    const t = site();
    const said = { caption: "Lacuna <f. 12>", transcription: "In principio <erat> uerbum &amp; deus" };
    const text = await exportOf(t, await make(t, `${M}/image/1`, said));
    const other = site();
    await importInto(other, text);
    const { caption, transcription } = listFragments(other.ctx)[0]!.fragment;
    assert.deepEqual({ caption, transcription }, said);
  });

  it("5. leaves out a region it cannot place instead of guessing", async () => {
    const t = site();
    const { file } = await importManifestToVault(t.ctx, await loadManifest(t.ctx, M));
    delete t.web[`${M}/image/1/info.json`];
    const f = file as unknown as TFile;
    await t.vault.modify(f, `${await t.vault.read(f)}\n![a](${M}/image/1/400,800,400,400/200,/0/default.jpg)\n`);
    t.setActive(f);
    await runExportAnnotations(t.ctx);
    assert.ok(!t.vault.paths().some((p) => p.endsWith(".annotations.json")));
    assert.match(notices.join(), /could not be placed on their page/);
  });

  it("6. follows the fragment on the line, even in the note of its source and in a table", async () => {
    const t = site();
    const f = await make(t, `${M}/image/1`);
    t.setActive(t.vault.getAbstractFileByPath("IIIF/Bible.md"));
    t.setLine(`Voir ${embedOf(t.ctx, f as never, "")}`, 0);
    await runCopyCitation(t.ctx);
    assert.match(copied[0]!, /Bible, f\. 1 \(detail\)/);
    t.setLine("| ![[IIIF/Fragments/Détail\\|200]] |", 6);
    assert.equal(placeInView(t.ctx)!.kind, "fragment");
    t.setLine("nothing here");
    assert.equal(placeInView(t.ctx)!.kind, "source");
  });

  it("7. two files with the same local identifier are two annotations", async () => {
    const t = site();
    t.setActive(await make(t, `${M}/image/1`));
    for (const n of [1, 2]) {
      t.web[`https://x.org/${n}.json`] = { id: "anno-1", type: "Annotation", body: `n${n}`, target: `${M}/canvas/${n}#xywh=0,0,50,50` };
      await runImportAnnotations(t.ctx, fakeEditor(), `https://x.org/${n}.json`);
      await runImportAnnotations(t.ctx, fakeEditor(), `https://x.org/${n}.json`);
    }
    assert.deepEqual(listFragments(t.ctx).map((x) => x.file.basename).sort(), ["Détail", "n1", "n2"]);
  });

  it("8. understands every way of placing and cropping, or says it does not", () => {
    const mapped = (edit: (a: Raw) => void) => {
      const m = v3Manifest(M, "Bible") as Raw;
      edit(painting(m));
      const canvas = parseManifest(m).canvases[0]!;
      const p = canvas.images![0]!;
      return p.unmappable ?? canvasToImage({ x: 500, y: 700, w: 500, h: 700 }, geometryOf(canvas, p, { w: 4000, h: 5600 }));
    };
    const crop = (selector: unknown, size = {}) => (a: Raw) =>
      (a["body"] = { type: "SpecificResource", source: { ...a["body"], ...size }, selector });
    const right = { x: 1000, y: 2800, w: 1000, h: 2800 };
    assert.deepEqual(mapped(crop({ type: "ImageApiSelector", region: "0,0,2000,5600" })), right);
    assert.deepEqual(mapped(crop({ type: "ImageApiSelector", region: "pct:0,0,50,100" })), right);
    assert.deepEqual(mapped(crop({ type: "FragmentSelector", value: "xywh=0,0,2000,5600" })), right);
    assert.deepEqual(mapped(crop({ type: "FragmentSelector", value: "xywh=0,0,1000,2800" }, { width: 2000, height: 2800 })), right);
    assert.deepEqual(mapped((a) => (a["target"] = `${C}#xywh=percent:50,50,50,50`)), { x: 0, y: 0, w: 4000, h: 5600 });
    assert.match(String(mapped(crop({ type: "SvgSelector", value: "<svg/>" }))), /cannot read/);
    assert.match(String(mapped(crop({ type: "ImageApiSelector", rotation: "90" }))), /rotated/);
  });

  it("9. notices a replaced picture that has no image service", () => {
    const m = (src: string) => parseManifest({ ...v3Manifest(M, "B"), items: [{ id: C, type: "Canvas", width: 10, height: 10, items: [{ type: "AnnotationPage", items: [{ type: "Annotation", motivation: "painting", target: C, body: { id: src, type: "Image" } }] }] }] });
    const f = { id: "urn:x", manifest: M, canvas: C, canvasLabel: "1", region: null, caption: "", retrieved: "" };
    assert.equal(checkFragment(f, m("https://x.org/b.jpg"), m("https://x.org/a.jpg")).status, "changed");
    assert.equal(checkFragment(f, m("https://x.org/a.jpg"), m("https://x.org/a.jpg")).status, "unchanged");
  });

  it("10. cites the wording of version 2 institutions, and only the name of a provider", async () => {
    const attribution = (name: string) => deriveSourceFields(parseManifest(real(name)), 100)["attribution"];
    assert.equal(attribution("scotland-nls"), "National Library of Scotland");
    assert.equal(attribution("harvard-art-museums"), "Harvard Art Museums");
    assert.equal(parseManifest(real("wellcome")).provider, "Wellcome Collection");
    const t = site((m) => (m["requiredStatement"] = { label: { en: ["Attribution"] }, value: { en: ["Library X"] } }));
    t.setActive(await make(t, `${M}/image/1`));
    await runCopyCitation(t.ctx);
    assert.match(copied[0]!, /\. Attribution: Library X$/);
  });

  it("11. a long limit stops the requests that were waiting too", async () => {
    let sent = 0;
    const http = new HttpClient({
      sleep: () => Promise.resolve(),
      request: async () => {
        sent++;
        return { status: 429, headers: { "Retry-After": "300" }, text: "", arrayBuffer: new ArrayBuffer(0) };
      },
    });
    const all = await Promise.allSettled(Array.from({ length: 50 }, (_, i) => http.json(`https://x.org/${i}`)));
    assert.ok(all.every((r) => r.status === "rejected" && /Try again in 5 min/.test(String(r.reason))), String((all[49] as PromiseRejectedResult).reason));
    assert.ok(sent <= 3, `${sent} requests`);
  });

  it("addresses in a text cannot open a link, a comment or a formula", () => {
    const out = mdInline("https://x.org/[[Secret]]z https://x.org/%%z https://x.org/$9/c https://x.org/$10/c");
    assert.doesNotMatch(out, /\[\[|%%|\$/);
  });
});
