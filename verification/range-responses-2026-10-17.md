# Change #5 — Serve byte ranges the way WebView reads them

Date: 17 October 2026. Baseline: `e6d6266` on local Sol `main`.

## Status and scope

**PASS for the range fix and all requested device checks.** The full regression run retains exactly the three documented baseline failures. No new regression was found. The updated APK is installed; Pensieve is backgrounded at the original reading position.

The old handler positioned the file at the requested start and advertised only the range length through `available()`. WebView then validated and skipped the same Range again. The phone reproduced all five nonzero-start failures before installation.

`ByteRanges.kt` extracts the parser without changing its regex, suffix handling, clamping or rejection semantics. Its bounded prefix stream starts at the supplied input's current position (byte zero for the handler) and ends at the requested inclusive end. `available()`, both read methods and `skip()` respect that boundary. WebView can then size, skip and read the stream once. `ReaderActivity.kt` changes only the Range branch: unchanged 206 headers, an unchanged 416 response for a rejected span, and the prefix body.

Unchanged: the entire 200 path, MIME handling, path resolution, all engine/JS files, the whole-file media/blob workaround, WebView settings, bridges, network policy and permissions. `Progress-CC.md` and sibling projects were not edited.

## Phone and backups

- Exactly one ready device: Lava LXX522 (`<test-phone-serial>`). Pensieve was in the foreground; Android's detailed power report showed 1,010,779 ms since the last user activity before continuing. Earlier attempts stopped for USB Settings in the foreground and then insufficient idle time.
- Current WebView: **com.google.android.webview 154.0.8037.107**, from `dumpsys webviewupdate`.
- Before opening test chapters: kept the installed rollback APK, a validated/extracted 24-file native metadata tar, the nine book folder names, all **431** WebView storage entries, and the original book/chapter/scroll/text anchor. Every required backup file was nonempty.
- Native tar captured only preferences, shelves, and individual existing `meta.json`/`progress.json` files. No full-book archive.
- Rollback APK SHA-256: `9590f2062d89c3647a0ce8c86eb98b551f03290036d6d33f18f3336b99faca54`.
- WebView backup raw JSON SHA-256: `10fabe48f8e6afe2352f7bd678d402b31813445aed744400f30a7013adb077a6`.
- Installation used **`adb install -r Pensieve-Reader-Test.apk`** only. Pulled installed APK matches the build: `d6a4300151d201af297824b114b969269700e3ab2da2cc8c4741227d21f8a74f`.
- No uninstall, data clear, force-stop or reboot. No crash or WebView “process is bad” condition occurred.

## Before/after fetch matrix

Opened *Harry Potter and the Sorcerer's Stone* through the **Library grid** on both builds. Same file: `OPS/assets/widgets/B1C10M3.troll.v4.wdgt/videos/B1C10M3.troll/troll.mp4`, **N = 969,968 bytes**. Each run fetched an uncached whole-file reference first, compared every successful valid response byte-for-byte against its slice, and saved status/headers/length/hash/error.

Whole-file SHA-256 before and after: `8c442a0d42501aed342a0c7a95119a5a29a786afbebcddbec2dd031eb4643e03`.

| Range | Before | After | After Content-Range | After Content-Length as exposed |
| --- | --- | --- | --- | --- |
| (none) | 200; 969,968 B | 200; 969,968 B | — | 969968, 969968 |
| bytes=0-7 | 206; 8 B exact | 206; 8 B exact | bytes 0-7/969968 | 8, 8 |
| bytes=8-15 | Fetch error; no response/body exposed | 206; 8 B exact | bytes 8-15/969968 | 8, 8 |
| bytes=1000-1999 | Fetch error; no response/body exposed | 206; 1,000 B exact | bytes 1000-1999/969968 | 1000, 1000 |
| bytes=969868- | Fetch error; no response/body exposed | 206; 100 B exact | bytes 969868-969967/969968 | 100, 100 |
| bytes=-500 | 206; 500 B exact | 206; 500 B exact | bytes 969468-969967/969968 | 500, 500 |
| bytes=0- | 206; 969,968 B exact | 206; 969,968 B exact | bytes 0-969967/969968 | 969968, 969968 |
| bytes=969967-969967 | Fetch error; no response/body exposed | 206; 1 B exact | bytes 969967-969967/969968 | 1, 1 |
| bytes=484984-550519 | Fetch error; no response/body exposed | 206; 65,536 B exact | bytes 484984-550519/969968 | 65536, 65536 |
| bytes=969968- | Fetch error; no response/body exposed | Fetch error; no response/body exposed | — | — |
| bytes=20-10 | Fetch error; no response/body exposed | Fetch error; no response/body exposed | — | — |

All successful pre-fix range bodies were exact too; their raw headers are in `matrix-before.json`. Every fetch error above is `TypeError: Failed to fetch`: response status/headers/body are unavailable to JavaScript. Both invalid ranges are acceptable network rejections on both builds; no wrong bytes or app crash. The app's 416 response is not directly visible through those rejected fetches.

**PASS: 11/11 post-fix matrix rows** (one unchanged 200, eight exact 206 responses, two safe rejections). The old-build gate matched the required pattern: three successful zero-start/suffix cases, five failing nonzero-start cases.

## Isolated direct-video probe

A temporary hidden same-origin `about:blank` iframe loaded before insertion of its own `video muted preload="metadata"`. This avoids the reader's media hooks. The probe waited at most 10 s for metadata, then at most 10 s for seek/readiness, and removed its video/iframe afterwards. CDP socket timeout was longer than the event waits.

| Measurement | Before | After |
| --- | --- | --- |
| Metadata | Timed out after 10.021 s | Loaded in 54.5 ms |
| Duration | Not available | 4 s |
| Seek target / final time | Could not seek / 0 s | 2.4 / 2.4 s |
| Seek elapsed | Not reached | 314.3 ms |
| readyState / MediaError | 0 / none | 4 / none |
| Result | FAIL on baseline | **PASS** |

**Conclusive for this file and WebView.** The old network trace repeatedly requests `bytes=950272-` and receives `net::ERR_FAILED`. On the new build, the 2.4 s target was outside the pre-seek buffered intervals (0–0.27 s and 3.918–4 s), and reached readyState 4 in 314.3 ms. Total new probe time: 369.0 ms. This is not the “already buffered on both builds” case.

## Device regressions

| Check | Result and evidence |
| --- | --- |
| Sorcerer's Stone widget playback | **PASS.** Real Contents taps opened “The Letters from No One”; scrolled its widget into view. The iframe video advanced 2.228140 → 4.252869 s across two seconds, unpaused/readyState 4, still using the existing blob source. Screenshot `07-widget.png`. |
| Ordinary book text, images and fonts | **PASS.** *Of Darkness and Light* retained its current sans-serif text rendering; Cinzel/Alegreya font faces loaded. Chapter image `00016.jpeg` decoded at 400×385, map `00014.jpeg` at 563×751. Screenshots `09-ordinary-original.png`, `10-ordinary-chapter.png`, `11-ordinary-map.png` inspected visually. Unused book font faces were not forced to load. |
| Contents plus Android Back | **PASS.** Physical Contents jumps from original chapter index 13, scrollY 13447.05859375, to chapter 12 and map chapter 10; Android Back returned exactly to chapter 13, the same scroll coordinates and anchor (offset 12057, viewportY 10.744484901428223) both times. HP Contents/Back also returned to its departure position. |

**Device count: 15 PASS / 0 FAIL**: 11 matrix rows, one direct-video probe, three regression workflows. Baseline failure observations and test-driver corrections are not counted as new-build failures.

## Build and regression tests

- `bash tools/build-reader.sh --offline --no-daemon testDebugUnitTest`: **BUILD SUCCESSFUL; 122 JVM tests, 0 failures/errors** (91 existing + 31 new).
- New tests: 15 parser cases; eight stream/old-bug cases using real 70,000-byte patterned files; eight parameterized WebView-contract cases. The old positioned/short-available stream is explicitly rejected by the WebView model for `bytes=1000-1999`.
- Every `verification/verify-*.cjs` script ran: **24 scripts, 2,877 PASS / 3 FAIL**, exactly the baseline. Two failures in `verify-local-only-links.cjs` admit unactivated headless Chromium popups; one in `verify-muse-fixes.cjs` is the stale enhanced-edition source assertion. No additional failure or timeout.
- The runner preserved each script's original module filename and assertions, redirecting only generated fixture/evidence paths beneath this task's ignored directory.
- All engine files are unchanged against baseline. The three `reader.js` copies compare byte-identical. `git diff --check` passes.

Test-driver corrections, excluded from results: an 8 s CDP socket timeout was too short for the 10 s media wait; the fixture now explicitly waits for iframe load; the first native launch used an abbreviated class instead of `com.bookshelf.reader.MainActivity`; one test selector had a quoting error; a looping widget crossed its loop boundary in the first two-second sample and was rechecked away from that boundary. The first Kotlin test compile exposed the internal Span type through a public test constructor; marking that test class internal resolved it before the successful full JVM run. No production workaround was added for any driver issue.

## Restoration and cleanup

- **All 431 localStorage entries match the backup byte-for-byte**, including the raw JSON hash `10fabe48f8e6afe2352f7bd678d402b31813445aed744400f30a7013adb077a6`. Only reading-position keys changed during testing; no highlight, note, bookmark, colour, shelf or settings value changed.
- Reset test-only in-memory reading-speed burst counters and restored the backed-up live reading-speed value. Reopened the original book, restored all values/removed new keys, reloaded, and verified the exact position. Reapplied saved storage values after reload. A delayed checkpoint updated the original chapter's `anchorT` after Home; that timestamp was also restored while backgrounded and the complete storage comparison rerun successfully.
- Final book: *Of Darkness and Light*, chapter index **13**, `text/part0008_split_001.html`; scrollX **0**, scrollY **13447.05859375**, text anchor **12057**, viewportY **10.744484901428223** — identical to the backup.
- Both opened books' `progress.json` changed during navigation and were written back from the native backup via `exec-in`. Verified each via a **local readback file**, with exact bytes and original ownership/mode (10328:20328, 0600). An immediate readback briefly returned empty before `exec-in` completed; bounded retries verified the completed files, never piping ADB directly to `cmp`.
- **23/24 native files byte-identical.** Only `shared_prefs/book_recency.xml` differs, solely the opened books' timestamps. Its book key set and recency **order are unchanged**. No shared preferences were overwritten.
- Native filename set and all **nine book folders identical**.
- Removed the temporary media iframes, task-owned `/data/local/tmp/pensieve-range-ui.xml`, and `tcp:9222` forwarding. No pushed test files remain. Pensieve remains **backgrounded at the original position**, with the new APK installed. Rollback was unnecessary.

## Not changed / not tested

- WebView exposes duplicated Content-Length values (for example `8, 8`) before and after; headers were deliberately left unchanged.
- The reader's whole-file/blob media workaround is retained. Successful direct seeking here is evidence for a later decision, not its removal.
- No other WebView versions, tablet hardware, alternate reader shell on-device, audio codecs, large (>2 GB) resources or multipart ranges were device-tested. The existing full browser suites still cover both shells.
- Other previously logged security, converter, navigation, shelves and fullscreen issues remain outside this isolated change.

Private evidence/backups: `verification/sol-validation/range-2026-10-17/` (Git-ignored; not committed).
