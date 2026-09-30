# On-device checkpoint and provisional-progress checks

Recorded: 2026-09-16T23:49:03.736626+00:00
Device: LXX522, Android 15, WebView Chrome 151.0.7922.200.

## Results

- 13/13 focused checks passed using installed function implementations inside the phone WebView.
- Checkpoint cases: unchanged position, movement superseding an anchor, and protection before restoration; both scroll and paged modes.
- Provisional display: incomplete page estimates with complete skewed word counts produces 25%, preserving 4,500 tracked words.
- Allocation: six boundary/midpoint/end cases round-trip correctly.
- Installed reader.js SHA-256 matches local Muse source: True.
- Real exact-position capture on the currently visible Engineering a Nation chapter: 6.3–8.4 ms, median 7.3 ms, five samples.
- Current book, chapter, viewport position, and saved position/anchor unchanged after probes.

## Scope and limits

Checkpoint persistence uses an isolated in-memory storage implementation, not the user's actual localStorage. Display fixtures use isolated statistics and fake DOM outputs. These are on-device function checks, not an end-to-end reopen/lifecycle test. Synthetic checkpoint durations do not measure real storage performance.

Position-capture timings call the real ReadingLayout.capture on the live chapter without saving its result. Five samples at one location do not establish worst-case latency, HP performance, or chapter-turn smoothness.

No source changes, installs, force-stops, app-data clearing, phone-file writes, or physical gestures were performed. All artifacts were written into this Astra directory. Screen and meminfo are snapshots; app PSS does not necessarily include separate WebView renderer processes.

## Artifacts

- results.json: individual assertions, timing samples, before/after state, source hashes.
- probe.js / run.py: exact probe and runner.
- screen.png: final phone screenshot.
- meminfo.txt: Android application memory snapshot.
