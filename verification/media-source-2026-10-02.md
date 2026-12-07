# Media-source resolution fix — 2 October 2026

Fixed the inherited resolver failure where changing a video source during a pending fetch left playback awaiting the obsolete promise. This is separate from the hidden-document pause fix in `ccc127c`.

## Change and behavior

Each media element now owns a pending request with its declared source, generation, abort controller and promise. Source changes invalidate that request before cancelling it. A completed fetch can assign a blob only while it still owns the current request and generation. Cleanup compares promise identity, so an obsolete success or failure cannot clear a newer pending request.

Outstanding playback callers follow the current source after cancellation or obsolete completion. A current-source failure rejects and releases the pending state, permitting a later retry. Native playback requires the current source to be ready and the shared playback-eligibility check to pass after resolution. If a source changes while the drawer is open, the replacement waits until playback is eligible before fetching or playing.

Repeated installation, including insertion of a replacement `<source>` element, retains the original resolver closure and its cancellation/state bookkeeping. Resolved-source replacement still revokes its previous blob; document-owned blob cleanup remains in place. The shared script is synchronized across `HP-Library`, `original-theme` and Android engine assets.

## Browser regression and build

Added `verify-media-source.cjs`, loading the actual reader and widget documents in both shells with native resolution enabled. Fetch scheduling and media playback are instrumented; these tests exercise the production resolver and permission checks, rather than a video decoder.

The initial regression batch against the old code produced **10 passed / 32 failed**. Both shells fetched only the old URL, and obsolete completion could reach native playback with readiness still false. The final expanded suite passes **62 assertions** covering:

- Replacement during delayed fetching, with repeated callers sharing one current request.
- Obsolete success and failure arriving while a newer request remains pending.
- Real cancellation semantics, and deliberately late completion despite cancellation.
- HTTP and network failure followed by successful explicit retry.
- A → B → A source changes, checking generation as well as URL identity.
- An original caller following replacement without a second playback attempt.
- Replacement after successful playback, including old-blob revocation.
- Changes to `<source src>` and replacement source-element insertion.
- Replacement while the drawer remains open, app pause/resume, and completion after the drawer reopens.

The controlled fetch harness deliberately permits late responses after an aborted signal in the identity cases. Its instrumented native method records an invalid unready call without redispatching a play event, keeping the old implementation's recursive retry failure bounded and observable.

| Focused check | Result |
| --- | ---: |
| Media-source resolver | 62 passed |
| Existing widget playback | 162 passed |
| Drawer lifecycle | 50 passed |
| Inherited static checks | 125 passed |
| Total browser/static assertions | **399 passed, zero failed** |

These are assertions across repeated integration cases, not 399 independent end-to-end scenarios. Offline Android `assembleDebug`, JavaScript syntax, shared-source parity and Git whitespace checks passed. All five packaged engine assets match source.

## Physical Android verification

Updated the existing installation on LXX522 / Android 15 / API 35, retaining all eight imported books. The installed APK matches the local build byte-for-byte (SHA-256 `b99b1059a33db6860ea68f3dd46e86b37c7ad9b15b5da2f5e93e4f43ea971a20`); all five running engine assets match source.

**14 source-resolution assertions passed** in the real WebView. A temporary muted video inside the authored Howler widget used its two actual MP4 resources. The production resolver and decoder remained unchanged. The test delayed delivery of successful native Responses, intentionally allowing obsolete delivery after cancellation to verify the ownership guard independently of abort support.

Replacement fetched the new resource while the old response remained held. Delivering the old response neither installed a blob nor started playback, and another play attempt shared the current fetch. Releasing the new response completed all callers and advanced real decoded frames using only the new source. An injected HTTP 503 rejected without playback; an explicit same-source retry fetched again and decoded successfully.

Physical drawer taps and actual Android Home/Recents input verified replacement while the drawer remained open: no new fetch or playback began, and obsolete completion left the replacement unresolved. Closing started the current fetch. Reopening before its delivery kept the resolved video paused at time zero with no frame advancement after poster decoding settled. Closing again resumed real decoding without another fetch.

**All 13 existing phone playback assertions also passed**, including authored widget loading behind the drawer, play/resize/replay callbacks, Home/foreground cycles, delayed real MP4 Responses and retained outgoing-chapter rejection. These 27 device assertions are separate from the 399 browser/static assertions. Source changes and failures were deliberately driven through a runtime fixture; this round did not test new EPUB import, every widget/book, audible playback or screen locking.

One setup assumption was corrected: Howler removes its first video after the introduction. The fixture now reads both declared resources from the authored widget HTML instead of assuming both remain in the live DOM. No production change was needed for that behavior.

## Reading-state restoration and cleanup

Took a fresh backup of 348 local-storage entries, all 16 native metadata/progress snapshots, and the live reading position/settings/two-entry history before updating.

Restored storage through WebView APIs, reloaded, and verified the original Chamber spine index 9, “Mudbloods and Murmurs”: x/y 0, text anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, flow/theme/font scale and both history entries. All original saved values were restored; the final reopen changed only the current chapter's normal checkpoint timestamps. All 16 native metadata/progress snapshots match their originals, including Chamber's chapter 9 progress.

Removed the temporary video, fetch wrappers, runtime helpers, device UI dump and debug-port forward. Visually inspected the restored reader. The corrected build remains installed at the original reading position; no database replacement or reboot was needed.

Raw before/after logs, phone fixtures, screenshots, asset hashes and private backups remain ignored under `verification/sol-validation/media-source-fix-2026-10-02/`.
