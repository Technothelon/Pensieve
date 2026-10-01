# Atomic book metadata updates — 2 October 2026

Cover repair and cover-path normalization directly overwrote existing `meta.json`, while revision migration used a separate atomic writer. An interrupted cover write could truncate metadata and make the repository omit the book. Separate read/modify/write operations could also overwrite a concurrent metadata change.

## Change

`BookMetadata` now owns updates to existing book metadata. One shared in-process lock covers reading the latest JSON, applying a field-level edit, writing and syncing a sibling staging file, and replacing the original with a same-directory rename. Reads and stale-stage cleanup use the same lock, so cleanup cannot remove another active writer's staging file. Unchanged updates skip writing.

Cover repair and path normalization make one cover-only edit through this writer. Revision stamping uses it too. Unrelated and unknown fields, including the content revision, survive either operation. If persistence fails, the original metadata stays intact and the discovered cover remains usable in the current library scan.

`ensureRevision()` initializes an absent revision inside the same serialized operation. Concurrent reader opens adopt one persisted ID rather than minting and overwriting separate revisions. A failed write exposes no newly minted revision to reader caches; a later open retries. Existing revisions require no rewrite.

The Android importer's initial metadata creation inside its unpublished import directory is unchanged. The shared writer handles existing metadata updates; shelf and reading-progress storage are outside this change.

## Local validation

Before switching the repository to the shared writer, the four new repository tests produced **two passed / two failed**. The failing cases created an actual nonempty sibling staging directory: direct cover repair/normalization ignored that barrier and changed the original metadata. This establishes the bypass, rather than reproducing a random interrupted truncation.

The final run passes **34 Kotlin unit tests, zero failures**:

- Four repository cases verify repair, normalization, preservation of unrelated fields/revision, and book visibility when actual staging fails.
- Twelve shared-writer cases check partial-write exceptions, failed/throwing replacement, interrupted callers, no-op and malformed inputs, serialized cover/revision/cleanup activity, and 24 interleaved field/revision callers. All field changes survive and exactly one revision is initialized.
- Three of those shared-writer cases launch real child JVMs and halt during partial staging, immediately before rename, and immediately after rename. The writer's cleanup cannot run. Reopening sees the unchanged original or complete replacement, removes stale staging, and still lists the book.
- Nine revision tests include initialization once, failure without exposing an unpersisted ID, and no rewrite of an existing revision. Nine resource-path tests remain green.

Nineteen unit tests are new; fifteen existed previously. Failure injection targets production I/O stages, and process-stop tests use actual filesystem writes and abrupt child-process exits. They do not simulate phone power loss or prove directory-entry durability across power loss. Serialization is within the app process.

The inherited source-check suite initially reported **123 passed / two failed** because it still searched for sync/rename code inside `BookMetaRevision` and the old ReaderActivity mint/stamp expression. Updated those two checks to follow the shared writer and `ensureRevision()` failure boundary. It now reports **125 passed / zero failed**. These source checks supplement the behavioral tests; they are not end-to-end tests.

Offline Android compilation/build and Git whitespace checks passed. No reader JavaScript or converter code changed.

## Physical Android verification

Installed the final build on the connected LXX522 / Android 15 phone. The installed APK matches the local APK byte-for-byte, SHA-256 `fbff745aafc6a4cf0b9158e89971c08d701b257b1898f03d0eb3701f23902320`. All five packaged and running engine assets match their Android source; the three shared scripts match both desktop shells.

Staged three isolated temporary prepared packages in app-private storage with valid raster covers, chapters and unknown nested metadata. Real native library scans and native book-opening taps exercised missing-cover repair, cover-path normalization, revision initialization/reopening, and a nonempty staging-directory failure. Removing that barrier allowed the next scan/open to retry successfully.

All **17 device assertions passed**: cover edits preserve existing revision/unknown fields; failed persistence leaves exact original bytes and a listed/readable book; failed migration exposes an empty revision; successful retry persists and adopts one stable revision; successful updates leave no staging files. These are assertions across three controlled packages, not 17 independent end-to-end scenarios. Abrupt process interruption was tested in child JVMs, not by crashing or rebooting the phone.

## Restoration and cleanup

Fresh backup captured 348 original storage entries, all 16 native metadata/progress snapshots and the original live reader position/settings/two-entry history. Restored Chamber spine index 9, “Mudbloods and Murmurs”: x/y 0, anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, original flow/theme/font scale and both navigation-history entries.

Restored all original storage values through WebView APIs and reloaded to verify persistence. Only normal current-chapter checkpoint timestamps changed after reopening; all 16 native snapshots match their originals. Inspected the restored reader screenshot. Removed all three test books, the fixture archive, UI dump and debug forward; verified the exact original eight-book inventory. No database replacement or reboot was used. The updated APK remains installed at the original reading position.

The initial restoration driver could not find Chamber because the shelf was still scrolled down; resetting the shelf position and retrying succeeded. That driver failure is preserved and is not counted as a production assertion failure.

## Unresolved issues outside this fix

The converter issues remain unchanged and unresolved:

- `tools/prepare_book.py` deletes an existing output before validating the replacement.
- TOC styling is appended to a linked stylesheet without scoping it to the TOC, which can affect other pages sharing that stylesheet.
- Resource validation checks ZIP/OPF structure and spine targets rather than validating all resources with consistent path decoding and containment.

These were only inspected in this task. This metadata fix does not resolve them or mark them complete. The separate inherited WebView Range-response failure recorded in `resource-paths-2026-10-02.md` also remains outstanding.

Raw tests, child-process results, build/source-check logs, fixture scripts, device results and private backups remain ignored under `verification/sol-validation/atomic-metadata-2026-10-02/`.
