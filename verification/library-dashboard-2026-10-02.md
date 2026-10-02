# Android library dashboard and cover gallery — 2 October 2026

Implemented the second navigation option: launch into Home, then tap Library to browse a centered cover with neighboring books visible. The native Android library now uses the mockup's dark background, teal resume card, colored rounded tiles, serif accents and coral navigation selection.

Home shows the most recently opened book, its saved section, real library/opened counts and other actual books. Shelves are user-created collections; their names appear dynamically on Home, in Shelves and among the gallery filters. Search, sorting, import, shelf membership, renaming, deletion and book removal remain available. The resume thumbnail expands into the gallery cover when its source is visible; other navigation fades between pages. Landscape uses a navigation rail and places book details beside the gallery. Back dismisses search before returning Home.

Reading history is stored separately in `book_recency` preferences. Only opening the reader updates it. Existing books use their checkpoint file's modification time until their first recorded open. Previously, the native “Recent” sort used chapter fraction. The new bars combine the saved section and its local fraction; they are approximate chapter-based indicators, with the actual section title shown, rather than claiming a precise whole-book percentage. No reading minutes or streaks are fabricated.

## Verification

- Offline Android build passed. The installed APK matches the local APK byte for byte: `6bb4cf9264a9494d3924f97a15e1cbc1a3ef387bdce5934aa160d95ccb80d5e5`.
- All 41 Kotlin/JVM tests passed, including seven new catalog cases. These read real temporary checkpoint files and check recency/fallback, fraction interpretation, malformed/bounded progress, status/shelf/search composition, stale shelf IDs and locale-stable ordering. These are data-policy tests, not end-to-end UI tests.
- All 37 final device assertions passed on the connected LXX522. Real taps/swipes exercise Home, first/middle cover centering, title/author search, empty results, clearing, unread filtering, sorting, opening the saved reader position, Back, activity recreation on rotation, shelf creation/membership/rename/removal and the import picker. The picker was canceled without importing. Counts describe assertions across workflows, not 37 independent end-to-end tests.
- Measured cover-center error was at most 0.5 screen pixel in the checked portrait positions and zero in landscape. Native XML snapshots are recreated for each observation and must report a successful fresh dump; rotation verification checks the actual hierarchy rotation.
- Recorded and visually inspected the resume-cover expansion. Four physical Home/Library taps completed in 170ms; after settling, Library showed its selected cover. This is a transition/lifecycle check, not a phone frame-rate benchmark.
- All five packaged and running reader assets match their source hashes. The EPUB rendering JavaScript, styling and reader margins were not changed.

Early device checks exposed incorrect initial cover sizing, a clipped landscape action, retained search visibility and repeated layout requests during weighted landscape measurement. Fixed sizing through the actual viewport's size-change callback, adapted landscape navigation/details, and collapsed search when entering Library from another page. A driver initially assumed one Ramnath book; the real library contains two. Other driver corrections enforce fresh snapshots and follow Back through the document picker's directory hierarchy. Partial logs and captures are retained in the ignored evidence directory.

## State restoration

Backed up 365 WebView storage entries and 16 metadata/progress files before installing. Restored the original chapter 17 (Aragog), exact viewport, text anchor, widget coordinate, flow, font settings, annotations and navigation history. After reopening, storage differs only in the current chapter's two checkpoint timestamps. All 16 metadata/progress files match their original bytes. Removed the temporary shelf and restored the original absence of shelf/sort-preference files; the existing default Recent sort is preserved. Rotation settings match their originals, all eight original books remain, and the app is left on Home. The new recency entry represents normal opening of the original book.

Raw backups, device driver/logs, transition recording and partial captures are ignored under `verification/sol-validation/library-dashboard-2026-10-02/`. No reboot, routine force-stop or database replacement was used. The inherited converter publication/CSS/resource-validation findings and Android Range-response issue remain unresolved. Reader orientation-margin changes remain deferred.

## Screenshots

[Home](../reference/library-dashboard-2026-10-02/home.png) · [Gallery with neighboring covers](../reference/library-dashboard-2026-10-02/gallery.png) · [Landscape](../reference/library-dashboard-2026-10-02/landscape.png)
