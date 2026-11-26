# Import data places highlights from another edition by their text

Date: 27 November 2026. Baseline: `4e60216` on local Sol `main`. Step 4 of the backups and Export/Import Data plan: different editions.

## Status

**Passing.**
- JVM: 20/20 import tests, 190/190 overall.
- Browser: the import test passes 57/57; the old engine fails 5 of its checks. The full suite has only the 3 known baseline failures.
- On the phone, a file that presented two library books as other editions:
  - placed exactly the highlights whose text appears once in this phone's copy (12/12 checks);
  - the reader drew them on the right passages and corrected none of them;
  - importing again found nothing new;
  - Undo removed exactly what was imported, keeping nothing.

## Decisions

From the plan (earlier today): place highlights and notes whose text matches exactly once; skip the rest, along with those books' bookmarks and reading place, and list them.

Decided for this step:
> Shelves: Add to shelves · Skipped list: Count and passages · Two editions: Use own edition only

## How it works

1. **Matching** (`DataImport.match`):
   - No fingerprint match, but the same identifier, means another edition of a library book. Failing that, the same title and author does.
   - Two library books matching equally: the one with the same id, otherwise skipped ("matches more than one book here").
   - Each library book takes at most one file book:
     - if the file also has this phone's own edition, that one is imported. The other edition is listed: "another edition; your edition, also in this file, is imported instead";
     - if two other editions want the same book, the one with its id wins. Otherwise neither, listed as "another book in this file matches the same book here".
   - Two copies of the same edition now get that same wording. Before, they said "matches more than one book here", which described the wrong side.
2. **Reading this phone's edition.**
   - Settings' storage page (`annotation-store.html`) now also loads `reading-layout.js` and `book-content.js`.
   - Its WebView serves book files read-only under `/book/<id>/…`. Paths go through `BookResourcePaths.resolve`, so only files inside `files/books/` can be read, and only with GET.
   - `BookContent.readEditions` reads each needed book once per import. It reads only books whose file data has highlights, and keeps their section texts in the page:
     - the package is read by `BookContent.structure`, moved unchanged from the annotations page so both share it;
     - sections are prepared as annotation matching prepares them (`BookContent.parseChapter`);
     - text is counted the reader's way (`ReadingLayout.textNodes`).
   - The app polls it every 150 ms behind a "Finding highlights from other editions in your books…" message. A book that can't be read within 2 minutes is skipped and listed.
   - The texts are freed when the import ends or is cancelled (`BookContent.forgetEditions`).
3. **Placing** (`AnnotationTools.importPlan` with the editions, and `findOnce`):
   - Each imported highlight's text is normalized the way the existing annotation import does it: spacing, soft hyphens and quote marks. It's then searched across all sections.
   - Found exactly once: added there with `pid: 'document'`, this edition's own text as its text, and an `anchorQuote` (the reader's existing re-anchoring). Its colour, style and note come along.
   - Found more than once, or not at all: not imported, and listed with the reason.
   - **The same highlight** is the same id or source id, or (since the text is unique in the book) a highlight here on that same text. It's already present if its colour, style and note match; otherwise it's a conflict. Choosing the imported version puts its colour, style and note on this phone's place.
   - Only highlights are written. Bookmarks, place, settings, search history, Library progress and last-opened time stay with the other edition.
   - The edition's text is needed only when something must be placed. Without it, the plan stops with a reason.
4. **Shelves:** other editions join the file's shelves too. Undo takes them out.
5. **Preview:**
   - "2 of them are other editions: their highlights are placed where their text appears exactly once in yours."
   - Under "Not imported", per book: "another edition: 2 highlights not found exactly once in yours; its 2 bookmarks, reading place and settings aren't imported". Below that come the opening words of each unplaced passage with its reason (up to 10, then "and N more").
   - When nothing is left to add, the message says "…that matches your library and can be placed is already on this phone".
6. **Undo** is unchanged: the import's additions and replacements are records like any other.

Also changed:
- `LibraryDialog`: a dialog that can't be cancelled (the new wait message) hides its close button. No existing dialog is affected; none called `setCancelable(false)`.
- `annotation-library.js` uses the shared `BookContent.structure` and `parseChapter`, with no change in behaviour.

## JVM tests

`DataImportTest`, 17 → 20 tests:
- **New:** other editions matched by identifier first, then by title and author; equal matches resolved by id or skipped; own edition in the file wins; two other editions for one book.
- **New:** other editions marked for the engine; only those with highlights are read; a book whose text couldn't be read isn't planned.
- **New:** the preview line for other editions; skipped reasons; passages (collapsed whitespace, 60 characters, "found more than once" or "not found", "and 1 more").
- **Updated:**
  - two copies of the same edition now give the new wording;
  - the plan script's extra argument;
  - the editions scripts carry their data as one quoted string;
  - "Not imported" entries now carry passages.

**20/20; 190/190 JVM tests pass.** The offline build succeeds. The changed files add no compiler warnings; the one in `LibraryDialog` is the existing `SOFT_INPUT_ADJUST_RESIZE`. `git diff --check` is clean.

## Browser test

`verification/verify-data-import.cjs`, 37 → 57 checks.
- The copies check now covers all four changed engine files.
- **Engine checks (14), against texts with curly quotes, soft hyphens and repeated sentences:**
  - found once, more than once, or not at all;
  - placement with this edition's text and anchor;
  - quote marks, spacing and soft hyphens may differ between editions;
  - a highlight unplaced on the other phone gets placed too;
  - unplaced passages are listed;
  - already present by id, or by the same text made separately;
  - conflicts, and the choice;
  - only highlights are written;
  - importing again changes nothing; undo restores exactly;
  - the text is required only when something must be placed.
- **Page checks (6),** using the app's own scripts from `DataImport.kt`, served a small EPUB under `/book/o/`:
  - the editions script reads the book and reports one it can't read;
  - the texts held equal each section's body text counted independently; the `<script>` text doesn't count;
  - the plan script places 4 highlights on the served text;
  - apply, then importing again changes nothing; undo restores exactly;
  - after the texts are forgotten, a plan that needs them answers `ok:false` and writes nothing.

Results:
- **This change: 57 passed, 0 failed.**
- **Old engine (`SOL_READER_REF=HEAD`): 45 run (its engine checks stop at the first), 40 passed, 5 failed.**
  - `findOnce` and `readEditions` don't exist;
  - its plan treats the other edition as the same edition. It would add highlights at the other edition's positions and import its bookmarks, and would list 7 false conflicts.

## Regression

All 29 `verification/*.cjs` scripts: **3,141 passed, 3 failed.** That's the previous 3,121 plus the 20 new checks. Body width (86), fixed font sizes (78) and system hardening (64) were counted from their own summary lines.

The 3 failures are the known baseline:
- 2 in `verify-local-only-links`: an unactivated script click under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

The annotations page's own tests pass after the shared-loader move:
- `verify-annotation-transfer` 197/197;
- `verify-edited-annotation-import` 126/126;
- `verify-removed-book-data` 47/47.

The suite ran before two Kotlin-only changes: the "can be placed" wording and the hidden close button. The JVM suite was rerun after them.

## Phone verification (Lava LXX522, Android 15)

Installed with `adb install -r` on the one connected device; no backup (test install). Two builds: `8b183930…` for A–E, then `c6318137…` with the close-button fix for F.

**The test file** (`pensieve-data-edition-test.json`) holds:
- ***The Fork, the Witch, and the Worm*** as another edition: another id and fingerprint, the same identifier, wrong positions. It has 6 highlights:
  - a sentence with straight apostrophes where the book has curly ones;
  - a two-paragraph passage with a note, in green;
  - an underline;
  - a highlight unplaced on the other phone;
  - "he said." (many times in the book);
  - a sentence not in the book;
  - plus 2 bookmarks, a place, a font scale and word counts, and a new shelf "Edition test".
- ***Wars of Light and Shadow*** as another edition: the two highlights already on this phone, under new ids and positions. One has the same colour; the other has a new note.
- ***The Dragonbone Chair*** as on this phone, and again as another edition.

The engine found, offline, exactly the offsets the reader had saved for the two *Wars of Light* highlights made on this phone (sections 19 and 20).

**A. First pick, cancelled.** My first file copied *The Dragonbone Chair*'s record from the step-3 test file, which still had that test's additions. I cancelled at the preview and rebuilt the record from the phone's current data. Storage was identical after the cancel.

**B. Import:**
- The "Finding highlights…" message showed for about a second.
- The preview read:
  - "4 highlights (1 note), 1 new shelf, 1 book added to shelves";
  - "3 books in the file match your library", "2 of them are other editions…", "Already on this phone: 3 highlights";
  - 1 conflict with both versions;
  - under Not imported: *The Fork*'s line with "“he said.” (found more than once)" and "“This sentence is not in any edition of this book.” (not found)", and *The Dragonbone Chair*'s "your edition, also in this file, is imported instead".
- With "Imported" chosen, the import passed **12/12 checks**:
  - only the two books' highlights changed in storage;
  - the 4 were placed at sections 7 and 8, each with this edition's text as its text and anchor (curly apostrophe), and their note, colour and style;
  - the repeated and missing passages weren't imported;
  - *Wars of Light* added nothing; its conflict took the note on this phone's place;
  - the "Edition test" shelf holds this phone's copy;
  - progress, last-opened times and colours were unchanged;
  - the undo record lists exactly the 4 added, the 1 replaced and the shelf entry.
- The Library's "Edition test" chip shows the book.

**C. In the reader:**
- The Highlights list shows all 4 under Chapter I and Chapter II; none is "Unplaced".
- Jumping to each showed the passage marked exactly:
  - green from "It was a point of pride" across the paragraph break to "ever.";
  - the underline to "him.";
  - yellow to "home." and on "Such was his responsibility now."
- Storage afterwards: only the reader's own place keys changed. **The 4 highlights were byte-for-byte as imported**, so the reader corrected none of them.

**D. The same file again:** "Nothing to import: everything in this file that matches your library and can be placed is already on this phone." It showed "Already on this phone: 8 highlights" and the same Not imported list. No highlight, shelf or undo record changed; only the reader's last place save landed.

**E. Undo last import:** "Import undone", with nothing kept.
- *The Fork*'s highlights are gone, so the list it created was removed.
- *Wars of Light*'s highlight lost the imported note.
- The shelf is gone.
- What differs from before the import is my reading session: place keys, reading speed, and the book's Library progress and last-opened time.

**F. Final build:** the wait message has no close button. Cancelling at the preview changed nothing, and the storage page held no book text afterwards.

**Found and fixed during the check:** the wait message had a close button that would only hide it while the reading went on. It's hidden now.

**Slip during the check:** a Back press didn't leave the reader. My next tap opened its search, and a swipe gesture-typed "By" into the box. I cleared it without searching.

**Seen, not changed:** jumping to a highlight from the reader's Highlights list puts the passage's first line just above the top of the screen. That's the reader's existing jump, not this change.

**Left behind on the phone:**
- *The Fork, the Witch, and the Worm* now has a place in Chapter I and a last-opened time from the check (test install);
- `Download/pensieve-data-edition-test.json` remains;
- the final build is installed and Settings is open, with no undo record. adb forwards were removed.

Evidence in `phone/` (private):
- the test file, and this edition's texts as the engine read them;
- storage dumps before and after each step (`a-`, `b-`, `c-`, `d-`, `e-`, `f-`);
- pulled shelves, preferences, recency, progress and undo record;
- screenshots of the wait message (both builds), the preview (both pages, and the cancelled first file), the result, the shelf, the reader's Highlights list and the 4 placed passages, the re-import, the undo confirmation and its message.

## Not handled

- **Text that differs between editions** in more than spacing, soft hyphens or quote marks (dashes, ellipses, spelling, case) isn't found; it's listed as not found.
- **Short or common passages** found more than once are listed, not placed, even if the other edition's place would tell them apart.
- **Very large books** are read whole into the storage page; this phone's largest is about 115,000 characters per section.

## Not tested

- On the phone: a book whose text can't be read (the browser test covers it), two other editions for one book, more than 10 unplaced passages, and the 2-minute limit.
- Books in UTF-16. Book files are served as UTF-8 text, as the annotations page already does.

Private evidence: `verification/sol-validation/data-import-edition-2026-11-27/` (ignored by Git).
