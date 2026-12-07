# Indexed, cancellable annotation rendering — 13 October 2026

The old renderer collected the whole chapter’s text nodes once for each highlight. Imported annotations collected them again to rebuild the full chapter text. Each relocated/unplaced annotation also saved the complete highlight array separately. This caused synchronous blocking proportional to chapter size × highlight count.

## Implementation

- `annotation-renderer.js` builds one text-node/offset index for each pass, collecting the document text only when anchor checks need it. Matching saved positions take a direct substring fast path. Stale positions share one lazily normalized chapter, including mappings back to raw UTF-16 offsets.
- A sweep over range boundaries paints indexed text segments once. Nested, crossing and identical ranges retain all annotation IDs in the previous paint order; highlights, underlines and notes retain their styles. Publisher inline elements remain intact. Legacy paragraph offsets still work, and script/style/reader-ignored text follows the existing offset contract.
- Unwrapping existing annotations does not normalize their parents individually. Text-node identities remain usable during the pass; repainting is idempotent. No text index persists between passes, so later text edits, normalization and paged/scroll layout moves always receive a fresh index.
- Relevant text/child-list/ignore-marker changes during a yielded pass discard the index and restart. Textless image changes do not. Annotation revisions are checked too. Repeated instability has a bounded retry count and cancels without saving partially calculated corrections.
- Work targets 8 ms slices, with ordinary task yields so UI, timers and resource callbacks can run. The budget is a scheduling target, not a hard limit on GC or individual browser primitives. Supersession, explicit abort, document/load changes and navigation cancellation stop obsolete work.
- Relocations/unplaced decisions are staged and committed together only after the current pass finishes, with one `saveHighlights()` call. Cancelled attempts commit nothing. A storage failure retains the in-memory corrected geometry and warns instead of treating it as a chapter-render failure.
- Chapter readiness now waits for annotation work. A partially painted cancelled destination never becomes ready or reveals itself. Repaint callers follow the latest job after supersession; stale completion cannot reopen a selection toolbar. Loading/blank frames are excluded from annotation UI repaints.
- Live single-highlight creation collects once and visits intersecting indexed nodes. Span tracking caches are invalidated after painting/removal. Selection preservation is requested only for an existing toolbar, avoiding an unnecessary layout-forcing Selection query during initial paint; original paragraph endpoints and backward selection direction are preserved.

Both reader shells and packaged engine assets match. The Android build now includes fourteen engine files.

## Reproduction and timings

Desktop harness: Chromium, one million characters in 4,000 paragraphs, 200 annotations. The baseline uses the old `b0be24b` painting functions. Measurements vary by machine/load; these are local isolated DOM-render measurements, not universal book-opening timings.

| Case | Before: elapsed / complete text walks | After: elapsed / complete text walks |
| --- | --- | --- |
| Ordinary, correct positions | 3345 ms / 200 | 194–194 ms / 1 |
| Imported, correct positions | 6483 ms / 400 | 188–194 ms / 1 |

Afterward, these desktop cases used roughly 8 ms JavaScript slices and allowed timer callbacks to run. The harder case with 200 stale imported locations normalized the chapter once, saved once, and finished in roughly 384–405 ms; its longest measured slices were about 23–27 ms. Browser layout between slices is included in elapsed time.

On the connected Lava LXX522 (Android 15), the actual reader loaded a small prepared fixture chapter with 200 stale imported annotations. All 200 annotations and notes were present before readiness; its rendering job finished in about 71 ms, with one index, one normalized chapter and an 8.5 ms longest slice. This is the actual chapter path, rather than a replacement renderer.

Separate million-character stress cases ran in detached DOM documents **inside Android WebView**, excluding full chapter typesetting/opening. They used the production renderer and annotation styles:

| Android case | Elapsed | Longest measured JS slice | Indexes / normalized chapters |
| --- | --- | --- | --- |
| ordinary | 38.8 ms | 8.0 ms | 1 / 0 |
| imported | 44.1 ms | 8.0 ms | 1 / 0 |
| relocated | 340.7 ms | 21.8 ms | 1 / 1 |

All three retained 200 passages, unchanged source text and live timer callbacks. These timings demonstrate the rendering improvement and yielding; they do not establish a maximum end-to-end opening time for every EPUB or device.

## Verification

- **48 targeted browser assertions** passed across both shells. Covers million-character ordinary/imported rendering, 200 relocated anchors, one batched save, overlapping/nested/identical ranges, legacy paragraphs, inline markup, ignored content, idempotence, text insertion/normalization, mutation/revision invalidation during work, textless image changes, selection endpoints/direction, cancellation and supersession. Real reader cases in scroll/paged modes verify storage batching, readiness and cancelled navigation with 10,000 pending annotations.
- Existing suites: **165 annotation transfer**, **80 selection toolbar**, **18 swipe/prefetch**, **96 readiness/navigation** assertions passed; **15 annotation data checks** passed, including chunk-boundary whitespace/soft-hyphen/UTF-16 mapping. These are assertions within workflows, not a claim of that many independent end-to-end tests.
- Offline Android build and **50 JVM tests** passed. Fourteen packaged assets match source; source copies, JavaScript syntax and whitespace checks passed.
- **14 Android assertions** passed: real chapter readiness/corrections, three large stress cases, event-loop yielding, paged/scroll repaint, a crossing underline preserving all 201 annotations, and cancellation preventing delayed painting/saves. **Seven additional assertions** verified restoration/build identity.

Early attempts caught timer starvation from boosted scheduler-yield continuations and an unnecessary Selection query forcing layout. The implementation now yields through ordinary tasks and avoids that query during initial paint. Raw attempts/logs remain local and ignored.

## Preservation and delivery

A fresh private backup preceded the first installation. Restored and cold-verified all **400 original WebView values**, all **1,333 original book files** (including metadata/progress), shelves and native preference values. WebView may reorder preference XML on startup; parsed values remain identical. Removed the prepared test book and fixture-only annotations/progress, then returned Library to its nine original books.

Restoration used a normal background `am kill`. Android initially retained the previous process; after disconnecting debugging and retrying the normal stop, it exited. No force-stop or reboot was used. The final APK remains installed and its hash matches the local file.

Final APK: `Pensieve-Reader-Test.apk`
SHA-256: `851eab667bc900205c3d037b9d2d178cb5f62444f5f025301abb097b0825ab3f`

Raw benchmark fixtures, drivers, JSON results, screenshots, backup and logs: ignored `verification/sol-validation/highlight-rendering-2026-10-13/`.

This change addresses annotation rendering. Converter validation/replacement and Android media byte-range work are outside this patch.
