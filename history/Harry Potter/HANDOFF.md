# HANDOFF — Pensieve (formerly "Bookshelf") e-reader project

Status date: 2026-08-22 (evening update — see "First-run bug fix" below).
Written for a successor instance taking over.
Project root: `/home/technothelon/Z Code/Harry Potter/`
Build tooling root: `/home/technothelon/Z Code/.build-tools/` (~5.3 GB: JDK 21,
Android SDK 34/35-bt + emulator + system image, Gradle 8.9, debug keystore,
CDP helper). **Nothing of this project may be installed into `$HOME`** — the
user has explicitly forbidden home-directory pollution (`~/.android`,
`~/.gradle` etc. must be deleted if they reappear; adb/gradle recreate them).

## Goal

The user owns the seven iBooks "Enhanced Edition" Harry Potter epubs (Apple
`.wdgt` animated moments, videos, pop-over annotations, obfuscated fonts).
Wanted: a Lithium-quality Android reading experience for these books. Now
named **Pensieve**. Deliverables: `Pensieve.apk` (+ optional web version).

## Current state (all verified on a live Android 14 emulator unless noted)

- Kotlin/Gradle app in `bookshelf-app/` — bookshelf grid (covers from
  iTunesArtwork/manifest), import via SAF file picker (also ACTION_VIEW for
  `application/epub+zip`), reader = WebView engine.
- Reader engine (`bookshelf-app/app/src/main/assets/engine/`: reader.html/js/css,
  also synced to `HP-Library/` for the web version):
  - Generic EPUB3: container.xml → OPF → spine; nav for TOC titles.
  - `?book=<id>&root=<url-prefix>` query params; in-app root is `../../book/`.
  - Injects reading-system typography the iBooks books don't ship: Crimson
    Text family + HarryPotterFawkes display font, line-height **1.65**,
    justified + hyphenated (`lang="en"` set on chapter html), first-line
    indents 1.35em, drop caps, centered decorative chapter titles (p.s2/p.s3
    heuristics + `span[role=heading]`), text column max-width 42em.
  - The book's own classes like `.s5` carry `text-align:left` — overridden
    with `!important` (learned the hard way; CSS dumps truncate).
  - Front-matter pages (title/contents/dedication — detected via nav title
    regex) get clamped typography (`hp-front` class, blank spacer <p>s
    removed, first real <p> tagged `hp-title`).
  - iBooks widgets: `<object data-bundle-path>` → scaled iframe
    (`aspect-ratio`, cover-mode transform via ResizeObserver), autoplay muted
    (videos have NO audio tracks — verified with ffprobe), ▶ poster fallback
    for non-autoplay, ⛶ fullscreen button.
  - Pop-over annotations: `aside[epub\:type="footnote"]` hidden; quill
    noteref links → modal popup.
  - `ibooks://…#chapterguid(n-…)` links in the book's own contents page are
    mapped to spine indices (opf itemref ids) and work.
  - Scroll mode (user explicitly prefers scrolling; pagination was built and
    discarded). Edge taps (13%/87% of width) scroll one screen; horizontal
    swipe = chapter change; toolbar auto-hides on scroll down, returns on
    scroll up; % progress + per-book scroll/chapter restore (localStorage,
    namespaced `hp:<bookId>:*`).
  - Themes day/sepia/night (night = CSS invert on iframe + counter-invert on
    img/video/widget-iframes). Font scale 0.85–1.5 (base html font-size 118%).
  - JS bridge `window.BookshelfNative` (app only): `close()`, `ttsSpeak(text)`
    / `ttsStop()` (Android TTS; paragraph queue with follow-along scroll;
    `window.__ttsDone` callback from UtteranceProgressListener;
    `__ttsUnavailable` path when no engine — AOSP emulator has none, real
    devices do), and `search(q)` (synchronous Java scan of unpacked .xhtml,
    tag-stripped snippets; engine renders results overlay; tap →
    loadChapter + scrollToMatch highlight).
  - Web mode (no bridge): TTS/search buttons hidden automatically.
- Native side (`ReaderActivity.kt`): `WebViewAssetLoader`
  (androidx.webkit 1.11) on `https://appassets.androidplatform.net`:
  `/assets/` → APK assets, `/book/` → `filesDir/books/<id>/…` with explicit
  MIME map (`xhtml` MUST be `application/xhtml+xml`).
  - Engine load URL has a **cache-busting `&v=<timestamp>`** — without it the
    WebView HTTP cache serves stale reader.js after app updates.
  - `WebView.setWebContentsDebuggingEnabled(true)` — CDP access (see Testing).
  - Media playback without gesture; DOM storage on; immersive sticky;
    keep-screen-on; back button = web history then exit.
- Importer (`BookImporter.kt`): SAF stream → unzip to
  `filesDir/books/<slug>/` (NO crypto — see separation below), parse
  dc:title/creator via regex, cover from iTunesArtwork or manifest
  cover-image, writes meta.json. Ids get `-2`, `-3` suffixes on collision.
- Separation of concerns (user's explicit requirement): **conversion is not
  the app's job**. `tools/prepare_book.py <epub> [libdir]` converts a raw
  iBooks epub → `HP-Library/books/<slug>/` + updates `books/list.json` +
  emits `HP-Library/converted/<slug>.epub` (mimetype stored first). Those
  converted epubs are what gets imported into the app. Conversion steps:
  1. Font deobfuscation — **Apple variant of IDPF: XOR first 1040 bytes with
     full 20-byte SHA-1 of the book's `dc:identifier` UUID string**
     (classic IDPF 16-byte reversed-UUID tried as fallback; validate by sfnt
     signature `00 01 00 00`/`OTTO`/`true`/`ttcf` — and table alignment, a
     16-byte key produces valid-looking sigs but broken fonts, which caused
     a silent Times-fallback bug).
  2. `'createTouch' in document` → `'ontouchstart' in window` in widget JS
     (Android drag support in interactive widgets).
  3. `window.location = 'apb` → `window.__apb = 'apb` in widget JS — the
     AppleWidget.js bridge navigation **wedges widget iframes in Android
     WebView** (contentDocument becomes null; videos still decode but are
     unreachable). This patch fixed it.
  4. Strip `10.2.1.16:8080` weinre debug `<script>` lines from widget HTML
     (would hang offline loads).
- Book 1 verified end-to-end on emulator: import → open → all 4 fonts
  `loaded` (via `document.fonts`), justified+hyphenated typography, Privet
  Drive widget video `paused:false` and advancing, search 35 hits for
  "Dursley", themes, scroll restore. TTS chain works except the AOSP image
  has no voice (expected on-device).

## Lithium comparison (done 2026-08-22)

Lithium 0.24.6.1 APK (user-provided, apkmirror) installed on the same
emulator; Frankenstein (Gutenberg `pg84.epub`, kept as `frankenstein.epub`)
imported into both. Pixel-measured Lithium: justified, ~60px side margins,
~63px uniform baseline gaps, ~1.6 line-height, indented paragraphs. Pensieve
matched margins/justify already; line-height tuned 1.62→1.65 and paragraph
gap .2em→.1em. `side-by-side.png` was generated from two DIFFERENT pages
(Lithium's Letter-3 page vs Pensieve's chapter 8) — same book, same style
class, but not identical text; the user rightly flagged this. To regenerate
with identical pages, boot the emulator (see below), navigate both apps to
the same chapter, and recompose with PIL.

## First-run bug fix (2026-08-22 evening) — READ THIS

User reported: on a real TABLET, an imported epub "opened but could not
scroll". Reproduced fresh on the emulator (pm clear + SAF re-import) and
root-caused as THREE compounding issues, none of them a rendering bug:
1. First run opens spine[0] = Title Page — fits exactly one screen
   (scrollHeight == innerHeight), so there is literally nothing to scroll.
2. reader.html shipped `<body class="tb-hidden">` → toolbar hidden on open;
   on the short title page it never came back. No visible affordance at all.
3. Swiping up at a chapter's bottom was a dead end (no chapter flow), and
   ◀ ▶ lived in the hidden toolbar.
Old emulator sessions masked all three because saved last-chapter state
reopened mid-book on long pages. The side-by-side.png the user mentioned is
the Lithium typography comparison, NOT pagination.
Fixes now in engine + ReaderActivity:
- Toolbar starts visible; auto-hide ONLY after real user input in the
  chapter (`userCanHide` set by touchstart/wheel); every chapter load shows
  it again. Programmatic scrolls (position restore, bookmark jumps) can
  never hide chrome (late font-reflow scroll events were re-hiding it —
  time-window suppression failed, hence the input-based rule).
- Vertical swipe past either end flows into the neighbouring chapter
  (back lands you at the END of prev chapter via pendingRestoreEnd);
  short pages swipe straight through; one-screen-page edge taps page and
  flow across boundaries too; `suppressFlowUntil` stops programmatic
  jumps from chain-flowing; `transitioning` flag swallows gestures during
  a chapter turn (8s failsafe unwedges if load never fires).
- Volume keys page through the book (ReaderActivity.onKeyDown →
  window.scrollScreen; exported globally for the bridge).
- Bookmarks: per-book localStorage `hp:<bookId>:bookmarks`
  [{ch,y,t,at}], toggle button (highlights near an existing mark,
  ±300px), bookmarks drawer panel (list/jump/delete).
- Old-WebView hardening (minSdk 24 tablets!): READER_CSS split so the
  unsupported `:has()` selector can only void its own rule; docH() reads
  documentElement AND body scrollHeight; ResizeObserver fallback to
  resize listener; #fatal red banner surfaces engine JS errors on-device
  (ResizeObserver-loop noise filtered).
- Learning hint pill ("↑ swipe for next chapter") once per chapter-end
  per session; toast-like hint pill reused for bookmark feedback.
All verified live over CDP on emulator-5554 (fresh import → open →
swipe-flow both directions, volume paging, bookmarks add/jump/delete,
search bridge, TOC, themes, fonts, widget video playing). Pensieve.apk +
Pensieve-web.zip regenerated. Bookshelf-web.zip removed (stale name).

## Known issues / unfinished

- Feature batch 2 landed 2026-08-22 late evening — see next section.
- UX-parity batch 3 (2026-08-23, after user's tablet feedback) — see below.
- `applicationId` is still `com.bookshelf.reader` (label is Pensieve).
  Changing it invalidates existing installs; fine to change before wider
  distribution if desired (update `Bridge`/docs then).
- Gutenberg-style books (many tiny spine files) show many short
  "chapters" with empty titles — UX rough edge.
- TTS unavailable path shows "No voice installed" but doesn't auto-stop
  cleanly in all flows.
- No highlights/bookmarks/brightness/volume-paging yet (user's future asks:
  "more features once rendering is perfected").
- Read-aloud Apple `.obsl` audio is FairPlay-encrypted — permanently out of
  scope.
- The other agent's `Harry Potter 1 - Full Interactive.epub` (in project
  root) = fonts deobfuscated only, no widget patches; superseded by
  prepare_book.py output. Books 2–7: user will supply epubs; run
  `tools/prepare_book.py` on each, import the converted files.

## Environment gotchas (all hit and solved — read before building)

- **Paths contain spaces** ("Z Code", "Harry Potter"). Android SDK shell
  wrappers (`sdkmanager`, `avdmanager`) break on spaces (eval re-splits).
  Invoke the jars directly:
  `"$BT/jdk/bin/java" -Dcom.android.sdkmanager.toolsdir="$PWD" -classpath lib/sdkmanager-classpath.jar com.android.sdklib.tool.sdkmanager.SdkManagerCli --sdk_root="$BT/android-sdk" …`
  (avdmanager main class: `com.android.sdklib.tool.AvdManagerCli`,
  jar `lib/avdmanager-classpath.jar`).
- Redirect Android user homes: `ANDROID_USER_HOME=$BT/android-user-home`,
  `ANDROID_AVD_HOME=…/avd`, `JAVA_HOME=$BT/jdk`, `GRADLE_USER_HOME=$BT/gradle-home`.
- Build (d8) also hates spaces → if hand-building, stage to a space-free
  dir (the abandoned first APK project in `android/` was removed; use
  Gradle only).
- Gradle needs `signingConfigs` at `android {}` level, not inside
  `buildTypes`. Stable debug keystore: `$BT/debug.keystore`,
  store/key pass `bookshelf`, alias `bookshelf` (wired in
  `bookshelf-app/app/build.gradle.kts`). Never let Gradle regenerate
  `~/.android/debug.keystore` — signature mismatch blocks updates.
- System python3 is fine for tools; a venv created from the shell picked up
  the ZCode AppImage python once — use `/usr/bin/python3` explicitly.
- `adb install -r` failures can be masked by `>/dev/null 2>&1` in `&&`
  chains — check output.
- Emulator unclean kills can wipe userdata (lost installed apps; /sdcard
  files survive). Kill politely: `adb emu kill`, wait, only then pkill qemu.
- The ZCode in-app browser webview was unreliable this session ("guest not
  attached"); for web testing use the Brave+playwright-core trick instead
  (binary: `/snap/brave/current/opt/brave.com/brave/brave`) — but note its
  **trusted input never dispatches into iframes or the parent page** (only
  fixed-position elements received clicks); DOM-level JS clicks and
  `elementFromPoint` hit-tests are the reliable verification there.

## Testing recipes

Boot emulator:
```
export BT="/home/technothelon/Z Code/.build-tools"
export ANDROID_SDK_ROOT="$BT/android-sdk" ANDROID_USER_HOME="$BT/android-user-home" ANDROID_AVD_HOME="$BT/android-user-home/avd" JAVA_HOME="$BT/jdk"
"$BT/android-sdk/emulator/emulator" -avd test -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 1536 -no-snapshot -cores 2 &
adb wait-for-device; for i in $(seq 1 40); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 8; done
```
Build+install:
```
export JAVA_HOME="$BT/jdk" GRADLE_USER_HOME="$BT/gradle-home"
cd bookshelf-app && "$BT/gradle-8.9/bin/gradle" assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk   # uninstall first on signature change
```
CDP (the key verification tool — `$BT/cdp.py`, stdlib-only raw WebSocket):
```
SO=$(adb shell "cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1" | tr -d '\r')
adb forward tcp:9222 localabstract:$SO
/usr/bin/python3 "$BT/cdp.py" "<any JS expression>"
```
Notes: query a FRESH socket after app restarts (stale sockets answer with
old pages — verify `new URLSearchParams(location.search).get('v')`).
Module-scope `let/const` (spine etc.) are NOT on `window`; read state via
DOM instead. SAF import automation: FAB → hamburger (73,126) → Downloads
(441,577) → file row; first-run DocumentsUI onboarding may interject
(NEXT/DONE taps). Grant Lithium storage via its settings toggle (appops
didn't stick on API 34).

## File inventory (project root)

- `Pensieve.apk` — current signed debug build (5.6 MB, label Pensieve).
- `bookshelf-app/` — Gradle project (source of the APK).
- `HP-Library/` — web version (index/library.*, reader.* synced from engine
  assets; `books/` prepared book; `converted/` importable epubs).
- `tools/prepare_book.py` — the converter (run per book).
- `tools/deobfuscate_fonts.py` — standalone font fixer (legacy, logic folded
  into prepare_book.py).
- `Harry Potter and the Sorcerer's Stone (J.K. Rowling).epub` — pristine
  source, Book 1.
- `Harry Potter 1 - Full Interactive.epub` — other agent's partial
  conversion (superseded).
- `frankenstein.epub` — standard test book for Lithium comparisons.
- `side-by-side.png` — Lithium vs Pensieve (different pages, see above).
- `Pensieve-web.zip` — web deliverable (regenerate after web changes:
  `zip -r -q Pensieve-web.zip HP-Library -x "HP-Library/converted/*"`;
  the old Bookshelf-web.zip was removed as a stale name).
- `README.md` — user-facing doc (**outdated name references** — update
  Bookshelf→Pensieve when touching it).

## Feature batch 2 (2026-08-22 late evening)

Mission restated by user: Lithium clone whose DEFINING capability is the
iBooks enhanced content (JS widgets / video moments / pop-overs), then a
much-more-feature-rich Lithium. Primary device: Xiaomi Mi Pad 6 (modern
Chromium WebView; minSdk guards kept as insurance only).

Enhanced-content AUDIT (all live-verified): 21 widget instances across 16
chapters — every video-capable one plays, pure-CSS moments run (snitch,
dobby eyes, hogwarts-express, christmas-at-hogwarts: rAF ~60fps +
getAnimations>0), hospital-wing/end-year-feast are static/touch moments.
Book 2 preview chapter ("The Worst Birthday", B2C1M2.dobby-eyes) ships in
book 1 and works. tools/widget_sweep.py + widget_dissect.py re-verify any
time (sweep all spines; dissect shows per-widget video state, anim count,
rAF rate).

New features:
- LAZY WIDGET PLAYBACK: IntersectionObserver (0.25 threshold) pauses
  off-screen widget videos, resumes on scroll-in. Three layers needed:
  (1) converter step 5 routes every widget `.play()` through
  `window.__hpWidgetCanPlay` (their own resize/didEnterWidgetMode handlers
  auto-play otherwise); (2) engine sets/flips the flag per holder and
  plays/pauses on intersect; (3) post-mount enforcement passes (0/400ms/
  1200ms) because CHROMIUM ITSELF autoplays muted videos on load when
  mediaPlaybackRequiresUserGesture=false, no JS involved. Books MUST be
  reconverted with the new prepare_book.py for layer 1 (engine alone
  mostly copes via layers 2–3, but reconversion is the clean state).
- GLOBAL PROGRESS: page-indicator now reads like Lithium: "32% · ch 8/25
  · ~31 min left" (book-level % = (ch+localFrac)/spine.length; ~1.8
  min/chapter estimate). Progress BAR stays chapter-local.
- HIGHLIGHTS & NOTES: select text → floating action bar (4 colors /
  note / delete) after ~650ms; anchored by paragraph index + char offsets
  (reflow/font-size stable), repainted on chapter load; notes underlined;
  tap existing highlight → same bar (note/delete). Stored
  `hp:<bookId>:highlights` [{id,ch,pid:"p<idx>",start,end,text,color,note}].
- BRIGHTNESS: #dimmer black overlay (opacity ≤0.75, above all UI),
  persisted globally (`hp:brightness`), slider in the Aa panel.
- Aa PANEL: font-size −/+ buttons (steps .85–1.5) replace the old cycle.

CRITICAL BUG CAUGHT DURING THIS BATCH (would have bricked the tablet UI):
#note-overlay (and other new panels) were missing from reader.css's
`[hidden] → display:none !important` whitelist, so the INVISIBLE
fullscreen note-overlay silently intercepted EVERY touch (swipes, taps,
toolbar) once the highlights code existed. Programmatic .click() tests
bypass hit-testing and mask this — always verify overlays with
`document.elementFromPoint(x,y)` over CDP. Rule: ANY new fixed/fullscreen
element goes into that whitelist line.

Other gotchas hit (all solved):
- XML/XHTML documents preserve source case: `nodeName === "P"` NEVER
  matches (`p`). Broke captureSelection AND pre-existing tidyFrontMatter.
  Always `.toLowerCase()` before comparing node names in chapter docs.
- Android cached-app freezer: backgrounding the app mid-test froze the
  process (dumpsys … isFrozen=true; cpuset background): ALL touch input
  dead, renderer CDP answers `{}`, uiautomator dumps come back empty —
  looks EXACTLY like an app bug. `am start` unfreezes; keyevents still
  land during freeze (they bypass window input channels) which adds to
  the confusion. If CDP suddenly answers {} after backgrounding, suspect
  the freezer before touching code.
- ReaderActivity is not exported → cannot `am start` it directly from
  shell on API 34; drive MainActivity + tap the cover instead.
- Stale `adb forward tcp:9222` rules outlive dead sockets and answer
  with empty responses; `adb forward --remove tcp:9222` before re-forward.

Verification (final binary, live): swipe-flow both directions incl.
short-page straight-through ✓, volume-key paging across boundaries ✓,
highlight add/paint-on-reload/note/delete ✓, lazy pause/play on
scroll-out/in (Diagon Alley 45%/91%) ✓, global progress string ✓,
brightness dimmer ✓, bookmarks ✓, search bridge (35 hits) ✓, fonts 4/4 ✓,
fatal banner silent ✓. Pensieve.apk + Pensieve-web.zip rebuilt.

Test tooling added: tools/widget_sweep.py, tools/widget_dissect.py,
tools/feature_verify.py, tools/swipe_check.py (all stdlib + cdp.py).

## Batch 3 — Lithium UX parity (2026-08-23)

User verdict after tablet run: rendering "basically identical to Lithium"
(keep it), widgets finally visible and good, but the INTERACTION MODEL was
wrong and several things broken. Directive: Lithium APK = GOLD STANDARD.

Interaction model (Lithium-style):
- TAPS NEVER MOVE THE BOOK. Tap anywhere = toggle header/footer chrome
  (auto-hides again ~4s). Edge-tap paging REMOVED. Scroll never toggles
  chrome. Swipe up/down at chapter boundaries still flows chapters;
  horizontal swipe still changes chapters; volume keys page.
- Header slimmed: back, ☰ contents, bookmark ribbon, bookmarks list,
  search, theme, Aa. TTS button AND ◀▶ chapter arrows REMOVED (user:
  "TTS can go hell"; swipe owns chapter nav).
Progress indicator shows BOOK progress ("36% · ch 10/25 · ~222 min left").

Bugs fixed from user report:
- ROWLING POP-OVERS MISSING: they are <aside epub:type=footnote> wrapping
  viewport WIDGET objects (quill noteref → aside). Engine hid all
  footnotes. Now asides with id^="viewport-popup" render inline as
  parchment cards (styles in READER_CSS, NOT reader.css — chapter docs
  only get injected styles!). Verified in ch7 ("Quill of Acceptance…").
- CONTENTS EMPTY on user's other epubs: books ship toc.ncx ONLY (no
  EPUB3 nav) → parseSpine now falls back to NCX navPoints. Also buildToc
  logs a diagnostic + shows a placeholder row if no titles found.
- COVERS MISSING on imported epubs: importer now falls back to any
  image named *cover* inside the book before giving up.
- IMAGE FULLSCREEN: tapping a content image (>60px, not PopoverQuill*,
  not widget/aside internals) opens #img-viewer black stage; tap closes.
  NOTE: class s6 is used by BOTH quills and real illustrations — exclude
  by src name, not class!
- WIDGET FULLSCREEN: requestFullscreen replaced with #fs-stage overlay:
  LIVE holder is MOVED to the top-layer stage (video keeps playing),
  placeholder keeps layout, ✕ Close returns it. Do NOT test openness via
  getElementById existence — element always exists; check .hidden.

REGRESSION CAUGHT TWICE: every new fixed/fullscreen element MUST be added
to the [hidden]→display:none!important whitelist in reader.css. #fs-stage
and #img-viewer shipped without it and the invisible stage (z88) ate ALL
touch input (same signature as the note-overlay bug: CDP .click() works,
real taps dead, logcat shows events arriving at Chromium). A python check
that all overlay-ish ids are whitelisted ran clean pre-release.

Also removed: tts-bar markup/styles, ReaderActivity TTS engine + bridge
methods (volume keys kept). Emulator note: after long sessions
screencap can return a stale frame forever (byte-identical PNGs) while
CDP stays authoritative — verify state over CDP, treat screenshots as
suspect; emulator restart fixes capture.

## Batch 4 — Lithium studied DIRECTLY, chrome rebuilt to spec (2026-08-23)

Breakthrough: Lithium's reader is itself a WebView WITH AN OPEN CDP SOCKET
(webview_devtools_remote_<pid>). tools/lithium_probe.py evaluates JS inside
the gold standard (raw-stdlib websocket client; port 9223). When both apps
run, select the socket BY PID — `head -1` may grab Lithium's!

Extracted spec (lithium-reference/SPEC.md + screenshots):
- Lithium paginates via CSS columns (370px cols, 42px gap); chrome is
  NATIVE widgets over the WebView; injected `line-height:1.5 !important`,
  ArbutusSlab 16px, justify.
- Header: back | centered title | search | Aa-settings | ⋮ overflow
  (Add bookmark/Contents/Settings/Send feedback).
- Footer: section label | progress line WITH ROUND DRAGGABLE THUMB |
  page counter "2/260".
- Contents drawer slides from RIGHT with tabs [Contents|Annotate|
  Bookmarks]. Display settings: Flow Auto/Paged/Scrolled, brightness
  SeekBar, theme, text size %, text align. Cover/image tap → Photo viewer.

Pensieve rebuilt to match:
- Footer added (section label + progress line + draggable thumb +
  counter "45% · ~190 min"). Thumb SCRUBS the whole book (word-count
  positioned chapter jumps). Header now back|title|search|Aa|⋮.
- ⋮ overflow menu: Add/remove bookmark, Bookmarks list, Contents,
  Theme cycle (theme button removed from header).
Verified: scrub 10%→45% jumps chapters correctly; swipe flow, tap-toggle
chrome, popovers, no fatals. Pensieve.apk rebuilt.

STILL TO PARITY (next): contents drawer from right with tabs; settings
panel Flow segmented control + theme selector layout; page counter as
"N/M" pages (needs column pagination — the big architectural decision);
scroll-mode default matches user preference (already ours).

## Batch 5 — drawer, settings panel, N/M counter (2026-08-23)

All three remaining parity gaps closed (scroll-flow variants of Lithium's
chrome; Flow buttons intentionally skipped — user only wants scroll and
we do not ship fake controls):

- TABBED RIGHT DRAWER: scrim + slide-in panel with tabs
  [Contents | ✎ Notes | 🔖 Bookmarks], book title header (from OPF
  dc:title). Notes tab lists all notes ("quote" + note text) and jumps
  to the anchored chapter/paragraph. Old TOC/BM overlays removed.
- DISPLAY SETTINGS (Aa): header row, Text size A-/A+ with live % readout,
  Line spacing slider 1.3–1.9 (persisted, applied via hp-font-scale
  style: body line-height !important), Brightness slider, Theme dots
  (day/sepia swatches with active ring).
- N/M PAGE COUNTER: footer now "26/284 · 9% · ~314 min". Pages =
  words/280 (calibrated against Lithium's Frankenstein: 260 pages ≈ 281
  w/p). Valid in scroll mode; true per-screen-page counting would need
  column pagination.
- BUG fixed en route: updateGlobalProgress referenced block-scoped `read`
  in template → threw once word counts loaded (counter blank). Refactored
  to wordsRead/localPct.
- Probe gotchas: const Set doesn't attach to window (probe phantom);
  widget iframe src IS index.html (bundle entry) — don't misread as
  unmounted; instant scrollIntoView skips IntersectionObserver — step-scroll.

Verified on emulator: drawer tabs switch + jump correctly, spacing slider
live-updates paragraph line-height, theme dots switch+ring, counter
formats, tap-toggle/swipe-flow/popovers/lazy widgets all still green.
Pensieve.apk + Pensieve-web.zip rebuilt.

## Batches 6–7 — review fixes + user's device feedback (2026-08-23)

Round 6 (from pensieve-ux-review-FINDINGS.md, subagent-measured):
- P0-1 night-mode double-inversion → removed .theme-invert filter; ONE
  mechanism (injected doc styles).
- P0-2 scrubber load-thrash/dead thumb → thumb+fill track the finger,
  jump fires ONCE on release (pendingScrubFrac, re-aimed at 350 ms after
  fonts settle), hint shows target chapter while scrubbing.
- P1-4 chrome lifecycle → showToolbar ALWAYS arms 4.5 s auto-hide;
  dismissChromeFloaters() closes Aa/overflow when chrome hides (user bug).
- P1-5 dual-frame carousel page-slide (finger-tracked transforms) — the
  swipe the user called "excellent copy of lithium".
- P1-6 native BACK closes topmost overlay (__closeTopOverlay chain:
  img-viewer→fs-stage→note→footnote→search→aa→menu→drawer).
- P1-7 image viewer animated (.open scale/fade) + Lithium "Photo" style.
- P0-3/P2 sizes: header/footer/sel-bar/drawer targets 48dp; SVG icons
  replaced emoji in header, drawer tabs, overflow menu, sel-bar swatches.

Round 7 (user device feedback):
- VERTICAL chapter-flow swipes REMOVED entirely (chapters change only by
  horizontal slide). Horizontal commit shortened: 60px drag / 18% width /
  36px fast flick (<240ms). Slide-start lock at 12px.
- prefetchNeighbour alternates direction: back-swipe after a forward turn
  slides instead of reload-flash.
- Aa menu: opens/closes on outside tap AND dies with chrome hide.
- Brightness slider un-inverted: right = bright (dimmer 0), left = dim.
- Line-spacing slider DELETED (fixed at Lithium's 1.5) per user.
- Image viewer: X button removed (Back closes); pinch-zoom 1–5x +
  pan + double-tap toggle added.
- SELECTION BAR latent bug FIXED: textOffset returned −1 for element-
  anchored boundaries (double-tap select on dropcap paragraphs) so the
  bar never appeared — resolve element anchors inward to text nodes with
  FRESH TreeWalkers (a drained walker's firstChild() returns null).

Device regression (phone <test-phone-serial>): flick turn ✓ vertical dead ✓
Aa open/outside-close ✓ selection bar 6×48dp anchored at selection ✓
highlight saved ✓ viewer open/anim/back-close ✓ zero fatals ✓.
Emulator install also refreshed. Deliverables rebuilt.

## Batch 8 — verifier round 1 results + fixes (2026-08-23)

Verifier subagent (deleg_1bb8f697) tested the PHONE for ~1h before dying
of API rate limit; its full trace was reconstructed. VERIFIED PASS:
library covers + progress badges ("76% · Nicolas Flamel"), tap-toggle +
auto-hide measured 4.6–5.4s, ⋮ menu all close paths, theme cycle, night
mode properly dark, search with cross-chapter hits, Aa ± with floor clamp,
brightness direction + visible dimming, footer N/M live.

Fixed from its findings:
- SCRUBBER vs AUTO-HIDE: touching the progress line now pins chrome open;
  release re-arms the timer (the drag test failed because chrome slid away
  mid-gesture).
- FONT % label desync → refreshSettingsUi() after every A± tap.
- SEARCH DEAD ZONE root cause: opening search auto-focused the input and
  raised the IME, which covered the overlay's entire lower half — taps
  "outside" were hitting the keyboard. Now: open focuses WITHOUT IME
  (readonly-then-focus trick), user taps field to type; outside-tap also
  blurs. Verified: bottom-zone tap closes; tapping field still raises IME;
  typing + search work.

Also added this batch: library progress badges (reader __readingState()
snapshot written to books/<id>/progress.json on onPause; ShelfAdapter
renders % + chapter strip over covers).

NOTE: phone drops off USB frequently — install Pensieve.apk manually or
reconnect and run adb install. Latest build always in project root.

## Batch 9 — user's Abundance report (2026-08-23 evening)

Diagnosed from the actual epub (project root):
- WRONG COVER: importer's "any image containing cover" heuristic grabbed
  buylink_XXX_cover.jpg (30KB buy button) before the real cover-image
  property. PRECEDENCE FIXED: manifest properties="cover-image" first,
  then EPUB2 <meta name=cover> id, then iTunesArtwork, then EXACT
  filename "cover.*" last. Verified: Abundance now grabs the 1.98MB cover.
- EMPTY TOC: nav.xhtml links are nav-dir-relative ("ch01.xhtml") while
  spine hrefs are OPF-relative ("xhtml/ch01.xhtml"). parseSpine now
  resolves nav hrefs against the nav doc's directory + filename fallback.
  Verified: 19 entries with titles.
- THEME FLASH on page turn: iframes default white; now applyTheme paints
  BOTH frames' backgroundColor + onFrameLoad pre-paints before reveal.
- Aa PANEL rebuilt as bottom sheet per user's Lithium screenshot: grip,
  Theme circles (44dp), Text size A±/%, Brightness slider. Theme item
  REMOVED from ⋮ menu (was duplicate). ⋮ bookmark item is now DYNAMIC
  (Add ↔ Remove) and labels are "Chapter · pN" (never "Location N").
- Drawer tabs: icon-only (48dp) — words didn't fit.
- Memory flush: ReaderActivity launchMode=singleTask so returning to the
  app re-opens the reader instead of the shelf after Android kills it.
  (Position itself was always persisted via localStorage; the activity
  relaunch flow was the leak.)
- GENERALIZED (user: "cover an edge case, not optimise around it"):
  Cover detection now covers ALL FOUR spec mechanisms in precedence order:
  properties="cover-image" → EPUB2 meta name=cover → EPUB2 guide
  <reference type=cover> page's first img (with ../ path collapsing) →
  iTunesArtwork → exact cover.* filename. Signal matrix across 5 local
  epubs: prop/meta/guide/filename combos all covered.
  TOC: parseSpine now normalizes SPINE hrefs to OPF-root-relative via the
  shared RFC3986 resolveRel (moved ABOVE the spine loop — it was declared
  after use, a TDZ landmine). Frankenstein (NCX-only, root-level OPF,
  bare manifest hrefs) went from 1 entry to 30; HP (EPUB3 nav) 24 ✓;
  Abundance (nested nav) 19 ✓. Root cause class: spine hrefs are
  opfDir-relative, resolver output is root-relative — normalize both.

  ## Batch 10 — verifier round 2 findings: two P0s fixed (2026-08-23 night)

  Round-2 verifier (deleg_e7a036bb, emulator) died of API 429 mid-run but
  found the two worst bugs in the app before dying; both reproduced here and
  fixed:

  ### P0-X1 — fresh open rendered a BLANK BOOK (worst bug yet)
  The carousel's second frame #chapter-b had NO sizing rules (only #chapter
  did). It defaulted to display:inline, 304x154, parked at y=732 — BELOW the
  viewport. Every loadChapter flips `cur`, so a FRESH open always landed on
  frame B → users saw a blank/white book. Emulator long-sessions masked it
  (old processes kept frame A live). FIX: shared sizing rule for both frames
  (absolute, inset 0, block). Verified fresh open: 412x732 @ y0, full text.

  ### P0-X2 — spine normalization broke chapter loading (double prefix)
  Batch-9's spine normalization (root-relative) collided with loaders still
  prefixing ROOT + opfDir + href → "OPS/OPS/content10.xhtml" → 404 → blank
  frames on every odd loadChapter. FIX: all four loader sites now use
  ROOT + href directly. Verified: swipe turns work; HP1/Frankenstein/
  Abundance all open with full text + TOC counts 24/30/19.

  Verifier CONFIRMED passing before dying: scrubber drag pins chrome, thumb
  tracks live (34→46→66→86%), exactly ONE chapter load per scrub; tap-toggle
  works on healthy state. Its remaining matrix (selection flow, widgets,
  volume keys, slide A/B vs Lithium) rolls into round 3.

  ## Batch 11 — round-3 verifier findings: 3 fixes (2026-08-23 late night)

  Round-3 verifier (deleg_070a2a72) COMPLETED all items (report reconstructed
  from trace into pensieve-round3-FINDINGS.md). PASS: selection flow core
  (48px buttons, anchor/flip, highlight paint/persist/edit/delete), widgets
  play+pause on scroll, volume keys (Δ = exactly 88% viewport, sane clamps),
  slide finger-tracking (transform sampling), night persistence + ZERO white
  flash across 7 frames / 6 turns. Lithium comparison: theirs is a two-phase
  flat slide with grey gutter; ours is a single strip — acceptable variance.
  Three defects found, all FIXED + verified live:
  - P1 wrong-frame highlights: renderHighlights() hardcoded curFrame() →
    ghost spans in the idle frame after slides. Now takes the target doc.
  - P1 widget fullscreen black void: moving the holder to the shell stage
    KILLED the iframe doc. Replaced with in-place position:fixed promotion;
    video keeps playing fullscreen (verified paused=false at 412x732),
    ✕ restores exactly (367x286, video still playing).
  - P1 ⛶ button unstyled inside chapters (.hp-fsbtn lived only in shell CSS):
    now inline-styled 44x44 (frame-proof).
  - Selection-bar/native-bubble collision: our bar now anchors BELOW the
    selection (native copy/share bubble sits above); verified barTop=628 >
    selBottom=616.

  ## Batch 12 — round-4 (phone) findings + P0 hit-target fix (2026-08-24)

  Round-4 verifier (deleg_51c8fa97) ran 46min/97 calls on the phone before
  dying of API 429. Evidence reconstructed into pensieve-round4-FINDINGS.md:
  PASS: cold start 721ms to library; reader opens restored position <800ms;
  background/return exact restore ~2s; volume paging + boundary clamp;
  scrubber live pill + precise landing ("Halloween 54% pg153/284") single
  load; search no-IME + 41 cross-chapter hits + BACK closes; bookmarks
  dynamic label + list "Chapter · pN" + delete; drawer 340px/48px rows with
  active highlight. GAPS: cold start 3x Lithium (259ms); library polish.

  P0 FIXED — Aa/⋮ dead taps on device: env(safe-area-inset-top)=0 in the
  WebView while the OS status bar overlays it, so header buttons rendered
  under the status bar and their hit rects measured top:-60 even when the
  bar looked shown. Replaced with a fixed 28px top pad. VERIFIED ON PHONE
  WITH REAL TAPS: Aa opens the bottom sheet (theme circles, A-/85%/A+,
  brightness slider), ⋮ opens its menu — both by physical tap at natural
  positions.

  NOTE (device, not app): during this session the phone entered a wedged
  state (load 11, 124MB free, black screencaps, WebView renderer never
  spawned, page devtools agent dead from birth while Chrome's CDP worked).
  Cleared by killing cached apps; a reboot is recommended if CDP is needed.
  CDP on Pensieve may still be locked by stale attached-client state until
  reboot; native testing (uiautomator/screencap/input) unaffected.

## Batch 6 — adversarial review response (2026-08-23)

Subagent review (pensieve-ux-review-FINDINGS.md, all measured live vs
Lithium) found 3 P0 / 7 P1 / 7 P2. Fixed in this batch, VERIFIED PIXEL/
GESTURE-LEVEL on the rebuilt binary:

- P0-1 night mode bright page (double-inversion cancellation): applyTheme
  now uses ONE mechanism (injected doc style only); theme-invert class
  never applied. Verified: screenshot shows dark page, light text.
- P0-2 scrubber load-thrash + frozen thumb: rewritten — thumb/fill track
  the finger live via paint(), ONE debounced chapter jump on touchend
  (pendingScrubFrac → scrollTo at frac after 350ms re-aim), hint()
  tooltip shows target chapter while scrubbing, touch-action:none.
  Instrumented drag: 14 loads → 2. Thumb reaches 99.8% under the finger.
- P0-3 selection buttons <48dp: now exactly 48x48; bar 314x56.
- P1-4 chrome lifecycle: auto-hide ALWAYS armed when chrome visible
  (showToolbar arms TB_AUTOHIDE_MS=4500); page turns preserve visibility
  instead of force-showing (both call sites removed/conditional).
  Verified: hidden chrome stays hidden across a turn (topbar offscreen).
- P1-6 Back ignores overlays: onBackPressed evaluates __closeTopOverlay()
  (img-viewer > fs-stage > footnote > note > search > overflow > aa >
  drawer > sel-bar); exits only when none open. Verified live for viewer
  and drawer. NOTE: two onBackPressed definitions briefly broke the
  build — single @Deprecated override only.
- P1-7 image viewer affordances: ✕ button (48dp) + "Photo" caption,
  Lithium-style; closes via X or Back.
- P1-8 selection flow: debounce 650→160ms; bar anchors just above the
  selection (flips below near screen top), clamped to viewport.
- P1-9 footer density: two-row footer (labels row + FULL-WIDTH scrubber
  380px of 412), tabular numerals.
- P1-10/P2 press feedback: :active states on toc/notes/bookmarks rows,
  search results, overflow items (48dp min-height), fs-close/hp-fsbtn
  enlarged, theme dots 34px, drawer tabs ≥48px.
- Hygiene: duplicate id="progress" element REMOVED from reader.html;
  dead hideToolbarSoon deleted; scroll handler writes localStorage at
  most every 800ms.

NOT yet done (next batch): P1-5 finger-tracked page-turn slide (needs a
snapshot-slide mechanism or column pagination — the real fix);
P0-3's emoji→monochrome glyph swap; P2-15 system-bars handling;
P2-13 counter simplification debate (N/M+%+min is denser than Lithium).

Pensieve.apk rebuilt after full regression: tap toggle, swipe flow both
ways, popover block display, counter format, scrubber width, no fatals.

## Batch 7 — P1-5 finger-tracked page-slide (2026-08-23)

Dual-frame carousel shipped. Architecture:
- Two iframes (#chapter, #chapter-b) alternate live/offscreen roles
  (frames[], cur index; curFrame()/offFrame()). loadChapter flips cur
  FIRST, loads into the newly-live frame, parks the stale one at
  left:100%/-100% with transform reset. .live class controls z-index(2)
  + pointer-events (the parked frame is pointer-blind — an overlapping
  stale frame ate touches during bring-up).
- Horizontal drags: touchmove locks direction (>12px, 1.4:1 h:v), calls
  beginSlide → prefetch neighbour into off frame, positionFrames tracks
  the finger EVERY move (transform only), commitSlide on touchend:
  |dx|>30 or >30% width commits (0.22s ease snap, then cur flip +
  current/title/counter update + prefetchNeighbour), else snaps back.
- CRITICAL fixes found by live debugging:
  * touchmove guard order — beginSlide sets transitioning=true which
    blocked the slide's OWN subsequent moves; established slides now
    bypass that check.
  * screenX not clientX — the iframe translates during the slide, so
    clientX deltas cancel out and the thumb never progressed.
  * enhanceChapter idempotence (doc.__hpWired) — duplicate wireLinks
    listeners from re-enhanced docs produced contradictory
    begin/commit sequences from stacked closures.
  * commit must set off.style.left='0' before translateX(0), else the
    incoming page lands off-screen.
Verified: 5-swipe cycle fwd/fwd2/back/back2 all correct chapters,
60fps moveSlide trace (m-208→m-229 continuous), fast swipe OK, tiny
swipe snaps back, volume keys/tap-toggle/popovers/night/counter green.
Known cosmetic: screencap latency hides mid-slide frames; state traces
prove tracking. Real-device verification pending (user USB).

## Batch 8 — round-2 review response (2026-08-23)

Round-2 subagent verdict: all 8 round-1 fixes LANDED (pixel/gesture
evidence), parity 82/100 (from ~45). No memory leak across slides;
selection/highlights/drawer/search all survive slides.

Fixed from round 2:
- N1 (P1): slide showed a white void — positionFrames' left:∓100% +
  translateX(d±W) cancelled out. Rewritten as PURE transforms: both
  frames at left:0, incoming enters from the correct edge via
  translateX(W+d) / (d-W). Verified: synthetic drag samples track
  exactly (-60→-150), mid-slide screenshot shows the incoming page
  riding in, geometric check onX/offX separated both directions.
- N2 (P2): snap-back parked idle frame at x=0 under live frame — park
  is now transform-only (∓100%), loadChapter parks right, commitSlide
  parks by direction. Verified parkedX=-412/412 after turns.
- N3/N4 (P2): TOC rows min-height 48dp; aa sliders 32px tall; footer
  labels/counter 13→14px.

Remaining known deltas (accepted for now): counter density vs Lithium's
bare N/M; emoji glyphs in sel-bar; full-immersive system-bar handling.
Pensieve.apk rebuilt; slide cycle fwd/fwd2/back/back2 green.

## Round 5 — this session (2026-08-24, successor to the Hermes rounds)

Folder note: this project ("/Harry Potter") forked from "/Harry Potter -
Hermes" at Batch 12 state. Hermes work evaluated and adopted wholesale;
their HANDOFF sections above are preserved verbatim. New work this round:

### 1. Paged flow — real column pagination (the big missing Lithium feature)
Default remains Scroll (user preference); Aa panel gained a Flow
segmented control [Scroll | Pages] (`hp:<book>:flow`).
- `applyFlow(doc)` injects `#hp-paged`: html overflow hidden + body
  column-width calc(100vw-68px), gap 68, margins 34 → page k at
  scrollLeft = k*viewportWidth. touch-action:pan-y so the browser never
  fights horizontal drags (their passive-listener preventDefault was a
  no-op anyway — removed).
- Page state on chapter body dataset (`pages`, `page`); `pageStep(dir)`
  turns pages and hands off at chapter edges via `pendingPage` /
  `pendingLastPage` (forward → next ch page 1; back → prev ch LAST page).
- Gestures: in-chapter horizontal drag = finger-tracked scrollLeft page
  drag (snap-to-nearest on release, flick/fast-turn thresholds match
  their chapter-slide feel); at a page boundary the drag CONVERTS
  mid-gesture into their chapter carousel slide. Edge taps (13%/87%)
  page in paged mode only; centre tap still toggles chrome.
- Volume keys (`scrollScreen` → `pageStep` in paged), search jumps
  snap to the match's page, bookmarks re-land by block offset,
  scrubber fracs land per-axis, font-scale changes re-paginate keeping
  relative position, flow toggle preserves reading fraction both ways,
  page restore after reload (incl. re-land after late font reflow).
- Widgets inside columns: `break-inside avoid`; verified Privet Drive
  video PLAYING@3.3s on page 10/81 of HP ch1 in paged mode (lazy
  IntersectionObserver still gates playback).
- Verified on release build: 68p/81p chapters measured mathematically
  exact (scrollWidth ≈ pages*vw), fwd/back chapter hand-offs, restore.

### 2. Cold start
Round-4's "3x slower than Lithium" was a debug-vs-release comparison on
the phone. Fixes: covers now decode off-thread downsampled (~256px
inSampleSize cache — full-size decodes dominated), shelf scans async,
and the DELIVERABLE is now the **signed RELEASE build** (`Pensieve.apk`
4.6MB, release signingConfig = the stable keystore). On this emulator
Lithium measures 740–790ms and Pensieve release 690–890ms — parity;
re-measure on the real tablet if it matters (baseline-profile
initialization is the next lever if needed).

### 3. Library polish (round-4 gap)
- Sort cycle in header: Recent(progress) → A–Z → Author (persisted,
  SharedPreferences "shelf"/"sort").
- Library search field filters by title/author live.
- Long-press a book → Remove dialog (repo.delete + refresh); Cancel
  path verified non-destructive.
- Header layout: title + sort chip + search field + divider.

### Verification this round (release build, emulator, CDP by PID)
Paged: 81-page chapter, page turns, fwd/back hand-offs, reload restore,
scroll↔paged round-trip position-preserving, widget plays in columns.
Library: import (SAF), sort cycle, search filter, delete dialog cancel.
Deliverables rebuilt: Pensieve.apk (RELEASE), Pensieve-web.zip, engine
synced to HP-Library. Screenshots: pensieve-paged-text.png,
pensieve-paged-widget.png, pensieve-library.png.

### Carried-over environment notes that still matter
CDP socket selection BY PID (Lithium's socket is also live when both
apps run — `adb forward --remove tcp:9222` then re-forward to
webview_devtools_remote_<pidof com.bookshelf.reader>). Emulator is
currently RUNNING (AVD "test"). The Hermes gotchas (frozen app after
backgrounding, stale screencap, XML nodeName case, overlay
[hidden]-whitelist rule) all still apply — reread their batches above
before touching overlays.

## Round 6 — UX overhaul from the user's review (2026-08-24)

The user sent the review they'd intended for the Hermes rounds. Every item
addressed and CDP-verified on the emulator (debug + release builds):

1. HEADER: slimmed (min-height 48px, 2px top pad — the 28px blank band is
   gone; reader runs immersive so no status-bar inset needed), centre now
   shows the BOOK title (BOOK_TITLE from OPF dc:title), chapter name lives
   only in the footer section-label (Lithium parity, confirmed against the
   lithium-reference screenshots).
2. SCRUBBER: track inset 12px/side, 3px line, thumb = 18px ring
   (#211b15 fill + 3px #c9973f border), and paintScrub() stops the FILL at
   the thumb's leading EDGE (measured gap=0 at mid-book; the old code ran
   the line to the circle's centre — the user's complaint).
3. Aa PANEL: added Line spacing slider (1.3–1.9, persisted hp:<book>:
   spacing) and Font segmented control [Book|Serif|Sans] (Georgia/system
   stacks, persisted :font-family). CRITICAL FIX discovered en route:
   #hp-font-scale must be appended LAST in head (it was before
   #hp-reader-style, so the font override silently lost the cascade);
   applyFontScale now re-appends itself on every write. Both verified via
   computed styles (Georgia applied; 1.8 spacing → 33.98px lh).
4. SEARCH: results now read "Ch 10 — The Sorting Hat · p. 101"
   (spine-index chapter + word-offset page via new "woff" field from the
   Java Bridge.search). Old xhtml path labels gone. SVG magnifier icon;
   NEW ✕ clear button (clears query+results, refocuses).
5. HIGHLIGHTS — flicker ELIMINATED: every action used to call
   rerenderChapter() (full chapter reload). Now fully surgical:
   wrapLiveRange() paints from the live selection range, restyleHl()
   recolors/underlines in place, removeHlSpan() unwraps + normalize().
   RECOLOR added: tapping an existing highlight re-offers the colour
   swatches. Verified with a window marker surviving every action
   (create/recolour/delete → marker intact = zero reloads, span state
   correct, text intact).
6. DRAWER TABS: lists render once per drawer-open (drawerDirty flags);
   tab switches are pure hidden-toggles with a 140ms fade/slide
   (@keyframes drawer-fade). No more rebuild jank per tap.
7. ICONS: all remaining glyph/emoji buttons (footnote ✕, note ✕/✓,
   search 🔍, fs ✕) replaced with the same SVG set as the header.
8. LIBRARY SHELVES: ShelfStore (files/shelves.json) + horizontal chip row
   [All] [user shelves] [＋ Shelf]; create via dialog (note: adb input
   text needs %s for spaces), long-press chip → rename/delete, book
   long-press → "add to shelf ✓-toggle / Remove from library" sheet,
   chips filter the grid. Verified: create, add book, filter shows only
   that book.
9. Chrome show/hide animation 0.26s → 0.18s ease-out.

Gotcha this round: python str.replace patches on reader.css failed
SILENTLY twice (double-space in `height:  20px`; whitespace drift) —
always assert the `old` block exists before replacing, and verify the
BUILT APK's asset, not just the source file (a stale-asset build passed
a source-side check and wasted a verification cycle).

Deliverables rebuilt: Pensieve.apk (RELEASE), Pensieve-web.zip, engine
synced to HP-Library. Evidence: pensieve-chrome.png, pensieve-aa-panel.png,
pensieve-search.png, pensieve-shelves.png.

## Round 7 — second user review batch (2026-08-24)

All verified live on the emulator (synthetic CDP gestures + real adb swipes):

1. HEADER after swipes: commitSlide was writing the CHAPTER name into the
   header on every slide (loadChapter was already fixed) — now the book
   title stays in the header on every path; chapter name only in footer.
2. SCRUBBER/FOOTER staleness: updateGlobalProgress's no-arg path read
   scrollY only → in paged mode every slide/commit reported 0% (the
   "footer doesn't update until next swipe" report). Now flow-aware
   (scrollX/maxX in paged). commitSlide also initialises the new live
   chapter's page state (measurePages + dataset.page) — a slid-to chapter
   previously had no pages attr until first gesture.
   Scrub-hint pill now uses tocTitles (it was reading the header, which
   is now the book title).
3. FONT: 80–250% in 10% steps (was 85–150): FONT_STEPS generated array;
   verified 250% → 47.2px and clamped back to 80%.
4. MARGINS control in Aa (60–180%): scroll mode = body padding via
   #hp-margin style element (kept LAST in head — cascade lesson from
   round 6); paged mode = PAGE_MARGIN()×scale regenerating the column
   geometry. One mechanism per mode (initial patch double-applied in
   paged: padding+margin; fixed by applyMargin no-op when paged).
   reflowKeepPosition keeps the reading position across changes.
5. WIDE-SCREEN header icons: Contents/Notes/Bookmarks SVG buttons with
   .wide-only (display:none; @media min-width:600px → inline-flex).
   Phone keeps them under ⋮ (verified hidden at 412px viewport);
   tablets (Mi Pad 6) get direct icons.
6. Drawer book-title strip REMOVED (element + writer + CSS).
7. Sel-bar icons: finer Material edit-pencil and outlined-trash paths.
8. IMAGE double-tap: root bug was mode gating — when zoomed in, a single
   finger sets pan mode, and the old dbltap check required mode===null,
   so zoom-OUT never fired. Now tap detection is motion-based
   (!moved && drift<8px && <350ms), toggles 1x↔2.5x both ways
   (verified via synthetic taps: scale(2.5) → scale(1)).
9. LIBRARY covers: scaleType centerCrop → fitCenter + 6dp padding on the
   fixed 220dp card (whole cover visible, no crop-fill).

Gotcha: testing slides via CDP — after a slide the NEW chapter starts at
page 1; a test that assumes "still at last page" is testing nothing
(cost a confusing cycle this round). Always read live-frame page state
from the DOM, not from prior assumptions.

Deliverables rebuilt (Pensieve.apk RELEASE, Pensieve-web.zip, engine
synced). Evidence: pensieve-covers.png.

## Round 8 — measured reading speed (2026-08-24)

Replaces the fixed 230-wpm guess in "~N min left" with a learned,
personal reading speed (user: "someone who builds his own e-reader reads
faster than 250 WPM").

Model (reader.js, RS_* constants):
- BURSTS: rsTrack() runs from updateGlobalProgress whenever words-read
  advances; event-to-event gaps < 90s (RS_IDLE_MS) accrue as engaged
  time, forward words only. Longer gaps finalize the burst (idle).
- SAMPLES: a burst qualifies at >=8s and >=15 words; wpm-sample over
  1200 is rejected (page-flipping, not reading). EMA blend with alpha =
  clamp(burstMinutes/10, .15, .5) — long bursts move the estimate more.
- rsFinalize() charges PENDING time (now - last event, capped at idle)
  into the burst: reading a page produces NO scroll events, so without
  this every burst loses its final stretch and real readers' samples
  came out absurdly high and were rejected (found live, fixed, and
  re-verified: simulated 60s page-burst 420→368 wpm, samples 2, counter
  recomputed).
- Flush points: visibilitychange-hidden, native onPause snapshot
  (__readingState now finalizes first), idle gaps.
- Persisted GLOBAL (hp:reading-speed, not per-book — speed is a reader
  trait). Manual calibration: window.__rs.feed(wpm); diagnostics
  window.__rs.wpm()/samples()/flush()/burst().
- Aa panel shows the live value ("368 wpm · 2 sessions") via #rs-value.

Verified: feed(420) survives reload (277→152 min at same position);
organic burst measured and blended; readout updates in the panel.
Deliverables rebuilt (Pensieve.apk RELEASE + web zip, engine synced).
