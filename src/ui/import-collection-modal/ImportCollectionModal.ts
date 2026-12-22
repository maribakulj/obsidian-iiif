import { Notice } from "obsidian";
import { type CollectionImportResult, importCollection } from "../../commands/importCollection.ts";
import type { PluginContext } from "../../context.ts";
import { parseCollection } from "../../core/iiif/parser.ts";
import type { IIIFCollection } from "../../core/iiif/types.ts";
import { formatError } from "../../core/util/errors.ts";
import { IIIFModal, plural } from "../shared/modal.ts";

const PREVIEWED = 50;

/** Address → preview → import with progress → summary. */
export class ImportCollectionModal extends IIIFModal {
  private url = "";

  constructor(private readonly ctx: PluginContext) {
    super(ctx.app, "iiif-collection");
  }

  protected render(): void {
    this.renderUrlForm({
      title: "Import IIIF collection",
      name: "Collection address",
      desc: "Address of a IIIF Presentation collection, version 2 or 3.",
      value: this.url,
      submit: "Next",
      load: async (url) => {
        this.url = url;
        const { data } = await this.ctx.http.json(url, { signal: this.signal });
        this.renderPreview(
          parseCollection(data, { preferredLanguages: this.ctx.settings.preferredLanguages }),
        );
      },
    });
  }

  private renderPreview(c: IIIFCollection): void {
    const body = this.reset("Import IIIF collection");
    const manifests = c.items.filter((i) => i.type === "Manifest").length;
    const subs = c.items.length - manifests;
    body.createEl("strong", { text: c.label });
    body.createEl("p", {
      cls: "iiif-muted",
      text:
        plural(manifests, "manifest") +
        (subs > 0 ? ` · ${plural(subs, "sub-collection")} (listed, not imported)` : ""),
    });
    const list = body.createEl("ol", { cls: "iiif-list" });
    for (const item of c.items.slice(0, PREVIEWED)) list.createEl("li", { text: item.label });
    if (c.items.length > PREVIEWED) {
      body.createEl("p", { cls: "iiif-muted", text: `… and ${c.items.length - PREVIEWED} more` });
    }
    this.setActions([
      { label: "Back", onClick: () => this.render() },
      {
        label: `Import ${plural(manifests, "manifest")}`,
        cta: true,
        disabled: manifests === 0,
        onClick: () => this.runImport(c),
      },
    ]);
  }

  private async runImport(c: IIIFCollection): Promise<void> {
    const cancel = new AbortController();
    const body = this.reset("Import IIIF collection");
    const text = body.createEl("p", { text: "Starting…" });
    const bar = body.createEl("progress", { cls: "iiif-progress" });
    bar.max = c.items.length;
    bar.value = 0;
    body.createEl("p", {
      cls: "iiif-muted",
      text: "You can close this window: the import goes on in the background.",
    });
    this.setActions([
      { label: "Stop import", onClick: () => cancel.abort() },
      { label: "Close", onClick: () => this.close() },
    ]);
    try {
      const result = await importCollection(this.ctx, c, this.url, {
        signal: cancel.signal,
        onProgress: (done, total) => {
          bar.value = done;
          text.setText(`${done} / ${total}`);
        },
      });
      if (this.signal.aborted) new Notice(`${c.label}: ${summary(result)}.`);
      else this.renderDone(result);
    } catch (e) {
      if (this.signal.aborted) new Notice(`Collection import failed. ${formatError(e)}`);
      else {
        this.renderPreview(c);
        throw e;
      }
    }
  }

  private renderDone(result: CollectionImportResult): void {
    const body = this.reset("Import IIIF collection");
    body.createEl("p", { text: `${summary(result)}.` });
    const failed = result.reports.filter((r) => r.status === "failed");
    if (failed.length > 0) {
      const list = body.createEl("ul", { cls: "iiif-list" });
      for (const r of failed) list.createEl("li", { text: `${r.entry.label}: ${r.errorMessage}` });
    }
    this.setActions([
      { label: "Close", onClick: () => this.close() },
      {
        label: "Open index",
        cta: true,
        onClick: async () => {
          await this.app.workspace.getLeaf(false).openFile(result.indexFile);
          this.close();
        },
      },
    ]);
  }
}

function summary({ reports }: CollectionImportResult): string {
  const parts: string[] = [];
  for (const [status, words] of [
    ["imported", "imported"],
    ["existing", "already in your vault"],
    ["failed", "failed"],
    ["cancelled", "not imported"],
    ["skipped", "sub-collections skipped"],
  ] as const) {
    const n = reports.filter((r) => r.status === status).length;
    if (n > 0) parts.push(`${n} ${words}`);
  }
  return parts.join(", ") || "Nothing to import";
}
