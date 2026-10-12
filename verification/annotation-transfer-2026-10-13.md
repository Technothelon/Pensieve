# Annotation import/export, underlines and colours — 13 October 2026

## Behaviour

Book navigation now has Import annotations and Export annotations actions. Exports cover the current book, including unplaced annotations:

- Standard Markdown: quoted passages, chapter labels, notes, colour names/hex values and style labels.
- Obsidian Markdown: coloured callout identifiers, with a separately exportable colour stylesheet to enable in the vault.
- HTML: visible coloured highlights/underlines and plain-text notes, safely escaped.
- Pensieve JSON: versioned annotation IDs/source IDs, quotes, notes, RGB colours, styles and passage locations.

Owned Markdown and HTML also contain restoration metadata. Visible note/quote edits can be imported when Pensieve's record markers remain. Arbitrary unmarked Markdown/HTML from other applications is not parsed as annotations; Lithium HTML has its own adapter. External applications that discard these markers require the JSON backup for precise restoration. No Notion, Obsidian or AppFlowy account/workspace was accessed.

Lithium HTML is parsed as data using the structure verified in the local decompiled exporter, including notes outside the annotation div and its malformed heading end tag. All its annotations become plain highlights, as requested. Matching normalizes whitespace, soft hyphens and smart quotation marks and searches the destination book, allowing unchanged quotations to move between editions. Unique matches are ready to attach; repeated passages require review. Missing/ambiguous annotations can remain unplaced, retaining their notes, and can be attached to a later selection with a cancellable banner. Verified saved positions disambiguate owned backups; paragraph-relative legacy positions are converted when verified. Changed wording is not guessed with fuzzy matching. The preview identifies the destination book and permits skipping records. Existing-ID conflicts offer Keep existing, Use imported, or Keep both; the default preserves the existing record. Repeat imports retain source identity to avoid duplicates.

The selection toolbar has an underline toggle. Colours and style changes preserve the current annotation and selection. Underlines persist through reload/import/export. The toolbar remains shadow-free.

Settings has annotation-colour management. It uses the six Lithium FREE_COLORS RGB values, plus the existing Pink choice as an extra; the preset chooser also offers Lithium's additional colours. Users can add named custom hex colours and edit an existing entry to recolour its annotations across books. Stable IDs preserve notes and passage locations. Highlight fills use 30% opacity; underlines use the base RGB colour. Removing an entry requires a replacement or confirmed deletion of all its highlights, underlines and attached notes across books. Replacement rules flatten when a replacement is later removed. At least one colour remains; there is a 64-colour limit.

Native Settings applies replacement/deletion rules to the reader's private WebView storage through a small same-origin storage page. Failed/malformed books retain their original saved data while other books are updated, and rules are retried on reader startup. App-wide swaps/removals remain native Settings operations; the import bridge only appends missing colour definitions under a shared lock. An unused imported colour can remain if native palette persistence succeeds but the annotation write fails; retry fetches and reuses that definition rather than stranding the import.

Android import/export uses the system document picker and UTF-8 files, with an 8 MB file limit and a 10,000-annotation limit. Export staging survives activity recreation after the picker opens. Import changes are persisted before in-memory adoption; failed writes retain existing records. Matching yields, pauses with native app visibility, supports cancellation, caps candidate storage, and pages review rows in groups of 25. Original EPUBs and extracted book resources are not modified.

## Validation and limits

- `verify-annotation-transfer.cjs`: 127 passing assertions. Actual reader documents in both shells and scroll/paged modes; real DOM selections, HTML/Markdown/JSON round-trips, edited notes, verified backup positions, cross-edition quote matching, duplicates, conflict decisions, unplaced/manual attachment, colour swaps/replacements/deletions across book keys, real browser file upload/download, cancellation, invalid files and background/foreground transitions. A separate simulated native append-only bridge plus a failed WebStorage write verifies retry without losing records or adding duplicate colour entries.
- `verify-annotation-data.cjs`: 14 passing data checks, including source-offset mapping, Unicode, overlapping matches, validation failures, malformed/oversized files and partial storage-failure retry.
- Existing selection-toolbar suite: 80 passing browser assertions.
- Android JVM suite: 50 passing tests, including nine new palette tests for replacement chains, deletion, stable IDs, invalid input and append-only import permissions.
- Offline Android build, syntax, mirrored source/asset/APK identity and whitespace checks pass. Import/export dialogs were visually inspected in the browser.

Counts are assertions/tests within controlled workflows, not independent Android end-to-end scenarios. No phone or emulator is connected. Native Settings interaction, its WebView-storage helper, Android document providers, rotation/process recreation and real Lithium exports still need device validation. Lithium fixtures follow the inspected exporter; they are not a new export from the user's installed version. Obsidian stylesheet/application rendering and external-app round-trips were not tested. No real user books, annotations or reading positions were modified by the tests.

Raw logs, partial harness failures, fixture downloads and screenshots are ignored under `verification/sol-validation/annotations-2026-10-13/`. Early harness corrections addressed CSS shorthand serialization and selecting a zero-length text node after span painting. User screenshot `Bugs/photo_2026-10-06_04-12-42.jpg` is left untouched and untracked.

## Manual device check

Open a book's navigation drawer, export each format, then import JSON and a real Lithium HTML file. Check repeated imports, the placement/conflict choices, notes and underlines after reopening. In Settings, add a colour, edit/swap it, replace a removed colour, and exercise the destructive option only on disposable test annotations. Verify another book and the original reading positions. Rotate with the Android save picker open and check the exported UTF-8 file. Install the Obsidian CSS snippet separately when testing coloured callouts.

Implementation references: [Android document picker](https://developer.android.com/training/data-storage/shared/documents-files), [Obsidian custom callouts](https://obsidian.md/help/callouts). Converter issues and the inherited Android Range-response issue remain unchanged.

APK: `Pensieve-Reader-Test.apk`; SHA-256 `f6a81501cbf3a626ae36c512d06aa0622094cb24cee0155e215f051cceba4de7`. All nine packaged engine assets match source and bundled Android assets.
