# Hidden-document playback fix — 2 October 2026

Fixed the chapter-return playback failure reproduced in `phone-drawer-2026-10-02.md`. A retiring/prepared document's visibility callback previously called `pauseAllMedia()`, stopping the active chapter's video even though its playback permission remained true.

## Change

Extracted the existing recursive pause logic into `pauseDocumentMedia(doc)`. A hidden nested document now pauses its own audio/video and descendant iframe media, preserving the existing automatic-pause bookkeeping. `pauseAllMedia()` reuses that helper across the reader and retained chapter frames. Actual page/app hiding still invokes reader-wide pausing; the shared playback-eligibility predicate and drawer suppression are unchanged.

The shared reader script is synchronized across `HP-Library`, `original-theme` and Android engine assets.

## Browser regression and build

Expanded `verify-widget-playback.cjs` with scoped visibility checks using real chapter/widget documents and instrumented media. The harness controls document visibility to deliver the late callback deterministically. It checks that:

- A hidden retired chapter cannot pause the active chapter, while its two nested widget documents are paused.
- A hidden retired widget cannot pause an active chapter.
- Hiding one active widget pauses its own media without affecting an eligible sibling widget.
- Actual reader app/page lifecycle handlers still pause all active widgets and restore eligible playback afterward.

The pre-fix run produced **152 passed / 10 failed**, with failures in the three scope cases across both shells and browser/native-resolver modes. After the fix: **162 passed / zero failed**. The 40 additional assertions include positive controls and lifecycle checks; they are not 40 independent end-to-end scenarios. Native mode exercises the real asynchronous resolver with instrumented playback, rather than a decoder.

| Focused check | Result |
| --- | ---: |
| Widget playback | 162 passed |
| Drawer lifecycle | 50 passed |
| Drawer swipe/paged navigation | 58 passed |
| Inherited static checks | 125 passed |
| Total browser/static assertions | **395 passed, zero failed** |

Offline Android `assembleDebug`, JavaScript syntax, shared-source parity and Git whitespace checks passed. All five packaged engine assets match Android source.

## Physical Android verification

Updated the existing installation on LXX522 / Android 15 / API 35 / System WebView 153.0.8010.36, retaining all eight imported books. The installed APK matches the local build byte-for-byte (SHA-256 `e12abb865dc377a851174323f14aa8a533695c8fc8ae30d284668d1f7b48db41`); all five running engine assets match the corrected APK.

Repeated the previously failing sequence with the actual Howler MP4s:

- **Three physical Contents returns and three actual Android Back returns passed.** After every return, eligible media remained playing and decoded frames advanced during the sampled interval. No media methods were mocked.
- A supplementary diagnostic observed an actual hidden XML document callback during prepared-frame reuse, with the reader visible, drawer closed and another chapter active. The scoped helper ran for that inactive document while the active looping video advanced from **1,755 to 1,799 decoded frames over two seconds**. No synthetic visibility event was dispatched for this device check. The temporary observation wrapper was removed afterward.
- **All 13 existing phone playback assertions passed:** physical drawer suppression; direct play/resize/replay retries; actual Home/Recents background/foreground; authored widget loading behind the drawer; delayed delivery of successful native MP4 Responses; resumption after closing; and retained outgoing-chapter rejection.

Contents/Back/Home/Recents used device input. Widget positioning used CDP as setup. Reloading an authored widget and delaying delivery of original native fetch Responses deliberately controlled the asynchronous paths; asset reads, MP4 bytes and decoding remained real.

These device checks are additional evidence, separate from the 395 browser/static assertions. This round did not test new EPUB imports, every widget/book, audible output or screen locking.

## Reading-state restoration

Took a fresh backup for this fix rather than reusing the previous testing session's state. Saved 348 local-storage entries, all eight native metadata/progress pairs and the current live viewport/settings/history before updating.

Restored all original storage entries through WebView APIs and reloaded the reader. The final live state exactly matches the saved Chamber spine index 9, “Mudbloods and Murmurs”: scroll x/y 0, anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, original flow/theme/font scale and the existing **two-entry jump history**.

Normal reopening refreshed checkpoint timestamps and the active chapter's cheap scroll value from a stale 551.18px to the actual restored 0px viewport; its newer original anchor already represented that viewport. All settings, annotations/bookmarks and other saved positions remained unchanged. All eight native metadata files and the seven other books' progress snapshots match their originals. Chamber's native bookshelf snapshot had lagged on chapter 12 before testing; normal progress saving now matches the saved live reading state at chapter 9.

The corrected build remains installed at the restored position. Removed test wrappers, the device UI dump and debug-port forwarding. No database replacement or reboot was needed.

Raw logs, before/after regression evidence, phone scripts, screenshots and local backups are ignored under `verification/sol-validation/media-visibility-fix-2026-10-02/`.
