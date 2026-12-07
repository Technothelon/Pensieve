# Shared drawer visibility verification — 1 October 2026

## Current state and completed migration

The reported Escape defect referred to an earlier reader version. The synchronous drawer fix in `95a59c1` already migrated Escape in `reader-ui.js` and the reader's Back handler to `isDrawerOpen()`. Playback permission also already used that helper. The remaining independent check was in the toolbar auto-hide callback: it read `tocEl.classList.contains("open")` directly.

Replaced that last check with `isDrawerOpen()` and documented the helper's state convention. The drawer's `hidden` property remains false after its first opening so the layout stays cached; the `open` class represents whether it is open. Escape, Back, toolbar auto-hide and playback now all read that state through the same helper. Audited the shared reader scripts and synchronized both shells and Android engine assets. The only drawer `hidden` access in production JavaScript is the assignment that preserves its layout; the only direct `open`-class read is inside the helper.

The previous toolbar check already produced correct visible/hidden behavior. This change completes centralization rather than claiming a new toolbar behavior defect or re-fixing Escape.

## Runtime checks

Expanded `verify-drawer-lifecycle.cjs` to observe calls to the shared helper while preserving its original decision. It runs actual reader/UI code in both shells and checks:

- Escape before the first drawer opening: no widget resume callback.
- Escape after opening and closing, when `hidden` is false: repeated presses do not close or resume again.
- Back on the open drawer: closes drawer/backdrop; subsequent Back on the closed drawer neither consumes the event nor resumes widgets. Chapter jump-history return still works.
- Playback eligibility: consults the helper, denies an open drawer and permits the active chapter with a closed, laid-out drawer.
- Toolbar auto-hide: the real 4.5-second deadline leaves the toolbar visible with an open drawer; another real deadline hides it after closing. Observations do not call the helper themselves, so they cannot be mistaken for calls from the timer.
- Existing rapid toggles, synchronous backdrop state, close button, backdrop click, chapter selection and callback ordering.

Before migration, 46 assertions passed and four failed because the toolbar callback bypassed the helper. The observed toolbar visibility was already correct; these four failures establish the incomplete migration, not four separate visual bugs. After migration, all 50 passed.

Expanded `verify-widget-playback.cjs` with repeated Escape and Back after closing the drawer while two real widget frames are active. Across both shells and browser/native-resolver modes, neither action makes another instrumented media `play()` call; existing playback stays active. The inherited checks continue to cover open-drawer suppression, late widget loading, visibility thresholds, background/foreground transitions, native permission before and after asynchronous fetches, and active/prepared/outgoing chapters.

| Script | Passed assertions |
| --- | ---: |
| `verify-drawer-lifecycle.cjs` | 50 |
| `verify-widget-playback.cjs` | 122 |
| `verify-drawer-swipe-and-paged.cjs` | 58 |
| `verify-muse-fixes.cjs` | 125 |
| Total for this round | 355 |

Zero failures. These are browser assertions, instrumented media/integration checks and inherited static checks, not 355 independent end-to-end tests. Validation was focused on the changed drawer/toolbar path and related input/playback behavior.

The Back test invokes `window.__handleBack()`, the handler used by `ReaderActivity.onBackPressed()`. It verifies the reader's handling and returned boolean in Chromium. It does not simulate an Android key event on a physical phone. Media playback is instrumented; native mode exercises the real reader blob-resolution code without a device or codec.

Offline Android `assembleDebug`, JavaScript syntax, source-copy parity and Git whitespace checks passed. All five engine files in the rebuilt `Pensieve-Reader-Test.apk` match primary source. ADB lists no connected device, so this round did not install the APK or retest physical Android Back/WebView behavior.

Raw logs are ignored under `verification/sol-validation/`, using the `drawer-visibility` prefix.
