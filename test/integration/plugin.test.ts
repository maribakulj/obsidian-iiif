import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import IIIFPlugin from "../../src/main.ts";
import type { Command } from "../support/obsidian.ts";
import { notices } from "../support/obsidian.ts";
import { bench } from "../support/vault.ts";

const read = (f: string): Record<string, any> => JSON.parse(readFileSync(f, "utf8")) as Record<string, any>;

describe("plugin", () => {
  it("registers its commands, and every one of them survives an empty workspace", async () => {
    const { ctx } = bench();
    const plugin = new IIIFPlugin(ctx.app, {} as never) as IIIFPlugin & { commands: Command[] };
    await plugin.onload();
    const ids = plugin.commands.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    notices.length = 0;
    for (const id of ["refresh-manifest", "open-in-viewer", "copy-viewer-link", "export-annotations", "copy-citation", "check-fragment"]) {
      plugin.commands.find((c) => c.id === id)!.callback!();
    }
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual([...new Set(notices)].sort(), [
      "Open a IIIF note first.",
      "Open a IIIF note, or put the cursor on a line that links to one.",
      "Open a note first.",
    ]);
  });

  it("follows the naming rules of the community list", () => {
    const m = read("manifest.json");
    assert.match(m["id"], /^[a-z-]+$/);
    assert.doesNotMatch(m["id"] + m["name"], /obsidian|plugin/i);
    assert.match(m["description"], /^.{10,250}\.$/);
    assert.equal(m["version"], read("package.json")["version"]);
    assert.equal(read("versions.json")[m["version"]], m["minAppVersion"]);
  });
});
