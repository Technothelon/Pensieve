# Change A — Local-only WebView requests

Date: 15 October 2026. Baseline: `729923ff05212475af69b3636174de9d5ffb9552`, local Sol `main`.

## Scope

Implemented the requested shared `LocalOnlyWeb` rule: only the exact HTTPS host `appassets.androidplatform.net` is local, case-insensitively. Nonlocal intercepted requests receive an empty `403 Blocked` response; unmatched local asset requests receive an empty 404. None of the three interceptors returns null. Reader and Settings cancel nonlocal navigations; AnnotationActivity retains its existing cancellation of all navigations. Existing `/book/` handling is unchanged.

Chapter and footnote external links now show “External links are disabled”. The existing `javascript:` early return and desktop Claude `window.open` are unchanged. The three `reader.js` copies are byte-identical. WebView settings, bridges and manifest permissions were not changed. All edits and generated evidence are inside Sol; no public repository was touched.

Changed files:

- `bookshelf-app/app/src/main/java/com/bookshelf/reader/LocalOnlyWeb.kt` (new), `ReaderActivity.kt`, `AnnotationActivity.kt`, `SettingsActivity.kt`.
- `HP-Library/reader.js`, `original-theme/reader.js`, `bookshelf-app/app/src/main/assets/engine/reader.js`.
- `bookshelf-app/app/src/test/java/com/bookshelf/reader/LocalOnlyWebTest.kt` and `verification/verify-local-only-links.cjs` (new).
- This report and `Progress-Sol.md`.

## Build and browser verification

`bash tools/build-reader.sh --offline --no-daemon testDebugUnitTest` succeeded. **72 JVM tests passed**, with zero errors, failures or skips: 50 existing tests and 22 new predicate cases. Cases cover case variations, HTTP, external/suffix hosts, path/query impersonation, null/empty values, whitespace/trailing-dot aliases and six refused schemes.

The new Playwright test runs the real reader and actual chapter/footnote links in both shells against an original two-chapter synthetic book. Its external URL uses `localhost` while the reader uses `127.0.0.1`, making the origins different. Checks cover readable/same chapter, visible disabled notice, unchanged top URL, no popup window, and working internal navigation.

- Old reader, served with `SOL_READER_REF=HEAD` before edits: **4 passed, 10 failed**. Both shells navigate the chapter away and omit the notice; footnote links open a new window. Internal navigation passes.
- New reader: **14 passed, 0 failed**. The full-suite run repeats this result.

Executed all 21 `verification/verify-*.cjs` scripts: **2,717 passed, 1 failed**. These are assertions within browser workflows and structural/data checks, not 2,718 independent end-to-end tests. A private runner compiles each unchanged test with its original module filename, redirecting only generated artifact/fixture path strings into this run's evidence directory. Production code and assertions are not rewritten. Script logs and the runner are retained for inspection.

| Script | Passed | Failed |
| --- | ---: | ---: |
| verify-annotation-data | 26 | 0 |
| verify-annotation-transfer | 197 | 0 |
| verify-app-settings | 102 | 0 |
| verify-chapter-jumps | 108 | 0 |
| verify-drawer-initial-layout | 268 | 0 |
| verify-drawer-lifecycle | 50 | 0 |
| verify-drawer-swipe-and-paged | 58 | 0 |
| verify-edited-annotation-import | 126 | 0 |
| verify-edition-profile | 432 | 0 |
| verify-highlight-rendering | 48 | 0 |
| verify-image-paragraphs | 392 | 0 |
| verify-local-only-links | 14 | 0 |
| verify-media-intent | 280 | 0 |
| verify-media-source | 62 | 0 |
| verify-muse-fixes | 124 | 1 |
| verify-muse-three-frames | 10 | 0 |
| verify-muse-timing | 96 | 0 |
| verify-selection-toolbar | 80 | 0 |
| verify-swipe-freeze-and-prefetch | 18 | 0 |
| verify-system-hardening | 64 | 0 |
| verify-widget-playback | 162 | 0 |

The sole failure is the user-identified baseline assertion: **“package identity gates enhanced HP styling consistently, independently of title and chapter markers”** in `verify-muse-fixes.cjs`. It remains unchanged. No other suite failure occurred. Both `cmp` comparisons and `git diff --check` passed.

## Phone backup and installation

Host ADB listed exactly one ready device, the Lava LXX522. The sandbox's separate ADB view initially showed no devices; the host check established the actual connection before device work. The phone was initially on the launcher; Pensieve opened to Home. Resumed its current ordinary book to record the pre-install reading position.

Before installation, pulled the installed base APK, backed up only `shared_prefs`, `files/shelves.json`, and each book's `meta.json`/`progress.json`, recorded the nine book folder names, and captured `JSON.stringify(Object.entries(localStorage))` plus the chapter, scroll offset and `ReadingLayout.capture`. Validated the tar contents, JSON, hashes and nonempty required files. No whole-book archive was made.

| Backup | Size / count | SHA-256 |
| --- | --- | --- |
| Rollback installed APK | 8,227,327 bytes | `9cd4c6dc66613687c8ab3c0644de9d00b0210c11e8d81a7eb3e6a42093e968e9` |
| Native tar | 26,112 bytes; 24 regular files | `0ee3b49e11e6535cea999681053f9de9e872a5d6d044a75a3d61bbe4e6bab0b7` |
| WebView localStorage JSON | 55,652 bytes; 427 entries | `48dfd934db408919ac843aca1e9a001f1a3ce1d335bee18a1f9d44db48d51fc6` |

The first native backup command incorrectly quoted an `exec-out` argument; tar validation rejected its short error output. Corrected the driver quoting and repeated/validated the backup **before** installation. A toolbar driver attempt also used a nonexistent control ID, then an attempt during its entrance animation missed the target. Corrected the driver to use the actual ID and wait for the animation; the final navigation checks use physical taps and recorded destinations. These were driver errors, not counted as app passes/failures.

Installed only with `adb install -r Pensieve-Reader-Test.apk`. Pulled the resulting installed APK and confirmed its SHA-256 equals the local build: **`b58ccc5cd0ff0363ba671db5e788e589ef23469cb2d508effebe777b823a5e21`**. No uninstall, data clear, reboot or force-stop was used. No rollback was needed.

## Device verification — 7 passed, 0 failed

These are the seven requested device workflows, with CDP inspection and real `adb shell input` taps/long press/swipes where required. They are separate from the browser/JVM assertion counts.

| Requested check | Result and evidence |
| --- | --- |
| 1. Ordinary and enhanced rendering; widget playback | **PASS.** Ordinary book: visible text, embedded Cinzel font loaded from its book directory, map image complete with natural width 563. Enhanced HP: edition identified, text and CrimsonText/HarryPotter publisher fonts loaded; artwork complete with natural width 863. Physically scrolled to its real widget, which starts decorative autoplay on becoming visible. Physically tapped its fullscreen control: video remained unpaused at readyState 4 and advanced from 3.552394 to 4.272317 seconds; Back closed fullscreen. Inspected screenshots of text, image and playing widget. |
| 2. External requests refused | **PASS.** Live chapter `fetch('https://example.com/')` rejected as `BLOCKED`; temporary external image fired error and was removed. CDP recorded the image response as **403 / Blocked**. Unknown local URL returned **404 with empty body**. This 403 evidence distinguishes blocking from an arbitrary remote image error; fetch rejection alone would also be compatible with CORS. |
| 3. Physical external-link tap | **PASS.** Inserted a temporary visible fixed-position anchor in the live chapter and tapped it with ADB. Notice matched exactly; document URL/chapter and scroll `(0, 84.11764526367188)` stayed unchanged. Native focus remained ReaderActivity, with no external browser launch. Removed the anchor. |
| 4. Contents and Android Back | **PASS.** Physically tapped Contents, then Map Left (chapter index 10). It loaded locally with its image. Android Back returned to chapter index 4, the same URL, scrollY and captured text anchor. |
| 5. Explain with Claude | **PASS.** Physical long press selected “Bound”; physically tapped Ask Claude. Native focus changed to the Claude app. Back returned to Pensieve. Explain itself discarded the selection; physically selected the word again and tapped Copy for explicit cleanup. Highlight count remained 0, stored highlight value remained null, selection/pending selection empty and toolbar hidden. No prompt was sent to a conversation. |
| 6. Library export sheet | **PASS.** Physically opened the ordinary book's three-dot menu and Export annotations. The real sheet displayed the correct title/count and format options. Android Back cancelled; no file was saved. AnnotationActivity's external fetch also rejected and unknown local URL returned empty 404. |
| 7. Settings colours | **PASS.** Opened Settings normally. CDP found the hidden `annotation-store.html` WebView, and `typeof AnnotationTools` was `object`. Its external fetch also rejected and unknown local URL returned empty 404. No colours were added, edited or removed. |

## Restoration

**PASS: all 427 localStorage entries match the backup byte-for-byte**, including the raw serialized JSON's SHA-256 shown above. Before restoration, only nine reading-position keys for the two opened books differed, including two newly created anchor keys. No highlight, note, bookmark, palette, shelf or unrelated preference value changed. Removed the new keys and restored changed position values through the WebView storage API. Reloaded the original reader; its initialization refreshed two position timestamps, so restored those after layout settled and repeated the complete comparison. A further final read still matched exactly.

Original and final position: the ordinary book `of-darkness-and-light-an-epic-fantasy-ad`, chapter index **4**, `text/part0003.html`, scrollX **0**, scrollY **84.11764526367188**, capture **`{"offset":0,"viewportY":16.351102828979492}`**, scroll mode. All match exactly. The updated app is left open at that passage.

**PASS: native file names and all nine book folder names match.** Of the 24 backed-up native files, 22 remain byte-identical. The only acceptable differences are:

- `shared_prefs/book_recency.xml`: recency for the opened ordinary/HP books.
- HP `progress.json`: its library summary reflects the tested chapter (index 3 rather than the previous 20). The authoritative WebView saved reading keys were restored, including its previous last chapter.

All `meta.json` files, shelves, other progress files, app settings and other shared preferences match. No user annotation data needed repair. Removed the temporary image/anchor, the owned `/data/local/tmp/pensieve-local-only-ui.xml` dump and the `tcp:9222` forward. No other files were pushed to the phone.

## Limits and deliberately unchanged findings

- This implements the specified **WebViewClient request/navigation policy**, not a demonstrated complete WebView network sandbox. Android documents callback exclusions, initial-URL-only redirect interception, and navigation callback limitations ([WebViewClient reference](https://developer.android.com/reference/android/webkit/WebViewClient)). Service workers have a separate interception controller ([AndroidX reference](https://developer.android.com/reference/androidx/webkit/ServiceWorkerControllerCompat)). WebSockets, service-worker traffic, WebRTC, renderer/system traffic and every possible navigation/protocol path were **not tested**. No settings/permissions or additional network mechanisms were changed beyond this requested scope. Local blob-backed HP video still works; the String predicate's rejection of `blob` does not mean WebView invokes the interceptor for blob URLs.
- External footnote links and both shells are browser-verified; the installed phone uses the primary engine with current chrome. Alternate chrome and physical footnote popup taps were not retested on the phone. The enhanced fixture's first playback is visibility-triggered autoplay; the physical widget tap checks fullscreen playback, not a tap-to-start poster variant.
- Native blocking was verified with fetch/image behavior and 403 evidence, not a packet capture or adversarial network-isolation audit. Predicate unit tests do not instantiate Android's response constructor; real 403/404 behavior is checked on the phone.
- The one known `verify-muse-fixes` assertion remains failing. Existing converter, Range-response and deferred margin findings were not re-audited or resolved. The pre-existing untracked bug photograph is untouched.

Private backups, raw CDP/UI evidence, screenshots, per-script logs/results and helper drivers are under ignored `verification/sol-validation/local-only-2026-10-15/` (about 25 MB). None is committed. Tracked evidence is this report and the tests; APKs/build outputs remain ignored.
