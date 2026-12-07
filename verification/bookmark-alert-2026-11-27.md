# Adding or removing a bookmark no longer shows an alert

Date: 27 November 2026. Baseline: `334efee` on local Sol `main`.

## Status

**Passing.** The updated bookmark test passes in both shells and both modes; the old code fails exactly the 8 alert checks. On the phone, real taps showed "Bookmark added"/"Bookmark removed" on the installed build and no alert with this change, while the menu icon still flips between filled and outline. The full suite has only the 3 known baseline failures. Your data was restored.

## Request

> Remove the bookmark added/bookmark removed alert; the symbol in the menu appearing filled or unfilled is enough.

## Change

`reader.js` only, mirrored byte-for-byte to `original-theme/` and the Android engine asset.

`toggleBookmark()` no longer calls `hint("Bookmark added")` or `hint("Bookmark removed")`. Everything else is unchanged:
- the bookmark is still added or removed and saved;
- the Bookmarks drawer still updates;
- the menu still shows the state: a filled icon with "Remove bookmark" at a bookmarked spot, an outline icon with "Add bookmark" elsewhere.

The menu closes when you tap Add or Remove bookmark, as before, so the new icon shows the next time you open it. The `hint()` line is still used for other messages (for example "Destination not found").

## Browser verification

`verification/verify-bookmark-state.cjs` checked that toggling showed "Bookmark added"/"Bookmark removed". It now checks, for adding and for removing from the menu, in both shells and both modes:
- no alert appears;
- the menu shows the filled icon and "Remove bookmark" after adding, and the outline icon and "Add bookmark" after removing;
- the bookmark list changes.

Results:
- **Old code (`SOL_READER_REF=HEAD`): 56 passed, 8 failed.** These are exactly the 8 alert checks: the alert appeared each time, while the icon and label were already right.
- **New code: 64 passed, 0 failed.**

## Regression

All 26 `verification/*.cjs` scripts: **3,019 passed, 3 failed.** The 3 failures are the known baseline ones, unrelated to bookmarks:
- 2 in `verify-local-only-links`: an unactivated script click, under the desktop window policy;
- 1 in `verify-muse-fixes`: the enhanced-edition styling assertion.

`git diff --check` is clean.

## Phone verification (Lava LXX522, Android 15)

**Procedure.**
- Exactly one device was connected.
- Backups first: a native tar of `files/`, `shared_prefs/` and WebView Local Storage (`phone-backup/app-data.tar`), taken with the app at Home. Then a storage snapshot (539 entries), taken just after opening *Engineering a Nation*.
- Installed with `adb install -r` only. No uninstall, data clear, reboot or force-stop was used.
- Same book and page both times (*Engineering a Nation*, chapter 5, top of the page), with no bookmark there beforehand.
- Taps were real screen taps (`adb shell input tap`) on the ⋮ button and the menu item. The alert line was watched for 1.8 seconds after each tap; it shows for 1.6 seconds.

| Step | Installed build (`11825731…`) | This change (`ddbdad53…`) |
| --- | --- | --- |
| Tap Add bookmark | alert "Bookmark added"; 1 bookmark | **no alert**; 1 bookmark |
| Reopen menu | filled icon, "Remove bookmark" | filled icon, "Remove bookmark" |
| Tap Remove bookmark | alert "Bookmark removed"; 0 bookmarks | **no alert**; 0 bookmarks |
| Reopen menu | outline icon, "Add bookmark" | outline icon, "Add bookmark" |

Screenshots in `phone/`:
- `before-2-after-add.png` shows the "Bookmark added" pill above the bottom bar; `after-2-after-add.png` shows the same screen without it.
- `after-3-menu-filled.png` and `after-5-menu-outline.png` show the two icon states.
- The results are in `before.json` and `after.json`.

## Restoration

- **WebView storage:** every entry was set back to the snapshot (539 entries, 0 different). That removed the test bookmark key and reset the page's position timestamp.
  - Leaving the reader then saved the same place again (chapter 5, top of the page) with fresh timestamps, as every close does. Storage can't be read from the native Library screen, so this last step wasn't measured.
- **Native files:** only `book_recency.xml` had changed (*Engineering a Nation*'s last-opened time). With the app closed (closed by reinstalling the same APK with `install -r`), it was written back from the backup through `run-as`. All 34 progress, meta, shelves and preference files are byte-identical to the backup, with owner and permissions unchanged.
- **Left behind:** the app is closed, and this change's build (`ddbdad53…`) is installed. All adb forwards were removed.

## Not tested

- Paged mode and the original-theme interface were not tested on the phone. The browser test covers both.

Nothing else needed checking. The ⋮ menu item is the only caller of `toggleBookmark()`. Deleting a bookmark from the Bookmarks drawer never showed an alert, and it is unchanged.

Private evidence and backups: `verification/sol-validation/bookmark-alert-2026-11-27/` (ignored by Git).
