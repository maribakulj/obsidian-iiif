import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { importCollection } from "../../src/commands/importCollection.ts";
import { importManifestToVault } from "../../src/commands/importManifest.ts";
import { parseCollection } from "../../src/core/iiif/parser.ts";
import { sha256 } from "../../src/core/util/hash.ts";
import { loadManifest } from "../../src/vault/sources.ts";
import { notices, type TFile } from "../support/obsidian.ts";
import { bench, type TestBench, v3Manifest } from "../support/vault.ts";

async function importUrl(t: TestBench, url: string): Promise<{ file: TFile; created: boolean }> {
  return (await importManifestToVault(t.ctx, await loadManifest(t.ctx, url))) as never;
}

const notes = (t: TestBench): string[] => t.vault.paths().filter((p) => p.endsWith(".md"));

beforeEach(() => void (notices.length = 0));

describe("importing a manifest", () => {
  it("writes the note and keeps the manifest as received", async () => {
    const t = bench();
    // Unusual spacing must survive: the copy is evidence, not a rewrite.
    t.web["https://x.org/m"] = JSON.stringify(v3Manifest("https://x.org/m", "Bible"), null, 3);
    const { file } = await importUrl(t, "https://x.org/m");
    assert.equal(file.path, "IIIF/Bible.md");
    const fm = t.vault.frontmatter(file.path);
    const copy = String(fm["manifest_copy"]).slice(2, -2);
    assert.equal(t.vault.text(copy), t.web["https://x.org/m"]);
    assert.equal(fm["manifest_sha256"], await sha256(t.vault.text(copy)));
  });

  it("opens the existing note instead of making a second one, even after a move", async () => {
    const t = bench();
    t.web["https://x.org/m"] = v3Manifest("https://x.org/m", "Bible");
    const { file } = await importUrl(t, "https://x.org/m");
    await t.vault.createFolder("Sources");
    t.vault.rename(file, "Sources/Ma Bible.md");
    const again = await importUrl(t, "https://x.org/m");
    assert.equal(again.created, false);
    assert.equal(again.file.path, "Sources/Ma Bible.md");
    assert.equal(notes(t).length, 1);
  });

  it("never overwrites the thumbnail of another note", async () => {
    const t = bench({ snapshotThumbnails: true });
    for (const n of [1, 2]) t.web[`https://x.org/${n}`] = v3Manifest(`https://x.org/${n}`, "Livre d'heures");
    for (const n of [1, 2]) await importUrl(t, `https://x.org/${n}`);
    const images = t.vault.paths().filter((p) => p.endsWith(".jpg"));
    assert.equal(images.length, 2);
    // A space in a Markdown target breaks the image.
    assert.match(t.vault.text("IIIF/Livre d'heures 1.md"), /!\[\]\(_attachments\/Livre%20d'heures%201-thumb\.jpg\)/);
  });

  it("imports even when the thumbnail cannot be copied, and says so", async () => {
    const t = bench({ snapshotThumbnails: true });
    t.web["https://x.org/m"] = v3Manifest("https://x.org/m", "Bible", {
      extra: { thumbnail: [{ id: "https://x.org/gone.png", type: "Image" }] },
    });
    const { file } = await importUrl(t, "https://x.org/m");
    assert.match(t.vault.text(file.path), /!\[\]\(https:\/\/x\.org\/gone\.png\)/);
    assert.match(notices.join(), /Thumbnail not copied/);
  });

  it("neutralizes active content sent by a server", async () => {
    const t = bench();
    t.web["https://x.org/m"] = v3Manifest("https://x.org/m", "<% tp.x() %> [[a]]", {
      extra: { summary: { en: ["ok\n\n```dataviewjs\nalert(1)\n```\n<img src=x onerror=alert(1)>"] } },
    });
    const { file } = await importUrl(t, "https://x.org/m");
    const text = t.vault.text(file.path);
    assert.doesNotMatch(text, /^```/m);
    assert.doesNotMatch(text, /<%|<img/);
    assert.doesNotMatch(text.split("\n---\n")[1]!, /\[\[a\]\]/);
    assert.equal(t.vault.frontmatter(file.path)["title"], "<% tp.x() %> [[a]]");
  });
});

describe("importing a collection", () => {
  const collection = (label: string, ids: string[]) =>
    parseCollection({
      "@context": "http://iiif.io/api/presentation/3/context.json",
      id: "https://x.org/c",
      type: "Collection",
      label: { none: [label] },
      items: ids.map((id) => ({ id, type: "Manifest", label: { none: ["Bible"] } })),
    });

  it("handles manifests with the same title imported side by side", async () => {
    for (const snapshotThumbnails of [false, true]) {
      const t = bench({ snapshotThumbnails });
      const ids = [1, 2, 3, 4, 5].map((n) => `https://x.org/${n}`);
      for (const id of ids) t.web[id] = v3Manifest(id, "Bible");
      const { reports } = await importCollection(t.ctx, collection("Corpus", ids), "https://x.org/c");
      assert.deepEqual(reports.map((r) => r.status), ids.map(() => "imported"));
      assert.equal(new Set(reports.map((r) => r.notePath)).size, 5);
      assert.equal(notes(t).length, 6);
      const folders = notes(t).filter((p) => p.startsWith("IIIF/Corpus/"));
      assert.equal(folders.length, 6);
    }
  });

  it("does not confuse the index with a manifest of the same title", async () => {
    const t = bench();
    t.web["https://x.org/1"] = v3Manifest("https://x.org/1", "Le Figaro");
    const r = await importCollection(t.ctx, collection("Le Figaro", ["https://x.org/1"]), "https://x.org/c");
    assert.equal(r.reports[0]!.status, "imported");
    const note = `${r.reports[0]!.notePath}.md`;
    assert.notEqual(note, r.indexFile.path);
    assert.equal(t.vault.frontmatter(note)["iiif_manifest"], "https://x.org/1");
    assert.equal(
      t.vault.frontmatter(note)["collection_index"],
      `[[${r.indexFile.path.replace(/\.md$/, "")}]]`,
    );
    assert.ok(t.vault.text(r.indexFile.path).includes(`[[${r.reports[0]!.notePath}\\|`));
  });

  it("can be run again: finished items are recognized, failures retried", async () => {
    const t = bench();
    const ids = ["https://x.org/1", "https://x.org/2"];
    t.web[ids[0]!] = v3Manifest(ids[0]!, "One");
    const first = await importCollection(t.ctx, collection("C", ids), "https://x.org/c");
    assert.deepEqual(first.reports.map((r) => r.status), ["imported", "failed"]);
    t.web[ids[1]!] = v3Manifest(ids[1]!, "Two");
    const second = await importCollection(t.ctx, collection("C", ids), "https://x.org/c");
    assert.deepEqual(second.reports.map((r) => r.status), ["existing", "imported"]);
    assert.equal(first.indexFile.path, second.indexFile.path);
    const { imported_ok, imported_failed } = t.vault.frontmatter(second.indexFile.path);
    assert.deepEqual([imported_ok, imported_failed], [2, 0]);
  });

  it("leaves what was written in the index alone, table included", async () => {
    const t = bench();
    const ids = ["https://x.org/1", "https://x.org/2", "https://x.org/3"];
    t.web[ids[0]!] = v3Manifest(ids[0]!, "One");
    t.web[ids[1]!] = v3Manifest(ids[1]!, "Two");
    const run = (items: string[], signal?: AbortSignal) =>
      importCollection(t.ctx, collection("C", items), "https://x.org/c", { signal });
    const { indexFile } = await run(ids);
    const file = indexFile as unknown as TFile;
    // A column of remarks, a corrected label, a list above that looks the same.
    const mine = (await t.vault.read(file))
      .replace("| # | Label | Note | Status |", "| #  | Label | Note | Status | Remarques |")
      .replace("| ---: | --- | --- | --- |", "| ---: | --- | --- | --- | --- |")
      .replace(/^(\| \d .*)$/gm, "$1 lu |")
      .replace(/^\| 1 \| ([^|]+) \|/m, "| 1 | $1 (à relire) |")
      .replace("## Manifests", "> 12 items · à vérifier\n\n## A lire\n\n| # | Label | Note | Status |\n| --- | --- | --- | --- |\n| 1 | x | y | urgent |\n\n## Manifests");
    await t.vault.modify(file, mine);

    t.web[ids[2]!] = v3Manifest(ids[2]!, "Three");
    t.web["https://x.org/4"] = v3Manifest("https://x.org/4", "Four");
    await run([...ids, "https://x.org/4"]);
    const text = t.vault.text(file.path);
    for (const kept of ["| Remarques |", "> 12 items · à vérifier", "| 1 | x | y | urgent |"]) {
      assert.ok(text.includes(kept), kept);
    }
    assert.equal(text.match(/ lu \|$/gm)!.length, 3);
    assert.ok(mine.includes("(à relire)") && text.includes("(à relire)"));
    assert.match(text, /^\| 3 \| .* \| \[\[IIIF\/C\/Three\\\|Three\]\] \| imported \| lu \|\n\| 4 \| .*Four/m);

    // Stopped at once, then with every server down: what is there stays there.
    t.web = {};
    const stopped = new AbortController();
    stopped.abort();
    const all = [...ids, "https://x.org/4"];
    for (const signal of [stopped.signal, undefined]) {
      const { reports } = await run(all, signal);
      assert.deepEqual(reports.map((r) => r.status), all.map(() => "existing"));
    }
    assert.equal(t.vault.text(file.path).match(/^\| \d \| .*\[\[IIIF/gm)!.length, 4);
    assert.equal(notes(t).filter((p) => /\/C( \d)?\.md$/.test(p)).length, 1);
  });

  it("stops when asked and writes down what is missing", async () => {
    const t = bench();
    const ids = Array.from({ length: 20 }, (_, n) => `https://x.org/${n}`);
    for (const id of ids) t.web[id] = v3Manifest(id, id.slice(-2));
    const cancel = new AbortController();
    const { reports, indexFile } = await importCollection(t.ctx, collection("C", ids), "https://x.org/c", {
      signal: cancel.signal,
      onProgress: (done) => void (done === 4 && cancel.abort()),
    });
    const count = (s: string): number => reports.filter((r) => r.status === s).length;
    assert.ok(count("imported") >= 4 && count("cancelled") >= 10);
    assert.equal(count("failed"), 0);
    assert.match(t.vault.text(indexFile.path), /not imported \(cancelled\)/);

    // The second run completes the same index and keeps what was written in it.
    const file = indexFile as unknown as TFile;
    await t.vault.modify(file, `${await t.vault.read(file)}\nMes remarques\n`);
    const again = await importCollection(t.ctx, collection("C", ids), "https://x.org/c");
    assert.equal(again.indexFile.path, indexFile.path);
    const text = t.vault.text(indexFile.path);
    assert.doesNotMatch(text, /cancelled/);
    assert.equal(text.match(/^\| \d+ \|/gm)!.length, 20);
    assert.match(text, /\nMes remarques\n$/);
  });
});
