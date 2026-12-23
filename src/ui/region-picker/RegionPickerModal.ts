import { Setting } from "obsidian";
import type { PluginContext } from "../../context.ts";
import {
  type CanvasGeometry,
  canvasToImage,
  geometryOf,
  imageToCanvas,
  visibleImageArea,
} from "../../core/iiif/canvas-geometry.ts";
import type { ImageInfo } from "../../core/iiif/image-info.ts";
import type { IIIFCanvas, IIIFPaintedImage, Rect } from "../../core/iiif/types.ts";
import { regionUrl } from "../../core/note/region-snippet.ts";
import type { TextLayer } from "../../core/transcripts/layer.ts";
import {
  hasPositionedText,
  lineRegion,
  loadPageText,
  textInRegion,
} from "../../core/transcripts/page-text.ts";
import { formatError } from "../../core/util/errors.ts";
import { loadImageInfo } from "../../vault/image-info.ts";
import { isTrustedAddress, listSourceNotes, type LoadedManifest, openAddress } from "../../vault/sources.ts";
import { renderCanvasGrid } from "../shared/canvas-grid.ts";
import { ADDRESS_HELP, ADDRESS_NAME, IIIFModal } from "../shared/modal.ts";
import { renderPageText } from "./page-text.ts";
import { renderRegionStage, type RegionStage } from "./region-stage.ts";

export interface RegionSelection {
  source: LoadedManifest;
  canvas: IIIFCanvas;
  painted: IIIFPaintedImage;
  service: string;
  info: ImageInfo;
  geometry: CanvasGeometry;
  /** Native image pixels, checked against `info.json`. */
  region: Rect;
  caption: string;
  /** Text of the region: from the institution, corrected or typed by the user. */
  transcription?: string;
  /** The part of these the user wrote, as opposed to what was filled in. */
  typed: { caption?: string; transcription?: string };
  /** Make a note of it, rather than a plain image. */
  asFragment: boolean;
}

interface CanvasStep {
  canvas: IIIFCanvas;
  imageIndex: number;
  region: Rect | null;
  /** Detail the address pointed to, on the canvas; shown once. */
  box?: Rect;
  caption: string;
  text: string;
  /** The text was changed by hand: do not replace it. */
  textEdited: boolean;
}

/** Manifest → canvas → region. The choices survive going back. */
export class RegionPickerModal extends IIIFModal {
  private url = "";
  /** The address came from another app and was not looked at yet. */
  private shared = false;
  private readonly grid = { query: "", page: 1 };
  private step: CanvasStep | null = null;
  private asFragment: boolean;

  constructor(
    private readonly ctx: PluginContext,
    private source: LoadedManifest | null,
    private readonly onInsert: (selection: RegionSelection) => Promise<void>,
    address?: string,
  ) {
    super(ctx.app, "iiif-wide");
    if (address && /^https?:\/\//i.test(address.trim())) {
      this.url = address.trim();
      this.shared = true;
    }
    this.asFragment = ctx.settings.regionsAsFragments;
  }

  protected render(): void {
    if (!this.source) this.renderSource();
    else this.renderCanvases(this.source);
  }

  private renderSource(): void {
    // Any page can send an address here: a new server is asked only after a click.
    const arrived = this.shared;
    this.shared = false;
    this.renderUrlForm({
      title: "Insert image detail",
      name: ADDRESS_NAME,
      known: listSourceNotes(this.ctx),
      desc: ADDRESS_HELP,
      value: this.url,
      submit: "Next",
      immediately: arrived && isTrustedAddress(this.ctx, this.url),
      load: async (url) => {
        this.url = url;
        this.source = await openAddress(this.ctx, url, { signal: this.signal });
        this.step = null;
        this.grid.page = 1;
        const { start } = this.source;
        if (start) this.pick(this.source, start.canvas, start);
        else this.render();
      },
    });
  }

  private renderCanvases(source: LoadedManifest): void {
    const body = this.reset("Choose a page");
    body.createEl("p", { text: source.manifest.label, cls: "iiif-muted" });
    renderCanvasGrid(body, {
      canvases: source.manifest.canvases,
      state: this.grid,
      onPick: (canvas) => this.pick(source, canvas),
    });
    this.setActions([
      {
        label: "Other document",
        onClick: () => {
          this.source = null;
          this.render();
        },
      },
      { label: "Cancel", onClick: () => this.close() },
    ]);
  }

  private pick(source: LoadedManifest, canvas: IIIFCanvas, start?: LoadedManifest["start"]): void {
    // Coming back to the same canvas keeps the region already drawn.
    if (this.step?.canvas !== canvas) {
      this.step = {
        canvas,
        imageIndex: 0,
        region: null,
        box: start?.box,
        caption: start?.caption ?? "",
        text: "",
        textEdited: false,
      };
    }
    void this.renderRegion(source, this.step);
  }

  private async renderRegion(source: LoadedManifest, step: CanvasStep): Promise<void> {
    const { canvas } = step;
    const body = this.reset("Draw around the detail");
    body.createEl("p", { text: canvas.label, cls: "iiif-muted" });
    const back = { label: "Back", onClick: () => this.renderCanvases(source) };
    this.setActions([back]);

    const images = (canvas.images ?? []).filter((i) => i.service);
    if (images.length > 1) this.renderImageChoice(body, source, step, images);
    const painted = images[step.imageIndex];
    const service = painted?.service?.id;
    const status = body.createEl("p", { text: "Checking the image…", attr: { role: "status" } });
    if (!painted || !service) {
      status.setText("This canvas has no IIIF image service: a region cannot be cut out of it.");
      return;
    }
    let info: ImageInfo;
    try {
      info = await loadImageInfo(this.ctx, service, { signal: this.signal });
    } catch (e) {
      if (this.isStale(body)) return;
      status.setText(`The size of the image could not be read. ${formatError(e)}`);
      this.setActions([
        back,
        { label: "Try again", cta: true, onClick: () => this.renderRegion(source, step) },
      ]);
      return;
    }
    if (this.isStale(body)) return;
    if (painted.unmappable) {
      status.setText(`${painted.unmappable}: a region cannot be placed reliably.`);
      return;
    }
    if (!info.canCrop) {
      status.setText("This server only delivers whole images: a region cannot be cut out.");
      return;
    }
    status.remove();

    const geometry = geometryOf(canvas, painted, { w: info.width, h: info.height });
    if (step.box) step.region ??= canvasToImage(step.box, geometry);
    step.box = undefined;
    const defaultCaption = (): string =>
      step.text.trim()
        ? `${excerpt(step.text)} (${canvas.label})`
        : `${source.manifest.label}, ${canvas.label}`;
    let layer: TextLayer | null = null;
    let stage: RegionStage | null = null;
    const showActions = (busy = false): void =>
      this.setActions([
        { ...back, disabled: busy },
        {
          label: "Clear",
          disabled: busy || !step.region,
          onClick: () => stage?.select(null),
        },
        {
          label: busy ? "Inserting…" : "Insert",
          cta: true,
          disabled: busy || !step.region,
          onClick: async () => {
            if (!step.region) return;
            showActions(true);
            try {
              await this.onInsert({
                source,
                canvas,
                painted,
                service,
                info,
                geometry,
                region: step.region,
                caption: step.caption.trim() || defaultCaption(),
                transcription: step.text.trim() || undefined,
                typed: {
                  caption: step.caption.trim() || undefined,
                  transcription: step.textEdited ? step.text.trim() : undefined,
                },
                asFragment: this.asFragment,
              });
              this.close();
            } catch (e) {
              showActions();
              throw e;
            }
          },
        },
      ]);

    // Side by side, so that a chosen line is seen on the image.
    const columns = body.createDiv({ cls: "iiif-columns" });
    stage = renderRegionStage(columns.createDiv(), {
      bounds: visibleImageArea(geometry),
      initial: step.region,
      imageUrl: (view) => regionUrl(service, view, this.ctx.settings.regionPickerDisplayWidth, info),
      onChange: (region) => {
        step.region = region;
        fillText();
        showActions();
      },
    });
    const lines = columns.createDiv();
    const caption = body.createEl("input", {
      type: "text",
      cls: "iiif-caption",
      placeholder: defaultCaption(),
      value: step.caption,
    });
    caption.setAttr("aria-label", "Caption");
    caption.addEventListener("input", () => {
      step.caption = caption.value;
    });
    const text = body.createEl("textarea", {
      cls: "iiif-text",
      placeholder: "Text of this region (optional)",
      attr: { rows: "2", "aria-label": "Text of this region" },
    });
    const setText = (value: string): void => {
      step.text = value;
      if (text.value !== value) text.value = value;
      caption.placeholder = defaultCaption();
    };
    setText(step.text);
    text.addEventListener("input", () => {
      step.textEdited = text.value.trim() !== "";
      setText(text.value);
    });
    const fillText = (): void => {
      if (!layer || step.textEdited) return;
      const place = step.region && imageToCanvas(step.region, geometry);
      setText(place ? textInRegion(layer, place) : "");
    };
    new Setting(body)
      .setName("Keep as a note")
      .setDesc("With its reference, to use in several places. Otherwise only the image is inserted.")
      .addToggle((t) =>
        t.setValue(this.asFragment).onChange((on) => {
          this.asFragment = on;
        }),
      );
    showActions();

    if (!hasPositionedText(source.manifest, canvas)) return;
    // Now rather than when the text arrives: the image must not move under the pointer.
    columns.addClass("has-text");
    const note = lines.createEl("p", { cls: "iiif-muted", attr: { role: "status" } });
    note.setText("Loading the text of this page…");
    try {
      layer = await loadPageText(this.ctx.http, source.manifest, canvas, geometry.canvas, {
        signal: this.signal,
      });
    } catch (e) {
      note.setText(`The text of this page could not be loaded. ${formatError(e)}`);
      return;
    }
    if (this.isStale(body)) return;
    if (!layer) {
      note.setText("No text with positions for this page.");
      return;
    }
    note.remove();
    // Coming back to a page: the text is already there.
    if (!step.text) fillText();
    renderPageText(lines, layer, (line) => {
      const place = lineRegion(line, geometry.canvas);
      const region = place && canvasToImage(place, geometry);
      if (!region) return;
      step.textEdited = false;
      stage?.select(region);
      setText(line.text);
    });
  }

  private renderImageChoice(
    body: HTMLElement,
    source: LoadedManifest,
    step: CanvasStep,
    images: IIIFPaintedImage[],
  ): void {
    const select = body.createEl("select", { cls: "dropdown" });
    select.setAttr("aria-label", "Image of this canvas");
    images.forEach((image, i) => {
      select.createEl("option", { value: String(i), text: image.label ?? `Image ${i + 1}` });
    });
    select.value = String(step.imageIndex);
    select.addEventListener("change", () => {
      step.imageIndex = Number(select.value);
      step.region = null;
      void this.renderRegion(source, step);
    });
  }

  /** The user moved on while we were waiting for the network. */
  private isStale(body: HTMLElement): boolean {
    return this.signal.aborted || !body.isConnected;
  }
}

/** Beginning of a text, short enough for the name of a note. */
function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= 60) return flat;
  return `${flat.slice(0, 60).replace(/\s+\S*$/, "")}…`;
}
