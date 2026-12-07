# Change #2 — External links on genuine taps

Date: 15 October 2026. Baseline: `35defe1` on local Sol `main`.

## Status

**Requested implementation is installed, but validation is not fully passing.** Physical HTTPS/mailto taps work, and all three unactivated script probes launch no external app. One device usability check fails: direct scripted chapter navigation commits a blocked external document and blanks the chapter until the reader is reloaded. The desktop headless browser also admits unactivated scripted popups, producing two failing browser assertions. These failures are retained and reported, not hidden or worked around with a different design.

Final data restoration passes. The updated app remains installed, readable and open at the exact pre-test passage. No script probe launched an external app, so the specified immediate-rollback condition did not occur.

## Scope and changed files

- `HP-Library/reader.js`, `original-theme/reader.js`, `bookshelf-app/app/src/main/assets/engine/reader.js`: chapter and footnote external HTTP, HTTPS and mailto links synchronously call `window.open(url.href, "_blank")`; unsupported schemes retain the disabled hint. Chapter taps still prevent default navigation. Both external branches execute before any `await`, including the async footnote route/click wrapper. Internal link paths, the existing `javascript:` early return and Claude fallback are unchanged.
- `bookshelf-app/app/src/main/java/com/bookshelf/reader/LocalOnlyWeb.kt`: added a String/Boolean-only `shouldOpenExternally` predicate, requiring a gesture, a nonlocal URL and one of the three supported schemes, case-insensitively.
- `bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`: local URLs continue internally. Eligible nonlocal navigation starts an ACTION_VIEW Intent with FLAG_ACTIVITY_NEW_TASK, catching ActivityNotFoundException with “No app can open this link”. All nonlocal navigation returns true to cancel WebView navigation.
- `bookshelf-app/app/src/test/java/com/bookshelf/reader/LocalOnlyWebTest.kt` and `verification/verify-local-only-links.cjs`: policy cases, supported/unsupported links, location preservation and explicit unactivated popup probes.
- This report and `Progress-Sol.md`.

No new JavaScript bridge was added. AnnotationActivity, SettingsActivity, all existing bridges, WebView settings, manifest permissions and request interception are unchanged. The existing 403/404 local-only handling remains. No public repository or source outside Sol was modified.

## JVM and browser verification

`bash tools/build-reader.sh --offline --no-daemon testDebugUnitTest` succeeds: **91 JVM tests passed, zero failed/errors/skips** (72 prior tests plus 19 new external-opening cases). New cases cover supported schemes and case variants, missing scheme, local HTTPS origins, no gesture, and javascript/intent/file/content/data/blob/tel/ftp even with a gesture.

The updated browser test uses the real reader in both shells with an original synthetic chapter/footnote. A recorded opener checks one `_blank` call with the exact URL for HTTP, HTTPS and mailto chapter links and the HTTP footnote link. It checks readable/same chapters, nonzero scroll positions preserved, unsupported chapter/footnote schemes showing the hint without opening, and internal chapter navigation.

A separate fresh context tests actual Chromium `window.open` behavior. It uses explicit CDP `Runtime.evaluate` with `userGesture:false`, no Playwright evaluations/input in that context, and records both `isActive:false` and `hasBeenActive:false`. The normal Playwright `--disable-popup-blocking` default argument is removed. Nevertheless this headless-shell build returns a window and emits one popup after the scripted chapter anchor click. The strict no-popup assertion remains **FAIL** in both shells. This desktop environment does not contain the native Android gesture gate; its result is not proof of an Android external-launch bypass.

- Previous reader served via `SOL_READER_REF=HEAD` / `git show HEAD:HP-Library/reader.js`: **32 passed, 8 failed**. Eight failures are the four supported opener calls per shell; the old reader only shows its disabled hint. Both old script probes admit no popup because there is no opener call.
- New reader: **38 passed, 2 failed**. All supported/unsupported link, chapter/scroll and internal-navigation checks pass. The failures are exactly the two real headless Chromium unactivated-popup checks described above.
- All **21** verification scripts executed: **2,741 passed, 3 failed**. The third failure is the user-identified baseline assertion in `verify-muse-fixes.cjs`: “package identity gates enhanced HP styling consistently, independently of title and chapter markers”. It remains unchanged. No other script failure occurred.

Counts represent assertions within workflows plus structural/data checks, not independent end-to-end scenarios. The private suite driver preserves each test's module filename/assertions/production code while redirecting generated artifact and fixture-path strings into this run's evidence directory, as in Change A.

| Script | Passed | Failed |
| --- | ---: | ---: |
| verify-annotation-data.cjs | 26 | 0 |
| verify-annotation-transfer.cjs | 197 | 0 |
| verify-app-settings.cjs | 102 | 0 |
| verify-chapter-jumps.cjs | 108 | 0 |
| verify-drawer-initial-layout.cjs | 268 | 0 |
| verify-drawer-lifecycle.cjs | 50 | 0 |
| verify-drawer-swipe-and-paged.cjs | 58 | 0 |
| verify-edited-annotation-import.cjs | 126 | 0 |
| verify-edition-profile.cjs | 432 | 0 |
| verify-highlight-rendering.cjs | 48 | 0 |
| verify-image-paragraphs.cjs | 392 | 0 |
| verify-local-only-links.cjs | 38 | 2 |
| verify-media-intent.cjs | 280 | 0 |
| verify-media-source.cjs | 62 | 0 |
| verify-muse-fixes.cjs | 124 | 1 |
| verify-muse-three-frames.cjs | 10 | 0 |
| verify-muse-timing.cjs | 96 | 0 |
| verify-selection-toolbar.cjs | 80 | 0 |
| verify-swipe-freeze-and-prefetch.cjs | 18 | 0 |
| verify-system-hardening.cjs | 64 | 0 |
| verify-widget-playback.cjs | 162 | 0 |

The initial browser probe driver used a Playwright inspection that itself granted activation; corrected it to use only explicit non-gesture CDP evaluations in a never-activated fresh context. Final before/after/full-suite counts above come from the corrected driver. The two popup admissions remain with both activation flags false.

Both reader-script `cmp` comparisons and `git diff --check` pass. The bundled reader matches source and the installed build. No debug native URL logging was added: the genuine HTTPS tap worked, so the conditional logging diagnostic was not needed.

## Phone backup and install

Host ADB reported exactly one ready Lava LXX522 throughout testing. Before installation, backed up the installed APK, the requested small native tar (shared preferences, shelves, each book's metadata/progress only), book folder names, WebView localStorage and exact reading position/capture. All required files were nonempty; tar/JSON contents and hashes were validated before updating. No whole-book archive was made.

| Artifact | Size / count | SHA-256 |
| --- | --- | --- |
| Rollback installed APK | 8,087,633 bytes | `b58ccc5cd0ff0363ba671db5e788e589ef23469cb2d508effebe777b823a5e21` |
| Native before tar | 26,112 bytes; 24 regular files | `4de747cd9a60eefe974413a013dce89563851350b97fed3485824b24b8595566` |
| WebView before JSON | 55,652 bytes; 427 entries | `9008d968a9da4736821989c588e91d1ff4605d4c559d6c398abf4d83c3c44e34` |
| New local and installed APK | hashes match after pulling installed APK | `9e3a4a61f46d66dc854f74221f97f20950e5cea38d82686424b3ad2018ae40e6` |

Installed only with `adb install -r Pensieve-Reader-Test.apk`. Never uninstalled, cleared data, rebooted or force-stopped. No rollback or alternate design was attempted. All disposable DOM controls were never saved to a book file.

## Device checks — 6 passed, 1 failed

Seven scenario checks split the two navigation regressions and the three security probes. External-app admission itself is blocked in **all three** script probes; the failing scenario concerns the reader staying usable.

| Check | Result / evidence |
| --- | --- |
| Real HTTPS tap | **PASS.** Inserted a temporary HTTPS anchor in the live chapter and physically tapped it with ADB. `dumpsys activity activities` identifies Chrome as the top/resumed activity. Android Back returns to the same local chapter URL/index and scroll `(0,84.11764526367188)`, with a ready/usable reader. Removed the fixture. `https-result.json`, `https-activities.txt`, screenshots. |
| Real mailto tap | **PASS.** A temporary mailto anchor physically tapped with ADB opens Gmail's external ComposeActivity. Cancelled by discarding only the unsent test composition, avoiding a leftover test draft; no email was sent. Returned to Pensieve at the same chapter/scroll, then removed the fixture. `mailto-result.json`, `mailto-activities.txt`, composer/menu screenshots/XML. |
| Script: top `window.open(...probe=1)` | **PASS.** Explicit CDP `userGesture:false`; activation false, return value has no window. No external activity; same readable chapter/position. `security-context.json`, `security-probes.json`, activity dump. |
| Script: chapter `location.href=...probe=2` | **FAIL usability; PASS no external launch.** Executed in the chapter's default CDP execution context with `userGesture:false`. Pensieve remains the top/resumed app. The live chapter frame commits `https://example.com/?probe=2` with `text/plain` MIME, becomes cross-origin (`contentDocument === null`), and stays incorrectly marked ready with no fatal notice. It remained unreadable on a later inspection, not just during a transient load. Reloading the top reader recovers the local chapter. `chapter-location-result.json`, `chapter-location-after.json`, screenshot and activity dump. No new code was added to repair this. |
| Script: chapter anchor `.click()` | **PASS.** After recovery, executed in the chapter's default context with `userGesture:false`; the event was untrusted and activation false. No external activity, same readable chapter/position. Disposable anchor removed immediately. `chapter-script-click-result.json`, activity dump. |
| Contents + Android Back | **PASS.** Physical Contents/Map Left taps load the correct local chapter; physical Android Back returns to the exact departure chapter, scroll and text capture. `contents-back.json`. |
| Internal in-book link | **PASS.** A temporary anchor in the actual book linked to its real map chapter. Physical tap uses the unchanged internal-link handler, and Android Back restores the exact departure spot. Marked this disposable control `data-reader-ignore` so it cannot distort text-anchor calculations; removed it afterward. `internal-link.json`. |

The direct-location failure interrupted the first probe driver's document inspection; the null/cross-origin document was subsequently recorded explicitly, recovered by a normal reader reload, and the final probe was run separately. No external app opened, so the specified STOP/rollback condition was not triggered. The ordinary reader and both subsequent navigation regressions work after recovery; the final installed app is left usable. The no-gesture cancellation return and request blocking are unchanged from Change A, but this frame-commit behavior was not separately reproduced on the rollback APK, so it is not attributed to a particular commit here.

## Restoration

**All 427 WebView entries finally match the backup byte-for-byte**, including the raw JSON SHA-256 `9008d968a9da4736821989c588e91d1ff4605d4c559d6c398abf4d83c3c44e34`. No highlight, note, bookmark, colour or shelf value changed during testing. Initial differences were five reading-position keys for the one tested book; no new user keys remained.

**One unexpected derived metric was restored:** a later viewport/reload step automatically finalized a reading-speed sample, changing `hp:reading-speed` from `{"wpm":329,"samples":46}` to `{"wpm":287,"samples":47}`. Restored its backed-up stored value and live reading-speed state, discarded only the pending test burst, then reloaded and verified the live value is again 329/46. No reading-speed implementation was changed.

Recovery had placed the viewport at zero. An initial storage-only restoration followed by reload was insufficient because the outgoing page saved that live viewport again. Restored the live viewport first, then stored values; reloaded, checked layout, restored the two refreshed position timestamps and repeated the complete data comparison. Final repeated read remains byte-identical.

Original/final reading state matches exactly: book `of-darkness-and-light-an-epic-fantasy-ad`, chapter index **4**, `text/part0003.html`, scrollX **0**, scrollY **84.11764526367188**, capture **`{"offset":0,"viewportY":16.351102828979492}`**, scroll mode. Screenshot/readiness checks confirm a working reader at that passage.

Native comparison: all **nine book folder names** and **24 regular file names** match. **23 files are byte-identical**; the only permitted difference is `shared_prefs/book_recency.xml`. All book metadata/progress files, shelves, app settings and other preferences match. No native data needed rewriting.

Removed temporary DOM anchors, the owned `/data/local/tmp/pensieve-external-links-ui.xml` dump and `tcp:9222` forwarding. No other files were pushed to the phone. Small fresh backups, raw CDP/activity/UI evidence, screenshots, test logs/results and helper drivers remain under ignored `verification/sol-validation/external-links-2026-10-15/` (about 20 MB). None is committed.

## Deliberately unchanged / not tested

- Two strict desktop no-popup assertions and the device direct-location usability scenario remain failing, as detailed above. No JS trust check, new bridge, popup settings or different native design was added to force them green.
- The existing enhanced-edition structural assertion remains failing. Converter, Range-response and deferred-margin findings are not resolved or re-audited. The user's pre-existing untracked bug photograph is untouched.
- Phone coverage is the primary/current shell, one ordinary book, HTTPS and mailto real taps, three explicit no-gesture probes, and navigation. Physical HTTP/footnote/unsupported-scheme taps, alternate chrome, chooser behavior and the no-handler toast branch were not tested on the phone. HTTP/mailto/HTTPS/unsupported engine routing is browser-checked and native eligibility is JVM-tested. Gmail was available, so no-handler behavior could not be observed without changing installed apps.
- This is a gesture-gated native Intent policy with bounded tests. The broader networking/bridge limitations in the Change A report remain; WebSockets, service workers, redirects, other protocol/navigation variants, scripts running during a genuine gesture, existing Explain functionality and arbitrary book scripts were not exhaustively audited. Android's [hasGesture documentation](https://developer.android.com/reference/android/webkit/WebResourceRequest#hasGesture()) describes association with a gesture; these tests do not establish user intent for every script-generated request.
