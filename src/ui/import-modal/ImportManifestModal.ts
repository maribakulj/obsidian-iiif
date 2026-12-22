import type { PluginContext } from "../../context.ts";
import { loadManifest, type LoadedManifest } from "../../vault/sources.ts";
import { IIIFModal, plural } from "../shared/modal.ts";

/** Address → preview → import. */
export class ImportManifestModal extends IIIFModal {
  private url = "";

  constructor(
    private readonly ctx: PluginContext,
    private readonly onImport: (source: LoadedManifest) => Promise<void>,
  ) {
    super(ctx.app, "iiif-import");
  }

  protected render(): void {
    this.renderUrlForm({
      title: "Import IIIF manifest",
      name: "Manifest address",
      desc: "Address of a IIIF Presentation manifest, version 2 or 3.",
      value: this.url,
      submit: "Preview",
      load: async (url) => {
        this.url = url;
        this.renderPreview(await loadManifest(this.ctx, url, { signal: this.signal }));
      },
    });
  }

  private renderPreview(source: LoadedManifest, busy = false): void {
    const m = source.manifest;
    const card = this.reset("Import IIIF manifest").createDiv({ cls: "iiif-card" });
    card.createEl("strong", { text: m.label });
    card.createEl("p", {
      cls: "iiif-muted",
      text: [plural(m.canvases.length, "canvas", "canvases"), m.provider, `IIIF ${m.version}`]
        .filter(Boolean)
        .join(" · "),
    });
    if (m.thumbnail) card.createEl("img", { attr: { src: m.thumbnail, alt: "" } });
    if (m.summary) card.createEl("p", { text: m.summary, cls: "iiif-clamp" });
    this.setActions([
      { label: "Back", disabled: busy, onClick: () => this.render() },
      {
        label: busy ? "Importing…" : "Import",
        cta: true,
        disabled: busy,
        onClick: async () => {
          this.renderPreview(source, true);
          try {
            await this.onImport(source);
            this.close();
          } catch (e) {
            this.renderPreview(source);
            throw e;
          }
        },
      },
    ]);
  }
}
