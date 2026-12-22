import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { runExportAnnotations } from "../../src/commands/exportAnnotations.ts";
import { runImportAnnotations } from "../../src/commands/importAnnotations.ts";
import { importManifestToVault } from "../../src/commands/importManifest.ts";
import type { AnnotationPage } from "../../src/core/annotation/types.ts";
import { loadManifest } from "../../src/vault/sources.ts";
import { notices, type TFile } from "../support/obsidian.ts";
import { bench, fakeEditor, type TestBench, v3Info, v3Manifest } from "../support/vault.ts";

const M = "https://x.org/m";
const IMAGE = `${M}/image/1`;

async function setup(settings = {}): Promise<{ t: TestBench; file: TFile }> {
  const t = bench(settings);
  t.web[M] = v3Manifest(M, "Bible", { canvases: 2 });
  // The image is four times larger than the canvas.
  for (const n of [1, 2]) t.web[`${M}/image/${n}/info.json`] = v3Info(`${M}/image/${n}`);
  const { file } = await importManifestToVault(t.ctx, await loadManifest(t.ctx, M));
  t.setActive(file);
  return { t, file: file as unknown as TFile };
}

async function append(t: TestBench, file: TFile, text: string): Promise<void> {
  await t.vault.modify(file, `${await t.vault.read(file)}\n${text}\n`);
}

beforeEach(() => void (notices.length = 0));

describe("exporting the images of a note", () => {
  it("exports nothing from a fresh note: its thumbnail is not an annotation", async () => {
    const { t } = await setup();
    await runExportAnnotations(t.ctx);
    assert.match(notices.join(), /no IIIF image to export/);
    assert.ok(!t.vault.paths().some((p) => p.endsWith(".annotations.json")));
  });

  it("writes canvas coordinates, not image pixels", async () => {
    const { t, file } = await setup();
    await append(t, file, `![Main](${IMAGE}/400,800,1200,1600/800,/0/default.jpg)`);
    await runExportAnnotations(t.ctx);
    const page = JSON.parse(t.vault.text("IIIF/Bible.annotations.json")) as AnnotationPage;
    assert.equal(page.items[0]!.target.selector!.value, "xywh=100,200,300,400");
    assert.equal(page.items[0]!.target.source.id, `${M}/canvas/1`);
    assert.equal(page.items[0]!.target.source.partOf[0]!.id, M);
  });

  it("gives the same identifiers every time, and distinct ones to twins", async () => {
    const { t, file } = await setup();
    const embed = `![Main](${IMAGE}/400,800,1200,1600/800,/0/default.jpg)`;
    await append(t, file, `${embed}\n${embed}`);
    await runExportAnnotations(t.ctx);
    await runExportAnnotations(t.ctx);
    const ids = (p: string): string[] =>
      (JSON.parse(t.vault.text(p)) as AnnotationPage).items.map((i) => i.id);
    const first = ids("IIIF/Bible.annotations.json");
    assert.deepEqual(first, ids("IIIF/Bible.annotations 1.json"));
    assert.equal(new Set(first).size, 2);
  });
});

describe("importing annotations as plain images", () => {
  async function run(doc: unknown): Promise<string> {
    const { t } = await setup({ regionsAsFragments: false });
    t.web["https://x.org/a.json"] = doc;
    const editor = fakeEditor();
    await runImportAnnotations(t.ctx, editor, "https://x.org/a.json");
    return editor.text;
  }

  it("converts canvas coordinates to image pixels", async () => {
    const out = await run({ type: "Annotation", body: "Main", target: `${M}/canvas/1#xywh=100,200,300,400` });
    assert.equal(out, `![Main](${IMAGE}/400,800,1200,1600/800,/0/default.jpg)\n`);
  });

  it("understands percentages", async () => {
    const out = await run({ type: "Annotation", target: `${M}/canvas/1#xywh=percent:50,50,50,50` });
    assert.ok(out.includes("/2000,2800,2000,2800/800,/0/"), out);
  });

  it("keeps the text of what it cannot show", async () => {
    const out = await run({
      type: "AnnotationPage",
      items: [
        { type: "Annotation", body: "Perdue ?", target: `${M}/canvas/99#xywh=1,1,5,5` },
        { type: "Annotation", body: "Trouvée", target: `${M}/canvas/2` },
      ],
    });
    assert.match(out, /> Perdue \?\n> _Not shown: its canvas is not in the manifest/);
    assert.match(out, /!\[Trouvée\]\(.*image\/2\/full\/800,/);
    assert.match(notices.join(), /Inserted 2 annotations \(1 as text only\)/);
  });

  it("explains an unreadable file", async () => {
    const { t } = await setup();
    await runImportAnnotations(t.ctx, fakeEditor(), "nowhere.json");
    assert.match(notices.join(), /No file at “nowhere\.json” in this vault/);
  });
});
