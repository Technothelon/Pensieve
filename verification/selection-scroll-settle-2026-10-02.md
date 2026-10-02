# Selection toolbar follows the text after scrolling — 2 October 2026

The user rejected the stationary toolbar from `b1cdca8`: it removed movement but detached the actions from their passage. This replaces that behavior with the requested hide-and-return interaction.

The first scroll event hides the toolbar using visibility while retaining its selection/highlight context. Each further event resets a 160ms quiet timer. A held pointer or touch prevents return during a pause within the gesture. After scrolling settles, the reader checks the current selection and chapter, recalculates placement beside the passage while the box is invisible, then reveals it. Offscreen text keeps the box invisible; scrolling back automatically restores it. There are no position updates while the box is moving visibly. Color choices still keep the toolbar open and update the same highlight.

Dismissal cancels pending recovery. The callback also checks its controller identity, current document and logical toolbar state, so Back, an outside tap, an action or chapter navigation cannot be undone by an obsolete timer. Prepared inactive chapters cannot suppress the active selection. All three reader copies are synchronized.

The actual-reader browser suite passes **80 assertions**, across both shells and scroll/paged modes. The rejected `b1cdca8` reader gives **66 passed / 14 failed** under the same suite. New scroll checks cover real wheel input, suppression on every scroll event, no position changes between consecutive visible frames, return at the text's new position, pending and saved selections, offscreen return, partial visibility, held-gesture pauses, dismissal and chapter changes. Color persistence and Copy/Delete/Note/Explain checks remain. Held-touch boundary cases use synthetic TouchEvents; browser Back uses the production Back hook. Early harness corrections replaced an unsupported selection-Escape expectation and fixed TouchEvent payload/construction errors; partial logs are preserved rather than counted as successful runs.

JavaScript syntax, inherited source checks (**125 passed**), source-copy parity, Git whitespace checks and the offline Android build pass. The installed APK matches the local build byte for byte: SHA-256 `6c20e9eb6fcdc87c3006981b4e320b2ce980bbbe6d25037299905b09b4f2fbbb`. All five packaged and running engine assets match source.

All **20 phone assertions passed** on the connected LXX522 / Android 15 phone in the real enhanced Chamber chapter. Fourteen checks begin with a controlled DOM range and use physical color taps, slow drags, a fast fling, existing-highlight taps, Back, Delete and an outside tap. Geometry checks independently compare toolbar edges with the passage's rendered bounds; recovered positions are within one CSS pixel of the intended 12px gap.

| Physical gesture | Sampled animation frames | Scroll events | Chapter movement | Visible position jumps |
| --- | --- | --- | --- | --- |
| Slow drag with a pending selection | 142 | 94 | 77.06px | 0 |
| Slow drag with a saved highlight | 148 | 90 | 58.24px | 0 |
| Fast fling with momentum | 153 | 103 | 687.65px | 0 |

The toolbar was invisible on all 287 recorded scroll events. It returned beside the shifted passage after motion, stayed hidden when fully offscreen and returned automatically on scrolling back. Back/outside cancellation checks deliberately hold a synthetic touch during suppression and use physical dismissal, making the queued-return boundary deterministic. No highlights are saved merely because scrolling stops.

Six additional assertions start with an actual physical long-press on a visible body word. Two physical scroll gestures hide and restore that pending native selection; two color changes retain one highlight and its toolbar; Android Back preserves history and the saved highlight; physical Delete removes only the temporary annotation. These are runtime assertions over controlled scenarios, not 20 independent end-to-end tests or a compositor frame-rate benchmark. Native handle resizing after saving remains outside these checks. Copy/Explain use local browser stubs rather than the phone's clipboard or external services. Inspected screenshots of both recovered placement and offscreen return.

Restored all 349 original storage entries through WebView storage APIs, then verified the exact backed-up chapter, viewport, text anchor, widget coordinate, progress, preferences, annotations and history after reopening. Normal saving refreshed the current chapter's cheap scroll/checkpoint and native progress to its backed-up live position; that live position differed from the earlier disk checkpoint. All other 15 native metadata/progress snapshots are unchanged. Verified the original eight-book inventory, inspected the restored reader and removed temporary annotations and device UI/debug artifacts. No reboot or database replacement was used.

The earlier stationary-box report is historical and superseded by this implementation. Converter and Android Range-response findings remain unchanged and unresolved. Raw frame traces, screenshots, logs, fixture drivers and private backups remain ignored under `verification/sol-validation/selection-scroll-settle-2026-10-02/`.
