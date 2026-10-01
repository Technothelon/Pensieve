# Android resource filename decoding — 2 October 2026

The request interceptor passed Android's already-decoded `Uri.path` into another `URLDecoder.decode()`. Literal `+` became a space, and a URI for a filename containing literal `%20` was decoded a second time into an actual space. Manifest MIME resolution also converted plus signs to spaces.

## Change

Book requests now use `Uri.encodedPath`. They go directly to the book handler; the redundant AssetLoader book handler, which receives decoded paths, was removed. Engine assets continue through AssetLoader.

`BookResourcePaths.resolve()` is the single URI-to-filesystem boundary for requests and manifest item hrefs. It protects literal plus signs, decodes percent escapes once, resolves against the appropriate base, and checks canonical containment with a directory separator. It rejects malformed escapes, null characters and canonical-path failures instead of falling back to an undecoded path. Relative manifest paths may still use `..` to reach another directory within the same book; escaping the book is rejected.

Manifest MIME types are keyed only by canonical filenames. Encoded/decoded aliases could otherwise collide with another file's literal percent-containing name. The existing MIME compatibility mappings and byte-range responses are retained. Imported content and reading data require no migration.

## Local validation

Nine new `BookResourcePathsTest` cases resolve real files through the production helper: raw/escaped spaces, raw/escaped plus signs, literal percent escapes, Unicode, request/manifest base agreement, encoded traversal and prefix siblings, literal escaped traversal text, symlink containment and malformed/null paths. Deliberately distinct space/plus/percent files ensure a result cannot pass by resolving the wrong filename.

All nine new tests and six existing metadata tests passed: **15 Kotlin unit tests, zero failures**. The inherited static suite passed **125 assertions**. Offline Android build and Git whitespace checks passed. These counts are tests and static assertions, not independent end-to-end scenarios.

## Phone verification

Physical verification is in progress. A temporary package on the connected phone contains plain, space, plus, literal `%20`, and Unicode filenames for actual XHTML, SVG, TTF, CSS, JavaScript and PCM WAV resources. Opaque asset extensions make successful MIME checks depend on the manifest. It also contains distinct space/percent MIME resources, contained literal traversal text, range requests and a sentinel outside the book for containment checks. Existing imported books are untouched.

An initial old-build run exposed a separate consequence at the same boundary: requesting an encoded null character threw `IOException: Invalid file path` in `BookFilesHandler.respond()`, which WebView rethrew on the main thread and crashed the app. The batch response was lost; its driver timeout is not counted as a filename test result. Preserved the crash log, changed the driver to save one result at a time with a per-request deadline, and excluded that already-reproduced crash from the remaining old-build run. The corrected build must return 404 for the same request.

Android subsequently refused to start the renderer with “process is bad.” Used the user's previously authorized ADB reboot to clear this OS state. Phone checks and exact reading-state restoration remain pending after unlock.

Raw fixture scripts, request responses, unit-test XML, build logs, crash evidence and private backups are ignored under `verification/sol-validation/resource-paths-2026-10-02/`.
