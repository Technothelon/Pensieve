# Settings can import reading data from a file, and undo it

Date: 27 November 2026. Baseline: `0e3f2f7` on local Sol `main`. Step 3 of the backups and Export/Import Data plan: same-edition books.

## Status

**Passing.**
- New JVM tests pass 17/17; all 187 JVM tests pass.
- The new browser test passes 37/37; the old engine fails 6 of its checks.
- The full browser suite has only the 3 known baseline failures.
- On the phone:
  - re-importing an export says there's nothing to import;
  - an edited file imported exactly what the preview listed (12/12 checks), with the conflict resolved as chosen;
  - importing it again found nothing new;
  - Undo put storage, shelves and last-opened times back as they were (4/4).

## Decisions

From the plan (earlier today):
- merge only;
- preview and confirm;
- undo;
- importing twice changes nothing;
- edit conflicts listed with a per-conflict choice;
- app settings not imported;
- books not in the library skipped and listed.

Decided for this step:
> Same passage: One highlight · Removed colour: Follow, but keep deleted · Undo: Remove import, keep later

## How it works

**Settings → Your data** now has **Import data**. After an import it also shows **Undo last import**, labelled with when and from which file.

1. **The file is checked whole** (`DataImport.parse`) before anything else.
   - Wrong format: "This isn't a Pensieve data file."
   - A newer version: "made by a newer version of Pensieve".
   - Invalid colours, books, saved values or shelves: named in the message.
   - Not UTF-8, or over 32 MB: refused.
   - A damaged highlight or bookmark is refused by the engine with the book's name. In every case nothing is written.
2. **Books are matched by edition**, never by id (`DataImport.match`).
   - The same package-file fingerprint means the same edition, so the book takes the file's data.
   - The same identifier, or the same title and author, with another fingerprint is "a different edition from the one in your library". It is skipped for now; step 4 places those by text.
   - Otherwise the book is "not in your library".
   - If two copies match, the one with the same id wins; otherwise "matches more than one book here".
3. **Colours** (`DataImport.colours`):
   - the phone's colour wins when the id exists; otherwise a colour with the same hex is used, and otherwise the colour is appended;
   - a colour removed on this phone follows the phone's choice when its highlights were moved; when they were deleted, the colour is added back under a new id, so imported highlights are kept;
   - more than 64 colours is refused.
4. **The engine plans without writing** (`AnnotationTools.importPlan`, in `annotation-tools.js`, three identical copies). It applies pending book removals first. Then, per book:
   - **Highlights** merge one by one.
     - The same id or source id, or exactly the same position, is the same highlight.
     - The same content means already present. Otherwise it's a conflict, and this phone's version stays unless the imported one is chosen. A chosen imported version keeps the phone's id.
     - The file's own colour rules apply first, then colours are mapped.
   - **Bookmarks** are added unless one is already at that spot (the reader's own rule).
   - **Place, settings and search history** are filled only for a book never opened here (no keys besides highlights, bookmarks and word counts), and only where the phone has no value. Word counts are never imported.
   - Its answer lists the exact writes (each with the value it replaces), the conflicts, the counts, books whose saved data here can't be read (skipped and listed), and the undo record.
5. **Native fills** (`DataImport.fills`): for those unopened books, the Library progress and last-opened time, where the phone has none.
6. **Shelves** (`DataImport.shelves`):
   - they merge by name, ignoring case; missing ones are created, empty ones included;
   - only same-edition books are added, and nothing is removed.
7. **The preview** lists what will be added, how many file books match the library, and what's already present. Then come the conflicts, each with the passage, both versions (colour, style, note) and a choice, plus "Keep all from phone" and "Use all imported". Last is the list of what's not imported and why. When nothing would change it says "Nothing to import" with only an OK.
8. **Import** runs in this order:
   1. the undo record (`files/import-undo.json`, atomic) is written first;
   2. then the colours;
   3. then storage (`applyImport` writes only if every value is still what the plan saw, and rolls back if a write fails);
   4. then shelves, progress files (atomic) and last-opened times.

   If the undo record, the colours or storage fail, nothing is changed and the colours are put back. A "Data imported" dialog lists what was added.
9. **Undo last import** (`undoImport` and native undo):
   - it removes the highlights and bookmarks the import added, puts back highlights it replaced, and removes values it filled, shelf entries it added, shelves it created if they're empty, progress files and last-opened times;
   - each is undone only if unchanged since; anything changed since is kept and counted;
   - lists the import created and Undo emptied are removed; colours it added stay, as the dialog says;
   - the record is then deleted. The next import replaces the record, so only the latest import can be undone.

Also changed:
- `LibraryDialog.buttons` takes `cancel = false` for a message with only OK. Existing dialogs are unchanged.
- Settings refreshes its colour list after an import or undo.
- The card text says importing only adds.

## JVM tests

New `DataImportTest` (17 tests):
- **reading the file:**
  - an export read back;
  - other files refused, with the right messages;
  - a damaged book, value, id, shelf or a duplicate book refuses the whole file;
- **matching:**
  - by fingerprint, not id;
  - other editions and missing books not matched;
  - two copies resolved by id, otherwise skipped;
- **colours:**
  - same id, same hex, moved, deleted (new id), new, and the phone's hex wins;
  - importing again adds nothing; over 64 refused;
- **the engine's input:** only same-edition books, under this phone's ids; a malformed removal list;
- **the scripts:** the data passes as one quoted string, including quotes, `</script>` and U+2028; the answer is parsed;
- **shelves:**
  - merge by name ignoring case, new ids that don't collide, only matched books, the phone's list untouched, importing again changes nothing;
  - undo takes out only what was added;
- **fills:** only for unopened books that have none;
- **progress files:** stay inside the book folder; a failed write keeps the old file;
- **the preview:** counts, skipped reasons, the "already on this phone" text, nothing to import, and the result lines;
- **the undo record:** replaced whole or not at all; an unreadable record reads as none; clearing.

Results: **17/17; all 187 JVM tests pass.** The offline build succeeds, there are no compiler warnings in the new code, and `git diff --check` is clean.

## Browser test

New `verification/verify-data-import.cjs`:
- the engine copies are identical;
- **unit checks (29):**
  - planning writes nothing except the pending removal;
  - present, conflicts, added, colour mapping, the file's own colour rules, unplaced highlights, bookmarks at the same spot;
  - an opened book is not filled; an unopened book is filled without word counts; a re-imported book with a pending removal starts clean;
  - writes record the replaced value;
  - choosing the imported version;
  - apply writes exactly the plan, and importing again writes nothing;
  - undo restores storage exactly, keeps a later highlight, note edit and setting, and removes created values;
  - apply refuses a stale plan and rolls back a failed write;
  - five kinds of damaged data stop the import; a book with unreadable phone data is skipped;
- **the app's own scripts**, read from `DataImport.kt`, run in `annotation-tools.js`'s page (`annotation-store.html`):
  - plan, apply, importing again, undo with key order shuffled as the app's JSON does, and a damaged file;
  - there are no page errors.

Results:
- **This change: 37 passed, 0 failed.**
- **Old engine (`SOL_READER_REF=HEAD`): 3 passed, 6 failed.** The functions don't exist. The 3 that pass are the copies check, finding the scripts, and no page errors.

## Regression

All 29 `verification/*.cjs` scripts, including the new one: **3,121 passed, 3 failed.** That's the previous 3,084 plus the new test's 37. The 3 failures are the known baseline ones:
- 2 in `verify-local-only-links`: an unactivated script click under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

The suite ran before the last Kotlin-only fixes (wording, the result dialog, the colour list refresh, OK-only dialogs). After those, the JVM suite and the export and import browser tests were rerun and pass.

## Phone verification (Lava LXX522, Android 15)

Installed with `adb install -r` (final build `71ec9087…`). Exactly one device was connected, with no backup (test install). Two earlier builds of this change were installed during the check, for the wording fixes below.

**A. Re-importing the export from step 2** (`pensieve-data-2026-11-27.json`):
- "Nothing to import", "14 books in the file match your library", "Already on this phone: 4 highlights";
- storage identical afterwards, and no undo record.

**B. An edited copy** (`pensieve-data-import-test.json`). Changes from the export:
- one highlight's note changed (a conflict);
- a new highlight with a note in a new colour, and a bookmark (both in *The Dragonbone Chair*);
- the existing shelf named in lower case with another book, and a new shelf;
- an altered copy of *Zones of Thought* (another fingerprint);
- a book not in the library.

Before importing, *Child of Prophecy* was removed and re-imported through the real screens: same id, no progress, no last-opened time, removal still pending. That's how a book looks after a restore to a new phone.

The preview listed:
- 1 highlight (1 note), 1 bookmark, place and settings for 1 book not opened yet, 1 new shelf, 3 books added to shelves, 1 annotation colour, and 3 highlights already present;
- the conflict, with both versions;
- "Zones of Thought trilogy: a different edition…" and "Not Here: not in your library".

With "Imported" chosen for the conflict, the import passed **12/12 checks**:
- only *The Dragonbone Chair*'s highlights and bookmarks changed, plus *Child of Prophecy*:
  - its removed copy's word counts were deleted by the pending removal;
  - its place keys are exactly the file's;
- the conflicting highlight took the imported note and kept its id; the other highlights are unchanged;
- the new highlight has its note and the new colour; the bookmark was added;
- the colour was appended after the 7 defaults;
- "sun eater" merged into Sun Eater, and the new shelf has its 2 library books, not the missing one;
- *Child of Prophecy*'s Library progress and last-opened time came from the file, and no other last-opened time changed;
- the undo record lists the colour, the shelf and its 3 entries, the progress and the time;
- nothing was written for the skipped books.

**C. The same file again:** "Nothing to import", with 5 highlights and 1 bookmark already present and the 2 skipped books listed. The undo record was unchanged.

**D. Undo last import:** the dialog explained what goes and what stays, then said "Import undone". **4/4 checks:**
- storage is back to before the import, except *Child of Prophecy*: its removed copy's keys stay deleted and the filled ones were taken back;
- shelves and last-opened times are identical to before;
- the added colour stays.

**E. Once more on the final build:**
- "Use all imported" selected the imported version;
- the "Data imported" dialog listed everything with a single OK;
- a second Undo returned exactly to the state after D.

**Found and fixed during the check:**
- the export date showed the UTC day: the file's time is now shown as the local date;
- "highlights and bookmarks" was one count: now "4 highlights", or "5 highlights and 1 bookmark";
- "1 highlight differ": now "1 highlight differs";
- "Adds to 14 books" counted matched books: the heading is now "Adds to this phone", with "14 books in the file match your library" below;
- the result toast was cut off after two lines: it's now a dialog;
- Settings' colour list didn't show an added colour until reopened: it now refreshes;
- information dialogs had a Cancel next to OK: they now have only OK.

**A slip during the check, no effect:** Settings was still open from step 2, so my first tap, meant for the Settings tab, hit Export data and opened the save picker. Back closed it without saving. Downloads was checked afterwards: no new file, and the step-2 export is unchanged.

**Left behind on the phone:**
- *Child of Prophecy* is re-imported without its earlier place (test install);
- the "Import test" colour stays in Settings (Undo keeps colours);
- `Download/pensieve-data-import-test.json` and the step-2 export remain;
- this build is installed and the app is open in Settings, with no undo record. All adb forwards were removed.

Evidence in `phone/` (private):
- screenshots of the previous build's Settings, this build's Settings, each preview, the conflict choice, the result dialog, the undo confirmation and the undo message;
- the test file;
- storage dumps before and after each step (`a-*`, `b-*`, `d-*`, `e-*`, `f-*`);
- the pulled shelves, preferences, progress file and undo record;
- `b-check.txt`.

## Not handled

- **Different editions** are skipped; placing their highlights by text is step 4.
- **Highlights whose colour id is in neither palette** are imported unchanged; the reader shows them in their stored hex or the first colour.
- **Undo keeps added colours**, and only the latest import can be undone.
- **Very large files.** The whole file is held in memory and passed to the storage page as one string, up to 32 MB.
- **Rotation during the preview** closes it; the import hasn't started, so the user starts again.

## Not tested

- On the phone: a failed import partway (rollback), more than 64 colours, a deleted or moved colour, and a book whose saved data here can't be read. The JVM and browser tests cover these.
- Picking a file from a cloud provider.

Private evidence: `verification/sol-validation/data-import-2026-11-27/` (ignored by Git).
