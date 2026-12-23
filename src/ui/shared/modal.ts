import { type App, Modal, Notice, Platform, Setting } from "obsidian";
import { fold } from "../../core/text/fold.ts";
import { formatError } from "../../core/util/errors.ts";
import { renderPicture } from "./picture.ts";

const KNOWN_SHOWN = 8;

export const ADDRESS_NAME = "Address of the document";
export const ADDRESS_HELP = "Of the page you are reading in a digital library, or of a IIIF manifest.";

export interface ActionButton {
  label: string;
  cta?: boolean;
  disabled?: boolean;
  onClick: () => void | Promise<void>;
}

/** Behaviour common to all the windows of the plugin. */
export abstract class IIIFModal extends Modal {
  private actionsEl: HTMLElement | null = null;
  private readonly closing = new AbortController();

  constructor(app: App, private readonly cls: string) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("iiif-modal", this.cls);
    this.render();
  }

  onClose(): void {
    this.closing.abort();
    this.contentEl.empty();
  }

  /** Aborted when the window closes. */
  protected get signal(): AbortSignal {
    return this.closing.signal;
  }

  protected abstract render(): void;

  /** Empty the window and write its title. */
  protected reset(title: string): HTMLElement {
    this.contentEl.empty();
    this.actionsEl = null;
    this.titleEl.setText(title);
    return this.contentEl.createDiv({ cls: "iiif-body" });
  }

  /** There is only ever one action bar: this replaces it in place. */
  protected setActions(buttons: ActionButton[]): void {
    this.actionsEl ??= this.contentEl.createDiv({ cls: "iiif-actions" });
    const bar = this.actionsEl;
    bar.empty();
    for (const b of buttons) {
      const el = bar.createEl("button", { text: b.label, cls: b.cta ? "mod-cta" : "" });
      el.disabled = b.disabled ?? false;
      el.addEventListener("click", () => {
        void Promise.resolve()
          .then(() => b.onClick())
          .catch((e: unknown) => new Notice(formatError(e)));
      });
    }
  }

  /**
   * Address form. The field is locked while loading, so the result
   * always belongs to the address on screen. Errors stay visible.
   */
  protected renderUrlForm(opts: {
    title: string;
    name: string;
    desc: string;
    value: string;
    submit: string;
    load: (url: string) => Promise<void>;
    /** Offered below the field, filtered by what is typed in it. */
    known?: Array<{ title: string; url: string; thumbnail?: string }>;
    /** Load the given address at once. */
    immediately?: boolean;
  }): void {
    const body = this.reset(opts.title);
    let url = opts.value;
    let input: HTMLInputElement;

    const actions = (busy: boolean): void =>
      this.setActions([
        { label: "Cancel", onClick: () => this.close() },
        {
          label: busy ? "Loading…" : opts.submit,
          cta: true,
          disabled: busy || url.trim().length === 0,
          onClick: submit,
        },
      ]);
    const submit = async (): Promise<void> => {
      if (input.disabled || url.trim().length === 0) return;
      input.disabled = true;
      error.setText("");
      actions(true);
      try {
        await opts.load(url.trim());
      } catch (e) {
        if (this.signal.aborted) return;
        error.setText(formatError(e));
        input.disabled = false;
        actions(false);
        input.focus();
      }
    };

    new Setting(body)
      .setClass("iiif-url-setting")
      .setName(opts.name)
      .setDesc(opts.desc)
      .addText((t) => {
        input = t.inputEl;
        t.setPlaceholder("https://…").setValue(url).onChange((v) => {
          url = v;
          actions(false);
          showKnown();
        });
        input.addEventListener("keydown", (ev) => {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          void submit();
        });
      });
    const error = body.createEl("p", { cls: "iiif-error", attr: { role: "alert" } });
    const list = body.createDiv({ cls: "iiif-known" });
    const showKnown = (): void => {
      list.empty();
      const words = fold(url).split(/\s+/).filter(Boolean);
      const matches = (opts.known ?? []).filter((k) =>
        words.every((w) => fold(`${k.title} ${k.url}`).includes(w)),
      );
      if (matches.length === 0) return;
      list.createEl("p", { cls: "iiif-muted", text: "Or one of your documents. Type above to search them." });
      const grid = list.createDiv({ cls: "iiif-grid" });
      for (const k of matches.slice(0, KNOWN_SHOWN)) {
        const b = grid.createEl("button", { cls: "iiif-tile iiif-known-item", attr: { "aria-label": k.title } });
        renderPicture(b, k.thumbnail ? [k.thumbnail] : []);
        b.createDiv({ cls: "iiif-tile-label iiif-clamp", text: k.title });
        b.addEventListener("click", () => {
          if (input.disabled) return;
          url = k.url;
          input.value = k.url;
          void submit();
        });
      }
      const hidden = matches.length - KNOWN_SHOWN;
      if (hidden > 0) list.createEl("p", { cls: "iiif-muted", text: `… and ${hidden} more: type to filter` });
    };
    showKnown();
    actions(false);
    if (opts.immediately) void submit();
    // On a phone the keyboard would cover the documents.
    else if (!Platform.isMobile || !opts.known?.length) window.setTimeout(() => input.focus(), 0);
  }
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
