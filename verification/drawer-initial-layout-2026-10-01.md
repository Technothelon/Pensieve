# First-opening drawer layout — 1 October 2026

## Defect and change

The initial `<aside id="toc" hidden>` matched the global `[hidden] { display:none!important }` rule. It overrode the drawer's `display:flex`/`visibility:hidden` CSS. Before the first opening, the drawer, track and Contents rows had zero geometry; retaining layout only worked after `setDrawerOpen()` removed `hidden`.

Removed the drawer's initial `hidden` attribute in both shells and Android assets. It now participates in layout from the initial HTML/CSS, with `visibility:hidden`, `pointer-events:none`, `inert` and `aria-hidden="true"` while closed. Opening makes it visible, restores pointer interaction and removes inert/accessibility hiding; closing restores those guards. `setDrawerOpen()` updates these states together with the backdrop before playback or rendering callbacks. It no longer writes the drawer's `hidden` property. `isDrawerOpen()` remains the sole open-state predicate.

Corrected the CSS comment that previously claimed opening could never pay first-layout costs. The drawer's structure and lists populated during startup now have layout before first opening. Contents is still rebuilt on opening, and new/dirty Highlights and Bookmarks still require layout. This change brings structural layout into startup; it does not make content population free.

## Interaction and geometry verification

`verify-drawer-initial-layout.cjs` runs the actual reader in Chromium using the local Maleficent fixture. It checks both shells at 400px and 900px widths, with empty lists and seeded storage containing 100 highlights/50 bookmarks. Three fresh reader contexts per combination give 24 first openings. Separate JavaScript-disabled pages verify the initial HTML/CSS behavior before any reader code executes.

Checks establish nonzero drawer/track/Contents-row geometry before the first opening; initial and round-trip inert/ARIA state; first/repeat geometry; correct dynamically rendered list counts; and scrollable list layout. Keyboard/tap checks run before any opening and again after adding new entries and closing:

- Real Tab and Shift+Tab skip the whole closed drawer between temporary focus sentinels.
- Every drawer button/link rejects direct programmatic focus while closed.
- Browser hit testing at control rectangles returns an element outside the drawer.
- A real touchscreen tap at the close-control rectangle generates no drawer click and cannot open it.
- Open controls are keyboard reachable as a positive control.
- Real Escape while the close button has focus closes the drawer and clears drawer focus while retaining layout.

The pre-fix run had 160 passing and 108 failing assertions. The failures include repeated zero-geometry checks and the newly required interaction-state flags, not 108 distinct defects. With the fix, all 268 passed. Closed-control keyboard and tap checks passed in both shells and with dynamically populated lists.

## First opening measured separately

Each fresh context measures first opening, a repeat opening, and an opening after adding 80 highlights/40 bookmarks and marking both lists dirty. Metrics are Chrome DevTools `Performance` deltas over the production `openDrawer()` call and two animation frames. Existing chapter preparation and fonts settle before sampling. Raw data also records synchronous callback duration, style duration/count and the two-frame elapsed time. The table shows page layout duration in milliseconds: medians of three samples per cell.

| Shell | Width | Initial highlights/bookmarks | First before | First after | Repeat after | Dirty-list opening after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| HP-Library | 400 | 0/0 | 2.66 | 0.66 | 0.63 | 5.77 |
| HP-Library | 400 | 100/50 | 9.51 | 5.83 | 0.56 | 9.02 |
| HP-Library | 900 | 0/0 | 2.49 | 0.70 | 0.59 | 5.55 |
| HP-Library | 900 | 100/50 | 9.62 | 8.56 | 0.61 | 6.67 |
| original-theme | 400 | 0/0 | 2.49 | 0.67 | 0.61 | 6.18 |
| original-theme | 400 | 100/50 | 11.60 | 8.53 | 0.57 | 9.53 |
| original-theme | 900 | 0/0 | 2.61 | 0.71 | 0.62 | 5.91 |
| original-theme | 900 | 100/50 | 11.26 | 8.49 | 0.62 | 9.23 |

Every dirty-list opening still produced a measured layout. The synchronous first-opening callback was approximately 0.9–3.0ms after the change; first-opening elapsed time through two frames was approximately 27.5–30.1ms. Those frame timings are not proof of a physical-screen paint deadline. These are small desktop Chromium samples, not phone timings or a guarantee of identical speed on other hardware. The separate first/repeat/content measurements and before-opening geometry establish the change's scope.

## Related regressions and Android artifact

| Script | Passed assertions |
| --- | ---: |
| `verify-drawer-initial-layout.cjs` | 268 |
| `verify-drawer-lifecycle.cjs` | 50 |
| `verify-widget-playback.cjs` | 122 |
| `verify-drawer-swipe-and-paged.cjs` | 58 |
| `verify-muse-fixes.cjs` | 125 |
| Total this round | 623 |

Zero failures. The lifecycle suite's initial Escape assertion was updated to expect a drawer that is already laid out. Existing rapid toggles, backdrop/Back behavior, toolbar deadlines, swipe/paged interaction, playback suppression, late widget loading and asynchronous native permission checks remain green. These counts combine repeated browser assertions, instrumented media/integration checks and static checks; they are not 623 independent end-to-end scenarios.

Offline Android `assembleDebug`, JavaScript syntax, Git whitespace checks and shared-script parity passed. All five packaged engine assets in `Pensieve-Reader-Test.apk` match primary source. ADB lists no device, so this round did not install the APK or run physical-phone input/performance tests.

Raw assertions and all timing samples are ignored under `verification/sol-validation/drawer-initial-layout/results-before.json` and `results-after.json`. Related regression/build logs use the `drawer-initial` prefix under `verification/sol-validation/`.
