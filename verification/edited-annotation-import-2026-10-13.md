# Edited annotation exports — 13 October 2026

## Behaviour and purpose

Markdown, Obsidian Markdown and HTML imports now select annotations from the entries that remain in the visible document. Embedded JSON supplies identities, locations and other restoration fields for those entries. It never supplies additional entries that the editor removed. Removing every entry produces a notice and performs no annotation or palette write, and no chapter-matching scan.

Import remains a merge. Removing an entry from an exported document omits it from that import; it does **not** delete an existing annotation in the destination book. Existing conflict choices still default to keeping the destination annotation. Pensieve JSON remains a complete structured backup.

Missing or unrecognized entry identifiers produce a recovery prompt before matching/review. Cancel and Back leave storage untouched. **Review recovered entries** uses only surviving visible passages. A unique normalized quotation in embedded metadata can recover identity and location; ambiguous, changed or metadata-free passages receive no guessed old identity/location and use the existing placement review. Recovery still requires the final Import action. If an editor removes all comments/embedded JSON while retaining the exported entry structure, the visible entries can be reviewed as new annotations.

The parsers recognize the exported heading/quote/colour structure in Markdown and article/blockquote structure in HTML. This is not a general importer for arbitrary rewrites into different document structures. Lithium HTML parsing and the file/schema limits remain unchanged.

## Implementation

`annotation-tools.js` collects visible entries first, then constructs a new selected annotation array. Identifier and optional quotation maps avoid repeated searches through the backup. Blank quote blocks do not revive hidden entries. Recovery is represented by a typed error containing only the selected, validated visible data; the transfer UI can adopt it only after the recovery decision.

`annotation-transfer-ui.js` separates parsing/recovery from matching/review, and returns immediately for empty input. The existing destination merge and conflict handling remain. Both theme copies and Android engine assets are synchronized.

## Desktop and build evidence

| Check | Result | What it checks |
| --- | --- | --- |
| `verify-edited-annotation-import.cjs` | 126 assertions passed | Both themes, all three visible formats; delete either entry/all entries; real browser uploads; saved-range disambiguation; repeat imports; existing destination records; recovery decision/cancellation; fully stripped metadata; unplaced notes; JSON backup |
| Same checks using parser from `5a7ad9f` | 56 expected failures, 34 passes | Reproduces deleted-entry resurrection and silent fallback to the full hidden backup; recovery-only follow-up checks are skipped in this baseline |
| `verify-annotation-data.cjs` | 26 checks passed | Prior validation/normalization plus edited Markdown/Obsidian selection, recovery and ambiguous hidden quotations |
| `verify-annotation-transfer.cjs` | 165 assertions passed | Existing reader/library transfers, both themes and reading modes, notes/underline/colour, placement/conflicts, cancellation and simulated failed native/storage writes |
| Offline Android build / JVM suite | Successful; 50 tests, zero failures/errors | Packages the changed JavaScript; unchanged JVM checks remain passing |
| Packaged asset identity | All 14 assets match source and bundled copies | The APK contains the tested engine; changed alternate-theme modules match |
| Syntax / whitespace | Passed | JavaScript parses and `git diff --check` is clean |

These counts are assertions within controlled workflows, not independent end-to-end scenarios. The new browser workflows run the actual library transfer UI and browser file chooser against a small served book; tests seed destination records explicitly and inspect persisted results.

Re-run from Sol:

```sh
node verification/verify-annotation-data.cjs
node verification/verify-edited-annotation-import.cjs
node verification/verify-annotation-transfer.cjs
bash tools/build-reader.sh --offline testDebugUnitTest
```

Set `SOL_ANNOTATIONS_REF=5a7ad9f` on the edited-import test to reproduce the old parser failures. `SOL_EDITED_OUT` chooses its private output directory.

## Android validation

Installed the final APK in place on the connected Lava LXX522 (Android 15; System WebView 153.0.8010.36). Twenty-eight WebView behaviour assertions passed across Standard Markdown, Obsidian Markdown and HTML: one surviving entry, exact saved-range disambiguation, persisted notes/identity, empty-import no-op, explicit recovery, real Android Back cancellation and unchanged destination notes. Each committed result was read again from a newly opened library transfer activity. Every original WebView value remained unchanged throughout these workflows.

The library three-dot menu opened the actual native activity. Fixture text was delivered through CDP to the same `AnnotationLibrary.receiveImport` entry point used by the native picker, and DOM clicks exercised the review/import buttons. Android Back was sent through ADB. This checks the installed Android parser, review UI, native palette bridge, WebStorage persistence and activity return; it is not a native file-picker end-to-end test. The system picker opened, but selection automation failed while navigating cached folders/duplicate labels and handling touches/directory loading. Native file-provider round-trip coverage remains incomplete for this run. Browser file-chooser uploads passed.

One setup assertion and seven restoration/build assertions also passed, for 36 recorded Android assertions in total. Fresh private backups protected the original library. Restored all 400 original WebView values through storage APIs, verified them after a normal background process kill/cold reopen, and verified all 1,333 original book files (including metadata/progress) by hash. Original native preference values and shelves are restored. Removed the disposable book, nine input files and their dedicated folder; Library shows the nine original books. No force-stop or reboot was used.

Visually inspected the recovery prompt and recovered review on the phone. The installed/local APK SHA-256 matches: `5e3aa5cc7650c32ac7bac35c78a66856db430a9e39824fee81776536af42dc5a`.

Raw logs, fixture files, screenshots, checks, failed harness attempts and the private backup are ignored under `verification/sol-validation/edited-annotation-import-2026-10-13/`. No cloud editor or real user annotation file is used. This task does not change the separate converter or Android Range-response findings.
