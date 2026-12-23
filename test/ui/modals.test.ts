import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Page } from "playwright";
import type { LoadedManifest } from "../../src/vault/sources.ts";
import { parseManifest } from "../../src/core/iiif/parser.ts";
import { real } from "../support/fixtures.ts";
import { v3Info, v3Manifest } from "../support/vault.ts";
import { type TestPage, UIBench } from "./browser.ts";
import type { UI } from "./entry.ts";

declare const ui: UI;
declare const out: unknown[];

const M = "https://x.org/m";
let bench: UIBench;
before(async () => void (bench = await UIBench.start()));
after(() => bench.stop());

function source(raw: Record<string, unknown>): LoadedManifest {
  return { manifest: { ...parseManifest(raw), raw: null }, url: M, text: "" };
}

function web(canvases = 2): Record<string, unknown> {
  const files: Record<string, unknown> = { [M]: v3Manifest(M, "Bible", { canvases }) };
  for (let i = 1; i <= canvases; i++) files[`${M}/image/${i}/info.json`] = v3Info(`${M}/image/${i}`);
  return files;
}

async function openRegionPicker(t: TestPage, s: LoadedManifest | null): Promise<void> {
  await t.page.evaluate((s) => {
    new ui.RegionPickerModal(ui.ctx as never, s, async (r) => void out.push(r)).open();
  }, s);
}

const cta = (page: Page) => page.locator("button.mod-cta");
const received = (page: Page): Promise<any> => page.evaluate(() => out[0]);

/** Drag between two points given as fractions of the picture. */
async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = (await page.locator(".iiif-stage-overlay").boundingBox())!;
  const at = ([x, y]: [number, number]): [number, number] => [box.x + x * box.width, box.y + y * box.height];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
}

describe("windows asking for an address", () => {
  for (const name of ["ImportManifestModal", "ImportCollectionModal", "CanvasBrowserModal", "RegionPickerModal", "InsertTranscriptModal"]) {
    it(`${name}: the button follows what is typed, errors stay on screen`, async () => {
      const { page } = await bench.open();
      await page.evaluate((name) => {
        const M = (ui as any)[name];
        new M(ui.ctx, name === "ImportManifestModal" ? async () => {} : null, async () => {}).open();
      }, name);
      assert.ok(await cta(page).isDisabled());
      await page.fill("input", "https://x.org/none");
      assert.ok(await cta(page).isEnabled());
      await cta(page).click();
      await page.waitForFunction(() => document.querySelector(".iiif-error")?.textContent);
      assert.match((await page.textContent(".iiif-error"))!, /Not found on x\.org/);
      assert.ok(await page.locator("input").isEnabled());
      assert.equal(await page.inputValue("input"), "https://x.org/none");
      await page.close();
    });
  }

  it("the address cannot change under a running request", async () => {
    const { page } = await bench.open(web());
    await page.evaluate(() => {
      new ui.ImportManifestModal(ui.ctx as never, async (s) => void out.push(s.url)).open();
    });
    await page.fill("input", M);
    const locked = await page.evaluate(() => {
      document.querySelector<HTMLElement>("button.mod-cta")!.click();
      return new Promise((r) => setTimeout(() => r(document.querySelector("input")!.disabled), 0));
    });
    assert.equal(locked, true);
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.waitForFunction(() => out.length > 0);
    assert.equal(await received(page), M);
    assert.equal(await page.locator(".modal").count(), 0);
    await page.close();
  });
});

describe("region picker", () => {
  it("returns native pixels, with canvas geometry, and allows Insert at once", async () => {
    const t = await bench.open(web());
    const { page } = t;
    await openRegionPicker(t, source(v3Manifest(M, "Bible", { canvases: 2 })));
    await page.click(".iiif-tile >> nth=0");
    assert.ok(await cta(page).isDisabled());
    await drag(page, [0.25, 0.25], [0.75, 0.75]);
    assert.ok(await cta(page).isEnabled());
    await cta(page).click();
    await page.waitForFunction(() => out.length > 0);
    const r = await received(page);
    // The image is 4000 × 5600, the canvas 1000 × 1400.
    for (const [k, v] of Object.entries({ x: 1000, y: 1400, w: 2000, h: 2800 })) {
      assert.ok(Math.abs(r.region[k] - v) <= 12, `${k}: ${r.region[k]} instead of ${v}`);
    }
    assert.equal(r.caption, "Bible, f. 1");
    assert.deepEqual(r.geometry.canvas, { w: 1000, h: 1400 });
    await page.close();
  });

  it("keeps the region when going back, and when the window is resized", async () => {
    const t = await bench.open(web());
    const { page } = t;
    await openRegionPicker(t, source(v3Manifest(M, "Bible", { canvases: 2 })));
    await page.click(".iiif-tile >> nth=0");
    await drag(page, [0.2, 0.2], [0.6, 0.5]);
    const field = page.locator(".iiif-stage-readout input");
    const before = await field.inputValue();
    await page.getByRole("button", { name: "Back" }).click();
    await page.click(".iiif-tile >> nth=0");
    await page.locator(".iiif-stage-selection.is-visible").waitFor();
    assert.equal(await field.inputValue(), before);

    const share = (): Promise<number> =>
      page.evaluate(() => {
        const w = (s: string): number => document.querySelector(s)!.getBoundingClientRect().width;
        return w(".iiif-stage-selection") / w(".iiif-stage-overlay");
      });
    const wide = await share();
    await page.setViewportSize({ width: 420, height: 500 });
    assert.ok(Math.abs((await share()) - wide) < 0.01);
    await page.close();
  });

  it("accepts a region typed at the keyboard and refuses an impossible one", async () => {
    const t = await bench.open(web(1));
    const { page } = t;
    await openRegionPicker(t, source(v3Manifest(M, "Bible")));
    await page.click(".iiif-tile");
    const field = page.locator(".iiif-stage-readout input");
    await field.fill("3990, 0, 100, 100");
    assert.ok(await cta(page).isDisabled());
    await field.fill("10,20,30,40");
    await cta(page).click();
    await page.waitForFunction(() => out.length > 0);
    assert.deepEqual((await received(page)).region, { x: 10, y: 20, w: 30, h: 40 });
    await page.close();
  });

  it("a plain click does not erase the selection", async () => {
    const t = await bench.open(web(1));
    const { page } = t;
    await openRegionPicker(t, source(v3Manifest(M, "Bible")));
    await page.click(".iiif-tile");
    await drag(page, [0.2, 0.2], [0.6, 0.5]);
    await page.mouse.click(600, 300);
    assert.ok(await cta(page).isEnabled());
    await page.close();
  });

  it("says so when the image cannot be measured or cut", async () => {
    const files = web(1);
    const t = await bench.open({ ...files, [`${M}/image/1/info.json`]: { ...v3Info("x"), profile: "level0" } });
    await openRegionPicker(t, source(v3Manifest(M, "Bible")));
    await t.page.click(".iiif-tile");
    await t.page.getByText("only delivers whole images").waitFor();
    await t.page.close();

    const missing = await bench.open({ [M]: files[M] });
    await openRegionPicker(missing, source(v3Manifest(M, "Bible")));
    await missing.page.click(".iiif-tile");
    await missing.page.getByRole("button", { name: "Try again" }).waitFor();
    assert.match((await missing.page.textContent("[role=status]"))!, /size of the image could not be read/);
    await missing.page.close();
  });

  it("loads one page of thumbnails, not the whole volume", async () => {
    const t = await bench.open();
    await openRegionPicker(t, source(v3Manifest(M, "Bible", { canvases: 548 })));
    assert.equal(await t.page.locator(".iiif-tile").count(), 24);
    await t.page.fill("input[type=search]", "f. 540");
    assert.equal(await t.page.locator(".iiif-tile").count(), 1);
    assert.match((await t.page.textContent(".iiif-tile"))!, /540\. f\. 540/);
    assert.ok(t.requests.length <= 25, `${t.requests.length} requests`);
    await t.page.close();
  });
});

describe("canvas browser", () => {
  it("works from the keyboard with a single action bar", async () => {
    const { page } = await bench.open(web(5));
    await page.evaluate((s) => {
      new ui.CanvasBrowserModal(ui.ctx as never, s, async (c) => void out.push(c.map((x) => x.label))).open();
    }, source(v3Manifest(M, "Bible", { canvases: 5 })));
    for (const n of [3, 1]) {
      await page.focus(`.iiif-tile >> nth=${n}`);
      await page.keyboard.press("Enter");
    }
    assert.equal(await page.evaluate(() => document.activeElement!.getAttribute("aria-pressed")), "true");
    assert.equal(await page.locator(".iiif-actions").count(), 1);
    await page.getByRole("button", { name: "Insert (2)" }).click();
    await page.waitForFunction(() => out.length > 0);
    assert.deepEqual(await received(page), ["f. 2", "f. 4"]);
    await page.close();
  });

  it("falls back to another picture, then to a label", async () => {
    const m = source(v3Manifest(M, "Bible"));
    m.manifest.canvases[0]!.imageService = { id: "https://x.org/broken?" };
    m.manifest.canvases[0]!.imageUrl = "https://x.org/none.png";
    const { page } = await bench.open();
    await page.evaluate((s) => {
      new ui.CanvasBrowserModal(ui.ctx as never, s, async () => {}).open();
    }, m);
    await page.route("**/broken*/**", (r) => r.abort());
    await page.getByText("no preview").waitFor();
    await page.close();
  });
});

describe("fragments in the picker", () => {
  it("zooming asks for the part in view, and refines the region in the same units", async () => {
    const t = await bench.open(web(1));
    const { page } = t;
    await openRegionPicker(t, source(v3Manifest(M, "Bible")));
    await page.click(".iiif-tile");
    const field = page.locator(".iiif-stage-readout input");
    await field.fill("1000, 1000, 400, 400");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForFunction(() => !document.querySelector(".iiif-stage")!.classList.contains("is-loading"));
    assert.ok(t.requests.some((u) => u.includes("/900,900,600,600/")), t.requests.join("\n"));
    assert.equal(await field.inputValue(), "1000, 1000, 400, 400");
    // In view: 600 pixels from (900, 900).
    await drag(page, [0.5, 0.5], [0.75, 0.75]);
    const [x, , w] = (await field.inputValue()).split(",").map(Number) as [number, number, number];
    assert.ok(Math.abs(x - 1200) <= 3 && Math.abs(w - 150) <= 4, await field.inputValue());
    await page.getByRole("button", { name: "Whole page" }).click();
    await cta(page).click();
    await page.waitForFunction(() => out.length > 0);
    assert.equal((await received(page)).asFragment, true);
    await page.close();
  });

  it("comes back to the whole page when the server refuses to enlarge", async () => {
    const t = await bench.open(web(1));
    const { page } = t;
    await page.route("**/900,900,600,600/**", (r) => r.fulfill({ status: 403, body: "" }));
    await openRegionPicker(t, source(v3Manifest(M, "Bible")));
    await page.click(".iiif-tile");
    await page.locator(".iiif-stage-readout input").fill("1000,1000,400,400");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByText("refuses to enlarge").waitFor();
    await page.waitForFunction(() => !document.querySelector(".iiif-stage")!.classList.contains("is-loading"));
    await page.getByText("refuses to enlarge").waitFor();
    assert.ok(await cta(page).isEnabled());
    await page.close();
  });

  it("offers the sources of the vault, filtered by title", async () => {
    const { page } = await bench.open(web(1));
    await page.evaluate((url) => {
      const files = ["Bible", "Évangiles"].map((basename, i) => ({ basename, path: basename, stat: { ctime: i } }));
      const app = {
        vault: { getMarkdownFiles: () => files },
        metadataCache: {
          getFileCache: (f: { basename: string }) => ({
            frontmatter: {
              title: f.basename,
              iiif_manifest: f.basename === "Bible" ? url : "https://x.org/p",
              iiif_thumbnail: "https://x.org/t/default.jpg",
            },
          }),
        },
      };
      new ui.RegionPickerModal({ ...ui.ctx, app } as never, null, async () => {}).open();
    }, M);
    // The last one used comes first, with its picture.
    assert.deepEqual(await page.locator(".iiif-known-item").allInnerTexts(), ["Évangiles", "Bible"]);
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>(".iiif-known-item img")!.naturalWidth > 0);
    await page.fill("input", "evangiles");
    assert.equal(await page.locator(".iiif-known-item").innerText(), "Évangiles");
    await page.fill("input", "bib");
    await page.locator(".iiif-known-item").click();
    await page.getByText("Choose a page").waitFor();
    await page.locator(".iiif-tile").waitFor();
    await page.close();
  });

  it("asks before contacting an unknown server, not for Gallica or a known document", async () => {
    const G = "https://openapi.bnf.fr/presentation/iiif/gallica/1.0.0/presentation/v3/ark:/12148/btest1";
    const gallica = v3Manifest(`${G}/manifest.json`, "Hugo", { canvases: 3 });
    gallica.items.forEach((c, i) => void (c["id"] = `${G}/f${i + 1}/canvas`));
    const t = await bench.open({
      ...web(1),
      [`${G}/manifest.json`]: gallica,
      [`${G}/manifest.json/image/1/info.json`]: v3Info(`${G}/manifest.json/image/1`),
    });
    const { page } = t;
    const share = (url: string) =>
      page.evaluate((url) => {
        document.querySelector(".modal")?.remove();
        new ui.RegionPickerModal({ ...ui.bench().ctx, http: ui.ctx.http } as never, null, async () => {}, url).open();
      }, url);
    await share(M);
    assert.equal(await page.inputValue("input"), M);
    await page.waitForTimeout(200);
    assert.deepEqual(t.requests, []);
    await cta(page).click();
    await page.getByText("Choose a page").waitFor();

    await share("https://gallica.bnf.fr/ark:/12148/btest1");
    await page.getByText("Choose a page").waitFor();
    assert.equal(await page.locator(".iiif-tile").count(), 3);
    // The page being read opens directly; the others are one step back.
    await share("https://gallica.bnf.fr/ark:/12148/btest1/f2.item?rk=21459;2");
    await page.getByText("Draw around the detail").waitFor();
    await page.getByText("f. 2", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Back" }).click();
    assert.equal(await page.locator(".iiif-tile").count(), 3);

    // Mandragore gives the place of the illumination: only Insert is left to do.
    t.requests.length = 0;
    await share("https://mandragore.bnf.fr/mirador/ark:/12148/btest1/f1#100,140,500,700");
    await page.locator(".iiif-stage-selection.is-visible").waitFor();
    assert.equal(await page.inputValue(".iiif-stage-readout input"), "400, 560, 2000, 2800");
    assert.ok(await cta(page).isEnabled());
    await page.getByRole("button", { name: "Clear" }).click();
    assert.ok(await cta(page).isDisabled());

    for (const junk of ["true", "javascript:alert(1)", "file:///etc/passwd"]) {
      await share(junk);
      assert.equal(await page.inputValue("input"), "");
    }
    await page.close();
  });
});

describe("text of a newspaper page", () => {
  const paper = real("cookbook-newspaper");
  const lines = real("cookbook-newspaper-lines") as { id: string; items: Array<Record<string, any>> };
  const url = String(paper["id"]);
  const canvas = (paper["items"] as Array<Record<string, any>>)[0]!;
  const service = String(canvas["items"][0].items[0].body.service[0].id);
  const files = {
    [url]: paper,
    [canvas["annotations"][0].id]: lines,
    [`${service}/info.json`]: v3Info(service, 3602, 5000),
  };
  const line = lines.items[5]!;
  const text = String(line["body"].value);

  /** The real command, on a vault in memory, up to the choice of the page. */
  async function start(page: Page): Promise<void> {
    await page.evaluate((url) => {
      const b = ui.bench();
      Object.assign(b.ctx, { http: ui.ctx.http });
      const editor = ui.fakeEditor();
      Object.assign(window, { b, editor });
      void ui.runInsertRegion(b.ctx, editor);
      return url;
    }, url);
    await page.fill("input", url);
    await cta(page).click();
    await page.locator(".iiif-tile").first().click();
    await page.locator(".iiif-page-line").first().waitFor();
  }

  it("a line becomes a cited fragment with its text in two clicks", async () => {
    const { page } = await bench.open(files);
    await start(page);
    await page.locator(".iiif-page-line").nth(5).click();
    await cta(page).click();
    await page.waitForFunction(() => (window as any).editor.text !== "");
    const { embed, note } = await page.evaluate(() => {
      const { b, editor } = window as any;
      const path = b.vault.paths().find((p: string) => p.startsWith("IIIF/Fragments/"));
      return { embed: editor.text as string, note: b.vault.text(path) as string };
    });
    assert.match(embed, /^!\[\[IIIF\/Fragments\/.+\]\]$/);
    const selector = String(line["target"].selector.value);
    assert.ok(note.includes(`selector: '${selector}'`) || note.includes(`selector: ${selector}`), note);
    assert.ok(note.includes(`transcription: `) && note.includes(text.split(" ")[0]!), note);
    assert.match(note, /\n> .+\n\n.*\(detail\)/);
    await page.close();
  });

  it("drawing around a line fills in its text, which can be corrected", async () => {
    const { page } = await bench.open(files);
    await start(page);
    const [x, y, w, h] = String(line["target"].selector.value).slice(5).split(",").map(Number) as [number, number, number, number];
    const field = page.locator(".iiif-stage-readout input");
    await field.fill(`${x}, ${y}, ${w}, ${h}`);
    const area = page.locator("textarea");
    assert.equal(await area.inputValue(), text);
    await area.fill("corrected");
    await field.fill(`${x}, ${y}, ${w - 1}, ${h}`);
    assert.equal(await area.inputValue(), "corrected", "a correction is not overwritten");
    await page.close();
  });

  it("filters without regard to case or the long s", async () => {
    const { page } = await bench.open(files);
    await start(page);
    const all = await page.locator(".iiif-page-line").count();
    assert.equal(all, lines.items.length);
    await page.fill(".iiif-page-text input", text.toUpperCase());
    assert.equal(await page.locator(".iiif-page-line").first().textContent(), text);
    assert.ok((await page.locator(".iiif-page-line").count()) < all);
    // Zoomed on one place, choosing a line elsewhere shows the page again.
    await page.locator(".iiif-stage-readout input").fill("3000, 4000, 100, 100");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.locator(".iiif-page-line").first().click();
    await page.getByRole("button", { name: "Whole page" }).waitFor({ state: "hidden" });
    await page.fill(".iiif-page-text input", "zzzz");
    await page.getByText("No line contains these words").waitFor();
    await page.close();
  });

  it("keeps the region right when the image is resized while drawing", async () => {
    const { page } = await bench.open(files);
    await start(page);
    const overlay = page.locator(".iiif-stage-overlay");
    const at = async (fx: number, fy: number): Promise<[number, number]> => {
      const o = (await overlay.boundingBox())!;
      return [o.x + o.width * fx, o.y + o.height * fy];
    };
    const before = (await overlay.boundingBox())!.width;
    await page.mouse.move(...(await at(0.2, 0.2)));
    await page.mouse.down();
    await page.setViewportSize({ width: 900, height: 700 });
    assert.ok((await overlay.boundingBox())!.width < before - 20, "the image did change size");
    await page.mouse.move(...(await at(0.6, 0.5)), { steps: 4 });
    await page.mouse.up();
    const region = (await page.locator(".iiif-stage-readout input").inputValue()).split(",").map(Number);
    [0.2 * 3602, 0.2 * 5000, 0.4 * 3602, 0.3 * 5000].forEach((wanted, i) => {
      assert.ok(Math.abs(region[i]! - wanted) < 25, `${region.join()} at ${i}`);
    });
    await page.close();
  });

  it("a page whose text cannot be loaded still works", async () => {
    const { [canvas["annotations"][0].id]: _, ...rest } = files;
    const { page } = await bench.open(rest);
    await openRegionPicker({ page, requests: [] }, { manifest: { ...parseManifest(paper), raw: null }, url, text: "" });
    await page.locator(".iiif-tile").first().click();
    await page.getByText("The text of this page could not be loaded").waitFor();
    await page.locator(".iiif-stage-readout input").fill("10, 10, 50, 50");
    assert.ok(await cta(page).isEnabled());
    await page.close();
  });
});
