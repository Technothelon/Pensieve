# Modern library menus and dialogs — 13 October 2026

The book’s three-dot menu, sorting, shelf management and colour management used default Android list/alert dialogs. Their flat rows, default button styling and inconsistent spacing did not match Pensieve’s rounded library cards.

## Changes

- Added `LibraryDialog`, the common native menu/form/confirmation surface: library colours, rounded outline, serif heading, aligned vector icons, ripple feedback and labelled Close control. Rows wrap long labels, expose button/checkable state to accessibility, and have at least 60 dp touch height. Form actions retain 48 dp targets.
- Grouped book actions into annotation import/export, shelf membership and removal. Membership has a separate check indicator and selected-row treatment. The selected book title and author identify the menu.
- Migrated sorting, shelf actions, book removal, colour replacement and annotation-deletion confirmations. Shelf deletion now requires confirmation and explains that its books remain in the library.
- Reused the same shell for shelf creation/renaming and colour editing. Colour replacement shows actual swatches; Settings uses aligned edit/remove icons. Colour validation appears inline rather than in an Android error popup.
- Kept forms/lists scrollable, with a 440 dp maximum width and a screen-height limit. The heading scrolls with the content, while action buttons stay visible. Very short windows reduce vertical spacing and field padding so a landscape keyboard cannot hide every input. Activity destruction dismisses attached dialogs.
- Replaced the reader’s remaining JavaScript `confirm()` for deleting an unplaced annotation with the existing themed annotation dialog. Cancel returns to its note; Escape/Android Back cancel without deleting. Initial focus is synchronous. Both reader shells and packaged assets match.

Android’s document picker remains the system picker. The reader keeps its selected interface theme.

## Validation

- Offline Android build and **50 JVM tests** passed (zero failures/errors/skips).
- **165 browser assertions** passed, including **24 new confirmation assertions** across both reader shells and scroll/paged modes. These check persistence before confirmation, Cancel, Escape, Back, keyboard focus and explicit deletion. The other assertions cover existing annotation/selection/transfer behaviour.
- **43 phone assertions** exercised UI workflow sequences and display configuration, followed by **9 final restoration/identity assertions**: **52 passed**. These are assertion counts within workflows, not 52 independent end-to-end tests.
- Physical phone: Lava LXX522 / Android 15. Checks used actual taps, text entry, native menus, file-picker cancellation, Android Back and live WebView storage. No original book was opened for reading during this round.
- Sorting persisted its checked choice. A temporary shelf was created, renamed, assigned/unassigned and deleted. Cancel/Back retained books and shelves. Temporary colours exercised invalid input, editing with stable identity, replacement preserving a fixture note, and confirmed deletion of fixture annotations.
- A prepared temporary book and twelve temporary shelves exercised long titles/list scrolling. Import reached the native file picker and cancellation returned to the library; export opened the selected book’s transfer sheet. This checks routing, not a fresh EPUB import.
- Verified actual landscape orientation at **130% system font scale**, then typed into the shelf form while the keyboard was open and cancelled without saving. The original layout clipped its controls; scrolling the heading alone was insufficient, so compact spacing was also added. Final screenshots show the input and both buttons above the keyboard.
- The reader confirmation was also exercised on the phone using a disposable unplaced annotation: physical Back/Cancel preserved its note, and explicit Delete removed it. The temporary book was then removed through the new menu.
- Visually inspected book, sorting, shelf, colour, confirmation and compact-keyboard screenshots. All **13 packaged engine assets** match source. JavaScript syntax, source-copy parity and Git whitespace checks passed.

Early test attempts and corrections are retained in the ignored evidence directory. The rename assertion initially assumed the keyboard would preserve exact casing; the saved name was correct apart from capitalization. Landscape retries explicitly check orientation because bringing the launcher forward can reset rotation. Final assertions use verified orientation rather than assuming it from a settings write.

## Data preservation and delivery

A fresh private backup was made before installing the update. Restored all **400 original WebView values** through the WebView API and verified exact equality after a cold reopen. All **1,333 original book files**, including metadata and reading progress, retain identical hashes. Original shelves and native preference values match their backup; WebView reserialized its preference XML with identical parsed values. The test-created sort preference was removed to restore the original implicit default. Temporary books, shelves, colours, annotations and debug forwarding were removed. Original phone rotation/font settings were restored.

The app was backgrounded and stopped using `am kill` only for preference restoration. **No force-stop or reboot** was used. Pensieve remains installed at Library, with nine original books and The Dragonbone Chair selected.

Final APK: `Pensieve-Reader-Test.apk`
SHA-256: `211c6d9cd5f718878efbe1f2e84f81752e418fe8f85e910a3ffe6ae3789a34a2`
Installed APK hash matches the local file.

Raw device drivers, snapshots, screenshots, backup, logs and assertion records: ignored `verification/sol-validation/modern-dialogs-2026-10-13/`; build/browser logs are the adjacent `modern-dialogs-build.log` and `modern-dialogs-browser.log`.
