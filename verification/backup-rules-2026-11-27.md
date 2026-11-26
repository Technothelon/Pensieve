# Backups leave out the imported books, so highlights and notes fit

Date: 27 November 2026. Baseline: `b1e30ab` on local Sol `main`. Step 1 of the backups and Export/Import Data plan.

## Status

**Passing.** New `BackupRulesTest` passes 4/4, and all 160 JVM tests pass. On the phone, with Android's local test transport:
- the installed build's backup was **rejected: "Size quota exceeded"** (286 MB measured);
- with this change the backup **succeeds at about 294 KB**, containing the WebView storage, shelves and preferences and no books.

The phone's backup settings were put back exactly as found.

## Problem

The app had `android:allowBackup="true"` and no rules, so Auto Backup tried to save all its data: 276 MB of imported books, 127 KB of WebView storage and 24 KB of preferences. The WebView storage holds every highlight, note, bookmark, reading position and per-book setting. Auto Backup's cloud limit is 25 MB per app, and an app over it is skipped entirely. So the small data that can't be recreated was never backed up.

## Change

- **`res/xml/backup_rules.xml`** (Android 11 and lower, `android:fullBackupContent`) excludes `files/books/` only.
- **`res/xml/data_extraction_rules.xml`** (Android 12 and later, `android:dataExtractionRules`) excludes `files/books/` from cloud backup only. It has no device-transfer section, so a phone-to-phone transfer, which has no size limit, still moves everything, books included.
- **The manifest** references both files.

Everything else stays in the backup: WebView storage, `shelves.json`, `removed-books.json` when present, and shared preferences (recency, app settings, colours, Library view).

**After a restore to a new phone:**
- The Library is empty, because books aren't in the backup.
- Re-importing your EPUBs gives each book the same id, since ids come from titles, so its highlights, notes, bookmarks, place and shelf memberships come back with it.
- Library-card progress (`progress.json`, kept inside each book folder) is rebuilt the next time the book is opened.
- If a book removal was still pending at backup time, the restored list deletes that book's data on first open, as it would have on the old phone.

## Tests

New `BackupRulesTest` (4 tests). It reads the source files and checks that:
- the legacy rules exclude exactly `file`/`books/`;
- cloud backup excludes exactly `file`/`books/`, with no device-transfer section;
- `books` is the folder the Library uses (`File(context.filesDir, "books")` in `BookRepository.kt`);
- the manifest has `allowBackup="true"` and both rule references.

Results: **4/4; all 160 JVM tests pass.** The offline build succeeds. `aapt2` shows both attributes in the built APK's manifest and the compiled rule (`exclude domain="file" path="books/"`). `git diff --check` is clean.

Android lint could not run offline: `generateDebugAndroidTestLintModel` fails with a Gradle error before linting. The web suites were not rerun, since no engine file changed.

## Phone verification (Lava LXX522, Android 15)

**The phone's own backup state, before anything changed:**
- Backup Manager **disabled** (`backup_enabled=0`);
- transport `com.google.android.gms/.backup.BackupTransportService`.

The phone was not backing up app data to Google at all. These rules only help on a phone where Google backup is on.

**Procedure, with your OK:**
1. Selected Android's built-in local test transport, which keeps data on the phone and enforces the same 25 MB full-backup limit, and turned backup on.
2. Ran `bmgr backupnow com.bookshelf.reader.parity` on the installed build, then installed this build with `adb install -r` and ran it again.
3. Wiped the test transport's copy of the app's data, turned backup off and selected Google's transport again.

| | Installed build (`151ca352…`) | This change (`1c066526…`) |
| --- | --- | --- |
| Result | **Size quota exceeded** (`PFTBT: Transport quota exceeded`, error −1005) | **Success** |
| Measured | 2,193 files, 2,115 of them under `files/books`; 286,308,352 bytes | 155 entries, none under `files/books`; 294,400 bytes sent |
| WebView storage (`app_webview/Default/Local Storage/leveldb`) | measured, but never sent | included |
| `shelves.json`, shared preferences | measured, but never sent | included |

**Restored afterwards:**
- `bmgr enabled` is "currently disabled", `backup_enabled=0`, and `backup_transport` is Google's again, identical to before;
- the local test transport's copies (the app and `@pm@` metadata) were wiped;
- the app is closed (the backup run ended its process), with this build installed. Nothing was sent off the phone.

Evidence in `phone/`:
- `settings-before.txt`, `settings-after.txt`;
- `backup-1-current-build.txt`, `backup-2-new-build.txt`;
- the logcat extracts and the measured-file lists (`backup-*-measured.txt`).

## Not tested

- A restore. It would have meant restoring onto the installed app, which replaces its data.
- Device-to-device transfer, which needs a second phone.
- Android 11 and lower, where `backup_rules.xml` applies. Its content is the same as the cloud rule and is checked by the JVM test.

Private evidence: `verification/sol-validation/backup-rules-2026-11-27/` (ignored by Git).
