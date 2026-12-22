import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { importManifestToVault } from "../../src/commands/importManifest.ts";
import { type RefreshReport, runRefreshManifest } from "../../src/commands/refreshManifest.ts";
import type { FieldChange } from "../../src/core/iiif/diff.ts";
import { RefreshSummaryModal } from "../../src/ui/refresh-modal/RefreshSummaryModal.ts";
import { loadManifest } from "../../src/vault/sources.ts";
import { real } from "../support/fixtures.ts";
import type { TFile } from "../support/obsidian.ts";
import { bench, type TestBench, v3Manifest } from "../support/vault.ts";

interface Shown {
  report: RefreshReport;
  accepted: Set<FieldChange>;
  onApply: (accepted: FieldChange[]) => Promise<void>;
}

const proto = RefreshSummaryModal.prototype as { open: () => void };
const realOpen = proto.open;
afterEach(() => void (proto.open = realOpen));

/** Run the command and return what the window would show. */
async function refresh(t: TestBench): Promise<Shown> {
  let shown: Shown | undefined;
  proto.open = function (this: unknown) {
    shown = this as Shown;
  };
  await runRefreshManifest(t.ctx);
  assert.ok(shown, "no window opened");
  return shown;
}

async function setup(raw: Record<string, unknown>): Promise<{ t: TestBench; path: string; url: string }> {
  const t = bench();
  const url = String(raw["id"] ?? raw["@id"]);
  t.web[url] = structuredClone(raw);
  const { file } = await importManifestToVault(t.ctx, await loadManifest(t.ctx, url));
  t.setActive(file as unknown as TFile);
  return { t, path: file.path, url };
}

const none = { added: [], removed: [], relabeled: [], reimaged: [] };

describe("refresh", () => {
  for (const name of ["vatican", "munich-mdz", "harvard-art-museums", "wellcome"]) {
    it(`finds nothing to say when ${name} changed nothing, as often as asked`, async () => {
      const { t, path } = await setup(real(name));
      for (let i = 0; i < 2; i++) {
        const { report, onApply } = await refresh(t);
        assert.deepEqual(report.fields, []);
        assert.deepEqual(report.canvases, none);
        const before = { ...t.vault.frontmatter(path), refreshed: undefined };
        await onApply([]);
        assert.deepEqual({ ...t.vault.frontmatter(path), refreshed: undefined }, before);
      }
    });
  }

  it("keeps my corrections and my date of import", async () => {
    const raw = v3Manifest("https://x.org/m", "Bible", {
      extra: { metadata: [{ label: { en: ["Place of origin"] }, value: { en: ["Paris"] } }] },
    });
    const { t, path, url } = await setup(raw);
    const file = t.vault.getAbstractFileByPath(path) as TFile;
    await t.vault.modify(
      file,
      t.vault.text(path).replace("place: Paris", "place: Rouen").replace(/^imported: .*$/m, "imported: 2020-01-01"),
    );
    // Not a word about it while the institution stands by its version…
    assert.deepEqual((await refresh(t)).report.fields, []);
    // …and an unticked proposal when it changes its mind.
    t.web[url] = { ...raw, metadata: [{ label: { en: ["Place of origin"] }, value: { en: ["Lyon"] } }] };
    const { report, accepted, onApply } = await refresh(t);
    assert.deepEqual(report.fields, [{ field: "place", mine: "Rouen", theirs: "Lyon", kind: "conflict" }]);
    assert.equal(accepted.size, 0);
    await onApply([]);
    const fm = t.vault.frontmatter(path);
    assert.equal(fm["place"], "Rouen");
    assert.equal(fm["imported"], "2020-01-01");
    assert.ok(fm["refreshed"]);
    // The decision holds: the same question is not asked twice.
    assert.deepEqual((await refresh(t)).report.fields, []);
  });

  it("sees canvases removed, replaced, inserted and renamed", async () => {
    const raw = v3Manifest("https://x.org/m", "Bible", { canvases: 4 });
    const { t, url } = await setup(raw);
    const next = structuredClone(raw);
    next.items[0]!["label"] = { none: ["plat supérieur"] };
    next.items[1]!["width"] = 2000;
    next.items.splice(2, 1);
    next.items.unshift({ ...structuredClone(raw.items[0]!), id: "https://x.org/new", label: { none: ["neuf"] } });
    t.web[url] = next;
    const { report } = await refresh(t);
    assert.deepEqual(report.canvases, {
      added: [{ id: "https://x.org/new", label: "neuf" }],
      removed: [{ id: "https://x.org/m/canvas/3", label: "f. 3" }],
      relabeled: [{ id: "https://x.org/m/canvas/1", from: "f. 1", to: "plat supérieur" }],
      reimaged: [{ id: "https://x.org/m/canvas/2", label: "f. 2" }],
    });
  });

  it("admits that a note from version 1.0 has nothing to compare with", async () => {
    const { t, path } = await setup(v3Manifest("https://x.org/m", "Bible"));
    const file = t.vault.getAbstractFileByPath(path) as TFile;
    await t.vault.modify(file, t.vault.text(path).replace(/^manifest_.*\n/gm, ""));
    const { report, onApply } = await refresh(t);
    assert.equal(report.canvases, null);
    await onApply([]);
    assert.deepEqual((await refresh(t)).report.canvases, none);
  });

  it("survives a renamed note", async () => {
    const { t, path } = await setup(v3Manifest("https://x.org/m", "Bible"));
    t.vault.rename(t.vault.getAbstractFileByPath(path) as TFile, "IIIF/Autre nom.md");
    assert.deepEqual((await refresh(t)).report.canvases, none);
  });
});
