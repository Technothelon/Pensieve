# Change #3 — Bookmark state on demand, not per scroll frame

Date: 17 October 2026. Baseline: `913c666` on local Sol `main`.

## Status

**Passing.** The scroll path no longer scans chapter text. All new browser checks pass, the regression suites show only the three known baseline failures, and every phone check passes after a corrected test-driver selector. The user's data and reading position are restored.

## Problem

`wireFramePosition()` calls `updateGlobalProgress()` once per scroll animation frame. That function ended with `updateBmActive()`, which called `updateBmMenuLabel()`. That in turn ran `ReadingLayout.capture()` (a walk over every text node, with layout queries) and replaced the menu icon's `outerHTML`. `updateBmActive()` could then capture a second time. The result was a full chapter text scan on every scroll frame, so the cost grew the further into a chapter the reader was.

Neither shell's `reader.html` contains the `#btn-bottom-bookmark` button that `updateBmActive()` updated. The only visible bookmark state is the overflow menu's Add/Remove entry, which is hidden except while the menu is open. The per-frame work therefore updated nothing the reader could see.

## Change

`HP-Library/reader.js`, mirrored byte-for-byte to `original-theme/reader.js` and the Android engine asset:

- `bookmarkIndexAt(anchor, y)` is the single bookmark-at-this-spot rule, used by the toggle and by the displayed state. The matching rule is unchanged: anchor offsets within 80 characters, or the legacy y within 300 px in scroll mode.
- `refreshBookmarkState(anchor)` replaces `updateBmMenuLabel()`/`updateBmActive()`. It skips the text scan entirely when the chapter has no bookmarks, reuses an already captured anchor when one is given, and replaces the icon only when the state changes. It still supports a bottom button if a shell adds one.
- `syncBookmarkState(anchor)` refreshes only while the state is on screen: the menu is open, or a bottom button exists. Callers are the settle checkpoint (reusing its anchor), landings and restores, the toggle, drawer deletion, same-chapter bookmark and Back jumps, and typography reflow. Opening the menu computes the state on demand.
- `updateGlobalProgress()` no longer touches bookmark state.

Bookmark storage, matching, checkpoints, pagination and `ReadingLayout.capture()` itself are unchanged. There is no visible tradeoff: the label is computed whenever the menu opens and kept current while it stays open.

## Browser verification

New `verification/verify-bookmark-state.cjs` runs the real reader in both shells and both scroll and paged modes. It uses an original synthetic book with a 40-paragraph and a 3,000-paragraph chapter.

- Previous reader (`SOL_READER_REF=HEAD`): **48 passed, 16 failed.** The failures:
  - 40 text scans during 40 scroll/page steps;
  - 41 scans by the time scrolling settled;
  - scans on menu open with no bookmarks;
  - deleting a bookmark from the drawer leaving an open menu stale.
- New reader: **64 passed, 0 failed.**
- Timing (report only), per-frame `updateGlobalProgress` near the end of the long chapter with one bookmark present:

| Shell / flow | Before (avg / max ms) | After (avg / max ms) |
| --- | --- | --- |
| HP-Library / scroll | 41.16 / 42.6 | 0.17 / 0.3 |
| HP-Library / paged | 124.33 / 127.9 | 0.23 / 0.3 |
| original-theme / scroll | 40.12 / 40.9 | 0.19 / 0.3 |
| original-theme / paged | 123.78 / 126.0 | 0.20 / 0.3 |

Regression: the offline build and **91 JVM tests** pass. All 23 scripts total **2,843 passed, 3 failed**. The three failures are the unchanged baseline: two headless unactivated-popup checks in `verify-local-only-links` (documented in `external-links-2026-10-15.md`) and the enhanced-edition source assertion in `verify-muse-fixes`. The three `reader.js` copies are byte-identical, and `git diff --check` is clean.

## Phone verification (Lava LXX522, Android 15)

**Procedure.**
- Exactly one device was connected.
- Before installing, backed up:
  - the installed APK;
  - a 24-file native tar (preferences, shelves, each book's `meta.json`/`progress.json`), after correcting one `exec-out` quoting error that tar validation rejected;
  - the nine book folder names;
  - all 431 WebView storage entries;
  - the exact reading position. The most recent book was *Of Darkness and Light*, section 4: scrollY 2420, text offset 9845.
- Installed with `adb install -r` only. The installed APK hash matches the build (`a44440f0…080b`), and the running `reader.js`, `reading-layout.js` and `reader-ui.js` hashes match the source.
- No uninstall, data clear, reboot or force-stop was used.

**Measurements in the book's longest section** (section 43, 8,441 words), with the same physical swipe sequence (6 slow, 4 fast) on the old and new APK:

| Measure | Old APK | New APK |
| --- | --- | --- |
| Text scans during swipes | 1,000 | 0 |
| Frame interval median / p95 / max | 8.4 / 16.8 / 33.5 ms | 8.4 / 8.4 / 38.5 ms |
| Per-frame progress work median / p95 / max | 3.9 / 5.4 / 9.5 ms | 0.3 / 0.8 / 1.2 ms |

The display runs at 120 Hz (an 8.3 ms frame budget). The old build's p95 interval of 16.8 ms means dropped frames; the new build holds the frame rate at p95. A separate short gesture confirmed 0 scans during the gesture and exactly 1 (the existing checkpoint) after settling.

**Settle-capture cost.** One `ReadingLayout.capture()` at the end of the 8,441-word section takes about **7.5–8.1 ms** on the phone, versus about 1.2 ms near the 22% point. This happens once per settle, about 0.7 s after scrolling stops. It was not optimised in this change.

**Physical workflow checks (all pass).**
- Overflow menu showed Add; Add bookmark gave "Bookmark added"; reopening the menu showed Remove.
- Three swipes away followed by settling: Add.
- Drawer → Bookmarks → tapping the bookmark returned to the exact scrollY and text offset, and the menu showed Remove.
- Removing from the menu gave "Bookmark removed", Add, and zero bookmarks.
- Regression: a physical Contents tap opened section 32 at its start, and Android Back returned to the exact section 43 position. Paged mode (temporarily switched) turned pages 50→53 with three right-edge taps and back to 52 with a left-edge tap.

**Driver corrections, not counted as results.**
- The first drawer attempt used a menu selector that does not exist, so its taps landed nowhere and changed no state.
- The first Contents attempt picked a section absent from the book's table of contents.

Both were repeated with the real controls.

## Restoration

- Returned the reader to the original section and position, cleared the in-memory navigation stack and reading-speed burst counters, and wrote every WebView entry back. All 431 entries were identical to the backup.
- After a reload, the reader landed by anchor at section 4, scrollY 2420, offset 9845, viewportY 16.498: identical to the original.
- Remaining storage differences are only that section's `anchorT`/`posT` timestamps, which the reader re-stamps whenever a book opens.
- No highlights, notes, bookmarks, colours, shelves or settings changed. The temporary bookmark was removed, and the `flow` keys from the paged test were removed.
- Native files: 22 of 24 are byte-identical. The book's own `progress.json` is unchanged. The differences are the opened book's recency timestamp (it was already the most recent book) and WebView's internal `origins_visited_date`. All nine book folders are unchanged.
- Pensieve was sent to the background (Home) at the original position. All adb forwards are removed.

## Not tested

- The original-theme shell on the phone (the phone uses the current interface; both shells are browser-verified).
- Tablet hardware.
- Performance in other books. Long HP chapters may make the settle capture costlier than the 8 ms measured here.

Private evidence and backups: `verification/sol-validation/bookmark-state-2026-10-17/` (ignored by Git).
