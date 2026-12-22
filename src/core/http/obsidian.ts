import { Notice, requestUrl } from "obsidian";
import { duration, HttpClient } from "./client.ts";

/** Client backed by Obsidian's `requestUrl`, which is not subject to CORS. */
export function createHttpClient(): HttpClient {
  return new HttpClient({
    request: async ({ url, headers }) => {
      const res = await requestUrl({ url, headers, method: "GET", throw: false });
      return {
        status: res.status,
        headers: res.headers,
        get text() {
          return res.text;
        },
        get arrayBuffer() {
          return res.arrayBuffer;
        },
      };
    },
    onWait: (host, ms) => {
      new Notice(`${host} asks to slow down. Resuming in ${duration(ms)}.`, Math.min(ms, 15_000));
    },
  });
}
