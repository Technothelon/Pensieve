# A book's own body width no longer pushes pages past the screen edge

Date: 26 November 2026. Baseline: `3c8b6b2` on local Sol `main`.

## Status

**Passing.** Confirmed on the phone before the change, and fixed on the phone after it. The new browser checks pass; the old code fails 16 of them. All existing scripts show only the three known baseline failures. Across the whole library, only the two affected pages change. Your data was restored.

## Problem

In *Engineering a Nation*, the figure page for Fig. 17.3 (`c1V7.xhtml`) was cut off at the right edge. The ends of the caption lines were missing ("land to", "1920s", "east", "front matter"), and so was the right edge of the map.

The page's body has the class `caption_s1vj`, which sets:

```css
.caption_s1vj { display:block; width:100%; margin:0 5pt; ... }
```

The reader replaces the body's margins with its own (`margin: N% !important`) and clears `max-width`, but it left `width` alone. A body that is 100% of the screen wide, plus the reader's left margin, ends past the right edge. In scroll mode the page has `overflow-x: hidden`, so whatever is past the edge is cut off.

On the phone (423 CSS px wide, your 3% margin) the body ran from 13 to 436px, so the image and both caption paragraphs ran 13px past the edge.

## Change

`reading-layout.js` only, mirrored byte-for-byte to `original-theme/` and the Android engine asset.

The reader's body rule gains `width:auto!important` in scroll and paged mode. Fixed-layout pages are unchanged. The reader already owns the body's margins, padding and maximum width; width was the one box property a book could still use to push the body past them.

Effect:
- in scroll mode, the body always fits between the reader's margins;
- in paged mode, text was already held to the column, so nothing visible changes there, but the body box no longer overflows;
- a book that asks for a narrower body (for example `width:80%`) now gets the full width between the reader's margins, as it already did for `max-width`. No book on the phone does this.

## Browser verification

New `verification/verify-body-width.cjs` runs the real reader in both shells on an original fixture book. It has three pages:
- a figure page like Engineering's (`width:100%; margin:0 5pt`, a full-width image and a centred caption);
- a normal page;
- a page whose body asks for `width:80%`.

Each page is checked in scroll and paged mode at 3% and 10% margins:
- the body sits inside the reader's margins;
- text and images fit the screen (scroll) or the column (paged);
- nothing is past the screen edge (scroll);
- no page errors.

Results:
- **Old code (`SOL_READER_REF=HEAD`): 70 passed, 16 failed.** In scroll mode the figure page fails every check at both margins in both shells. In paged mode its body box overflows, though its text fits the column.
- **New code: 86 passed, 0 failed.**

Regression:
- all 25 existing scripts: **2,933 passed, 3 failed**, the unchanged baseline (two headless unactivated-popup checks in `verify-local-only-links`, the enhanced-edition source assertion in `verify-muse-fixes`). With the new script: 3,019 passed;
- the offline build succeeds; JVM tests are up to date (no native code changed);
- the three `reading-layout.js` copies are byte-identical (`600175e0…`), and `git diff --check` is clean.

**Whole library, old code against new.** The settings sweep loaded all 714 chapters of the 14 books on the phone in the real reader. It served each file with the app's own content-type rules and ran at 100%, then at 200% with spacing 2.0, Lato and night.
- The body box changed on exactly two pages, both in *Engineering a Nation*:
  - `c1V7.xhtml` (the figure page);
  - `c9.xhtml`, an early page whose body class `class_sk` also sets `width:100%`.

  Both went from 412px wide (page 433px) to 371px (page 412px) at the sweep's 5% margin.
- 110,035 text elements: no change in size, line height or font.
- Elements past the screen edge: 3 before, 0 after.

## Phone verification (Lava LXX522, Android 15)

**Procedure.**
- Exactly one device was connected.
- Backups first: native tar of `files/`, `shared_prefs/` and WebView Local Storage (`phone-backup/app-data.tar` plus its SHA-256), plus a storage baseline.
- The bug was **confirmed on the installed main build before any change**.
- Then installed with `adb install -r` only. The installed APK matches the build (`305f9f3f…`), whose `reading-layout.js` matches the source.
- No uninstall, data clear, reboot or force-stop was used.

| Page (your settings: 140%, 3% margin, scroll) | Main build | This change |
| --- | --- | --- |
| Fig. 17.3 (`c1V7`), body | 13 → 436px on a 423px screen | 13 → 411px |
| Elements past the edge | 4 (image box, image, caption, source) | 0 |
| Visible result | Caption words and the map's right edge cut off | Every word and the whole map visible |
| `c9` page | (not measured before) | 13 → 411px, 0 past the edge |
| Chapter 16 (an ordinary page) | 13 → 411px | unchanged |

Screenshots: `phone/02-c1V7-before.png`, `phone/04-c1V7-after.png`.

## Restoration

- **Position**: *Engineering a Nation* returned to chapter 16 at the top, its saved position.
- **WebView storage**:
  - 26 position keys added by the chapter jumps were removed;
  - every other entry was set back to the baseline, so all 535 entries match;
  - the one exception is that chapter's open timestamp (`posT`), which the reader re-stamps while it sits in the background.
- **Recency**: opening the book had moved it to the top of the list. The app keeps that list in memory while it runs, so the same APK was reinstalled with `install -r`, which closes the app. Then `book_recency.xml` was written back from the backup through `run-as`; it is byte-identical, with owner and permissions unchanged.
- **Native files**: all 34 progress, meta, shelves and preference files are byte-identical to the backup.
- **Left behind**: the app is closed, as it was when the test began; the fixed build is installed. All adb forwards were removed.

## Not tested

- Paged mode on the phone (browser-verified; you read in scroll mode).
- The original-theme shell on the phone (browser-verified).

Private evidence and backups: `verification/sol-validation/body-width-2026-11-26/` (ignored by Git).
