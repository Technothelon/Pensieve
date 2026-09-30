# Astra reader — 10 September 2026

The current source and build are here. `Pensieve-Reader-Test.apk` updates the separate **Pensieve Reader Test** app (`com.bookshelf.reader.parity`). Existing book data and annotations are retained; the original Pensieve and Lithium apps are untouched.

## Reading interface

The design is specified in `READING-UI-SPEC.md`. The implementation replaces the brown/gold reading chrome with coordinated day, paper and night surfaces. It provides a compact Text/Page appearance sheet, discrete spacing and margin choices, direct Contents/Bookmark/Notes actions, a themed search panel, highlight list, note editor and footnote cards. Brightness is the only settings slider; the reading progress scrubber remains separate.

Theme buttons now apply and persist their changes, including newly loaded chapters. The highlight toolbar offers a one-tap Highlight action using the last chosen color. Explicit color changes become the default for later highlights and notes, including after restart. Selecting text alone does not create a highlight.

Contents/Highlights had an old missing-variable failure; it is repaired. Highlights without notes now appear in the list. Bookmark state is visible in the bottom controls. Keyboard interaction with form controls no longer also turns the reading page.

## Covers

Cover discovery handles EPUB3 cover-image metadata, EPUB2 legacy cover IDs, guide cover documents, SVG image wrappers, escaped paths and explicit cover filenames. Existing imports repair themselves when the library opens. Only app-owned cover metadata is updated; authored cover images are not replaced. Android storage aliases are normalized before saving relative paths. Async thumbnail callbacks are tied to the correct book, and cover artwork is fitted rather than cropped.

The connected phone verified cover paths for Frankenstein, Abundance, The Making of the Atomic Bomb, the enhanced Harry Potter book, and the newly imported Maleficent Seven test copy.

## The Prologue alignment

The supplied EPUB deliberately uses `.chapter-head-right { text-align: right; }`. Its Prologue was compared with the renderer extracted from the supplied Lithium APK. Both right-align the heading; the chapter geometry and page counts agree at 412×732 and 800×1100. Original alignment therefore retains that authored layout. This comparison does not certify every possible EPUB layout.

## Verification

- Six JVM cover tests pass, including EPUB2/3, SVG wrapper references, escaped paths, traversal rejection and Android-style storage aliases. Reports: `bookshelf-app/app/build/reports/tests/testDebugUnitTest/`.
- Seven browser UI checks pass, covering theme buttons and persistence, all appearance controls, remembered highlights, panel dismissal, highlight listing and bookmark state. Screenshots and results: `verification/ui/`.
- Thirteen reader journeys and six edge checks pass. All 155 spine documents across the four ordinary test books open, including all 57 sections of Maleficent Seven.
- Eight chapter/viewport rendering comparisons pass. All sixteen first/last-page screenshot pairs match the extracted Lithium renderer pixel for pixel in the controlled browser comparison (`verification/pixel-comparison.json`).
- Phone checks cover real long-press selection, explicit color choice, one-tap highlighting after app restart, theme changes, the Highlights panel, and Android Back (`verification/phone-redesign.json`).
- Enhanced video playback, seeking, byte ranges, widget fullscreen/Back and offscreen pause are checked in `verification/phone-media.json`.

## Maintaining this build

Edit the engine in `HP-Library/`, especially `reader.js`, `reading-layout.js`, `reader.html`, `reader.css` and `reader-ui.js`. Android source is in `bookshelf-app/`. Run `tools/build-reader.sh`; it synchronizes those engine files into Android assets and writes the APK here. The shared SDK/JDK/Gradle binaries are read from `../.build-tools`; this project's build caches and logs stay under `.build-cache/` and `logs/`.

The older project directories are retained as the previous baseline. New work belongs here. Library visual styling is otherwise retained. The existing native media workaround still buffers activated files, so very large media remains a memory-use limitation. Complex vertical writing, unusual scripted DOM assumptions and universal EPUB compatibility remain outside the verified sample.
