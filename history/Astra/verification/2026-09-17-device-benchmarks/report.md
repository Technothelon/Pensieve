# Android reader measurements — 17 September 2026

Device: LXX522, Android 15, WebView Chrome 151.0.7922.200. USB/ADB attached; phone charging. Installed debug reader. All times are this run, not general guarantees.

## Summary

12/12 physical chapter swipes and 6/6 programmatic unprepared chapter jumps completed correctly. Both tested books reopened at the same chapter and exact recorded scroll position. No observed long tasks >50ms or sampled animation-frame gaps >50ms in the monitored intervals. Long-task observation is supported by this WebView. This does not measure compositor/GPU dropped frames or establish worst-case latency.

| Measurement | Engineering a Nation | Harry Potter enhanced |
|---|---:|---:|
| Physical swipes passed | 6/6 | 6/6 |
| Observed settling → completion | 238–243 ms | 238–242 ms |
| Unprepared direct jumps | 106–142 ms | 121–169 ms |
| Cached chapter text | 1,309,080 characters | 451,983 characters |
| Repeat ordinary search, including rendering | 767–776 ms (1,140 rows) | 58–63 ms (90 rows) |
| Broad search “the”, including rendering | 11.84 s (17,479 rows) | 4.06 s (6,085 rows) |
| Cancelled broad search returned | 69 ms | 61 ms |
| Normal Back/reopen restored position | True | True |

Physical swipes were injected through Android input (260ms gesture). Full measured request-to-completion was about 0.56–0.58s, including ADB dispatch and the gesture itself; it is not a 0.58s preparation delay. Direct jumps called the actual navigation function and waited for the requested chapter with no active operation. Every completed swipe checked chapter index, one live frame and final transform; document URLs are recorded.

Engineering began with an empty text cache: its no-match full-book extraction/search took 1.36s. HP was already largely cached when search ran: no-match took 43ms. Do not compare these as equivalent cold runs. Search cancellation was requested after 20ms, actually delivered around 53–68ms, and the search returned around 61–69ms.

## HP chapter preparation cost

25 chapters: 724,273 raw markup characters and 451,983 extracted text characters. The slowest measured parse plus text-node traversal was 14.2ms (OPS/content8.xhtml; parse 10.7ms, traversal 3.5ms). These detached-DOM measurements exclude visible layout, image decoding and widget/media loading. They support retaining full extracted text for this book, not retaining every rendered chapter or media blob.

## Findings worth acting on

1. **Repeated HP resize warnings.** A controlled 2.039-second observation while the troll widget was visible captured 123 `ResizeObserver loop completed with undelivered notifications` errors. Across the longer HP session, 12,816 were recorded. No video DOM replacement or widget-window resize events were observed during the controlled interval. Video progressed from ~0.90s to ~2.83s, readyState 4, muted, unpaused; the card stayed centered. The initial probe saw the poster with readyState 0; later playback worked. This run does not establish the cause or exact startup delay. Trace which observer/layout change generates the repeated warnings, including offscreen frames. Do not simply suppress additional errors or guess at a fix.

2. **Search renders every result.** 17,479 rows took 11.84s, despite no observed >50ms tasks. This is completion latency from the volume of result rendering, not a reproduced navigation deadlock. Consider rendering only the visible result rows or paging the results, keeping the total count and all matches available.

3. **Live test-fixture state was present before these tests.** Engineering had synthetic in-memory counts (mostly 200 words / 3 pages, one missing page entry) while its saved cache contained different real totals. This explained the displayed ellipsis. The baseline artifact captures this before any benchmark mutations. Restoring via loadWordCache returned the display to 280/768. Test code should isolate fixtures or restore globals in finally; code review passing is insufficient if the live session is left altered. No claim is made about which prior run introduced it.

## Memory snapshots

Application-process PSS (KiB): Engineering 160,156 → 176,833; HP 205,149 → 223,079. These are snapshots across changing WebViews, chapters and caches, not a leak test or full application-plus-renderer memory accounting. Do not attribute all of the change to text caching. Raw meminfo is retained.

## Preservation and methodology

No app source changes, installations, force-stops, book edits, or phone-file writes were performed. Actual reading, chapter navigation and searches naturally invoked app persistence; each book’s scoped localStorage was backed up and restored, and both restorations compared equal. Positions were restored and verified through normal Back/library/reopen. The phone ends in Engineering a Nation, chapter index 37, scrollY 19221.17578125. Normal library recency/progress metadata can update when opening books.

The first HP reopen attempts selected different library items after the grid reordered; those wrong-target artifacts are retained and excluded from pass counts. A third book was briefly opened, without scrolling. The successful HP and Engineering reopen results identify book and chapter explicitly. One early HP baseline was captured during startup; it is retained as baseline-startup.json. The corrected baseline was captured after readiness before gestures.

Probe observer overhead and DevTools attachment can affect measurements. No process-death, prolonged soak, paged-mode physical gesture, battery, or accessibility tests were performed. The app was tested in scroll mode. In-memory fixtures for points 1/5 from the earlier separate report do not substitute for this run’s actual gestures and normal reopening.

## Artifacts

The root directory contains Engineering results; hp/ contains HP results. bench.py is the reproducible harness. navigation.json includes sampled state transitions; direct-jumps.json, search.json, chapter-processing.json, widget-stability.json, restoration-and-performance.json, normal-reopen.json and memory snapshots contain raw evidence. Screenshots include the visible widget and restored screens. final-engine-and-runtime.json records installed/local engine hashes and supported observation types.
