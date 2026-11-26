# Text size follows A−/A+ in books with fixed font sizes (Zones of Thought)

Date: 26 November 2026. Baseline: `b69585c` on local Sol `main`.

## Status

**Passing.** Every new browser check passes; the old engine fails 46 of them. All 24 existing scripts show only the three known baseline failures. On the phone, *Zones of Thought* now changes size with every press, and looks the same at 100% as before. Your data and reading position were restored.

## Problem

In *Zones of Thought trilogy*, A−/A+ changed the percentage shown but not the text. Font, margins, line spacing and theme all worked.

`applyFontScale()` scales text by setting the chapter's root size: `html{font-size:(100 × scale)% !important}`. Text sized in relative units (`em`, `%`, `rem`) follows the root. The book's stylesheet instead sets:

```css
body { font-size: small; ... }   /* OEBPS/Styles/stylesheet.css */
p.CopyrightC, p.CopyrightL { font-size: x-small; }
```

`small` is an absolute keyword. Browsers resolve it against the browser's default size, never against the root, so the whole book stayed at "small" whatever the scale. Every other size in the book is relative to `body`, so nothing moved. The same applies to `px`, `pt` and the other absolute lengths.

Font family, line spacing and alignment worked because the reader sets them with `body, body * { … !important }`, which overrides the book directly.

## Change

`reader.js` only, mirrored byte-for-byte to `original-theme/` and the Android engine asset (+38 lines each).

New `rescaleFixedFontSizes(doc)` runs in `enhanceChapter()`, just before `applyFontScale()`. It rewrites fixed `font-size` values to the `rem` of the same size at 100%:

| Authored | Becomes | Why that value |
| --- | --- | --- |
| `xx-small` … `xxx-large` | `0.5625rem` … `3rem` | Chromium's keyword table, relative to `medium` |
| `px`, `pt`, `pc`, `in`, `cm`, `mm`, `Q` | `rem` at 16px = 1rem | CSS absolute-length ratios |

- **Where it applies.** It covers the chapter's own stylesheets (linked, `@import`ed, embedded `<style>`), rules nested in `@media`, `@supports` and CSS nesting, the `font` shorthand, and inline `style=""`. It keeps `!important`.
- **What it leaves alone.**
  - the reader's own `hp-` styles;
  - anything inside `data-reader-ignore` (widget controls);
  - relative values (`em`, `%`, `rem`, `smaller`, `larger`).
- **No change to the files.** Only the open chapter's in-memory CSSOM changes; the book files on the phone are untouched.
- **Re-parsed chapters.** A malformed chapter that the reader re-parses as HTML gets its stylesheets after the swap, so those are rewritten when they finish loading.

At 100% the root is the browser default and `medium` is that same default, so every rewritten size renders exactly as authored. Above or below 100% it now scales with everything else.

## Browser verification

New `verification/verify-fixed-font-sizes.cjs` runs the real reader in both shells, on an original two-chapter fixture book:
- a body set to `small`;
- `px`, `pt`, the `font` shorthand, `!important`, `@media`, `@import`, an embedded `<style>`, inline `style`;
- a relative `1.5em` that inherits from a fixed parent;
- a reader-owned `data-reader-ignore` element with an inline 20px size;
- chapter 1 is malformed XHTML, which forces the re-parse path.

Checks:
- at 100%, every element renders at its authored size (±0.05px);
- at 150% and 80%, every element's size changes by exactly the scale (±1%);
- text reflows (paragraph height grows and shrinks);
- the reader-owned 20px stays 20px at every scale;
- the re-parsed chapter keeps its sizes at 100% and follows the scale;
- no page errors.

Results:
- **Old engine (`SOL_READER_REF=HEAD`): 32 passed, 46 failed.** Every "follows the font scale", "reflows" and "re-parsed chapter follows" check fails; the 100% and reader-owned checks pass.
- **New engine: 78 passed, 0 failed.**

The real book, served locally in the same headless Chromium, renders body text at 13px at 100% in both engines. At 150% the old engine stays at 13px and the new one gives 19.5px.

Regression:
- all 24 existing scripts: **2,855 passed, 3 failed**, the unchanged baseline (two headless unactivated-popup checks in `verify-local-only-links`, the enhanced-edition source assertion in `verify-muse-fixes`);
- the offline build succeeds; JVM tests are up to date (no native code changed);
- the three `reader.js` copies are byte-identical (`89a24ba8…`), and `git diff --check` is clean.

**Library scan.** Only two of the books on the phone use fixed sizes that this changes:
- *Zones of Thought* (`small`, `x-small`);
- *Wurts, Wars of Light and Shadow 01*: `.section` headings set to `large`.

Both look the same at 100% and now scale. Harry Potter's fixed sizes are inside widget bundles, which run in their own iframes and are not rewritten, *The Dragonbone Chair*'s are commented out, and the others use relative units.

## Phone verification (Lava LXX522, Android 15)

**Procedure.**
- Exactly one device was connected.
- Backups, taken before installing: native tar of `files/`, `shared_prefs/` and WebView Local Storage (`phone-backup/app-data.tar` plus its SHA-256).
- Installed with `adb install -r` only. The installed APK matches the build (`8e5e888a…7463`), and its engine `reader.js` matches the source (`89a24ba8…`).
- No uninstall, data clear, reboot or force-stop was used.
- Right after installing, all progress, meta and shelves files and all preferences were identical to the backup.

**This phone's WebView** uses an 18.4px default (Android text size), not 16px. Measured on the phone, the keywords keep exactly the ratios the fix uses (`small` = 0.8125 × `medium` = 14.95px), so the rewritten sizes match the old ones at 100%.

**Zones of Thought** (chapter "TWENTY-SEVEN"; your saved size was 130%, set while A+ had no effect):

| Step | Text size | Paragraph height |
| --- | --- | --- |
| Opened (130%) | 19.435px | 204px |
| Physical + → 140% | 20.93px | 251px |
| Physical − twice → 120% | 17.94px | 188px |
| Physical + → back to 130% | 19.435px | 204px |

Each value is 14.95px × the scale: at 100% it is exactly the size the book had before.

## Restoration

- **Text size**: back at your 130%.
- **Position**: restored through the reader's own anchor restore to chapter 14, scrollY 163628.8125, text offset 202622.
  - The stored anchor before opening was offset 202635.
  - On opening, the reader re-captured it as 202622, because the text is now larger and lines break differently.
  - Restoring either offset lands on the same scroll position and the same line.
- **Reading speed**: unchanged, `{"wpm":386,"samples":72}`, the same as the backup's last write.
- **Native files**: opening the book rewrote Zones' `progress.json` (`frac` 0.55872 → 0.55759, because the layout changed size).
  - It was written back from the backup through `run-as`; its bytes match the backup, and its owner and permissions are unchanged.
  - The other 28 progress, meta and shelves files were never changed.
- **`book_recency.xml`**: differs only in Zones' open timestamp. Zones was already the most recent book, so the order is unchanged. It is a live SharedPreferences file and was not overwritten.
- **`WebViewChromiumPrefs.xml`**: WebView's own flag cache changed; it holds no app data.
- **Left behind**: Pensieve is in the background (Home) on Zones at your position. All adb forwards were removed.

## Not handled

- Legacy `<font size="…">` tags.
- Font sizes written with `calc()` or `var()`.
- Chromium resolves keywords on generic `monospace` text against 13px instead of 16px. Such text would render about 23% larger at 100% than before.

None of the books on the phone uses these.

## Not tested

- The original-theme shell on the phone (both shells are browser-verified).
- The Wurts headings on the phone (covered by the browser keyword checks).

Private evidence and backups: `verification/sol-validation/fixed-font-sizes-2026-11-26/` (ignored by Git).
