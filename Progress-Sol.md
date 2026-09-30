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
