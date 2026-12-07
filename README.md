# Pensieve

A vibecoded Android EPUB reader inspired from Lithium. Pensieve combines a native Kotlin library with a WebView reading engine. Has most features from Lithium, and I will continue to increase robustness. I will also add features, but this exists in case someone wants to build something of their own off this base. Also supports media playback, javascript widgets and pop up texts, so this is an Android reader, in which you could read Harry Potter - Enhanced Editions. Those EPUBs are not provided.

<img src="Logo.png" alt="Pensieve logo" width="96" />

## Features

- Paged and scrolling reading; font, size, margin, brightness and reading-colour controls.
- Contents, search, bookmarks, saved reading positions and return navigation.
- Highlights, notes and underlines, with configurable annotation colours and colour replacement.
- Annotation export to standard Markdown, Obsidian Markdown, HTML and Pensieve JSON.
- Import of Pensieve exports and supported external HTML annotations, with quotation matching and review of ambiguous or unplaced passages.
- Home dashboard, shelves, filtering, sorting, cover browsing and an adaptive library grid.
- Support code for locally prepared interactive EPUBs. No books or publisher resources are supplied.

This is the development repository, not a finished release. It holds the app's full history, including the progress notes from the AI coding sessions that built it. Building needs the local toolchain described under "Build and checks" below; a setup that builds on any machine is not done yet.

## Storage and transfers

Imported book content is unpacked into the application's private storage. The external EPUB is not needed for later reading. Reading settings, positions and annotations are stored locally; there is no automatic phone/tablet synchronization.

## Licence and content

Pensieve's original application code and project artwork are released under [MIT](LICENSE). Bundled fonts, the offline dictionary and dependencies keep their own licences; see [third-party notices](THIRD-PARTY-NOTICES.md).

This repository contains no commercial EPUBs, extracted chapters, book covers, publisher videos or publisher-specific fonts. Compatibility names in code identify resource formats; they do not supply those resources. Import books and resources that you are entitled to use.

## Development notes (Sol)

This is the working copy for the next development stage, created on 30 September 2026 from the latest files in `Harry Potter - Hermes/Muse`. The goal is a personal Android EPUB reader for ordinary books and the supplied interactive Harry Potter Enhanced Editions.

The reader and converter were copied without behavior changes. Build, browser-test and benchmark paths were adjusted for this directory. Previous project folders are preserved. Inherited progress notes describe earlier sessions; their folder restrictions and test results are historical context.

### Where to work

- `HP-Library/`: primary web reader engine (`reader.js`, `reading-layout.js`, `reader.html`, `reader.css`, `reader-ui.js`), fonts, browser bookshelf and an inherited enhanced-book fixture.
- `bookshelf-app/`: native Kotlin Android app, EPUB import, bookshelf, metadata revisions, covers, WebView host and JVM tests.
- `original-theme/`: alternate shell. Preserve reader logic parity with `HP-Library/`; shell HTML/CSS intentionally differ.
- `tools/prepare_book.py` and `tools/book-fonts/`: enhanced-EPUB preparation pipeline. The Enhanced Edition's two display fonts stay on disk only, out of Git. Book conversion stays separate from the app's import/render responsibilities.
- `verification/`: Muse's six existing checks, now using fixtures inside Sol. `verification/books/` contains ordinary, layout and RTL fixtures.
- `samples/epubs/`: pristine Enhanced Editions 1–2 and four ordinary source books. `samples/converted/` contains the latest existing Chamber of Secrets conversion from Hermes/Trial.
- `Benchmarks/` and `Bugs/`: copied device evidence, probes and reported-issue images. These are historical, not fresh validation.
- `reference/design-iterations/`: earlier UI designs. `Logo.png` is the inherited app logo.
- `Manual-Check.md` and `READING-UI-SPEC.md`: inherited requirements. Read them alongside the later decisions in the progress logs.

### Project history

1. **Harry Potter** established the native bookshelf, EPUB conversion, enhanced widgets and the web reading engine. Start with `history/Harry Potter/HANDOFF.md`.
2. **Astra** added reading-layout comparisons, covers and interface work. Its README, specifications and device reports are under `history/Astra/`.
3. **Harry Potter - Hermes** developed the current interface, selection, search and operation-owned chapter navigation. Its detailed `Progress.md` and `Manual-Check.md` are under `history/Harry Potter - Hermes/`.
4. **Muse** continued through Round 66: interruptible navigation, three reusable chapter frames, checkpoint restoration, background indexing, search chunking, cache revisions, media MIME handling, enhanced-book preparation and widget/drawer fixes. `Progress-Muse.md` is preserved in full. The original Muse README is under `history/Muse/`.
5. **Sol** begins with the filesystem snapshot of Muse, including its uncommitted files. `Progress-Sol.md` records this handoff and current validation.

The source repository's HEAD was `e318c3f9e0676fc5fd9dd6248f5efabf73d4f441`. `COPY-MANIFEST.json` records every copied file's source and SHA-256, relocation changes, omissions and shared dependencies. This is a copy of the working files, not a restoration from that commit.

### Build and checks

Run from `/home/technothelon/AI Agents/Z Code/Sol`:

```sh
bash tools/build-reader.sh --offline --no-daemon
node verification/verify-muse-fixes.cjs
node verification/verify-muse-timing.cjs
node verification/verify-muse-three-frames.cjs
node verification/verify-swipe-freeze-and-prefetch.cjs
node verification/verify-drawer-swipe-and-paged.cjs
node verification/verify-system-hardening.cjs
node verification/verify-widget-playback.cjs
```

The build copies the five primary engine files into Android assets, then writes `Pensieve-Reader-Test.apk`. `build-reader-muse.sh` remains as a compatibility wrapper. The debug package remains `com.bookshelf.reader.parity`; installing it updates that existing test app. No device installation was performed during this handoff.

The JDK, Android SDK, Gradle 8.9 and debug keystore are shared from `../.build-tools`. Sol has its own build cache, seeded with Muse's dependency artifacts for offline builds. Browser checks use the existing host Node/Playwright/Chromium installation; its paths remain in the inherited harnesses. The source and reading fixtures no longer depend on Muse or Hermes paths.

For a browser preview:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory '/home/technothelon/AI Agents/Z Code/Sol'
```

Open `http://127.0.0.1:8765/HP-Library/` for the inherited bookshelf, or `http://127.0.0.1:8765/HP-Library/reader.html?book=maleficent&root=../verification/books/` for an ordinary test book.

For EPUB preparation, use a separate output directory when evaluating changes; the inherited converter replaces an existing title-derived output:

```sh
python3 tools/prepare_book.py 'samples/epubs/Harry Potter and the Sorcerers Stone (Enhanced Edition) (J. K. Rowling).epub' 'verification/converter-trial' 'tools/book-fonts'
```

Earlier logs contain useful test evidence but do not prove every behavior is correct today. New reader work should reproduce the relevant behavior. Phone helpers are manual tools inherited from older sessions; check their package, device and output assumptions before using them.

### Git

Sol has an independent local Git repository on `main`, with the copied source, tests, documentation and design assets committed as the initial baseline. It uses the same repository-local author identity as Hermes. EPUBs, APKs, unpacked books, build caches, generated validation output and workstation settings remain on disk but are ignored by Git. It is published at https://github.com/Technothelon/Pensieve. On 7 December 2026 screenshots, photos, mock-up images and the Enhanced Edition's display fonts were removed from the whole history; `COMMIT-ID-MAP.txt` lists the commit IDs from before then.
