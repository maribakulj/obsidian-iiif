/** Bundled for the browser by the tests: everything they need to open a window. */
import { runInsertRegion } from "../../src/commands/insert.ts";
import { HttpClient } from "../../src/core/http/client.ts";
import { DEFAULT_SETTINGS } from "../../src/settings/types.ts";
import { ImportAnnotationsModal } from "../../src/ui/annotation-modal/ImportAnnotationsModal.ts";
import { CanvasBrowserModal } from "../../src/ui/canvas-browser/CanvasBrowserModal.ts";
import { ImportCollectionModal } from "../../src/ui/import-collection-modal/ImportCollectionModal.ts";
import { ImportManifestModal } from "../../src/ui/import-modal/ImportManifestModal.ts";
import { RefreshSummaryModal } from "../../src/ui/refresh-modal/RefreshSummaryModal.ts";
import { RegionPickerModal } from "../../src/ui/region-picker/RegionPickerModal.ts";
import { InsertTranscriptModal } from "../../src/ui/transcript-modal/InsertTranscriptModal.ts";
import { bench, fakeEditor } from "../support/vault.ts";
import { notices } from "../support/obsidian.ts";

const http = new HttpClient({
  request: async ({ url }) => {
    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer();
    return {
      status: res.status,
      headers: Object.fromEntries(res.headers),
      text: new TextDecoder().decode(arrayBuffer),
      arrayBuffer,
    };
  },
});

const ui = {
  ctx: { app: { vault: { getMarkdownFiles: () => [] } }, settings: { ...DEFAULT_SETTINGS }, http },
  notices,
  ImportAnnotationsModal,
  CanvasBrowserModal,
  ImportCollectionModal,
  ImportManifestModal,
  RefreshSummaryModal,
  RegionPickerModal,
  InsertTranscriptModal,
  runInsertRegion,
  bench,
  fakeEditor,
};

export type UI = typeof ui;
Object.assign(window, { ui, out: [] });
