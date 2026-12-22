import { type App, PluginSettingTab, Setting } from "obsidian";
import { PRESETS, templateIsValid } from "../core/viewer/presets.ts";
import type { ViewerKind } from "../core/viewer/types.ts";
import type IIIFPlugin from "../main.ts";
import { DEFAULT_SETTINGS, type IIIFSettings } from "./types.ts";

type KeysOf<T> = { [K in keyof IIIFSettings]: IIIFSettings[K] extends T ? K : never }[keyof IIIFSettings];

export class IIIFSettingsTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: IIIFPlugin) {
    super(app, plugin);
  }

  display(): void {
    this.containerEl.empty();

    this.text("folder", "Import folder", "Where the notes of imported manifests are saved.");
    this.text("filenameTemplate", "File name template", "Supports {{label}}, {{id}} and {{version}}.");
    this.row(
      "Preferred languages",
      "Language tags separated by commas, in order of preference (e.g. fr, en, la).",
    ).addText((t) =>
      t
        .setPlaceholder("en")
        .setValue(this.settings.preferredLanguages.join(", "))
        .onChange((v) => {
          const langs = v.split(",").map((s) => s.trim()).filter(Boolean);
          this.settings.preferredLanguages = langs.length > 0 ? langs : DEFAULT_SETTINGS.preferredLanguages;
          return this.plugin.saveSettings();
        }),
    );
    this.toggle("openAfterImport", "Open the note after import", "");
    this.number("thumbnailWidth", "Header thumbnail width", "In pixels.", 1);
    this.toggle("insertCanvasTable", "Canvas table", "List the canvases in imported notes.");
    this.number("maxCanvasesInTable", "Max canvases in table", "Keeps long volumes readable.", 1);

    this.heading("Images");
    this.number(
      "regionPickerDisplayWidth",
      "Picker display width",
      "Width in pixels of the picture you draw on. Larger is more precise and slower.",
      200,
    );
    this.number(
      "regionInsertWidth",
      "Inserted image width",
      "Width in pixels of images inserted in notes. Never more than the server allows.",
      50,
    );

    this.heading("Fragments");
    this.toggle(
      "regionsAsFragments",
      "Keep regions as notes",
      "Each region gets a note with its reference, which you can use in several places. When off, only the image is inserted. You can still choose each time.",
    );
    this.text("fragmentFolder", "Fragment folder", "Where these notes are saved.");

    this.heading("Local copies");
    this.toggle(
      "snapshotFragments",
      "Copy the image of fragments",
      "Fragments can then be read offline, even if the institution moves its images. Check that the terms of use allow it.",
    );
    this.toggle(
      "snapshotThumbnails",
      "Copy the header thumbnail",
      "Save the thumbnail in the vault, so that it still shows if the institution moves its images.",
    );
    this.text("snapshotAttachmentFolder", "Image folder", "Where copied images are saved.");
    this.text(
      "manifestFolder",
      "Manifest folder",
      "Every imported manifest is kept here as received. The refresh command compares with this copy.",
    );

    this.heading("External viewer");
    this.row("Viewer", "Used by the “Open in viewer” command. Mirador cannot open a precise region: Theseus is used instead for fragments.").addDropdown((d) => {
      for (const p of Object.values(PRESETS)) d.addOption(p.kind, p.label);
      d.addOption("custom", "Custom address")
        .setValue(this.settings.externalViewer)
        .onChange(async (v) => {
          this.settings.externalViewer = v as ViewerKind;
          await this.plugin.saveSettings();
          this.display();
        });
    });
    if (this.settings.externalViewer === "custom") {
      const desc = "Must contain {url} (address of the manifest) or {content-state}. For fragments, {canvas}, {index} and {xywh} are also replaced.";
      const row = this.row("Viewer address", desc);
      const check = (v: string): void => {
        const ok = templateIsValid(v);
        row.setDesc(ok ? desc : `${desc} The current value does not.`);
        row.descEl.toggleClass("iiif-error", !ok);
      };
      row.addText((t) =>
        t
          .setPlaceholder("https://viewer.example.org/?manifest={url}")
          .setValue(this.settings.customViewerUrlTemplate)
          .onChange((v) => {
            this.settings.customViewerUrlTemplate = v.trim();
            check(v);
            return this.plugin.saveSettings();
          }),
      );
      check(this.settings.customViewerUrlTemplate);
    }

    this.heading("Transcripts");
    this.number("transcriptMaxChars", "Maximum length", "In characters. 0 means no limit.", 0);
  }

  private get settings(): IIIFSettings {
    return this.plugin.settings;
  }

  private heading(name: string): void {
    new Setting(this.containerEl).setName(name).setHeading();
  }

  private row(name: string, desc: string): Setting {
    return new Setting(this.containerEl).setName(name).setDesc(desc);
  }

  private text(
    key: Exclude<KeysOf<string>, "externalViewer">,
    name: string,
    desc: string,
  ): void {
    this.row(name, desc).addText((t) =>
      t
        .setPlaceholder(DEFAULT_SETTINGS[key])
        .setValue(this.settings[key])
        .onChange((v) => {
          this.settings[key] = v.trim() || DEFAULT_SETTINGS[key];
          return this.plugin.saveSettings();
        }),
    );
  }

  private number(key: KeysOf<number>, name: string, desc: string, min: number): void {
    this.row(name, desc).addText((t) => {
      t.inputEl.type = "number";
      t.inputEl.min = String(min);
      t.setPlaceholder(String(DEFAULT_SETTINGS[key]))
        .setValue(String(this.settings[key]))
        .onChange((v) => {
          const n = parseInt(v, 10);
          this.settings[key] = Number.isFinite(n) && n >= min ? n : DEFAULT_SETTINGS[key];
          return this.plugin.saveSettings();
        });
    });
  }

  private toggle(key: KeysOf<boolean>, name: string, desc: string): void {
    this.row(name, desc).addToggle((t) =>
      t.setValue(this.settings[key]).onChange((v) => {
        this.settings[key] = v;
        return this.plugin.saveSettings();
      }),
    );
  }
}
