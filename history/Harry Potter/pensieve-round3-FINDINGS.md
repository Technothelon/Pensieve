# ROUND-3 VERIFICATION REPORT (reconstructed from verifier trace)
# Verifier: deleg_070a2a72, emulator-5554. It completed all items but died
# writing the summary (API 429). Findings reconstructed from its trace.

## ITEM 1 — SELECTION FLOW: PASS with 1 defect
- Long-press selects word ✓; bar anchors 64px above selection, flips near edges ✓
- All six buttons exactly 48×48 ✓
- DEFECT P1 (collision): Android's native copy/share bubble (#424242) sits in
  the SAME band (device y≈754–900) as our bar → taps meant for our pink/note
  buttons landed on the native toolbar. Yellow worked when clear.
- Highlight saved+painted ✓; edit-bar on tap ✓; note editor ✓ BUT save taps
  were eaten by the still-raised IME (verifier-side issue, but shows Save is
  not reachable while keyboard up) → note DID save; drawer Notes tab shows it ✓;
  trash deletes cleanly (4→3 stored) ✓.
- NEW BUG FOUND: renderHighlights() hardcodes curFrame() instead of the frame
  being rendered → highlights repaint into the WRONG frame after slides
  (3 spans/1 id ghost spans observed). MUST FIX.

## ITEM 2 — WIDGETS: PASS with 1 defect
- Privet Drive video plays in view (Δt +1.63s), pauses when scrolled away ✓
- Gringotts + Sorting Hat animate via canvas/rAF (5041 / 4636 px changed);
  getAnimations()=0 because they're canvas-driven, not CSS — NOT a defect.
- P1 DEFECT CONFIRMED: ⛶ fullscreen opens a pure-black VOID — .hp-fsbtn styles
  exist only in top-level reader.css, never injected into chapter docs (button
  unstyled/misplaced), and moving the holder to the stage KILLS the widget
  iframe's document (contentDocument null mid-stage). ✕ returns it and video
  resumes (t=1.4). Fullscreen must move WITHOUT destroying the iframe.

## ITEM 3 — VOLUME KEYS: PASS
- DOWN pages exactly 88% of viewport (Δ644 = 0.88×732); UP works; at chapter
  boundary y freezes sanely, no crash/double-jump.

## ITEM 4 — SLIDE vs LITHIUM: PASS with notes
- Finger-tracking confirmed via transform sampling (-53→… continuous)
- Frames captured mid-drag all distinct = real animation
- Lithium uses two-phase flat slide with grey gutter + edge shadow; ours is a
  single strip. Feel difference noted; acceptable, polish optional.

## ITEM 5 — NIGHT PERSISTENCE: PASS
- Night persists force-stop + relaunch (theme, class, dark pixels, chapter)
- NO white flash across 7 frames over 6 turns ✓

## STATE RESTORED: day theme, test highlights removed, pre-existing 3 intact.

## ACTION ITEMS
1. FIX renderHighlights to target the passed-in doc/frame (wrong-frame bug).
2. FIX widget fullscreen: inject .hp-fsbtn styles into chapter docs AND keep
   iframe alive when moved to #fs-stage (or overlay the stage AROUND it).
3. MITIGATE selection-bar collision: shift bar below selection when Android's
   bubble would overlap (can't detect natively — heuristic: if bar would sit
   in lower half where the bubble appears, flip above/below).
