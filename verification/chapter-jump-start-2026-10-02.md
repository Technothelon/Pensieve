# Chapter jumps start at the beginning — 2 October 2026

Contents and in-book index chapter links previously called `loadChapter()` without a landing instruction. That means “restore this chapter's stored reading position,” including when selecting the current chapter. The existing start landing already handles scroll and paged layouts and supersedes stale checkpoint anchors; the callers were choosing the wrong behavior.

Chapter-level Contents, regular internal links, enhanced-edition `chapterguid` links, footnote-popup chapter links and chapter-number hash changes now request `start`. The departure position is captured for Back, including same-chapter jumps. Bookmarks, specific fragment links, text-offset/search destinations and ordinary reopening remain precise. Contents entries with an explicit subsection fragment retain that destination. Sequential page turns and the progress scrubber retain their existing landing rules.

The checks also exposed an inherited precision bug: direct `{fragment}` and `{offset}` objects reached the navigation operation but were never dispatched to `scrollToMatch()`. They now enter that existing precise-landing path. The iBooks index format actually used by the enhanced book is `ibooks:///#chapterguid(...)`; its own hash delimiter identifies the chapter, not a passage. Only a fragment after the closing parenthesis is treated as a specific passage. All three reader scripts are synchronized.

## Browser checks

The new `verification/verify-chapter-jumps.cjs` serves real reader documents and an isolated four-chapter EPUB fixture with ordinary and enhanced-edition index links. Non-start positions are generated through actual layout movement and the production checkpoint writer. It clicks real Contents/index/bookmark elements, measures the rendered destination, and checks Back against the captured departure anchor/page. The fixture never writes synthetic counts into a user book.

The final suite passes **108 assertions** across both shells and scroll/paged modes. The previous `ccb2d68` reader produces **60 passed / 48 failed** under the same suite. Checks cover prepared and unprepared destinations, current-chapter selection, ordinary and iBooks index links, same-chapter links, fragments/subsections, bookmarks, text-offset destinations, chapter-number hashes, Back and reopening. Popup routing is exercised through its production routing function; browser Back uses the production Back hook. These are assertions over controlled scenarios, not 108 independent end-to-end tests.

Early harness attempts placed links under reader chrome or let browser automation scroll partway between paged columns. The final driver selects a real page and clicks visible link coordinates, matching normal paged navigation. Those partial logs remain in the ignored evidence directory. All final navigation checks pass without browser errors.

JavaScript syntax, byte parity of all three readers, inherited source checks (**125 passed**), Git whitespace checks and the offline Android build pass. No Kotlin code changed, so the JVM suite was not rerun.

## Connected phone

On the old APK, physically selecting the current chapter through Contents retained its previous **755.8823 CSS pixel** scroll position, reproducing the reported bug. Installed the updated APK on the LXX522 / Android 15 phone. Its bytes match the local APK, and all five packaged/running engine assets match source. APK SHA-256: `5108db339341d65789b7a0c2d539618fb4db098ccb44e4eb655fa3cf5e349410`.

All **30 final device assertions passed** in the real enhanced Chamber book, split evenly between scroll and paged modes. Physical Contents taps start previously visited current, distant/unprepared and prepared-neighbor chapters. Physical publisher-index taps start chapter nine. Android Back restores the captured departure viewport/text anchor, including the exact index position. Physical bookmark creation and drawer selection restore the saved passage despite a different stored chapter position. Controlled cross-chapter text-offset routing also remains precise. Exiting to the shelf and physically reopening the book restores its saved reading position in each mode. Inspected the index-return and restored-reader screenshots.

Chapter positioning and text-offset setup use the WebView debugging API; taps, Android Back and shelf reopening use actual device input. This is not a fully manual reading session. Two initial driver attempts used obsolete bookmark selectors; the final attempt uses the actual overflow action and drawer Bookmarks tab. The failed attempts are preserved and excluded from the final pass count.

## Restoration

Before testing, backed up all **349 storage entries**, **16 native metadata/progress snapshots** and the fresh live position/history. Restored through WebView storage APIs, then verified the exact original chapter, scroll coordinates, text anchor, widget coordinate, progress, settings, annotations and history after reopening. Only the current chapter's normal checkpoint timestamps differ in final storage. Normal saving refreshed the current book's stale native progress to the backed-up live position; all other 15 native snapshots remain unchanged.

Removed temporary bookmarks and device UI/debug artifacts, verified the original eight-book inventory and inspected the restored reader. The updated app remains at the original live reading position. No reboot, force-stop or database replacement was used.

Converter publication/CSS/resource-validation findings and the inherited Android Range-response issue remain unchanged and unresolved. Raw logs, runtime results, screenshots, drivers and private backups remain ignored under `verification/sol-validation/chapter-jump-start-2026-10-02/`.
