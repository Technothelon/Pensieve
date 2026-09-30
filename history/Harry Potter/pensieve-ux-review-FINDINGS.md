# Pensieve vs Lithium — Adversarial UI/UX Review (measured on emulator-5554)

Device: 1080×1920 @ 420dpi → 1dp = 2.625px. Pensieve viewport 412×732 CSS px (1 CSS px ≈ 1dp). Android minimum touch target = 48dp = 126px.
Apps: com.bookshelf.reader (Pensieve, WebView engine `bookshelf-app/app/src/main/assets/engine/reader.{html,css,js}`) vs com.faultexception.reader (Lithium 0.24.6.1, native chrome + column-paginated WebView).
Evidence: live CDP rects, uiautomator bounds, pixel-measured screenshots (`/tmp/review/*.png`), synthetic-gesture instrumentation. All numbers below were measured, not estimated.

---

## P0 — objectively broken / embarrassing

**P0-1. Night mode renders as a bright page (double-inversion cancellation).**
- WHERE: `reader.js` `applyTheme()` (L1306–1321) + `reader.css` L173.
- MEASURED: with theme=night, DOM holds BOTH `hp-theme` style `background:#0d0c0a !important` on the chapter doc AND `#chapter { filter: invert(1) hue-rotate(180deg) }`. Computed chapter bg `rgb(13,12,10)` under an active `invert(1)` filter renders as ≈`rgb(242,243,245)` — a near-white page. Screenshot `P_night.png`: white page, black chrome, localStorage says "night". Text `#d8d2c6` likewise flips dark. Images get inverted twice (net: unchanged) so they sit normal-colored on the fake-light page.
- FIX: use ONE mechanism. Keep the injected doc style (it already handles img inversion); never also add `theme-invert` for night. Sepia has the same compounding (`sepia(.35)` over already-cream `#f8ecd4`).

**P0-2. Scrubber drag = chapter-load thrash with a dead thumb.**
- WHERE: `reader.js` `initScrubber()/jumpTo()` L1131–1166.
- MEASURED (synthetic 1.8 s drag across the line, 14 touchmoves): **14 full iframe chapter loads** — one `loadChapter()` per touchmove crossing a spine boundary; no debounce, ignores `transitioning`. Meanwhile **the thumb never moved**: `#progress-thumb` style.left frozen at `0.212532%`, fill `0%`, while the finger swept 2%→98% (progress UI is gated by `dataset.scrubbing`, and `jumpTo` never moves the thumb itself). User-visible: dragging the scrubber strobes white flashes and the UI gives zero feedback.
- FIX: move thumb/fill live with the finger; debounce the jump (load only the final target on touchend, or 250 ms trailing edge); show the target chapter name in a tooltip while scrubbing.

**P0-3. Selection bar buttons are 33–37 dp.**
- WHERE: `reader.css` `#sel-bar button` (font 17px, padding 7×8) → measured live: 🟡🟢🔵🩷🗑 = **37×37dp**, ✎ = **33×37dp**, bar 241×45dp. All under the 40px P0 threshold; 48dp required.
- Also emoji-as-UI: 🩷 is U+1FA75 (Emoji 13.0) — tofu-box risk on older WebViews; colorful emoji in a control strip reads as unpolished.
- FIX: 44–48dp min hit area (padding or pseudo-element), monochrome SVG glyphs.

---

## P1 — clearly worse than Lithium / janky

**P1-4. Chrome force-shown on every page turn, then never auto-hides.**
- LIVE A/B (strip brightness, dark bars ≈35–62, hidden ≈200–255): Pensieve: hidden (255) → one chapter-turn swipe → bars back (38) → **+6 s still there (38)**. Lithium identical gesture: bars stay hidden (201 immediately, 255 after 5 s). Lithium auto-hides ~5 s whenever shown.
- CODE: `loadChapter()` → `showToolbar()` clears `tbTimer` and arms nothing; the only auto-hide is inside `toggleChrome()`'s tap branch (4000 ms). `hideToolbarSoon()` (L232) is never called; `userCanHide` written 8×, read 0×.
- FIX: arm the 4–5 s auto-hide every time chrome becomes visible; delete the dead helpers.

**P1-5. Page turn = full document reload + crossfade (the "janky" core).**
- Mechanism (code): horizontal swipe >40% of width → `loadChapter()` → `iframe.src` swap → whole-page `opacity 0→1 (.18 s)` over body background; no live drag tracking, no slide; `transitioning` swallows gestures with an 8 s fallback timer (L143–144). Lithium: CSS-column pagination with instant horizontal translation.
- FIX (incremental): snapshot-slide (clone/screenshot current chapter translated with the finger, load the next underneath), swipe threshold ~25% + velocity, fade to page color. (Full fix: column pagination.)

**P1-6. System Back ignores overlays.**
- CODE: `ReaderActivity.kt` L183 `if (web.canGoBack()) web.goBack() else super…` — no overlay awareness anywhere (no other onBackPressed/onKeyDown for back). LIVE: img-viewer open + BACK → `viewerHidden` stays `false`, activity stays, a WebView history entry silently consumed. Same for drawer/search/footnote/menus (pure DOM, invisible to native back).
- FIX: OnBackPressedDispatcher → JS "close topmost overlay" call → else exit. Lithium closes overlays on back natively.

**P1-7. Fullscreen image viewer has zero affordances.**
- LIVE: `hasCloseBtn:false`, no header/caption (Lithium: X + "Photo" header per SPEC); closes only by blind tap; BACK doesn't work (P1-6). Any tap on any img with naturalWidth>60 opens it (reader.js L523–533) → accidental fullscreens mid-read.
- FIX: X + caption, back-close, open only on deliberate tap (e.g. not when selection active), pinch-zoom.

**P1-8. Selection flow: 650 ms delay, bar parked at top-center.**
- CODE: 650 ms `selectionchange` debounce (L1043); `showSelBar(…,'sel')` pins to `top:64px` centered (L922–928) regardless of selection position. LIVE: mid-page selection → bar at (86,64), disconnected from the text. Lithium: native toolbar at the selection.
- FIX: ~150 ms debounce; anchor above the selection (flip below near top); 44dp targets (P0-3).

**P1-9. Footer density/type below Lithium; scrubber ¼ the width.**
- MEASURED: Pensieve footer one 58 dp row; section-label 13px (capped 30% → 114dp), counter 13px (141dp) → scrubber squeezed to **101×40dp** on Harry Potter (380dp only while label empty — width varies with content). Lithium footer 76 dp: label+counter ≈16sp in their own row, plus **full-width 411×38dp SeekBar**. Title: Pensieve 17px vs Lithium ≈18–20sp.
- FIX: 14–16px labels, two-row footer (or ≥60% width scrubber), 24dp thumb, tabular numerals kept.

**P1-10. No press feedback on most targets.**
- Only `.icon` has `:active`. Drawer rows, overflow items, search results, TOC/bookmark rows are **`:hover`-only** (reader.css L163/197/316…) — dead on touch. Lithium: native ripples everywhere.
- FIX: `:active` states or tap-highlight on all clickable rows/items.

---

## P2 — polish

- **P2-11** Aa panel: theme dots **26×26dp** (live), sliders **130×16dp** (Lithium: full-width 38dp SeekBars); panel/menu/scrim pop with no transition (scrim has none at all); panel overlaps topbar by 2px (top:54 vs bar 56).
- **P2-12** Overflow menu rows 43–45dp (just under 48); full-color emoji icons (red bookmark/blue book) vs Lithium's monochrome Material glyphs.
- **P2-13** Counter clutter/instability: `262/279 · 94% · ~22 min` (live) vs Lithium's `46/260`; heuristic estimate until `buildWordCounts()` (fetches every chapter sequentially at open, L1080–1095) lands → numbers jump. Show N/M only; move the rest out of the bar.
- **P2-14** `localStorage.setItem` inside the scroll handler per event (L206) + per-load closure attachment: measured only 5 engine writes for 20 scroll events after rapid chapter churn → resume can go stale despite the "keeps resume exact" comment. Throttle to rAF/1s + save on chapter-leave.
- **P2-15** Full-immersive: Pensieve hides status+nav bars entirely (uiautomator shows no system bars; no clock/battery on screen); Lithium keeps both (63px status + 126px nav). `env(safe-area-inset-top)` computes 0 in Android WebView → the padding is a no-op; header buttons sit at absolute y=0–54dp in the gesture-conflict zone whenever system UI reappears.
- **P2-16** Drawer: tabs 113×45dp @13px, TOC rows 39dp @14px, book-title strip 12px (live); scrim pops.
- **P2-17** Hygiene: duplicate `id="progress"` (reader.html L22 vs L25 — works only by DOM-order luck); `#fs-close` ≈37dp, `.hp-fsbtn` ≈30dp; dead code (`hideToolbarSoon`, `userCanHide`, legacy bm shims L707–709, L1228).

---

## Single highest-impact change

**Fix the page-turn + chrome lifecycle (P1-4 + P1-5):** never force-show the bars on a turn (arm the auto-hide whenever chrome is visible) and replace the reload-flash with a finger-tracked slide. Page turns are the most repeated interaction in a reader (hundreds per session); today every single one flashes a blank page and drags the toolbars back permanently — that is the "everything feels janky" verdict in one mechanism. Cheapest immediate credibility fix alongside it: P0-1 night mode (one-line: drop `theme-invert` for night).

## Environment notes
- Lithium's own book file ("Lithium") is missing from its library → launching `com.faultexception.reader/.ReaderActivity` directly pops "This book couldn't be loaded…"; Frankenstein opens only via MainActivity → cover tap. Pensieve's ReaderActivity is not exported; use MainActivity → grid cell.
- Mid-review Pensieve's process restarted (pid 3725→4665), requiring a CDP re-forward.
- Artifacts: `/tmp/review/` — screenshots (pensieve/lithium states, selection bar, image viewer, night mode), uiautomator XML dumps, `parse_dump.py`.
- Emulator left in a sane state (day theme restored, overlays closed). Pensieve's open book is now Frankenstein (was HP1) and its reading position moved during gesture tests.
