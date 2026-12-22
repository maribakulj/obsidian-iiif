/**
 * Everything a IIIF server sends is untrusted text. These helpers are
 * the only way remote strings reach a note body: they keep the text
 * readable while making sure it cannot open a code block (`dataviewjs`),
 * a template tag, a wikilink, raw HTML or a table column.
 */

const URL_IN_TEXT = /https?:\/\/[^\s<>"`\\|]*[^\s<>"`\\|.,;:!?()[\]{}'*_~]/g;

function escapeChunk(s: string): string {
  return s
    .replace(/[\\`*_[\]<>|$~]/g, "\\$&")
    .replace(/%/g, (_m, i: number, all: string) =>
      all[i - 1] === "%" || all[i - 1] === "<" ? "\\%" : "%",
    )
    .replace(/==/g, "=\\=")
    .replace(/&(?=#?\w+;)/g, "\\&")
    .replace(/(^|\s)#/g, "$1\\#");
}

/** Characters Obsidian would read inside an address: `[[`, `%%`, `$`. */
function encodeInUrl(url: string): string {
  return url
    .replace(/%%/g, "%25%25")
    .replace(/[[\]$]/g, (c) => encodeURIComponent(c));
}

/** One line of Markdown-safe text. URLs are left clickable. */
export function mdInline(s: string): string {
  const flat = s.replace(/\s+/g, " ").trim();
  let out = "";
  let last = 0;
  for (const m of flat.matchAll(URL_IN_TEXT)) {
    out += escapeChunk(flat.slice(last, m.index)) + encodeInUrl(m[0]);
    last = m.index + m[0].length;
  }
  return out + escapeChunk(flat.slice(last));
}

/** Multi-paragraph Markdown-safe text. */
export function mdBlock(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split("\n")
        .map((l) => guardLineStart(mdInline(l)))
        .filter((l) => l.length > 0)
        .join("  \n"),
    )
    .filter((p) => p.length > 0)
    .join("\n\n");
}

function guardLineStart(line: string): string {
  if (/^([-+])(\s|$)/.test(line) || /^(-{3,}|={2,}|\+{3,})/.test(line)) return `\\${line}`;
  return line.replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2");
}

/** Alt text of a Markdown image; brackets survive as `\[` and `\]`. */
export function mdAlt(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`[\]<>|]/g, "\\$&")
    .replace(/<%/g, "<\\%");
}

/** Inverse of `mdAlt`, also dropping Obsidian's `|300` display size. */
export function readAlt(alt: string): string {
  return alt
    .replace(/(^|[^\\])\|\s*\d+(?:x\d+)?\s*$/, "$1")
    .replace(/\\([!-/:-@[-`{-~])/g, "$1");
}

/** Percent-encode what would end or break a Markdown link target. */
export function mdUrl(url: string): string {
  return url.trim().replace(/[\s()<>\\"`|]/g, (c) => {
    if (c === "(") return "%28";
    if (c === ")") return "%29";
    return encodeURIComponent(c);
  });
}

/** Link target for a file inside the vault. */
export function mdPath(path: string): string {
  return path.replace(/[%#?\s()<>\\"`|^]/g, (c) => {
    if (c === "(") return "%28";
    if (c === ")") return "%29";
    return encodeURIComponent(c);
  });
}

/** Markdown link to a web page; other schemes degrade to plain text. */
export function mdLink(label: string, url: string): string {
  const text = mdInline(label) || mdInline(url);
  return /^https?:\/\//i.test(url.trim()) ? `[${text}](${mdUrl(url)})` : text;
}

export function mdImage(alt: string, target: string): string {
  return `![${mdAlt(alt)}](${target})`;
}

/** Remote text as a quotation, line by line. */
export function mdQuote(text: string): string {
  return mdBlock(text)
    .split("\n")
    // Two spaces at the end of a line are a line break: keep them.
    .map((l) => (l.trim() ? `> ${l}` : ">"))
    .join("\n");
}
