# Library forms and reader defaults — 3 October 2026

The requested settings are for the reader interface. The original white/green stylesheet matches the 13 September entry in `Harry Potter - Hermes/Progress.md` and the maintained `original-theme/reader.css` copy.

## Changes

- Create and rename use the same padded shelf form, with a labeled field, Cancel/primary actions, keyboard submission, trimmed names and disabled blank submission. In landscape, the form scrolls in the available space and prevents Android's full-screen replacement text editor.
- Home, Library, Shelves and the new Settings destination have centered icons/labels, equal portrait widths and a landscape rail. Actual screenshot label centers differ from their icon/tab centers by 0–0.5 screen pixels.
- Settings offers Blue & mint (current) and White & green (original) reader interfaces. The original stylesheet is packaged alongside the current one and selected before first paint. Both use the same engine, book URL/storage origin, reading positions, annotations and per-book Paper/Sepia/Night settings. Android status/navigation bars and icon contrast match the selected interface.
- Default reading margins range from 0–10% per side in 0.5% steps, initially 5%, with a reset action. Native preferences supply a fallback once at reader startup. A saved per-book Appearance margin takes precedence, including 0% and legacy units; using a default does not create a per-book override. Changing the app default takes effect on reopening books without saved choices.

The user confirmed that “book's own margin” means the margin saved in its Appearance menu. Publisher content/layout spacing retains its existing behavior; this feature does not change the reader's existing treatment of publisher body margins or fixed-layout pages.

## Validation

| Check | Result |
|---|---|
| Actual-reader browser assertions | 102/102 passed |
| Same suite against `3c0f656` reader HTML/JS | 36 passed, 66 failed |
| Existing JVM tests | 41/41 passed |
| Offline Android build | Passed |
| Device assertions | 30/30 passed across native controls and reader workflows |
| Installed APK SHA-256 | `36620dafbdb611a25682e429d2f3bed5ce10913fd62edec5d5b971454c14a59e` |

Browser checks execute the reader HTML/CSS/JS and measure real body insets and column layout. They cover scroll/paged modes in current, selectable-original and standalone-original shells; native defaults of 0% and 7.5%, explicit 3%/0%, legacy 0.6, no-native fallback, changing the global default on reopening, persisting an Appearance choice, and invariant chrome through Day/Sepia/Night. Only the native preferences bridge is simulated in the browser.

Device checks use physical taps/typing/Back/rotation plus live WebView inspection. They cover pixel alignment, create/rename/cancel/delete, keyboard handling, four landscape destinations, persisted interface/default settings, actual native default delivery, both reading modes and all reading colors, per-book Appearance priority, theme switching back and fallback restoration. Six packaged and running engine assets match their source hashes, and installed APK bytes match the build. Counts are assertions over workflows, not independent end-to-end tests.

The first landscape inspection exposed Android's full-screen keyboard replacement; the final form prevents it. Partial test-driver records retain keyboard-capitalization, shared-snapshot and offscreen-title, hidden Page-tab and auto-hidden-toolbar targeting corrections; they are excluded from final results. No production defect was inferred from those driver failures.

Restored all 365 original storage values using WebView APIs and verified the exact original chapter, viewport, text anchor, progress, flow/theme/font settings and jump history after reopening. Only two current-chapter checkpoint timestamps changed normally. All 16 native metadata/progress files match the backup. The temporary shelf/choice was removed, global settings were returned to current blue/mint and 5%, and rotation preferences were restored. The updated app is left on Home. No reboot, force-stop or WebView database replacement was used.

Raw/private evidence is ignored under `verification/sol-validation/library-settings-2026-10-02/`. Reproducible browser driver: `verification/verify-app-settings.cjs`. The before run serves archived reader HTML/JS from `3c0f656`, with current unchanged supporting assets, using `SETTINGS_PHASE=before`.

```sh
node verification/verify-app-settings.cjs
JAVA_HOME='/home/technothelon/AI Agents/Z Code/.build-tools/jdk' \
GRADLE_USER_HOME='/home/technothelon/AI Agents/Z Code/Sol/.build-cache/gradle-home' \
ANDROID_USER_HOME='/home/technothelon/AI Agents/Z Code/.build-tools/android-user-home' \
'/home/technothelon/AI Agents/Z Code/.build-tools/gradle-8.9/bin/gradle' \
-p bookshelf-app --offline --no-daemon :app:assembleDebug :app:testDebugUnitTest
```

## Screenshots

- [Aligned navigation](../reference/library-settings-2026-10-02/home.png)
- [Shelf form](../reference/library-settings-2026-10-02/shelf-form.png)
- [Settings during validation](../reference/library-settings-2026-10-02/settings.png)
- [Original reader interface](../reference/library-settings-2026-10-02/original-reader.png)
