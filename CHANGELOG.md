# Changelog

All notable changes to **IIIF++** (IIIF Research Companion until 1.0.0) are
documented here.
The format loosely follows [Keep a Changelog](https://keepachangelog.com/)
and the project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- The description no longer limits the plugin to manuscripts, prints and
  archives: it works with any image a library, museum or archive publishes
  with IIIF.
- IIIF++ is in the Obsidian Community directory: install it from
  *Settings → Community plugins*.

## [2.3.0] — from the page you are reading

### Added
- The address of an ordinary page of a digital library is enough: the plugin
  looks on it for the manifest. For Gallica, Mandragore, Digital Bodleian, the
  Munich and Heidelberg digital collections, Cambridge, the Internet Archive,
  Yale and the BVMM, it follows from the address, often with the page.
- **Mandragore**: the address of a record opens the folio with the illumination
  already framed, and its shelfmark and subject as caption.
- Images served with version 1 of the IIIF Image API.

## [2.2.0] — easier to reach

### Added
- An icon in the left bar and an entry in the menu of the editor.
- The window shows your documents with their picture, the last used first.
- `obsidian://iiif-plus?url=…` opens a document from the share menu of a phone or
  from a bookmark. An address of Gallica opens the page you were reading.

### Changed
- *Insert region* is now called **Insert image detail**. Your hotkeys still work.
- On a phone, the keyboard no longer opens over the list of your documents.

### Fixed
- Nothing is ever inserted among the properties of a note.

## [2.1.0] — text and image together

### Added
- **Gallica**: paste the address of a document as you see it in your browser.
  Its new addresses on `openapi.bnf.fr` are supported, text included.
- Citations give the public page of the object when the manifest names one.
- When the institution publishes the text of a page with its position (ALTO,
  hOCR or annotations), **Insert region** lists its lines. Click one, insert,
  and you have a fragment with its text.
- Drawing a region fills in its text, with words cut at the end of a line made
  whole. The text can be corrected, or typed for manuscripts.
- The attribution line of the institution is kept as a property, and cited when
  the manifest does not name a provider.

### Fixed
- A result that arrives after you opened another note is copied to the clipboard
  instead of being written there.
- Fragments of a page with several images keep the right image when exported,
  imported or drawn again.
- Text in angle brackets survives export and import.
- Regions that cannot be placed are left out of an export instead of guessed.
- Images cropped or placed with less common selectors.
- Importing a collection again completes its index instead of adding another, and
  leaves what you wrote or added in it, columns included.
- Pages without a real label are cited as “Image 12” rather than “-”.
- The chosen line stays visible next to the image, and **Insert** is always in
  view.
- The title of a document is used when its label is only a shelfmark.
- Positions of words that a server published with x and y exchanged are ignored.
- When a server asks for a long pause, no further request is sent to it.

## [2.0.0] — fragments

A detail quoted in a note can now be found again, checked and reused.

### Added
- **Insert region** creates a fragment: a note with the exact reference of the
  region, a copy of its image and a citation, embedded where you write. To
  insert only the image as before, use the switch in the window or the settings.
- **Copy citation**, using the corrections made in the source note.
- **Open in viewer** goes to the region of a fragment.
- **Check fragment against its source**; **Refresh** lists the fragments
  affected by a change.
- **Open corpus view**: sources and fragments as cards and tables, with Bases.
- **Zoom in** while drawing a region, for small details.
- Windows that ask for an address also offer the objects of your vault.

### Changed
- Exported annotations include fragments, may come from several manifests, and
  keep their identifier. Importing them creates fragments, once.

## [1.0.1] — corrections and new name

The plugin is now called **IIIF++**, identifier `iiif-plus`: Obsidian does
not accept plugins with “obsidian” in their identifier. See the README to carry
your settings over. Requires Obsidian 1.4.4.

### Fixed
- Regions were wrong whenever the canvas and the image had different sizes. The
  real size is now read from the image server.
- Regions smaller than the chosen width were refused by version 3 servers.
- Importing a collection could fail, or overwrite a thumbnail, when several
  manifests had the same title. The index could be confused with a manifest.
- Some titles made the properties of a note unreadable.
- **Refresh** overwrote your corrections, reported changes where there were
  none, and missed removed pages.
- Importing the same manifest twice created two notes.
- Many annotations were dropped without a word: version 2 lists, targets
  written as objects, several selectors, decimals, percentages.
- Exported annotations changed identifier each time, and included the thumbnail
  of the note.
- HTML, code blocks and template tags sent by a server are now plain text.
- Words cut at the end of a line, single quotes and nested entities in ALTO and
  hOCR.
- Buttons that stayed disabled after typing an address, duplicated buttons,
  regions lost when going back.

### Added
- An exact copy of each manifest, with its SHA-256.
- Respect for the request limits of institutions, retries, and a button to stop
  a collection import.
- Regions can be typed. Canvases with several images offer a choice.
- Texts declared in `rendering` (Internet Archive, Wellcome).
- Theseus as an external viewer.

### Changed
- Version 2 manifests are read through `@iiif/parser`, maintained by the IIIF
  community.
- `place` is only the place of origin. A plain “Location” becomes `location`.
- `package.json` and the README said MIT while the `LICENSE` file has been
  Apache 2.0 since the first commit. They now agree with the file.

## [1.0.0] — Sprint 10 — polish & community release

### Changed
- Unified note-body section headers to English (`Metadata`, `Resources`)
  so notes render consistently regardless of the user's UI language.
- Dropped a small amount of dead code (`BuiltNote` interface).

### Added
- `CHANGELOG.md` (this file).
- `CONTRIBUTING.md` with dev setup, testing policy, and architecture
  overview.
- Expanded README with an installation section, features matrix, and
  troubleshooting guide.

## [0.5.0] — Sprint 9 — W3C Web Annotation round-trip

### Added
- **Export note as Web Annotations.** Walks the active note for IIIF
  region/canvas embeds and writes a `<note>.annotations.json`
  `AnnotationPage` next to the note. Each annotation targets the
  matching canvas with a `xywh=` Media Fragments selector.
- **Import Web Annotations.** Accepts a vault path or URL pointing at
  a W3C `AnnotationPage` / `Annotation` document and inserts every
  annotation as a Markdown image embed at the cursor.
- Tolerant JSON-LD reader — handles `AnnotationPage`, bare
  `Annotation`, and arrays; `@id`/`id` and `@type`/`type` variants;
  targets as URIs with `#xywh=` or as `SpecificResource` + selector.

## [0.4.1] — Sprint 8 — external viewer handoff

### Added
- **Open manifest in external viewer** command. Deep-links to Mirador
  or Universal Viewer with the active note's manifest URL.
- **Copy external viewer link** command for clipboard hand-off.
- Settings: viewer dropdown (Mirador / Universal Viewer / Custom URL
  template) and custom template with `{url}` placeholder for
  self-hosted viewers.

## [0.4.0] — Sprint 7 — IIIF Collection bulk import

### Added
- **Import IIIF collection from URL** command. Fetches a collection,
  imports every `Manifest` entry concurrently into a dedicated
  subfolder, and creates an index note listing every item.
- `parent_collection` and `collection_index` frontmatter fields on
  imported manifest notes for Dataview corpus queries.
- `core/util/map-limit.ts`: concurrency-limited async map helper
  (defaults to 3 concurrent fetches).

## [0.3.1] — Sprint 6 — snapshot + refresh

### Added
- **Snapshot header thumbnail to vault** (opt-in): downloads the
  header thumbnail at import time and saves it as a vault
  attachment. Notes keep their visual identity even if the
  institution reorganizes its URLs later.
- **Refresh manifest from frontmatter** command. Re-fetches the
  manifest, computes a structured diff, and updates the frontmatter
  in place. The note body is never mutated — annotations stay safe.
- `iiif_thumbnail` and `iiif_thumbnail_local` frontmatter fields.

## [0.3.0] — Sprint 5 — transcripts + metadata enrichment

### Added
- **Insert IIIF transcript** command. Detects ALTO / hOCR / plain
  text transcripts in a manifest's `seeAlso` and inserts the
  converted text as a Markdown section.
- Metadata enrichment: multi-lingual labels (Lieu / Place, Cote /
  Shelfmark, Créateur / Author, …) canonicalized into a small set
  of frontmatter keys (`date`, `place`, `shelfmark`, `creator`, …)
  for Dataview corpus queries.
- `transcriptMaxChars` setting (default 20k).

## [0.2.0] — Sprint 3 — region picker

### Added
- **Insert IIIF region** command. Four-phase modal (source → canvas
  → region → preview) with a drag-rectangle canvas picker; the
  resulting Markdown embed points at the exact IIIF Image API URL
  for the cropped region.
- Pointer-capture dragging for clean tracking beyond the canvas.
- Settings: region picker display width + inserted region width.

## [0.1.0] — Sprint 2 — manifest import MVP

### Added
- **Import IIIF manifest from URL** command. Two-step modal (fetch +
  preview, then import) creates a Markdown note with Dataview-
  friendly frontmatter, embedded header thumbnail, metadata table,
  canvas table, and `Resources` section.
- Settings tab with import folder, filename template, preferred
  languages, thumbnail width, canvas table cap.

## [Sprint 1] — internal foundation

### Added
- Parser for IIIF Presentation API v2.1 and v3.0 with a single
  normalized internal model.
- Language-map resolver with a preference cascade (preferred →
  none → en → first).
- Image API URL builder with validation (rejects out-of-range
  coords, enforces integers, v2 vs v3 upscale handling).

## [Sprint 0] — bootstrap

### Added
- Plugin scaffold (TypeScript + esbuild), GitHub Actions CI, and a
  hand-crafted corpus of 10 fixture manifests (IIIF v2 + v3,
  books, collections, edge cases) used as test fixtures.
