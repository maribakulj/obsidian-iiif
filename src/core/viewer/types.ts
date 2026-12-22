/** `custom` uses the address template given in the settings. */
export type ViewerKind = "mirador" | "universal" | "theseus" | "custom";

export interface ViewerPreset {
  kind: ViewerKind;
  label: string;
  /** `{url}` is replaced by the encoded manifest address. */
  template: string;
  /**
   * Same, for a page or a region: `{content-state}`, `{canvas}`,
   * `{index}` (rank of the page, from 0) and `{xywh}` (canvas units).
   * Absent when the viewer cannot be sent to a precise place.
   */
  placeTemplate?: string;
}
