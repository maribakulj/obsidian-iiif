import { Notice, Plugin } from "obsidian";
import { runCheckFragment } from "./commands/checkFragment.ts";
import { runCopyCitation } from "./commands/copyCitation.ts";
import { runOpenCorpus } from "./commands/corpusView.ts";
import { runExportAnnotations } from "./commands/exportAnnotations.ts";
import { runImportAnnotations } from "./commands/importAnnotations.ts";
import { handleImport } from "./commands/importManifest.ts";
import { runInsertCanvas, runInsertRegion, runInsertTranscript } from "./commands/insert.ts";
import { currentInsertionPoint, insertionPoint, type InsertionPoint } from "./commands/insertion.ts";
import { runCopyViewerLink, runOpenInViewer } from "./commands/openInViewer.ts";
import { runRefreshManifest } from "./commands/refreshManifest.ts";
import type { PluginContext } from "./context.ts";
import { createHttpClient } from "./core/http/obsidian.ts";
import { formatError } from "./core/util/errors.ts";
import { IIIFSettingsTab } from "./settings/SettingsTab.ts";
import { DEFAULT_SETTINGS, type IIIFSettings } from "./settings/types.ts";
import { ImportAnnotationsModal } from "./ui/annotation-modal/ImportAnnotationsModal.ts";
import { ImportCollectionModal } from "./ui/import-collection-modal/ImportCollectionModal.ts";
import { ImportManifestModal } from "./ui/import-modal/ImportManifestModal.ts";

const INSERT_DETAIL = "Insert image detail";
const DETAIL_ICON = "crop";

export default class IIIFPlugin extends Plugin implements PluginContext {
  settings: IIIFSettings = { ...DEFAULT_SETTINGS };
  readonly http = createHttpClient();

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new IIIFSettingsTab(this.app, this));

    this.command("import-manifest", "Import manifest", () =>
      new ImportManifestModal(this, (source) => handleImport(this, source)).open(),
    );
    this.command("import-collection", "Import collection", () =>
      new ImportCollectionModal(this).open(),
    );
    this.command("refresh-manifest", "Refresh this note from the institution", () =>
      runRefreshManifest(this),
    );
    this.command("copy-citation", "Copy citation", () => runCopyCitation(this));
    this.command("check-fragment", "Check fragment against its source", () => runCheckFragment(this));
    this.command("open-corpus", "Open corpus view", () => runOpenCorpus(this));
    this.command("open-in-viewer", "Open in viewer", () => runOpenInViewer(this));
    this.command("copy-viewer-link", "Copy viewer link", () => runCopyViewerLink(this));
    this.command("export-annotations", "Export web annotations", () => runExportAnnotations(this));

    this.editorCommand("insert-region", INSERT_DETAIL, (at) => runInsertRegion(this, at));
    this.editorCommand("insert-canvas", "Insert canvases", (at) => runInsertCanvas(this, at));
    this.editorCommand("insert-transcript", "Insert transcript", (at) =>
      runInsertTranscript(this, at),
    );
    this.editorCommand("import-annotations", "Import web annotations", (at) =>
      new ImportAnnotationsModal(this.app, (source) =>
        runImportAnnotations(this, at, source),
      ).open(),
    );

    this.addRibbonIcon(DETAIL_ICON, INSERT_DETAIL, () =>
      guard(() => runInsertRegion(this, currentInsertionPoint(this.app))),
    );
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        menu.addItem((item) =>
          item
            .setTitle(INSERT_DETAIL)
            .setIcon(DETAIL_ICON)
            .onClick(() => guard(() => runInsertRegion(this, insertionPoint(editor, view)))),
        );
      }),
    );
    // obsidian://iiif-plus?url=…, for the share menu of a phone or a bookmark.
    this.registerObsidianProtocolHandler("iiif-plus", ({ url }) =>
      this.app.workspace.onLayoutReady(() =>
        guard(() => runInsertRegion(this, currentInsertionPoint(this.app), url ?? "")),
      ),
    );
  }

  private command(id: string, name: string, run: () => void | Promise<void>): void {
    this.addCommand({ id, name, callback: () => guard(run) });
  }

  private editorCommand(
    id: string,
    name: string,
    run: (at: InsertionPoint) => void | Promise<void>,
  ): void {
    this.addCommand({
      id,
      name,
      editorCallback: (editor, view) => guard(() => run(insertionPoint(editor, view))),
    });
  }

  async loadSettings(): Promise<void> {
    const stored = (await this.loadData()) as Partial<IIIFSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...stored };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

/** No command may fail in silence. */
function guard(run: () => void | Promise<void>): void {
  void Promise.resolve()
    .then(run)
    .catch((e: unknown) => {
      console.error(e);
      new Notice(formatError(e));
    });
}
