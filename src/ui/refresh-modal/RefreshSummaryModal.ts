import { type App, Setting } from "obsidian";
import type { RefreshReport } from "../../commands/refreshManifest.ts";
import type { FieldChange } from "../../core/iiif/diff.ts";
import { IIIFModal, plural } from "../shared/modal.ts";

/** What changed at the institution, and what to bring into the note. */
export class RefreshSummaryModal extends IIIFModal {
  private readonly accepted: Set<FieldChange>;

  constructor(
    app: App,
    private readonly report: RefreshReport,
    private readonly onApply: (accepted: FieldChange[]) => Promise<void>,
  ) {
    super(app, "iiif-refresh");
    this.accepted = new Set(report.fields.filter((f) => f.kind === "update"));
  }

  protected render(): void {
    const { file, canvases, fields, fragments } = this.report;
    const body = this.reset("Refresh from the institution");
    body.createEl("p", { text: file.basename, cls: "iiif-muted" });

    const affected = fragments.filter((f) => f.check.status !== "unchanged");
    const canvasChanges = canvases
      ? canvases.added.length +
        canvases.removed.length +
        canvases.relabeled.length +
        canvases.reimaged.length
      : 0;
    if (!canvases) {
      body.createEl("p", {
        cls: "iiif-warning",
        text:
          "This note has no earlier copy of the manifest, so removed or replaced canvases cannot be detected this time. A copy will be kept from now on.",
      });
    } else if (canvasChanges === 0 && fields.length === 0 && affected.length === 0) {
      body.createEl("p", { text: "Nothing has changed since the last copy." });
    }

    if (affected.length > 0) {
      const heading = new Setting(body)
        .setName(`${plural(affected.length, "fragment")} of yours affected`)
        .setHeading();
      heading.settingEl.addClass("iiif-warning");
      const list = body.createEl("ul", { cls: "iiif-list" });
      for (const f of affected) list.createEl("li", { text: `${f.file.basename}: ${f.check.reason}` });
    }

    if (canvases) {
      const names = (items: Array<{ label: string }>): string[] => items.map((c) => c.label);
      this.section(body, "removed", names(canvases.removed), true);
      this.section(body, "with another image or size", names(canvases.reimaged), true);
      this.section(body, "added", names(canvases.added));
      this.section(body, "renamed", canvases.relabeled.map((c) => `${c.from} → ${c.to}`));
    }
    if (fields.length > 0) {
      new Setting(body).setName("Properties").setHeading();
      if (fields.some((f) => f.kind === "conflict")) {
        body.createEl("p", {
          cls: "iiif-muted",
          text: "Values that differ from what the institution gave are kept unless you switch them on.",
        });
      }
      for (const f of fields) {
        new Setting(body)
          .setName(f.field)
          .setDesc(`${f.mine ?? "(empty)"} → ${f.theirs ?? "(empty)"}`)
          .addToggle((t) =>
            t.setValue(this.accepted.has(f)).onChange((on) => {
              if (on) this.accepted.add(f);
              else this.accepted.delete(f);
            }),
          );
      }
    }

    this.setActions([
      { label: "Cancel", onClick: () => this.close() },
      {
        label: "Update note",
        cta: true,
        onClick: async () => {
          await this.onApply(fields.filter((f) => this.accepted.has(f)));
          this.close();
        },
      },
    ]);
  }

  private section(body: HTMLElement, what: string, items: string[], warn = false): void {
    if (items.length === 0) return;
    const heading = new Setting(body)
      .setName(`${plural(items.length, "canvas", "canvases")} ${what}`)
      .setHeading();
    if (warn) heading.settingEl.addClass("iiif-warning");
    const list = body.createEl("ul", { cls: "iiif-list" });
    for (const item of items.slice(0, 100)) list.createEl("li", { text: item });
    if (items.length > 100) list.createEl("li", { text: `… and ${items.length - 100} more` });
  }
}
