/**
 * Stand-in for the `obsidian` module, which only exists inside the app.
 * It covers what the plugin uses, in Node and in a browser page.
 */

export const notices: string[] = [];
export class Notice {
  constructor(message: string) {
    notices.push(message);
  }
  hide(): void {}
}

export class TAbstractFile {
  path = "";
  name = "";
  parent: TFolder | null = null;
}
export class TFile extends TAbstractFile {
  basename = "";
  extension = "";
  stat = { ctime: 0, mtime: 0, size: 0 };
}
export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
}

export function normalizePath(p: string): string {
  return p.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "") || "/";
}

export function getLinkpath(link: string): string {
  return link.split(/[#|]/)[0]!;
}

export function requireApiVersion(): boolean {
  return true;
}

export function requestUrl(): never {
  throw new Error("tests inject their own HTTP client");
}

export interface Command {
  id: string;
  name: string;
  callback?: () => void;
  editorCallback?: (editor: unknown, view: unknown) => void;
}
export class Plugin {
  readonly commands: Command[] = [];
  private data: unknown = null;
  constructor(readonly app: unknown) {}
  addCommand(c: Command): void {
    this.commands.push(c);
  }
  addSettingTab(): void {}
  readonly ribbon: Array<{ icon: string; title: string; run: () => void }> = [];
  readonly protocols: Record<string, (params: Record<string, string>) => void> = {};
  addRibbonIcon(icon: string, title: string, run: () => void): void {
    this.ribbon.push({ icon, title, run });
  }
  registerEvent(): void {}
  registerObsidianProtocolHandler(action: string, run: (params: Record<string, string>) => void): void {
    this.protocols[action] = run;
  }
  async loadData(): Promise<unknown> {
    return this.data;
  }
  async saveData(d: unknown): Promise<void> {
    this.data = d;
  }
}
export class MarkdownView {
  constructor(
    readonly file: TFile | null = null,
    readonly editor: unknown = null,
    private readonly mode: "source" | "preview" = "source",
  ) {}
  getMode(): string {
    return this.mode;
  }
}
export const Platform = { isMobile: false };
export class PluginSettingTab {}

type ElOptions = {
  cls?: string;
  text?: string;
  attr?: Record<string, string>;
  type?: string;
  value?: string;
  placeholder?: string;
};

if (typeof HTMLElement !== "undefined") {
  Object.assign(HTMLElement.prototype, {
    createEl(this: HTMLElement, tag: string, o: ElOptions = {}) {
      const el = document.createElement(tag) as HTMLInputElement;
      if (o.cls) el.className = o.cls;
      if (o.text != null) el.textContent = o.text;
      if (o.type) el.type = o.type;
      if (o.placeholder) el.placeholder = o.placeholder;
      if (o.value != null) el.value = o.value;
      for (const [k, v] of Object.entries(o.attr ?? {})) el.setAttribute(k, v);
      this.appendChild(el);
      return el;
    },
    createDiv(this: HTMLElement, o?: ElOptions) {
      return this.createEl("div", o);
    },
    createSpan(this: HTMLElement, o?: ElOptions) {
      return this.createEl("span", o);
    },
    empty(this: HTMLElement) {
      this.replaceChildren();
    },
    addClass(this: HTMLElement, ...c: string[]) {
      this.classList.add(...c);
    },
    removeClass(this: HTMLElement, ...c: string[]) {
      this.classList.remove(...c);
    },
    toggleClass(this: HTMLElement, c: string, on: boolean) {
      this.classList.toggle(c, on);
    },
    setText(this: HTMLElement, t: string) {
      this.textContent = t;
    },
    setAttr(this: HTMLElement, k: string, v: string) {
      this.setAttribute(k, v);
    },
    setCssStyles(this: HTMLElement, s: Partial<CSSStyleDeclaration>) {
      Object.assign(this.style, s);
    },
  });
}

export class Modal {
  modalEl!: HTMLElement;
  titleEl!: HTMLElement;
  contentEl!: HTMLElement;
  constructor(readonly app: unknown) {
    if (typeof document === "undefined") return;
    this.modalEl = document.createElement("div");
    this.modalEl.className = "modal";
    this.titleEl = this.modalEl.createDiv({ cls: "modal-title" });
    this.contentEl = this.modalEl.createDiv({ cls: "modal-content" });
  }
  open(): void {
    document.body.appendChild(this.modalEl);
    this.onOpen();
  }
  close(): void {
    this.modalEl.remove();
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}

class Control {
  constructor(readonly inputEl: HTMLInputElement) {}
  setPlaceholder(v: string): this {
    this.inputEl.placeholder = v;
    return this;
  }
  setValue(v: string | boolean): this {
    if (typeof v === "boolean") this.inputEl.checked = v;
    else this.inputEl.value = v;
    return this;
  }
  onChange(f: (v: never) => void): this {
    this.inputEl.addEventListener("input", () =>
      f((this.inputEl.type === "checkbox" ? this.inputEl.checked : this.inputEl.value) as never),
    );
    return this;
  }
}

export class Setting {
  readonly settingEl: HTMLElement;
  readonly descEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly controlEl: HTMLElement;
  constructor(parent: HTMLElement) {
    this.settingEl = parent.createDiv({ cls: "setting-item" });
    this.nameEl = this.settingEl.createDiv({ cls: "setting-item-name" });
    this.descEl = this.settingEl.createDiv({ cls: "setting-item-description" });
    this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" });
  }
  setName(t: string): this {
    this.nameEl.setText(t);
    return this;
  }
  setDesc(t: string): this {
    this.descEl.setText(t);
    return this;
  }
  setClass(c: string): this {
    this.settingEl.addClass(c);
    return this;
  }
  setHeading(): this {
    return this.setClass("setting-item-heading");
  }
  addText(f: (c: Control) => unknown): this {
    return this.add("text", f);
  }
  addToggle(f: (c: Control) => unknown): this {
    return this.add("checkbox", f);
  }
  private add(type: string, f: (c: Control) => unknown): this {
    const c = new Control(this.controlEl.createEl("input", { type }));
    c.inputEl.setAttribute("aria-label", this.nameEl.textContent ?? "");
    f(c);
    return this;
  }
}
