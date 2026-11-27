# Default text size for all books, set in Settings

Date: 27 November 2026. Baseline: `a000144` on local Sol `main`.

## Status

**Passing.**
- JVM: 4/4 new settings tests, 194/194 overall.
- Browser: the new test passes 312/312; the old reader fails 150 of its checks. The full suite has only the 3 known baseline failures.
- On the phone:
  - a book never resized opened at the Settings default (180%, then 120% after the default changed);
  - a book resized once kept its own size after the default changed;
  - a book resized before this change kept its size;
  - "Reset to 100%" worked.

## Decisions

Asked today:
> A way for a resized book to follow the default again: **Not now** (same as the default margin).

Chosen without asking, to match the reader and the default-margin card:
- the same steps as the reader's Text size buttons, 80% to 250% in 10% steps;
- books that already have a saved size keep it;
- the default applies when a book is opened, as the margin default does.

## How it works

1. **Setting** (`AppSettings.defaultTextSize`):
   - stored as a whole percentage in `app_settings` under `default_text_size`; 100 if never set;
   - `AppSettings.textSize` keeps it in 80–250 and rounds it to the nearest 10, both on reading and on saving.
2. **Settings card** "Default text size", under "Default reading margin":
   - wording: "Used when a book has no saved text size. A size you set in that book's Appearance menu takes priority.";
   - a large readout (e.g. "130%"), a slider with 18 stops, the ends "80%" and "250%", and "Reset to 100%";
   - it's built like the margin card and saves as the slider moves.
3. **Bridge**: `ReaderActivity` gains `getDefaultFontScale()`, which returns the percentage divided by 100. So 130 arrives as exactly 1.3, the same number the reader's own steps use.
4. **Reader** (`reader.js`, all three copies):
   - on opening, `fontScale` starts at 1;
   - if the app has `getDefaultFontScale`, the reader reads it once, rounds it to a 10% step and keeps it in 80–250%;
   - a size saved for the book (`hp:<id>:font-scale`) then wins, including 100%;
   - using the default never writes anything for the book. Only the + and − buttons save a size, as before;
   - a default that throws or isn't a number, an app without the bridge, and a plain browser all open at 100%, as before.
5. **Not changed**:
   - Export and Import: neither carries app settings; the default margin isn't carried either;
   - a book's saved size is still exported and imported with its other preferences.

## JVM tests

`AppSettingsTest` (4 tests) checks `AppSettings.textSize`:
- every step from 80 to 250 stays as it is;
- values in between round to the nearest step (104 → 100, 105 → 110, 126 → 130);
- values outside the range are clamped (0, −40 and 79 → 80; 251 and 1000 → 250);
- each of the slider's 18 positions maps to its step and back.

SharedPreferences can't run in these JVM tests (no Robolectric). The stored value was checked on the phone instead.

## Browser test

`verification/verify-default-text-size.cjs` runs the real reader against a mock `BookshelfNative`.
- **Runs**: in all 3 looks (current, original chrome, original-theme), each in scroll and paged mode.
- **12 cases**:
  - default 130%, 80% and 250%;
  - below and above the range (→ 80%, 250%);
  - off a step (1.26 → 130%);
  - not a number, throwing, an older app without the method, and no native bridge (all → 100%);
  - saved 160% with default 120% (→ 160%);
  - saved 100% with default 150% (→ 100%).
- **Every case checks**:
  - the scale and the page's actual font size;
  - the "N%" readout and which buttons are disabled;
  - that the default was read exactly once and nothing was saved for the book;
  - that the default margin still applies alongside it.
- **The 130% case also checks the sequence**:
  - reopening after the default changes to 110% follows it;
  - − from there saves 100% for the book; + + saves 120%;
  - reopening after the default changes to 90%, then 200%, keeps 120%.

Against the old reader (`TEXT_SIZE_READER` set to `git show HEAD:HP-Library/reader.js`): **162 passed, 150 failed**. The checks that still pass are the ones where the old behaviour was already right: 100% fallbacks, saved sizes winning, and the margin.

## Regression

All 30 `verification/*.cjs` scripts: **3,453 passed, 3 failed.** That's the previous 3,141 plus the 312 new checks. Body width (86), fixed font sizes (78) and system hardening (64) were counted from their own summary lines.

The 3 failures are the known baseline:
- 2 in `verify-local-only-links`: an unactivated script click under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

`verify-app-settings` (the default-margin test, whose mock has no text-size method) passes 102/102.

## Phone verification (Lava LXX522, Android 15)

Installed with `adb install -r` on the one connected device; no backup (test install). Build `64cdd6e08267aa25…`.

Before the check, 12 of the 14 books had a saved size. *Chamber of Secrets* and *Child of Prophecy* had none.

| Step | Result |
|---|---|
| Settings shows the new card under the margin card | "Default text size", readout 100%, slider, 80%/250%, "Reset to 100%" |
| Slide the default to 180% | readout 180%; `default_text_size` = 180 in `app_settings` |
| Open *Chamber of Secrets* (no saved size) | scale 1.8, text visibly larger, Appearance shows **180%**, nothing saved for the book |
| Press − in Appearance | **170%**; the book now saves 1.7 |
| Leave, change the default to 120%, reopen it | still **170%** (Appearance shows 170%) |
| Open *The Fork* (saved 1.3 before this change) | still **130%** |
| Open *Child of Prophecy* (no saved size) | **120%**, the new default; nothing saved for the book |
| Tap "Reset to 100%" | readout and slider back at 100%; 100 saved |

Storage after the check, compared with before:
- the only new size key is *Chamber of Secrets*' 1.7, set on purpose;
- *Child of Prophecy* got its usual first-open entries;
- *Chamber of Secrets* kept its place across both size changes (text offset 12627 → 12603 in the same section).

**A slip during the check:** a back tap missed while the toolbar was hidden. Four scroll swipes meant for the library list moved *The Fork*'s reading place.
- I swiped back: its saved place is again offset 1778 in the same section, the same as before;
- the swipes also added one sample to the reading-speed estimate (336 → 318 wpm, 77 samples).

## Not handled

- **No "Use default" in a book's Appearance menu** (decided: not now). A book resized once keeps its size. Stepping it back to match the default by hand doesn't make it follow later changes.
- **Changing the default while a book is open** takes effect the next time that book is opened, as with the margin.

## Not tested

- On the phone: the original (white and green) look, paged mode, and the 80%/250% ends; the browser test covers them.
- The Settings card in a right-to-left language or with very large system fonts.

Private evidence: `verification/sol-validation/default-text-size-2026-11-27/` (ignored by Git): phone screenshots, storage diff, suite logs.
