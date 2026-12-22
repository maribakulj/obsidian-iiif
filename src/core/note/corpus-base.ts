/**
 * View of the corpus for Bases, the database feature built into Obsidian
 * since 1.9.10. The file is ordinary text the user is free to change.
 */
export const CORPUS_BASE = `properties:
  note.canvas_label:
    displayName: Page
  note.shelfmark:
    displayName: Shelfmark
  note.source:
    displayName: Source
  note.upstream_status:
    displayName: Source today
  note.canvas_count:
    displayName: Pages
views:
  - type: cards
    name: Fragments
    filters:
      and:
        - 'type == "iiif-fragment"'
    order:
      - file.name
      - note.canvas_label
      - note.shelfmark
    image: note.image
    imageFit: contain
    imageAspectRatio: 0.75
    cardSize: 220
  - type: table
    name: Fragment list
    filters:
      and:
        - 'type == "iiif-fragment"'
    order:
      - file.name
      - note.source
      - note.canvas_label
      - note.transcription
      - note.retrieved
    sort:
      - property: note.source
        direction: ASC
  - type: table
    name: Sources
    filters:
      and:
        - '!iiif_manifest.isEmpty()'
    order:
      - file.name
      - note.provider
      - note.shelfmark
      - note.date
      - note.place
      - note.canvas_count
  - type: table
    name: To check
    filters:
      and:
        - 'type == "iiif-fragment"'
        - '!upstream_status.isEmpty()'
        - 'upstream_status != "unchanged"'
    order:
      - file.name
      - note.source
      - note.canvas_label
      - note.upstream_status
`;
