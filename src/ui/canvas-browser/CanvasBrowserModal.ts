import type { PluginContext } from "../../context.ts";
import type { IIIFCanvas } from "../../core/iiif/types.ts";
import { listSourceNotes, loadManifest, type LoadedManifest } from "../../vault/sources.ts";
import { renderCanvasGrid } from "../shared/canvas-grid.ts";
import { IIIFModal } from "../shared/modal.ts";

/** Pick several canvases and insert them as images. */
export class CanvasBrowserModal extends IIIFModal {
  private url = "";
  private readonly grid = { query: "", page: 1 };
  private readonly selected = new Set<string>();

  constructor(
    private readonly ctx: PluginContext,
    private source: LoadedManifest | null,
    private readonly onInsert: (canvases: IIIFCanvas[]) => Promise<void>,
  ) {
    super(ctx.app, "iiif-wide");
  }

  protected render(): void {
    if (this.source) this.renderGrid(this.source);
    else {
      this.renderUrlForm({
        title: "Insert IIIF canvases",
        name: "Manifest address",
      known: listSourceNotes(this.ctx),
        desc: "Address of a IIIF Presentation manifest, version 2 or 3.",
        value: this.url,
        submit: "Next",
        load: async (url) => {
          this.url = url;
          this.source = await loadManifest(this.ctx, url, { signal: this.signal });
          this.selected.clear();
          this.grid.page = 1;
          this.render();
        },
      });
    }
  }

  private renderGrid({ manifest }: LoadedManifest): void {
    const body = this.reset("Insert IIIF canvases");
    body.createEl("p", { text: manifest.label, cls: "iiif-muted" });
    renderCanvasGrid(body, {
      canvases: manifest.canvases,
      state: this.grid,
      selected: this.selected,
      onPick: (c) => {
        if (!this.selected.delete(c.id)) this.selected.add(c.id);
        this.showActions();
      },
    });
    this.showActions();
  }

  private showActions(busy = false): void {
    const n = this.selected.size;
    this.setActions([
      {
        label: "Other manifest",
        disabled: busy,
        onClick: () => {
          this.source = null;
          this.render();
        },
      },
      {
        label: "Clear selection",
        disabled: busy || n === 0,
        onClick: () => {
          this.selected.clear();
          this.render();
        },
      },
      {
        label: busy ? "Inserting…" : n > 0 ? `Insert (${n})` : "Insert",
        cta: true,
        disabled: busy || n === 0,
        onClick: async () => {
          this.showActions(true);
          try {
            // Manifest order, whatever the order of the clicks.
            await this.onInsert(this.source!.manifest.canvases.filter((c) => this.selected.has(c.id)));
            this.close();
          } catch (e) {
            this.showActions();
            throw e;
          }
        },
      },
    ]);
  }
}
