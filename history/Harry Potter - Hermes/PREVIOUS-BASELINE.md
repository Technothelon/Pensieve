# Reader parity work — 9 September 2026

This is a substantially improved reading baseline, not a certification that every Lithium feature or every EPUB is identical. The existing library UI is retained. The source to maintain is `HP-Library/`; `tools/build-reader.sh` copies the reader engine into Android assets and builds `Pensieve-Reader-Test.apk`.

## Reference and method

The supplied Lithium 0.24.6.1 APK was unpacked and decompiled under `lithium-analysis/`. JADX recovered the source with 11 method decompilation errors recorded in its log. Its readable EPUB renderer and Android source established the default font, margins, line spacing, column geometry, flow behavior, font options, and source-character page estimate. The implementation is independent; Lithium application code is not packaged. Distributed font licenses are included alongside the fonts.

`verification/parity.cjs` runs the extracted reference renderer and the new renderer in the same Chromium engine at 412×732 and 800×1100. It compares Frankenstein chapter 7, Abundance chapter 6, and Atomic Bomb chapter 9: six substantial chapter/viewport combinations. Paragraph geometry and page counts agree. All twelve first/last-page screenshot pairs are pixel-identical in `verification/pixel-comparison.json`. These are controlled renderer comparisons, not claims of full Android UI screenshot parity.

## Changes

- Publisher typography retained, Lithium fallback font and geometry reproduced, additional licensed font choices, original/start/justified alignment, paged/scroll/automatic flow, fixed-layout viewport fitting.
- Text anchors preserve location through font, margin, flow and window changes. Last-page measurement no longer clamps the page position. Swipe tracking, chapter handoff and prefetched-frame progress were repaired.
- Nested contents and fragments, cross-file footnotes, exact full-book search, distinct paged bookmarks and multi-paragraph highlights. Same-chapter bookmarks restore their text anchor; night highlights retain readable contrast.
- EPUB parsing accepts XML namespaces and ordinary quote variations, preserves language and manifest paths, guards extraction paths and handles duplicate titles. Cover metadata references authored assets rather than overwriting them.
- Enhanced JavaScript widgets remain supported. Media colors are preserved in night mode, and fullscreen closing returns to the correct widget.
- Android Back closes reader overlays or returns to the library rather than traversing iframe history. Native video fullscreen and byte-range file responses were added.

## Verification

- `verification/journeys.json`: 13 browser checks including all 98 supplied ordinary spine documents, location persistence, search, highlights, fonts, chapter boundaries and adversarial EPUB structure.
- `verification/edge-tests.json`: cancellation, selection, night media colors, resize anchors, RTL positioning and publisher direct-child CSS across flow changes.
- `verification/review-regressions.cjs`: real RTL and Gutenberg chapter touch drags, same-chapter bookmark navigation, and night highlight contrast.
- `verification/widgets.json`: all 21 enhanced widget instances loaded; all 12 video-bearing instances advanced in Chromium.
- `verification/phone-journeys.json`: physical swipes, volume keys, display controls, Android keyboard search and chapter-boundary turns passed on the connected phone.
- `verification/phone-media.json`: native video advances and seeks; byte ranges, widget fullscreen, native video fullscreen, Back, offscreen pause and background/foreground playback were verified. Android media uses lazy blob loading because direct WebView URL loading failed on this phone. Activated files are buffered in memory until the chapter document unloads; large media needs further memory/performance work.
- Native DocumentsUI imported `Reader-Verification.epub` successfully, with title `Reader & Verification` and author `Pensieve Tests`.

## Installation and file safety

The installed debug app is **Pensieve Reader Test**, package `com.bookshelf.reader.parity`. It has separate private storage from the existing Pensieve and Lithium apps. Their data was not cleared or replaced. Only synthetic test EPUBs were added to the phone's Downloads test folder; test copies of supplied books reside in the separate app's private storage. The pre-change source archive is `verification/pre-parity-source.tar.gz`. The original `Pensieve.apk` is unchanged.

Build with `tools/build-reader.sh`. The script uses the restored toolchain in the workspace's `.build-tools` directory and writes the new APK separately.

## Remaining limits

The reader controls retain Pensieve's visual styling; native Lithium menu/chrome appearance is not an exact clone. Reading geometry parity has been demonstrated for the stated sample, not every EPUB. Vertical writing, complex RTL mixed layouts, unusual fixed-layout publications, DRM and arbitrary scripts depending on an unchanged body-child DOM have not been certified. Paged mode uses a content wrapper; ordinary publisher direct-child CSS is adapted, but scripts introspecting the exact original DOM may need separate compatibility work. Library redesign is intentionally deferred.
