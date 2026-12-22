import type { App } from "obsidian";
import { IIIFModal } from "./modal.ts";

interface Question {
  title: string;
  text: string;
  /** Label of the button that accepts. */
  action: string;
}

class ConfirmModal extends IIIFModal {
  private answer = false;

  constructor(app: App, private readonly q: Question, private readonly done: (yes: boolean) => void) {
    super(app, "iiif-confirm");
  }

  protected render(): void {
    this.reset(this.q.title).createEl("p", { text: this.q.text });
    this.setActions([
      { label: "Cancel", onClick: () => this.close() },
      {
        label: this.q.action,
        cta: true,
        onClick: () => {
          this.answer = true;
          this.close();
        },
      },
    ]);
  }

  onClose(): void {
    super.onClose();
    this.done(this.answer);
  }
}

export function confirm(app: App, q: Question): Promise<boolean> {
  return new Promise((resolve) => new ConfirmModal(app, q, resolve).open());
}
