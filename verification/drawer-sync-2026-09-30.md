# Synchronous drawer/backdrop verification — 30 September 2026

## Change and regression evidence

`setDrawerOpen()` now changes drawer visibility state and backdrop class/hidden state in one synchronous call. Both surfaces are set before widget pause/resume or list-rendering callbacks. Removed the double `requestAnimationFrame` that showed the backdrop and the obsolete 230ms hide timer. Escape and the overlay Back handler use the shared `isDrawerOpen()` predicate. Both reader shells and Android assets are synchronized.

The first run of `verify-drawer-lifecycle.cjs` against the previous implementation produced 34 failures across the two shells. It reproduced the queued backdrop-open callback running after drawer close, delayed backdrop hiding and Escape acting on an already closed drawer. With the fix, 40 assertions passed. The harness runs actual reader/UI code, inspects same-task state and computed visibility/hit targets, then waits through animation frames and the former timer window. It preserves original media lifecycle functions while observing the state at their entry.

| Script | Passed assertions |
| --- | ---: |
| `verify-drawer-lifecycle.cjs` | 40 |
| `verify-widget-playback.cjs` | 114 |
| `verify-drawer-swipe-and-paged.cjs` | 58 |
| `verify-muse-fixes.cjs` | 125 |
| `verify-muse-three-frames.cjs` | 10 |
| `verify-muse-timing.cjs` | 96 |
| `verify-swipe-freeze-and-prefetch.cjs` | 18 |
| `verify-system-hardening.cjs` | 64 |
| Total | 525 |

Zero failures. These are mixed browser behavior/integration and static assertions; the 125-check Muse script remains a source/file consistency suite. The playback suite instruments media methods. Two inherited static assertions were updated because they explicitly required the removed implementation. The new behavioral regression supplies the evidence for this fix.

Offline `assembleDebug` passed. JavaScript syntax and Git whitespace checks passed. All five packaged engine files match source; the running Android reader and UI were also verified against source.

## Physical Android checks

Device: LXX522, Android 15 / API 35, System WebView 153.0.8010.36. Updated `com.bookshelf.reader.parity` in place, retaining imported books, and opened Chamber of Secrets through the native bookshelf.

Seventeen separate device assertions passed:

- Physical Contents and close-button taps updated both surfaces together.
- Same-task open-close-open preserved the final requested tab through subsequent frames and the former hide-timer window.
- Android Back closed the open drawer and backdrop while retaining the active chapter; the backdrop stayed closed afterward.
- Twenty same-task open-close cycles ended closed, with no orphan backdrop after frames/timers.
- A physical backdrop tap closed both surfaces.
- Physical Contents selection moved from spine index 8 to 9 with both surfaces closed; Android Back returned through jump history to index 8.
- Every observed drawer/backdrop DOM update was paired. The installed reader and UI matched the updated source.
- Original viewport and progress restoration passed before and after storage cleanup.

Physical interactions used ADB input events. CDP drove the deterministic same-task stress sequences and inspected actual WebView DOM state; reader functions were not replaced. The assertions include setup, source identity and restoration checks, so they should not be described as seventeen independent end-to-end scenarios. This round did not repeat the prior real-video decoding/lifecycle checks or investigate the deferred translucency report.

## Reading-position preservation and cleanup

Saved the current APK, local-storage values and reading position before updating. Android Back restored the original state exactly: chapter 8, scrollY `3092.352783203125`, Howler widget y `1225.5146484375`, progress fraction `0.07270137024105149` and an empty jump-history stack. Restored storage values touched by navigation through the live WebView storage API and synchronized native progress. Imported book content was untouched.

Removed the observation instrumentation, temporary UI dump and ADB debug-port forward. The updated app remains installed, open at the original reading position. No database-file replacement or reboot was needed in this round.

Raw samples, scripts, screenshot, logs and local backups are ignored under `verification/sol-validation/drawer-sync-phone-2026-09-30/`. Browser and build logs are under `verification/sol-validation/` with the `drawer-sync` suffix.
