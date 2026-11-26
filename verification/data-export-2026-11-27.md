# Settings can export your reading data to a file

Date: 27 November 2026. Baseline: `ed0b39b` on local Sol `main`. Step 2 of the backups and Export/Import Data plan.

## Status

**Passing.**
- New JVM tests pass 10/10, and all 170 JVM tests pass.
- The new browser test passes 18/18; the old engine fails 4 of its checks.
- On the phone, Settings has a new "Your data" card. Export data saved a 32,626-byte file to Downloads, and it matches the phone's own data in all 21 checks: 14 books and 421 stored values. Storage was identical before and after.
- The full browser suite has only the 3 known baseline failures.

## Decision

> Yes, start

This is the Export half of "Both; Settings should have the option to Export and Import Data". Import follows as its own change. App settings are not exported (decision 3).

## What's in the file

A JSON file, suggested name `pensieve-data-YYYY-MM-DD.json` (the phone's local date), with `format: "pensieve.data"` and `version: 1`.

| Part | Contents | Source |
| --- | --- | --- |
| `exported`, `app` | UTC time and app version | — |
| `palette` | Annotation colours, so imported highlights keep their colour | App preferences |
| `shelves` | Each shelf's name and its books (library books only) | `files/shelves.json` |
| `books[]` | One entry per library book (below) | — |

Each book entry holds:
- **Identity, for matching on import:** id, title, author; the EPUB's unique identifier (or its first identifier); and `sha256:` of its package file (OPF), which is never modified on import, so the same EPUB gives the same fingerprint on any phone.
- **`storage`:** every `hp:<id>:<suffix>` value exactly as the reader stored it: highlights and notes, bookmarks, reading positions, per-book settings (text size, margin, theme, layout), search history.
- **`progress`:** the Library card's progress (`progress.json`), when present.
- **`lastOpened`:** from the recency list, when present.

**Left out:**
- the books themselves (the card says to keep your EPUB files);
- word counts, which are rebuilt from the book;
- the book's own script storage (`book:<id>:…`);
- app-wide keys (reading speed, brightness, last colour and style used) and app settings;
- data of books no longer in the library.

## Change

- **Engine (`annotation-tools.js`, mirrored byte-for-byte to `original-theme/` and the Android assets):** new `AnnotationTools.exportBookData(storage, ids, removed)`.
  - It first applies removals still pending (`purgeRemovedBooks`), so a removed and re-imported book can't export its old copy's data.
  - It returns the listed books' values with sorted keys, raw.
  - Ids that are empty, contain `:` or aren't strings are ignored.
- **Native (`DataExport.kt`, new):**
  - `describe` reads each book's identity from its folder; a missing or broken package file leaves identifier or fingerprint empty, and the book is still exported;
  - `script` is the page script, which passes the library ids and the pending removals;
  - `storage` parses the page's answer, keeping only requested books and string values;
  - `build` assembles the file, `summary` counts what was saved, and `fileName` gives the suggested name.
  - `FontObfuscation.secureParse` (the hardened XML parser) is now `internal` so it can be reused.
- **Settings (`SettingsActivity.kt`):** a "Your data" card with an Export data button.
  1. The system save picker opens with the suggested name.
  2. Once a place is chosen, the app takes the pending-removal list and asks its hidden storage page (`annotation-store.html`, already used for colours) for the data. If the page is still loading, after a rotation for example, the export waits for it.
  3. It writes the file (`"wt"`, so a replaced file is truncated, falling back to `"w"`).
  4. A message reports the counts: "Data exported: 14 books, 4 highlights (0 notes), 0 bookmarks".
  - **On failure** it says "Could not export data". A half-written file is deleted. Before writing starts, only an empty new file is deleted, so a file you chose to replace keeps its old contents.
  - Cancelling the picker does nothing.

## JVM tests

New `DataExportTest` (10 tests):
- a book's identity: unique identifier, OPF fingerprint, progress, last opened;
- the first identifier when there's no unique one;
- a missing or broken package file or progress file;
- a package path outside the book folder is ignored;
- the script text, including a malformed removal list;
- the page answer: unrequested books and non-string values dropped, failed or malformed answers rejected;
- the file's parts: shelves limited to library books (empty shelves kept), optional fields omitted, no app settings;
- the summary counts, including blank notes and broken records;
- the suggested name by local date.

Results: **10/10; all 170 JVM tests pass.** The offline build succeeds and `git diff --check` is clean.

## Browser test

New `verification/verify-data-export.cjs`:
- the three engine copies are identical;
- **unit checks (11) of the helper:**
  - exactly the library books' values, raw and sorted, without word counts, `book:` keys, globals, or the `a-2`/`ab` prefix neighbours;
  - pending removals deleted first, so a re-imported book exports nothing old;
  - nothing else changes, and with no removals nothing is deleted;
  - bad ids and malformed lists export or delete nothing;
- **the app's own script**, read from `DataExport.kt`, run in the page the app uses (`annotation-store.html`):
  - it returns the expected data;
  - pending removals are deleted and nothing else changes;
  - there are no page errors;
  - a large library (40 books, 20,000 highlights with notes, 5.4 MB) comes back intact;
  - without the helper it answers `{"ok":false}`, which the app reports as a failure.

Results:
- **This change: 18 passed, 0 failed.**
- **Old engine (`SOL_READER_REF=HEAD`): 4 passed, 4 failed.** The helper doesn't exist and the page answers `{"ok":false}`. The 4 that pass hold either way: the engine copies check (it reads the working tree), the script is found, there are no page errors, and the no-helper case.

## Regression

All 28 `verification/*.cjs` scripts, including the new one: **3,084 passed, 3 failed.** That's the previous 3,066 plus the new test's 18. The 3 failures are the known baseline ones:
- 2 in `verify-local-only-links`: an unactivated script click, under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

The annotation, app-settings and removed-book suites, which use `annotation-tools.js`, pass unchanged.

## Phone verification (Lava LXX522, Android 15)

Installed with `adb install -r`. Exactly one device was connected, with no backup (test install).

| | Installed build (`1c066526…`) | This change (`13223625…`) |
| --- | --- | --- |
| Settings | ends at "＋ Add colour"; no export | new "Your data" card with **Export data** |
| Export data, then Back in the picker | — | back in Settings, no file, no message |
| Export data, then Save | — | picker in Downloads with `pensieve-data-2026-11-27.json`; message "Data exported: 14 books, 4 highlights (0 notes), 0 bookmarks"; file 32,626 bytes |

The pulled file was compared with the phone's own data: the WebView storage dumped just before, plus `shelves.json`, the recency and settings preferences, and each book's `meta.json`, package file and `progress.json`. **21/21 checks pass:**
- format, UTC time, and top-level parts only (no app settings);
- all 14 library books and no others;
- colours (the defaults; none saved);
- the 1 shelf, with its books;
- for each of the 14 books: its stored values (3 to 55 per book, **421 in all**), title, author, identifier (14/14 present: URN, ISBN-like and other), OPF fingerprint, progress (14/14) and last opened (12; the other 2 have none recorded, correctly omitted).

Left out, as designed:
- 16 word-count keys and 3 app-wide keys;
- 2 leftover sets of `hp:` data from books removed before #7 (`harry-potter-and-the-chamber-of-secrets`, `harry-potter-and-the-sorcerer-s-stone-2`), which aren't in the library.

**Storage after the export is identical to before** (532 entries). No removals were pending.

Evidence in `phone/`:
- screenshots `before-settings.png`, `after-settings.png`, `picker.png`, `after-cancel.png`, `after-export-toast.png`;
- `exported.json`, the pulled file;
- `truth/`, the phone's files;
- `before-export-ls.json` and `after-export-ls.json`;
- `check-export.txt` and `storage-unchanged.txt`.

**Left behind:**
- `Download/pensieve-data-2026-11-27.json` on the phone, kept for the Import step;
- this change's build is installed and the app is open in Settings;
- all adb forwards were removed.

## Not handled

- **Very large libraries.** The data passes from the storage page to the app as one string. 5.4 MB was checked in the browser; the phone's data is 32 KB.
- **An unreadable `shelves.json`** loads as no shelves (#8), so the file would have none, without a warning.

## Not tested

- On the phone, a pending removal at export time. The browser test covers it.
- On the phone, a failed export. The JVM and browser tests cover the failure answers; the delete-on-failure path wasn't triggered.
- Saving to a cloud provider such as Drive, whose provider may refuse `"wt"`; the app then falls back to `"w"`.
- Rotation while the picker is open.

Private evidence: `verification/sol-validation/data-export-2026-11-27/` (ignored by Git).
