import { formatXywh } from "../annotation/build.ts";
import { encodeContentState, type Place } from "./content-state.ts";
import { PRESETS, templateIsValid } from "./presets.ts";
import type { ViewerKind, ViewerPreset } from "./types.ts";

export class ViewerConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ViewerConfigError";
  }
}

export interface ViewerBuildInput {
  kind: ViewerKind;
  /** Required when `kind` is `custom`. */
  customTemplate?: string;
  manifestUrl: string;
  /** A precise page or region; `index` is its rank in the manifest. */
  place?: Place & { index?: number };
}

export interface ResolvedViewer {
  preset: ViewerPreset;
  url: string;
  /** False when only the object could be addressed, not the place. */
  exact: boolean;
}

export function buildViewerUrl(input: ViewerBuildInput): ResolvedViewer {
  const { place } = input;
  let preset = resolvePreset(input);
  // Mirador's public page cannot be sent to a region; Theseus can.
  if (place && preset.kind === "mirador") preset = PRESETS.theseus;
  const template = place ? preset.placeTemplate : undefined;
  if (place && template && !(template.includes("{index}") && place.index === undefined)) {
    const values: Record<string, string> = {
      url: encodeURIComponent(input.manifestUrl),
      canvas: encodeURIComponent(place.canvasId),
      index: String(place.index ?? ""),
      xywh: place.region ? formatXywh(place.region).slice("xywh=".length) : "",
      "content-state": encodeContentState(place),
    };
    const url = template
      .replace(/\{([a-z-]+)\}/g, (all, key: string) => values[key] ?? all)
      .replace(/&xywh=$/, "");
    return { preset, url, exact: true };
  }
  const url = preset.template
    .replace(/\{(?:url|content-state)\}/g, encodeURIComponent(input.manifestUrl))
    .replace(/\{(?:canvas|index|xywh)\}/g, "");
  return { preset, url, exact: !place };
}

function resolvePreset(input: ViewerBuildInput): ViewerPreset {
  if (input.kind !== "custom") return PRESETS[input.kind];
  const template = (input.customTemplate ?? "").trim();
  if (template.length === 0) {
    throw new ViewerConfigError("no address is set for the custom viewer: see the settings");
  }
  if (!templateIsValid(template)) {
    throw new ViewerConfigError("the address of the custom viewer must contain {url} or {content-state}");
  }
  const precise = /\{(content-state|canvas|index|xywh)\}/.test(template);
  return {
    kind: "custom",
    label: "the viewer",
    template,
    placeTemplate: precise ? template : undefined,
  };
}
