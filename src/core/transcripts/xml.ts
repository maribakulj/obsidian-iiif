import { decodeEntities } from "../text/entities.ts";

/**
 * Tolerant tokenizer shared by the ALTO and hOCR readers. It accepts
 * both quote styles, namespaces, CDATA and unclosed HTML elements, and
 * needs no DOM, so the same code runs in Obsidian and in the tests.
 */
export type XmlToken =
  | { type: "open"; name: string; attrs: Record<string, string>; selfClosing: boolean }
  | { type: "close"; name: string }
  | { type: "text"; text: string };

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[!?][^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+/g;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

export function* tokenize(source: string): Generator<XmlToken> {
  for (const m of source.matchAll(TOKEN)) {
    if (m[1] !== undefined) {
      yield { type: "text", text: m[1] };
    } else if (m[3] !== undefined) {
      const name = localName(m[3]);
      if (m[2]) {
        yield { type: "close", name };
        continue;
      }
      const attrs: Record<string, string> = {};
      for (const a of m[4]!.matchAll(ATTR)) {
        attrs[localName(a[1]!)] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? "");
      }
      yield { type: "open", name, attrs, selfClosing: /\/\s*$/.test(m[4]!) };
    } else if (!m[0].startsWith("<")) {
      yield { type: "text", text: decodeEntities(m[0]) };
    }
  }
}

function localName(name: string): string {
  return name.slice(name.lastIndexOf(":") + 1).toLowerCase();
}
