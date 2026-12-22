import { Notice, requireApiVersion, TFile } from "obsidian";
import type { PluginContext } from "../context.ts";
import { CORPUS_BASE } from "../core/note/corpus-base.ts";
import { ensureFolder } from "../vault/files.ts";

/** Create the corpus view the first time, then simply open it. */
export async function runOpenCorpus(ctx: PluginContext): Promise<void> {
  if (!requireApiVersion("1.9.10")) {
    new Notice("The corpus view uses Bases, which needs Obsidian 1.9.10 or later.");
    return;
  }
  const { vault, workspace } = ctx.app;
  const folder = await ensureFolder(vault, ctx.settings.folder);
  const path = `${folder ? folder + "/" : ""}Corpus.base`;
  const known = vault.getAbstractFileByPath(path);
  const file = known instanceof TFile ? known : await vault.create(path, CORPUS_BASE);
  await workspace.getLeaf(false).openFile(file);
}
