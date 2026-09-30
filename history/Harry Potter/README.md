# Pensieve — an e-reader for Apple's enhanced Harry Potter epubs

A Lithium-style Android reader that can actually render the iBooks
Enhanced Editions: animated/interactive `.wdgt` moments, pop-over
annotations, and the books' real fonts — plus a normal bookshelf that
imports any epub.

## Install

`Pensieve.apk` (signed release build, ~4.6 MB, no book bundled).
Install it, tap **＋**, and pick epub files:

- For the iBooks Harry Potter books: first run the converter
  `python3 tools/prepare_book.py "Chamber of Secrets.epub"`, then import
  the file it emits in `HP-Library/converted/`. (The converter
  deobfuscates fonts, patches widgets for Android, and repacks.)
- Any ordinary epub imports as-is.

## Features

Scroll reading (default) or **Paged** flow (real column pagination with
finger-tracked page drags, edge-tap turns, chapter hand-offs) — switch
in the Aa panel. Lithium-calibrated typography (justified, hyphenated,
drop caps, the book's own display fonts), day/sepia/night themes, text
sizes, brightness, highlights & notes, bookmarks, full-book search,
read-aloud-ready chrome, scrubber, tabbed contents/notes/bookmarks
drawer, image viewer with pinch-zoom, widget fullscreen, library with
sort/search/remove and reading-progress badges. Positions remembered
per book in both flows.

## Repo layout

| Path | What |
|---|---|
| `Pensieve.apk` | The app (release build) |
| `bookshelf-app/` | Gradle source (Kotlin shell + WebView engine) |
| `HP-Library/` | Same engine as a website (`Pensieve-web.zip`) |
| `tools/` | Converter + verification tooling |
| `lithium-reference/` | Spec extracted from Lithium via CDP |
| `HANDOFF.md` | Full engineering history & environment gotchas — read before developing |
| `pensieve-*.png` | Verification screenshots |

Build: see HANDOFF.md "Testing recipes" (toolchain lives in
`Z Code/.build-tools/`; nothing may be installed into `$HOME`).

Not included: Apple's read-aloud narration (FairPlay-encrypted).
