import { type Editor, type MarkdownFileInfo, Notice, type TFile } from "obsidian";

/** Where a command was started, and so where its result belongs. */
export interface InsertionPoint {
  /** Path of the note, from which links are written. */
  readonly path: string;
  insert(text: string): Promise<void>;
}

/**
 * Obsidian reuses one editor for the notes shown in a tab. Work that
 * waits for the network must check that the note is still the same, or
 * it would write into whichever note the user opened meanwhile.
 */
export function insertionPoint(editor: Editor, view: MarkdownFileInfo): InsertionPoint {
  const start: TFile | null = view.file;
  return {
    path: start?.path ?? "",
    async insert(text) {
      if (view.file === start) {
        editor.replaceSelection(text);
        return;
      }
      await navigator.clipboard.writeText(text);
      new Notice(
        `You left “${start?.basename ?? "the note"}” before this was ready. The result was copied: paste it where you want it.`,
        10000,
      );
    },
  };
}
