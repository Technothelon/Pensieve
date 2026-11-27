/*
 * The app's Ink and Paper themes inside the reader: the Round 1 boards'
 * layout (Ink-Reader, Paper-Reader).
 *
 * reader.html loads this last, for every chrome; it does nothing unless the
 * head script set data-app. It only moves the reader's own controls (a moved
 * node keeps its listeners) and adds a few that call the engine's own
 * functions, so the engine, its settings and Classic's two interfaces stay
 * exactly as they are. reader-app.css dresses the result.
 */
(() => {
  "use strict";
  const app = document.documentElement.getAttribute("data-app");
  if (app !== "ink" && app !== "paper") return;
  const ink = app === "ink";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  const stroke = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

  /* ---------- Top bar: the boards' chevron, and a bookmark beside the menu ---------- */

  const back = $("#btn-back svg");
  if (back) back.innerHTML = `<path d="M15 5l-7 7 7 7" ${stroke} stroke-width="1.9"/>`;
  const more = $("#btn-menu svg");
  if (more) more.innerHTML = '<g fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></g>';

  // The engine already keeps a button with this id in step with the page
  // (.on and aria-pressed whenever the reading position settles or a
  // bookmark is added or removed); the menu's own entry stays as well.
  const topbar = $("#topbar"), menuButton = $("#btn-menu");
  if (topbar && menuButton && !$("#btn-bottom-bookmark")) {
    const bookmark = el("button", "icon-button app-bookmark");
    bookmark.id = "btn-bottom-bookmark";
    bookmark.type = "button";
    bookmark.setAttribute("aria-label", "Add bookmark");
    bookmark.setAttribute("aria-pressed", "false");
    bookmark.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" ${stroke} stroke-width="1.7"/></svg>`;
    bookmark.addEventListener("click", (event) => {
      event.stopPropagation();
      if (typeof toggleBookmark === "function") toggleBookmark();
    });
    topbar.insertBefore(bookmark, menuButton);
  }

  /* ---------- Appearance: one sheet in the board's order, no tabs ---------- */

  const panel = $("#aa-panel"), body = panel && $(".appearance-body", panel);
  if (!body) return;

  const fontRow = $("#font-row");
  const sizeRow = $("#font-pct")?.closest(".setting-row");
  const spacingRow = $("#spacing-val")?.closest(".setting-row");
  const marginRow = $("#margin-pct")?.closest(".setting-row");
  const alignRow = $("#align-row");
  const brightnessRow = $("#brightness-row");
  const themeOptions = $(".theme-options", panel);
  const flowGroup = $(".preset-group", panel);
  if (!fontRow || !sizeRow || !spacingRow || !marginRow || !alignRow || !brightnessRow || !themeOptions || !flowGroup) return;

  // The boards call the reading modes Paper, Sepia and Night, and the flows Scroll and Pages.
  const pageNames = { day: "Paper", sepia: "Sepia", night: "Night" };
  $$(".theme-dot", themeOptions).forEach((button) => {
    const name = pageNames[button.dataset.theme];
    const label = button.querySelector("span:last-child");
    if (name && label) label.textContent = name;
    if (name) button.setAttribute("aria-label", `${name} page`);
  });
  const flowScroll = $("#flow-scroll"), flowPaged = $("#flow-paged"), flowAuto = $("#flow-auto");
  if (flowPaged) flowPaged.textContent = "Pages";
  // Scroll and Pages as on the boards; the reader's Auto (each book's own preference) after them.
  [flowScroll, flowPaged, flowAuto].forEach((button) => button && flowGroup.append(button));
  flowGroup.setAttribute("role", "group");
  flowGroup.setAttribute("aria-label", "Layout");

  const sheet = el("div", "app-sheet");
  function row(label, control, className) {
    const r = el("div", "setting-row app-row" + (className ? " " + className : ""));
    r.append(el("span", "field-label", label), control);
    return r;
  }
  function caption(text) {
    return el("div", "field-label app-cap", text);
  }
  const layoutRow = row("Layout", flowGroup, "app-layout");
  brightnessRow.querySelector(".brightness-label span[aria-hidden]")?.remove();

  if (ink) {
    // Ink: the page swatches on top over a rule, then ruled-off rows of plain labels.
    const swatches = el("div", "app-swatches");
    swatches.setAttribute("role", "group");
    swatches.setAttribute("aria-label", "Page colour");
    swatches.append(themeOptions);
    sheet.append(swatches, fontRow, sizeRow, spacingRow, marginRow, alignRow, layoutRow, brightnessRow,
      el("p", "app-note", "Changes show on the page as you make them."));
  } else {
    // Paper: spaced capitals over each control, fonts as tiles, size on a slider.
    const tiles = el("div", "app-font-tiles");
    tiles.setAttribute("role", "group");
    tiles.setAttribute("aria-label", "Font");
    $$("#font-popover .popover-option").forEach((option) => {
      const tile = el("button", "app-font-tile");
      tile.type = "button";
      tile.dataset.value = option.dataset.value;
      const face = el("b", null, "Aa");
      // "Original" is the book's own type, which the sheet cannot show; the app's serif stands in.
      if (option.dataset.value !== "book") face.style.fontFamily = option.style.fontFamily;
      tile.append(face, el("span", null, option.textContent.trim()));
      tile.addEventListener("click", () => {
        if (typeof setFontFamily !== "function") return;
        setFontFamily(tile.dataset.value);
        refreshSettingsUi();
      });
      tiles.append(tile);
    });

    const sizeValue = el("span", "app-value");
    const sizeHead = el("div", "app-head");
    sizeHead.append(caption("Text size"), sizeValue);
    const size = el("input", "app-range");
    size.type = "range";
    size.id = "app-text-size";
    size.min = "0";
    size.max = String(FONT_STEPS.length - 1);
    size.step = "1";
    size.setAttribute("aria-label", "Text size");
    let sizeFrame = 0;
    size.addEventListener("input", () => {
      paintRange(size);
      cancelAnimationFrame(sizeFrame);
      sizeFrame = requestAnimationFrame(() => {
        const next = FONT_STEPS[Number(size.value)];
        if (next != null && Math.abs(next - fontScale) > 0.005) {
          setFontScale(next);
          refreshSettingsUi();
        }
      });
    });
    const sizeSlider = el("div", "app-slider");
    sizeSlider.append(el("span", "app-small-a", "A"), size, el("span", "app-big-a", "A"));
    sizeSlider.firstChild.setAttribute("aria-hidden", "true");
    sizeSlider.lastChild.setAttribute("aria-hidden", "true");
    sizeRow.hidden = true;

    const pair = el("div", "app-pair");
    pair.append(spacingRow, marginRow);

    const pages = el("div", "app-block");
    pages.append(caption("Page"), themeOptions);

    // A small and a large sun either side of brightness, as the two A's stand by text size.
    const sun = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="4" ${stroke} stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" ${stroke} stroke-width="1.8"/></svg>`;
    const brightSlider = el("div", "app-slider");
    brightSlider.innerHTML = sun(15);
    brightSlider.append($(".brightness-wrapper", brightnessRow));
    brightSlider.insertAdjacentHTML("beforeend", sun(22));
    const brightBlock = el("div", "app-block");
    brightBlock.append(caption("Brightness"), brightSlider);
    brightnessRow.hidden = true;

    const sizeBlock = el("div", "app-block");
    sizeBlock.append(sizeHead, sizeSlider);
    const fontBlock = el("div", "app-block");
    fontBlock.append(caption("Font"), tiles);
    fontRow.hidden = true;

    sheet.append(fontBlock, sizeBlock, pair, row("Alignment", $("#align-group"), "app-align"), pages, layoutRow, brightBlock);
    // The hidden rows keep their controls in the page for the engine's own lookups.
    sheet.append(fontRow, sizeRow, brightnessRow);
    alignRow.hidden = true;
    sheet.append(alignRow);
  }

  // Brightness keeps the reader's own range, drawn as the boards' slider in both themes.
  const brightness = $("#brightness");
  brightness?.classList.add("app-range");
  brightness?.addEventListener("input", () => paintRange(brightness));

  body.prepend(sheet);
  $$("[data-appearance-page]", panel).forEach((page) => { page.hidden = true; });
  panel.classList.add("app-sheet-ready");

  /* ---------- Keep the added controls in step with the engine ---------- */

  function paintRange(input) {
    const min = Number(input.min) || 0, max = Number(input.max) || 100;
    const value = Math.max(min, Math.min(max, Number(input.value)));
    input.style.setProperty("--fill", `${((value - min) / Math.max(1, max - min)) * 100}%`);
  }
  function sync() {
    const chosen = $("#font-popover .popover-option.active")?.dataset.value || "book";
    $$(".app-font-tile", sheet).forEach((tile) => {
      const on = tile.dataset.value === chosen;
      tile.classList.toggle("on", on);
      tile.setAttribute("aria-pressed", String(on));
    });
    const size = $("#app-text-size", sheet);
    if (size && typeof fontScale === "number") {
      let index = 0;
      FONT_STEPS.forEach((step, i) => {
        if (Math.abs(step - fontScale) < Math.abs(FONT_STEPS[index] - fontScale)) index = i;
      });
      if (size.value !== String(index)) size.value = String(index);
      size.setAttribute("aria-valuetext", $("#font-pct")?.textContent || "");
      paintRange(size);
    }
    const sizeValue = $(".app-value", sheet);
    if (sizeValue) sizeValue.textContent = $("#font-pct")?.textContent || "";
    if (brightness) paintRange(brightness);
  }
  let frame = 0;
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync); };
  const observer = new MutationObserver(schedule);
  observer.observe($("#font-pct"), { childList: true, characterData: true, subtree: true });
  observer.observe($("#font-popover"), { attributes: true, attributeFilter: ["class"], subtree: true });
  observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  sync();
})();
