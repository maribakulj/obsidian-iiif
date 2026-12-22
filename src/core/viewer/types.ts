/** `custom` uses the address template given in the settings. */
export type ViewerKind = "mirador" | "universal" | "theseus" | "custom";

export interface ViewerPreset {
  kind: ViewerKind;
  label: string;
  /** `{url}` is replaced by the encoded manifest address. */
  template: string;
}
