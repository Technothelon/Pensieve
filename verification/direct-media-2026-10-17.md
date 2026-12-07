# Change #5b — Play book media directly from its URL

Date: 17 October 2026. Baseline: `3765cd4` on Sol `main`.

## Result

Implemented and installed. **122 JVM tests pass; all 24 browser/static scripts total 2,855 PASS / 3 unchanged known FAIL.** The new real-codec test gives **24 PASS / 16 FAIL on HEAD**, then **40 PASS / 0 FAIL** on this change.

Phone: **14 PASS / 1 strict prefetch check FAIL/unproven**, counting five direct-widget checks plus ten lifecycle checks below. Direct playback, observed byte ranges, looping, drawer, background/foreground, chapter departure, fullscreen and the authored Howler pass. A prefetched video was already a few milliseconds into its timeline at first inspection, then stayed paused, including after a callback. This does **not** establish “never plays”; it is recorded as a failed strict check, with no gate redesign or blob fallback.

The updated app remains installed, backgrounded at the exact original reading position. All 431 WebView storage keys/values and all book progress files match the backup; Recents order is restored. Only permitted native recency timestamps differ.

## Change and scope

The whole-file download/blob branch worked around Android's double-applied byte range. Native commit `3765cd4` fixed that; its conclusive device metadata/seek evidence is in [range-responses-2026-10-17.md](range-responses-2026-10-17.md). Media now retains its authored book URL on every platform, using the former non-native path.

Before deletion, audited every tracked production `.js` file for `__ready`, `__blobUrl`, `__declaredSource`, `__authoredSrc`, `__resolveGen`, `__checkSourceChange` and `__nativeMediaResolver`: all uses were confined to `installNativeMedia()` in the three reader.js copies.

Removed object-URL allocation/release and lifecycle listeners; authored-source, generation, cancellation, pending-request and readiness state; whole-file fetch/blob replacement; touch/emptied resolver listeners; and src-attribute observation. Renamed `resolveNatively` to `nativeApp` and the element flag to `__readerMediaInstalled`. Kept the install condition and requested single-`await null` play ordering. Prototype/capture gates, visibility pause, decorative muting, user intent, nativePlay/mayPlay and autoplay start are retained. Child-list observation still installs added media and media gaining a source child.

Production edits are confined to this function/comment and mirrored byte-for-byte to the other two copies. Native Kotlin, CSS/HTML and all other engine logic are unchanged. Deleted the resolver-only verify-media-source script, retaining its historical reports. Replaced AREA 6 and only the first native widget block; its second native visibility block is byte-identical to HEAD. Progress-CC.md and sibling projects were not edited.

### Authorised test adjustment after the first stop

The first full run stopped at 20/24 scripts, 2,571 PASS / 9 FAIL: the three baseline failures plus six assertions in the originally unchanged media-intent script. Three expectations per shell explicitly waited for the removed whole-file fetch. Direct playback can enter native play before a later pause, so that resolver-era zero-call expectation no longer applies.

After reporting the conflict, the user authorised adapting those three checks and restoring original Recents order through normal book openings. Only those checks changed: a direct-play positive control with zero resolver fetches, same-task play→pause cancellation before native entry, and persistence of that deliberate pause after drawer closure. The remaining intent assertions, including later explicit play, are unchanged. The resulting media-intent suite passes all 280 assertions. The earlier automatic approval rejection of Recents restoration was resolved by this explicit authorisation; no live SharedPreferences were overwritten.

## Browser and JVM validation

| Check | Result |
| --- | --- |
| verify-direct-media against HEAD (`SOL_READER_REF=HEAD`) | **24 PASS / 16 FAIL**, expected direct-source failures |
| verify-direct-media against working tree | **40 PASS / 0 FAIL** |
| verify-media-intent after authorised adjustment | **280 PASS / 0 FAIL** |
| verify-widget-playback | **162 PASS / 0 FAIL** |
| verify-system-hardening | **64 PASS / 0 FAIL** |
| Offline build: `bash tools/build-reader.sh --offline --no-daemon testDebugUnitTest` | **BUILD SUCCESSFUL; 122 tests, 0 failures/errors**. JVM task UP-TO-DATE because Kotlin is unchanged. |
| All verify-*.cjs scripts | **24 scripts, 2,855 PASS / 3 known FAIL**, no additional failures |
| Reader copies / production scope / whitespace | **PASS**, three copies byte-identical, outside-function code unchanged, `git diff --check` clean |

The new synthetic book supplies real chapter and widget PCM WAV audio. Its server honours/logs Range requests. Both shells run native mode with no-user-gesture autoplay enabled. The 16-second, 96-kHz stereo WAV and throttled initial media responses ensure the 60% seek requests data beyond its current buffer; full fetches and nonzero ranges are immediate. Assertions inspect actual decode/currentTime, authored currentSrc, fetch/object-URL instrumentation, seeked/nonzero 206, drawer/user pause/source changes, outgoing media and a prefetched chapter. Codec play/pause methods are not mocked in this test. The older deterministic intent/widget suites do instrument media calls; their counts are assertions within workflows, not independent end-to-end tests.

All 16 old-code failures are intended direct-URL/no-fetch/no-blob/nonzero-range assertions. Its gating checks pass, as do all 40 checks on the new code. Initial fixture mistakes (synthetic root/book mismatch, missing widget mount attribute, and a smaller WAV being buffered before seeking) were corrected before the final old/new comparison.

The only full-suite failures remain the two headless unactivated-popup checks in verify-local-only-links and the stale enhanced-edition source assertion in verify-muse-fixes. Neither was changed.

### Full-suite counts

| Script | PASS | FAIL |
| --- | ---: | ---: |
| verify-annotation-data.cjs | 26 | 0 |
| verify-annotation-transfer.cjs | 197 | 0 |
| verify-app-settings.cjs | 102 | 0 |
| verify-bookmark-state.cjs | 64 | 0 |
| verify-chapter-jumps.cjs | 108 | 0 |
| verify-direct-media.cjs | 40 | 0 |
| verify-drawer-initial-layout.cjs | 268 | 0 |
| verify-drawer-lifecycle.cjs | 50 | 0 |
| verify-drawer-swipe-and-paged.cjs | 58 | 0 |
| verify-edited-annotation-import.cjs | 126 | 0 |
| verify-edition-profile.cjs | 432 | 0 |
| verify-empty-link-targets.cjs | 38 | 0 |
| verify-highlight-rendering.cjs | 48 | 0 |
| verify-image-paragraphs.cjs | 392 | 0 |
| verify-local-only-links.cjs | 38 | 2 |
| verify-media-intent.cjs | 280 | 0 |
| verify-muse-fixes.cjs | 124 | 1 |
| verify-muse-three-frames.cjs | 10 | 0 |
| verify-muse-timing.cjs | 96 | 0 |
| verify-selection-toolbar.cjs | 80 | 0 |
| verify-swipe-freeze-and-prefetch.cjs | 18 | 0 |
| verify-system-hardening.cjs | 64 | 0 |
| verify-widget-offsets.cjs | 34 | 0 |
| verify-widget-playback.cjs | 162 | 0 |

## Phone procedure and results

Device: one authorised Lava LXX522, serial <test-phone-serial>. WebView: **com.google.android.webview 154.0.8037.107**. Checked devices/activity before starting; the initial device was idle for 2,412,114 ms on the launcher where the preceding test left it. Opened Pensieve normally. Fresh backups were validated again before the resumed installation.

Backups: pulled rollback APK, SHA-256 recorded; small native tar extracted locally (24 files: preferences, shelves, metadata and progress); nine book folder names; all 431 storage entries; exact original book/chapter/scroll/text anchor. No whole-book backup was made. Every backup was non-empty. Installed only with `adb install -r Pensieve-Reader-Test.apk`, then pulled the installed APK and compared hashes.

- Rollback APK: `d6a4300151d201af297824b114b969269700e3ab2da2cc8c4741227d21f8a74f`.
- Installed/build APK: `b169b14ea14b7c7f3255a1e52ee49a92f574ca1c24818c98246f84f17e63feeb`.

### Direct widget playback — five PASS

Each row showed advancing currentTime, readyState 4, no MediaError, an authored appassets book URL rather than blob:, and observed zero/nonzero-start 206 responses. No `net::ERR_FAILED` occurred in the captured network windows. Representative successful nonzero request starts are shown; counts from overlapping/prefetch windows are not added together.

| Book / chapter index / widget | Playback | Observed ranges | Result |
| --- | --- | --- | --- |
| Sorcerer's Stone / 3 / Privet Drive | 8-second loop, time advances | zero, 4,292,608-, 917,504- | **PASS** |
| Sorcerer's Stone / 5 / Letters | 11-second loop, time advances | zero, 7,077,888-, 655,360- | **PASS** |
| Sorcerer's Stone / 12 / Troll | 4-second loop, time advances | zero, 950,272-, 65,536- | **PASS** |
| Chamber of Secrets / 7 / crash landing | 4-second authored video, time advances | zero, 3,670,016-, 655,360-, 2,883,584- | **PASS** |
| Chamber of Secrets / 8 / Howler | Both authored videos decode and advance, including the loop | zero, tail/index and nonzero continuation ranges for both MP4s | **PASS** |

For Howler, the first video advances from 2.010112 to 2.621408 seconds; the second goes from initial metadata/time 0 to 0.54103 seconds, readyState 4. Both retain their authored URLs. This tests the actual book widget rather than a replacement fixture.

An initial Chamber visit showed playback but no new network events because the chapter was already prefetched before Network.enable. Repeated with capture enabled before reload, recording successful zero and nonzero 206 responses for both Chamber widgets. This was missing capture coverage, not an observed failed Range request. No media fallback was added.

### Lifecycle — nine PASS, one strict FAIL/unproven

| Check | Result and evidence |
| --- | --- |
| Loop wraps and continues for at least 15 seconds | **PASS** — 16.384 seconds, two wraps, clock advances throughout, final readyState 4 |
| Physical drawer opening pauses | **PASS** — paused and identical time before/after wait |
| Android Back closes drawer and resumes | **PASS** — paused false, clock advances |
| Physical fullscreen keeps playing | **PASS** — fullscreen active, clock advances |
| Android Back closes fullscreen | **PASS** — fullscreen inactive, still playing |
| Home pauses | **PASS** — document hidden, clock frozen |
| Foreground through the real Recents card resumes | **PASS** — same temporary runtime marker and reader, clock advances |
| Prefetched neighbour never plays | **FAIL/unproven** — paused throughout observation and after a scripted play callback, but initial time is 0.004649 s, not zero; repeats begin at 0.006510/0.007587 s |
| Chapter departure pauses outgoing video | **PASS** |
| Retained callback cannot restart retired video | **PASS** |

The prefetch result cannot rule out a brief native autoplay interval before gating, nor distinguish it from a timeline initialisation offset. A temporary event-history probe failed to capture a usable initial history, so it was removed and is not used as proof. No sustained/background clock advance was observed. There is no old-APK comparison for this strict criterion; its origin is unknown. The gate implementation was deliberately left unchanged in this deletion-only refactor. Browser prefetch checks pass, but do not resolve this real-device ambiguity.

One initial loop criterion incorrectly required readyState ≥2 at every sample; a normal wrap briefly sampled time 0/readyState 1 while playback continued. The final run samples clock progression across wraps and passes with no transient readiness dip. A UI-dump subprocess was killed during test driving; the reader remained usable. These driver/measurement issues are retained in private evidence and excluded from application assertions.

### PSS comparison — report only

| Same five distinct widget chapters, old then new APK | TOTAL PSS |
| --- | ---: |
| Old APK, fresh resumed baseline | **571,001 KiB (557.6 MiB)** |
| New APK | **533,021 KiB (520.5 MiB)** |

These are uncontrolled process snapshots, not a causal memory benchmark. The new sequence includes an extra Chamber reload for network-capture coverage; cache warmth, prefetched neighbours and process history vary. An earlier stopped-round old snapshot was 558,888 KiB and is retained separately, not substituted for the fresh comparison. No memory-saving claim is made.

## Restoration and cleanup

**PASS:** original Of Darkness and Light book, chapter index **13**, `text/part0008_split_001.html`, scrollX **0**, scrollY **13447.05859375**, captured offset **12057**, viewportY **10.744484901428223** match exactly after foreground reload and again after Home.

**PASS:** all **431 localStorage keys and values** match the backup exactly, with no extra keys. Reset the in-memory reading-speed burst and restored its saved/live value before reload. All annotation, note, bookmark, palette, shelf and preference values match. The final API enumeration order differs, so the raw JSON hashes differ despite identical values; order-independent SHA-256 is **c7733d6ce13649d3ae74d396eb87415744a923a506a7fd4bf35f2e0a8141e43f** for both. Raw backup SHA-256: `10fabe48f8e6afe2352f7bd678d402b31813445aed744400f30a7013adb077a6`; final raw enumeration: `b7bb2eb4ef79a112d6167c0d534b84ba394a7a0cd6a4298348ca1955b7218c9e`. Do not mistake storage key enumeration order for changed user data.

**PASS:** 24 native file names and all nine book directories match. Restored the three changed progress.json files (original book, Stone, Chamber) from the extracted backup, then pulled each to a local file and compared bytes and ownership/mode (10328:20328, 0600). The additional normal openings used to restore Recents did not change the other three books' progress bytes. Final **23/24 native files are byte-identical**; only `shared_prefs/book_recency.xml` timestamps differ. No live SharedPreferences were overwritten. Original six-book Recents order is restored: Of Darkness and Light, Stone, Shadows Upon Time, The Dragonbone Chair, Engineering a Nation, Chamber.

A backgrounded Page.reload deferred/left chapter initialisation incomplete; recovered by returning to the same Recents card and reloading in the foreground, then repeated exact position/storage comparisons. A driver readiness check initially used a nonexistent class; corrected to `_readerReady`. Neither required reboot, force-stop, data clearing or source changes.

Removed ADB tcp:9222 forwarding and the owned temporary UI dump. Page reload clears temporary DOM/probe state; event initialisers were removed. Left the updated APK installed and Pensieve backgrounded with Home at the restored position. No uninstall, pm clear, force-stop, reboot, colour edit or user-book modification was performed.

## Limits and observations deliberately unchanged

- Strict device “prefetched media never plays” is **not verified**; see failed criterion above. No fix or inheritance claim is made.
- Tested five widget chapters on one phone/WebView version, not all widgets, codecs, devices or the Mi Pad 6. Synthetic PCM tests do not prove every authored MP4 is compatible.
- PSS is a pair of snapshots; not a controlled memory/performance study.
- Existing duplicate Content-Length exposure in intercepted responses remains unchanged; captured responses still show duplicated values.
- The two headless popup failures and one enhanced-edition source assertion remain unchanged. The now-unused pending resolver fixture endpoints in older tests were retained to avoid unrelated edits.
- Existing `body.fs-open` toolbar overlap and previously deferred converter/security/layout findings were not addressed or retested as fixes here.

All private evidence/backups/logs/drivers are under the ignored `verification/sol-validation/direct-media-2026-10-17/`, principally `resume/` and `all-browser-resumed/`. No APK, build output, user content or private evidence is committed.

## Assertion accounting

Original baseline: **2,877 PASS / 3 FAIL across 24 scripts**. Removed **80** and added **58**, net **−22**; final **2,855 PASS / 3 FAIL across 24 scripts**. One script removed, one added. This includes the later-authorised six-for-six media-intent replacements. All removed/added assertion names follow. Widget label-only “native resolver” → “native app” changes outside the replaced block do not add/remove checks.

### Removed: verify-media-source (62)

- `HP-Library: replacement starts its own fetch and repeated calls share it`
- `HP-Library: source replacement cancels the old request`
- `HP-Library: obsolete success cannot resolve or play the replacement`
- `HP-Library: obsolete finally cannot erase the newer pending request`
- `HP-Library: native playback uses only the resolved current source`
- `HP-Library: all outstanding play callers finish after the replacement resolves`
- `HP-Library: current HTTP failure rejects without native playback`
- `HP-Library: failed fetch releases pending state for an explicit retry`
- `HP-Library: successful retry resolves and plays`
- `HP-Library: network failure rejects without playing`
- `HP-Library: network failure also permits successful retry`
- `HP-Library: obsolete failure leaves newer request intact and callers waiting`
- `HP-Library: obsolete failure does not reject current-source playback`
- `HP-Library: aborted fetch follows the current request without leaking AbortError`
- `HP-Library: original caller completes when the cancelled request is replaced`
- `HP-Library: original caller follows source change without another playback attempt`
- `HP-Library: single caller plays only after its current source resolves`
- `HP-Library: replacing a resolved source revokes its old blob and readiness`
- `HP-Library: resolved-source replacement waits for a fresh current fetch`
- `HP-Library: replacement after successful playback uses a new current blob`
- `HP-Library: A-B-A replacement rejects both obsolete generations, including the same URL`
- `HP-Library: both obsolete completions leave the latest same-URL request intact`
- `HP-Library: only the latest generation resolves and finishes all callers`
- `HP-Library: source-element replacement also resolves the current URL`
- `HP-Library: source insertion reuses the original resolver state`
- `HP-Library: open drawer cancels changed source and blocks replacement fetch/play across resume`
- `HP-Library: obsolete completion behind drawer neither strands callers nor plays`
- `HP-Library: closing drawer resolves replacement before native playback`
- `HP-Library: current fetch completing after drawer reopens remains suppressed`
- `HP-Library: resolved replacement resumes on close without refetching`
- `HP-Library: drawer retries retain the resolved current source`
- `original-theme: replacement starts its own fetch and repeated calls share it`
- `original-theme: source replacement cancels the old request`
- `original-theme: obsolete success cannot resolve or play the replacement`
- `original-theme: obsolete finally cannot erase the newer pending request`
- `original-theme: native playback uses only the resolved current source`
- `original-theme: all outstanding play callers finish after the replacement resolves`
- `original-theme: current HTTP failure rejects without native playback`
- `original-theme: failed fetch releases pending state for an explicit retry`
- `original-theme: successful retry resolves and plays`
- `original-theme: network failure rejects without playing`
- `original-theme: network failure also permits successful retry`
- `original-theme: obsolete failure leaves newer request intact and callers waiting`
- `original-theme: obsolete failure does not reject current-source playback`
- `original-theme: aborted fetch follows the current request without leaking AbortError`
- `original-theme: original caller completes when the cancelled request is replaced`
- `original-theme: original caller follows source change without another playback attempt`
- `original-theme: single caller plays only after its current source resolves`
- `original-theme: replacing a resolved source revokes its old blob and readiness`
- `original-theme: resolved-source replacement waits for a fresh current fetch`
- `original-theme: replacement after successful playback uses a new current blob`
- `original-theme: A-B-A replacement rejects both obsolete generations, including the same URL`
- `original-theme: both obsolete completions leave the latest same-URL request intact`
- `original-theme: only the latest generation resolves and finishes all callers`
- `original-theme: source-element replacement also resolves the current URL`
- `original-theme: source insertion reuses the original resolver state`
- `original-theme: open drawer cancels changed source and blocks replacement fetch/play across resume`
- `original-theme: obsolete completion behind drawer neither strands callers nor plays`
- `original-theme: closing drawer resolves replacement before native playback`
- `original-theme: current fetch completing after drawer reopens remains suppressed`
- `original-theme: resolved replacement resumes on close without refetching`
- `original-theme: drawer retries retain the resolved current source`

### Removed: AREA 6 (6)

- `HP-Library: Media authoredSrc tracks original source attributes`
- `HP-Library: Source attribute change increments __resolveGen and invalidates stale fetches`
- `HP-Library: Child <source> element additions trigger source change detection`
- `original-theme: Media authoredSrc tracks original source attributes`
- `original-theme: Source attribute change increments __resolveGen and invalidates stale fetches`
- `original-theme: Child <source> element additions trigger source change detection`

### Removed: native widget block (6)

- `HP-Library/native resolver: native media fetch started before drawer opened`
- `HP-Library/native resolver: completed native fetch cannot restart media behind drawer`
- `HP-Library/native resolver: resolved native media resumes after close`
- `original-theme/native resolver: native media fetch started before drawer opened`
- `original-theme/native resolver: completed native fetch cannot restart media behind drawer`
- `original-theme/native resolver: resolved native media resumes after close`

### Removed: authorised media-intent replacements (6)

- `HP-Library/native/enhanced: native positive control: user play begins delayed source resolution`
- `HP-Library/native/enhanced: explicit pause cancels an unresolved play before native entry`
- `HP-Library/native/enhanced: resolved pending media remains manually paused after drawer close`
- `original-theme/native/enhanced: native positive control: user play begins delayed source resolution`
- `original-theme/native/enhanced: explicit pause cancels an unresolved play before native entry`
- `original-theme/native/enhanced: resolved pending media remains manually paused after drawer close`

### Added: AREA 6 direct sources (6)

- `HP-Library: Direct media src and currentSrc follow authored attribute changes`
- `HP-Library: Direct media currentSrc follows an added child source`
- `HP-Library: Direct media never creates or selects a blob URL`
- `original-theme: Direct media src and currentSrc follow authored attribute changes`
- `original-theme: Direct media currentSrc follows an added child source`
- `original-theme: Direct media never creates or selects a blob URL`

### Added: native widget direct path (6)

- `HP-Library/native app: new media keeps its authored URL without a reader or widget fetch`
- `HP-Library/native app: play requested just before drawer opening remains suppressed`
- `HP-Library/native app: wanted direct media resumes after drawer close`
- `original-theme/native app: new media keeps its authored URL without a reader or widget fetch`
- `original-theme/native app: play requested just before drawer opening remains suppressed`
- `original-theme/native app: wanted direct media resumes after drawer close`

### Added: authorised media-intent replacements (6)

- `HP-Library/native/enhanced: native positive control: direct play reaches native entry without a resolver fetch`
- `HP-Library/native/enhanced: explicit pause in the same task cancels play before native entry`
- `HP-Library/native/enhanced: direct media remains manually paused after drawer close`
- `original-theme/native/enhanced: native positive control: direct play reaches native entry without a resolver fetch`
- `original-theme/native/enhanced: explicit pause in the same task cancels play before native entry`
- `original-theme/native/enhanced: direct media remains manually paused after drawer close`

### Added: real direct-media codec/gating test (40)

- `HP-Library: chapter audio decodes and advances`
- `HP-Library: chapter currentSrc is the authored book URL`
- `HP-Library: widget audio decodes and advances`
- `HP-Library: widget currentSrc is the authored book URL`
- `HP-Library: reader and media documents issue no media fetch()`
- `HP-Library: no document creates an object URL`
- `HP-Library: chapter seeking to 60% completes and keeps playing`
- `HP-Library: chapter seek receives a nonzero-start 206 Range`
- `HP-Library: widget seeking to 60% completes and keeps playing`
- `HP-Library: widget seek receives a nonzero-start 206 Range`
- `HP-Library: an open drawer blocks chapter and widget play requests`
- `HP-Library: closing drawer resumes wanted widget playback`
- `HP-Library: deliberate pause survives drawer open and close`
- `HP-Library: source replacement plus play intent stays paused behind drawer`
- `HP-Library: drawer close plays the authored replacement URL`
- `HP-Library: prefetched neighbour media never starts on play request`
- `HP-Library: chapter departure pauses outgoing chapter and widget audio`
- `HP-Library: retained outgoing callbacks cannot restart audio`
- `HP-Library: the full lifecycle uses no media fetch or object URL`
- `HP-Library: direct media lifecycle has no page errors`
- `original-theme: chapter audio decodes and advances`
- `original-theme: chapter currentSrc is the authored book URL`
- `original-theme: widget audio decodes and advances`
- `original-theme: widget currentSrc is the authored book URL`
- `original-theme: reader and media documents issue no media fetch()`
- `original-theme: no document creates an object URL`
- `original-theme: chapter seeking to 60% completes and keeps playing`
- `original-theme: chapter seek receives a nonzero-start 206 Range`
- `original-theme: widget seeking to 60% completes and keeps playing`
- `original-theme: widget seek receives a nonzero-start 206 Range`
- `original-theme: an open drawer blocks chapter and widget play requests`
- `original-theme: closing drawer resumes wanted widget playback`
- `original-theme: deliberate pause survives drawer open and close`
- `original-theme: source replacement plus play intent stays paused behind drawer`
- `original-theme: drawer close plays the authored replacement URL`
- `original-theme: prefetched neighbour media never starts on play request`
- `original-theme: chapter departure pauses outgoing chapter and widget audio`
- `original-theme: retained outgoing callbacks cannot restart audio`
- `original-theme: the full lifecycle uses no media fetch or object URL`
- `original-theme: direct media lifecycle has no page errors`
