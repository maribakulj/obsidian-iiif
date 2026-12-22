import type { App } from "obsidian";
import type { InsertionPoint } from "../../src/commands/insertion.ts";
import { parse, stringify } from "yaml";
import type { PluginContext } from "../../src/context.ts";
import { HttpClient, type RawResponse } from "../../src/core/http/client.ts";
import { DEFAULT_SETTINGS, type IIIFSettings } from "../../src/settings/types.ts";
import { type TAbstractFile, TFile, TFolder } from "./obsidian.ts";

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 1));

/**
 * Vault in memory. Like the real one on macOS and Windows it ignores
 * case, and it checks for an existing file before an asynchronous
 * write, which is what makes careless concurrent imports fail.
 */
export class FakeVault {
  readonly root = new TFolder();
  readonly contents = new Map<TFile, string | ArrayBuffer>();
  private readonly index = new Map<string, TAbstractFile>();
  private clock = 0;

  constructor() {
    this.root.path = "/";
  }

  getRoot(): TFolder {
    return this.root;
  }
  getAbstractFileByPath(path: string): TAbstractFile | null {
    const f = this.index.get(path.toLowerCase());
    return f && f.path === path ? f : null;
  }
  getFiles(): TFile[] {
    return [...this.contents.keys()];
  }
  getMarkdownFiles(): TFile[] {
    return this.getFiles().filter((f) => f.extension === "md");
  }

  async createFolder(path: string): Promise<TFolder> {
    await tick();
    if (this.index.has(path.toLowerCase())) throw new Error("Folder already exists.");
    const parts = path.split("/");
    let folder = this.root;
    parts.forEach((_, i) => {
      const p = parts.slice(0, i + 1).join("/");
      let next = this.index.get(p.toLowerCase()) as TFolder | undefined;
      if (!next) this.attach((next = new TFolder()), p);
      folder = next;
    });
    return folder;
  }

  async create(path: string, data: string | ArrayBuffer): Promise<TFile> {
    if (this.index.has(path.toLowerCase())) throw new Error("File already exists.");
    await tick();
    if (this.index.has(path.toLowerCase())) throw new Error("File already exists.");
    const f = new TFile();
    f.stat.ctime = ++this.clock;
    this.attach(f, path);
    this.contents.set(f, data);
    return f;
  }
  getResourcePath(file: TFile): string {
    return `app://local/${file.path}`;
  }
  createBinary(path: string, data: ArrayBuffer): Promise<TFile> {
    return this.create(path, data);
  }
  async read(file: TFile): Promise<string> {
    await tick();
    return this.contents.get(file) as string;
  }
  async modify(file: TFile, data: string): Promise<void> {
    await tick();
    this.contents.set(file, data);
  }
  async process(file: TFile, change: (old: string) => string): Promise<string> {
    const text = change(await this.read(file));
    this.contents.set(file, text);
    return text;
  }
  /** Move a file; links are left alone, unlike in the app. */
  rename(file: TFile, path: string): void {
    this.index.delete(file.path.toLowerCase());
    if (file.parent) file.parent.children = file.parent.children.filter((c) => c !== file);
    this.attach(file, path);
  }

  private attach(f: TAbstractFile, path: string): void {
    const cut = path.lastIndexOf("/");
    const parent = cut < 0 ? this.root : (this.index.get(path.slice(0, cut).toLowerCase()) as TFolder);
    if (!parent) throw new Error(`ENOENT: no such folder: ${path}`);
    f.path = path;
    f.name = path.slice(cut + 1);
    f.parent = parent;
    parent.children.push(f);
    this.index.set(path.toLowerCase(), f);
    if (f instanceof TFile) {
      const dot = f.name.lastIndexOf(".");
      f.extension = f.name.slice(dot + 1);
      f.basename = f.name.slice(0, dot);
    }
  }

  // ---------- Shortcuts for tests ----------

  paths(): string[] {
    return this.getFiles().map((f) => f.path).sort();
  }
  text(path: string): string {
    const f = this.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) throw new Error(`no file ${path}; there are: ${this.paths().join(", ")}`);
    return this.contents.get(f) as string;
  }
  frontmatter(path: string): Record<string, unknown> {
    return split(this.text(path)).fm ?? {};
  }
}

function split(text: string): { fm?: Record<string, unknown>; body: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!m) return { body: text };
  // An unreadable block has no properties, as in the app.
  const fm = parse(m[1]!) as Record<string, unknown>;
  return { fm, body: text.slice(m[0].length) };
}

export interface TestBench {
  ctx: PluginContext;
  vault: FakeVault;
  /** Address → JSON value, text, or function producing a response. */
  web: Record<string, unknown>;
  requests: string[];
  opened: string[];
  setActive(file: unknown): void;
  /** View shown in the main area. */
  setView(view: unknown): void;
  /** What the plugin listens to in the workspace. */
  events: Record<string, (...args: unknown[]) => void>;
  /** From now on, files are not indexed until `index()` is called. */
  freezeIndex(): void;
  index(): void;
  /** Text of the active editor, with the cursor on `line`. */
  setLine(line: string | null, ch?: number): void;
}

export function bench(settings: Partial<IIIFSettings> = {}): TestBench {
  const vault = new FakeVault();
  const web: Record<string, unknown> = {};
  const requests: string[] = [];
  const opened: string[] = [];
  let active: TFile | null = null;
  let lag: Set<TFile> | null = null;
  let view: unknown = null;
  const events: Record<string, (...args: unknown[]) => void> = {};
  let cursor: { line: string; ch: number } | null = null;

  const http = new HttpClient({
    sleep: () => Promise.resolve(),
    request: async ({ url }): Promise<RawResponse> => {
      requests.push(url);
      await tick();
      const hit = web[url];
      const image = /\/default\.jpg$/.test(url);
      if (hit === undefined && !image) {
        return { status: 404, headers: {}, text: "", arrayBuffer: new ArrayBuffer(0) };
      }
      return {
        status: 200,
        headers: { "Content-Type": image ? "image/jpeg" : "application/json" },
        text: typeof hit === "string" ? hit : JSON.stringify(hit),
        arrayBuffer: new TextEncoder().encode(url).buffer as ArrayBuffer,
      };
    },
  });

  const app = {
    vault,
    workspace: {
      getActiveFile: () => active,
      get activeEditor() {
        return cursor
          ? { editor: { getCursor: () => ({ line: 0, ch: cursor!.ch }), getLine: () => cursor!.line } }
          : null;
      },
      getActiveViewOfType: () => null,
      getMostRecentLeaf: () => (view ? { view } : null),
      onLayoutReady: (run: () => void) => run(),
      on: (name: string, run: (...args: unknown[]) => void) => void (events[name] = run),
      getLeaf: () => ({
        openFile: async (f: TFile) => {
          opened.push(f.path);
          active = f;
        },
      }),
    },
    metadataCache: {
      getFileCache: (f: TFile) => {
        const text = vault.contents.get(f);
        if (typeof text !== "string" || (lag && !lag.has(f))) return null;
        const { fm, body } = split(text);
        const links = [...body.matchAll(/(!?)\[\[([^\]]+)\]\]/g)];
        return {
          frontmatter: fm,
          embeds: links.filter((m) => m[1]).map((m) => ({ link: m[2]! })),
          links: links.filter((m) => !m[1]).map((m) => ({ link: m[2]! })),
        };
      },
      fileToLinktext: (f: TFile) => f.path.replace(/\.md$/, ""),
      getFirstLinkpathDest: (link: string) =>
        vault.getFiles().find((f) => [f.path, f.basename, f.path.replace(/\.md$/, "")].includes(link)) ??
        null,
    },
    fileManager: {
      generateMarkdownLink: (f: TFile) => `[[${f.path.replace(/\.md$/, "")}]]`,
      processFrontMatter: async (f: TFile, change: (fm: Record<string, unknown>) => void) => {
        const { fm = {}, body } = split(await vault.read(f));
        change(fm);
        await vault.modify(f, `---\n${stringify(fm)}---\n${body}`);
      },
    },
  };
  return {
    ctx: { app: app as unknown as App, settings: { ...DEFAULT_SETTINGS, ...settings }, http },
    vault,
    web,
    requests,
    opened,
    setActive: (f) => void (active = f as TFile | null),
    setView: (v) => void (view = v),
    events,
    freezeIndex: () => void (lag = new Set(vault.getFiles())),
    index: () => void (lag = null),
    setLine: (line, ch = 0) => void (cursor = line === null ? null : { line, ch }),
  };
}

/** Enough of an Obsidian editor to see where a text lands. */
export class TextEditor {
  constructor(
    public text: string,
    private at = { line: 0, ch: 0 },
  ) {}
  getValue = (): string => this.text;
  getLine = (n: number): string => this.text.split("\n")[n]!;
  lineCount = (): number => this.text.split("\n").length;
  lastLine = (): number => this.lineCount() - 1;
  getCursor = (): { line: number; ch: number } => this.at;
  setCursor = (at: { line: number; ch: number }): void => void (this.at = at);
  somethingSelected = (): boolean => false;
  scrollIntoView = (): void => {};
  replaceSelection(s: string): void {
    const lines = this.text.split("\n");
    const { line, ch } = this.at;
    lines[line] = lines[line]!.slice(0, ch) + s + lines[line]!.slice(ch);
    this.text = lines.join("\n");
  }
}

export function fakeEditor(): InsertionPoint & { text: string } {
  return {
    text: "",
    path: "",
    async insert(s) {
      this.text += s;
    },
  };
}

/** Smallest useful version 3 manifest. */
export function v3Manifest(
  id: string,
  label: string,
  opts: { canvases?: number; extra?: Record<string, unknown> } = {},
): Record<string, unknown> & { items: Array<Record<string, unknown>> } {
  return {
    "@context": "http://iiif.io/api/presentation/3/context.json",
    id,
    type: "Manifest",
    label: { none: [label] },
    items: Array.from({ length: opts.canvases ?? 1 }, (_, i) => {
      const canvas = `${id}/canvas/${i + 1}`;
      return {
        id: canvas,
        type: "Canvas",
        label: { none: [`f. ${i + 1}`] },
        width: 1000,
        height: 1400,
        items: [
          {
            type: "AnnotationPage",
            items: [
              {
                type: "Annotation",
                motivation: "painting",
                target: canvas,
                body: {
                  id: `${id}/image/${i + 1}/full/max/0/default.jpg`,
                  type: "Image",
                  service: [{ id: `${id}/image/${i + 1}`, type: "ImageService3", profile: "level2" }],
                },
              },
            ],
          },
        ],
      };
    }),
    ...opts.extra,
  };
}

/** `info.json` of an image; larger than the canvas, as is usual. */
export function v3Info(id: string, width = 4000, height = 5600): Record<string, unknown> {
  return {
    "@context": "http://iiif.io/api/image/3/context.json",
    id,
    type: "ImageService3",
    protocol: "http://iiif.io/api/image",
    profile: "level2",
    width,
    height,
  };
}
