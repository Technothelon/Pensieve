# Physical Android verification — 2 October 2026

Tested the reader at `a1294f7`, including the pending edition-detection (`8f65e15`), shared drawer visibility (`26a4135`) and initial drawer layout (`a1294f7`) changes.

**Result: the targeted drawer and edition checks passed. Supplementary repeated chapter navigation exposed one reproducible playback defect, recorded below and left outstanding. This is not an overall clean test result.** No reader source was changed during this verification.

Follow-up: the defect recorded here was subsequently [fixed and reverified on the phone](media-visibility-2026-10-02.md). The findings below preserve this earlier build's results.

Device: LXX522, Android 15 / API 35, System WebView 153.0.8010.36. Updated the existing debug package `com.bookshelf.reader.parity` in place. Its eight imported books were retained. The installed APK matches `Pensieve-Reader-Test.apk` byte-for-byte (SHA-256 `c37f7e531fceacf775befff6babbcb9a0a1d2f423ab1ba2fd40701ae3294d779`). All five running engine assets match the APK and Android source assets.

## Drawer behavior and access

| Check | Device evidence |
| --- | --- |
| Initial layout before first opening | Previous build: `hidden=true`, `display:none`, zero width/height. Updated build: `hidden=false`, `display:flex`, width 381.18 CSS px, height 941.18 CSS px, track height 808.36 px and Contents-row height 46.50 px while closed. Three additional fresh documents confirmed nonzero layout before their first opening. |
| Closed controls | `visibility:hidden`, `pointer-events:none`, `inert=true`, `aria-hidden=true`. All 29 drawer focus targets rejected direct focus. Real CDP Tab and Shift+Tab skipped the closed drawer between temporary external focus buttons. Hit testing excluded its row; a physical tap at that row's coordinates activated no drawer control. |
| Opening and keyboard access | Physical Contents tap showed drawer/backdrop together, cleared inert and set `aria-hidden=false`. Tab entered the open drawer. Escape from its focused control closed both surfaces. |
| Already closed Escape/Back | Repeated Escape and the reader's closed Back handler caused zero calls to `resumeVisibleWidgets()`. |
| Rapid opening/closing | Same-task open → close → open used the production functions in the installed WebView. State matched immediately at all three steps and remained paired beyond the obsolete frame/timer window. |
| Physical closure | Close button, uncovered backdrop and actual Android Back closed both surfaces. Back preserved the chapter. |
| Toolbar timing | Actual 4.5-second deadlines kept the toolbar visible with the drawer open and hid it after closure. No clock was mocked. |
| Chapter selection and history | A physical Contents row navigated from Chamber spine index 9 to 8 with both surfaces closed. Actual Android Back returned to index 9 and its original position. |

The drawer script completed 18 behavioral assertions. Keyboard events came from CDP's input API; they were not DOM `dispatchEvent()` substitutes or a test with a physical keyboard. Android Back, taps and Home/Recents interactions used ADB device input.

## Phone layout measurements

First physical opening after the update accumulated 1.06ms of page layout across two layout events. The previous build's single first-opening sample accumulated 4.29ms across one event, but it used a direct production-function call rather than a physical tap. These samples are not a controlled speedup benchmark.

Separately measured three fresh updated reader documents, allowing neighbor preparation/fonts to settle before the first opening. All openings used production functions, with layout metrics collected through two animation frames. These are aggregate WebView page metrics, not drawer-only CPU time or tap-to-paint latency.

| Opening type | Median layout time | Range, three samples |
| --- | ---: | ---: |
| First opening, actual saved annotations/bookmarks | 1.71ms | 1.69–2.24ms |
| Repeat opening | 2.66ms | 1.64–2.88ms |
| Opening after adding 100 highlights / 50 bookmarks | 20.09ms | 19.60–22.11ms |
| Repeat after those lists were populated | 1.44ms | 1.42–1.53ms |

The large lists were temporary in-memory fixtures rendered by the actual list functions; they were never saved as user annotations. Their 100/50 rendered row counts were checked and the original arrays restored. Early samples taken during neighbor preparation showed additional layout work; those samples are retained separately and excluded from this table. Pre-layout fixes the zero-size first-opening gap; dynamic population still has a measurable cost.

## Real widget playback

Chamber's authored Howler widget used the actual native asset reads, MP4 bytes, media methods and Android decoder. The playback script completed 13 assertions:

- Playback time and decoded frame counts advanced before opening. A physical drawer opening paused the videos. Direct play retries, widget resize, `resumeVisibleWidgets()` and replay callbacks could not restart them behind the drawer.
- Actual Home/Recents background and foreground preserved the open drawer and suppression. App visibility changed false → true. In one sampled hold, the looping video's time remained 1.390829s and decoded frame count remained 1,247 throughout retries and the lifecycle cycle.
- Reloading the real authored widget behind the open drawer left both videos paused at time zero, including another actual background/foreground cycle. Closing the drawer resumed decoding.
- A temporary scheduler wrapper delayed delivery of successful native `200 video/mp4` Responses. Reopened the drawer before releasing the original Responses. After source assignment and poster-frame loading, both videos remained paused at time zero; stable samples showed no playback advancement. Closing the drawer restored decoding.
- A retained outgoing chapter rejected direct play and resize retries while inactive, with unchanged playback time and frame counts.

Blob assignment can decode a still/poster frame while media remains paused. The native-response assertion initially treated that as playback; corrected it to sample after readiness settles and require paused state, time zero and no subsequent frame advancement. The original failed attempt is retained locally. This was a test correction, not a reader fix.

## Enhanced edition decision

Opened the two existing enhanced HP books and the ordinary *The Fork, the Witch, and the Worm* through the native bookshelf. Both HP packages received `isEnhancedHPEdition=true`; the ordinary package received false. Active and prepared chapter body classes agreed with that decision.

Chamber's actual chapter heading retained the approved Fawkes family, centered alignment and 1.9× body-size ratio; its chapter number retained the 1× ratio. Temporarily changing each loaded title, then selecting front matter and prose through Contents, did not alter the stored edition decision. The ordinary book stayed generic even with a temporary Harry Potter title. Titles were restored afterward.

Physical Appearance → Page → Paged/Scroll controls, drawer opening and actual Android Back worked for all three books without changing their edition profile. Original book settings and positions were restored. There were 28 distinct edition/restoration assertions, executed 30 times because two ordinary-book setup assertions were repeated. This is not a test importing an ordinary Harry Potter edition; same-title packages before initial parsing remain covered by the existing browser fixtures.

## Outstanding defect: hidden prepared document pauses active media

**Reproduced on the phone.** Start with Chamber's Howler visible and playing. Select the adjacent chapter through Contents, then return through Contents or Back. A first TOC return and a first Android Back return played correctly. On a later TOC return, both videos started, then paused again while the drawer was closed and the active widget remained eligible.

The failed repetition captured video 1 at 3.188497s / 82 frames and video 2 at 1.512177s / 78 frames, both paused. The app and document were visible, the widget was in `VISIBLE_WIDGETS`, and its live permission getter was true.

Two subsequent diagnostic runs reproduced the pause. A wrapper around the real pause method confirmed an app-level pause with permission still true. A separate wrapper around `pauseAllMedia()` identified its caller:

```text
pauseAllMedia
XMLDocument.<anonymous> — reader.js:150
current=8, drawer=false, appVisible=true, document.hidden=false,
activeNavigation=null
```

`installNativeMedia()` currently reacts to a nested document becoming hidden with `if (doc.hidden) pauseAllMedia()`. When a prepared/retired document becomes hidden during frame reuse, this pauses media across the reader, including the active chapter. No eligibility transition then restarts that active widget, leaving a still frame. This also explains the earlier isolated paused-widget setup observation.

The same nested-document handler is present in the saved pre-update APK. Its implementation predates this update; this session did not reinstall the old APK to reproduce the scenario there.

Recommended next fix: make a nested document's visibility callback pause its own media/subtree, while retaining reader-wide suppression for actual app/page hiding. Add a regression where a hidden prepared document delivers its visibility callback after another chapter becomes active; verify active MP4 playback continues, and open-drawer/background suppression remains intact. The defect is **not fixed** in the installed build or this report commit.

## Restoration and boundaries

Saved the pre-update APK, complete WebView/shared-preference archive, all eight native metadata/progress pairs and all 346 local-storage entries before testing. Restoration used the live WebView storage API; no LevelDB files were replaced.

Restored all 346 original entries, then reloaded the reader to verify persisted state. Only Chamber's ordinary position timestamp changed on reopening. All 16 native metadata/progress JSON snapshots match their pre-test values. The final Chamber state exactly matches the original spine index 9, “Mudbloods and Murmurs”: scroll x/y 0, anchor offset 1 at viewport y 230.7352752685547px, widget y 39285.51171875px, progress fraction 0, original flow/theme/font scale and empty jump history. The updated app remains installed at that position.

Removed temporary focus buttons, media/function wrappers, title overrides and list fixtures. Removed the debug-port forward and device UI dump. No Pensieve entries appeared in the recent crash buffer; no reboot was required.

These are device integration checks against existing imported books. Supplementary rapid toggles, large lists, widget reloads and response delivery were controlled through CDP. They do not cover fresh EPUB import, all widgets/books, audible output, screen locking this round, or the deferred translucency report. Passed assertion counts do not erase the separate reproduced re-entry failure above.

Raw scripts, state samples, failed attempts, screenshots, measured timings and private local backups remain ignored under `verification/sol-validation/phone-2026-10-02/`.
