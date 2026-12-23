/**
 * The only door to the network. Requests to one host are queued, pages
 * are cached for the session, and a server that asks to slow down
 * (429/503 with `Retry-After`) is obeyed instead of being hammered.
 */

export interface RawResponse {
  status: number;
  headers: Record<string, string>;
  text: string;
  arrayBuffer: ArrayBuffer;
}

export interface HttpDeps {
  request: (o: { url: string; headers: Record<string, string> }) => Promise<RawResponse>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Called when a host makes us wait long enough for a user to notice. */
  onWait?: (host: string, ms: number) => void;
}

export interface RequestOptions {
  /** Skip the cache and ask the server again. */
  fresh?: boolean;
  signal?: AbortSignal;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** The web page received where data was expected. */
    readonly page?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class AbortedError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "AbortedError";
  }
}

const PER_HOST = 3;
const MAX_ATTEMPTS = 5;
const MAX_WAIT_MS = 120_000;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_ENTRIES = 40;
const VISIBLE_WAIT_MS = 5_000;

interface HostState {
  active: number;
  waiting: Array<() => void>;
  pausedUntil: number;
}

export interface JsonDocument {
  data: unknown;
  /** The exact text received, kept for archiving. */
  text: string;
}

export class HttpClient {
  private readonly hosts = new Map<string, HostState>();
  private readonly cache = new Map<string, { at: number; doc: Promise<JsonDocument> }>();
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(private readonly deps: HttpDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => window.setTimeout(r, ms)));
    this.now = deps.now ?? (() => Date.now());
  }

  /** Fetch and parse JSON. Concurrent calls for one address share a request. */
  async json(url: string, { fresh, signal }: RequestOptions = {}): Promise<JsonDocument> {
    const key = checkUrl(url);
    if (signal?.aborted) throw new AbortedError();
    const hit = this.cache.get(key);
    if (hit && !fresh && this.now() - hit.at < CACHE_TTL_MS) return orAborted(hit.doc, signal);
    // The signal stays out of it: someone else may be waiting for the answer.
    const doc = this.fetchJson(key);
    this.cache.delete(key);
    this.cache.set(key, { at: this.now(), doc });
    while (this.cache.size > CACHE_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    doc.catch(() => {
      if (this.cache.get(key)?.doc === doc) this.cache.delete(key);
    });
    return orAborted(doc, signal);
  }

  async text(url: string, opts: RequestOptions = {}): Promise<string> {
    return (await this.send(checkUrl(url), "text/*, application/xml, */*;q=0.5", opts)).text;
  }

  async image(url: string, opts: RequestOptions = {}): Promise<ArrayBuffer> {
    const res = await this.send(checkUrl(url), "image/*, */*;q=0.5", opts);
    const type = header(res, "content-type") ?? "";
    if (/^(text|application)\/(html|json|xml|ld\+json|plain)/i.test(type)) {
      throw new HttpError(`${hostOf(url)} did not answer with an image`);
    }
    return res.arrayBuffer;
  }

  private async fetchJson(url: string): Promise<JsonDocument> {
    const res = await this.send(url, "application/ld+json, application/json;q=0.9, */*;q=0.5", {});
    const text = res.text.replace(/^\ufeff/, "");
    try {
      return { data: JSON.parse(text) as unknown, text };
    } catch {
      const html = /^\s*</.test(text);
      throw new HttpError(
        html
          ? "the address returns a web page, not IIIF data. Look for a “IIIF manifest” link on it"
          : "the answer is not valid JSON",
        undefined,
        html ? text : undefined,
      );
    }
  }

  private async send(url: string, accept: string, opts: RequestOptions): Promise<RawResponse> {
    const host = hostOf(url);
    for (let attempt = 1; ; attempt++) {
      let res: RawResponse | undefined;
      let failure: unknown;
      await this.enter(host, opts.signal);
      try {
        res = await this.deps.request({ url, headers: { Accept: accept } });
      } catch (e) {
        failure = e;
      } finally {
        this.leave(host);
      }
      if (opts.signal?.aborted) throw new AbortedError();
      if (res && res.status < 400) return res;

      if (res && (res.status === 429 || res.status === 503)) {
        const wait = retryAfter(header(res, "retry-after"), this.now()) ?? 2 ** attempt * 1000;
        this.pause(host, wait);
        if (attempt >= MAX_ATTEMPTS || wait > MAX_WAIT_MS) throw limited(host, wait, res.status);
        continue;
      }
      const transient = res ? [500, 502, 504].includes(res.status) : true;
      if (transient && attempt < 3) {
        await this.wait(attempt * 1000, opts.signal);
        continue;
      }
      if (res) throw new HttpError(describeStatus(res.status, host), res.status);
      const why = failure instanceof Error && failure.message ? ` (${failure.message})` : "";
      throw new HttpError(`cannot reach ${host}${why}`);
    }
  }

  private pause(host: string, ms: number): void {
    const until = this.now() + ms;
    const s = this.host(host);
    if (until > s.pausedUntil) {
      s.pausedUntil = until;
      if (ms >= VISIBLE_WAIT_MS && ms <= MAX_WAIT_MS) this.deps.onWait?.(host, ms);
    }
  }

  private async enter(host: string, signal?: AbortSignal): Promise<void> {
    const s = this.host(host);
    // A released slot is handed over directly, so `active` stays right.
    if (s.active >= PER_HOST) await new Promise<void>((r) => s.waiting.push(r));
    else s.active++;
    try {
      const left = s.pausedUntil - this.now();
      // Do not ask again before the time the server gave.
      if (left > MAX_WAIT_MS) throw limited(host, left);
      while (s.pausedUntil > this.now()) await this.wait(s.pausedUntil - this.now(), signal);
      if (signal?.aborted) throw new AbortedError();
    } catch (e) {
      this.leave(host);
      throw e;
    }
  }

  private leave(host: string): void {
    const s = this.host(host);
    const next = s.waiting.shift();
    if (next) next();
    else s.active--;
  }

  private async wait(ms: number, signal?: AbortSignal): Promise<void> {
    await orAborted(this.sleep(ms), signal);
  }

  private host(name: string): HostState {
    let s = this.hosts.get(name);
    if (!s) this.hosts.set(name, (s = { active: 0, waiting: [], pausedUntil: 0 }));
    return s;
  }
}

function limited(host: string, ms: number, status = 429): HttpError {
  return new HttpError(
    `${host} is limiting requests (HTTP ${status}). Try again in ${duration(ms)}`,
    status,
  );
}

/** Settle like `work`, or fail as soon as the signal aborts. */
function orAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(new AbortedError());
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function checkUrl(url: string): string {
  const trimmed = url.trim();
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) {
    throw new HttpError(`an address must start with https:// (got “${trimmed.slice(0, 40)}”)`);
  }
  return trimmed;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function header(res: RawResponse, name: string): string | undefined {
  for (const [k, v] of Object.entries(res.headers ?? {})) {
    if (k.toLowerCase() === name) return Array.isArray(v) ? String(v[0]) : v;
  }
  return undefined;
}

/** `Retry-After` is either a number of seconds or an HTTP date. */
export function retryAfter(value: string | undefined, now: number): number | undefined {
  if (!value) return undefined;
  if (/^\s*\d+\s*$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

function describeStatus(status: number, host: string): string {
  if (status === 401 || status === 403) return `${host} refuses access (HTTP ${status})`;
  if (status === 404 || status === 410) return `not found on ${host} (HTTP ${status})`;
  return `${host} answered HTTP ${status}`;
}

export function duration(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return s < 90 ? `${s} s` : `${Math.ceil(s / 60)} min`;
}
