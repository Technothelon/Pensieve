# Preserve playback choices — 2 October 2026

Fixed drawer closing and other widget-resume callbacks starting deliberately paused media and overriding mute choices. Previously `playWidgetMedia()` played every audio/video element and forced `muted = true`; mounting also muted every video.

## Behavior and implementation

The shared `canPlayMedia()` predicate continues to determine permission from the active chapter, widget visibility, app/document visibility and drawer state. Resume intent is separate: reader suspension retains an active/requested element's intent, while an explicit pause cancels it. `playWidgetMedia()` resumes wanted media and honors explicit autoplay; ordinary idle media stays idle. It never assigns mute or volume, and ordinary finished media is neither rewound nor restarted.

All reader pause paths use `pauseMediaForReader()`, including widget visibility, drawer/app pausing, resolver preparation and scoped hidden-document pausing. The media pause method records deliberate intent immediately, including pauses on already-suspended elements or a pending native fetch. Native-controls pause events are also handled. Queued pause events whose intent was already handled are counted, so an old event cannot cancel a newer Play request. A pause generation prevents an outstanding resolver caller from entering native playback after the user cancels it; a later explicit Play works normally with the resolved source.

Decorative HP behavior is explicit: the existing per-book enhanced-edition decision plus an HP `B<book>C<chapter>M<moment>…wdgt` bundle enables silent initial autoplay for videos without controls. This does not apply to audio or videos with controls. Its mute default is set once when installing an element; a later user unmute/volume choice is retained. HP decorative replay respects deliberate pauses. Other books/widgets need authored autoplay or an actual Play request. Finished CSS-moment replay is scoped to recognized HP widgets.

The shared reader is synchronized across `HP-Library`, `original-theme` and Android engine assets. No converter changes or EPUB reimports are required.

## Browser regression and build

Added `verify-media-intent.cjs`, loading full synthetic packages and chapters through the actual reader. Both shells and browser/native-resolver modes cover an enhanced HP package, an ordinary package with a similarly named widget, and an enhanced package with an ordinary widget. Media methods are instrumented; pause events are delivered asynchronously to exercise queued-event behavior.

The initial batch against the old implementation produced **56 passed / 176 failed**. The queued-controls-pause and natural-end cases then exposed 16 failures in the partial fix (264 passed / 16 failed). After correcting pause-event classification, the final expanded suite passes **280 assertions**, including:

- Idle ordinary video/audio remains paused and keeps its initial mute choice.
- Manually paused video and audio stay paused through drawer, app foreground and offscreen/re-entry callbacks.
- Reader-suspended running audio/video resumes with mute and volume unchanged.
- Authored autoplay starts normally, but respects later deliberate pauses and unmuting.
- Recognized HP decorative video starts silently, resumes/replays normally, and preserves later user pauses/unmuting.
- Native-controls-style pause events, including delivery after drawer opening, and pauses before instance installation are honored.
- A pause while already reader-suspended or fetching cancels playback intent without requiring a new pause event.
- An old queued pause event cannot cancel a newer explicit Play request.
- Ordinary finished media, and deliberately paused finished HP media, is not rewound/restarted. A natural-end pause event still permits decorative HP replay.

| Focused check | Result |
| --- | ---: |
| Playback choices | 280 passed |
| Existing widget playback | 162 passed |
| Source resolution | 62 passed |
| Drawer lifecycle | 50 passed |
| Inherited static checks | 125 passed |
| Total browser/static assertions | **679 passed, zero failed** |

These are assertions across repeated integration cases, not 679 independent end-to-end scenarios. Offline Android `assembleDebug`, syntax, shared-source parity and Git whitespace checks passed. All five packaged engine assets match source.

## Physical Android verification

Updated the existing LXX522 / Android 15 installation, retaining all eight imported books. The installed APK matches the local build byte-for-byte (SHA-256 `832a6ec06296dc4d9e9d3f7dd15bf98728fa137f553d2c00444cafd525c33ee2`); all five running engine assets match source.

**20 playback-choice assertions passed** using real Howler MP4s, a temporary ordinary video with controls and a quiet, unmuted PCM audio fixture in the authored widget. Decoder/frame advancement, audio time, paused state, mute and volume were observed; speaker audibility itself was not measured. Deliberate pauses used the real media API. Drawer taps and Home/Recents transitions used actual device input.

The ordinary paused video stayed paused after closing; running audio suspended by the reader resumed unmuted at its chosen volume. Idle video remained idle. HP decorative video kept its silent default, resumed decoding when appropriate, retained later unmute/volume changes, and respected a deliberate pause. Actual background/foreground with the drawer open preserved suppression and those choices. Pausing already-suspended audio cancelled resumption. A delayed successful MP4 response could finish resolving without starting user-paused media; a later explicit Play decoded normally. A queued old pause did not cancel a newer Play. A controls-style pause event arriving after drawer opening retained the deliberate pause; a real video ending naturally remained eligible for decorative HP replay.

**14 source-resolution assertions**, **13 existing playback assertions**, and **one additional already-playing-source replacement check** also passed: **48 device assertions total**, separate from the browser/static count. This retained coverage includes real widget loading behind the drawer, delayed native Responses, fetch failure/retry, outgoing-chapter rejection and replacement decoding.

Corrected one existing test assumption: a paused video reported a fixed initial timestamp of **0.000434 seconds**, with unchanged frames/time over the hold interval. The native-response check now accepts a start within 5ms while still requiring paused state and no clock/frame advancement. The failed exact-zero run is preserved in the ignored evidence directory; no production change was needed for this observation. A phone-driver setup timeout was also corrected: starting a deliberately held play promise must not await it before releasing its response.

These phone tests use controlled runtime fixtures and real decoders; this round did not test new EPUB import, every widget/book or screen locking. Browser native-controls events are simulated; phone pauses use the media API rather than physical native-control taps.

## Reading-state restoration and cleanup

Took a fresh backup of 348 storage entries, all 16 native metadata/progress snapshots, and the original viewport/settings/two-entry history before updating. Restored through WebView storage APIs, reloaded, and verified the original Chamber spine index 9, “Mudbloods and Murmurs”: x/y 0, anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, original flow/theme/font scale and both history entries.

All original storage values were restored; normal reopening changed only current-chapter checkpoint timestamps. All 16 native metadata/progress snapshots match their originals. Removed temporary media, the audio blob, fetch wrappers/runtime helpers, the device UI dump and debug-port forward. The corrected build remains installed at the restored position. No database replacement or reboot was needed.

Raw before/after logs, fixture scripts, screenshots, asset hashes and private backups remain ignored under `verification/sol-validation/media-intent-fix-2026-10-02/`.
