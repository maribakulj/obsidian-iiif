import type { ViewerKind } from "../core/viewer/types.ts";

export interface IIIFSettings {
  /** Folder where source notes are created. */
  folder: string;
  /** Supports {{label}}, {{id}}, {{version}}. */
  filenameTemplate: string;
  /** BCP-47 tags, in order of preference. */
  preferredLanguages: string[];
  openAfterImport: boolean;
  /** Width in pixels of the thumbnail at the top of a note. */
  thumbnailWidth: number;
  insertCanvasTable: boolean;
  maxCanvasesInTable: number;
  /** Width in pixels of the picture shown in the region picker. */
  regionPickerDisplayWidth: number;
  /** Width in pixels of the images inserted in notes. */
  regionInsertWidth: number;
  /** 0 = no limit. */
  transcriptMaxChars: number;
  /** Keep a local copy of the header thumbnail. */
  snapshotThumbnails: boolean;
  /** Folder of the fragment notes. */
  fragmentFolder: string;
  /** Regions become notes by default, rather than plain images. */
  regionsAsFragments: boolean;
  /** Keep a local copy of the image of each fragment. */
  snapshotFragments: boolean;
  /** Folder of the images copied into the vault. */
  snapshotAttachmentFolder: string;
  /** Folder of the archived manifests. */
  manifestFolder: string;
  externalViewer: ViewerKind;
  /** Used when `externalViewer` is `custom`. */
  customViewerUrlTemplate: string;
}

export const DEFAULT_SETTINGS: IIIFSettings = {
  folder: "IIIF",
  filenameTemplate: "{{label}}",
  preferredLanguages: ["en"],
  openAfterImport: true,
  thumbnailWidth: 400,
  insertCanvasTable: true,
  maxCanvasesInTable: 50,
  regionPickerDisplayWidth: 1024,
  regionInsertWidth: 800,
  transcriptMaxChars: 20000,
  snapshotThumbnails: false,
  fragmentFolder: "IIIF/Fragments",
  regionsAsFragments: true,
  snapshotFragments: true,
  snapshotAttachmentFolder: "IIIF/_attachments",
  manifestFolder: "IIIF/_manifests",
  externalViewer: "mirador",
  customViewerUrlTemplate: "",
};
