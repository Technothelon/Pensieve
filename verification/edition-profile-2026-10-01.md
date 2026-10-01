# Enhanced HP edition identification — 1 October 2026

## Change

The title check applied enhanced-publisher formatting to ordinary books named Harry Potter and missed enhanced books with renamed/localized titles. The reader now identifies the edition from the OPF manifest it already parses when opening a book. It requires both:

- The distinctive `HarryPotterFawkes` font resource.
- An HP moment bundle named `B<1–7>C<chapter>M<moment>…wdgt`, containing a package resource.

Both supplied enhanced editions contain this combination. A font alone, widget alone, generic iBooks bundle or title does not select the profile. Matching handles URL-encoded names and extension case; a malformed escape cannot abort book loading.

`isEnhancedHPEdition` is assigned during the existing manifest loop, before chapter loading. All active and prepared chapters reuse it, including chapters with no widget, drop cap or iBooks stylesheet. Front-matter eligibility uses the same decision. Removed the unused per-chapter detection and the title gate.

No additional manifest pass, resource fetch or scrolling check was added. Heading sizes/fonts, paragraph/drop-cap rules and quill-note treatment are unchanged. The converter's contents-page design and imported EPUB files are unchanged. Existing imports do not need conversion or reimport; the updated engine reads their package when opening them. Both shells and Android engine assets are synchronized.

This is recognition of the supplied publisher package signatures. A differently repackaged edition that removes or renames these signatures would need a supported explicit package marker or another verified signature.

## Behavioral verification

`verify-edition-profile.cjs` loads the actual reader in Chromium with container, OPF, navigation, three XHTML chapters and a loadable widget document. There are nine synthetic package cases and six fixtures using manifest resources read directly from the supplied sample EPUBs. The latter use synthetic chapters to isolate edition styling; they are not full rendering tests of those six books or fresh Android imports.

Synthetic cases: enhanced and ordinary editions with exactly the same title; renamed enhanced edition; font only; HP widget only; generic iBooks widget with an HP font; misleading resource names; encoded names; and a malformed escape. Sample manifests: enhanced Sorcerer's Stone and Chamber of Secrets; Abundance; The Making of the Atomic Bomb; The Maleficent Seven; and Frankenstein.

The enhanced/ordinary/renamed cases open cold in both scroll and paged modes. Other cases open cold in paged mode and switch to scroll. Both reader shells run every case: 36 reader loads, 432 assertions. Assertions check computed heading sizes, chapter-number sizes, font family, alignment, quill-note background, marker-less front-matter cleanup, TOC chapter selection, Back, mode changes, active/prepared frame consistency and actual widget-document loading through the production mount function. Changing the title after package loading cannot change later chapter styling. Request logs verify one container/OPF read per opening and no reads of signature resources for detection.

Before the production change, this suite failed 276 assertions. These were repeated manifestations across fixtures and flows, not 276 independent defects. After the change, all 432 passed. Enhanced and ordinary fixture screenshots were inspected. The image-paragraph suite now carries the package signatures for its enhanced fixture and explicitly checks that each fixture uses its intended profile.

| Script | Passed assertions |
| --- | ---: |
| `verify-edition-profile.cjs` | 432 |
| `verify-image-paragraphs.cjs` | 392 |
| `verify-drawer-lifecycle.cjs` | 40 |
| `verify-widget-playback.cjs` | 114 |
| `verify-drawer-swipe-and-paged.cjs` | 58 |
| `verify-muse-fixes.cjs` | 125 |
| `verify-muse-three-frames.cjs` | 10 |
| `verify-muse-timing.cjs` | 96 |
| `verify-swipe-freeze-and-prefetch.cjs` | 18 |
| `verify-system-hardening.cjs` | 64 |
| Total | 1,349 |

Zero failures. The totals mix browser assertions, instrumented media/integration checks and inherited static checks; they are not 1,349 independent end-to-end tests. The static assertion that previously required the title gate was updated.

Offline Android `assembleDebug` passed. All five engine files packaged in `Pensieve-Reader-Test.apk` match primary source, and the shared scripts match both shells. JavaScript syntax and Git whitespace checks passed. Source review confirmed no formatting CSS or converter changes.

ADB reports no connected device. This round did not install the APK or perform physical-phone/WebView testing. The rebuilt APK is available locally.

Raw fixtures, sample manifest metadata, screenshots and before/after results are ignored under `verification/sol-validation/edition-profile/`. Build and regression logs use the `edition` prefix under `verification/sol-validation/`.
