import type { TextLayer, TextLine } from "../../core/transcripts/layer.ts";

/** Lines shown at once; a newspaper page can have a thousand. */
const SHOWN = 200;

/**
 * List of the lines of a page, with a filter. Choosing one is enough to
 * select its place on the image.
 */
export function renderPageText(
  parent: HTMLElement,
  layer: TextLayer,
  onPick: (line: TextLine) => void,
): void {
  const root = parent.createDiv({ cls: "iiif-page-text" });
  const search = root.createEl("input", {
    type: "search",
    placeholder: `Search the ${layer.lines.length} lines of this page…`,
  });
  search.setAttr("aria-label", "Search the text of this page");
  const list = root.createDiv({ cls: "iiif-page-lines" });
  const more = root.createEl("p", { cls: "iiif-muted", attr: { role: "status" } });

  const render = (): void => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const found = layer.lines.filter((l) => {
      const text = fold(l.text);
      return words.every((w) => text.includes(w));
    });
    list.empty();
    for (const line of found.slice(0, SHOWN)) {
      const b = list.createEl("button", { cls: "iiif-page-line", text: line.text });
      b.addEventListener("click", () => {
        for (const el of Array.from(list.children)) el.removeClass("is-selected");
        b.addClass("is-selected");
        onPick(line);
      });
    }
    more.setText(
      found.length === 0
        ? "No line contains these words. The text comes from automatic recognition and may have errors."
        : found.length > SHOWN
          ? `The first ${SHOWN} of ${found.length} lines. Search to find the others.`
          : "",
    );
  };
  search.addEventListener("input", render);
  render();
}

/** Case, accents and the long s do not matter in a search. */
function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\u017f/g, "s")
    .toLowerCase();
}
