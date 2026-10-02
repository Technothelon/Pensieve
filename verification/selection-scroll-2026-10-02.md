# Remaining selection-toolbar jitter — 2 October 2026

Superseded: the user rejected this stationary-box behavior. The replacement hides during scrolling and returns beside visible text; see [the scroll-settling follow-up](selection-scroll-settle-2026-10-02.md). The measurements below describe the earlier implementation.

The previous fix removed large placement jumps, but the user still saw jitter. Its scroll tests sampled settled positions. Sampling during physical scrolling on the phone showed that the host toolbar's distance from the selected text varied by 5.88 CSS pixels while JavaScript followed the chapter's scrolling frame.

The toolbar now opens beside the selected passage and retains its screen coordinates for that selection. Removed its chapter/host scroll listeners and scroll animation callback. It stays visible if the passage scrolls offscreen. A new selection receives a new placement; color changes retain the same toolbar and annotation. Outside taps and actual actions dismiss it as before. Repeated gesture callbacks for an unchanged pending range do not summon it again.

Viewport changes can clamp the controls to accessible screen bounds. The cache retains the actual clamped coordinates, so hiding reader chrome cannot make it rebound toward an earlier unclamped position. All three reader scripts are synchronized.

The updated browser suite runs the actual reader in both shells and scroll/paged modes. Action checks cover recoloring, persistence, duplicate prevention, Copy/Delete/Note/Explain and outside dismissal. Scroll-mode checks additionally use real wheel input with animation-frame sampling and observe position writes, small reversals, clipped/offscreen passages, new-selection placement and chrome hiding. The previous `a77fe15` reader produces **58 passed / 8 failed** under this suite; the final reader passes **66 / 66**. Those eight failures reflect the deliberately changed stationary-toolbar behavior, not eight independent bugs.

| Same browser wheel sequence, each shell | Previous reader | Updated reader |
| --- | --- | --- |
| Chapter scroll range | 60px | 60px |
| Toolbar vertical range across 43 sampled frames | 60px | 0px |
| Toolbar position writes during scrolling | 4 | 0 |

JavaScript syntax, source parity, inherited source checks (**125 passed**), Git whitespace checks and the offline Android build pass. The final installed APK matches the local build byte for byte: SHA-256 `a1546245f9bf4befdcafa8521fca7ee48a0f09ce4123d4793735eac78f900114`. All five packaged and running engine assets match source.

All **22 final phone assertions passed** on the connected LXX522 / Android 15 device in the real enhanced Chamber chapter. Six slow drags and four fast swipes with reversals produced 980 sampled animation frames: the chapter moved through 384.71 CSS pixels while both toolbar coordinates remained constant, with zero position writes. Visibility, annotation identity and selected text remained intact throughout those frames. Physical color taps, Note, existing-highlight recoloring, outside taps, Delete and Android Back also passed. A real long-press followed by physical scrolling before choosing a color retained the pending native selection and fixed toolbar; two color changes, Back and removal then passed.

Two first-run touch checks used passage coordinates obscured by reader chrome. Centering the highlighted span before tapping and choosing a visible body word corrected the test targeting; the failed attempts remain in raw evidence. Copy/Explain use local browser stubs, so no phone clipboard or external service was invoked. These are runtime assertions over controlled interactions, not independent end-to-end scenarios or a compositor frame-rate benchmark. Native handle resizing after saving a color remains outside these checks.

Restored the fresh backup of 349 storage entries through WebView storage APIs and verified the exact backed-up chapter, viewport, text anchor, widget coordinate, settings, progress and history. All annotations, bookmarks and preferences match. Normal saving refreshed the current chapter's stored anchor/checkpoint and native progress to the backed-up live position; that live position differed from its earlier disk checkpoint. All other 15 native metadata/progress snapshots remain unchanged. Removed temporary annotations and device UI/debug artifacts, verified the original eight-book inventory and inspected the restored reader. No reboot or database replacement was used.

The stationary toolbar is an intentional behavior change: it keeps its initial screen position while the text moves, including when the selected passage leaves the viewport. The recorded converter and Android Range-response issues remain unchanged and unresolved. Raw logs, frame traces, screenshots, fixture drivers and private backups remain ignored under `verification/sol-validation/selection-scroll-2026-10-02/`.
