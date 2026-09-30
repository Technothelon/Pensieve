# LITHIUM REFERENCE SPEC — extracted live from com.faultexception.reader 0.24.6.1
# (via its own WebView CDP socket + uiautomator native tree dumps, emulator-5554)
# This is THE gold standard per user directive. Screenshots in this folder.

## ARCHITECTURE
- Reader = Android WebView running the epub via **CSS columns pagination**
  (`width:370px; height:690px; column-width:370px; column-gap:42px` on a wrapper div).
- Page turns = horizontal swipes translating between columns. Counter "2/260".
- Chrome (header/footer) = NATIVE Android widgets overlaying the WebView
  (not in page DOM). Tap toggles; auto-hides after ~5 s. Scroll never toggles.
- Injected reading style: `* { line-height:1.5 !important }`, body font
  ArbutusSlab-Regular 16px, text-align justify, para margin 0.

## HEADER (left → right)
1. Back arrow ("Navigate up")
2. Centered truncated book title ("Frankenstein; or, th...")
3. Search (magnifier)
4. Display Settings ("A"+gear)
5. Overflow ⋮ menu

## FOOTER (left → right)
1. Current section/chapter label ("or, the Modern Prometheus")
2. Progress line with ROUND DRAGGABLE THUMB (scrub anywhere in book)
3. Page counter "2/260"

## OVERFLOW MENU (⋮)
Add bookmark / Contents / Settings / Send feedback

## CONTENTS DRAWER
Slides from RIGHT. Tabs: [Contents] [Annotations (pencil)] [Bookmarks].
Header shows full book title; entries list chapter names (Letter 1...).

## DISPLAY SETTINGS PANEL
- Flow: Auto | Paged | Scrolled   (segmented buttons)
- Brightness SeekBar
- Theme selector
- Text size with % readout ("100%")
- Text align ("Original")

## BEHAVIORS OBSERVED
- Tap image (cover) → fullscreen Photo viewer (X + "Photo" header)
- Horizontal swipe = page turn; volume keys not bound by default
- Chrome auto-hide ~5 s after shown; scroll-independent
