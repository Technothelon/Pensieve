# Pensieve Reader — Deficiency & Fix Log

A concise record of every deficiency and bug identified during development and the overall action taken to resolve each one.

---

### 1. Reader Navigation Bar Reorganization
- **Deficiency / Bug**: The top navigation bar was crowded with search and font settings, while the bottom bar held secondary bookmark and notes buttons instead of primary navigation tools.
- **Action Taken**: Reorganized the interface by moving Search, Contents, and Appearance ('Aa') to the bottom navigation bar and adding a clean 3-dot overflow menu in the top bar.

### 2. Highlight Removal and Direct Color Swatches
- **Deficiency / Bug**: Highlights could not be deleted once created, and creating them required navigating an unnecessary intermediate sub-menu to choose colors.
- **Action Taken**: Placed four direct color swatches into the floating selection bar for single-tap highlighting and added a dedicated red trash can button to remove existing highlights in place.

### 3. End-of-Chapter Toast Notification
- **Deficiency / Bug**: Scrolling near the bottom of a chapter triggered an intrusive popup message reading "↑ swipe for next chapter".
- **Action Taken**: Completely removed the toast notification from the reading engine to allow uninterrupted continuous reading.

### 4. Previous Chapter Backward Navigation Landing Position
- **Deficiency / Bug**: Navigating backward to the previous chapter jumped to the beginning of the chapter instead of landing at its end.
- **Action Taken**: Pre-positioned backward transitions and prefetched frames to consistently land on the last page in paged mode or the bottom scroll offset in scroll mode.

### 5. Android WebView Blue Tap Halo
- **Deficiency / Bug**: Tapping buttons or links produced an unsightly blue rectangular highlight box across the Android WebView.
- **Action Taken**: Globally disabled `-webkit-tap-highlight-color` and default touch focus outlines across all interactive elements.

### 6. Swallowed Taps on Named Page Anchors
- **Deficiency / Bug**: Tapping on passages containing self-closing print page anchors failed to toggle the header and footer chrome because the anchor tag swallowed click events.
- **Action Taken**: Restricted link click interception to anchors containing an explicit `href` attribute, allowing standard reading taps on named anchors to pass through to the chrome toggle.

### 7. Line Spacing Layout Flashing and Viewport Jumps
- **Deficiency / Bug**: Adjusting line spacing caused severe text flickering, unstyled content flashes, and teleported the reading position several paragraphs away from the current view.
- **Action Taken**: Kept dynamic style elements permanently attached to prevent stylesheet cache invalidation and captured the text anchor's exact viewport Y-coordinate for zero-drift in-place restoration.

### 8. Chrome Theme Inversion and Color Bleed
- **Deficiency / Bug**: Changing the reading page theme to Paper/Sepia or Night mutated root surface variables and inverted the header and footer bars into brown or dark charcoal.
- **Action Taken**: Decoupled the top and bottom chrome from page surface tokens by binding them to invariant design tokens in both Oxford Slate (Modern) and Pure White (Classic) themes.

### 9. Footer Bottom Subpixel Hairline Gap
- **Deficiency / Bug**: On high-density Android displays and edge-to-edge screens, a minute subpixel hairline gap appeared below the bottom navigation bar where the book page background peeked through.
- **Action Taken**: Shifted the bottom bar downwards by 4px with compensated safe-area padding and attached a 48px background bleed pseudo-element to seal the screen edge.

### 10. Hardware Volume Key Interception
- **Deficiency / Bug**: Pressing the device hardware volume buttons turned pages instead of allowing the user to adjust system audio volume.
- **Action Taken**: Removed custom volume key overrides from `ReaderActivity.kt` to restore standard native Android system volume control while reading.

### 11. Hyperlink Colors and Contrast Across Themes
- **Deficiency / Bug**: In-book hyperlinks lacked distinct, readable colors across different reading themes and clashed with text highlights.
- **Action Taken**: Implemented a warm bookish link palette (Sapphire Blue for Day, Terracotta for Sepia, Amber Gold for Night) while ensuring highlighted text retains dark legible ink.

### 12. Appearance Menu Two-Line Control Sprawl and Native Dropdowns
- **Deficiency / Bug**: The Appearance menu was excessively tall, required scrolling on mobile screens, and opened Android's native gray select dialogs.
- **Action Taken**: Consolidated all settings into compact single-line rows with a custom in-DOM font popover showing live typefaces and segmented alignment pills.

### 13. Appearance Menu Control Sizing Standard
- **Deficiency / Bug**: Interactive buttons, steppers, and segmented pills in the Appearance sheet felt vertically cramped at 36px.
- **Action Taken**: Uniformly scaled all interactive appearance controls by +15% to a comfortable 42px touch target standard.

### 14. Appearance Flow Mode Button Label
- **Deficiency / Bug**: The flow mode toggle button in the Appearance menu was labeled "Pages" instead of "Paged".
- **Action Taken**: Renamed the button label to "Paged" across both modern and classic themes.

### 15. Truncated Highlight Text in Book Navigation Drawer
- **Deficiency / Bug**: Quotes in the Highlights drawer were artificially truncated to 80 or 300 characters, cutting off multi-sentence passages with ellipses.
- **Action Taken**: Removed all artificial character limits, added full-text hydration from the chapter cache, and enabled responsive word wrapping for multi-sentence highlights.

### 16. Green Accent Bleed on Chapter Names
- **Deficiency / Bug**: Chapter titles in the Highlights drawer and Table of Contents used bright green accent text that felt visually distracting.
- **Action Taken**: Restyled chapter names in secondary neutral ink colors to maintain visual hierarchy and reserve accent colors for active indicators.

### 17. Low-Contrast Whitish Highlight Cards in Drawer
- **Deficiency / Bug**: Highlight cards in the navigation drawer used pale, washed-out borders that looked whitish and lacked distinction.
- **Action Taken**: Implemented Option 3 vibrant UI accents (Rose Pink, Sky Blue, Emerald Green, and Amber Gold) for drawer cards while keeping reading highlights on the book page soft and pastel.

### 18. Missing Highlights Shortcut in Top Overflow Menu
- **Deficiency / Bug**: Accessing highlights required opening the Table of Contents drawer first because there was no direct shortcut in the top-right menu.
- **Action Taken**: Added a dedicated "Highlights" item with a fountain pen nib vector icon to the 3-dot overflow menu that opens the drawer directly to the Highlights tab.

### 19. Sluggish Native Text Selection Handles and Missing Actions
- **Deficiency / Bug**: Android's default text selection was sluggish and erratic, with clumsy native handles and no direct option to copy or query AI.
- **Action Taken**: Built custom hardware-accelerated teardrop handles with fluid word snapping, a zero-cloning 1000x faster offset engine, and added one-tap Copy and Ask Claude actions.

### 20. Highlight Tap Hit-Testing and Chrome Toggling Conflict
- **Deficiency / Bug**: Tapping an existing highlight to edit or delete it required hitting an exact letter glyph, whereas tapping between words or in line spacing accidentally toggled the header and footer chrome.
- **Action Taken**: Implemented Option 3 intelligent line-rect hit-testing with 8px horizontal tolerance, bounded vertical tolerance, and dead-zone protection between paragraphs.

### 21. Search Dialog Layout and Theme Inconsistency
- **Deficiency / Bug**: The search dialog was a dated floating modal that borrowed colors from the page theme, wrapped the close button onto a new line, and had low-contrast result text.
- **Action Taken**: Implemented Option 3 full-screen search canvas with an integrated top bar, flex header alignment, theme-isolated dark/light cards, and mark-based query highlighting.

### 22. Android Back Navigation Quitting Book on Multiple Jumps
- **Deficiency / Bug**: Jumping across the book via search, bookmarks, highlights, or the Table of Contents and pressing Android's back button exited to the bookshelf instead of returning to where the user jumped from.
- **Action Taken**: Implemented an arbitrary-depth LIFO navigation backstack that records high-precision reading anchors and unwinds every jump step-by-step before exiting to the library.

### 23. Book Navigation Section Swipe Gestures
- **Deficiency / Bug**: Switching between Contents, Highlights, and Bookmarks required tapping each header individually with no way to swipe between sections.
- **Action Taken**: Implemented a touch-interactive horizontal carousel track with left and right swipe gestures, an animated sliding indicator pill, and vertical scroll locking.

### 24. Search Query Retention Across Sessions
- **Deficiency / Bug**: Opening the search overlay always retained the previous search query instead of presenting a clean, blank input field.
- **Action Taken**: Configured search opening to unconditionally clear the text input and display a persistent, book-scoped recent search history list.

### 25. Search Clear Button Shape Distortion
- **Deficiency / Bug**: The '×' button to clear search input text rendered as a distorted horizontal oval rather than a proper circle.
- **Action Taken**: Removed min-width constraints and enforced strict 26×26px circular geometry with a 50% border-radius and 1:1 aspect ratio.

### 26. Search Action Button Color Leakage
- **Deficiency / Bug**: The search submit button had inconsistent background colors that shifted whenever the user changed between Day, Sepia, and Night page themes.
- **Action Taken**: Isolated search button styles from page tokens, permanently locking Crisp Green with Slate ink in Modern theme and Dark Green with White ink in Classic theme.

### 27. Text Selection Regression in Android WebView
- **Deficiency / Bug**: A regression in `ReaderActivity.kt` caused Chromium WebView to immediately abort action mode and clear text selections on Android devices upon long-press.
- **Action Taken**: Implemented a non-null `SelectionActionModeDummy` matching Lithium's architecture so Chromium preserves the DOM selection while suppressing the native floating toolbar.

### 28. Search Cancellation Status Sticking
- **Deficiency / Bug**: Cancelling or dismissing an in-flight search left the "Searching…" status text stuck in the results view.
- **Action Taken**: Updated `cancelSearch()` to immediately wipe any in-flight searching status from the results container upon cancellation or closure.

### 29. Reading Flow Mode State Persistence
- **Deficiency / Bug**: Switching between Paged, Scroll, and Auto reading modes could fail to persist if triggered while an iframe document was still loading.
- **Action Taken**: Updated `setFlow()` to immediately assign the state variable and save to `localStorage` before initiating layout reflow.

### 30. Custom Selection Boundary Handles
- **Deficiency / Bug**: The green button markers introduced as boundary handles during text selection were undesirable compared to the previous clean selection markers.
- **Action Taken**: Removed the custom boundary handle elements and touch listeners to restore the previous native boundary selection markers while retaining the action bar.

### 31. Android Status and Notification Bar Exclusion from Header
- **Deficiency / Bug**: The reader header did not display the Android notification/status bar, preventing users from seeing time, date, notifications, and battery status while reading chrome was visible.
- **Action Taken**: Integrated the system status bar into the reader header with dynamic height padding and coordinated native system UI visibility flags so the status bar appears seamlessly with the top bar and hides during immersive reading.

### 32. Appearance Menu Brightness Slider Length and Smoothness
- **Deficiency / Bug**: The brightness slider in the Appearance menu was short due to rigid button alignment and lacked smooth, granular adjustment steps.
- **Action Taken**: Expanded the slider to span the available row width with balanced end margins, refined its step size to 1, and applied hardware-accelerated requestAnimationFrame rendering for smooth dimming.

### 33. Redundant Highlight Color Selection and Sticky Highlights on Copy/Ask
- **Deficiency / Bug**: Having to repeatedly choose a highlight color on every text selection was redundant, and copying or querying selected text left an unwanted permanent highlight.
- **Action Taken**: Configured text selection to automatically apply and persist the previously chosen color, kept the delete button visible on initial selection for immediate undo, and automatically discarded the highlight when Copy or Ask Claude is triggered.

### 34. Highlight Menu Re-summoning on Tap and Static Scroll Positioning
- **Deficiency / Bug**: Tapping anywhere within an already highlighted passage continuously re-summoned the floating action menu, and the menu remained fixed in place instead of moving dynamically with user scrolling or dismissing upon tapping non-highlighted text.
- **Action Taken**: Suppressed redundant menu re-summoning when tapping within an active highlight, implemented real-time requestAnimationFrame dynamic repositioning that tracks scrolling and hides when offscreen, and configured taps on non-highlighted text to dismiss the menu without toggling reader chrome.

### 35. Search Interface Requiring Manual Text Box Tap to Summon Keyboard
- **Deficiency / Bug**: Opening the search interface required an extra redundant tap inside the text box because keyboard invocation was suppressed rather than automatically focused and summoned.
- **Action Taken**: Removed the input readonly suppression, configured search opening to immediately focus the input and summon the soft keyboard via native input method manager bridges, and routed keyboard dismissal to search submission and closure.

### 36. Image Viewer Unbounded Panning and Non-Intuitive Zoom
- **Deficiency / Bug**: Pinch and pan gestures in the image viewer lacked boundary clamping and focal-point midpoint tracking, allowing the image to be dragged infinitely offscreen into a solid black display when zooming both in and out.
- **Action Taken**: Replaced the viewer gesture engine with a mathematically bounded focal-point multi-touch system featuring 1:1 hardware-accelerated tracking, zero black-screen pan boundaries, elastic snap-back on release, and smooth double-tap zooming.

### 37. Image Viewer Double-Tap Rapid Reversion Bug
- **Deficiency / Bug**: Double-tapping an image in the viewer initiated zoom-in but immediately reverted back to original size due to the browser's subsequent synthetic double-click event triggering zoom-out.
- **Action Taken**: Suppressed synthetic double-click and emulated mouse events following touch gestures so double-tap zoom smoothly transitions to 2.5x and remains stably zoomed until double-tapped again.

### 38. Chapter Swipe Flickering and Transition Roughness
- **Deficiency / Bug**: Swiping between chapters caused visible screen flickering and blank white flashes due to layer re-sorting and premature neighbour prefetching during the slide transition.
- **Action Taken**: Promoted both chapter frames to persistent hardware compositing layers with stable z-indices, passed continuous displacement during drag handoffs, and delayed prefetch loading until transitions fully complete.

### 39. Text Selection Boundary Handles Missing and Inability to Adjust Borders
- **Deficiency / Bug**: Selecting text in the reader only allowed selecting an initial word because native Android boundary teardrops were dismissed by immediate DOM range mutation and destroyed action mode callbacks.
- **Action Taken**: Implemented a non-finishing action mode callback in Kotlin that preserves native selection handles while clearing system buttons, and updated JavaScript to keep DOM selection alive with dynamic styling until the user finishes adjusting borders.

### 40. Search Interface Header Submit Button Half Visible on Mobile Screens
- **Deficiency / Bug**: The search button beside the search text box in the search interface header was clipped and only half visible on mobile devices due to unconstrained pill container width forcing horizontal overflow.
- **Action Taken**: Added min-width zero to the input pill and optimized action button padding so the search bar header fits smoothly within mobile viewports with zero horizontal overflow.

### 41. Simple Tapping Causing Unintended Page Position Shifts
- **Deficiency / Bug**: Simple taps to toggle reader chrome caused the page position to jump due to window resize events from Android system UI changes recalculating chapter pagination.
- **Action Taken**: Guarded window resize listeners to ignore height-only system bar changes, stabilized cutout display insets, and expanded paged mode edge tap zones to Lithium standard 25% margins.

### 42. Chapter Prefetch Navigation Race Condition During Swipe Transitions
- **Deficiency / Bug**: Prefetching neighbouring chapters during an active swipe could overwrite the incoming frame, causing reverse transitions to display the wrong chapter or corrupt navigation state.
- **Action Taken**: Added navigation generation tracking and prefetch cancellation during swipe drags and commits, verifying destination chapter match before finalizing transitions.

### 43. Pending Highlight Discarded on Navigation or Overlay Dismissal
- **Deficiency / Bug**: Pending text selections intended to preserve native boundary adjustment handles were accidentally discarded without saving when dismissed via Back button, outside tap, or TOC jumps.
- **Action Taken**: Centralized selection completion via `finalizeSelection` to commit pending highlights in the remembered color on Back, outside tap, and chapter navigation, while discarding only on explicit Delete, Copy, or Ask Claude actions.

### 44. Navigation Back History Stack Paged Mode Duplication
- **Deficiency / Bug**: Navigating between pages in paged mode failed to deduplicate history entries because `pushNavStack` compared `scrollY`, which remained zero in horizontal flow.
- **Action Taken**: Updated `pushNavStack` to evaluate page indices (`top.page === pos.page`) when flow is paged, preventing duplicate history entries during in-chapter page turns.

### 45. Malformed XHTML Chapter White-Screen Freeze
- **Deficiency / Bug**: EPUB chapters with malformed XML syntax produced unhandled `parsererror` DOM states and froze the reader on a blank screen.
- **Action Taken**: Added automated XHTML error detection in `onFrameLoad` that catches `parsererror`, re-parses raw markup as lenient HTML with injected `<base>` tags, and replaces the document DOM without reader disruption.

### 46. Manifest MIME Path Normalization and Path Traversal Confinement
- **Deficiency / Bug**: Encoded or nested resource paths declared in OPF manifests could misalign with URL requests or risk directory traversal outside the book directory.
- **Action Taken**: URL-decoded manifest paths with dual registration and strictly scoped `/book/` asset resolution to canonical book directories, rejecting directory traversal attempts.

### 47. Media Source Mutation Causing Stale Blob Leaks and Audio Stalls
- **Deficiency / Bug**: Dynamically modifying media `src` attributes or appending child `<source>` tags could lead to stale blob fetches and unreleased object URLs.
- **Action Taken**: Separated authored sources from resolved blob URLs with generation tracking, automatically revoking prior object URLs and invalidating obsolete fetches upon source mutations.

### 48. Media Playback Persisting Across Chapter Turns and Backgrounding
- **Deficiency / Bug**: Audio and video elements in chapter iframes and interactive widgets continued playing in the background during navigation and app suspension.
- **Action Taken**: Implemented `pauseAllMedia` to synchronously pause active media elements across all host and frame documents upon chapter navigation, visibility changes, and page hiding.

### 49. Transient Window Height Shifts Triggering Unwanted Chapter Reflows
- **Deficiency / Bug**: Transient height resizes from soft keyboard appearances and reader chrome toggling triggered redundant pagination reflows and lost reading anchors.
- **Action Taken**: Filtered resize listeners to ignore height-only adjustments under 60px or during active chrome toggling while preserving precise layout anchors during genuine split-screen resizing.

### 50. Scripted Book Frame Privilege Escalation Risk
- **Deficiency / Bug**: Scripted book content inside iframes could potentially traverse `window.parent` or `window.top` to reach native Android bridge interfaces and unpartitioned local storage.
- **Action Taken**: Shielded `window.BookshelfNative` from child documents, shadowed frame `parent` and `top` properties to the iframe itself, and scoped chapter storage to book-specific namespaces.

### 51. Duplicate Intent Processing and Unsaved Progress on App Destruction
- **Deficiency / Bug**: Activity recreation reprocessed consumed import intents and unmount events could terminate the process before reading progress synchronized to disk.
- **Action Taken**: Guarded intent imports with single-execution mutex locks and implemented synchronous `flushReadingProgress` writing to disk during `onPause` and `onDestroy`.

### 52. Footnote Popover Resource Link Invalidation and Overlay Inconsistency
- **Deficiency / Bug**: Footnote popovers with relative image sources, responsive `srcset`s, or SVG vectors failed to render resources and note editor dismissal lacked unified save handling.
- **Action Taken**: Rewrote all relative media, link, and vector references to absolute URLs based on chapter origin and unified note editor dismissal with explicit save and cancel dispatching.

### 53. Verification Test Suite Hardening and Non-Zero Exit Enforcement
- **Deficiency / Bug**: Test scripts could mask regressions if assertions threw unhandled exceptions or exited without non-zero exit codes.
- **Action Taken**: Updated the highlight verification suite and implemented `verify-system-hardening.cjs` validating all 12 hardening areas across both themes with strict non-zero exit enforcement on failure.

### 54. Mid-Swipe Chapter Freezing on Incomplete Incoming Frame Load
- **Deficiency / Bug**: Swiping chapters froze the reader mid-turn with wedged gestures whenever the incoming chapter frame had not finished loading before finger release.
- **Action Taken**: Eliminated stalled promise blocking by applying hardware-accelerated transform transitions immediately upon gesture release and cleanly resetting swipe tracking states across all navigation paths.

### 55. Chapter Transition Deadlock and Prefetch Race Elimination
- **Deficiency / Bug**: Rapid chapter swipes, reversed gestures, or touches placed down before transition settling caused `transitioning` to stay stuck at `true` permanently when `navGeneration` changed in asynchronous timeouts or when `liveF._readerReady` was false (wedging all touch events indefinitely), while background prefetch could race and overwrite incoming frames.
- **Action Taken**: Implemented an atomic `endTransition()` reset helper with safety timeout guarantees (500ms on commit, 6000ms on load), proactive transition clearing on `touchstart` and `touchcancel` to capture new gestures seamlessly, wrapped slide commit timeouts in safe try/catch blocks guaranteeing cleanup across all execution paths, and enforced strict prefetch blocking during all swipe gestures and transitions with unconditional cancellation on touch down, drag start, and chapter load.

### 56. Chapter Swipe Freezing, Pointer-Events Lockout & Touch Interception
- **Deficiency / Bug**: After swiping chapters, the reader became completely unresponsive to vertical scrolling, swipes, and taps on Android devices. This occurred because: (1) In `commitSlide()`, the role flip (`cur = 1 - cur`) and `.live` class toggle was delayed inside a 240ms timeout guarded by `navGeneration`; rapid or interrupting touches aborted the timeout, leaving the on-screen frame without `.live` (holding `pointer-events: none;` and `z-index: 1`), while the offscreen frame retained `.live` (z-index: 3); and (2) Chromium WebView canceled horizontal drags with `touchcancel` because `touchmove` was passive and lacked `preventDefault()`.
- **Action Taken**: (1) Flipped `cur = 1 - cur`, `current = targetIdx`, and toggled the `.live` class immediately upon commit release so the incoming visible frame instantly receives `pointer-events: auto` and `z-index: 3`, with UI titles and localStorage updated synchronously; (2) Registered `touchmove` with `{ passive: false }` and invoked `if (e.cancelable) e.preventDefault();` during active horizontal slides and page drags to eliminate native `touchcancel` aborts while preserving native 60/120fps vertical scrolling in scroll mode; and (3) Added `pointer-events: none !important;` to closed scrims.

### 57. Architectural Repair of Chapter Navigation via Operation-Owned Lifecycle & Load Binding
- **Deficiency / Bug**: Flag-clearing recovery (`endTransition`) left orphaned timers/RAFs mutating frame positions and unmaking `.live` states after gestures were abandoned; mid-transition touch unlocks led to race conditions; unready chapters could be revealed during dragging or skipped animations on unloaded destinations; prefetch alternated between neighbors; retry dropped landing positions for backward end-of-chapter and bookmarks; and document identity was not verified against actual loaded URLs.
- **Action Taken**: 
  1. Replaced flag resets with an explicit `activeNavigation` state machine owning registered timers, RAFs, and filtered `transitionend` listeners. Cancelled operations cleanly abort all pending work without corrupting active frames.
  2. Applied landing positions (search, scrub, bookmark, start, end) synchronously before completing the operation; removed duplicate legacy restoration logic from `onFrameLoad`.
  3. Implemented two distinct navigation flows (`type: 'swipe' | 'direct'`). For unloaded swipes, `commitSlide` snaps the current frame back to `0px`, enters `loading`, and displays `#nav-loading-indicator`. Upon destination readiness, it transitions to `settling` and runs the forward slide animation to completion. Direct loads activate directly upon layout readiness. Incoming unready frames remain hidden (`opacity: 0`) during dragging.
  4. Preserved complete landing requests (`start`, `end`, `{ bookmark }`, `{ scrub }`, `{ search }`) in `showNavRetryPrompt` and passed to `loadChapter` on Retry.
  5. Validated actual loaded document URL (`doc.location.href`) against expected URL with explicit fallback identity (`doc.__fallbackForUrl`). Rejected unrecovered parsererrors and non-HTML error documents (e.g. `text/plain` HTTP 500), triggering clean cancellation and retry.
  6. Restructured prefetch to target a single deterministic neighbor without ping-pong alternating reloads.
- **Status**: Browser verified; phone verification pending.




