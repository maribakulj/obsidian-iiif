# IIIF++

IIIF++ brings digitized collections into [Obsidian](https://obsidian.md):
books, manuscripts, newspapers, maps, photographs, artworks, whatever a
library, museum or archive publishes with [IIIF](https://iiif.io). Give it the
address of a IIIF manifest and it writes a note about the object, lets you cut
out the passage you are studying, and keeps what is needed to find that passage
again, check it and cite it.

It is not a viewer. For deep zoom it opens the object in Mirador, Universal
Viewer, Theseus or a viewer of your own.

> **Status.** Young software. It is tested automatically against documents
> from fourteen institutions, but few people have used it for real work yet.
> Reports are welcome in the
> [issues](https://github.com/maribakulj/obsidian-iiif/issues).

## Install

In Obsidian, open *Settings → Community plugins → Browse*, search for
**IIIF++**, then install and enable it. You can also choose *Add to Obsidian* on
its page in the
[community directory](https://community.obsidian.md/plugins/iiif-plus).

To install it by hand, download `main.js`, `manifest.json` and `styles.css`
from the
[latest release](https://github.com/maribakulj/obsidian-iiif/releases/latest),
put them in `<your vault>/.obsidian/plugins/iiif-plus/`, restart Obsidian and
enable **IIIF++** under *Settings → Community plugins*. With
[BRAT](https://github.com/TfTHacker/obsidian42-brat), add the repository
`maribakulj/obsidian-iiif`.

**Coming from version 1.0.0?** The plugin changed identifier. Install it in the
new folder, copy `data.json` from `plugins/obsidian-iiif/` to keep your
settings, then remove the old folder and set your hotkeys again. Your notes
need no change.

## First steps

1. Find a document in a digital library and copy the address of its page. If the
   plugin does not find the manifest from it, look on the page for a IIIF logo or
   a “IIIF manifest” link and copy that address.
2. Open the command palette and run **IIIF++: Import manifest**.
3. In any note, tap the **crop icon** in the left bar (on a phone, in the ☰
   menu), or run **IIIF++: Insert image detail**. Choose the object and a page,
   and draw a rectangle. For a small detail, **Zoom in** and adjust it.
4. The region becomes a *fragment*: a small note with its image and its
   reference, embedded where you were writing. Embed it again wherever you need.

## From your browser

**On an iPhone or iPad**, add the
[IIIF++ shortcut](https://www.icloud.com/shortcuts/9ac6576107054b039942a098c0bbfead)
once. Then:

1. In Obsidian, open the note that will receive the image.
2. In Safari, on the page of the document, open the share menu. If you see no
   share button, touch and hold the address, then choose *Share*.
3. Choose **IIIF++**. The *Obsidian* icon next to it is another function: it
   saves the text of the page, without the image.

The window opens on the document, and often on the page you are reading. The
result goes into the open note.

<details>
<summary>Make the shortcut yourself</summary>

1. In the *Shortcuts* app, create a shortcut and turn on *Show in Share Sheet* in
   its details first: *Shortcut Input* is offered only after that. Let it receive
   *URLs* only.
2. Add the action *URL Encode*, applied to *Shortcut Input*.
3. Add the action *Open URLs* with `obsidian://iiif-plus?url=` followed by the
   *URL Encoded Text*, without a space.

</details>

**On a computer**, a bookmark with this address does the same:

```
javascript:location.href='obsidian://iiif-plus?url='+encodeURIComponent(location.href)
```

This works with the address of any IIIF manifest, and with that of a reading
page when one of these is true:

- The library is Gallica, Mandragore, Digital Bodleian, MDZ (Munich), Heidelberg,
  Cambridge, the Internet Archive, Yale or the BVMM.
- The page links its manifest, as those of Biblissima, the Vatican, e-codices and
  Stanford do.

A record of Mandragore opens with the illumination already framed, when the
record says where it is. For a library outside the first list, the plugin shows
the address and waits for you to confirm.

## Commands

| Command | What it does |
| --- | --- |
| Import manifest | Creates a note, or opens the one you already have |
| Import collection | One note per manifest, and an index. Can be stopped, then run again to complete it |
| Insert image detail | Choose a page, draw or type a region, insert it. Also an icon, and in the menu of the editor |
| Insert canvases | Insert whole pages |
| Insert transcript | Insert a text the manifest declares: ALTO, hOCR or plain text |
| Copy citation | Institution, shelfmark, title, page, address, date, rights, as far as the manifest gives them |
| Check fragment against its source | Is the page still there, with the same image? |
| Open corpus view | All your sources and fragments, as cards and tables (Obsidian 1.9.10 or later) |
| Refresh this note from the institution | Shows what changed since your copy, and which fragments are affected |
| Open in viewer, Copy viewer link | Hand over to a full viewer, at the region of a fragment |
| Export web annotations | Write the fragments and images of a note as W3C Web Annotations |
| Import web annotations | Turn annotations from a file or an address into fragments |

*Copy citation*, *Open in viewer*, *Copy viewer link* and *Check fragment* work
in the note of a source or a fragment, and also on any line that embeds one.

## What a note contains

The properties at the top come from the manifest:

```yaml
iiif_manifest: 'https://example.org/iiif/ms-42/manifest'
iiif_id: 'https://example.org/iiif/ms-42/manifest'
title: 'Livre d''heures à l''usage de Paris'
iiif_version: '3'
canvas_count: 142
provider: 'Bibliothèque d''Exemple'
homepage: 'https://example.org/ms-42'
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

### Fragments

A fragment is an ordinary note. Its properties hold the reference:

```yaml
type: iiif-fragment
fragment_id: 'urn:uuid:…'
caption: Main levée
manifest: 'https://example.org/iiif/ms-42/manifest'
canvas: 'https://example.org/iiif/ms-42/canvas/12'
canvas_label: f. 12r
selector: 'xywh=1250,800,600,900'      # position on the page, IIIF units
image_service: 'https://example.org/image/12'
image_region: '2500,1600,1200,1800'    # the same, in pixels of the image
retrieved: 2026-12-22
manifest_sha256: '9f86d081…'
source: '[[Livre d''heures]]'
```

Below them come the image and a citation, in plain Markdown: the note stays
readable offline, in another editor, or without this plugin. You can rename it,
move it and write in it. Drawing the same region again gives you the same note,
unless you typed a different caption or text: then you get a second one.

Exported annotations keep the identifier of the fragment, so a colleague who
imports the file gets the same fragments, and importing twice adds nothing. Above
20 annotations, the plugin asks first and leaves the images on their server.

### Text and image together

Many libraries publish the recognized text of printed pages with the position of
each line (ALTO, hOCR or annotations). When they do, **Insert image detail** shows it
next to the image, or below it on a small screen:

- **Click a line** and it is selected on the image. *Insert* then makes a
  fragment with its picture, its text and its reference. The search field finds
  a line whatever its accents, capitals or long s.
- **Draw a region** and its text is filled in.

Recognition makes mistakes: correct the text before inserting. For manuscripts,
type your own transcription in the same field.

### Your corrections are safe

Institutions change their data. **Refresh** compares three things: the manifest
you imported, the note as it is now, and the manifest today. It lists pages
that were removed, replaced, renamed or added, and proposes only what the
institution changed. A value you corrected yourself is kept unless you decide
otherwise. The text of the note is never touched.

## What the plugin sends and stores

- It contacts only the institutions whose addresses you give it, and the
  servers their pages and manifests point to. Nothing else: no account, no statistics.
- The image of a fragment is copied to your vault. You can turn this off in the
  settings; check that the terms of use of the institution allow it. Other
  images, and the small pictures of your documents, are loaded from the
  institution each time they are displayed, unless you ask for copies.
- **Open in viewer** gives the address of the manifest and the region to the
  website you chose in the settings. Mirador's public page cannot open a
  region, so Theseus is used for fragments.
- Manifests are archived in `IIIF/_manifests`, fragments are in
  `IIIF/Fragments`, copies of images in `IIIF/_attachments`. All three can be
  changed.

## Limits

- Images only: audio, video and 3D are ignored.
- Text can be linked to the image only page by page: a single file for a whole
  volume can be inserted as a transcript, but not searched by line.
- Objects that require a login (IIIF Authentication) are not supported.
- Regions can be cut only when the institution offers an image service that
  allows it. The plugin tells you when it does not.
- A few servers deliver whole pages but refuse regions, such as that of the Art
  Institute of Chicago. Nothing is inserted then, and the plugin says why.
- Some libraries limit the number of requests: Gallica allows five manifests a
  minute. The plugin waits up to two minutes
  when they ask, so a large collection can take a while. Beyond that it stops and
  tells you when to try again.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md).

## License

[Apache License 2.0](./LICENSE). The built plugin includes
[`@iiif/parser`](https://github.com/IIIF-Commons/parser), MIT license.
