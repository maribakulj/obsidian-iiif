import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { runCheckFragment } from "../../src/commands/checkFragment.ts";
import { runCopyCitation } from "../../src/commands/copyCitation.ts";
import { runOpenCorpus } from "../../src/commands/corpusView.ts";
import { runExportAnnotations } from "../../src/commands/exportAnnotations.ts";
import { runImportAnnotations } from "../../src/commands/importAnnotations.ts";
import { type RefreshReport, runRefreshManifest } from "../../src/commands/refreshManifest.ts";
import { runCopyViewerLink } from "../../src/commands/openInViewer.ts";
import type { AnnotationPage } from "../../src/core/annotation/types.ts";
import { parseImageInfo } from "../../src/core/iiif/image-info.ts";
import { RefreshSummaryModal } from "../../src/ui/refresh-modal/RefreshSummaryModal.ts";
import type { IIIFSettings } from "../../src/settings/types.ts";
import { createFragment, embedOf, findSamePlace, listFragments, type SamePlace } from "../../src/vault/fragments.ts";
import { loadManifest } from "../../src/vault/sources.ts";
import { notices, type TFile } from "../support/obsidian.ts";
import { bench, fakeEditor, type TestBench, v3Info, v3Manifest } from "../support/vault.ts";
import { parse } from "yaml";

const M = "https://x.org/m";
const NATIVE = { x: 400, y: 800, w: 1200, h: 1600 };
const CANVAS = { x: 100, y: 200, w: 300, h: 400 };

let copied: string[];
beforeEach(() => {
  notices.length = 0;
  copied = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: { writeText: async (s: string) => void copied.push(s) } },
  });
});

function web(t: TestBench, url = M, title = "Bible"): void {
  t.web[url] = v3Manifest(url, title, {
    canvases: 2,
    extra: {
      metadata: [{ label: { en: ["Shelfmark"] }, value: { none: ["MS 42"] } }],
      provider: [{ id: "https://x.org", type: "Agent", label: { en: ["Bibliothèque X"] } }],
      rights: "https://creativecommons.org/publicdomain/mark/1.0/",
    },
  });
  for (const n of [1, 2]) t.web[`${url}/image/${n}/info.json`] = v3Info(`${url}/image/${n}`);
}

async function make(
  t: TestBench,
  opts: { url?: string; caption?: string; canvas?: number } = {},
): Promise<TFile> {
  const { url = M, caption = "Main levée", canvas = 0 } = opts;
  const source = await loadManifest(t.ctx, url);
  const c = source.manifest.canvases[canvas]!;
  const service = c.imageService!.id;
  const file = await createFragment(t.ctx, {
    source,
    canvas: c,
    region: CANVAS,
    service,
    info: parseImageInfo(t.web[`${service}/info.json`]),
    imageRegion: NATIVE,
    caption,
  });
  return file as unknown as TFile;
}

function setup(settings: Partial<IIIFSettings> = {}): TestBench {
  const t = bench(settings);
  web(t);
  return t;
}

describe("a fragment", () => {
  it("records the place in both units, its origin and its source note", async () => {
    const t = setup();
    const f = await make(t);
    const fm = t.vault.frontmatter(f.path);
    assert.equal(f.path, "IIIF/Fragments/Main levée.md");
    assert.match(String(fm["fragment_id"]), /^urn:uuid:[0-9a-f-]{36}$/);
    const { selector, image_region, image_size, source, shelfmark, provider } = fm;
    assert.deepEqual(
      { selector, image_region, image_size, source, shelfmark, provider },
      {
        selector: "xywh=100,200,300,400",
        image_region: "400,800,1200,1600",
        image_size: "4000,5600",
        source: "[[IIIF/Bible]]",
        shelfmark: "MS 42",
        provider: "Bibliothèque X",
      },
    );
    assert.ok(t.vault.paths().includes("IIIF/Bible.md"), "the source note is created too");
    assert.equal(fm["manifest_sha256"], t.vault.frontmatter("IIIF/Bible.md")["manifest_sha256"]);
  });

  it("can be read offline without the plugin", async () => {
    const t = setup();
    const f = await make(t);
    const body = t.vault.text(f.path).split("---\n").slice(2).join("---\n");
    const image = body.match(/^!\[Main levée\]\(([^)]+)\)$/m)![1]!;
    assert.doesNotMatch(image, /^http/);
    const path = new URL(image, "http://v/IIIF/Fragments/").pathname.slice(1);
    assert.ok(t.vault.paths().includes(decodeURIComponent(path)), `${path} exists`);
    assert.match(body, /Bibliothèque X, MS 42, Bible, f\\?\. 1/);
    assert.ok(!body.includes("```"), "no block that only a plugin can display");
  });

  it("keeps the address of the image when copies are disabled", async () => {
    const t = setup({ snapshotFragments: false });
    const f = await make(t);
    assert.match(t.vault.text(f.path), /!\[Main levée\]\(https:\/\/x\.org\/m\/image\/1\/400,800,1200,1600\//);
    assert.ok(!t.vault.paths().some((p) => p.endsWith(".jpg")));
  });

  it("leaves nothing behind when the image is refused", async () => {
    const t = setup();
    t.ctx.http.image = () => Promise.reject(new Error("refused"));
    await assert.rejects(make(t), /refused/);
    assert.deepEqual(t.vault.paths(), []);
  });

  it("two at once share one source note, even before Obsidian indexes it", async () => {
    const t = setup();
    t.freezeIndex();
    await Promise.all([make(t, { caption: "A" }), make(t, { caption: "B" })]);
    await make(t, { caption: "C" });
    t.index();
    const notes = t.vault.paths().filter((p) => p.endsWith(".md"));
    assert.deepEqual(notes, ["IIIF/Bible.md", ...["A", "B", "C"].map((n) => `IIIF/Fragments/${n}.md`)]);
    assert.equal(t.vault.frontmatter("IIIF/Fragments/A.md")["shelfmark"], "MS 42");
  });

  it("serves in three notes", async () => {
    const t = setup();
    const f = await make(t);
    for (const n of [1, 2, 3]) {
      const note = await t.vault.create(`Note ${n}.md`, `Lecture ${n}\n${embedOf(t.ctx, f as never, "")}\n`);
      t.setActive(note);
      await runExportAnnotations(t.ctx);
    }
    const ids = [1, 2, 3].map(
      (n) => (JSON.parse(t.vault.text(`Note ${n}.annotations.json`)) as AnnotationPage).items[0]!.id,
    );
    assert.deepEqual(ids, Array(3).fill(t.vault.frontmatter(f.path)["fragment_id"]));
  });

  it("is reused for the same place in the same image, unless something new was typed", async () => {
    const t = setup();
    const f = await make(t);
    const find = (over: Partial<SamePlace> = {}) => {
      const { same, reuse } = findSamePlace(t.ctx, {
        canvas: { id: `${M}/canvas/1` },
        service: `${M}/image/1`,
        region: NATIVE,
        typed: {},
        ...over,
      });
      return [same, reuse].map((x) => (x as unknown) === f);
    };
    assert.deepEqual(find(), [true, true]);
    assert.deepEqual(find({ typed: { caption: "Main levée" } }), [true, true]);
    assert.deepEqual(find({ typed: { transcription: "nouveau" } }), [true, false]);
    assert.deepEqual(find({ service: `${M}/xray/1` }), [false, false]);
    assert.deepEqual(find({ canvas: { id: `${M}/canvas/2` } }), [false, false]);
  });

  it("survives being renamed", async () => {
    const t = setup();
    const f = await make(t);
    const id = t.vault.frontmatter(f.path)["fragment_id"];
    t.vault.rename(f, "Autre nom.md");
    assert.equal(listFragments(t.ctx)[0]!.fragment.id, id);
    t.setActive(f);
    await runCopyCitation(t.ctx);
    assert.match(copied[0]!, /^Bibliothèque X, MS 42, Bible, f\. 1 \(detail\)\. https:\/\/x\.org\/m \(accessed /);
  });
});

describe("annotations", () => {
  it("export then import elsewhere keeps identifier, region and text, over two manifests", async () => {
    const t = setup();
    web(t, "https://x.org/n", "Psautier");
    const a = await make(t);
    const b = await make(t, { url: "https://x.org/n", caption: "Initiale", canvas: 1 });
    const note = await t.vault.create("Étude.md", `${embedOf(t.ctx, a as never, "")}\n${embedOf(t.ctx, b as never, "")}`);
    t.setActive(note);
    await runExportAnnotations(t.ctx);
    const text = t.vault.text("Étude.annotations.json");

    const other = setup();
    web(other, "https://x.org/n", "Psautier");
    await other.vault.create("a.json", text);
    const editor = fakeEditor();
    await runImportAnnotations(other.ctx, editor, "a.json");
    assert.equal(editor.text, "![[IIIF/Fragments/Main levée]]\n\n![[IIIF/Fragments/Initiale]]\n");
    const keep = ["fragment_id", "selector", "image_region", "canvas", "manifest", "caption"];
    for (const f of [a, b]) {
      const [was, is] = [t.vault.frontmatter(f.path), other.vault.frontmatter(f.path)];
      for (const k of keep) assert.equal(is[k], was[k], `${f.path} ${k}`);
    }

    // A second import inserts the same notes.
    const again = fakeEditor();
    await runImportAnnotations(other.ctx, again, "a.json");
    assert.equal(again.text, editor.text);
    assert.equal(listFragments(other.ctx).length, 2);
    assert.match(notices.at(-1)!, /2 already in your vault/);
  });

  it("a note about a source exports all its fragments", async () => {
    const t = setup();
    await make(t, { caption: "A" });
    await make(t, { caption: "B", canvas: 1 });
    t.setActive(t.vault.getAbstractFileByPath("IIIF/Bible.md"));
    await runExportAnnotations(t.ctx);
    const page = JSON.parse(t.vault.text("IIIF/Bible.annotations.json")) as AnnotationPage;
    assert.equal(page.items.length, 2);
  });

  it("two annotations that share an identifier stay two", async () => {
    const t = setup();
    t.web["https://x.org/a.json"] = {
      type: "Annotation",
      id: "https://x.org/a/1",
      body: "Mains",
      target: [`${M}/canvas/1#xywh=0,0,10,10`, `${M}/canvas/1#xywh=50,50,10,10`],
    };
    t.setActive(await make(t));
    await runImportAnnotations(t.ctx, fakeEditor(), "https://x.org/a.json");
    const ids = listFragments(t.ctx).map((f) => f.fragment.id);
    assert.equal(new Set(ids).size, 3);
  });
});

describe("when the source changes", () => {
  async function changed(edit: (t: TestBench, canvases: Array<Record<string, any>>) => void) {
    const t = setup();
    const f = await make(t);
    const next = structuredClone(t.web[M]) as { items: Array<Record<string, any>> };
    edit(t, next.items);
    t.web[M] = next;
    t.setActive(f);
    await runCheckFragment(t.ctx);
    return { t, f, status: t.vault.frontmatter(f.path)["upstream_status"] };
  }

  it("a removed page flags its fragments, from the source note too", async () => {
    const { t, f, status } = await changed((_, c) => void c.shift());
    assert.equal(status, "removed");
    assert.match(notices.at(-1)!, /no longer in the manifest/);

    t.setActive(t.vault.getAbstractFileByPath("IIIF/Bible.md"));
    const proto = RefreshSummaryModal.prototype as { open: () => void };
    const { open } = proto;
    let shown: { report: RefreshReport; onApply: (f: []) => Promise<void> } | undefined;
    proto.open = function (this: unknown) {
      shown = this as typeof shown;
    };
    try {
      await runRefreshManifest(t.ctx);
    } finally {
      proto.open = open;
    }
    assert.deepEqual(shown!.report.fragments.map((x) => x.check.status), ["removed"]);
    // The flag is raised by applying the refresh as well.
    await t.ctx.app.fileManager.processFrontMatter(f as never, (fm: Record<string, unknown>) => void delete fm["upstream_status"]);
    await shown!.onApply([]);
    assert.equal(t.vault.frontmatter(f.path)["upstream_status"], "removed");
  });

  it("notices another image, another size of page, another size of image", async () => {
    const image = await changed((_, c) => {
      c[0]!.items[0].items[0].body.service[0].id = `${M}/image/2`;
    });
    assert.equal(image.status, "changed");
    const page = await changed((_, c) => void (c[0]!.width = 2000));
    assert.equal(page.status, "changed");
    const size = await changed((t) => void (t.web[`${M}/image/1/info.json`] = v3Info(`${M}/image/1`, 8000, 11200)));
    assert.equal(size.status, "changed");
  });

  it("says when nothing changed", async () => {
    assert.equal((await changed(() => {})).status, "unchanged");
    assert.match(notices.at(-1)!, /has not changed/);
  });
});

describe("opening and citing", () => {
  it("links to the exact region, from the note or from a line that embeds it", async () => {
    const t = setup({ externalViewer: "theseus" });
    const f = await make(t);
    t.setActive(await t.vault.create("Étude.md", ""));
    t.setLine(`Voir ${embedOf(t.ctx, f as never, "")}`, 0);
    await runCopyViewerLink(t.ctx);
    const state = new URL(copied[0]!).searchParams.get("iiif-content")!;
    const json = JSON.parse(decodeURIComponent(Buffer.from(state, "base64url").toString())) as unknown;
    assert.deepEqual(json, {
      id: `${M}/canvas/1#xywh=100,200,300,400`,
      type: "Canvas",
      partOf: [{ id: M, type: "Manifest" }],
    });
  });

  it("gives Universal Viewer the rank of the page", async () => {
    const t = setup({ externalViewer: "universal" });
    t.setActive(await make(t, { canvas: 1 }));
    await runCopyViewerLink(t.ctx);
    assert.match(copied[0]!, /&cv=1&xywh=100,200,300,400$/);
  });

  it("cites with the corrections made in the source note", async () => {
    const t = setup();
    const f = await make(t);
    await t.ctx.app.fileManager.processFrontMatter(
      t.vault.getAbstractFileByPath("IIIF/Bible.md") as never,
      (fm: Record<string, unknown>) => void (fm["shelfmark"] = "MS 42 bis"),
    );
    t.setActive(f);
    await runCopyCitation(t.ctx);
    assert.match(copied[0]!, /MS 42 bis/);
  });
});

describe("corpus view", () => {
  it("is valid YAML, created once and never overwritten", async () => {
    const t = setup();
    await runOpenCorpus(t.ctx);
    const base = parse(t.vault.text("IIIF/Corpus.base")) as { views: Array<{ name: string }> };
    assert.deepEqual(base.views.map((v) => v.name), ["Fragments", "Fragment list", "Sources", "To check"]);
    const file = t.vault.getAbstractFileByPath("IIIF/Corpus.base") as TFile;
    await t.vault.modify(file, "mine");
    await runOpenCorpus(t.ctx);
    assert.equal(t.vault.text("IIIF/Corpus.base"), "mine");
  });
});
