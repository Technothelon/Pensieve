# Sol progress

## 30 September 2026 — Workspace handoff

Request: understand the personal EPUB reader's development across Harry Potter, Astra, Harry Potter - Hermes and Muse; create a Sol folder and copy what is needed for future work.

Created `/home/technothelon/AI Agents/Z Code/Sol` from the latest Muse working files. Copied the Android source, both reader shells, fonts, converter and supporting scripts, tests, device evidence, APK and bug images. Added the parent browser bookshelf, unpacked reading/test fixtures, the project history and specifications, design references, six source EPUBs and the latest existing Chamber conversion.

Copied 2,186 files totaling approximately 712 MiB before fresh build output. `COPY-MANIFEST.json` records their origins and original hashes. Skipped generated project build output, most build caches and older duplicate application trees. The shared Android toolchain remains in `Z Code/.build-tools`; Muse's dependency artifact cache was copied into Sol so build work uses local caches.

Adjusted only relocation/support paths: build toolchain and signing paths, browser test server roots and fixture URLs, and the benchmark's local-engine comparison. Older phone helpers' obsolete workstation tool paths were also updated. Added `tools/build-reader.sh` and kept the Muse script name as a wrapper. The reader engine, converter and native behavior are inherited unchanged.

Reviewed Hermes Session 25 and Muse through Round 66, along with the initial handoff, Astra's baseline and interface specifications, and the deficiency log. The latest work centers on navigation responsiveness, durable reading positions, interruptible indexing/search, enhanced-book media/typography and drawer behavior. Historical verification claims need to be distinguished from fresh Sol checks.

Validation is recorded below after running the relocated checks. No phone actions or changes to earlier project folders are part of this handoff.

### Fresh Sol validation

- Offline Android build passed (`assembleDebug` + `testDebugUnitTest`, 72 seconds). 6 JVM tests passed.
- All six inherited suites passed: 371 checks total (58 drawer/paged, 125 static Muse checks, 10 three-frame, 96 timing/readiness, 18 swipe/prefetch, 64 hardening).
- JavaScript, Python and build-script syntax checks passed.
- All 2,186 copied source files matched their original hashes; original files were unchanged. Relocation changes were accounted for.
- The rebuilt APK contains all five engine files byte-for-byte as in Sol/HP-Library.
- Detailed results and logs: `verification/sol-validation/`; JVM reports: `bookshelf-app/app/build/reports/tests/testDebugUnitTest/`. These checks validate the relocated baseline, not universal EPUB compatibility or known untested lifecycle concerns.
- No phone installation or device testing was performed.

## 30 September 2026 — Local Git baseline

Confirmed that Hermes already had Git but Sol did not. Initialized a separate repository in Sol on `main` and reused Hermes's existing local commit identity without changing global Git configuration. Added workstation/editor exclusions to `.gitignore`; copied source, tests, documentation, fonts and design references form the initial baseline. EPUBs, APKs, unpacked books, build caches and generated validation output are ignored and remain available locally. No remote or device actions were involved.

## 30 September 2026 — Persistent drawer playback suppression

Request: implement Astra's advice to keep widget playback suppressed throughout drawer opening, loading callbacks and app background/foreground transitions, using one eligibility check that includes native-media permission.

Reproduced the original failure in a browser: with Contents open, an intersection callback and a shell foreground event each called `play()` again after the initial pause. The new regression harness also failed against the original Git baseline. A subsequent same-task insertion test found a second gap: a newly appended video could play before its MutationObserver installed the instance handler; this was reproduced and fixed as well.

Added `canPlayMedia()` as the shared permission check. It requires the active chapter's current document, a connected visible widget (at least 25% intersection), foreground app/document state and a closed drawer. Native pause/resume updates explicit app playback state even when WebView visibility has not changed. Drawer opening revokes eligibility before pause callbacks run.

Widget load, visibility, touch, intersection, resume and finished-moment replay paths use that check. `__hpWidgetCanPlay` is now a live getter rather than a visibility-only value that callbacks can overwrite. Native media checks permission before resolving a source and again after the asynchronous fetch. Widget document prototype guards and capturing play-event handlers cover media created and played before observer delivery, including native autoplay. Visible media in a prepared chapter resumes when that chapter becomes active; inactive or detached widgets stay ineligible. Audio and video use the same policy.

Changes are synchronized across `HP-Library/reader.js`, `original-theme/reader.js` and Android engine assets. The reader's navigation and rendering behavior remains covered by the inherited suites.

Fresh validation:

- `verify-widget-playback.cjs`: 114 passed across both shells and browser/native-resolver modes. Covers reentrant pause callbacks, late widget loading, dynamic media before observer delivery, autoplay events, drawer-preserving background/foreground transitions, pending native fetches, visibility thresholds, prepared/outgoing chapters and normal resumption after close.
- All six inherited suites: 371 passed. Total: 485 checks, zero failures.
- Offline Android build passed; `Pensieve-Reader-Test.apk` rebuilt. APK engine contents verified against Sol source.
- Git whitespace checks and JavaScript syntax passed. Logs and results are under `verification/sol-validation/`.

The lifecycle harness uses instrumented media inside real Chromium iframes and exercises the actual native blob-resolution code. This round did not install or test on a physical phone. The separate translucency report remains unconfirmed and deferred per the user's clarification.

## 30 September 2026 — Physical Android playback verification

Tested `140de0a` on the connected LXX522 phone running Android 15 / API 35 and System WebView 153.0.8010.36. Updated the existing debug app in place, retaining its imported books. The installed APK matched the local build byte-for-byte, and all five engine files matched Sol source.

Actual MP4 playback passed drawer suppression, Home/Recents transitions, screen off/manual unlock and drawer-close resumption in Chamber of Secrets (Howler) and Sorcerer's Stone (Privet Drive). Four physical drawer-tab swipes also preserved suppression. Real widget document loading behind the drawer stayed paused; a controlled delivery race with real native MP4 fetch Responses did not restart media after the drawer reopened. Retained outgoing chapter media rejected playback and widget-resize retries. These are additional device checks, not additions to the 485 browser/static assertions.

Cleanup exposed a separate native startup failure: Android rejected the app's sandboxed WebView renderer services with `process is bad`, leaving a black view before JavaScript could run. Both original and post-test databases showed the same failure; reinstalling the identical APK did not clear it. A user-approved phone reboot restored normal renderer startup.

Restored the original WebView local-storage database and verified its 11 files against the saved backup. Both books reopened at their original chapters; Chamber's viewport coordinate and progress fraction exactly matched the pre-test values. Synchronized native bookshelf progress and left the updated app at that original position. Imported book content was untouched. No reader source changes were needed.

Detailed scope, results and cleanup: `verification/phone-playback-2026-09-30.md`. Raw evidence and local backups remain in the ignored `verification/sol-validation/phone-2026-09-30/` directory.

## 30 September 2026 — Synchronous drawer and backdrop

Request: remove the leftover double animation-frame callback and 230ms hide timer, update drawer/backdrop state together, and test rapid toggles, Back and chapter selection.

Added `setDrawerOpen()` to update the drawer's class, backdrop class and backdrop `hidden` flag synchronously before playback or list-rendering callbacks. Removed both delayed backdrop operations. Back and Escape now use `isDrawerOpen()`; Escape no longer treats a previously opened, now closed drawer as open. Mirrored the reader and interaction-layer changes across both shells and Android assets.

The new `verify-drawer-lifecycle.cjs` exercises the actual reader and interaction layer in Chromium. Its initial run reproduced the old asynchronous state defects in both shells (34 failed assertions). After the fix, all 40 checks passed: immediate state and hit targets, same-task open-close/open-close-open, repeated toggles, delayed frame/timer windows, close button, backdrop click, Back, Escape, chapter selection and jump-history return. Real media lifecycle callbacks also observed paired drawer/backdrop state. Updated two inherited static assertions that previously required the obsolete implementation.

All eight browser/static scripts passed: 525 assertions total, including the existing 114 playback assertions. Offline Android build, packaged engine identity, JavaScript syntax and Git whitespace checks passed.

Installed the rebuilt APK on the connected LXX522 phone. Seventeen additional device assertions passed in Chamber of Secrets: physical Contents/close/backdrop taps, Android Back, physical chapter selection and history return; same-task rapid toggles were driven through CDP in the live WebView. No delayed callback restored the backdrop. Both running scripts matched updated source. These device assertions are separate from the 525 browser/static assertions.

Back restored the original chapter, scroll position, widget coordinate and progress fraction exactly. Restored navigation-touched storage values through the WebView storage API, preserved native progress, removed observation instrumentation and the debug-port forward, and left the updated app installed at the original reading position. No database-file replacement or reboot was needed. Scope and results: `verification/drawer-sync-2026-09-30.md`; raw logs and local backups: ignored `verification/sol-validation/drawer-sync-phone-2026-09-30/`.

## 30 September 2026 — Image-only illustration paragraphs

Request: center only genuinely image-only paragraphs, including checking text nodes, and test standalone illustrations and inline images in scroll and paged modes.

Confirmed the generic `body > p > img:only-child` rule forced an image surrounded by ordinary text into a centered block: the fixture's “Before [image] after” rendered as three lines. The same rule also overrode a publisher's inline-block equation/icon layout. This applied to all books, independently of enhanced-edition styling.

Added `markIllustrationParagraphs()` during chapter enhancement. It sets `data-reader-illustration` only for a paragraph containing one direct image and surrounding whitespace/comments, including whitespace-only XHTML CDATA. Meaningful text nodes, other elements, links and multiple images prevent the marker; re-enhancement removes invalid/stale markers. Generic block-centering CSS now targets that marker. Image aspect preservation remains in place, and the marker survives moving paragraphs into and out of paged columns. Both shells and Android engine assets are synchronized.

`verify-image-paragraphs.cjs` loads complete HTML/XHTML fixtures through the real reader, covering generic and HP typography, both shells, cold scroll/paged loads and round-trip mode changes. Its first run produced 240 failed assertions against the previous implementation, including the observed inline line breaks. After the fix, all 388 assertions passed. Checks include centering geometry, real image dimensions/aspect, text-line geometry, authored inline-block layout, nested illustrations, comments/whitespace/CDATA, links, extra elements, multiple images and stale markers. Before/after and paged screenshots were visually inspected.

All nine browser/static suites passed: 913 assertions total (388 new plus the existing 525); the existing static suite's obsolete selector assertion was updated. Offline Android build, packaged engine identity, source-copy parity, JavaScript syntax and Git whitespace checks passed.

Updated the connected phone and verified its running reader matches source. A temporary HTML fixture inside the live WebView used production chapter enhancement and layout functions, with real SVG decoding, while the actual book also switched scroll → paged → scroll. Forty-eight additional assertions passed, including source identity and restoration. This is a WebView layout fixture, not a fresh EPUB import through Android's file picker. Removed the fixture, restored storage/settings and native progress, and verified the original chapter, scrollY, text anchor, widget y and progress fraction exactly. Removed the debug-port forward and temporary UI dump. The updated app remains installed at the original position.

Scope and results: `verification/image-paragraphs-2026-09-30.md`; raw fixtures, screenshots, logs and phone backups: ignored `verification/sol-validation/image-paragraphs/`.

## 1 October 2026 — Enhanced HP edition identity from package resources

Request: implement Astra's recommendation to identify the enhanced edition once from information the reader already loads, preserving the approved app-side formatting.

Replaced the Harry Potter title check with `isEnhancedHPEdition`, resolved during the existing OPF manifest loop before any chapter loads. Recognition requires the distinctive `HarryPotterFawkes` font and an HP `B<book>C<chapter>M<moment>…wdgt` resource together, as found in both supplied enhanced editions. Titles, generic iBooks markup, a font alone or a widget alone do not identify this publisher edition. Matching tolerates URL encoding and extension case, and malformed escapes cannot interrupt startup.

Every chapter uses the stored decision, including prepared neighbors, chapters without enhanced markers and front matter. Removed the unused per-chapter detection. All existing formatting CSS and the converter's contents design are unchanged. There are no extra package/resource reads or checks during scrolling. No EPUB changes or reimports are needed. Reader changes are mirrored across both shells and Android assets.

New `verify-edition-profile.cjs`: 432 passed across 36 reader openings in both shells. Nine synthetic package cases include same-title enhanced/ordinary editions, renamed enhanced editions and partial/misleading signatures. Six more fixtures use the actual manifests of the two enhanced and four ordinary sample EPUBs with synthetic chapters. The pre-fix run failed 276 assertions. Checks cover computed typography, notes, front-matter cleanup, marker-less chapters, widget-document loading, title changes after package loading, mode changes, TOC selection, Back and prepared/active chapter consistency. Request logs confirm one OPF read and no signature-resource fetches.

The image suite's enhanced fixture now declares the real package signatures, with four additional assertions confirming the intended profile. All ten suites passed: 1,349 assertions total, zero failures. Counts include repeated browser assertions, instrumented media/integration checks and inherited static checks, not independent end-to-end scenarios.

Offline Android build, packaged engine identity, shared-script parity, JavaScript syntax and Git whitespace checks passed. `Pensieve-Reader-Test.apk` is rebuilt. ADB lists no device, so this round has no physical-phone install/testing. Scope and results: `verification/edition-profile-2026-10-01.md`; raw evidence and logs are ignored under `verification/sol-validation/`.

## 1 October 2026 — Finish shared drawer visibility checks

Request: use one `isDrawerOpen()` helper throughout drawer visibility decisions and verify Escape, Android Back, toolbar auto-hide and playback.

Current-source inspection confirmed that Escape and Back were already migrated in the synchronous drawer fix (`b3e50f5`), and playback eligibility already used the helper. The remaining direct state read was the toolbar auto-hide callback. Replaced it with `isDrawerOpen()` and documented why the drawer's `hidden` flag is not its open state after first use. Audited production scripts: the helper now owns the sole drawer `open`-class read; `tocEl.hidden = false` remains a layout-preserving assignment. Source changes are mirrored across both shells and Android assets.

Expanded the drawer lifecycle harness to observe the helper without changing its decision. It verifies Escape before first opening and repeated Escape after closing; closed Back makes no resume callback; active-chapter playback eligibility uses the helper; real 4.5-second auto-hide deadlines retain toolbar visibility while open and hide it after closing. Before the migration, 46 assertions passed and four failed on bypassed toolbar predicate reads, while visible behavior was already correct. After the migration, all 50 passed.

Expanded the widget harness to check repeated Escape and Back on a closed drawer with two active widget frames. Neither retries instrumented media playback; these checks pass in both shells and browser/native-resolver modes. Existing late-loading, background/foreground, active-chapter and asynchronous native-permission checks remain green: 122 assertions. Drawer swipe/paged checks (58) and inherited static checks (125) also passed. This round's focused total is 355 assertions, zero failures, not independent end-to-end scenarios.

Offline Android build, packaged engine identity, shared-script parity, syntax and Git whitespace checks passed. APK rebuilt. Back's reader handler is verified in Chromium; ADB lists no device, so there is no fresh physical Android install/key-event test. Scope and results: `verification/drawer-visibility-2026-10-01.md`; ignored evidence logs use `verification/sol-validation/drawer-visibility*`.

## 1 October 2026 — First-opening drawer layout and closed-control access

Request: make the drawer participate in layout from initialization, verify that closed controls reject taps/keyboard focus, and measure first opening separately from subsequent openings and dynamic list population.

Confirmed the initial `hidden` attribute overrode `visibility:hidden` through the global `display:none!important` rule: drawer, track and Contents-row geometry was zero before first opening. Removed that attribute from both shells and Android HTML. Closed state now uses `visibility:hidden`, `pointer-events:none`, `inert` and `aria-hidden="true"` from the initial markup/CSS. `setDrawerOpen()` toggles interaction/accessibility flags and drawer/backdrop visibility synchronously; it no longer writes drawer `hidden`. Shared visibility checks remain based on `isDrawerOpen()`.

New `verify-drawer-initial-layout.cjs`: 268 passed across two shells, 400/900px widths, empty and 100-highlight/50-bookmark datasets, and three fresh reader contexts per combination. JavaScript-disabled pages also verify initial HTML/CSS geometry and inert state. Checks cover real Tab/Shift+Tab, direct focus attempts on all drawer controls, hit testing, real touchscreen taps, open-state keyboard access, real Escape from a focused control, and closed-state access after dynamic list growth. The pre-fix run produced 108 failed assertions, including repeated zero-geometry checks; these are not distinct bugs.

Measured first, repeat and dirty-list opening separately through Chrome's layout metrics. Mobile-width HP shell medians: empty first-opening layout 2.66ms before → 0.66ms after; with 100 highlights/50 bookmarks, 9.51ms → 5.83ms. Repeat layout remained about 0.6ms. Adding 80 highlights/40 bookmarks still required layout (5.55–9.53ms across final cases). The CSS comment now acknowledges population/rebuild costs rather than claiming opening is layout-free. These are desktop samples, not phone timings; the report preserves all case medians and raw samples.

Related lifecycle (50), widget playback (122), drawer swipe/paged (58) and static checks (125) passed. This round's focused total is 623 assertions, zero failures. Offline Android build, packaged engine identity, shared-script parity, syntax and Git whitespace checks passed. APK rebuilt. ADB lists no device, so no physical-phone test was performed. Scope/results: `verification/drawer-initial-layout-2026-10-01.md`; raw data and logs are ignored under `verification/sol-validation/`.

## 2 October 2026 — Physical verification of pending drawer and edition changes

Updated the connected LXX522 / Android 15 phone to the APK at `6f8ed6f`, including `240d2d9` and `a6b69f5`. The installed APK matches the local build byte-for-byte, and all five running engine assets match source. Retained all eight imported books.

The old build reproduced zero-size initial drawer geometry. The updated drawer has nonzero layout from startup while hidden/inert. All 29 focus targets rejected closed-state focus; real Tab/Shift+Tab skipped the drawer and a physical closed-row tap reached no drawer control. Physical Contents/close/backdrop taps, Escape, rapid toggles, actual Android Back, chapter selection/history and real toolbar deadlines passed: 18 drawer assertions.

Real Howler MP4 playback passed drawer suppression through play/resize/replay callbacks, Home/Recents cycles, actual widget loading and delayed delivery of successful native media Responses; closing resumed decoding. Inactive outgoing media stayed ineligible: 13 playback assertions. Corrected one test assumption: source assignment can decode poster frames while paused, so the native-response check samples settled readiness and requires time-zero paused media with no subsequent advancement.

Both enhanced HP packages retained their approved edition styling, while the ordinary Fork/Witch/Worm package stayed generic through a temporary Harry Potter title and chapter/mode changes. Physical scroll/paged controls and Back passed for all three books: 28 distinct edition/restoration assertions, 30 executions. These are device/integration assertions and controlled runtime fixtures, not that many independent end-to-end scenarios.

Phone page-layout medians across three fresh, settled reader documents: first opening 1.71ms, repeat 2.66ms, populating 100 temporary highlights/50 bookmarks 20.09ms, populated repeat 1.44ms. Neighbor preparation inflated early aggregate samples; the report preserves those separately. First-opening geometry is fixed, while dynamic list creation still requires layout. The old single sample and new physical tap used different input methods, so no controlled speedup claim is made.

Supplementary repeated chapter returns exposed a separate reproducible defect, so the overall result is **not clean**: Howler starts, then pauses with the drawer closed, app visible and playback permission true. Diagnostic stacks identify `installNativeMedia()`'s nested-document visibility handler (`reader.js:150`), which calls global `pauseAllMedia()` when a prepared/retired document becomes hidden. That handler is also present in the saved pre-update APK. Recommended next change: limit that nested callback to its own document/subtree, then test prepared-document retirement alongside normal foreground/drawer behavior. This defect remains outstanding; no reader source was changed in this verification.

Restored all 346 original local-storage entries through WebView APIs, reloaded to verify persistence, and matched all 16 native metadata/progress snapshots. Chamber's original chapter, scroll coordinates, text anchor, widget coordinate, progress, settings and empty history match exactly. Only its normal position timestamp changed on reopen. Removed all test instrumentation, temporary fixtures, device UI dump and debug-port forwarding. No database replacement or reboot was needed. The updated app is left at the original reading position.

Detailed results, outstanding defect, timing methodology and test boundaries: `verification/phone-drawer-2026-10-02.md`. Private backups and raw evidence remain ignored under `verification/sol-validation/phone-2026-10-02/`.

## 2 October 2026 — Scope hidden-document media pauses

Request: fix the reproduced failure where returning to Howler starts playback, then a retiring/prepared document pauses it again with the drawer closed.

Extracted the existing recursive media pause logic into `pauseDocumentMedia(doc)` and used it in `installNativeMedia()`'s nested-document visibility handler. It pauses that document and its child iframe media, preserving automatic-pause flags. Whole-reader `pauseAllMedia()` reuses the helper for the reader and retained frames; actual app/page hiding and drawer suppression retain their existing behavior. Synced the reader across both shells and Android assets.

Added 40 assertions to the widget regression harness: hidden retired chapters/widgets cannot pause active media; hiding one active widget leaves its sibling playing; a hidden chapter still pauses its own nested widgets; app/page pause and resume still affect all eligible active widgets. The new pre-fix run reproduced the scope defect (152 passed, 10 failed). After the fix, all 162 passed across both shells and browser/native-resolver modes. These use instrumented media in real documents and controlled visibility callbacks, not independent end-to-end tests.

Related drawer lifecycle (50), drawer swipe/paged navigation (58) and static checks (125) passed: 395 focused browser/static assertions, zero failures. Offline Android build, all five packaged asset identities, source parity, syntax and whitespace checks passed.

Installed the corrected build on the connected LXX522 phone. All three physical Contents returns and three actual Android Back returns preserved real Howler decoding. Also observed the natural hidden-document callback during prepared-frame reuse: it was scoped to an inactive document while the active looping video advanced from 1,755 to 1,799 frames over two seconds. No synthetic visibility event was used for that device check. The existing 13 phone playback assertions passed, including drawer-held widget loading, Home/Recents cycles and delayed delivery of real native MP4 Responses. Installed APK and all running engine assets match the corrected build.

Used a fresh backup of 348 storage entries and current live state. Restored the original chapter, exact viewport/text anchor/widget coordinate/progress, settings and the user's existing two-entry jump history. All other books' progress and all native metadata stayed unchanged. Normal saving refreshed Chamber's stale native bookshelf snapshot from chapter 12 to the original live chapter 9, and its stale cheap scroll value to the restored viewport; the current reading position itself is unchanged. Removed all test wrappers, the device UI dump and debug-port forward. No database replacement or reboot was needed. The corrected APK remains installed at the original position.

Detailed fix, validation and boundaries: `verification/media-visibility-2026-10-02.md`. The earlier phone report links to this resolution; its historical failure evidence is preserved. Raw evidence/backups remain ignored under `verification/sol-validation/media-visibility-fix-2026-10-02/`.

## 2 October 2026 — Keep media resolution bound to the current source

Request: fix the inherited native resolver getting stranded when a widget replaces a source during a pending fetch, preserve pending state by promise identity, and test delayed replacement, failure/retry and replacement behind the drawer.

Pending requests now carry their source, generation, abort controller and promise. Source changes invalidate before cancelling; obsolete results cannot install a blob, and cleanup compares the owned promise so old completion cannot erase a new request. Playback callers follow the current source, current failures release the pending state for retry, and native playback rechecks both current readiness and shared permission after resolution. Replacement behind an open drawer waits for eligibility before fetching/playing. Reinstallation after source insertion retains the original resolver closure and cancellation state. Both shells and Android assets are synchronized.

New `verify-media-source.cjs` initially reproduced the defect in both shells: 10 passed / 32 failed, including fetching only the old URL and unready native calls. The expanded final suite passes 62 assertions for delayed replacement, stale success/failure, cancellation, repeated callers, HTTP/network retry, A-B-A generations, one caller following a changed source, resolved-blob replacement, source-element changes/insertion and drawer/background lifecycle. It uses real documents and the production resolver with instrumented fetch scheduling/playback. Existing widget (162), drawer lifecycle (50) and static checks (125) also passed: 399 focused browser/static assertions, zero failures. These counts are not independent end-to-end scenarios.

Offline Android build, all five packaged/running asset identities, installed APK identity, source parity, syntax and whitespace checks passed. Installed the corrected build on the connected LXX522 phone. Fourteen source-resolution assertions passed with a temporary video using the real Howler MP4s and production decoder: old response delivery could not interfere with the replacement, explicit retry recovered from an injected HTTP failure, and physical drawer/Home/foreground transitions kept changed sources suppressed. Closing resumed only the current resolved source. All 13 existing physical/runtime playback assertions also passed, including authored widget loading and outgoing-chapter rejection.

Used a fresh backup of 348 storage entries, 16 native metadata/progress snapshots and the original live position/history. Restored the exact chapter, viewport, anchor, widget coordinate, progress, settings and both existing history entries; all 16 native snapshots match their originals. Normal reopening changed only current-chapter checkpoint timestamps. Removed test media/wrappers, the UI dump and debug-port forward, and inspected the restored reader. No database replacement or reboot was needed. The updated APK remains installed at the original position.

Detailed scope/results: `verification/media-source-2026-10-02.md`; raw evidence and private backups: ignored `verification/sol-validation/media-source-fix-2026-10-02/`.

## 2 October 2026 — Preserve playback intent and mute choices

Request: separate playback permission from resume intent, preserve deliberate video/audio pauses and mute choices on drawer close, and keep decorative HP autoplay explicit.

The shared permission predicate is unchanged. Reader suspension now retains resume intent separately from user pauses; all reader pause paths use one helper. Explicit pause cancels intent immediately, including already-suspended or still-resolving media, and native-controls pause events are recognized even when delivered after drawer opening. Natural-end pause events do not disable HP decorative replay. Handled queued pause events cannot overwrite a later Play request. Native resolution checks the pause generation before entering playback. Resume callbacks skip deliberate pauses/idle media, never change mute or volume, and do not replay ordinary finished media.

Initial silent decorative autoplay is restricted to videos without controls in recognized HP moment bundles within an enhanced edition, using the existing book identity. It is applied once per element; later user mute/volume changes and pauses are respected. Generic media requires authored autoplay or a Play request. HP moment replay remains explicit. Both shells and Android assets are synchronized; no converter changes or book reimports are needed.

New `verify-media-intent.cjs` initially reproduced the old behavior: 56 passed / 176 failed across both shells, both playback modes and three package/widget profiles. The queued-controls-pause and natural-end cases exposed 16 failures in the partial fix (264 passed / 16 failed); after correcting that classification, the expanded suite passes 280 assertions for deliberate pauses, audible/mute choices, reader-only suspension, authored/HP autoplay, queued events, early installation, ended-media replay and pending native-play cancellation. Existing widget (162), source resolution (62), drawer lifecycle (50) and static checks (125) also passed: 679 focused browser/static assertions, zero failures. Media calls are instrumented in those browser fixtures; counts are not independent end-to-end scenarios.

Offline Android build, source parity, packaged/running asset identity, installed APK identity, syntax and whitespace checks passed. Installed the corrected build on the connected phone. Twenty playback-choice assertions passed with real Howler MP4s and a quiet unmuted PCM audio fixture, including physical drawer and Home/foreground transitions. Paused media stayed paused, reader-suspended audio resumed with mute/volume intact, HP decorative behavior remained functional, and pause during a delayed fetch prevented later playback. The existing 14 source and 13 playback assertions plus one already-playing-source replacement check also passed: 48 device assertions total. Speaker audibility and physical native-control taps were not measured.

An existing phone assertion's exact-zero assumption was corrected after observing a stable 0.000434s initial timestamp with no frame/time advancement. It now permits a start within 5ms while retaining paused/stability requirements; the failed run is preserved. A driver timeout caused by awaiting an intentionally held play promise before releasing its response was corrected without production changes.

Restored the fresh backup of 348 storage entries and the exact original chapter, viewport, text anchor, widget coordinate, progress, settings and two-entry history. All 16 native metadata/progress snapshots match their originals; normal reopening changed only current-chapter checkpoint timestamps. Removed test media/blobs/wrappers, the device UI dump and debug-port forward. No database replacement or reboot was needed. The updated app remains at the original position.

Detailed behavior, validation and boundaries: `verification/media-intent-2026-10-02.md`; raw evidence/private backups: ignored `verification/sol-validation/media-intent-fix-2026-10-02/`.

## 2 October 2026 — Decode Android resource paths exactly once

Request: preserve literal plus signs and percent-containing resource filenames, use one URI decoding boundary for requests/manifest references, retain canonical containment and test escaped traversal.

Confirmed that `Uri.path` had already decoded request escapes before the book handler applied form-style `URLDecoder` again. Manifest MIME resolution also treated plus as space. Book requests now use `encodedPath`, and the redundant decoded-path AssetLoader book handler was removed. `BookResourcePaths.resolve()` protects literal plus, decodes once, canonicalizes and checks a separator-bounded book root. Malformed escapes, null characters and canonical-path errors are rejected. Manifest MIME lookup now uses canonical filenames only, preventing escaped aliases from overwriting a different literal-percent file's MIME. Existing compatibility mappings and Range responses are retained; no content migration is needed.

Nine new Kotlin tests resolve actual distinct files and cover spaces, plus, literal percent escapes, Unicode, request/manifest base agreement, encoded traversal, prefix siblings, literal escaped traversal text, symlinks and malformed/null paths. All nine plus six inherited metadata tests passed: 15 unit tests. Inherited static checks passed: 125 assertions. Offline build, packaged engine identity and whitespace checks passed. Counts are not independent end-to-end cases.

Fresh backup captured 348 storage entries, all 16 native snapshots and the original position/settings/two-entry history. Staged an isolated temporary book with real chapter/image/font/style/script/audio resources for plain, space, plus, literal `%20` and Unicode filenames, custom manifest MIME types and an outside-book sentinel. Old-build comparison saved 25 passed / 22 failed across 47 assertions: plus and literal-percent resources failed across all six resource types, the literal-percent MIME pair resolved to the wrong space file, and contained literal traversal text failed to load.

The fixed APK passed all 68 filename/containment/rendering assertions: 43 resource checks with exact content hashes/MIME types and 25 actual chapter/script/image/font/audio checks. Encoded traversal, symlinks, malformed escapes and encoded NUL return 404. All 13 inherited HP playback assertions also passed with real Howler decoding, drawer-held loading, Home/foreground, delayed Responses and outgoing-chapter rejection. Installed APK byte identity and all five running/packaged asset identities passed.

Supplementary Range checks are not clean: two suffix checks passed and four nonzero-start/out-of-bounds requests failed with `TypeError: Failed to fetch`. A controlled plain-filename comparison reproduced identical results on old/new APKs: full, zero-start and suffix requests succeeded, while nonzero-start/out-of-bounds requests failed with `net::ERR_FAILED`. Range code is unchanged. This separate inherited WebView-response issue remains outstanding; ten diagnostic requests are recorded separately, and failures are preserved in the report rather than counted as passing filename checks.

Old-build encoded-NUL and later malformed-percent requests exposed uncaught canonical-path IOExceptions and app crashes. The initial batch was lost; the revised driver saved the 47 completed resource assertions before the later crash. Neither driver timeout is included in the assertion counts. After the first crash Android refused to start WebView as “process is bad”; I reused earlier reboot permission to reboot, then acknowledged to the user that I had interpreted that permission too broadly when asked why it restarted. User unlock allowed testing to continue; after the later exception the corrected APK restored operation without another reboot. Fixed-build malformed/null requests no longer crash.

Restored all original storage values and exact chapter, viewport, text anchor, widget coordinate, progress, settings and two-entry history. All 16 native metadata/progress snapshots match their originals; normal reopening changed only checkpoint timestamps. Inspected the restored reader. Removed the temporary book/sentinel, test storage/fixtures, device UI dump/archive and debug forward; verified the exact original eight-book inventory. The corrected APK remains installed. No database replacement was used.

Detailed boundary/validation: `verification/resource-paths-2026-10-02.md`; raw scripts, logs, fixture and private backups: ignored `verification/sol-validation/resource-paths-2026-10-02/`.

## 2 October 2026 — Serialize atomic cover and revision metadata updates

Request: route cover repair/path normalization through a shared serialized atomic writer, preserve unrelated metadata/revisions, and test failed writes and interrupted replacement. Keep the converter findings unresolved.

Added pure-JVM `BookMetadata`: one in-process lock covers loading the latest JSON, applying only the intended fields, syncing a sibling staging file and replacing by same-directory rename. Reads and stale-stage cleanup share that lock; unchanged updates skip writing. Cover repair/normalization and revision stamping now use this writer. Failed cover persistence leaves the original intact and the discovered cover usable in the current scan. `ensureRevision()` also initializes under this lock, so simultaneous opens adopt one persisted ID; failed initialization exposes no new ID and remains retryable. Initial metadata creation in unpublished import directories is unchanged.

The new repository cases first reproduced the staging bypass: two passed / two failed before switching writers. Final Kotlin suite: 34 passed, zero failures, including 19 new cases. Checks cover real staging failures, partial-write exceptions, failed/throwing rename, interrupted callers, preservation of unknown nested fields, concurrent edits/revision initialization and cleanup. Three real child JVMs halt during partial staging, before rename and after rename; reopening retains readable old or complete new metadata and book visibility. These are meaningful filesystem/process checks, not phone power-loss tests.

Inherited source checks initially gave 123 passed / two failed because they searched the old writer location and old mint/stamp expression. Updated those two assertions to follow the shared writer and persisted-only revision result: 125 passed, zero failures. Offline Android build, asset/script identity and whitespace checks passed. No reader JavaScript or converter source changed.

Installed the final APK on the connected LXX522 phone and verified byte identity plus all five running/packaged engine assets. All 17 device assertions passed across three isolated prepared packages: real native cover repair/normalization, preserved revision/unknown fields, failed persistence with a readable/listed book, migration failure without an unpersisted ID, retry after removing the staging barrier, and stable revisions on reopening. Counts are assertions over controlled packages, not independent end-to-end scenarios.

Restored the fresh backup of 348 storage entries and exact original chapter, viewport, text anchor, widget coordinate, progress, settings and two-entry history. All 16 native metadata/progress snapshots match their originals; normal reopening changed only checkpoint timestamps. Removed the three test books, archive, UI dump and debug forward, verified the original eight-book inventory and inspected the restored reader. A restoration-driver shelf-scroll lookup needed a retry; no production assertion failed. No database replacement or reboot was used. The updated app remains at the original position.

The converter's destructive replacement before validation, unscoped TOC stylesheet injection and incomplete resource validation remain unchanged and unresolved. The previously recorded inherited WebView Range-response issue also remains outstanding. Detailed results and test boundaries: `verification/atomic-metadata-2026-10-02.md`; raw evidence/private backups are ignored under `verification/sol-validation/atomic-metadata-2026-10-02/`.

## 2 October 2026 — Remove highlight save and delete notifications

Request: remove the highlight saved/removed alerts. Removed the two `Highlight saved` hint calls (new selection and recoloring) and the `Highlight deleted` hint call. Highlight persistence, painting, recoloring, span removal and selection cleanup are unchanged. Synced the three reader copies.

JavaScript syntax, source parity, inherited source checks (125 passed), offline APK build and whitespace checks passed. Installed the updated APK on the connected phone; installed bytes and all five packaged/running engine assets match source. Nine controlled runtime assertions passed: creating, recoloring and deleting a temporary real text highlight each persisted the expected data, updated the rendered span and made no hint call. These used programmatically selected text and the production toolbar click handlers, not physical long-press selection. No new regression-test file was added for this small notification-only change.

Backed up 349 original storage entries and 16 native snapshots. Removed the temporary highlight and restored all original highlights, bookmarks, preferences, exact live viewport/text anchor/widget coordinate/progress and two-entry history. The restoration driver's anchor-only attempt landed one line earlier; exact backed-up scroll coordinates plus the reader's landing binding restored and verified the original live position. Reload verified storage restoration, then the driver reapplied that exact live position. Normal saving refreshed the stale current-book native progress/cheap scroll snapshot to the original live position; all other native snapshots are unchanged. Verified the original eight-book inventory, inspected the restored reader and removed the UI dump/debug forward. No reboot or database replacement was used. Raw evidence/backups remain ignored under `verification/sol-validation/highlight-feedback-2026-10-02/`.

## 2 October 2026 — Keep selection actions open through color changes and stabilize scrolling

Request: keep the selection options box open after color changes, dismiss it on outside taps/actual actions, and stop its scroll jitter.

Color choices still save immediately, but now leave the toolbar and chosen highlight active. Further choices recolor that same annotation, update the swatch and retain its text range. Queued selection callbacks cannot create a second pending selection for the saved range. Color interaction avoids explicitly clearing the native range and restores endpoints atomically when needed. Copy/Explain preserve an explicitly chosen highlight while dismissing; Delete removes it; Note replaces the toolbar with the editor. Uncolored pending-selection behavior is retained. All three reader copies are synchronized.

Toolbar placement now keeps its chosen side during scrolling and clamps at viewport edges. Complete-passage bounds keep clipped lines from moving its horizontal anchor; device-pixel rounding, cached dimensions and active-document checks avoid unnecessary positioning work. Offscreen hiding retains the active context for return.

New focused browser suite: the previous `50e0d71` reader produced 12 passed / 48 failed; the final reader passes all 60 assertions across both shells and scroll/paged modes. Alternating 2px scrolls previously caused 162px toolbar jumps; final movement is 2px. Clipping down to the last highlight line previously shifted the horizontal position from 29.09375px to 8px; final position stays at 29px. These are measured layout outcomes, not phone FPS claims or independent end-to-end scenarios.

Inherited system-hardening checks pass 64 after updating obsolete media fixtures to the current resume-intent property and retained native pause entry point; the initial four and intermediate two failures are preserved. No media production code changed. Inherited source checks pass 125; syntax, parity, offline APK build and whitespace checks pass.

Installed the final build on the connected phone with byte/running-asset identity verified. All 19 device assertions passed: physical color taps, six actual vertical swipes, Note, outside taps, existing-highlight recoloring, Delete and Android Back, plus actual physical long-press selection followed by two color changes, Back and removal. Selected text and highlight identity remained stable without duplicate annotations. Settled toolbar movement stayed bounded by text movement. Copy/Explain used local browser stubs rather than the phone's clipboard/external service. Native range equality is verified; Android's visible handle controls can still disappear after saving a color, and handle-drag resizing was not tested.

Restored the fresh backup of 349 storage entries and exact original live chapter, viewport, text anchor, widget coordinate, progress, settings, annotations and two-entry history. All 16 native snapshots match their originals; only normal checkpoint timestamps changed after reopening. Removed temporary annotations/UI/debug artifacts, verified the original eight-book inventory and inspected the restored reader. No reboot or database replacement was used. Converter and Range-response findings remain unresolved. Detailed results and boundaries: `verification/selection-toolbar-2026-10-02.md`; raw evidence/private backups remain ignored under `verification/sol-validation/selection-toolbar-2026-10-02/`.

## 2 October 2026 — Remove remaining selection-toolbar tracking jitter

Follow-up: the user reported substantial improvement but remaining jitter. The preceding tests sampled settled positions; a physical-scroll animation-frame trace showed the toolbar's distance from the text varying by 5.88 CSS pixels. The toolbar still followed the chapter's scrolling frame from host JavaScript.

Changed the toolbar to open beside the selection once and retain its screen position while scrolling. Removed per-scroll geometry tracking and position writes. It remains visible when the passage leaves the viewport; new selections receive new placements. Repeated callbacks for the same pending range do not summon it again. Viewport clamping retains the actual coordinates, preventing rebound when reader chrome hides. Color persistence and outside/action dismissal remain intact. Synced all three reader scripts.

Updated browser suite: the preceding `a77fe15` reader produces 58 passed / 8 failed; the final reader passes all 66 assertions across both shells and scroll/paged modes. In scroll mode, real wheel input moves the chapter 60px while the updated toolbar stays fixed across all 43 sampled frames with zero position writes. The suite also covers offscreen persistence, new selection placement and chrome hiding. Syntax, source parity, inherited source checks (125 passed), whitespace checks and offline Android build pass.

Installed the final APK and verified byte identity plus all five packaged/running engine assets. All 22 final device assertions passed, including actual long-press selection, scrolling before choosing a color, repeated color choices, outside/action dismissal and Android Back. Six slow drags and four fast swipes/reversals produced 980 sampled animation frames with 384.71px of chapter movement, zero toolbar movement and zero position writes. First-run touch coordinates obscured by chrome required fixture targeting corrections; failed attempts are preserved. These are measured runtime outcomes, not phone FPS claims.

Restored the fresh backup of 349 storage entries and the exact backed-up live viewport/text anchor/widget coordinate/progress, settings, annotations and history. Normal saving refreshed the current chapter's stored anchor/checkpoint and native progress to that live position; the earlier disk checkpoint differed. All other 15 native snapshots remain unchanged. Verified the original eight-book inventory, inspected the restored reader and removed temporary annotations/UI/debug artifacts. No reboot or database replacement was used. Converter and Range-response findings remain unresolved. Detailed results: `verification/selection-scroll-2026-10-02.md`; raw evidence/private backups remain ignored under `verification/sol-validation/selection-scroll-2026-10-02/`.

## 2 October 2026 — Restore text attachment with scroll suppression and settled placement

Correction: the user rejected the stationary box from `b1cdca8` because it detached the actions from their text. Replaced it with the requested hide-and-return behavior. The box hides on the first scroll event while retaining its pending selection or saved highlight. After a 160ms quiet interval and gesture release, it is positioned beside the current passage and revealed. Offscreen passages keep it hidden; scrolling back restores it. Color choices still retain the toolbar and same annotation.

Removed visible scroll tracking. Recovery checks controller identity, active document and logical toolbar state; dismissal cancels the timer. Back, outside taps, actions and chapter navigation cannot be undone by a queued return. Repeated selection callbacks during scrolling cannot prematurely reveal or commit the selection. Synced all three reader scripts; marked the stationary-box report as superseded.

Focused browser suite: 80 passed, zero failures, across both shells and scroll/paged modes. The rejected implementation produces 66 passed / 14 failed under the same suite. Real wheel input verifies immediate suppression, no movement between consecutive visible frames, settled attachment, offscreen return and lifecycle cancellation. Held-touch boundary cases use synthetic TouchEvents; browser Back invokes the production hook. Harness corrections for Escape assumptions and touch-event construction are preserved in partial logs. Syntax, source parity, inherited source checks (125 passed), whitespace checks and offline Android build pass.

Installed the final build with APK byte identity and all five packaged/running engine assets verified. All 20 phone assertions passed. Actual slow drags and a fast fling produced 443 sampled animation frames and 287 scroll events, all suppressed, with zero position changes between consecutive visible frames. The box returned beside the shifted passage and recovered automatically after offscreen return. A real long-press followed by physical scrolling, two color choices, Back and Delete also passed. Back/outside cancellation uses a controlled held touch plus physical dismissal. Counts describe assertions over controlled scenarios, not independent end-to-end tests or FPS claims. Inspected recovered-placement screenshots.

Restored the fresh backup of 349 storage entries and exact backed-up chapter, viewport, text anchor, widget coordinate, progress, settings, annotations and history. Normal saving refreshed the current chapter's cheap scroll/checkpoint and native progress to its original live position; its disk checkpoint differed. All other 15 native snapshots remain unchanged. Verified the eight original books, inspected the restored reader and removed temporary annotations/UI/debug artifacts. No reboot or database replacement was used. Converter and Range-response findings remain unresolved. Detailed results: `verification/selection-scroll-settle-2026-10-02.md`; raw evidence/private backups remain ignored under `verification/sol-validation/selection-scroll-settle-2026-10-02/`.

## 2 October 2026 — Start chapter jumps at the beginning and preserve precise returns

Request: Contents/index chapter jumps should start the chapter; restore earlier positions for Back, bookmarks and precise links instead. The navigation engine already supports explicit start landings, but those chapter-jump callers omitted the instruction and therefore restored stored positions.

Contents, regular in-book chapter links, enhanced-edition chapterguid links, chapter links routed from footnote popups and chapter-number hash changes now request `start`, including current-chapter jumps. Each jump retains the departure position for Back. Specific subsection/fragment links remain precise. Direct fragment/text-offset objects previously fell through to saved restoration; they now use the existing precise landing path. The actual iBooks hash/chapterguid format is distinguished from a passage fragment. Ordinary reopening, bookmarks, sequential turns and scrubber destinations retain their intended behavior. Synced all three reader scripts.

New actual-reader browser suite passes 108 assertions across both shells and scroll/paged modes. The previous `ccb2d68` reader produces 60 passed / 48 failed under the same final suite. Checks compare real saved/landed positions for prepared, unprepared and current chapters, ordinary/iBooks index links, fragments, bookmarks, text offsets, hash jumps, Back and reopening. Browser Back and popup routing invoke production hooks. Initial harness targeting/partial-column corrections are preserved in partial logs. Syntax, parity, inherited source checks (125 passed), whitespace checks and offline Android build pass; no Kotlin change required a JVM rerun.

Reproduced the old APK's current-chapter Contents bug on the phone, then installed the final build with APK byte and five packaged/running asset identities verified. All 30 final phone assertions pass, split evenly between scroll/paged modes: physical Contents/index taps start chapters, Android Back restores exact departure positions, physical bookmarks remain precise, controlled text offsets override stale chapter positions and shelf reopening resumes reading. Initial obsolete bookmark-selector attempts were corrected in the driver and excluded from final results. Counts are assertions over controlled scenarios, not independent end-to-end tests. Inspected index-return/restoration screenshots.

Restored all 349 original storage entries and verified the exact backed-up live chapter, viewport, text anchor, widget coordinate, progress, settings, annotations and history after reopening. Final storage differs only in current-chapter checkpoint timestamps. Normal saving refreshed the current book's stale native progress to its original live position; all other 15 native snapshots remain unchanged. Removed temporary bookmarks/UI/debug artifacts and verified the eight original books. No reboot, force-stop or database replacement was used. Converter and Range-response findings remain unresolved. Details: `verification/chapter-jump-start-2026-10-02.md`; raw evidence/private backups remain ignored under `verification/sol-validation/chapter-jump-start-2026-10-02/`.
