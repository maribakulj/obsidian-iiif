import { type App, Setting } from "obsidian";
import { IIIFModal } from "../shared/modal.ts";

/** Ask for the vault path or the address of an annotation document. */
export class ImportAnnotationsModal extends IIIFModal {
  private source = "";

  constructor(app: App, private readonly onSubmit: (source: string) => Promise<void>) {
    super(app, "iiif-annotations");
  }

  protected render(): void {
    const body = this.reset("Import web annotations");
    const submit = async (): Promise<void> => {
      if (!this.source.trim()) return;
      this.close();
      await this.onSubmit(this.source.trim());
    };
    const actions = (): void =>
      this.setActions([
        { label: "Cancel", onClick: () => this.close() },
        { label: "Import", cta: true, disabled: !this.source.trim(), onClick: submit },
      ]);
    new Setting(body)
      .setClass("iiif-url-setting")
      .setName("Source")
      .setDesc("Path of a JSON file in this vault, or web address of an annotation document.")
      .addText((t) => {
        t.setPlaceholder("IIIF/notes.annotations.json").onChange((v) => {
          this.source = v;
          actions();
        });
        t.inputEl.addEventListener("keydown", (ev) => {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          void submit();
        });
        window.setTimeout(() => t.inputEl.focus(), 0);
      });
    actions();
  }
}
