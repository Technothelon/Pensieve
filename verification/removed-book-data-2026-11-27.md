# Removing a book deletes its reading data

Date: 27 November 2026. Baseline: `8397efa` on local Sol `main`. Open item #7 from the October review.

## Status

**Passing.** New JVM tests pass (8/8, 156/156 overall). The new browser test passes 47/47 in both shells and both modes; the old engine fails 19 of its checks. On the phone, a removed and re-imported book inherited the old place, bookmark and settings on the installed build. With this change it starts clean, and every other book's data is unchanged. The full suite has only the 3 known baseline failures.

## Decision

> Delete the book's data as well

## Problem

Removing a book deleted its folder, its recency entry and its shelf memberships. Its reader data stayed in WebView storage under its id:
- `hp:<id>:…`: reading positions, bookmarks, highlights and notes, per-book text size, margin, theme and layout, word counts;
- `book:<id>:…`: storage used by the book's own scripts.

Ids come from the title, so a later import of the same book gets the same id and silently inherits all of it. That's how the re-imported *Engineering a Nation* opened at a stale chapter earlier today.

## Change

Native code can't edit WebView storage, so the deletion happens in two steps:
1. **On removal (app).** Once the book's files are deleted, its id is added to `files/removed-books.json`. The new `RemovedBooks.kt` writes that file with the same stage, sync and rename helper as `meta.json`.
2. **At page start (engine).** The reader (`reader.js`) and the annotations screen (`annotation-library.js`) call the new `AnnotationTools.purgeRemovedBooks()` before they read any storage. It asks the app for the list through the new bridge call `takeRemovedBooks()` and deletes every `hp:<id>:` and `book:<id>:` key for those ids.

Details:
- **Taking the list clears it** before anything is deleted. If the page then failed, the old data would stay, as it did before. But an id is never handed out twice, so a re-imported copy can't lose data it saved after its first start. If the list can't be cleared, nothing is handed out.
- **Only exact per-book prefixes are deleted, ending in `:`.** `a-2`, `ab` and global keys such as reading speed, brightness and the colour palette are untouched. Ids that are empty or contain `:` are ignored, as are malformed answers.
- **Without the app** (desktop shells), nothing is deleted.
- **The Remove dialog now says what goes:** "The imported copy and its highlights, notes and bookmarks are deleted; your epub file stays where it is."
- The engine files are mirrored byte-for-byte to `original-theme/` and the Android engine assets.

When the data goes: the removed book's keys are deleted the next time any book or the annotations screen opens. Until then they can't be reached, since the book is gone. A re-import of the same book can't see them either, because its first page start deletes them before reading.

## JVM tests

New `RemovedBooksTest` (8 tests):
- nothing recorded takes nothing;
- ids come back in order, once, without duplicates, and the list is cleared;
- `takeJson()` is a JSON array;
- a new list starts after a take;
- a write that fails halfway, or a failed rename, keeps the earlier list;
- an unreadable list takes nothing and is cleared;
- a list that can't be cleared is not handed out.

Results: **8/8; all 156 JVM tests pass.** The offline build succeeds.

## Browser test

New `verification/verify-removed-book-data.cjs`. It seeds storage with a removed book `a` (positions, a bookmark, a highlight, text size, script state), a book `a-2` with the same prefix, `ab`, the opened book `b`, and global keys. It fakes the app's take-once list, then checks:
- **Unit checks** of the helper (13): exactly the right keys go. Several ids work. No app, no method, a throwing method, non-JSON, an object, empty ids, ids with `:`, non-strings and an empty list all delete nothing.
- **Both shells and both modes** (7 each):
  - opening another book deletes `a`'s keys only, asks the app once and raises no page errors;
  - a re-imported `a` opens at the start with no inherited bookmarks, highlights, settings or script state, and keeps its own new place across the next start;
  - a control with nothing recorded still finds the old data there.
- **Both shells** (3 each): the annotations screen deletes `a`'s keys only; without the app nothing is deleted; a malformed answer deletes nothing and the reader still opens.

Results:
- **This change: 47 passed, 0 failed.**
- **Old engine (`SOL_READER_REF=HEAD`): 16 passed, 19 failed.** The helper doesn't exist, the removed keys stay everywhere and the re-imported book inherits them. The 16 that pass check things that hold either way: other keys untouched, no page errors, the controls, the desktop shell and malformed answers.

## Regression

All 27 `verification/*.cjs` scripts, including the new one: **3,066 passed, 3 failed.** That's the previous 3,019 plus the new test's 47. The 3 failures are the known baseline ones:
- 2 in `verify-local-only-links`: an unactivated script click, under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

The app-settings, annotation-transfer and system-hardening suites, which start pages with a fake app bridge that has no `takeRemovedBooks`, pass unchanged. `git diff --check` is clean.

## Phone verification (Lava LXX522, Android 15)

Installed with `adb install -r`. Exactly one device was connected, and there was no backup (test install). The book was *Child of Prophecy*, whose EPUB is in Downloads. Removal and re-import used the real screens: the book's options, Remove, then Import EPUB through the system picker.

First its data was made easy to spot: it was opened, moved to section 2, and given a bookmark by a real tap. Its existing text size (1.3) and margin (3%) stayed.

| | Installed build (`9f6e5fd3…`) | This change (`151ca352…`) |
| --- | --- | --- |
| After Remove | folder deleted; storage untouched | folder deleted; `removed-books.json` = `["child-of-prophecy"]` |
| After re-import (same id, new revision) | — | the list is still pending (no page has opened) |
| Opening the re-imported book | **section 2, 1 bookmark, text size 1.3, margin 3%** (inherited) | **start of the book, 0 bookmarks, 0 highlights, default size and margin**; 4 fresh keys only |
| `removed-books.json` afterwards | — | gone (taken) |
| The other 528 storage keys | — | identical: none missing, added or changed |

One old key name reappears, `scroll-titlepage.xhtml` = `0`. That's the new copy saving its own top-of-page position, which happens to have the same value. Its other keys (`last-chapter` `0`, a new `posT`) show the data was rebuilt.

Screenshots in `phone/`: `after-remove-dialog.png` (the new dialog text), `before-reopened.png`, `after-reopened.png`. State dumps: `before-reopened.json`, `after-reopened.json`, `after-1-removed.txt`, `after-2-reimported.txt`. The full key lists are `before-ls-*.json` and `after-ls.json`.

**Left behind:** *Child of Prophecy* is re-imported and starts from the beginning. Its old bookmark, text size and margin are gone (test install). This change's build is installed, the app is in the background, and all adb forwards were removed.

## Not handled

- **Data left by books removed before this change.** No removal was recorded for them, so a re-import of such a book still inherits their data. A one-off cleanup would have to infer orphans from ids missing from the library, which risks deleting real data if the library list is ever incomplete.
- **A corrupted `removed-books.json`.** It is treated as empty, so those books' data would stay, as before.

## Not tested

- The annotations-screen purge on the phone. The browser test covers it, and it uses the same bridge call.
- Removing several books before opening any. JVM and browser tests cover lists of several ids.

Private evidence: `verification/sol-validation/removed-book-data-2026-11-27/` (ignored by Git).
