# Legacy highlight underline toggle — 14 October 2026

Older saved annotations can lack `style`. The toolbar previously fell back to the remembered style for both its pressed state and click handler. With remembered underline, a painted highlight appeared enabled and the first click saved `highlight` again.

Added `toolbarAnnotationStyle(annotation)` in `reader.js`. An existing annotation uses its own style, defaulting to `highlight`; a new selection uses its pending style or the remembered preference. Both the displayed state and underline click handler use this rule. Opening an older highlight does not rewrite it; the first actual toggle saves `underline`, preserving identity, note, colour and range. Both theme copies and Android assets match.

Validation:

- **32 new browser assertions passed** across both themes and scroll/paged modes. Tests reload an actual style-less saved record with remembered underline, tap its rendered span, click the toolbar, inspect persisted fields and painted spans, then exercise new selections and explicit styles against conflicting remembered preferences.
- **165 existing annotation-transfer assertions passed**, for 197 total in the extended suite. **80 existing selection-toolbar assertions passed** separately.
- The same suite using `bc401a2`'s reader reproduced **12 expected failures** (legacy displayed state, first click and subsequent toggle in all four configurations), with 185 passes. New-selection cases reset their preference so legacy failures do not contaminate the existing checks; the first baseline attempt's cascading failures remain in raw logs.
- Offline Android build succeeded. All 14 APK engine assets match source/bundled copies, the alternate reader script matches, and syntax/whitespace checks passed. No Kotlin code changed; JVM tests were not rerun for this JavaScript-only fix.
- **10 Android behaviour assertions passed** on Lava LXX522, Android 15, active System WebView **154.0.8037.107**. The actual installed reader loaded one disposable style-less annotation. Existing passage activation and new ranges were supplied through DOM/Selection APIs; underline buttons were tapped physically through ADB. Checked first/second taps, note/colour/identity/offset preservation, new-selection inheritance, conflicting explicit style and paged mode. Records and painted styles were inspected through CDP. This is integrated WebView/toolbar testing, not ten independent end-to-end scenarios.

Installed APK SHA-256: `af5eb3a236b6280260b7dc5a96dc2425e786d38610683439259da0f3c2fdd2b7`.

Fresh backups protected original data. Seven final restoration/build checks passed: all **409** original WebView values survive cold reopening, all **1,333** original book files retain exact hashes, and Pensieve preferences/recency/shelves remain unchanged. Removed the disposable book, left Library with the nine original books and the final APK installed, and removed the debug forwarding. No force-stop or reboot was used.

An initial restoration assertion requiring WebView-owned preferences to stay immutable failed. Inspection confirmed WebView updated its cached version from `801003603` to `803710703` and refreshed its visited-date/cache fields on startup. The corrected check covers Pensieve-owned preferences and shelves; engine housekeeping is recorded separately rather than forced back to an obsolete cache. The failed assertion and correction remain in private logs.

Re-run desktop checks from Sol:

```sh
node verification/verify-annotation-transfer.cjs
node verification/verify-selection-toolbar.cjs
bash tools/build-reader.sh --offline
```

Set `SOL_READER_REF=bc401a2` on the transfer test for the baseline; `SOL_SELECTION_OUT` chooses the output directory. Private logs, screenshots, fixture helpers, hashes and backups are ignored under `verification/sol-validation/legacy-underline-2026-10-14/`. This fix does not change the separate converter or Android Range-response findings.
