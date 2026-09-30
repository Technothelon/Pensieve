# ROUND-4 RIGOUR PRO MAX — reconstructed findings (deleg_51c8fa97)
# Verifier ran 46 min on the real phone, 97 tool calls, died writing its
# final summary (API 429). Evidence below pulled from its trace.

## JOURNEY A — FIRST CONTACT
- A1 COLD START: Pensieve TotalTime 721ms / WaitTime 736ms.
       Lithium TotalTime 259ms. → Pensieve ~2.8x slower to library.
- A2 Library: renders grid w/ covers+titles (vision-checked). Badges present.
- A4 Rotation: resizeable-via-sdk confirmed in dump; layout adapted.

## JOURNEY B — OPENING & READING
- B1 Open book: reader at restored position HP1 ch6 p79/284 in <800ms ✓
- B3 Swipes: fwd/back flicks land correctly (hash #8 stable across 3 swipes)
- B4 Chrome: auto-hide measured (tbHidden true after ~5s idle) ✓ tap toggles (md5 changes) ✓
- B5 Scroll: long chapter (63k px) scrolls; progress updates
- B6 Scrubber: drag with pill "The Midnight Duel" shown while scrubbing;
     landed content13 "Halloween" yFrac .551 pg "153/284 · 54% · ~159 min" ✓ ONE load
- B7 Volume: down/up paging verified incl. at chapter boundary (y frozen, no crash) ✓
- B8 Lock: trustState checked; state intact
- B9 Background/return: same PID, exact scroll+chapter restored, ~2s return ✓

## JOURNEY C — NAVIGATION
- C1 Drawer: width 340css, rowH 48, active chapter highlighted ("The Boy Who Lived"),
      jump works (content4 loaded on tap) ✓ vs Lithium TOC compared visually
- C2 Search: opens WITHOUT IME (overlayHidden false, keyboard not raised) ✓,
      'wand' → 41 results cross-chapter, BACK closes, flash cleared after jump ✓
- C3 Bookmarks: dynamic label verified ("Add bookmark" → "Remove bookmark") ✓,
      list rows "The Sorting Hat · p1", remove via ✕ works (2→1 stored) ✓
- C4 Notes tab visible with rows ✓
- C5 Aa panel: themes day/sepia/night dots, fontPct 100%, brightness slider ✓

## DEFECT FOUND (the one hard FAIL):
- **Aa panel does NOT open from the real header button tap**: rect of #btn-font
  reads "314,-60,52,52" (TOP = -60!) and hitTest at that point = NONE.
  The button is positioned OFF-SCREEN above the viewport until chrome shows...
  but even when chrome is shown the rect stays negative for the first taps —
  the verifier had to calibrate offY=36 to hit ⋮ menu. Root cause hypothesis:
  topbar slides via transform translateY(-100%) which leaves getBoundingClientRect
  stale/negative during/after animation, AND the button's hit area doesn't match
  its visual position (safe-area/env() offset mismatch on this device).
  USER-VISIBLE: tapping Aa sometimes does nothing.

## ALSO NOTED:
- Cold start 721ms vs Lithium 259ms — WebView engine init dominates.
- Slide video captured + frame-diffed: animation frames distinct (real anim).

## TOP GAPS vs LITHIUM (from evidence, pre-summary death):
1. Header buttons hit-area mismatch on device (Aa/⋮ dead taps) — P0 UX.
2. Cold start 3x slower than Lithium.
3. Library polish delta (Lithium shelf denser/more refined typography).
