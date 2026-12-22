import type { App } from "obsidian";
import type { HttpClient } from "./core/http/client.ts";
import type { IIIFSettings } from "./settings/types.ts";

/** What commands and windows need from the plugin. */
export interface PluginContext {
  readonly app: App;
  readonly settings: IIIFSettings;
  readonly http: HttpClient;
}
