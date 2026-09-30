# Image-only illustration verification — 30 September 2026

## Confirmed defect and change

The reader's generic `body > p > img:only-child` selector ignored sibling text nodes. The old reader rendered the fixture's “Before [image] after” as three lines, with the image centered independently between the text. It similarly split an inline equation and overrode a publisher's `display:inline-block` image layout. Reproduced this with actual HTML/XHTML chapter loading and rendered geometry, in both reader shells and both reading flows.

`markIllustrationParagraphs()` now assigns `data-reader-illustration` during chapter enhancement. A qualifying paragraph has exactly one direct image element and no other content except whitespace text/CDATA and comments. Text, links, additional elements and multiple images prevent the marker. This conservative rule preserves publisher wrappers. Re-enhancement recalculates the marker, removing invalid pre-existing markers.

The block-centering rule targets `p[data-reader-illustration] > img`. It covers genuine illustrations inside nested containers as well as top-level paragraphs and remains valid as paged layout moves those paragraphs under `#reader-columns`. Images in mixed-content paragraphs retain their authored inline/inline-block behavior. The existing image aspect guard remains unchanged. The classification and styling run when existing imported chapters load; EPUB files do not need modification.

## Browser evidence

`verify-image-paragraphs.cjs` serves complete book container/OPF, HTML/XHTML chapters and a real SVG image to the reader. It checks computed display, marker state, image loading/aspect, horizontal centering and text/image line geometry. It covers generic and HP typography in both shells. Generic fixtures load initially in scroll mode; HP fixtures load initially in paged mode. Both switch to the other flow and back, verifying the actual column wrapper.

Cases: direct standalone images; whitespace/comments; nested standalone paragraphs; text before, after and around an image; inline equations; publisher inline-block styling; nested text; linked images; multiple images; extra break/span elements; stale markers; and whitespace/meaningful XHTML CDATA.

The initial run against the previous implementation failed 240 assertions. This includes expected new-marker checks as well as the actual display/geometry defects; it is not a count of 240 distinct bugs. With the fix, all 388 assertions passed. Before/after scroll screenshots and fixed paged screenshots were inspected visually.

| Script | Passed assertions |
| --- | ---: |
| `verify-image-paragraphs.cjs` | 388 |
| `verify-drawer-lifecycle.cjs` | 40 |
| `verify-widget-playback.cjs` | 114 |
| `verify-drawer-swipe-and-paged.cjs` | 58 |
| `verify-muse-fixes.cjs` | 125 |
| `verify-muse-three-frames.cjs` | 10 |
| `verify-muse-timing.cjs` | 96 |
| `verify-swipe-freeze-and-prefetch.cjs` | 18 |
| `verify-system-hardening.cjs` | 64 |
| Total | 913 |

Zero failures. These totals include repeated assertions across fixtures/flows/themes and inherited static checks, not independent end-to-end scenarios. The inherited Muse static assertion was updated to the marker selector. Offline Android `assembleDebug`, JavaScript syntax, source-copy parity and Git whitespace checks passed; all five packaged engine files match source.

## Android WebView evidence and cleanup

Device: LXX522, Android 15 / API 35, System WebView 153.0.8010.36. Updated the existing `com.bookshelf.reader.parity` APK in place and opened the existing Chamber of Secrets from the native bookshelf. Verified the running `reader.js` matches source and the original reading position survived the update.

CDP mounted a temporary HTML chapter fixture in an iframe inside the live WebView. It used the production `enhanceChapter()`, `setFlow()` and `applyFlow()` functions, real SVG images, native font rendering and actual paged columns. The active imported chapter also switched flow. Scroll → paged → scroll passed all standalone-centering, aspect, mixed-text geometry and publisher inline-layout assertions. Forty-eight device assertions passed, including setup/source identity and position restoration. Native scroll/paged screenshots were inspected visually.

This verifies layout in Android's real WebView; it does not exercise fresh EPUB import through the file picker. The fixture was temporary and did not alter imported book content.

Removed the fixture and restored the original settings/storage through the WebView storage API. Verified exact original state: chapter 8, scrollY `3092.352783203125`, text anchor offset `1745` at viewportY `39.283084869384766`, Howler widget y `1225.5146484375`, progress fraction `0.07270137024105149`, scroll flow and empty jump-history stack. Synchronized native progress and removed the ADB debug-port forward and UI dump. The updated app remains installed at the original reading position.

Raw generated fixtures, before/after screenshots, browser results and phone evidence/backups are ignored under `verification/sol-validation/image-paragraphs/`. Other regression/build logs use the `images` suffix under `verification/sol-validation/`.
