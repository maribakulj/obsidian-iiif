import { filterCanvases, paginate } from "../../core/iiif/canvas-filter.ts";
import type { IIIFCanvas } from "../../core/iiif/types.ts";
import { canvasThumbnails } from "../../core/note/thumbnail-selector.ts";

/** Kept small: some libraries allow about a hundred images a minute. */
const PAGE_SIZE = 24;

export interface CanvasGridOptions {
  canvases: IIIFCanvas[];
  /** Position to come back to. */
  state: { query: string; page: number };
  /** Present for multiple selection. */
  selected?: Set<string>;
  onPick: (canvas: IIIFCanvas) => void;
}

/** Searchable, paginated thumbnails, shared by every canvas chooser. */
export function renderCanvasGrid(parent: HTMLElement, opts: CanvasGridOptions): void {
  const { state, selected } = opts;
  const search = parent.createEl("input", {
    type: "search",
    cls: "iiif-grid-search",
    placeholder: "Filter by label or number (e.g. f. 127)",
  });
  search.setAttr("aria-label", "Filter canvases");
  search.value = state.query;
  search.addEventListener("input", () => {
    state.query = search.value;
    state.page = 1;
    draw();
  });
  const area = parent.createDiv();
  const rank = new Map(opts.canvases.map((c, i) => [c, i + 1]));

  const draw = (): void => {
    area.empty();
    const matches = filterCanvases(opts.canvases, state.query);
    if (matches.length === 0) {
      area.createEl("p", { text: "No canvas matches.", cls: "iiif-muted" });
      return;
    }
    const page = paginate(matches, state.page, PAGE_SIZE);
    state.page = page.page;
    const grid = area.createDiv({ cls: "iiif-grid" });
    for (const canvas of page.items) renderTile(grid, canvas, rank.get(canvas)!, opts);
    if (page.totalPages <= 1) return;
    const nav = area.createDiv({ cls: "iiif-grid-nav" });
    const turn = (label: string, to: number, disabled: boolean): void => {
      const b = nav.createEl("button", { text: label });
      b.disabled = disabled;
      b.addEventListener("click", () => {
        state.page = to;
        draw();
        area.querySelector<HTMLElement>(".iiif-tile")?.focus();
      });
    };
    turn("← Previous", page.page - 1, page.page <= 1);
    nav.createSpan({ text: `Page ${page.page} / ${page.totalPages}` });
    turn("Next →", page.page + 1, page.page >= page.totalPages);
  };
  draw();

  function renderTile(
    grid: HTMLElement,
    canvas: IIIFCanvas,
    n: number,
    { onPick }: CanvasGridOptions,
  ): void {
    const tile = grid.createEl("button", { cls: "iiif-tile" });
    tile.setAttr("aria-label", `${n}. ${canvas.label}`);
    const mark = (): void => {
      if (!selected) return;
      tile.setAttr("aria-pressed", String(selected.has(canvas.id)));
      tile.toggleClass("is-selected", selected.has(canvas.id));
    };
    const candidates = canvasThumbnails(canvas, 200);
    const missing = (): void =>
      void tile.prepend(tile.createDiv({ cls: "iiif-tile-missing", text: "no preview" }));
    if (candidates.length > 0) {
      const img = tile.createEl("img");
      img.loading = "lazy";
      img.alt = "";
      let i = 0;
      img.addEventListener("error", () => {
        i++;
        if (i < candidates.length) img.src = candidates[i]!;
        else {
          img.remove();
          missing();
        }
      });
      img.src = candidates[0]!;
    } else missing();
    tile.createDiv({ cls: "iiif-tile-label", text: `${n}. ${canvas.label}` });
    // Only this tile changes, so keyboard focus and scrolling are kept.
    tile.addEventListener("click", () => {
      onPick(canvas);
      mark();
    });
    mark();
  }
}
