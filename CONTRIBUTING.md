# Contributing

Bug reports with the address of a manifest are the most useful contribution.
Please open an issue before a large change.

## Setup

Node 22.15 or later.

```bash
npm install
npm run dev        # rebuild main.js on every change
npm run build      # check types and build
npm test           # unit and integration tests
npm run test:ui    # windows, in Chromium (npx playwright install chromium)
```

To try the plugin, link the repository into a test vault:

```bash
ln -s "$(pwd)" /path/to/vault/.obsidian/plugins/iiif-plus-plus
```

## Where things are

```
src/
├── core/        no dependency on Obsidian (except http/obsidian.ts)
│   ├── iiif/         reading manifests, image and canvas geometry
│   ├── annotation/   W3C Web Annotations
│   ├── fragment/     fragments: properties, note, citation, checking
│   ├── note/         writing notes
│   ├── text/         turning remote text into safe Markdown
│   ├── transcripts/  ALTO, hOCR, text of a page with positions
│   ├── http/         the only access to the network
│   └── viewer/       external viewers
├── vault/       files, archived manifests, source and fragment notes
├── commands/    one function per command
├── ui/          windows
└── settings/
```

A few rules keep it reliable:

- **Remote text is hostile.** It reaches a note only through `core/text` and
  `core/note/frontmatter.ts`.
- **Regions have a unit.** Annotations use canvas coordinates, image addresses
  use the pixels of the real image, and the two often differ. Convert with
  `core/iiif/canvas-geometry.ts`; get the real size from `info.json`.
- **Never overwrite.** New files go through `src/vault/files.ts`.
- **Nothing fails in silence.** What cannot be done is said, with the reason.

## Tests

`test/support` contains a stand-in for Obsidian and a vault in memory, so
commands and windows are tested as a user would run them. When a real document
causes a bug, add it, shortened, to `test/fixtures/real` with its address.

To recognize a new metadata label, add it to
`src/core/note/metadata-enrichment.ts` with a test.

## Out of scope

A viewer inside Obsidian, IIIF Authentication, writing to an annotation server,
editing manifests.
