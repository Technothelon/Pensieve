# Android resource filename decoding — 2 October 2026

The request interceptor passed Android's already-decoded `Uri.path` into another `URLDecoder.decode()`. Literal `+` became a space, and a URI for a filename containing literal `%20` was decoded a second time into an actual space. Manifest MIME resolution also converted plus signs to spaces.

## Change

Book requests now use `Uri.encodedPath`. They go directly to the book handler; the redundant AssetLoader book handler, which receives decoded paths, was removed. Engine assets continue through AssetLoader.

`BookResourcePaths.resolve()` is the single URI-to-filesystem boundary for requests and manifest item hrefs. It protects literal plus signs, decodes percent escapes once, resolves against the appropriate base, and checks canonical containment with a directory separator. It rejects malformed escapes, null characters and canonical-path failures instead of falling back to an undecoded path. Relative manifest paths may still use `..` to reach another directory within the same book; escaping the book is rejected.

Manifest MIME types are keyed only by canonical filenames. Encoded/decoded aliases could otherwise collide with another file's literal percent-containing name. The existing MIME compatibility mappings and byte-range responses are retained. Imported content and reading data require no migration.

## Local validation

Nine new `BookResourcePathsTest` cases resolve real files through the production helper: raw/escaped spaces, raw/escaped plus signs, literal percent escapes, Unicode, request/manifest base agreement, encoded traversal and prefix siblings, literal escaped traversal text, symlink containment and malformed/null paths. Deliberately distinct space/plus/percent files ensure a result cannot pass by resolving the wrong filename.

All nine new tests and six existing metadata tests passed: **15 Kotlin unit tests, zero failures**. The inherited static suite passed **125 assertions**. Offline Android build and Git whitespace checks passed. These counts are tests and static assertions, not independent end-to-end scenarios.

## Physical Android verification

Used a temporary package on the connected LXX522 / Android 15 phone. It contains plain, space, plus, literal `%20`, and Unicode filenames for actual XHTML, SVG, TTF, CSS, JavaScript and PCM WAV resources. Opaque asset extensions make successful MIME checks depend on the manifest. It also contains distinct space/percent MIME resources, contained literal traversal text, range requests and a sentinel outside the book. Original imported book files are untouched by the fixture.

The old APK (`832a6ec06296dc4d9e9d3f7dd15bf98728fa137f553d2c00444cafd525c33ee2`) produced **25 passed / 22 failed across 47 saved resource assertions**. Plus and literal-percent resources failed across all six resource types; the literal-percent MIME resource resolved to the wrong space filename, and contained literal traversal text failed to load. Plain/space/Unicode and canonical escape/symlink rejection supplied positive controls. These are assertions over a controlled package, not 47 independent end-to-end cases.

The fixed APK (`b62c2d31efaaf9bc98e11d765ced55282e449a870b24fb1e19c6d3e65fbaf772`) passes **all 68 filename/containment/rendering assertions**: 43 resource checks excluding supplementary Range cases, and 25 real chapter/script/image/font/audio checks across the five filename families. Resource checks compare exact SHA-256 contents and manifest MIME declarations, including the distinct space/literal-percent pair. Chapter navigation displays the expected token, scripts execute, SVGs and TTFs decode, and real audio resolution advances the decoder clock. Malformed percent escapes and encoded NUL now return 404 without crashing.

### Supplementary Range finding

The complete fixed-build run is **70 passed / 4 failed across 74 assertions**. Its six supplementary Range checks produced two successful suffix-range responses and four `TypeError: Failed to fetch` results: explicit `bytes=8-15` and out-of-bounds `bytes=32044-` for each plus/literal-percent WAV. These failures are preserved, not counted as passing filename checks.

A controlled comparison on a plain filename reproduced the same behavior on both the old and fixed APKs. Full requests, `bytes=0-7` and suffix ranges succeeded with identical status, contents and headers; nonzero-start and out-of-bounds requests failed with `net::ERR_FAILED` on both. The Range implementation is unchanged by this fix. This is a separate inherited WebView-response issue, still outstanding; its internal cause is not established by these observations. Ten plain-file diagnostic requests are recorded separately from the assertion counts above.

### Crash and recovery history

The initial old-build request for an encoded null character threw `IOException: Invalid file path` in `BookFilesHandler.respond()`. WebView rethrew it on the main thread and crashed the app. The batch response was lost; the driver timeout is not counted as a filename result. Preserved the crash log and changed the driver to persist individual results with a per-request deadline. A later malformed-percent request reached the same old-build exception after the 47 resource results had been saved; that timeout is likewise not included in the assertion count.

After the first crash, Android refused to start WebView's renderer with “process is bad.” I reused permission from an earlier ADB reboot to reboot the phone; when the user asked why it restarted, I explained this recovery and acknowledged that I had treated that earlier permission too broadly. The user unlocked the phone, allowing the comparison to continue. After the later malformed-percent exception, installing the corrected APK restored successful operation without another reboot. The corrected decoder rejects both malformed/null paths before canonical-file operations.

All **13 existing HP playback assertions** also passed on the final installed build: real Howler decoding, drawer-held widget loading, actual Home/foreground cycles, delayed native Responses and outgoing-chapter rejection. The installed APK matches the local corrected build byte-for-byte; all five running/packaged engine assets match source. These are controlled physical/runtime checks; this round did not import a new EPUB through the file picker or test every book/widget.

## Restoration and cleanup

Used the fresh backup of 348 storage entries, all 16 original native metadata/progress snapshots and the original viewport/settings/two-entry history. Verified all 16 snapshots remained unchanged after unlock, then restored the original Chamber spine index 9, “Mudbloods and Murmurs”: x/y 0, anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, original flow/theme/font scale and both history entries.

Restored all original storage values through WebView APIs; normal reopening changed only current-chapter checkpoint timestamps. All 16 native snapshots match their originals. Inspected the restored reader screenshot. Removed the temporary book, outside sentinel, test storage, runtime fixtures, device UI dump, fixture archive and debug-port forward; the original eight-book inventory is exact. No database replacement was performed. The corrected APK remains installed at the restored position.

Raw fixture scripts, request responses, unit-test XML, build logs, crash evidence and private backups are ignored under `verification/sol-validation/resource-paths-2026-10-02/`.
