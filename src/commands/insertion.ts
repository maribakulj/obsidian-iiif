import { type App, type Editor, type MarkdownFileInfo, MarkdownView, Notice, type TFile } from "obsidian";

/** Where a command was started, and so where its result belongs. */
export interface InsertionPoint {
  /** Path of the note, from which links are written. */
  readonly path: string;
  /** No note is open: there is nowhere to write. */
  readonly nowhere?: boolean;
  insert(text: string): Promise<void>;
}

/**
 * Obsidian reuses one editor for the notes shown in a tab. Work that
 * waits for the network must check that the note is still the same, or
 * it would write into whichever note the user opened meanwhile.
 *
 * @param placed the user put the cursor there: false when the command
 * came from outside the text, where the cursor may never have been set
 */
export function insertionPoint(editor: Editor, view: MarkdownFileInfo, placed = true): InsertionPoint {
  const start: TFile | null = view.file;
  return {
    path: start?.path ?? "",
    async insert(text) {
      if (view.file === start) {
        if (cursorIsSet(editor, placed)) editor.replaceSelection(text);
        else appendInEditor(editor, text, start);
        return;
      }
      await copyInstead(text, `You left “${start?.basename ?? "the note"}” before this was ready.`);
    },
  };
}

/** For commands started outside the text: icon, shared address. */
export function currentInsertionPoint(app: App): InsertionPoint {
  const view = app.workspace.getMostRecentLeaf()?.view;
  const file = view instanceof MarkdownView ? view.file : null;
  if (!(view instanceof MarkdownView) || !file) {
    return { path: "", nowhere: true, insert: (text) => copyInstead(text, "No note is open.") };
  }
  if (view.getMode() === "source") return insertionPoint(view.editor, view, false);
  // Reading view has no cursor.
  return {
    path: file.path,
    async insert(text) {
      await app.vault.process(file, (old) => `${old}${gapAfter(old)}${text}\n`);
      sayAppended(file);
    },
  };
}

/** Writing among the properties of a note would break them. */
function cursorIsSet(editor: Editor, placed: boolean): boolean {
  if (editor.somethingSelected()) return true;
  const { line, ch } = editor.getCursor();
  let body = 0;
  if (editor.getLine(0) === "---") {
    for (let i = 1; i < editor.lineCount() && body === 0; i++) {
      if (editor.getLine(i) === "---") body = i + 1;
    }
  }
  if (line < body) return false;
  return placed || line > body || ch > 0;
}

function appendInEditor(editor: Editor, text: string, file: TFile | null): void {
  const last = editor.lastLine();
  const old = editor.getValue();
  editor.setCursor({ line: last, ch: editor.getLine(last).length });
  editor.replaceSelection(`${gapAfter(old)}${text}\n`);
  editor.scrollIntoView({ from: editor.getCursor(), to: editor.getCursor() });
  if (old.trim()) sayAppended(file);
}

/** One empty line between what is there and what is added. */
function gapAfter(old: string): string {
  if (old.trim() === "" || old.endsWith("\n\n")) return "";
  return old.endsWith("\n") ? "\n" : "\n\n";
}

function sayAppended(file: TFile | null): void {
  new Notice(`Added at the end of “${file?.basename ?? "the note"}”.`);
}

async function copyInstead(text: string, why: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  new Notice(`${why} The result was copied: paste it where you want it.`, 10000);
}
