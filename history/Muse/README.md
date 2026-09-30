# Muse workspace — 3 reader bug fixes

All work for this round lives in `Muse/`. Parent project untouched.

## Layout (copies of what was needed)
- `Muse/HP-Library/reader.js, reading-layout.js, reader.css, reader.html, reader-ui.js`
- `Muse/original-theme/` — same 5 files, kept in exact parity with HP-Library
- `Muse/bookshelf-app/` — Gradle app skeleton (`app/src/main/{AndroidManifest.xml, java/com/bookshelf/reader/*.kt, res/**, assets/engine/*}` + `*.kts`, `*.properties`)
- `Muse/tools/build-reader-muse.sh` — syncs `HP-Library/*` → `bookshelf-app/.../assets/engine/*`, builds with `../../.build-tools` (i.e. `Z Code/.build-tools`), outputs `Muse/Pensieve-Reader-Test.apk`
- `Muse/verification/verify-muse-fixes.cjs` — 25 static checks for the 3 bugs + parity

Build uses `Z Code/.build-tools` (JDK, Gradle 8.9, Android SDK) — same toolchain as `tools/build-reader.sh`.

## Fixes (all in `Muse/`, parity synced to 3x reader.js)

### 1. Swipe freeze (`Muse/HP-Library/reader.js`)
- `touchstart` no longer drops touches during `loading`; it cancels the waiting op (`user_cancel`) and tracks the new touch. `settling` (~220ms anim) still blocks to avoid jank.
- Chapter tap during `loading` cancels back to current chapter instead of being swallowed until timeout.
- `touchmove` guard changed from global `transitioning` to explicit `settling` phase, so a new swipe can supersede a stalled load.
- `beginSlide` supersedes `loading` ops instead of returning (fixes reversed/backward swipes).
- Timeouts: direct 10s→6s, swipe-unready 8s→5s.
- Loading bar tappable to cancel (`__cancelWired`, `Tap to cancel`).
- `onFrameLoad` empty-body (`about:blank`) no longer hangs: 2.5s fail-fast `__emptyBodyTimer` → `load_error` + retry prompt.

### 2. Contents drawer cannot navigate
- New `spineIndexForHref()` — decode/normalize matching (`%20`, `./`, `?#`), not just `indexOf`.
- `buildToc()` fallback: if TOC empty, list spine files so Contents is never empty; empty-state message otherwise.
- `openDrawer()` rebuilds TOC every open.
- TOC click: `stopPropagation`, cancels `dragging`, `pushNavStack`, `closeDrawer`, then `requestAnimationFrame(loadChapter)` so drawer close can't swallow nav. Works mid-transition via `loadChapter` supersede.
- Drawer swipe: threshold 7px→10px, `didSwipe` only when `|dx|>12`; click suppression only on real swipes. Fixes jitter-suppressed taps.

### 3. Lock/unlock weird behaviour
- JS `window.__onPause/__onResume` + `visibilitychange` + `pageshow`/`pagehide` wiring:
  - Pause: commit selection, save position, pause media/widgets, instantly cancel `dragging` (no animation that can't run hidden).
  - Resume: cancel stale `dragging`, force-settle `settling` (complete if ready else cancel), re-assert resting frame geometry + `.live`, hide loading bar, refresh `lastWinWidth/Height` to avoid spurious resize reflow, `updateGlobalProgress`.
- `ReaderActivity.kt`: `onPause` calls `__onPause` + `web.onPause()`; new `onResume` calls `web.onResume()`, `updateSystemUi()`, re-applies `--status-bar-height` + `__onResume()`.

## Verify + rebuild
```
node Muse/verification/verify-muse-fixes.cjs  # 25/25
node --check Muse/HP-Library/reader.js
bash Muse/tools/build-reader-muse.sh          # BUILD SUCCESSFUL → Muse/Pensieve-Reader-Test.apk (7.3MB, 915 files, +7KB vs parent)
```
## Round 2 root causes (your retest: still freezing)
- `save→sync→__readingState→save` infinite recursion on Android only
  (`NATIVE` present; desktop `NATIVE=null` stayed green, so all Playwright
  suites passed while the phone froze for seconds on every TOC/swipe).
  Fixed with `window.__savingPosition` guard + `__readingState` no longer
  calls `saveReadingPosition`; saves are fast (chapter index sync, anchor idle).
- `buildWordCounts()` fetched+parsed the whole book on startup (82MB HP
  edition) and held every chapter's text in RAM, starving chapter loads.
  Now idle-chunked (3s delay, 1 chapter per idle, pauses during nav/hidden),
  text cache capped at 5 recent chapters.
- `onFrameLoad` awaited fonts/images (up to 800ms) before completing
  navigation → every TOC tap felt frozen. Now completes immediately after
  layout, refines in background.
- `__onResume` forced layout while renderer cold → unlock hang. Now defers
  `updateGlobalProgress` to idle.

Verify: `node Muse/verification/verify-muse-fixes.cjs` 30/30,
`node Muse/verification/verify-muse-timing.cjs` 7/7
(TOC jump ~22ms, nav-during-background ~109ms, 20 rapid saves ~1ms).
APK `assets/engine/reader.js` confirmed to contain guard + fast path.
