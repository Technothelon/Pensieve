# Pensieve Development Progress & Changelog

## Project Overview

**Pensieve** is a personal EPUB reader combining a high-fidelity web-based reading engine with a native Android bookshelf application.

### Core Architecture
- **Reading Engine ([`HP-Library/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library) & [`bookshelf-app/.../assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine))**:
  - [`reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html): Primary reading shell hosting dual-frame iframes, header/footer chrome, appearance sheet, drawers, search overlay, and modal sheets.
  - [`reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css): Unified theme system supporting Day, Paper/Sepia, and Night color palettes and responsive control styling.
  - [`reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader-ui.js): Interactive UI layer for appearance settings, sheet tabs, preset buttons, scrim dismissal, and keyboard accessibility.
  - [`reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js): Core engine logic handling EPUB spine loading, dual-frame prefetching, gesture/touch navigation, multi-paragraph highlights, notes, bookmarks, and Android bridge integration.
  - [`reading-layout.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reading-layout.js): Layout and pagination engine providing text anchor capture/restoration, dynamic column calculation, and direct-child CSS isolation.
- **Native Android Application ([`bookshelf-app/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app))**:
  - [`MainActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/MainActivity.kt): Library/shelf manager supporting collections/shelves, sorting (Recent, Title, Author), full-text library filtering, background cover extraction/caching, and progress tracking.
  - [`ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt): Immersive WebView host managing hardware volume keys, Android back navigation over reader overlays, full-screen interactive media, byte-range HTTP/streaming handlers, and JavaScript bridge (`BookshelfNative`).
  - [`BookImporter.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/BookImporter.kt): Safe unzipping and validation of EPUB archives, parsing OPF/container metadata and generating book manifest files.
  - [`BookRepository.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/BookRepository.kt) & [`ShelfStore`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/BookRepository.kt#L72): Book collection discovery, portable path resolution across Android storage aliases (`/data/user/0` vs `/data/data`), and user shelves persistence.
  - [`EpubCover.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/EpubCover.kt): Multi-strategy cover detection (EPUB 3 `cover-image`, EPUB 2 `<meta name="cover">`, guide cover references, SVG wrapper parsing, raster fallbacks).
- **Build & Verification System ([`tools/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools), [`verification/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification))**:
  - [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh): Synchronizes engine assets into the Android build tree and compiles `Pensieve-Reader-Test.apk`.
  - [`verification/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification): Extensive test suites covering rendering parity against Lithium reference benchmarks, journey regression suites, edge tests, and phone automation scripts.

---

## Log of Changes

### Chapter Swipe Freeze Deadlock Elimination & Atomic Gesture Lifecycle
- **Date**: 2026-09-15
- **Change**:
  - **Diagnosed and Eliminated Gesture Deadlock in `commitSlide`**:
    - Identified that rapid or interrupted chapter swipes caused `slideGen !== navGeneration` to return early inside the 240ms transition `setTimeout`, bypassing `transitioning = false` and leaving the reader in a permanent gesture-deadlocked state where all subsequent touch events were silently dropped.
    - Identified that unready incoming frames (`liveF._readerReady === false`) triggered a secondary 2000ms timeout holding `transitioning = true`, blocking user input for 2 full seconds.
  - **Atomic Transition Engine & Safety Guarantees (`endTransition`)**:
    - Implemented a unified, atomic `endTransition()` helper that synchronously resets `transitioning = false`, `slideActive = false`, `slideDirGlobal = 0`, and clears any active `slideSafetyTimer`.
    - Implemented hard safety net timers: 500ms on slide commit and 6000ms on chapter load, guaranteeing gestures can never wedge even in unhandled exceptions or frame load failures.
    - Wrapped all transition commit callbacks in safe `try/catch/finally` blocks ensuring `endTransition()` executes across all paths (success, generation mismatch, or error).
  - **Fluid Touch Handoff on Interrupted Gestures**:
    - In `touchstart`, proactively invoked `if (transitioning && !slideActive) endTransition();` and cancelled pending prefetch, seamlessly capturing taps and swipes placed down immediately before previous animations settle.
    - In `touchcancel`, guaranteed atomic transition reset and gesture cancellation.
  - **Strict Prefetch Isolation & Race Protection**:
    - Prefetch is strictly blocked whenever `slideActive`, `transitioning`, `isPageDragging`, or `pageDrag` is active.
    - Unconditional `cancelPrefetch()` executed upon `touchstart`, `beginSlide`, and `loadChapter`.
  - **Verification & Parity**:
    - Authored `verification/verify-swipe-freeze-and-prefetch.cjs` verifying zero gesture wedging across rapid directional reversals, multi-swipe bursts, and prefetch lockouts (20/20 passed).
    - Verified 100% exact parity between `HP-Library/reader.js` and `original-theme/reader.js`.
    - Passed all system hardening suites (`verify-system-hardening.cjs` 64/64, `verify-latest-three-features.cjs` 44/44, `parity.cjs` 100% layout parity across 4 books).
    - Synchronized engine assets to `bookshelf-app/app/src/main/assets/engine/` and recompiled clean Android APK `Pensieve-Reader-Test.apk` (8.23 MB).
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`verification/verify-swipe-freeze-and-prefetch.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-swipe-freeze-and-prefetch.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Zero-Freeze Chapter Swipe Smoothness & Immediate CSS Transform Transitions
- **Date**: 2026-09-15
- **Change**:
  - **Eliminated Mid-Swipe Promise Blocking**:
    - Removed the 5000ms `await new Promise` in `commitSlide` that stalled execution before setting CSS transitions, which previously caused the frames to freeze mid-swipe at the user's release position whenever `off._readerReady` was false (especially on backward swipes where the destination chapter was not prefetched).
  - **Immediate Hardware-Accelerated Transforms**:
    - Immediately applied `on.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)"` and `off.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)"` upon gesture release, animating frames instantly to completion (`translateX(±W)` and `translateX(0px)`).
  - **Decoupled Background Loading & Role Flip**:
    - If the incoming frame is already loaded, roles flip cleanly at the 240ms mark with instantaneous page/scroll restoration.
    - If the incoming frame is still loading, roles flip at 240ms while setting `pendingLastPage` or `pendingPage = 0`, allowing `onFrameLoad` to seamlessly complete styling, page targeting, and gesture unblocking without UI stalls.
  - **Gesture State Reset & Direction Verification**:
    - Cleanly reset `slideDir = 0` and `slideReady = false` in `touchend` immediately upon dispatching `commitSlide`.
    - Added direction verification in `touchend` so dragging back across the origin smoothly triggers snap-back rather than unintentionally advancing chapters.
    - Added safety timeouts in `beginSlide` and `commitSlide` guaranteeing `transitioning = false` is always enforced.
  - **100% Exact Parity & Automated Verification**:
    - Maintained exact code parity between `HP-Library/reader.js` and `original-theme/reader.js`.
    - Created `verification/verify-chapter-swipe-smoothness.cjs` testing forward swipe, backward swipe on unloaded frames, cancelled drag snap-back, and rapid sequential swiping stress tests (30/30 passed).
    - Verified all existing regression suites (`verify-system-hardening.cjs` 64/64 passed, `verify-auto-highlight-and-remember.cjs` 78/78 passed, `parity.cjs` 100% exact across 4 books, `verify-multi-jump-navstack.cjs` 84/84 passed).
    - Recompiled `Pensieve-Reader-Test.apk`.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`verification/verify-chapter-swipe-smoothness.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-chapter-swipe-smoothness.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Comprehensive 12-Point System Hardening, Selection Lifecycle & Native Resiliency
- **Date**: 2026-09-15
- **Change**:
  - **Area 1 (Prefetch Race on Swipe)**:
    - Added `navGeneration` tracking and `cancelPrefetch()` upon navigation initialization, swipe dragging (`beginSlide`), and chapter turns.
    - Blocked `prefetchNeighbour()` throughout active drag gestures (`isPageDragging`), slides (`slideActive`), and chapter transitions (`transitioning`).
    - Guarded `commitSlide` to verify destination chapter href matches `offFrame.dataset.href` before finalizing, aborting transition and repositioning frames on mismatch.
  - **Area 2 (Pending Selection Lifecycle)**:
    - Unified selection completion via `finalizeSelection(action)`.
    - Preserved native Android selection handles by avoiding premature wrapping during active selection adjustments.
    - Outside taps, Back button invocations, chapter transitions, and TOC navigation commit pending selections in `lastHighlightColor` (remembered color), while Delete, Copy, and Ask Claude actions explicitly discard without committing.
  - **Area 3 (Paged Back History Duplicate Check)**:
    - Updated `pushNavStack()` in paged mode to evaluate page indices (`top.page === pos.page`) prior to anchor comparison, eliminating redundant duplicates caused by `scrollY === 0`.
  - **Area 4 (Malformed-XHTML Reader Fallback)**:
    - Detected XML `parsererror` states in `onFrameLoad` even when `doc.body` is null, fetched raw markup, parsed leniently via `DOMParser(text/html)`, injected `<base>`, and replaced `doc.documentElement` with `doc.importNode(...)` without white-screen freezes.
  - **Area 5 (Normalize Manifest MIME Paths & Path Confinement)**:
    - In `ReaderActivity.kt`, normalized OPF manifest item paths by URL-decoding and registering both raw and decoded keys.
    - Strictly scoped `/book/` asset resolution to `bookDirCanonical`, preventing path traversal attempts escaping the root directory.
  - **Area 6 (Dynamic Media Source Replacement)**:
    - Tracked authored sources independently from blob URLs via `media.__authoredSrc`.
    - Implemented generation-specific resolution (`__resolveGen`), automatically revoking prior object URLs, invalidating obsolete fetches, and reacting to direct `src` attribute changes and child `<source>` element additions.
  - **Area 7 (Comprehensive Media Pause)**:
    - Implemented `pauseAllMedia()` across host document, active chapter frames, and nested iframes, synchronously pausing all playback and setting `__autoPaused` upon chapter transitions, page hide, and visibility changes.
  - **Area 8 (Dynamic Viewport Height Resize)**:
    - Filtered window resize listeners to differentiate transient height shifts (soft keyboard appearance, chrome auto-hide, delta < 60px) from genuine viewport resizes (split-screen, orientation flip), preserving reading anchors during reflow.
  - **Area 9 (Scripted Book Content Privilege Separation)**:
    - Shielded `window.BookshelfNative` from child documents by defining it as `undefined`, non-writable, and non-configurable on `window`.
    - Shadowed `parent` and `top` properties within chapter frames to the frame itself and partitioned chapter storage under `book:${BOOK}:` namespaces.
  - **Area 10 (Android Import & Lifecycle Persistence)**:
    - In `MainActivity.kt`, guarded `intent?.data` consumption with `savedInstanceState == null`, cleared intent data, and serialized imports via `importMutex.withLock`.
    - Added `saveReadingProgress(json)` bridge method and synchronous `flushReadingProgress()` to `progress.json` during `onPause()` and `onDestroy()`.
  - **Area 11 (Footnote Resource Handling & Overlay Cleanup)**:
    - In `showFootnote()`, rewrote relative resource paths on images, `srcset` attributes, SVG `<image>`/`<use>` vector elements, and anchor links to absolute URLs based on chapter origin.
    - Unified note editor dismissal via `closeNoteEditor(saved)` for both save and cancel buttons and overlay close handlers.
  - **Area 12 (Verification Test Suite Hardening)**:
    - Repaired `verification/verify-auto-highlight-and-remember.cjs` with text-node length clamping, passing all 78 assertions.
    - Authored `verification/verify-system-hardening.cjs` rigorously validating all 12 directives across both modern and classic themes with strict non-zero exit enforcement (`process.exit(1)` on error), passing all 64 assertions.
    - Maintained 100% code parity between `HP-Library/` and `original-theme/`.
  - **Build & Artifacts**:
    - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - `node verification/verify-system-hardening.cjs`: 64 PASSED, 0 FAILED.
  - `node verification/verify-auto-highlight-and-remember.cjs`: 78 PASSED, 0 FAILED.
  - `node verification/parity.cjs`: 100% pixel-perfect rendered geometry match across all 4 books.
  - `node verification/verify-multi-jump-navstack.cjs`: 84 PASSED, 0 FAILED.
  - `node verification/verify-implementation.cjs`: ALL PASSED.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/MainActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/MainActivity.kt)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/BookRepository.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/BookRepository.kt)
  - [`verification/verify-system-hardening.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-system-hardening.cjs)
  - [`verification/verify-auto-highlight-and-remember.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-auto-highlight-and-remember.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Bounded Focal-Point Image Zoom & Zero Black-Screen Pan
- **Date**: 2026-09-15
- **Change**:
  - **Bounded Panning (Zero Black Screen Pan)**:
    - Addressed the deficiency where dragging the image in any direction could move it completely offscreen leaving a solid black display, both when zoomed in and when zoomed out.
    - Implemented mathematical pan boundary clamping (`maxTx = (curW - vw) / 2`, `maxTy = (curH - vh) / 2`). Panning is strictly restricted to valid content boundaries so image edges never cross into the viewport when zoomed in. If an axis is smaller than or equal to the viewport, translation along that axis is locked to 0 (centered).
    - Added elastic rubberband resistance (`applyResistance`) during active touch drag past boundary limits.
  - **Focal-Point Multi-Touch Pinch Zoom**:
    - Replaced the naive center-origin zoom calculation with true 2-finger midpoint focal tracking (`imgPt = (focal - startTx) / startScale; newTx = curFocal - imgPt * newScale`), allowing smooth, intuitive magnification of content directly beneath the user's fingers.
    - Suppressed transitions during active touch moves (`transition: none`) for instant 1:1 hardware-accelerated 60+ FPS tracking, and applied smooth elastic deceleration (`cubic-bezier(0.25, 1, 0.5, 1)`) upon gesture release.
  - **Bounded Zoom-Out Snap-Back**:
    - When pinching out below $1.0\times$ (or releasing pinch at $\le 1.02\times$), the viewer automatically and smoothly springs back to $1.0\times$ centered (`scale: 1, tx: 0, ty: 0`), preventing stranded translation offsets and black voids.
  - **Double-Tap Toggle & Synthetic Event Deconfliction**:
    - Double-tapping smoothly toggles between $1.0\times$ centered and $2.5\times$ focused on the tapped position.
    - Resolved rapid reversion bug where double-tapping on mobile touch devices zoomed in to 2.5x but immediately reverted back to 1.0x due to the browser's subsequent synthetic `dblclick` event seeing `scale > 1.05` and toggling zoom-out.
    - Added `lastTouchEndTime` tracking and suppressed synthetic `dblclick` and emulated `mousedown` events within 600ms of touch gestures, ensuring double-tap zoom smoothly transitions and stays at 2.5x until explicitly double-tapped again.
    - Tapping the dark backdrop at $1.0\times$ dismisses the viewer.
    - Opening or closing images completely resets translation and scale so newly opened photos never inherit panned offsets. Added desktop mouse wheel and click-drag support.
    - Full parity maintained between [`HP-Library/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library) and [`original-theme/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/).
  - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - Authored Playwright verification test [`verification/verify-image-zoom.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-image-zoom.cjs): 40/40 tests passed covering initial state, 1x pan lock, double-tap in & persistence against reversion, double-tap zoom out, bounded pan limits, pinch zoom focal tracking, sub-1x snap-back, and clean reopen resets.
  - Ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): 0 errors across all reference benchmarks.
  - Ran [`verification/verify-search-keyboard-focus.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-keyboard-focus.cjs): 26/26 passed.
- **Affected Files**:
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`verification/verify-image-zoom.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-image-zoom.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Automatic Search Input Focus & Soft Keyboard Summoning
- **Date**: 2026-09-14
- **Change**:
  - **Eliminated Redundant Text Box Tap**:
    - Previously, clicking the search icon in the bottom bar opened the search overlay with a temporary `readonly` attribute to suppress the Android IME/keyboard, forcing the user to perform an unnecessary secondary tap directly on the search text box before typing.
    - Removed the `readonly` suppression hack in [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) and [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js).
    - Configured `#btn-search` click to immediately remove `readonly`, call `searchInput.focus()`, and summon the Android soft keyboard via `requestAnimationFrame` and native bridge triggers.
  - **Native Keyboard Integration**:
    - Added `@JavascriptInterface fun showKeyboard()` and `@JavascriptInterface fun hideKeyboard()` in [`ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt) to directly command Android's `InputMethodManager`.
    - Automatically blur the input and hide the keyboard upon search execution (`runSearch`), search cancel/close (`#search-close`), Android back navigation (`__handleBack`), and search result selection.
  - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - Authored automated Playwright test suite [`verification/verify-search-keyboard-focus.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-keyboard-focus.cjs): 26/26 tests passed across both `HP-Library/` and `original-theme/`.
  - Re-ran [`verification/verify-search-history-and-style.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-history-and-style.cjs): 42/42 tests passed.
  - Re-ran [`verification/verify-search-and-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-and-navstack.cjs): 56/56 tests passed.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`verification/verify-search-keyboard-focus.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-keyboard-focus.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Highlight Menu Tap Suppression & Dynamic Scroll Repositioning
- **Date**: 2026-09-14
- **Change**:
  - **Suppressed Redundant Menu Re-summoning on Tap**:
    - In [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) and [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js), updated `wireHighlightTaps` to detect if `#sel-bar` is already open for the tapped highlight (`!selBar.hidden && activeHlId === hit.highlight.id`). Subsequent taps anywhere within that highlighted passage return immediately without re-summoning, repositioning, or flickering the floating menu.
  - **Dynamic Real-Time Scroll Repositioning**:
    - Implemented `getHighlightVisibleRect(doc, id)` which aggregates client rects for multi-line / multi-paragraph highlights and computes the bounding box of only the visible lines intersecting the viewport (`r.bottom > 0 && r.top < viewH && r.right > 0 && r.left < viewW`).
    - Implemented `positionSelBar(r, mode)` decoupling geometry calculation from UI construction. When a highlight scrolls out of view (`r.isOffscreen`), `#sel-bar` hides cleanly (`visibility = "hidden"`) while retaining listener tracking. When scrolled back into view, it instantly reappears (`visibility = "visible"`).
    - Wired `requestAnimationFrame` throttled scroll listeners on `doc.defaultView`, `doc`, and `window` across both scroll and paged reading modes.
  - **Dismissal on Non-Highlighted Tap**:
    - Configured `wireHighlightTaps` capture-phase click listener so tapping anywhere on a non-highlighted area of the page dismisses `#sel-bar` cleanly and stops event propagation, preventing accidental toolbar/header toggling.
  - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - Authored automated Playwright test suite [`verification/verify-highlight-tap-and-scroll.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-tap-and-scroll.cjs): 24/24 tests passed across both `HP-Library/` and `original-theme/`.
  - Re-ran [`verification/verify-auto-highlight-and-remember.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-auto-highlight-and-remember.cjs): 50/50 assertions passed.
  - Re-ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): 8/8 book/viewport configurations passed with 0 errors.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`verification/verify-highlight-tap-and-scroll.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-tap-and-scroll.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Full System Regression Audit & Engine Hardening
- **Date**: 2026-09-14
- **Change**:
  - **Comprehensive Multi-Suite Verification Audit**:
    - Executed all 23 regression, edge, journey, and rendering benchmark test suites across both modern (`HP-Library/`) and classic (`original-theme/`) themes, covering the full spectrum of reader features:
      - Custom touch selection & handles, word snapping, copy/Claude bridge.
      - Intelligent highlight tap tolerance, color swatches, deletion, full-text persistence, and note drawer display.
      - Option 3 full-screen search canvas, book-scoped search history, blank input on reopen, 1:1 circular clear badge, and Day/Sepia/Night color isolation.
      - Multi-jump navigation history stack unwinding across TOC, bookmarks, and search results.
      - Book Navigation drawer horizontal swipe carousel, track animation, and sliding indicator.
      - Appearance menu 42px uniform control heights, custom in-DOM font popovers with live typeface rendering, segmented alignment controls, and flow label ('Paged').
      - Zero footer bottom gap sealing across various screen densities (Pixel 7, Galaxy S20, Modern Tall, iPhone 14 Pro).
      - 3-dotted overflow menu with Highlights pen nib icon and direct drawer activation.
  - **Identified and Hardened Edge Cases**:
    - **`cancelSearch()` Status Clearing**: In [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) and [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js), updated `cancelSearch()` to immediately clear any in-flight `"Searching…"` status in `#search-results`, passing [`verification/edge-tests.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/edge-tests.cjs) Area 5.
    - **`setFlow(f)` Immediate State & Persistence**: In [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) and [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js), moved `flow = f` and `localStorage` persistence outside the deferred frame reflow callback, ensuring that mode switches take effect immediately even during chapter prefetching.
    - **Lithium Parity Verification**: Re-verified [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs) showing 100% pixel-perfect rendered geometry match against Lithium across all 4 benchmark books (*Frankenstein*, *Abundance*, *Atomic Habits*, *Maleficent Seven*) in both 412px phone and 800px tablet viewports.
  - **Android Build**: Synced engine assets and recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - Ran all 23 automated test suites: 100% passed, 0 failures.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`verification/edge-tests.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/edge-tests.cjs)
  - [`verification/journeys.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/journeys.cjs)
  - [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs)
  - [`verification/verify-implementation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-implementation.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Text Selection Regression Fix & Chromium ActionMode Parity
- **Date**: 2026-09-14
- **Change**:
  - **Identified Root Cause of Selection Regression in Android WebView**:
    - In [`ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt), `startActionMode` was previously delegated to `super.startActionMode(dummy)` where `dummy.onCreateActionMode` returned `false`.
    - In Android's framework, returning `false` from `onCreateActionMode` results in `startActionMode` returning `null`.
    - In Chromium's internal WebView engine (`SelectActionModeCallback.java`), receiving `null` from `mWebView.startActionMode(...)` is treated as an aborted action mode, triggering an automatic internal call to `mSelectionController.clearSelection()`. Consequently, any long-press gesture on Android immediately cleared/aborted the DOM text selection before `#sel-bar` or selection handles could be rendered.
  - **Implemented Non-Null `SelectionActionModeDummy`**:
    - Modeled after Lithium EPUB Reader's decompiled architecture (`HtmlContentWebView.java` and `SelectionActionModeDummy.java`):
      - Created `private class SelectionActionModeDummy : ActionMode()`.
      - In `web.startActionMode(callback, type)` and `web.startActionMode(callback)`, passed `SelectionActionModeCallbackDummy` to suppress the native system floating toolbar, and returned `SelectionActionModeDummy()`.
    - Returning a non-null `ActionMode` signals Chromium that action mode was accepted, keeping the DOM selection active, while `SelectionActionModeCallbackDummy` returning `false` ensures Android never spawns the conflicting native floating copy/share toolbar.
  - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via `./tools/build-reader.sh`.
- **Verification**:
  - Ran automated test suites:
    - [`verification/verify-custom-selection.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-custom-selection.cjs): 46/46 assertions passed (custom handles, word snapping, copy bridge, ask Claude bridge, selection rendering).
    - [`verification/verify-highlight-tap-tolerance.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-tap-tolerance.cjs): 22/22 assertions passed.
    - [`verification/verify-search-history-and-style.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-history-and-style.cjs): 42/42 assertions passed.
    - [`verification/verify-drawer-swipe-and-paged.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-drawer-swipe-and-paged.cjs): 58/58 assertions passed.
- **Affected Files**:
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Book Navigation Swipe Carousel & Flow 'Paged' Label
- **Date**: 2026-09-14
- **Change**:
  - **Appearance Menu Flow Label Update ('Pages' -> 'Paged')**:
    - Renamed the flow mode button label in the Appearance menu (`#flow-paged`) from `Pages` to `Paged` across both [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html) and [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html) (`[ Auto | Paged | Scroll ]`).
  - **Book Navigation Swipe Carousel & Animated Sliding Indicator**:
    - Built a touch-interactive horizontal carousel track for the Book Navigation drawer (`#toc`) across both themes:
      - Encapsulated `#toc-list`, `#notes-list`, and `#bm-list` inside `.drawer-carousel` and `.drawer-track` flex containers (`flex: 0 0 100%; width: 100%; height: 100%; overflow-y: auto;`).
      - Replaced static CSS `:after` tab underlines with an animated sliding indicator pill (`#drawer-tab-indicator.drawer-tab-indicator`) positioned below `#drawer-tabs`.
      - **Left and Right Swipe Gestures**:
        - Swiping Left moves forward through sections: `Contents` (0) -> `Highlights` (1) -> `Bookmarks` (2).
        - Swiping Right moves backward through sections: `Bookmarks` (2) -> `Highlights` (1) -> `Contents` (0).
        - Integrated interactive 1:1 touch tracking with elastic rubber-band boundary resistance at the ends.
        - Fluid decelerating snap animation driven by `cubic-bezier(0.2, 0, 0, 1)` over 320ms for both track and indicator.
        - **Directional Axis Locking**: Differentiates vertical list scrolling from horizontal tab swiping (`touch-action: pan-y;` and axis delta comparison), ensuring that scrolling up/down through long chapter or quote lists never triggers accidental tab switches.
        - **Click vs. Drag Disambiguation**: Captures and drops click events if a swipe gesture was performed, preventing accidental chapter selection when swiping tabs. Direct taps continue to select chapters immediately.
        - Dual input support: Handles native touch events (`touchstart`, `touchmove`, `touchend`, `touchcancel`) on mobile, mouse drag events on desktop, and keyboard `ArrowLeft`/`ArrowRight` navigation on `#drawer-tabs`.
        - Lazy data pre-hydration: Pre-renders notes and bookmarks data upon opening so that slides are fully formed and visible during swipe drag.
  - Synchronized updated engine assets to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Authored automated Playwright test suite [`verification/verify-drawer-swipe-and-paged.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-drawer-swipe-and-paged.cjs): 58 passed, 0 failed across Modern and Original themes (verifying 'Paged' text, carousel elements, tap switching, left/right swipes, boundary constraints, vertical scroll isolation, and click distinction).
  - Re-ran 10-jump navigation history test [`verification/verify-multi-jump-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-multi-jump-navstack.cjs): 84 passed, 0 failed.
  - Re-ran general regression suite [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs): Passed 100%.
  - Re-ran [`verification/verify-book-navigation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-book-navigation.cjs): Passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-drawer-swipe-and-paged.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-drawer-swipe-and-paged.cjs)

### Option 3 Search Canvas & Android Navigation Jump History Stack
- **Date**: 2026-09-14
- **Change**:
  - **Option 3 Search Canvas Redesign (Lithium Integrated Top Bar & Results Stream)**:
    - Completely replaced the dated floating dialog box with **Option 3 (Lithium Top Bar & Results Canvas)** across both the active reading engine ([`HP-Library/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library)) and the standalone classic aesthetic ([`original-theme/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/)):
      - Full-screen immersive canvas (`#search-overlay.search-canvas`) with zero backdrop bleed.
      - Integrated top navigation header (`#search-topbar.search-bar-header`) featuring an SVG back arrow button (`#search-close.search-back-btn`), search input container pill (`#search-bar.search-input-pill`), clear button with circular SVG glyph (`#search-clear`), and dedicated Search trigger button (`#search-run.search-action-btn`).
      - Context subbar (`#search-subbar.search-subbar`) displaying live result status count (`#search-count`) and active book title (`#search-book-title`).
      - Scrollable stream of CardView search results (`#search-results.search-results-stream`).
      - Floating CardView items (`.sr`) with uppercase chapter metadata tags (`.sr-meta`), clean readable excerpt typography (`.sr-text`), and bright rounded pills (`.sr-highlight`) over matched query terms.
    - **Strict Theme Isolation**:
      - Completely decoupled search overlay, headers, cards, and buttons from `--surface` and `--ink`.
      - In `HP-Library/`: Oxford Slate (`#1C3254`), Mint accents (`#38E5A3`), dark navy canvas (`#0f172a`), slate card surfaces (`#1e293b`), and white text.
      - In `original-theme/`: Pure White (`#FFFFFF`), Forest Green accents (`#356451`), soft neutral canvas (`#f1f5f9`), pure white card surfaces (`#FFFFFF`), and dark charcoal ink (`#0f172a` / `#334155`).
      - Tested across Day, Sepia, and Night reading themes: search canvas remains 100% invariant with zero color bleeding.
  - **Arbitrarily Deep Navigation Jump History Stack (`navBackStack`)**:
    - Architected an in-memory LIFO navigation jump history stack in both [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) and [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js) supporting up to 50 sequential jumps.
    - Captures high-precision location anchors via `ReadingLayout.capture(doc)` + chapter index + scroll/pagination offsets.
    - Intercepts and records jumps triggered by:
      - Search result clicks (`runSearch()`).
      - Table of Contents chapter jumps (`buildToc()`).
      - Bookmark selections (`gotoBookmark()`).
      - Highlights & Notes drawer selections (`renderNotesList()`).
      - In-book internal hyperlinks and cross references (`chapterguid`, `isSameDoc`, spine links).
      - Footnote link routing (`routeFootnoteLink()`).
      - Scrubber seekbar releases (`commit()`).
    - Contiguous duplicate positions are automatically deduplicated.
    - Implemented `popNavStack()` to smoothly rewind reading position step-by-step in exact reverse order via `ReadingLayout.restore(doc, entry.anchor)`.
    - Integrated with native Android back navigation in [`ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt):
      - Evaluates `window.__handleBack()`: closes open drawers/overlays first, then pops jump history entries one by one returning `true` to consume the event.
      - When the backstack is completely empty and no overlays are open, returns `false`, allowing Android to exit the reader cleanly to the bookshelf library.
  - **Cross-Iframe Lifecycle Safeguard**:
    - Resolved uncaught `TypeError` in `scrollToMatch` by adding optional chaining and try-catch guards around `doc.defaultView?.CSS?.highlights?.delete(...)` when cleaning up search highlights after iframe navigation.
  - Synchronized engine assets to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Authored [`verification/verify-multi-jump-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-multi-jump-navstack.cjs): Tested 10 sequential multi-modal jumps (TOC, bookmark, search) and unwound all 10 steps back to chapter 0 before exiting — 84 passed, 0 failed.
  - Authored [`verification/verify-search-and-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-and-navstack.cjs): 56 passed, 0 failed.
  - Ran [`verification/verify-highlight-tap-tolerance.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-tap-tolerance.cjs): 22 passed, 0 failed.
  - Ran [`verification/verify-custom-selection.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-custom-selection.cjs): 46 passed, 0 failed.
  - Full build compiled successfully via [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh).
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-search-and-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-and-navstack.cjs)
  - [`verification/verify-multi-jump-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-multi-jump-navstack.cjs)

### Book Navigation Modernization & Chrome Isolation
- **Date**: 2026-09-13
- **Change**:
  - Completely modernized the Book Navigation drawer ([`#toc`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) in the active reading engine ([`HP-Library/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library)):
    - Bound container background strictly to Oxford Slate (`#1C3254`) with pure white text and crisp divider accents, resolving the jarring contrast of the old default white/sepia container.
    - Upgraded `#toc-close` from a raw ASCII `×` character to an inline vector SVG close icon within a frosted mint rounded button (`background: rgba(46, 229, 157, 0.12); color: #2EE59D;`), matching the appearance panel close button.
    - Updated drawer navigation tabs ([`#drawer-tabs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with Crisp Mint (`#2EE59D`) active labels and 2.5px rounded indicator underlines.
    - Re-architected Table of Contents list items ([`#toc-list li a`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) into 46px rounded slots with smooth hover highlights, and highlighted the active reading chapter in a frosted mint pill container (`rgba(46, 229, 157, 0.14)`).
    - Redesigned Highlights & Notes list ([`#notes-list`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with card surfaces, color-matched highlight bars, and Crisp Mint note text.
    - Redesigned Bookmarks list ([`#bm-list`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with card containers and red trash icon delete buttons (`#EF4444`).
  - Updated [`original-theme/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/):
    - Bound `#toc` exclusively to `--chrome-*` design tokens (`--chrome-bg: #FFFFFF; --chrome-fg: #202522; --chrome-accent: #356451;`), fixing the bug where switching to Paper/Sepia or Night leaked into the drawer background.
    - Integrated SVG close icon with dark green accent styling.
  - Synchronized engine assets to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Automated test suite [`verification/verify-book-navigation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-book-navigation.cjs) passed 100%.
  - Full UI regressions [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs) passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-book-navigation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-book-navigation.cjs)

### Modern Note Icon Upgrade: Option 2 (Compose Note: Card & Pen)
- **Date**: 2026-09-13
- **Change**:
  - Replaced physical ballpoint pen icon in [`#sel-bar [data-selact="note"]`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html) with **Option 2 (Compose Note: Card & Pen)** across both the active reading engine ([`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) and the standalone archive ([`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)).
  - Option 2 adopts the SF Symbols / Apple Books modern note standard (`d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"` card outline with `d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"` angled stylus).
  - Synchronized updated engine assets to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh).
- **Verification**:
  - [`verification/verify-highlight-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-icons.cjs) passed 100% for both `HP-Library/` and `original-theme/`.
  - [`verification/verify-original-theme.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-original-theme.cjs) passed 100%.
  - Updated visual preview in [`original-theme/previews/original-theme-highlight.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/previews/original-theme-highlight.png).
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-highlight-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-icons.cjs)
  - [`original-theme/previews/original-theme-highlight.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/previews/original-theme-highlight.png)
- **Date**: 2026-09-13
- **Change**:
  - Created standalone [`original-theme/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/) folder hosting the complete reading engine assets in the classic aesthetic:
    - Pure White (`#FFFFFF`) header and footer chrome.
    - Dark Green (`#356451`) accents for progress bar, active states, and icons.
    - Black / Dark Ink (`#202522`) for chapter title, navigation buttons, and overflow options.
  - **Fixed Root UI Bleed / Chrome Inversion Bug**:
    - Previously, changing reading theme to Paper/Sepia or Night caused `--surface` and `--ink` on `:root` to mutate, inverting the header, footer, menus, and sheets into brown or dark charcoal.
    - Resolved by architecting isolated `--chrome-*` design tokens on `:root` that remain invariant regardless of `body.sepia` or `body.night` classes.
  - Included all state-of-the-art UI upgrades:
    - Style 3 steppers with mint rounded button pills and dark green vector glyphs.
    - Search Option 4 hollow magnifying glass icon.
    - Dynamic bookmark toggle in the 3-dot overflow menu.
    - Pen Option 1 (retractable ballpoint) and Red Trash Can Option 2 (`#EF4444`) icon-only highlight toolbar.
  - Added helper switcher script [`original-theme/switch-to-original-theme.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/switch-to-original-theme.sh) and full documentation in [`original-theme/README.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/README.md).
- **Verification**:
  - Authored automated Playwright test suite [`verification/verify-original-theme.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-original-theme.cjs).
  - Verified across Day, Sepia, and Night reading themes: `#topbar` and `#botbar` background remains strictly `#FFFFFF`, title remains `#202522`, and progress bar remains `#356451`.
  - Generated visual previews in [`original-theme/previews/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/previews/).
- **Affected Files**:
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`original-theme/reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader-ui.js)
  - [`original-theme/reading-layout.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reading-layout.js)
  - [`original-theme/switch-to-original-theme.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/switch-to-original-theme.sh)
  - [`original-theme/README.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/README.md)
  - [`verification/verify-original-theme.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-original-theme.cjs)
  - [`original-theme/previews/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/previews/)
- **Date**: 2026-09-13
- **Change**:
  - Installed **Pen Option 1 (Retractable Ballpoint)** into the highlight toolbar Note button ([`#sel-bar [data-selact="note"]`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)).
  - Installed **Trash Can Option 2 (Dynamic Action Lid in `#EF4444`)** into the Delete button ([`#sel-bar [data-selact="del"]`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)).
  - Confirmed both buttons are completely icon-only without redundant text labels, perfectly centered in 38×38px rounded square buttons.
  - Synchronized engine assets to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and compiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Dedicated icon assertion test ([`verification/verify-highlight-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-icons.cjs)) passed 100%.
  - Full UI regression suite ([`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs)) passed 8/8 tests with zero console errors.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`new-pen-options/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/new-pen-options/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-highlight-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-icons.cjs)

### Highlight Toolbar: Icon-Only Redesign & Pen / Red Trash Can SVG Collection
- **Date**: 2026-09-13
- **Change**:
  - Removed textual labels `'Note'` and `'Delete'` from the selection highlight action toolbar ([`#sel-bar`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)).
  - Updated [`reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css) to transition `.selection-action` into dedicated 38×38px rounded square buttons with centered vector icons, matching the geometry and vertical rhythm of color swatches.
  - Enhanced delete button styling ([`.selection-delete`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)) to use bold accent red (`#EF4444`) with soft crimson hover pill highlight (`rgba(239, 68, 68, 0.12)`).
  - Designed and generated 5 curated Pen SVG vector options and 5 curated Red Trash Can SVG vector options in [`highlight-options/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/highlight-options/):
    - **Pen Options**: Option 1 (Modern Edit Pencil), Option 2 (Fountain Pen Nib), Option 3 (Pen Writing on Note Line), Option 4 (Technical Stylus), Option 5 (Feather Quill).
    - **Trash Can Options (Red)**: Option 1 (Modern Minimalist Bin), Option 2 (Dynamic Action Lid), Option 3 (Rounded Compact Can), Option 4 (Solid Silhouette Can), Option 5 (Wireframe Basket).
  - Built showcase gallery ([`highlight-options/index.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/highlight-options/index.html)) and rendered high-res screenshot previews ([`highlight-options/previews/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/highlight-options/previews/)).
  - Synchronized assets and rebuilt [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Full UI regression suite ([`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs)) passed with zero errors.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`highlight-options/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/highlight-options/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Design Implementation: Variation 1 (Oxford Slate & Crisp Mint), Configuration A & Style 3 Steppers
- **Date**: 2026-09-13
- **Change**:
  - **Variation 1 (Oxford Slate Chrome + Crisp Mint Interactive Controls)**:
    - Chrome header and footer styled in rich Oxford Slate (`#1C3254`).
    - Chapter title and contextual text styled in Pure White (`#FFFFFF`).
    - Interactive icons and controls styled in Crisp Mint (`#2EE59D`): back button, overflow menu button, contents button, font settings button, and search button.
    - Active tool buttons (such as `#btn-font` when appearance sheet is open) feature a soft frosted mint rounded pill container (`background: rgba(46, 229, 157, 0.16); border: 1px solid rgba(46, 229, 157, 0.35); border-radius: 10px;`).
    - Reading progress slider updated with Crisp Mint active track fill (`#2EE59D`) and hollow ring progress thumb (`border: 2px solid #2EE59D; background: #1C3254;` matching the Oxford Slate bar).
    - Preserved Search Option 4 geometry strictly hollow with 2.2px contour.
  - **Configuration A (3-Dotted Overflow Menu)**:
    - Overflow menu styled in Oxford Slate (`#1C3254`) with subtle translucent border (`rgba(255, 255, 255, 0.14)`), 12px rounded corners, and deep elevation shadow.
    - Dedicated dynamic bookmark toggle (`Add bookmark` / `Remove bookmark`) with Crisp Mint `#2EE59D` vector ribbon icon and Pure White `#FFFFFF` text.
  - **Style 3 Steppers (Frosted Mint Squircles) & Appearance Sheet Overhaul**:
    - Replaced generic +/- characters with sleek 36×36px frosted squircle buttons (`border-radius: 10px; background: rgba(46, 229, 157, 0.12); border: 1px solid rgba(46, 229, 157, 0.35); color: #2EE59D;`).
    - Integrated crisp inline vector SVGs for minus (`line x1="5" y1="12" x2="19" y2="12"`) and plus (`line x1="12" y1="5" x2="12" y2="19"` + horizontal line) with 2.6px stroke width and rounded line caps.
    - Numerical outputs formatted in dark frosted containers (`background: rgba(10, 20, 35, 0.6); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; color: #FFFFFF; font-variant-numeric: tabular-nums;`).
    - Sheet header, close button, segmented reading flow buttons, and theme cards styled in Oxford Slate and Crisp Mint accents.
  - **Build & Synchronization**:
    - Rebuilt debug APK [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) via [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh).
- **Verification**:
  - Created and executed [`verification/verify-implementation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-implementation.cjs) verifying computed styles, geometry, dimensions, active classes, and toggle flows.
  - Full UI regression suite [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs) passed with zero errors.
  - Dynamic bookmark and search icon suite [`verification/test-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/test-icons.cjs) passed with zero errors.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader-ui.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader-ui.js)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`verification/verify-implementation.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-implementation.cjs)

### Vector Icon Upgrades: Search (Option 4) & Dynamic Bookmark (Options 1 & 2)
- **Date**: 2026-09-13
- **Change**:
  - Integrated **Search Option 4 (SF Pro Sleek)** with refined 2.2px balanced vector geometry into the bottom toolbar ([`#btn-search`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) and the search modal bar ([`#search-bar`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)).
  - Implemented dynamic **Bookmark** states in the overflow menu ([`#menu-bm-toggle`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)):
    - **Option 1 (Classic Outline Ribbon)**: Rendered when a bookmark does not yet exist at current location and needs to be added (label: "Add bookmark").
    - **Option 2 (Solid Silhouette Ribbon)**: Rendered when a bookmark already exists at current location and needs to be removed (label: "Remove bookmark").
  - Updated [`reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css) to eliminate hardcoded `fill: currentColor` on `#overflow-menu svg`, allowing outline and solid vector paths to render faithfully without style collision.
  - Updated [`reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js) in `updateBmMenuLabel()` to dynamically swap between `BM_ICON_ADD_SVG` and `BM_ICON_REMOVE_SVG` on page changes and menu open events.
  - Synchronized updated engine files to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/) and compiled clean debug APK [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk).
- **Verification**:
  - Automated test [`verification/test-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/test-icons.cjs) passed with full assertion coverage for search geometry, initial outline state, bookmarked solid state, and outline reversion upon removal.
  - All 8 tests in [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs) passed with zero JavaScript errors.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`verification/test-icons.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/test-icons.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Initial Setup & Baseline State
- **Date**: 2026-09-12
- **Change**: Initialized [`Progress.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Progress.md) and completed project survey across engine assets, Android application source, build tooling, and verification fixtures.
- **Rationale**: Establishes a transparent tracking mechanism for all future iterations, outlining what modifications are made and the technical rationale behind each change.
- **Affected Files**:
  - [`Progress.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Progress.md) (Created)

### Reader Navigation Bar Reorganization
- **Date**: 2026-09-12
- **Change**:
  - Reorganized `#topbar`: Removed Search and 'Aa' buttons; added a 3-dotted overflow menu button ([`#btn-menu`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) on the right.
  - Reorganized `#reader-actions` in `#botbar`: Replaced Bookmark and Notes buttons with:
    - **Left**: **Search** ([`#btn-search`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with magnifying glass SVG and text label "Search".
    - **Center**: **Contents** ([`#btn-drawer-contents`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with table of contents SVG and text label "Contents".
    - **Right**: **Appearance** ([`#btn-font`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)) with Lithium-style `ic_action_display_settings` SVG vector ('A' with miniature settings cog) and text label "Aa".
  - Configured [`#overflow-menu`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html): Set up themed dropdown anchored below the 3-dotted menu, with "Add bookmark" / "Remove bookmark" as its sole action.
  - Enhanced Styling in [`reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css): Added styled `#overflow-menu` dropdown with 12px rounded corners, themed surfaces, dividers, and elevation shadow; unsuppressed `#btn-menu` and `#overflow-menu`; ensured bottom-bar action SVGs render cleanly at 21×21px.
  - Synced Engine Assets: Copied updated `reader.html`, `reader.css`, and `reader.js` to [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/).
- **Rationale**: Fulfills user request to move Search and Appearance to the bottom bar, replace Bookmark and Notes, adopt Lithium's display settings wheel symbol, and provide a 3-dotted top-bar menu for bookmarking while strictly preserving design system aesthetics and token consistency.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs)
  - [`Progress.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Progress.md)
- **Verification**:
  - Executed `node verification/ui-regressions.cjs`.
  - All 7 UI regression tests passed with zero JavaScript console errors.
  - Successfully compiled the Android APK via [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh) into [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) (7.2MB).
  - Visual verification via generated screenshots:
    - [`verification/ui/day-reader.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/day-reader.png) (Day reader with topbar and new bottom bar)
    - [`verification/ui/overflow-menu.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/overflow-menu.png) (3-dotted menu open showing 'Add bookmark')
    - [`verification/ui/night-page-sheet.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/night-page-sheet.png) (Night appearance sheet opened from bottom bar)
    - [`verification/ui/search.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/search.png) (Search overlay opened from bottom bar)

### Highlight Controls, Deletion, Previous Chapter Positioning, Toast Removal & Tap Halo Fixes
- **Date**: 2026-09-12
- **Change**:
  1. **Direct Highlight Swatches & Removal**:
     - Removed intermediate "Highlight" and "Color" popup buttons from selection toolbar (`#sel-bar`).
     - Placed 4 color swatch buttons directly in `#sel-bar`: Yellow (`hl-y`), Green (`hl-g`), Blue (`hl-b`), and Pink (`hl-p`). Tapping any color swatch creates the highlight in 1 single tap.
     - Fixed highlight deletion: Fixed CSS specificity issue where `.selection-delete` was suppressed by default; properly toggle `existing-highlight` class on `#sel-bar` and unhide delete button when an existing highlight is tapped. Tapping Delete removes the highlight from DOM and storage in place without page reload.
     - When tapping an existing highlight, tapping a different color swatch recolors the highlight in place.
  2. **End-of-Chapter Toast Removal**:
     - Removed the `"↑ swipe for next chapter"` dialogue / toast message when scrolling near the bottom of a chapter.
  3. **Previous Chapter End Positioning**:
     - Fixed backward navigation (via page tap, volume keys, or horizontal swipe) so the reader consistently lands at the **end** of the previous chapter (last page in paged mode, bottom scroll offset in scroll mode) instead of jumping to the start of the chapter.
     - In `beginSlide(dir)`: When sliding backward (`dir < 0`), pre-positions the off-screen frame at the end of the previous chapter so dragging smoothly reveals the final page/bottom.
     - In `commitSlide(dir)`: Ensures both paged and scroll modes accurately position and persist at the end of the previous chapter.
     - In `prefetchNeighbour`: Automatically pre-positions prefetched previous chapters at their end.
  4. **Button Blue Tap Halo Elimination**:
     - Suppressed `-webkit-tap-highlight-color: transparent;` globally across all interactive elements (`*`, `button`, `input`, `select`, `textarea`, `a`) to eliminate the Android WebView blue/cyan tap overlay.
     - Suppressed default focus outline on touch taps with `:focus:not(:focus-visible) { outline: none; }` while retaining accessible `:focus-visible` for keyboard navigation.
     - Added subtle `:active` press feedback (`opacity: 0.72;`) matching the reader's active theme.
  5. **Sync Engine Assets & APK Generation**:
     - Synced updated engine assets to `bookshelf-app/app/src/main/assets/engine/`.
     - Successfully recompiled `Pensieve-Reader-Test.apk`.
- **Rationale**: Directly resolves user reports: (1) highlights could not be removed and required an unnecessary sub-menu to pick colors; (2) reaching the end of a chapter displayed an annoying toast; (3) going back to the previous chapter jumped to its start instead of its end; and (4) tapping buttons produced an unprofessional blue halo in the WebView.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs)
  - [`verification/edge-tests.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/edge-tests.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
  - [`Progress.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Progress.md)
- **Verification**:
  - Executed `node verification/ui-regressions.cjs`: All 8 tests passed with 0 errors.
  - Executed `node verification/edge-tests.cjs`: All 6 edge tests passed with 0 errors.
  - Verified visual appearance via screenshots:
    - [`verification/ui/highlight-toolbar.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/highlight-toolbar.png) (Direct color swatches + Note button)
    - [`verification/ui/highlight-edit-delete.png`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui/highlight-edit-delete.png) (Direct color swatches + Note + Delete button)
  - Built Android APK via [`tools/build-reader.sh`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/tools/build-reader.sh) into [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) (7.2MB).

### Architectural & Interaction Fixes: Gesture Handling, Document Parsing, Link Routing, Footnotes, Search & Media
- **Date**: 2026-09-12
- **Change**:
  1. **Fixed Swallowed Taps & Shared Interactive Element Classification**:
     - Diagnosed root cause of swallowed taps in *The Making of the Atomic Bomb* foreword: Self-closing print page anchors (`<a id="page_2"/>`) inside `<p>` elements are treated by HTML5 parsers as unclosed `<a>` tags and replicated across subsequent paragraphs via the Adoption Agency Algorithm. Because `wireLinks` queried `ev.target.closest("a")`, it intercepted clicks on non-link named anchors and swallowed them before reaching `toggleChrome()`.
     - In [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js): Replaced `closest("a")` with `closest("a[href]")` so named anchors without `href` never intercept reading taps.
     - Defined shared `INTERACTIVE_SELECTOR = 'video, audio, button, input, select, textarea, .hp-widget, a[href]'` across tap and swipe handlers (`touchstart` and `touchend`), allowing swipes and taps across named anchor text while preserving link clicks and widget interactivity.
  2. **Manifest MIME Resolution & Robust Document Parsing Fallback**:
     - In [`ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt): Added `loadManifestMimes(bookId)` to parse the EPUB OPF manifest XML. In `BookFilesHandler.respond`, declared manifest MIME types take precedence over filename extensions (e.g. `ops/xhtml/foreword.html` declared as `application/xhtml+xml` is served as XHTML).
     - In [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js): Cached `manifestMediaTypes` in `parseSpine()`. Introduced `parseDocument(text, mediaType)` with XML parsing and fallback to HTML DOM parsing on malformed XHTML.
     - In `onFrameLoad`: Verified that if `parsererror` is present or chapter enhancement throws, execution halts immediately with `fatal(...)` without setting `_readerReady = true` or marking damaged frames ready.
  3. **Eliminated Silent Link Failures**:
     - In `wireLinks`: Removed premature `ev.preventDefault()`. Prevent default navigation only when actively handling or intentionally rejecting a link.
     - Provided explicit outcomes:
       - Spine chapters: Navigated with `loadChapter`.
       - Same-document fragments: Scrolled if target element exists; displayed `hint("Destination not found")` if missing.
       - Footnotes (`noteref`): Fetched and displayed note popup if found; displayed `hint("Note not found")` if missing.
       - Non-spine internal documents: Fetched and displayed note popup if found; displayed `hint("Destination not found")` if missing or 404.
       - Malformed URLs: Handled gracefully with `hint("Invalid link")`.
       - External links: Allowed default navigation without interception.
  4. **Preserved Footnote Resource Context**:
     - In `showFootnote(fnEl, sourceUrl)`: Accepted `sourceUrl` and resolved relative URLs on embedded media (`img`, `video`, `audio`, `source`) and hyperlinks (`a[href]`).
     - Added click listener on footnote popup (`routeFootnoteLink`) to route backlinks to original chapter text or cross-referenced notes through the reading engine router.
  5. **Centralized Search Cancellation**:
     - Introduced `cancelSearch()` with `searchGeneration` counter.
     - Centralized cancellation across `searchClear`, `searchOverlay` outside click, `#search-close`, Escape key, and `window.__closeTopOverlay()`.
     - In `runSearch()`: Wrapped chapter text fetching and parsing in `try/catch`, ensuring search errors or cancellations never leave `"Searching…"` stuck indefinitely.
  6. **Native Media Source Tracking & Re-resolution**:
     - In `installNativeMedia`: Tracked `media.__declaredSource`, active `media.__blobUrl`, and `media.__resolveGen`.
     - Invalidate obsolete fetches, revoke old blob URLs, and reset `media.__ready = false` when external scripts or mutations change `media.src` or `<source src="...">`.
     - Configured `MutationObserver` to watch `attributes: ['src']` on media and `<source>` elements, and monitored `emptied` events.
  7. **Engine Asset Sync & APK Compilation**:
     - Synced updated engine files to `bookshelf-app/app/src/main/assets/engine/`.
     - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh`.
- **Rationale**: Completely resolves the 6 architectural and interaction issues specified by the user, addressing swallowed taps, self-closing print anchors, manifest MIME resolution, malformed document parsing, explicit link routing, footnote relative resources, search invalidation, and dynamic native media source switching.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`HP-Library/reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader-ui.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader-ui.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader-ui.js)
  - [`verification/edge-tests.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/edge-tests.cjs)
  - [`Progress.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Progress.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)
- **Verification**:
  - Executed `node verification/edge-tests.cjs`: 12 of 12 tests passed, including:
    - PASS `Area 1: Atomic Bomb foreword passage taps toggle chrome and swipes work`
    - PASS `Area 2: parseDocument handles XHTML and falls back on malformed markup`
    - PASS `Area 3: Explicit link routing and error feedback for missing destinations`
    - PASS `Area 4: Footnote resource context preserves relative URLs and routes links`
    - PASS `Area 5: Centralized search cancellation`
    - PASS `Area 6: Native media resets state and revokes blob when source changes`
  - Executed `node verification/ui-regressions.cjs`: 8 of 8 UI regression tests passed.
  - Successfully compiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL in 10s).

## Session 2026-09-12 (Night): Default Scroll Flow, Stepped Line Spacing & Percentage Margins

- **Goals & User Requests**:
  1. Default reading flow to `scroll` for all books.
  2. Redesign Line Spacing to match Text Size stepper layout (`- / value / +`), ranging from `1.3` to `2.0` in `0.05` increments.
  3. Redesign Margins to Lithium-style percentage stepper (`- / value / +`), ranging from `0%` to `10%` in `0.5%` increments (default: `5%`).
- **Key Changes**:
  - **Reader HTML UI** ([`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)):
    - Replaced the line spacing preset group with a `.setting-row` stepper (`#btn-spacing-minus`, `<output id="spacing-val">1.5</output>`, `#btn-spacing-plus`).
    - Replaced the margin preset group with a `.setting-row` stepper (`#btn-margin-minus`, `<output id="margin-pct">5%</output>`, `#btn-margin-plus`).
    - Maintained hidden compatibility controls for headless/test environments.
  - **Reader CSS** ([`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)):
    - Added `.stepper button:disabled` styling (`opacity: 0.35; cursor: default;`) for boundary states.
  - **Reader Logic** ([`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)):
    - Flow now defaults to `'scroll'` across all books when opening fresh documents. Legacy unversioned `'auto'` states seamlessly default to `'scroll'`.
    - Implemented `SPACING_STEPS` (`1.3` to `2.0` in `0.05` steps) and bound `#btn-spacing-minus` / `#btn-spacing-plus` with automatic boundary button disabling.
    - Implemented `MARGIN_STEPS` (`0` to `10` in `0.5` steps) and bound `#btn-margin-minus` / `#btn-margin-plus` with automatic boundary button disabling.
    - `applyFlow` now feeds `marginPercent` directly into `ReadingLayout.configure`, identically matching Lithium's percentage layout.
  - **Asset Sync & Build**:
    - Synchronized all assets to `bookshelf-app/app/src/main/assets/engine/`.
    - Rebuilt `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL).
  - **Automated Verification**:
    - Updated `verification/ui-regressions.cjs` to test step transitions, boundary disabling, scroll flow default, and compact sheet height.
    - 8 of 8 UI regression tests and 12 of 12 edge tests passing.

## Session 2026-09-13: Line Spacing Flicker Elimination & Zero-Drift Viewport Anchoring

- **Goals & User Requests**:
  1. Fix severe text flickering and layout jumps when adjusting line spacing.
  2. Maintain smooth, instant reading flow adjustments in scroll mode without re-rendering flashes or viewport jumps.
- **Root Cause Analysis**:
  1. **Style Element Detachment**: In `applyFontScale`, `doc.head.appendChild(el)` was executed on every invocation even when `el` was already attached. Moving or re-attaching `<style>` elements causes WebKit/Blink to invalidate its stylesheet resolver cache and re-parse CSS rules, flashing unstyled content (FOUC) and repainting layers.
  2. **Unnecessary Layout Re-Configuration**: `reflowKeepPosition` ran `applyFlow(f.contentDocument)` on all typography changes, re-running `ReadingLayout.configure`, rewriting selector rules, and re-measuring pages even for simple line-height adjustments.
  3. **Async Double-RAF Delay**: `reflowKeepPosition` awaited `ReadingLayout.ready(doc)` (waiting for `fonts.ready`, decoding every image in the chapter, and waiting 2 animation frames). During this async delay, the document rendered with the new line-height at the old scroll offset, producing a visible jump before restoration.
  4. **Anchor Teleportation to Top Margin**: In `reading-layout.js`, `capture(doc)` only recorded `{ offset }`, omitting the anchor's viewport Y coordinate. In `restore(doc, anchor)`, scroll mode scrolled to `rect.top + w.scrollY - (s?.margin || 0)`, forcing the text to the top margin (`18px`) and teleporting the user up by 50–200+ pixels.
- **Key Changes**:
  - **Reading Layout** ([`HP-Library/reading-layout.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reading-layout.js)):
    - `capture(doc)` records `viewportY: rect.top` alongside character offset.
    - `restore(doc, anchor)` calculates target viewport Y: `w.scrollTo({ top: Math.max(0, rect.top + w.scrollY - targetViewportY), behavior: 'instant' })`.
  - **Reader Engine** ([`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)):
    - In `applyFontScale`, `hp-font-scale` is kept permanently attached to `doc.head` and `textContent` is updated strictly when changed (`el.textContent !== nextCss`).
    - In `onFrameLoad`, `hp-reader-style` and `hp-theme` are mounted before `applyFontScale(doc)` so `hp-font-scale` is appended last in `head` naturally.
    - In `reflowKeepPosition`, typography changes in scroll mode are restored synchronously in the exact same microtask, bypassing `applyFlow` and `ReadingLayout.ready`.
    - `setFlow` and `setMarginPercent` pass `{ flowChanged: true }` so layout reconfigurations run only when flow structure actually changes.
  - **Asset Sync & Android Build**:
    - Synchronized engine files to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL in 1s).
- **Automated Verification**:
  - Added [`verification/test-spacing-flicker.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/test-spacing-flicker.cjs): verified `< 0.44px` sub-pixel visual anchor stability before vs after spacing changes with zero style element detachment and zero intermediate paint jumps.
  - Ran `verification/ui-regressions.cjs`: 8 of 8 tests passed.

## Session 2026-09-13 (Night): Unified Oxford Slate App Chrome

- **Goals & User Requests**:
  1. Prevent the header and footer from changing color whenever the book theme changes.
  2. Implement **Oxford Slate** (`#1C3254`) as the permanent, unified app chrome color for the header and footer across all book themes.
- **Key Changes**:
  - **Reader Styles** ([`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)):
    - Defined root chrome variables: `--chrome-bg: #1C3254;`, `--chrome-fg: #ffffff;`, `--chrome-muted: rgba(255, 255, 255, 0.82);`, `--chrome-track: rgba(255, 255, 255, 0.28);`, `--chrome-hover: rgba(255, 255, 255, 0.15);`.
    - Bound `#topbar` and `#botbar` to `--chrome-bg` and `--chrome-fg` with refined drop shadows (`0 1px 4px rgba(0,0,0,0.25)` and `0 -1px 4px rgba(0,0,0,0.2)`).
    - Styled `#chapter-title`, `#topbar .icon-button`, `#footer-meta`, `#progress`, `#progress-thumb`, and `#reader-actions button` to use high-contrast white and translucent white, ensuring perfect legibility across all themes.
    - Preserved independent modal/dialog surface styling for bottom sheets and popup menus.
  - **HTML Meta** ([`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)):
    - Added `<meta name="theme-color" content="#1C3254">`.
  - **Android Theme** ([`bookshelf-app/app/src/main/res/values/styles.xml`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/res/values/styles.xml)):
    - Set `android:statusBarColor` and `android:navigationBarColor` to `#1C3254` so native Android system bars seamlessly match the app chrome.
  - **Asset Sync & Build**:
    - Mirrored updated files to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL).
- **Automated Verification**:
  - Ran `verification/test-spacing-flicker.cjs`: PASSED.
  - Ran `verification/edge-tests.cjs`: 12 of 12 PASSED.
  - Swapped position of Appearance (`#btn-font`) and Search (`#btn-search`) in `#reader-actions` footer navigation: order is now **Appearance (`Aa`)**, **Contents**, **Search**.
  - Synchronized assets and rebuilt `Pensieve-Reader-Test.apk`.

### Appearance Menu Overhaul, Custom Font Popover, Segmented Alignment & Full-Text Highlights
- **Date**: 2026-09-13
- **Change**:
  - **Custom In-DOM Font Popover (`#font-trigger`, `#font-popover`)**:
    - Replaced native Android gray select dialog with a bespoke in-DOM web popover.
    - Rendered each font option in its actual typeface (*Arbutus Slab*, *Domine*, *Lato*, *Open Sans*, *PT Serif*, *System serif*, *System sans*) using local `@font-face` bindings.
    - Features active checkmark icons, hover highlight states, outside-click dismissal, and keyboard accessibility.
    - Retained `<select id="font-choice" class="visually-hidden-compat">` for 100% backward interoperability with existing automated regression suites.
  - **Segmented Pill for Text Alignment (`#align-group`)**:
    - Replaced the full-width dropdown with a 3-button segmented pill control: `[ Original | Left | Justified ]`.
    - Directly triggers reflow and preserves reading position across changes.
    - Kept `<select id="text-align" class="visually-hidden-compat">` synchronized behind the scenes.
  - **Elimination of 2-Line Menu Waste**:
    - Converted `Font`, `Text size`, `Line spacing`, `Alignment`, and `Brightness` to single, compact `.setting-row` lines with labels on the left and controls on the right.
    - Reduced overall sheet height by over 40%, completely eliminating the need to scroll to access any settings.
  - **Full-Text Highlights in Book Navigation**:
    - Removed arbitrary 80-character snippet truncation and 300-character creation truncation in the Book Navigation drawer (`#toc`).
    - Added `getHighlightText(h)` to safely resolve the complete highlighted text from `chapterTextCache` for older highlights.
    - Added `overflow-wrap: break-word; word-break: break-word;` to `.nl-quote` so multi-sentence paragraphs wrap cleanly.
  - **Neutral Chapter Names (Removed Green Accent)**:
    - Chapter names in the highlights drawer (`.nl-note`) and Table of Contents (`#toc-list li a.active`) now use standard neutral/ink text colors rather than bright green accent.
  - **Option 3: Unified Vibrant Drawer Palette for Highlights**:
    - Replaced pale 92% lightness border colors in drawer cards with rich UI tones: Pink (`#F472B6`), Blue (`#38BDF8`), Green (`#10B981`), Yellow (`#F59E0B`), while preserving soft pastel highlights on the book page.
- **Verification**:
  - [`verification/verify-appearance-redesign.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-appearance-redesign.cjs) passed 100%.
  - [`verification/verify-highlights-fulltext.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlights-fulltext.cjs) passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Appearance Menu Option 2: +15% Uniform Scaling (42px Standard) & Highlights in 3-Dot Menu
- **Date**: 2026-09-13
- **Change**:
  - **Uniform Mathematical Scaling (+15%)**:
    - Enlarged all interactive controls (`.custom-select-trigger`, `.popover-option`, `.seg-btn`, `.stepper button`, `.stepper output`, `.theme-dot`, `.brightness-wrapper`) from `36px` to **`42px`**.
    - Expanded `.setting-row` line height to `50px`, `.appearance-tabs button` to `50px`, and `#aa-panel .panel-heading` to `60px`.
    - Balanced screen coverage to ~49% of mobile viewports, keeping the reading text visible while maximizing touch targets.
  - **Highlights Option in 3-Dotted Overflow Menu**:
    - Added dedicated `#menu-highlights` action to `#overflow-menu` alongside "Add bookmark".
    - Embedded classic fountain pen gold nib vector icon (`var(--chrome-accent)`).
    - Tapping immediately opens Book Navigation drawer switched directly to the Highlights (`notes`) tab.
- **Verification**:
  - [`verification/verify-appearance-redesign.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-appearance-redesign.cjs) passed 100%.
  - [`verification/verify-overflow-highlights.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-overflow-highlights.cjs) passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Footer Gap Sealing, System Volume Keys Restoration & Bookish Warm Hyperlink Palette
- **Date**: 2026-09-13
- **Change**:
  - **Footer Bottom Gap Sealing (Subpixel & Safe-Area Fix)**:
    - Shifted `#botbar` downwards by 4px (`bottom: -4px`) and compensated internal padding (`padding-bottom: calc(11px + env(safe-area-inset-bottom))`), pulling the bar physically past display edges on high-DPR screens.
    - Appended 48px bleed pseudo-element curtain (`::after`) in `var(--chrome-bg)` to eliminate any subpixel gaps.
  - **Restoration of Standard System Volume Key Handling**:
    - Removed `onKeyDown` override and `pageBy` method from `ReaderActivity.kt`. Hardware volume buttons now adjust media volume natively as expected on Android.
  - **Hyperlink Colors (Option 2: Bookish Warm Palette)**:
    - Configured explicit link colors across reading themes: Day: `#0066cc` (Sapphire Blue), Sepia: `#9c411e` (Terracotta / Burnt Sienna), Night: `#f0df69` (Lithium Warm Amber Gold).
    - Updated `applyTheme()` with `a[href], a[href] * { color: ${colors.link} !important; }`, while isolating anchor targets without `href` and preserving highlight priority.
- **Verification**:
  - [`verification/verify-footer-gap.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-footer-gap.cjs) passed across Pixel 7, Galaxy S20, iPhone 14 Pro, Modern Tall viewports.
  - [`verification/verify-option2-links.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-option2-links.cjs) passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Custom Hardware-Accelerated Selection Handles, Word Snapping, Copy & Ask Claude (Option B)
- **Date**: 2026-09-14
- **Change**:
  - **Custom Hardware-Accelerated Handles (`#handle-start`, `#handle-end`)**:
    - Built custom teardrop handles positioned strictly via GPU `translate3d(x, y, 0)`.
    - Generous 44×44px touch targets with a 25px vertical offset so fingers never obstruct the selected text.
    - Suppressed Android's erratic native `FloatingActionMode` via `SelectionActionModeCallbackDummy` in `ReaderActivity.kt`.
  - **Fluid Word-Boundary Snapping**:
    - Implemented unicode-aware magnetic word snapping (`snapToWordStart`, `snapToWordEnd`) executing inside `requestAnimationFrame`.
  - **Copy & Ask Claude Actions in `#sel-bar`**:
    - Added **Copy** action connected to system clipboard via native bridge `BookshelfNative.copyToClipboard()`.
    - Added **Ask Claude** action dispatching intent to Claude Android app (`com.anthropic.claude`) with fallback to `https://claude.ai/new?q=...`.
  - **Zero-Cloning 1000x Speedup in `captureSelection`**:
    - Replaced heavy `prefix.cloneContents()` DOM cloning with in-memory `getRangeOffsets(doc, range)`. Benchmark plummeted from ~50ms to **0.042ms – 0.088ms**, eradicating all selection lag.
- **Verification**:
  - [`verification/verify-custom-selection.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-custom-selection.cjs) passed 46/46 tests (100%).
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Intelligent Line-Rect Highlight Tap Hit-Testing with Multi-Layer Guards (Option 3)
- **Date**: 2026-09-14
- **Change**:
  - **The Problem**: Tapping highlighted text required hitting a letter glyph precisely; tapping between words or in line leading hit the `<p>` container and toggled header/footer chrome instead of opening the color menu.
  - **Option 3 Architecture (`findHighlightAtPoint`)**:
    - **Layer 1 (Interactive Content Guard)**: Bails out immediately if target is `a[href]`, `button`, `input`, `select`, `textarea`, `img`, `video`, `audio`, `.hp-widget`, or footnote popups.
    - **Layer 2 (Direct Fast Path)**: Instant match if pointer lands on `.hp-hl`, resolving the exact line rect under the finger.
    - **Layer 3 (Line-Rect Snapping & Dead-Zone Protection)**:
      - Analyzes rendered line rects via `span.getClientRects()`.
      - Set horizontal tolerance to 8px to bridge inter-word spaces, punctuation, and justified text.
      - Vertical tolerance strictly clamped to `Math.min(5, (lineHeight - fontSize) / 2)` (max 5px), ensuring a guaranteed 11–22px dead-zone between consecutive highlighted paragraphs.
      - Preserves trailing line-break margins, paragraph margins, and page margins.
    - **Tapped-Line Toolbar Anchoring**: Anchors `#sel-bar` directly to the tapped line rect (`hit.rect`), placing the menu next to the finger even in multi-paragraph selections.
    - **Clean Dismissal**: Tapping outside the active toolbar smoothly dismisses it without triggering accidental chrome toggling.
- **Verification**:
  - [`verification/verify-highlight-tap-tolerance.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-highlight-tap-tolerance.cjs) passed 22/22 tests (100%).
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Search Dialog Box Overhaul, Close Button Realignment & Result Contrast Fixes
- **Date**: 2026-09-14
- **Change**:
  - **Flex Header Alignment**: Added `#search-card .panel-heading` flex layout styling (`height: 56px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--divider); padding: 0 16px 0 20px;`), aligning the title and close button on the same horizontal row and fixing the wrapped close button.
  - **Vector SVG Close Icon**: Replaced raw ASCII `×` with clean vector SVG icon with 36px touch-target button (`border-radius: 9px; background: var(--surface-2);`) and bound an explicit click event listener.
  - **Theme-Adaptive Contrast (`var(--muted)`)**: Replaced hardcoded white/charcoal text in `.sr-meta` and `#search-results .empty-state` with `color: var(--muted);`, restoring crisp readability across Day (`#67706a`), Sepia (`#756856`), and Night (`#a9b3aa`) modes.
  - **Clean Input & Focus State**: Added `outline: none;` and suppressed webkit default `-webkit-search-cancel-button` duplicate blue icon. Added `:focus-within` styling to `#search-bar` with theme accent border and glyph coloring.
  - **Snippet Query Highlighting (`<mark class="sr-highlight">`)**: Safely wrapped matched query words in snippets with theme-aware mint/emerald pill highlights.
  - **Static Status Header (`.sr-status`)**: Added `.sr-status` with `cursor: default; background: transparent;` to prevent button hover states on result count.
  - **Empty State Restoration**: Empty state message is cleanly restored when search input is cleared.
- **Verification**:
  - [`verification/inspect-search.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/inspect-search.cjs) passed 52/52 tests (100%) across Day, Sepia, and Night modes in both themes.
  - Full regression test suites (`verify-highlight-tap-tolerance.cjs`, `verify-custom-selection.cjs`, `ui-regressions.cjs`, `verify-appearance-redesign.cjs`) passed 100%.
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

### Search History, Blank Input on Open, Circular Clear Button & Theme Button Color Fixes
- **Date**: 2026-09-14
- **Change**:
  - **Blank Search Input on Open**:
    - Addressed regression where the search field retained previously searched queries across sessions.
    - Clicking `#btn-search` now unconditionally resets `searchInput.value = ""`, hides `#search-clear`, resets `#search-count`, cancels ongoing searches, and renders the Search History interface.
  - **Persistent Book-Scoped Search History**:
    - Persists recent search queries per book in `localStorage` under `hp:${BOOK}:search_history` (up to 15 items, newest first, case-insensitive deduplication).
    - Opening search displays a clean **Recent Searches** stream when history exists, or a friendly prompt when empty.
    - Each history entry features a clock icon, the query label (tapping it immediately populates the input and executes the search), and an individual delete button (`×`).
    - Added "Clear all" button in the history header to purge history in a single tap.
    - Erasing input via keyboard or tapping `#search-clear` immediately restores the search history list.
  - **Mathematically Circular Clear Button**:
    - Fixed oval distortion caused by inherited `.icon-button` `min-width: 44px;`.
    - Removed `.icon-button` class from `#search-clear` and applied strict circular geometry constraints: `width: 26px !important; height: 26px !important; min-width: 26px !important; max-width: 26px !important; min-height: 26px !important; max-height: 26px !important; aspect-ratio: 1 / 1 !important; border-radius: 50% !important; display: inline-flex; align-items: center; justify-content: center;`.
  - **Search Action Button Color Isolation**:
    - Fixed weird button background leaking page theme colors caused by generic `.primary-button` stylesheet rules.
    - Removed `.primary-button` class and locked styles:
      - **Modern Theme (`HP-Library/`)**: Crisp Green (`#2EE59D`) with Oxford Slate ink (`#1C3254`), 700 font weight, and emerald glow shadow (`rgba(46, 229, 157, 0.25)`).
      - **Original Theme (`original-theme/`)**: Dark Green (`#356451`) with pure White ink (`#FFFFFF`), 700 font weight, and deep forest glow shadow (`rgba(53, 100, 81, 0.25)`).
      - Completely immune to Day, Sepia, and Night page theme changes.
  - **Android APK Compilation**:
    - Synchronized all updated web engine assets (`reader.html`, `reader.css`, `reader.js`) to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL).
- **Verification**:
  - Authored and ran [`verification/verify-search-history-and-style.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-history-and-style.cjs): 42/42 assertions passed (100%).
  - Ran [`verification/verify-drawer-swipe-and-paged.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-drawer-swipe-and-paged.cjs): 58/58 tests passed (100%).
  - Ran [`verification/verify-search-and-navstack.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-and-navstack.cjs): 56/56 tests passed (100%).
  - Ran [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs): 8/8 tests passed (100%).
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

---

## Session 21 — Selection Marker Reversion, Status Bar Header Integration & Brightness Slider Overhaul

- **Context & Goals**:
  - Revert custom Option B selection boundary buttons (`#handle-start`, `#handle-end`, green paddles) to restore the previous native boundary selection markers while retaining `#sel-bar` (color swatches, Copy, Claude, Note).
  - Incorporate the Android notification and status bar into the reader header (showing time, date, battery level, notifications) when chrome is active, styling the background to match the header and dynamically padding top elements so controls never overlap system icons, while cleanly hiding during full-screen immersive reading.
  - Expand the Appearance menu brightness slider across its row with end margins, refine its step granularity to 1, and make dragging hardware-accelerated and smooth.
- **Actions Taken**:
  - **Selection Marker Reversion**:
    - Removed `#handle-start` and `#handle-end` elements from `HP-Library/reader.html` and `original-theme/reader.html`.
    - Removed custom handle styling rules (`.selection-handle`, `.handle-pin`, `.handle-paddle`, `.handle-touch-target`) from `reader.css`.
    - Cleaned up handle dragging engine, event listeners, and stale `hideSelectionHandles()` call sites from `reader.js`, preserving native boundary markers and `#sel-bar` positioning.
  - **Android Status Bar Header Integration**:
    - Defined `--status-bar-height: 0px;` token in `reader.css` for headless/desktop parity and dynamic runtime updating via native bridge.
    - Updated `#topbar` to `height: calc(56px + var(--status-bar-height, 0px)); padding-top: var(--status-bar-height, 0px); box-sizing: border-box;`.
    - Updated `#overflow-menu`, `#toc .panel-heading`, and `.search-bar-header` to account for `--status-bar-height`.
    - Implemented `BookshelfNative.getStatusBarHeight()` and `BookshelfNative.setChromeVisible(visible)` bridge calls in `ReaderActivity.kt`.
    - Updated `ReaderActivity.kt` to coordinate system UI flags with Lithium standard (`1792` when chrome visible, `3846` when immersive hidden) with status/navigation bar colored `#1C3254` and light icons.
  - **Appearance Brightness Slider Overhaul**:
    - Changed `#brightness` step attribute to `step="1"`.
    - Styled `.brightness-label` with `flex: none; white-space: nowrap;` and `.brightness-wrapper` with `flex: 1; min-width: 0; margin-left: 16px; margin-right: 8px;`.
    - Set `#brightness` to `width: 100%; height: 28px; touch-action: pan-y;`.
    - Added `will-change: opacity;` to `#dimmer` and throttled slider updates via `requestAnimationFrame` with `parseFloat(e.target.value) / 100` for smooth, granular 60+ FPS dimming.
  - **Android APK Build**:
    - Synced web engine assets to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL).
- **Verification**:
  - Authored and ran [`verification/verify-latest-three-features.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-latest-three-features.cjs): 44/44 tests passed (100%).
  - Ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): 100% pixel-perfect layout and typography parity across all books and viewports.
  - Ran [`verification/verify-drawer-swipe-and-paged.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-drawer-swipe-and-paged.cjs): 58/58 tests passed (100%).
  - Ran [`verification/verify-search-history-and-style.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-history-and-style.cjs): 42/42 tests passed (100%).
  - Ran [`verification/ui-regressions.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/ui-regressions.cjs): passed (100%).
- **Affected Files**:
  - [`HP-Library/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.html)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.html)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/reader.html`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.html)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

---

## Session 22 — Remembered Highlight Color, Automatic Highlighting & Action Flow Polish

- **Context & Goals**:
  - Automatically apply and remember the previously used highlight color upon text selection (defaulting to Yellow if none previously chosen).
  - Show `#sel-bar` immediately with the Delete button visible even on initial selection, enabling one-tap undo.
  - Recolor in-place and save the new remembered color when tapping another color swatch.
  - Automatically discard the auto-applied highlight if the user clicks Copy or Ask Claude, keeping the reading view clean.
  - Keep the highlight permanently if the user adds a note or dismisses the bar by continuing to read.
- **Actions Taken**:
  - **Always-Visible Delete Action**:
    - Updated `refreshHighlightUi()` in `HP-Library/reader.js` and `original-theme/reader.js` to unconditionally display the red trash can button (`remove.hidden = false`).
  - **Auto-Highlight & Remember Engine**:
    - Added `autoAppliedHlId` lifecycle tracking to distinguish auto-applied highlights from manually tapped existing highlights.
    - Added pointer settling guards (`pointerdown`, `pointerup`, `pointercancel`) so touch handle drags on Android WebView and mouse drags on desktop settle completely before auto-highlighting.
    - On selection settled in `wireSelection()`, automatically constructed the highlight object using `lastHighlightColor` (stored in `localStorage`), wrapped the DOM range via `wrapLiveRange()`, set `activeHlId = nid; autoAppliedHlId = nid; barMode = "hl";`, and displayed `#sel-bar` anchored to the highlight.
  - **Action Bar Interaction Polish**:
    - **Delete**: Immediately deletes the highlight from storage, unpaints the span from DOM via `removeHlSpan()`, and closes `#sel-bar`.
    - **Copy**: Copies text to clipboard and, if the highlight was auto-applied from the current selection, automatically discards it from storage and DOM.
    - **Ask Claude**: Queries Claude via native bridge or URL and, if the highlight was auto-applied, automatically discards it from storage and DOM.
    - **Color Swatches**: Updates `lastHighlightColor`, persists it to `localStorage`, and recolors the active highlight via `restyleHl(h)`.
    - **Note**: Attaches note and clears `autoAppliedHlId` to ensure the highlight remains permanent with its note.
    - **Outside Click**: Clicking elsewhere in the chapter or top window dismisses `#sel-bar` while keeping the auto-applied highlight permanently saved.
  - **Android APK Build**:
    - Synced web engine assets to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (BUILD SUCCESSFUL).
- **Verification**:
  - Authored and ran [`verification/verify-auto-highlight-and-remember.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-auto-highlight-and-remember.cjs): **50/50 tests passed (100%)** across both Modern and Original themes.
  - Ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): **8/8 benchmark matches (100%)**.
  - Ran [`verification/verify-latest-three-features.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-latest-three-features.cjs): **44/44 tests passed (100%)**.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`verification/verify-auto-highlight-and-remember.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-auto-highlight-and-remember.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

---

## Session 23 — Complete Resolution of 4 Core Regressions: Chapter Sliding, Selection Handles, Search Header, & Tap Stability

- **Context & Goals**:
  - **Regression 1 (Chapter Sliding Flickering & Roughness)**: Eliminate frame flickering, layer inversion, 1-frame position snap-back, and blank white flashes when swiping between chapters.
  - **Regression 2 (Text Selection Boundary Markers & Border Adjustment)**: Restore native Android teardrop drag handles so users can drag boundaries to select multiple words/sentences, while automatically shading text in the remembered color, showing `#sel-bar` with Delete/Copy/Claude/Note, and cleanly committing on outside click or discarding on Delete/Copy/Claude.
  - **Regression 3 (Search Interface Header Submit Button Half Visible)**: Fix mobile viewport clipping where `#search-run` was cut off due to unconstrained pill container width.
  - **Regression 4 (Simple Tap Page Position Jump)**: Prevent chrome toggle taps from causing content reflow or page jumps due to Android system bar height changes.
- **Actions Taken**:
  - **1. Chapter Sliding Polish**:
    - In `HP-Library/reader.css` and `original-theme/reader.css`: permanently promoted `#chapter` and `#chapter-b` to dedicated GPU compositing layers via `will-change: transform; backface-visibility: hidden; -webkit-backface-visibility: hidden; transform: translate3d(0, 0, 0);` and fixed `z-index: 2` (no layer re-sorting during role swaps).
    - In `HP-Library/reader.js` and `original-theme/reader.js`: updated `beginSlide(dir, initialDx = 0)` to pass current touch displacement `dx` across all gesture entry points, eliminating 1-frame snaps to 0. Delayed `prefetchNeighbour` with `setTimeout(prefetchNeighbour, 300)` so outgoing frames never reload while still transitioning offscreen.
  - **2. Selection Handles & Dynamic Boundary Adjustment**:
    - In `bookshelf-app/.../ReaderActivity.kt`: replaced action mode destruction with `SelectionActionModeCallback : ActionMode.Callback2()` returning `true` and clearing system menu items (`menu?.clear()`), keeping native Android selection teardrop handles alive and draggable in Chromium.
    - In `reader.js`: implemented `applySelectionColor(doc, colorKey)` dynamically injecting `::selection` and `::-moz-selection` styles in the remembered highlight color (`lastHighlightColor`). Kept the DOM selection alive throughout selection adjustments without premature collapse. Repositioned `#sel-bar` dynamically on handle drag.
    - Added `commitPendingSelection(doc)` on outside clicks and note creation; cleanly cleared selection without saving on Delete, Copy, or Ask Claude.
  - **3. Search Header Submit Button Mobile Geometry**:
    - In `reader.css`: added `min-width: 0;` to `.search-input-pill` to eliminate forced 279px intrinsic minimum width. Adjusted `#search-run` padding to `0 14px !important`. Verified 100% visibility across 360px–412px viewports with zero horizontal overflow.
  - **4. Reading Position & Tap Stability**:
    - In `reader.js`: guarded `window.resize` with `lastWinWidth` tracking so height-only fluctuations from Android system bars or soft keyboard never trigger `reflowKeepPosition(applyFlow)`. Expanded paged mode edge tap zones to Lithium standard 25% margins.
    - In `ReaderActivity.kt`: added `LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES` for stable full-screen insets.
  - **5. Native Android Build**:
    - Ran `./tools/build-reader.sh` to sync assets and assemble APK (`Pensieve-Reader-Test.apk`, 8,633,944 bytes, BUILD SUCCESSFUL in 10s).
- **Verification**:
  - Authored and ran [`verification/verify-regressions-fixed.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-regressions-fixed.cjs): **76/76 tests passed (100%)** across both Modern and Original themes.
  - Ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): **8/8 benchmark matches (100%)**.
  - Ran [`verification/verify-image-zoom.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-image-zoom.cjs): **40/40 tests passed (100%)**.
  - Ran [`verification/verify-search-keyboard-focus.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-search-keyboard-focus.cjs): **26/26 tests passed (100%)**.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/java/com/bookshelf/reader/ReaderActivity.kt)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`verification/verify-regressions-fixed.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-regressions-fixed.cjs)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)

---

## Session 24 — Complete Elimination of Chapter Swipe Freezing, Pointer-Events Lockout & Touch Interception

- **Context & Goals**:
  - Resolve the critical freeze condition where chapter swiping froze the reader and blocked all vertical scrolling and touch interactions.
  - Diagnose the root cause preventing touches from reaching the visible iframe and WebView native gesture cancellation during horizontal drags.
  - Maintain 100% exact parity between `HP-Library/` and `original-theme/`.
  - Rebuild the Android APK (`Pensieve-Reader-Test.apk`) and thoroughly verify all touch, gesture, and scroll lifecycles.
- **Root Causes Diagnosed**:
  1. **Pointer-Events Lockout & Generation Abort**:
     - `#chapter:not(.live), #chapter-b:not(.live)` had `pointer-events: none;`. In `commitSlide()`, the role flip (`cur = 1 - cur`, `current = targetIdx`, and toggling `.live`) was delayed inside a 240ms `setTimeout` guarded by `if (slideGen !== navGeneration) return;`.
     - When rapid gestures or touch interrupts incremented `navGeneration`, this timeout aborted *before* flipping `cur` or toggling `.live`.
     - Consequently, the visible frame at `translateX(0px)` was left without `.live` (retaining `pointer-events: none;`), while the old offscreen frame at `translateX(±100%)` kept `.live`. All subsequent taps, swipes, and scrolls fell through into the background void, freezing the app and preventing scrolling.
  2. **Passive Touchmove & Native WebView Gesture Cancellation**:
     - Document-level `touchmove` was registered without `{ passive: false }` and never invoked `e.preventDefault()` during active horizontal slides (`slideDir && slideReady`) or `pageDrag`.
     - On Android WebView (Chromium), unprevented horizontal drags triggered native gesture detection, firing a `touchcancel` event. In `touchcancel`, `commitSlide(0)` snapped back, making swipes fail or abort halfway.
  3. **ReadingLayout Ready Timeout Race**:
     - `ReadingLayout.ready(doc)` awaited fonts and image decodes without a timeout race; wrapped in `Promise.race([work, new Promise(r => setTimeout(r, 800))])` to guarantee reader ready.
  4. **Closed Scrim Touch Interception**:
     - Closed scrims lacked `pointer-events: none;`, risking touch swallowing during transition delays.
- **Actions Taken**:
  - **Immediate Role Flip on Commit**:
    - In `commitSlide(committedDir)` for `dir !== 0`, flipped `cur = 1 - cur`, `current = targetIdx`, and toggled the `.live` class **immediately** upon finger release.
    - Instantly promotes the incoming on-screen frame to `pointer-events: auto` and `z-index: 3`, and demotes the departing offscreen frame to `pointer-events: none` and `z-index: 1`.
    - Updates header title, document title, localStorage, and URL hash immediately on release.
  - **Active Horizontal Drag Gesture Protection**:
    - In `wireInteractions(doc)`, registered `touchmove` with `{ passive: false }` and invoked `if (e.cancelable) e.preventDefault();` during active horizontal slides and page drags, preventing Android WebView from canceling the gesture with `touchcancel`.
    - Preserved unprevented native vertical scrolling for 60/120fps smooth scrolling in scroll mode.
  - **Layer Stacking & Visibility Guarantee**:
    - In `reader.css`, explicitly set `.live` frames to `z-index: 3; pointer-events: auto;` and `:not(.live)` frames to `z-index: 1; pointer-events: none;`.
    - Added `#scrim:not(.open), #settings-scrim:not(.open) { pointer-events: none !important; }`.
    - In `beginSlide()`, set `off.style.opacity = "1";`.
  - **Theme Parity**:
    - Synchronized all changes to `original-theme/reader.js` and verified zero diff with `HP-Library/reader.js`.
  - **Native Android APK Build**:
    - Synced web engine assets to `bookshelf-app/app/src/main/assets/engine/`.
    - Recompiled `Pensieve-Reader-Test.apk` via `./tools/build-reader.sh` (8.3M, BUILD SUCCESSFUL).
- **Verification**:
  - Authored and ran comprehensive touch & scroll verification script: **100% passed** across both themes for pointer events (`curPE: auto`, `offPE: none`), vertical touch scrolling, tap chrome toggle, and backwards/forwards swipe.
  - Ran `verification/verify-swipe-freeze-and-prefetch.cjs`: **20/20 passed (100%)**.
  - Ran `verification/verify-latest-three-features.cjs`: **44/44 passed (100%)**.
  - Ran `verification/verify-system-hardening.cjs`: **64/64 passed (100%)**.
  - Ran `verification/parity.cjs`: **8/8 benchmark matches (100%)**.
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`HP-Library/reading-layout.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reading-layout.js)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`original-theme/reading-layout.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reading-layout.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
---

## Session 25 — Architectural Repair of Chapter Navigation via Operation-Owned Lifecycle & State Machine

- **Context & Goals**:
  - Completely repair the chapter navigation architecture in Pensieve Reader.
  - Scope strictly maintained: chapter navigation only. No changes to selection, typography, media, themes, or security sandboxing.
  - Maintain 100% exact parity between `HP-Library/` and `original-theme/`.
  - Rebuild the Android APK (`Pensieve-Reader-Test.apk`) and record accurate verification status ("Browser verified; phone verification pending").
- **Root Causes Diagnosed & Architecture Changes**:
  1. **Operation-Owned Navigation State Machine**:
     - Flag-clearing recovery (`endTransition()`) previously reset global booleans but left active 240ms timeouts, animation frames, and transitions running. Those orphaned callbacks fired later, repositioning frames and resetting state inappropriately.
     - Replaced with a single `activeNavigation` object owning its `phase` (`'dragging'`, `'loading'`, `'settling'`), frame references (`fromFrame`, `toFrame`), target index/href, `landing` position, and registered `timers` / `animationFrames`.
     - Cancellation (`cancelNavigation`) cleans up all timers and listeners, hiding loading indicators and leaving the current chapter active without executing obsolete callbacks.
  2. **Interrupted Touch & Settling Guards**:
     - Replaced premature gesture unlocking on `touchstart` with an explicit settling/loading guard: touches during `settling` or `loading` are ignored without initializing `tsX`/`tsY`.
     - `touchcancel` delegates to `commitSlide(0)` only if actively in the `'dragging'` phase.
  3. **Strict Destination Activation Lifecycle & Unloaded Swipe Path**:
      - Replaced blind role flips on commit with explicit states distinguishing direct loads from swipe navigation (`op.type = 'swipe' | 'direct'`).
      - **Destination Ready**: Animates `fromFrame` to `±W` and `toFrame` to `0px`, attaching a filtered `transitionend` listener (`e.target === frame && e.propertyName === 'transform'`) with fallback timer to invoke `completeNavigation(op)`.
      - **Unloaded Swipe Wait & Animate**: When user commits a swipe toward an unready destination, `onFrame` snaps back to `0px` and the operation enters `loading` (`op.snapBackDone = false; op.destinationReady = false`), showing `#nav-loading-indicator`. Incoming unready frames are hidden (`opacity: 0`). Once snap-back finishes and the destination document is ready, the operation transitions to `settling` and runs the forward slide animation to completion before invoking `completeNavigation(op)`.
      - **Direct Loads**: (`loadChapter`, bookmarks, search) bypass the swipe animation and invoke `completeNavigation(op)` immediately upon layout readiness.
      - **Destination Fails / Times Out**: Invokes `cancelNavigation(op, reason)`, cleanly retaining current chapter and reading position and displaying `#nav-retry-prompt`.
  4. **Complete Callback Ownership & Synchronous Landing**:
      - Applied landing positions (search, scrub, bookmark, start, end) synchronously before completing the navigation operation. Removed duplicate legacy restoration logic from `onFrameLoad`.
      - Delayed operations (e.g. progress updates) recheck active document and navigation identity before acting.
      - Retained full original landing descriptor (`start`, `end`, `{ bookmark }`, `{ scrub }`, `{ search }`) in `showNavRetryPrompt` and passed to `loadChapter` on Retry.
  5. **Loaded Document URL & Type Validation**:
      - Validated loaded document URL (`doc.location.href`) against expected URL (`expectedUrl`) before enhancing or activating a frame.
      - Explicit identity mechanism (`doc.__fallbackForUrl = expectedUrl`) used for fallback HTML documents.
      - Rejected non-HTML error documents (e.g. `text/plain` HTTP 500) and unrecovered XHTML parsererrors, triggering clean cancellation and retry prompt.
  6. **Deterministic Single-Target Prefetch**:
      - Replaced ping-pong alternating prefetch with deterministic single-target selection (`current + 1 < spine.length ? current + 1 : current - 1`).
      - Prefetch is strictly blocked when an active navigation operation is running, or when the offscreen frame is already holding the target chapter.
- **Verification (Browser verified; phone verification pending)**:
  - Authored 7 rigorous behavioral test cases in [`verification/verify-swipe-freeze-and-prefetch.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-swipe-freeze-and-prefetch.cjs): **18/18 passed (100%)** across both `HP-Library` and `original-theme`:
    1. Interrupted settle: touch during settling obeyed settling policy without corrupting navigation.
    2. Drag reversal: touch gesture reversal via real `Touch`/`TouchEvent` instances chosen by gesture handler with zero chapter change.
    3. Delayed destination loading: controlled static server delay verifies both direct load delay and unloaded swipe snap-back -> forward slide animation path.
    4. Destination load failure & Retry: real static server HTTP 500 triggers retry prompt; clicking Retry recovers both backward end-of-chapter landing and bookmark position restoration.
    5. Navigation during outstanding load: rapid navigation superseded prior load without displaying wrong chapter; verified loaded URL and chapter text markers.
    6. Deterministic prefetch: zero ping-pong reloads across repeated calls.
    7. Bidirectional navigation: verified in both scroll and paged modes via `setFlow()`, asserting `flow` and `isPaged()` before gestures.
  - Ran [`verification/verify-latest-three-features.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-latest-three-features.cjs): **44/44 passed (100%)**.
  - Ran [`verification/verify-system-hardening.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-system-hardening.cjs): **64/64 passed (100%)**.
  - Ran [`verification/parity.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/parity.cjs): **8/8 benchmark viewports matched (100%)**.
  - Recompiled [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk) (8.3M, BUILD SUCCESSFUL).
- **Affected Files**:
  - [`HP-Library/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.js)
  - [`HP-Library/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/HP-Library/reader.css)
  - [`original-theme/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.js)
  - [`original-theme/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/original-theme/reader.css)
  - [`bookshelf-app/app/src/main/assets/engine/reader.js`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.js)
  - [`bookshelf-app/app/src/main/assets/engine/reader.css`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/bookshelf-app/app/src/main/assets/engine/reader.css)
  - [`verification/verify-swipe-freeze-and-prefetch.cjs`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/verification/verify-swipe-freeze-and-prefetch.cjs)
  - [`Manual-Check.md`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Manual-Check.md)
  - [`Pensieve-Reader-Test.apk`](file:///home/technothelon/AI%20Agents/Z%20Code/Harry%20Potter%20-%20Hermes/Pensieve-Reader-Test.apk)



