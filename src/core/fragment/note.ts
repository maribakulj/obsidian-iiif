import { mdImage, mdInline, mdQuote } from "../text/markdown.ts";
import { serializeFrontmatter } from "../note/frontmatter.ts";
import { buildCitation, type SourceDescription } from "./citation.ts";
import { writeFragment } from "./properties.ts";
import type { Fragment } from "./types.ts";

export interface FragmentNoteOptions {
  /** Link text of the source note, without brackets. */
  sourceLink: string;
  source: SourceDescription;
  /** Encoded target of the image in the text of the note. */
  imageTarget: string;
  /** Value of the `image` property: `[[path]]` or an address. */
  imageProperty: string;
}

/**
 * The text is standard Markdown, so that the note can be read by any
 * editor, offline and without the plugin.
 */
export function buildFragmentNote(f: Fragment, opts: FragmentNoteOptions): string {
  const { source } = opts;
  const frontmatter = serializeFrontmatter({
    ...writeFragment(f),
    source: `[[${opts.sourceLink}]]`,
    source_title: source.title,
    provider: source.provider ?? source.repository,
    shelfmark: source.shelfmark,
    rights: source.rights,
    homepage: source.homepage,
    attribution: source.attribution,
    image: opts.imageProperty,
    tags: ["iiif-fragment"],
  });
  const citation = buildCitation({
    ...source,
    manifest: f.manifest,
    canvasLabel: f.canvasLabel,
    detail: f.region !== null,
    retrieved: f.retrieved,
  });
  const body = [mdImage(f.caption, opts.imageTarget)];
  if (f.transcription) {
    body.push(mdQuote(f.transcription));
  }
  body.push(mdInline(citation));
  return `---\n${frontmatter.trimEnd()}\n---\n\n${body.join("\n\n")}\n`;
}
