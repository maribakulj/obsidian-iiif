import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { App, Editor, MarkdownFileInfo } from "obsidian";
import { currentInsertionPoint, insertionPoint } from "../../src/commands/insertion.ts";
import { pageInAddress } from "../../src/core/iiif/address.ts";
import type { IIIFCanvas } from "../../src/core/iiif/types.ts";
import IIIFPlugin from "../../src/main.ts";
import { listSourceNotes } from "../../src/vault/sources.ts";
import { MarkdownView, notices, type Plugin } from "../support/obsidian.ts";
import { bench, TextEditor } from "../support/vault.ts";

const NOTE = "---\ntags: [a]\n---\n# Lecture\n\nHugo";

describe("where a result is written", () => {
  const at = (editor: TextEditor, placed?: boolean) =>
    insertionPoint(editor as unknown as Editor, { file: null } as MarkdownFileInfo, placed);

  it("at the cursor, for a command", async () => {
    const e = new TextEditor(NOTE, { line: 4, ch: 0 });
    await at(e).insert("X");
    assert.equal(e.text, "---\ntags: [a]\n---\n# Lecture\nX\nHugo");
    const top = new TextEditor("Hugo");
    await at(top).insert("X");
    assert.equal(top.text, "XHugo");
  });

  it("never among the properties", async () => {
    for (const line of [0, 1, 2]) {
      const e = new TextEditor(NOTE, { line, ch: 0 });
      await at(e).insert("X");
      assert.equal(e.text, `${NOTE}\n\nX\n`);
    }
  });

  it("at the end, when the icon is used and the cursor was never placed", async () => {
    for (const [text, cursor, wanted] of [
      [NOTE, { line: 3, ch: 0 }, `${NOTE}\n\nX\n`],
      ["Hugo\n", { line: 0, ch: 0 }, "Hugo\n\nX\n"],
      ["", { line: 0, ch: 0 }, "X\n"],
      ["Hugo", { line: 0, ch: 4 }, "HugoX"],
    ] as const) {
      const e = new TextEditor(text, cursor);
      await at(e, false).insert("X");
      assert.equal(e.text, wanted);
    }
  });

  it("in the file itself in reading view, and nowhere without a note", async () => {
    const t = bench();
    const file = await t.vault.create("Lecture.md", NOTE);
    t.setView(new MarkdownView(file, null, "preview"));
    const point = currentInsertionPoint(t.ctx.app as App);
    assert.equal(point.path, "Lecture.md");
    await point.insert("X");
    assert.equal(t.vault.text("Lecture.md"), `${NOTE}\n\nX\n`);
    assert.match(notices.at(-1)!, /end of “Lecture”/);
    t.setView(null);
    assert.equal(currentInsertionPoint(t.ctx.app as App).nowhere, true);
  });
});

describe("ways in", () => {
  it("an icon, the menu of the editor and an address open the same window", async () => {
    const t = bench();
    const plugin = new IIIFPlugin(t.ctx.app, {} as never) as unknown as Plugin & { onload(): Promise<void> };
    await plugin.onload();
    const name = plugin.commands.find((c) => c.id === "insert-region")!.name;
    assert.deepEqual(plugin.ribbon.map((r) => r.title), [name]);
    assert.ok(plugin.protocols["iiif-plus"]);
    const titles: string[] = [];
    const item = {
      setTitle: (s: string) => (titles.push(s), item),
      setIcon: () => item,
      onClick: () => item,
    };
    t.events["editor-menu"]!({ addItem: (f: (i: typeof item) => void) => f(item) }, null, { file: null });
    assert.deepEqual(titles, [name]);
  });

  it("finds the page shown by an address of Gallica", () => {
    const canvases = [1, 3, 30].map((n) => ({ id: `https://x/ark:/12148/b1/f${n}/canvas` }) as IIIFCanvas);
    const page = (end: string) => pageInAddress(`https://gallica.bnf.fr/ark:/12148/b1${end}`, canvases)?.id;
    for (const end of ["/f30.item", "/f30", "/f30.image.r=hugo?rk=1;2", "/f30.highres"]) {
      assert.equal(page(end), canvases[2]!.id, end);
    }
    for (const end of ["", "/f4.item", "/f300.item", ".r=f30", "/f30x"]) assert.equal(page(end), undefined, end);
    assert.equal(pageInAddress("https://x.org/f30/manifest", canvases), undefined);
  });

  it("lists the documents used last first, with a picture", async () => {
    const t = bench();
    const source = (n: string, extra = ""): string => `---\ntitle: ${n}\niiif_manifest: https://x.org/${n}\n${extra}---\n`;
    await t.vault.createFolder("T");
    const copy = await t.vault.create("T/a.jpg", "");
    await t.vault.create("A.md", source("A", `iiif_thumbnail_local: ${copy.path}\niiif_thumbnail: https://x.org/a.jpg\n`));
    await t.vault.create("B.md", source("B", "iiif_thumbnail: https://x.org/b.jpg\n"));
    await t.vault.create("C.md", source("C", "iiif_thumbnail: javascript:x\n"));
    await t.vault.create("F.md", "---\ntype: iiif-fragment\nmanifest: https://x.org/A\n---\n");
    assert.deepEqual(
      listSourceNotes(t.ctx).map((s) => [s.title, s.thumbnail]),
      [["A", "app://local/T/a.jpg"], ["C", undefined], ["B", "https://x.org/b.jpg"]],
    );
  });
});
