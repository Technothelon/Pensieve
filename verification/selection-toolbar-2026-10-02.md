# Selection toolbar persistence and scroll positioning — 2 October 2026

Color choices closed the selection toolbar immediately. During scrolling, its placement could also switch between above and below the passage at a one-pixel boundary, and its horizontal anchor changed when the last visible highlight line was narrower than the other lines.

## Resulting behavior

Choosing a color saves the highlight immediately and leaves the toolbar active. Further color choices recolor that same highlight, update the selected swatch and retain the selected text range. An outside tap closes it without saving a duplicate. Copy and Explain close it while retaining an explicitly chosen highlight; Delete removes that highlight. Note replaces the toolbar with the note editor. An uncolored pending selection retains its existing outside-tap, Copy and Delete behavior.

Pointer interaction with the toolbar prevents premature selection collapse. Saved highlights that still own the selected range are tracked separately, and queued selection callbacks cannot reinterpret the same range as a second pending selection. The color path avoids explicitly clearing the range; when repaint/focus changes its endpoints, it restores them atomically with `setBaseAndExtent()`.

The toolbar chooses above/below placement when the selection opens or changes. Scrolling retains that side and clamps its position within the viewport. Highlight geometry uses the complete passage rather than only currently visible lines. Coordinates are rounded to device pixels, dimensions remain cached, and inactive chapter scroll callbacks cannot reposition the active toolbar. Offscreen text temporarily hides the toolbar; scrolling back restores the same active context.

## Browser validation

New `verify-selection-toolbar.cjs` loads complete fixture chapters through both reader shells in scroll and paged modes. It uses real DOM selections, rendered highlight spans, actual visible toolbar button clicks, outside mouse taps and real chapter scroll events. Clipboard and external Explain destinations are local stubs; no content is sent externally.

The final checks against the previous reader at `50e0d71` produced **12 passed / 48 failed**. The updated reader passes **60 / 60**. These are repeated assertions across four shell/flow combinations, not independent end-to-end scenarios. Checks cover immediate persistence without duplicates, repeated color choices, range recovery after focus collapse, swatch state, recoloring existing highlights, Copy/Delete/Note/Explain dismissal, outside saving, clipping, offscreen return and reader errors.

Measured geometry in each shell:

| Controlled movement | Previous reader | Updated reader |
| --- | --- | --- |
| Alternating two-pixel scroll at the placement boundary | 162px toolbar jumps | 2px movement |
| Clipping the passage until only its last line remains visible | Horizontal position changes from 29.09375px to 8px | Stays at 29px |

These measurements establish removal of placement jumps; they are not phone frame-rate benchmarks.

The inherited system-hardening suite passes **64 assertions**. Its first run reported four obsolete media checks: it still expected `__autoPaused` and replaced the element's pause method even though native resolution retains the document's original pause entry point. Updated that fixture to observe the current entry point and resume-intent contract. Actual pause calls remain required; no media production code changed in this task. The intermediate four- and two-failure runs are preserved.

Inherited source checks pass **125 assertions**. JavaScript syntax, source-copy parity, offline Android build and Git whitespace checks pass. All three reader copies are synchronized.

## Physical Android validation

Installed the final APK on the connected LXX522 / Android 15 phone. Installed bytes match the local build, SHA-256 `073e84588857d64d8acfbf281ea01eb0883b9a5ed2a46c5d5a09d2e2dc0d96c3`. All five packaged and running engine assets match source.

All **19 device assertions passed**. Fourteen checks use a temporary range in the real enhanced Chamber chapter, with physical green/blue/pink color taps, six actual vertical swipes, Note, existing-highlight recoloring, outside taps, Delete and Android Back. The chapter moved during swipes, selected text and highlight identity remained stable, and settled toolbar movement stayed within the corresponding text movement plus two CSS pixels. Original annotations were preserved. Copy and Explain were checked in the browser fixture rather than invoked on the phone.

Five additional checks start with an actual physical long-press: it opens the toolbar, two physical color choices keep the same selected text and saved highlight, Android Back closes the toolbar without popping reading history, and Delete removes only the temporary highlight. Native range equality is verified. Android can stop drawing its native handle controls after saving a color; handle-drag resizing of a saved highlight was not tested. The custom toolbar stays active.

An initial version cleared/rebuilt the range while keeping the toolbar open. Phone screenshots exposed the unnecessary native-range clearing, so the final version avoids clearing and uses an atomic endpoint update when needed. The focused browser suite and both phone groups were rerun on that final build. No claim is made that every compositor-frame effect or native handle-control behavior has been eliminated.

## Restoration and scope

Fresh backup captured 349 original storage entries, all 16 native metadata/progress snapshots, the current live viewport/settings and two-entry navigation history. Removed all temporary annotations and restored original highlights, bookmarks, remembered color, preferences, chapter, exact viewport/text anchor/widget coordinate/progress and history. Reload verified storage restoration; normal saving refreshed only checkpoint timestamps. All 16 native snapshots match their originals, and the original eight-book inventory is unchanged. Inspected the restored reader and removed device UI/debug artifacts. No database replacement or reboot was used.

The restoration driver uses the backed-up exact scroll coordinates and the reader's landing binding as well as the text anchor, following the preceding highlight-feedback test's one-line anchor-boundary observation. Earlier fixture-driver corrections and partial implementations are preserved in raw evidence rather than included as successful tests.

This change affects selection-toolbar behavior only. The recorded converter and Android Range-response issues remain unchanged and unresolved. Raw fixture scripts, measurements, screenshots, logs and private backups remain ignored under `verification/sol-validation/selection-toolbar-2026-10-02/`.
