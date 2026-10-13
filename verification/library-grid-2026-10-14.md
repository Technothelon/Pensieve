# Library grid — 14 October 2026

Added a native **Covers / Grid** switch beside sorting. Existing installations default to Covers; the selected view is remembered. The user chose direct opening: tapping a grid tile opens that book in the existing reader. Each tile also has its own three-dot menu and long-press actions, including annotation import/export and shelf membership.

Grid tiles show an uncropped cover, two-line title, author, saved section and the existing chapter-based progress bar. The column count adapts to available width and system text size, from one column in narrow/large-text layouts up to six. The connected phone used two columns in portrait, four in landscape, and four in the wider test window. Cover height is bounded by the viewport so landscape still exposes titles and controls. Covers retain their aspect ratio with `FIT_CENTER`; missing covers use the existing placeholder.

## Implementation

`MainActivity` uses a vertical `RecyclerView` with `GridLayoutManager` and a compact book adapter. It shares `LibraryCatalog.select`, the asynchronous cover decoder/cache, the existing reader-opening method and `LibraryDialog` actions with the cover carousel. Search, sort and status/shelf filters operate on the same `shown` list. The cover stage is hidden in grid mode, including its separate details/actions. The home dashboard remains.

Layout choice is stored in the existing `shelf` preferences as `library_view`. Rotation saves the visible book ID and row offset; changing the column count clears the obsolete pixel offset. Switching back to Covers targets the browsed grid row, while switching to Grid targets the selected cover. Resume-cover expansion runs in Covers mode; Grid uses the page transition. New vector icons and stable view IDs support the controls and device checks. No reader engine, EPUB/converter code or reading-margin settings changed.

## Verification

- Offline Android build and all **50 JVM tests passed**. Existing catalog tests validate the shared sorting/filtering/progress policy; no cosmetic formula tests were added.
- **23 core device assertions passed**: view switching, composed author/status filters, title/author sorting, empty-result recovery, correct book-menu/export target, one-tap reader opening, returning with search/grid intact, unchanged original recency, vertical scrolling, rotation with a browsed book retained, and mode persistence across a verified background process restart.
- **Six shelf/display assertions passed**: create a temporary shelf, add the correct fixture through a grid menu, open that shelf in Grid, render at least four columns in a wider window, retain controls with 130% system text, and return to the original phone layout.
- Five initial inspection observations checked the existing default, visible tiles/columns, selected switch state and recreation. Visual review exposed oversized landscape covers; the final build bounds thumbnail height, and the resulting landscape text/actions were inspected.
- Used the actual Lava LXX522 / Android 15 UI with physical taps, typing, swipes and Back, plus CDP inspection of the opened reader/export sheet. Three disposable prepared books provided a long title, portrait/wide covers and a missing cover. Tests seeded those fixtures explicitly. These counts are assertions within integrated workflows, not independent end-to-end scenarios.
- The wider window was a reversible `1440×2160` size override on the phone, retaining its original density; it is **not** a Mi Pad 6 hardware test. Visually inspected portrait, landscape, wider-window, larger-text and wide/missing-cover captures.
- All **14 packaged engine assets match source and bundled copies**. The installed APK matches the final build. Whitespace checks passed.

Two driver assertions needed correction: a recency comparison included XML whitespace, and a helper named `inspect.py` shadowed Python's standard module and reran an initial-default assertion after Grid had been selected. Corrected the comparison to named preference values, renamed the helper and resumed the remaining checks. A continuation variable also collided with a wildcard import and was renamed. Raw failures/corrections remain in the ignored evidence; no production fix was needed for these driver errors.

## Restoration and deliverable

Eight final restoration/build checks passed. Fresh backups protected all **409** original WebView values, **1,333** original book files and original native preferences/shelves. Verified WebView values after cold reopening and book files by hash. Removed the three disposable books and temporary shelf. Restored the original size, **272 dpi override**, 115% text and rotation settings exactly. Pensieve is left in **Grid**, showing the nine original books; this new view preference is the intentional retained setting. Original sorting and all other prior preference values remain preserved. No force-stop or reboot was used.

Installed APK SHA-256: `9cd4c6dc66613687c8ab3c0644de9d00b0210c11e8d81a7eb3e6a42093e968e9`.

Private backups, fixture helpers, logs and screenshots are ignored under `verification/sol-validation/library-grid-2026-10-14/`. The real-library preview is `phone/final-real-library-grid.png`; portrait/landscape/wider-window captures remain there for inspection. Converter, Android Range-response and deferred reader orientation-margin findings remain outside this change.
