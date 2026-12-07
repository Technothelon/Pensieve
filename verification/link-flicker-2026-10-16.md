# Printed URL with an empty link destination — 16 October 2026

Baseline: `ea44108`, local Sol `main`.

## Cause and fix

The real “By Ryan Cahill” page in *Of Darkness and Light* contains an anchor whose visible text is `https://www.ryancahillauthor.com/signup`, but its stored `href` is empty. This is confirmed by fetching/parsing the unmodified chapter, not just inspecting the rendered DOM. A physical tap before the fix emitted a chapter-frame navigation back to the same local chapter and left Pensieve foreground: the flicker was a reload of the empty-destination anchor. The preceding Change #2 phone test used a valid temporary link and did not exercise this malformed real entry.

Added `repairEmptyLinkTargets(root)` to the reader's chapter preparation and footnote-clone preparation. For anchors with an existing but empty/whitespace destination, it recovers a whole visible absolute HTTP, HTTPS or mailto URL, validates it with the URL parser and sets only the rendered anchor's href. It does not guess destinations from ordinary labels/prose, invalid URLs or unsupported schemes. Existing nonempty relative/absolute destinations retain priority over their labels. Nested text markup is supported. Anchors without an href attribute are unaffected.

The existing synchronous link handler then opens the recovered URL normally. No native code, WebView settings, permissions, bridge, gesture eligibility or internal navigation code was changed. The original `javascript:` early return and Claude fallback remain. All three reader-script copies match. The user's stored chapter/EPUB content is never rewritten.

Changed source/test files: `HP-Library/reader.js`, `original-theme/reader.js`, `bookshelf-app/app/src/main/assets/engine/reader.js`, and new `verification/verify-empty-link-targets.cjs`. This report and `Progress-Sol.md` record the work. No public repository changes.

## Build and browser checks

- `bash tools/build-reader.sh --offline --no-daemon testDebugUnitTest`: **BUILD SUCCESSFUL**. All **91 JVM test results** remain passing; the unit-test task is up-to-date because Kotlin and its inputs are unchanged. This change adds browser cases, not JVM tests.
- New focused test against the prior reader (`SOL_READER_REF=HEAD`, i.e. `ea44108` at execution): **10 passed, 28 failed**. The failures cover missing recovered destinations, unwanted document reload/position changes, and absent external-opening calls. Valid existing targets and negative controls still work.
- New reader: **38 passed, zero failed**, across both shells. Cases cover empty HTTPS/HTTP/mailto targets, whitespace href, nested label markup, original destination priority, negative controls, a fetched remote footnote with an empty URL link, and existing relative chapter navigation. Recorded window.open calls must contain the exact target once; actual browser clicks and document identity/scroll checks exercise the reader.
- Wider regression run: **22 scripts, 2,779 passed, 3 failed**. The failures are unchanged from Change #2: two strict headless Chromium unactivated-popup checks in `verify-local-only-links.cjs`, and the enhanced-edition identity assertion in `verify-muse-fixes.cjs`. No new regression failure occurred. Counts are assertions within browser workflows and structural/data checks, not separate end-to-end tests.
- Initial old-reader fixture runs allowed its expected blank-link reloads to interfere with later footnote checks. Final tests give each chapter case a distinct page URL and use a fresh context for the fetched footnote. Final old/new focused counts above use that isolation; no production workaround or relaxed assertion was added.
- Both `cmp` comparisons, JS syntax and `git diff --check` pass. The suite driver redirects generated fixture/artifact path strings into this run's ignored evidence directory while preserving test assertions and production code, as in the prior reports.

## Phone validation — 3 passed, zero failed

Exactly one ready Lava LXX522 was connected. Before updating, backed up/validated the installed APK, the small native metadata tar, nine book folder names, all WebView values and exact chapter/scroll/text capture. Installed only using `adb install -r Pensieve-Reader-Test.apk`, then pulled the installed APK to confirm it matches the local build.

- **PASS — Real malformed entry recovered without rewriting the book.** The stored chapter still has `href=""`; the rendered chapter has the actual signup URL. Its filesystem SHA-256 is identical before/after: `d18747a92ce362b26511b336e1db46b84a242838aba0f7ac150312a1cb2b652f`.
- **PASS — Physical tap on the actual book link.** Tapped that original anchor with ADB, not a synthetic replacement. `dumpsys activity activities` records Chrome as top/resumed. Back returns to the same live document (a temporary in-memory identity marker survives), same chapter and scroll offset. CDP records **zero chapter-frame navigations** during the repaired tap/return, versus the original reload before the fix. Removed the marker through reload after testing.
- **PASS — Script opening remains blocked.** Called `.click()` on that same repaired anchor in the chapter's default CDP context with `userGesture:false`; event is untrusted and activation false. No external app opens; Pensieve remains top/resumed with the same readable chapter/position. Native gesture policy is unchanged. The prior STOP/rollback condition was not triggered.

Rollback APK SHA-256: `9e3a4a61f46d66dc854f74221f97f20950e5cea38d82686424b3ad2018ae40e6`.

New build and installed APK SHA-256: `04dc94ce842d4f5a7657fcb58d46afb3a8bc6f4812b06eeee36f1f46a51c2064`.

No uninstall, data clear, reboot or force-stop. No test message/email was sent, and no user annotations, bookmarks, shelves or colours were edited. Phone evidence includes `real-link-before.json`, `real-link-after.json`, `real-link-script-security.json`, `stored-versus-rendered-link.json`, activity dumps and screenshots.

## Restoration

**PASS — all 427 storage entries match the backup byte-for-byte**, raw JSON SHA-256 `b13e41e4703bbc2a025d0c18f5c72dfeedc5b30003968469f0d01759a2eda0a8`. Reading-position keys were restored through localStorage. One automatic reading-speed estimate changed during testing; restored its prior stored/live value and discarded the pending diagnostic reading-time burst. No highlight, note, bookmark, colour or shelf value differed.

Original/final book is `of-darkness-and-light-an-epic-fantasy-ad`, chapter index **4**, `text/part0003.html`, scrollX **0**, scrollY **84.11764526367188**, capture **`{"offset":0,"viewportY":16.351102828979492}`**, scroll mode. Reloaded and verified exact layout/position, then restored refreshed position timestamps and repeated the complete storage comparison. Left the updated app usable at that passage.

Native file names and all **nine book folders** match. **23 of 24** scoped native files are byte-identical; only the permitted `book_recency.xml` differs. All book metadata/progress files, shelves and other preferences match. The actual chapter file hash also matches, independently of metadata checks.

Removed the owned temporary UI dump and `tcp:9222` forwarding. All backups, private raw evidence, generated fixtures, screenshots and helper drivers remain under ignored `verification/sol-validation/link-flicker-2026-10-16/`; none is committed. APK/build output is ignored.

## Remaining limits

The three known suite failures and the previously reported scripted `location.href` blank-frame behavior remain unchanged; no broader navigation/security redesign was attempted. Current phone coverage is the real HTTPS link in the current shell and its unactivated scripted click. Empty mailto/HTTP labels, fetched footnotes and alternate shell behavior are browser-verified rather than newly tested physically on the phone. Unsupported/ordinary empty labels are deliberately not guessed. Other converter, Range-response and margin findings remain outside scope.
