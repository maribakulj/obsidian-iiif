import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpClient, type RawResponse, retryAfter } from "../../src/core/http/client.ts";

function response(status: number, text = "{}", headers: Record<string, string> = {}): RawResponse {
  return { status, headers, text, arrayBuffer: new ArrayBuffer(0) };
}

/** Client on a fake clock: waiting is instantaneous but recorded. */
function client(answers: (url: string, n: number) => RawResponse | Promise<RawResponse>) {
  let now = 0;
  const calls: string[] = [];
  const waits: number[] = [];
  const announced: string[] = [];
  const http = new HttpClient({
    now: () => now,
    sleep: async (ms) => {
      waits.push(ms);
      now += ms;
    },
    onWait: (host) => announced.push(host),
    request: async ({ url }) => {
      calls.push(url);
      return answers(url, calls.length);
    },
  });
  return { http, calls, waits, announced, advance: (ms: number) => void (now += ms) };
}

describe("HttpClient", () => {
  it("waits as long as the server asks, then succeeds", async () => {
    const t = client((_u, n) => (n === 1 ? response(429, "", { "retry-after": "20" }) : response(200, '{"a":1}')));
    assert.deepEqual((await t.http.json("https://a.org/m")).data, { a: 1 });
    assert.deepEqual(t.waits, [20_000]);
    assert.deepEqual(t.announced, ["a.org"]);
  });

  it("explains the wait when it would be too long", async () => {
    const t = client(() => response(429, "", { "Retry-After": "3600" }));
    await assert.rejects(t.http.json("https://a.org/m"), /a\.org is limiting requests.*60 min/);
    assert.equal(t.calls.length, 1);
  });

  it("does not insist on a missing page, but does on a passing failure", async () => {
    const missing = client(() => response(404));
    await assert.rejects(missing.http.json("https://a.org/m"), /not found on a\.org/);
    assert.equal(missing.calls.length, 1);
    const flaky = client((_u, n) => (n < 3 ? response(502) : response(200)));
    await flaky.http.json("https://a.org/m");
    assert.equal(flaky.calls.length, 3);
  });

  it("sends three requests at a time to one host, never more", async () => {
    let active = 0;
    let peak = 0;
    const t = client(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 1));
      active--;
      return response(200);
    });
    await Promise.all(Array.from({ length: 12 }, (_, i) => t.http.json(`https://a.org/${i}`)));
    assert.equal(peak, 3);
    assert.equal(t.calls.length, 12);
  });

  it("asks once for the same address, until it is stale or refreshed", async () => {
    const t = client(() => response(200));
    await Promise.all([t.http.json("https://a.org/m"), t.http.json("https://a.org/m")]);
    assert.equal(t.calls.length, 1);
    await t.http.json("https://a.org/m", { fresh: true });
    assert.equal(t.calls.length, 2);
    t.advance(11 * 60_000);
    await t.http.json("https://a.org/m");
    assert.equal(t.calls.length, 3);
  });

  it("does not remember failures", async () => {
    const t = client((_u, n) => (n === 1 ? response(404) : response(200)));
    await assert.rejects(t.http.json("https://a.org/m"));
    await t.http.json("https://a.org/m");
  });

  it("recognizes a web page given instead of a manifest", async () => {
    const t = client(() => response(200, "<!doctype html><html>"));
    await assert.rejects(t.http.json("https://a.org/m"), /web page, not IIIF/);
  });

  it("refuses an error page in place of an image", async () => {
    const t = client(() => response(200, "", { "content-type": "text/html" }));
    await assert.rejects(t.http.image("https://a.org/x.jpg"), /did not answer with an image/);
  });

  it("frees its place when a waiting request is cancelled", async () => {
    const cancel = new AbortController();
    const t = client(() => response(200));
    cancel.abort();
    await assert.rejects(t.http.json("https://a.org/1", { signal: cancel.signal }), /Cancelled/);
    await Promise.all([2, 3, 4, 5].map((i) => t.http.json(`https://a.org/${i}`)));
    assert.equal(t.calls.length, 4);
  });

  it("does not let one window cancel a request another one shares", async () => {
    const cancel = new AbortController();
    const t = client(async () => {
      await new Promise((r) => setTimeout(r, 2));
      return response(200);
    });
    const first = t.http.json("https://a.org/m", { signal: cancel.signal });
    const second = t.http.json("https://a.org/m");
    cancel.abort();
    await assert.rejects(first, /Cancelled/);
    await second;
  });

  it("rejects anything that is not a web address", async () => {
    const t = client(() => response(200));
    await assert.rejects(t.http.json("ftp://a.org"), /must start with https/);
  });
});

describe("retryAfter", () => {
  it("reads seconds and dates", () => {
    assert.equal(retryAfter("5", 0), 5000);
    assert.equal(retryAfter("Thu, 01 Jan 1970 00:00:10 GMT", 4000), 6000);
    assert.equal(retryAfter("soon", 0), undefined);
  });
});
