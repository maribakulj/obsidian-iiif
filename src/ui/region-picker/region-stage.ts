import { clampRect, displayToSource, normalizeDrag, rectIsTrivial } from "../../core/iiif/region-math.ts";
import type { Rect } from "../../core/iiif/types.ts";

export interface RegionStageOptions {
  /** Selectable part of the image, in native pixels. */
  bounds: Rect;
  initial: Rect | null;
  /** Address of the picture showing `view`. */
  imageUrl: (view: Rect) => string;
  onChange: (region: Rect | null) => void;
}

export interface RegionStage {
  select(region: Rect | null): void;
}

/**
 * Image on which a rectangle is drawn. The selection lives in native
 * pixels; only the drawing uses percentages of the displayed picture,
 * so resizing the window changes nothing.
 */
export function renderRegionStage(parent: HTMLElement, opts: RegionStageOptions): RegionStage {
  const { bounds } = opts;
  let view: Rect = bounds;
  let region = opts.initial;

  const stage = parent.createDiv({ cls: "iiif-stage" });
  const img = stage.createEl("img", { attr: { alt: "", draggable: "false" } });
  const overlay = stage.createDiv({ cls: "iiif-stage-overlay" });
  const box = overlay.createDiv({ cls: "iiif-stage-selection" });
  const problem = parent.createEl("p", { cls: "iiif-error", attr: { role: "alert" } });
  img.addEventListener("error", () => {
    // Some servers deliver the page but refuse to enlarge a part of it.
    const zoomed = view !== bounds;
    problem.setText(
      zoomed
        ? "The server refuses to enlarge this part. It may refuse the region as well."
        : "The image could not be displayed. The server may be refusing this request.",
    );
    if (zoomed) show(bounds);
    else stage.removeClass("is-loading");
  });
  img.addEventListener("load", () => stage.removeClass("is-loading"));

  const row = parent.createDiv({ cls: "iiif-stage-readout" });
  const field = row.createEl("input", { type: "text", placeholder: "x, y, width, height" });
  field.setAttr("aria-label", "Region in image pixels: x, y, width, height");
  const zoom = row.createEl("button", { text: "Zoom in" });
  const whole = row.createEl("button", { text: "Whole page" });
  const hint = row.createSpan({ cls: "iiif-muted" });

  const place = (el: HTMLElement, r: Rect): void => {
    el.setCssStyles({
      left: `${((r.x - view.x) / view.w) * 100}%`,
      top: `${((r.y - view.y) / view.h) * 100}%`,
      width: `${(r.w / view.w) * 100}%`,
      height: `${(r.h / view.h) * 100}%`,
    });
  };
  const draw = (): void => {
    box.toggleClass("is-visible", region !== null);
    zoom.disabled = !region || (region.w >= view.w * 0.8 && region.h >= view.h * 0.8);
    whole.toggleClass("iiif-hidden", view === bounds);
    if (region) place(box, region);
    if (field.ownerDocument.activeElement !== field) {
      field.value = region ? `${region.x}, ${region.y}, ${region.w}, ${region.h}` : "";
    }
    hint.setText(
      region ? `${region.w} × ${region.h} pixels` : "Drag on the image, or type the region.",
    );
  };
  const select = (r: Rect | null): void => {
    region = r;
    draw();
    opts.onChange(r);
  };

  field.addEventListener("input", () => {
    const n = field.value.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (n.length === 0) return select(null);
    const [x, y, w, h] = n as [number, number, number, number];
    const valid =
      n.length === 4 &&
      n.every(Number.isInteger) &&
      w > 0 &&
      h > 0 &&
      x >= bounds.x &&
      y >= bounds.y &&
      x + w <= bounds.x + bounds.w &&
      y + h <= bounds.y + bounds.h;
    select(valid ? { x, y, w, h } : null);
    if (!valid) hint.setText(`Expected four whole numbers inside ${bounds.w} × ${bounds.h}.`);
  });

  let start: { x: number; y: number } | null = null;
  let before: Rect | null = null;
  // As fractions of the picture, which may be resized during the gesture.
  const at = (ev: PointerEvent): { x: number; y: number } => {
    const o = overlay.getBoundingClientRect();
    return { x: (ev.clientX - o.left) / o.width, y: (ev.clientY - o.top) / o.height };
  };
  overlay.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    field.blur();
    overlay.setPointerCapture(ev.pointerId);
    start = at(ev);
    before = region;
  });
  overlay.addEventListener("pointermove", (ev) => {
    if (!start) return;
    const shown = { w: overlay.clientWidth, h: overlay.clientHeight };
    const px = (p: { x: number; y: number }) => ({ x: p.x * shown.w, y: p.y * shown.h });
    const drag = clampRect(normalizeDrag(px(start), px(at(ev))), shown);
    if (rectIsTrivial(drag)) return;
    const local = displayToSource(drag, shown, { w: view.w, h: view.h });
    region = { ...local, x: local.x + view.x, y: local.y + view.y };
    draw();
  });
  overlay.addEventListener("pointerup", () => {
    if (!start) return;
    start = null;
    // A plain click is not a selection and does not erase one.
    if (region !== before) select(region);
  });
  overlay.addEventListener("pointercancel", () => {
    if (!start) return;
    start = null;
    region = before;
    draw();
  });

  // The server is asked for the part in view only, at full display width:
  // this is what makes small details precise.
  const show = (next: Rect): void => {
    view = next;
    stage.addClass("is-loading");
    img.src = opts.imageUrl(view);
    draw();
  };
  zoom.addEventListener("click", () => {
    problem.setText("");
    if (region) show(around(region, bounds));
  });
  whole.addEventListener("click", () => show(bounds));

  show(bounds);
  return {
    select: (r) => {
      // Never leave the new selection outside the zoomed picture.
      if (r && view !== bounds && !contains(view, r)) show(bounds);
      select(r);
    },
  };
}

function contains(a: Rect, b: Rect): boolean {
  return b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
}

/** The region with a margin, so that it can still be enlarged. */
function around(r: Rect, bounds: Rect): Rect {
  const mx = Math.round(r.w * 0.25);
  const my = Math.round(r.h * 0.25);
  const x = Math.max(bounds.x, r.x - mx);
  const y = Math.max(bounds.y, r.y - my);
  return {
    x,
    y,
    w: Math.min(bounds.x + bounds.w, r.x + r.w + mx) - x,
    h: Math.min(bounds.y + bounds.h, r.y + r.h + my) - y,
  };
}
