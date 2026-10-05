# Selection toolbar shadow workaround — 6 October 2026

The user reported a large black rectangle around the selection actions while resizing text selection on a Mi Pad 6. The supplied picture, `Bugs/photo_2026-10-06_04-12-42.jpg`, shows the rectangle surrounding Pensieve's custom toolbar. Its margins and downward offset closely match the existing blurred shadow's drawing bounds. A shadow/compositing failure is the working diagnosis; it has not been reproduced on that tablet here.

Set `#sel-bar` to `box-shadow: none` in the current and original styles, then synchronized the standalone original shell and Android assets. The rounded background, border and controls remain. Reader JavaScript and native selection handling were not changed.

Validation:

- Existing `verification/verify-selection-toolbar.cjs`: **80 passed, 0 failed**, covering both shells and scroll/paged modes. It exercises real browser text ranges, recoloring, actions, dismissal, scrolling and settled attachment. These are browser assertions, not 80 independent Android end-to-end tests.
- Inspected four browser screenshots at tablet-sized viewports: portrait 900×1440 with both interfaces in Day/scroll, and landscape 1440×900 with both interfaces in Night/paged. Extended real DOM selections from 100 to 180 characters. All four toolbars remained visible and within the viewport with computed shadow `none` and their background/border intact. Native Android handle dragging is not simulated by these checks.
- `./tools/build-reader.sh --offline`: successful. All six APK engine assets match their source and bundled Android files byte-for-byte; the standalone original CSS matches the selectable original CSS. `git diff --check` passes.

The APK is `Pensieve-Reader-Test.apk`, SHA-256 `1fae213ea29458d9ea02ab90edda68ec4f7dc8561de07b8ad17b068f65927525`.

Raw logs, the temporary visual driver, screenshots and geometry are under the ignored `verification/sol-validation/selection-shadow-2026-10-06/` directory. No new permanent test suite was added for this CSS change.

**Mi Pad 6 confirmation is pending.** ADB is unavailable under the user's tablet constraints, so no device installation or native reproduction was performed. Install this APK as an update, select text, drag each endpoint repeatedly, then choose a color and adjust the range again. Confirm whether the black backing is gone and the selection/actions still work. The absence of this artifact in desktop Chromium is not proof of a Xiaomi-specific rendering fix.
