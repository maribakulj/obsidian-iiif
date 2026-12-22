import type { PluginContext } from "../../context.ts";
import { mdInline } from "../../core/text/markdown.ts";
import { collectTranscripts } from "../../core/transcripts/detect.ts";
import { fetchTranscriptText } from "../../core/transcripts/fetch.ts";
import type { TranscriptSource } from "../../core/transcripts/types.ts";
import { listSourceNotes, loadManifest, type LoadedManifest } from "../../vault/sources.ts";
import { IIIFModal } from "../shared/modal.ts";

/** List the texts a manifest declares and insert one of them. */
export class InsertTranscriptModal extends IIIFModal {
  private url = "";
  private busy = false;

  constructor(
    private readonly ctx: PluginContext,
    private source: LoadedManifest | null,
    private readonly onInsert: (markdown: string) => Promise<void>,
  ) {
    super(ctx.app, "iiif-transcript");
  }

  protected render(): void {
    if (this.source) this.renderList(this.source);
    else {
      this.renderUrlForm({
        title: "Insert IIIF transcript",
        name: "Manifest address",
        known: listSourceNotes(this.ctx),
        desc: "Address of a IIIF Presentation manifest, version 2 or 3.",
        value: this.url,
        submit: "Next",
        load: async (url) => {
          this.url = url;
          this.source = await loadManifest(this.ctx, url, { signal: this.signal });
          this.render();
        },
      });
    }
  }

  private renderList({ manifest }: LoadedManifest): void {
    const body = this.reset("Insert IIIF transcript");
    body.createEl("p", { text: manifest.label, cls: "iiif-muted" });
    const found = collectTranscripts(manifest).filter((t) => t.format !== "unknown");
    if (found.length === 0) {
      body.createEl("p", { text: "This manifest declares no text the plugin can read." });
    }
    const list = body.createDiv({ cls: "iiif-rows" });
    for (const t of found) {
      const row = list.createDiv({ cls: "iiif-row" });
      const main = row.createDiv();
      main.createDiv({ text: scopeLabel(t, manifest.label) });
      main.createDiv({
        cls: "iiif-muted",
        text: `${t.format.toUpperCase()} · ${t.resource.label ?? t.resource.id.split("/").pop()}`,
      });
      const button = row.createEl("button", { text: "Insert" });
      button.addEventListener("click", () => {
        if (this.busy) return;
        this.busy = true;
        button.setText("Loading…");
        error.setText("");
        this.insert(t, manifest.label)
          .catch((e: unknown) => error.setText((e as Error).message))
          .finally(() => {
            this.busy = false;
            button.setText("Insert");
          });
      });
    }
    const error = body.createEl("p", { cls: "iiif-error", attr: { role: "alert" } });
    this.setActions([
      {
        label: "Other manifest",
        onClick: () => {
          this.source = null;
          this.render();
        },
      },
      { label: "Close", onClick: () => this.close() },
    ]);
  }

  private async insert(t: TranscriptSource, manifestLabel: string): Promise<void> {
    const text = await fetchTranscriptText(this.ctx.http, t, {
      maxChars: this.ctx.settings.transcriptMaxChars,
    });
    if (this.signal.aborted) return;
    const heading = `## Transcript: ${mdInline(scopeLabel(t, manifestLabel))}`;
    // One Markdown line per line of the page.
    const lines = text.split("\n").map((l) => (l.trim() ? mdInline(l) : ""));
    this.close();
    await this.onInsert(`${heading}\n\n${lines.join("\n")}\n`);
  }
}

function scopeLabel(t: TranscriptSource, manifestLabel: string): string {
  return t.scope.kind === "manifest"
    ? manifestLabel
    : `${t.scope.canvasIndex + 1}. ${t.scope.canvasLabel}`;
}
