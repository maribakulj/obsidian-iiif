import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import { type Browser, chromium, type Page } from "playwright";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Never reached; `localhost` because hashing needs a secure context. */
const ORIGIN = "http://localhost/";

const SHEET = `
  :root { --interactive-accent: #7852ee; --interactive-accent-hsl: 254, 82%, 63%;
    --background-secondary: #f3f3f3; --background-modifier-border: #ccc; --radius-m: 8px; }
  .modal { width: 600px; padding: 16px; margin: auto; font: 14px sans-serif; }`;

const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400">
  <rect width="1000" height="1400" fill="#d9c7a0"/><rect x="250" y="350" width="500" height="700" fill="#765"/></svg>`;

export interface TestPage {
  page: Page;
  /** Every address requested, in order. */
  requests: string[];
}

export class UIBench {
  private constructor(
    private readonly browser: Browser,
    private readonly script: string,
  ) {}

  static async start(): Promise<UIBench> {
    const [browser, bundle] = await Promise.all([
      chromium.launch(),
      esbuild.build({
        entryPoints: [`${root}test/ui/entry.ts`],
        bundle: true,
        write: false,
        format: "iife",
        alias: { obsidian: `${root}test/support/obsidian.ts` },
      }),
    ]);
    return new UIBench(browser, bundle.outputFiles[0]!.text);
  }

  stop(): Promise<void> {
    return this.browser.close();
  }

  /** `web` maps addresses to JSON; pictures are always available. */
  async open(web: Record<string, unknown> = {}): Promise<TestPage> {
    const page = await this.browser.newPage({ viewport: { width: 1200, height: 1000 } });
    page.setDefaultTimeout(5000);
    const requests: string[] = [];
    const css = readFileSync(`${root}styles.css`, "utf8");
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url === ORIGIN) {
        return route.fulfill({ contentType: "text/html", body: `<style>${SHEET}${css}</style><body></body>` });
      }
      requests.push(url);
      const headers = { "Access-Control-Allow-Origin": "*" };
      if (url in web) return route.fulfill({ headers, json: web[url] });
      if (/default\.jpg$/.test(url)) {
        return route.fulfill({ headers, contentType: "image/svg+xml", body: PICTURE });
      }
      return route.fulfill({ headers, status: 404, body: "" });
    });
    await page.goto(ORIGIN);
    await page.addScriptTag({ content: this.script });
    return { page, requests };
  }
}
