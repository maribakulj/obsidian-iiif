# IIIF++

IIIF++ brings digitized manuscripts, prints, maps and archives into
[Obsidian](https://obsidian.md). Give it the address of a
[IIIF](https://iiif.io) manifest and it writes a note about the object,
lets you cut out the passage you are studying, and keeps a copy of what the
institution said that day.

It is not a viewer. For deep zoom it opens the object in Mirador, Universal
Viewer, Theseus or a viewer of your own.

> **Status.** Young software. It is tested automatically against documents
> from thirteen institutions, but few people have used it for real work yet.
> Reports are welcome in the
> [issues](https://github.com/maribakulj/obsidian-iiif/issues).

## Install

IIIF++ is not in the community plugin list yet.

1. Download `main.js`, `manifest.json` and `styles.css` from the
   [latest release](https://github.com/maribakulj/obsidian-iiif/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/iiif-plus-plus/`.
3. Restart Obsidian and enable **IIIF++** under *Settings → Community plugins*.

With [BRAT](https://github.com/TfTHacker/obsidian42-brat), add the repository
`maribakulj/obsidian-iiif`.

**Coming from version 1.0.0?** The plugin changed identifier. Install it in the
new folder, copy `data.json` from `plugins/obsidian-iiif/` to keep your
settings, then remove the old folder and set your hotkeys again. Your notes
need no change.

## First steps

1. Find a manifest. Most digital libraries have a IIIF logo or a “IIIF
   manifest” link next to the object.
2. Open the command palette and run **IIIF++: Import manifest**.
3. In the note, or in any note, run **IIIF++: Insert region**, choose a page and
   draw a rectangle.

## Commands

| Command | What it does |
| --- | --- |
| Import manifest | Creates a note, or opens the one you already have |
| Import collection | One note per manifest, and an index. Can be stopped and run again |
| Insert region | Choose a page, draw or type a region, insert it |
| Insert canvases | Insert whole pages |
| Insert transcript | Insert a text the manifest declares: ALTO, hOCR or plain text |
| Refresh this note from the institution | Shows what changed since your copy |
| Open in viewer, Copy viewer link | Hand over to a full viewer |
| Export web annotations | Write the images of a note as W3C Web Annotations |
| Import web annotations | Insert annotations from a file or an address |

## What a note contains

The properties at the top come from the manifest:

```yaml
iiif_manifest: 'https://example.org/iiif/ms-42/manifest'
iiif_id: 'https://example.org/iiif/ms-42/manifest'
title: 'Livre d''heures à l''usage de Paris'
iiif_version: '3'
canvas_count: 142
provider: 'Bibliothèque d''Exemple'
rights: 'https://creativecommons.org/licenses/by/4.0/'
date: circa 1450
place: Paris
shelfmark: MS lat. 1173
imported: 2026-04-19
manifest_sha256: '9f86d081…'
manifest_copy: '[[IIIF/_manifests/Livre d''heures--9f86d081884c.json]]'
tags:
  - iiif
```

`date`, `place`, `shelfmark`, `creator`, `subject`, `language`, `material`,
`extent`, `period`, `repository` and `location` are recognized in several
languages (“Cote”, “Signatur”, “Shelfmark”). `place` is where the object was
made, `location` where it is kept.

### Your corrections are safe

Institutions change their data. **Refresh** compares three things: the manifest
you imported, the note as it is now, and the manifest today. It lists pages
that were removed, replaced, renamed or added, and proposes only what the
institution changed. A value you corrected yourself is kept unless you decide
otherwise. The text of the note is never touched.

## What the plugin sends and stores

- It contacts only the institutions whose addresses you give it, and the
  servers their manifests point to. Nothing else: no account, no statistics.
- Images in a note are loaded from the institution each time the note is
  displayed, unless a local copy was made.
- **Open in viewer** gives the address of the manifest to the website you chose
  in the settings.
- Manifests are archived in `IIIF/_manifests`. Copies of images, when you ask
  for them, go to `IIIF/_attachments`. Both folders can be changed.

## Limits

- Images only: audio, video and 3D are ignored.
- Objects that require a login (IIIF Authentication) are not supported.
- Regions can be cut only when the institution offers an image service that
  allows it. The plugin tells you when it does not.
- Some libraries limit the number of requests. The plugin waits as long as they
  ask, so a large collection can take a while.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md).

## License

[Apache License 2.0](./LICENSE). The built plugin includes
[`@iiif/parser`](https://github.com/IIIF-Commons/parser), MIT license.
