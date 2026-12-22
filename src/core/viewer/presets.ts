import type { ViewerKind, ViewerPreset } from "./types.ts";

/**
 * Public instances of the main viewers. What each accepts was tried on
 * 2026-12-22: Mirador's page ignores content states, Universal Viewer
 * only understands a page rank with `xywh`.
 */
export const PRESETS: Record<Exclude<ViewerKind, "custom">, ViewerPreset> = {
  mirador: {
    kind: "mirador",
    label: "Mirador",
    template: "https://projectmirador.org/embed/?manifest={url}",
  },
  universal: {
    kind: "universal",
    label: "Universal Viewer",
    template: "https://uv-v4.netlify.app/#?manifest={url}",
    placeTemplate: "https://uv-v4.netlify.app/#?manifest={url}&cv={index}&xywh={xywh}",
  },
  theseus: {
    kind: "theseus",
    label: "Theseus",
    template: "https://theseusviewer.org/?iiif-content={url}",
    placeTemplate: "https://theseusviewer.org/?iiif-content={content-state}",
  },
};

export function templateIsValid(template: string): boolean {
  return /\{(url|content-state)\}/.test(template);
}
