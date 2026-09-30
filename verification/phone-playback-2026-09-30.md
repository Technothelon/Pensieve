# Android drawer playback verification — 30 September 2026

Build under test: `140de0a` (`Pensieve-Reader-Test.apk`, package `com.bookshelf.reader.parity`).

Device: LXX522, Android 15 / API 35, Android System WebView 153.0.8010.36. Updated the existing debug installation with `adb install -r`; retained the imported books. The installed APK is byte-for-byte identical to the local APK, and all five packaged engine files match Sol's source.

## Completed checks

| Scenario | Result and evidence |
| --- | --- |
| Chamber of Secrets, Howler widget: normal playback | Actual native-resolved MP4s decoded successfully. Playback time and `getVideoPlaybackQuality().totalVideoFrames` advanced; media methods were not mocked. |
| Drawer opening and continued suppression | A physical Contents tap paused playback. During a four-second hold, playback time remained at 0.1027 seconds and decoded frames remained at 2,741. |
| Actual Android background / foreground | Home followed by selecting the app in Recents preserved the open drawer and paused playback. Native app-visibility state changed to false, then true. |
| Actual screen off / unlock | Screen-off revoked permission; the first completed unlock restored the foreground while keeping the drawer open and playback paused. Closing the drawer resumed decoding (2,748 to 2,778 frames over the sampled interval). |
| Widget document loads behind open drawer | Reloaded the real authored Howler iframe while the drawer remained open. Its load event observed the drawer open and playback permission false. Both MP4s stayed paused at time zero, including a subsequent three-second hold. Closing the drawer resolved their native sources and decoded 33 frames each in the sample. |
| Native media resolution completes after drawer opens | Delayed delivery of the original successful native MP4 fetch Responses, reopened the drawer, then released those Responses. Both videos remained paused at time zero after resolution and during a three-second hold. Closing the drawer resumed real decoding. |
| Outgoing chapter retained as a prepared neighbor | Selected the next chapter through the real Contents UI. The retained Howler document lost permission. Direct playback retries and its widget resize callback left playback paused, with time and frame counts unchanged. Returning through Contents restored eligibility. |
| Sorcerer's Stone, Privet Drive widget | Actual eight-second MP4 loop decoded successfully. Drawer opening paused it at 5.0142 seconds / 2,237 frames. Four physical drawer-tab swipes, a Home/Recents cycle, screen-off and manual unlock left these values unchanged. Closing the drawer after unlock resumed playback and advanced decoding to 2,270 frames. |

No app crash entries were present in the captured process crash log.

## Test boundaries

The main playback, drawer, tab, chapter-selection and Android lifecycle interactions used the installed app, existing imported EPUB content and physical ADB input events. CDP inspected live state. Sorcerer's Stone's initial widget positioning used `scrollIntoView()` as setup.

Two supplementary checks intentionally controlled an asynchronous path: reloading an authored widget while the drawer was open, and temporarily delaying delivery of real native fetch Responses. The latter retained the real native asset reads, successful responses, media methods and MP4 decoder; it did not substitute media bytes or fake playback. The temporary fetch wrapper was removed after the check.

These checks cover drawer playback suppression on this device and these widgets. They do not test fresh EPUB import, every book/widget, audible output, or the separate unconfirmed translucency issue. They are additional device evidence, not additions to the reported 485 browser/static assertion count.

## Artifacts and cleanup

Raw state samples, screenshots, device scripts, APK identity checks and local backups are in the ignored directory `verification/sol-validation/phone-2026-09-30/`.

The original APK and WebView reading-state data were saved locally before the update. A post-test backup was also saved. Restored the original WebView local-storage database with the app stopped and verified all 11 files against the original backup; imported book content was untouched.

The subsequent cold-start verification exposed a separate startup failure: Android refused to launch Pensieve's sandboxed WebView renderer services, logging `Unable to launch app ... for service ...: process is bad`. The WebView remained black, with no document title and no responding JavaScript runtime. Its LevelDB recovery log was normal. The same startup failure occurred with the known-working post-test database, ruling out the original reading-position values as its cause. Reinstalling the identical APK in place did not clear the OS refusal.

After the user approved a device reboot, Android launched the renderer normally again. Both books reopened successfully from the restored database: Sorcerer's Stone at spine index 20, and Chamber of Secrets at spine index 8. Chamber's Howler holder was at exactly the original viewport coordinate, `1225.5146484375px`, confirming the original reading position rather than only its chapter. Its progress snapshot also exactly matched the initial `0.07270137024105149` fraction. Regenerated both native bookshelf progress snapshots from the restored reader state.

Verified the running engine after recovery still matches the committed source SHA-256, `1351d9cc71da436bf3d3e08e331f833bfc5d482a3e9a84077549e3db8a8ef304`. The updated APK remains installed; the phone is left in Chamber of Secrets at the original position. The temporary response-delay instrumentation is gone, and the test's ADB debug-port forward was removed. No reader-engine changes were made during this verification.

All targeted playback checks and reading-position cleanup are complete. The separate OS renderer-start refusal and its reboot recovery are recorded here; this session did not change native renderer failure handling.
