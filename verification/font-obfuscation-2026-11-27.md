# Books with scrambled embedded fonts now show their own typeface

Date: 27 November 2026. Baseline: `3c8b6b2` on local Sol `main`, plus the uncommitted body-width change (separate files).

## Status

**Passing.** The new JVM tests pass (11/11, and 133/133 overall). On the phone, *Morning Star*'s four FreeSerif fonts failed to load on the installed build and load with this change. *The Fork*'s Shift fonts load, and *Sorcerer's Stone*'s fonts, which are listed as scrambled but are not, still load. Your data was restored.

## Problem

Publishers scramble embedded fonts so they can't simply be copied out of the book. The scrambled files are listed in `META-INF/encryption.xml`; readers unscramble the first bytes with a key made from the book's identifier.

Pensieve served font files as stored, so Chromium rejected them (`NetworkError`) and fell back to a system font:
- *Morning Star* sets FreeFontSerif on every paragraph, and showed the phone's generic serif instead;
- *The Fork, the Witch, and the Worm* uses Shift Light on its last page ("next reads").

Two methods are in use:

| Method | Algorithm URI | Bytes | Key |
| --- | --- | --- | --- |
| IDPF | `http://www.idpf.org/2008/embedding` | first 1040 | SHA-1 of the package's unique identifier, whitespace removed |
| Adobe | `http://ns.adobe.com/pdf/enc#RC` | first 1024 | the 16 bytes of the book's UUID |

Two traps, both found in books on the phone:
- *Sorcerer's Stone*'s `encryption.xml` lists 5 fonts (IDPF) that were never scrambled; they already start with a font signature. Unscrambling them would break them.
- *The Fork*'s unique identifier is a number (`3925731485`). Its Adobe key is its second identifier, a `urn:uuid`, and the OPF also has a bare calibre UUID that is not the key.

## Change

Native only (`bookshelf-app`):
- **New `FontObfuscation.kt`.**
  - `plan()` reads `encryption.xml`, keeps only the two obfuscation methods, resolves each `CipherReference` through `BookResourcePaths`, so paths outside the book are refused, and works out the candidate keys from the OPF. For Adobe the candidates are `urn:uuid` identifiers (the unique one first), then bare UUIDs.
  - `open()` reads the font's first bytes. It changes nothing if they are already a font signature (TrueType, `OTTO`, `true`, `ttcf`, `wOFF`, `wOF2`). Otherwise it tries each key and accepts the first that produces a signature; if none does, it serves the file as stored.
  - The returned stream reads the file itself and patches only the first bytes. That keeps `available()` and `skip()` behaving like a file stream, because WebView sizes responses with `available()` and applies ranges by skipping.
- **`ReaderActivity.kt` (+9 lines).** `loadManifestMimes()` also builds the plan from the OPF it already parses, and `respond()` serves listed fonts through `FontObfuscation.open()`, with the same length and headers.

Nothing on disk changes. Books already in the library are fixed without re-importing.

## JVM tests

New `FontObfuscationTest` (11 tests), on fixture books written to a temporary folder:
- Adobe with a UUID unique identifier (Morning Star's layout);
- Adobe where the unique identifier is a number and a bare UUID comes first (The Fork's layout), and where the bare UUID is the real key;
- IDPF with whitespace inside the identifier;
- listed fonts that are already plain, TrueType and CFF (Stone's case), served unchanged;
- a font that no key turns into a font, served unchanged;
- a font shorter than the scrambled length;
- the stream's `available()` equals the file size, and ranges via `ByteRanges.prefix` plus skipping return the right bytes (start, inside, across and after the scrambled region), as do single-byte reads;
- only the two obfuscation methods are planned, `../` paths are refused, percent-encoded names resolve;
- a book without `encryption.xml`, and the font signatures.

Results: **11/11; all 133 JVM tests pass.** The offline build succeeds. `git diff --check` is clean.

The web suites were not rerun: no engine file changed, and they serve the engine from their own test servers, so they never exercise this code.

## Phone verification (Lava LXX522, Android 15)

**Procedure.**
- Exactly one device was connected.
- Backups first: native tar of `files/`, `shared_prefs/` and WebView Local Storage (`phone-backup/app-data.tar` plus its SHA-256), plus a storage snapshot taken just after opening the first book.
- The bug was **confirmed on the installed build before the change**.
- Then installed with `adb install -r` only (`11825731…`). Its engine files are identical to the installed build's; only the native code differs.
- No uninstall, data clear, reboot or force-stop was used.

| Book (page) | Installed build | This change |
| --- | --- | --- |
| *Morning Star* (Chapter 8: Home), 4 FreeFontSerif faces | all `error`; paragraphs fall back to the generic serif | all `loaded`; `document.fonts.check` true |
| *The Fork* (last page), 2 Shift Light faces | not measured on the phone (the audit saw `NetworkError` in Chromium) | both `loaded` |
| *Sorcerer's Stone* (chapter 18), 5 listed-but-plain fonts | (plain; loaded in the audit) | all 5 `loaded` |

Screenshots: `phone/01-morning-star-before.png`, `phone/02-morning-star-after.png`. Same page, same opening line; the book's narrower FreeSerif reflows the text. Also `phone/03-fork-shift-after.png` and `phone/05-stone-ch18-after.png`.

## Restoration

- **WebView storage**: every entry was set back to the snapshot (528 entries, 0 different). That covers *Morning Star*'s position keys, which the reader re-captured under the new font, and *The Fork*'s keys for the page it visited.
- **Native files**: opening the books rewrote *Morning Star*'s and *Stone*'s `progress.json` and added *The Fork* to `book_recency.xml`. With the app closed (closed by reinstalling the same APK with `install -r`), all three were written back from the backup through `run-as`. All 34 progress, meta, shelves and preference files are byte-identical to the backup, with owners and permissions unchanged.
- **Left behind**: the app is closed, as found; the fixed build is installed. All adb forwards were removed.

## Noticed, not changed

*Sorcerer's Stone*'s Library card says chapter 3 ("The Boy Who Lived"), but the reader's saved chapter is 20 ("Read On…"), set on 30 September. Every storage snapshot since 26 November has it, so it predates this work. Opening the book lands on chapter 20.

## Not handled

- Fonts that are compressed as well as obfuscated (an `encryption.xml` `Compression` property). These are rare; they would fail the signature check and be served as stored, as before.
- Real DRM encryption. It is ignored, as before.

## Not tested

- The original-theme shell on the phone (no engine change).
- Paged mode (serving is the same in both modes).

Private evidence and backups: `verification/sol-validation/font-obfuscation-2026-11-27/` (ignored by Git).
