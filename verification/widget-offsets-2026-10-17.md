# Change #4 — Widget controls are not book text; old highlights heal in place

Date: 17 October 2026. Baseline: `7e73255` on local Sol `main`.

## Status

**Passing.** Every new browser check passes. The regression suites show only the three known baseline failures. Every phone check passes. Your data and reading position were restored.

One existing problem turned up during the phone test and was **not** changed (see "Found, not changed").

## Problem

The reader saves highlights, search results and reading positions as character offsets in a chapter's text. In enhanced Harry Potter editions, `enhanceWidgets()` adds a "⛶" fullscreen button to each widget, plus a "▶" cover on tap-to-play widgets. Opening fullscreen also adds a "✕" close button. None of these were marked as reader UI, so the open chapter counted them as text.

Every other part of the app counts the chapter file as published, without the controls:
- search;
- annotation import for chapters that aren't open;
- the annotation library.

So the open chapter disagreed with the rest of the app by one character per control before a given point. Tapping ▶ removed a character mid-session. As a result:
- highlights reopened shifted;
- search landed off target;
- an imported annotation that drifted could be marked "unplaced" if its quote appeared more than once in the chapter.

## Change

Mirrored byte-for-byte to `original-theme/` and the Android engine asset.

**`reader.js`.** The widget holder and the fullscreen ✕ button now carry `data-reader-ignore="true"`. That marker is the existing contract that every text walker already honours: `ReadingLayout.textNodes()`, the annotation renderer, and its mutation filter. The holder contains no book text. Removing the ▶ cover is also no longer treated as a text change.

**`annotation-renderer.js`.** Healing, as chosen (option 1):
- **When it applies.** Highlights in document coordinates are checked against their saved text: the imported `anchorQuote`, or else the `text` captured at selection. The comparison ignores whitespace, soft hyphens, curly versus straight quote marks, and case. These are the ways selection text legitimately differs from the chapter's text nodes, for example the line break between two paragraphs.
- **How a highlight moves.** If the text at the saved position doesn't match, the highlight is moved as a whole by the **smallest shift** (within 64 characters) that puts the saved text back under it, with only whitespace around it. Nearest wins, so a short repeated quote such as "the" heals to its own occurrence instead of being ambiguous.
- **Length never changes.** Earlier Pensieve versions saved `text` cut to 300 characters, and a resizing "snap to the quote" would have shrunk those highlights. With whole-range shifts, a cut-short quote can never match, so such highlights stay exactly where they are.
- **No nearby match.** A highlight made in the app stays where it is; it is never marked unplaced. An imported highlight falls back to the existing rule: one match anywhere in the chapter, or unplaced.
- **Performance.** The text around a highlight is read from the existing index, so chapters with only native highlights still never join or normalise the whole chapter. The existing renderer performance assertions still pass.

Unchanged: storage formats, the paragraph-relative legacy (`p<n>`) highlights, widget playback and fullscreen behaviour, and search itself.

## Browser verification

New `verification/verify-widget-offsets.cjs` runs the real reader in both shells. It uses an original synthetic book: one chapter without widgets, and one chapter with a tap-to-play widget and an autoplay widget, written without whitespace between paragraphs like the converted HP books.

Checks:
- open-chapter offsets equal search/import offsets;
- tapping ▶ moves neither text offsets nor the position anchor;
- no control is counted, including ✕ in fullscreen;
- a highlight made after tapping ▶ is saved at the book's offsets and reopens on exactly the word;
- search lands exactly on the term.

Healing checks, on old-style offsets:
- a word after both widgets heals;
- "the" heals to its own occurrence;
- a two-paragraph highlight heals;
- an imported quote repeated in the chapter heals instead of becoming unplaced;
- drifted highlights in a chapter without widgets heal.

Safety checks:
- a highlight that differs only in case or spacing stays put;
- a highlight with no nearby copy of its text stays put and placed;
- cut-short legacy text never shrinks a highlight, shifted or not;
- reopening makes no further corrections;
- no page errors.

Results:
- **Previous code (`SOL_READER_REF=HEAD`): 10 passed, 24 failed.** All the offset, landing and healing checks fail. A new highlight reopened as `" TARGETWOR"`, and search highlighted `"en TARGETW"`. The drifted imported quote became `unplaced: true`, which is the trap option 1 had to avoid. The 10 passes are the "stays put" safety checks, which the old code met by never moving native highlights.
- **New code: 34 passed, 0 failed.**

Regression:
- the offline build and **91 JVM tests** pass;
- all 24 scripts total **2,877 passed, 3 failed**. The failures are the unchanged baseline: two headless unactivated-popup checks in `verify-local-only-links` and the enhanced-edition source assertion in `verify-muse-fixes`;
- `verify-highlight-rendering` (48/0) and `verify-widget-playback` (162/0) are unaffected;
- both changed files are byte-identical across the three copies, and `git diff --check` is clean.

## Phone verification (Lava LXX522, Android 15)

**State found.** Pensieve was in the foreground on *Of Darkness and Light*, section 14 (scrollY 13447, text offset 12057). The last touch was 13 minutes earlier. That state was backed up and restored. It differs from this morning's restore point because you had read since then.

**Procedure.**
- Exactly one device was connected.
- Backups, taken before installing:
  - the installed APK (`a44440f0…080b`, this morning's build);
  - a 24-file native tar (validated by extracting it);
  - the nine book folder names;
  - all 431 WebView entries;
  - the exact position.
- Installed with `adb install -r` only. The installed APK matches the build (`9590f206…ca54`), and the running `reader.js`, `annotation-renderer.js` and `reading-layout.js` hashes match the source.
- No uninstall, data clear, reboot or force-stop was used.

**Your existing highlights.**
- Your only highlights are two in *The Dragonbone Chair*; neither Harry Potter book has any.
- The app serves only the open book's files, so the check was a local dry run: the new renderer ran on copies of both highlights over that chapter's file, copied from the phone.
- Both match their saved text at their saved offsets, paint exactly, and get **0 corrections**.
- The copied chapter was deleted after the run.

**Harry Potter and the Sorcerer's Stone** (every widget on the phone's two HP books is autoplay, so each counted one "⛶"):

| Check | Result |
| --- | --- |
| Chapter 3 (two widgets): holders marked, controls counted | Both marked; **0** controls in the counted text |
| Chapter 3: reader text vs the book file | **Identical**, 21,373 characters each. The old engine counted 21,375. |
| All 16 widget chapters (21 widgets) | **All identical** to the book file (difference 0 in every chapter) |
| Physical search: Search button, typed "Storm forecast", Enter, tapped the result | Landed in chapter 3 and highlighted exactly `Storm forecast` |
| Physical long-press on "forecast", then the yellow button | Saved at 18462–18470, exactly the book file's offsets; after a reload it reopened on exactly `forecast` |
| Healing on the real chapter: temporary copies saved the old way (+2 for the two ⛶) | `forecast` 18464→18462, `the` 18713→18711 (its own occurrence), `Uncle Vernon` 18492→18490; all painted exactly; none unplaced |
| Widget fullscreen: physical ⛶ tap, then Android Back | Opened and closed; the widget kept playing; the text offset stayed at 18456 throughout; 0 controls counted |

## Found, not changed

**The widget fullscreen ✕ can be covered by the reader toolbar.** `openWidgetFullscreen()` adds `body.fs-open`, commented "keep reader chrome hidden", but neither shell's CSS has a rule for `fs-open`.

During the test the toolbar was visible over the fullscreen widget. It covered the ✕ button (top right, 10 CSS px from the top), so physical taps there hit the ⋮ menu instead. Android Back still closes fullscreen.

This predates the change: the class has no CSS at baseline, and this change only adds a data attribute. It was not device-tested on the old APK. It's a candidate for a later one-change fix.

## Restoration

**WebView storage.**
- 25 changed and 4 added keys were reverted: the HP book's positions, open timestamps and search history, the temporary highlights, and the last-used highlight colour. All 431 entries were identical to the backup.
- After a reload, the reader landed by anchor at *Of Darkness and Light* section 14, scrollY 13447.06, offset 12057, viewportY 10.744: identical to the original.
- The only remaining storage difference is that section's `anchorT`/`posT` open timestamps, which the reader re-stamps whenever a book opens.

**Native files.**
- Opening the books rewrote both books' `progress.json`. The HP library card had changed from "The Boy Who Lived" to "The Letters from No One".
- Both files were written back from the backup through `run-as`. Their bytes now match the backup exactly, and their owner and permissions match an untouched book's file.
- 23 of 24 native files are byte-identical.
- `book_recency.xml` differs only in the two opened books' timestamps; the recency order of all books is unchanged. It is a live SharedPreferences file and was not overwritten.
- The nine book folders are unchanged.

**Left behind.** No highlights, notes, bookmarks, colours, shelves or settings changed. Pensieve was sent to the background (Home) at your position. It was in the foreground when the test began. All adb forwards were removed.

## Not tested

- The original-theme shell on the phone (both shells are browser-verified).
- Tap-to-play (▶) widgets on the phone: none of your books has one. They are browser-verified.
- Reading positions saved before this change in HP widget chapters. They now restore up to two characters later (one per preceding ⛶), which is normally the same line. This was reasoned from the code, not measured.

Private evidence and backups: `verification/sol-validation/widget-offsets-2026-10-17/` (ignored by Git).
