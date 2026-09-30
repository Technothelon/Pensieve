/* Interaction layer for the reader chrome. Loaded after the rendering engine. */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (
    selector,
    root = document,
  ) => [...root.querySelectorAll(selector)];
  const aaPanel = $("#aa-panel");
  const settingsScrim = $("#settings-scrim");
  const searchOverlay = $("#search-overlay");
  const searchInput = $("#search-input");

  function setPressed(buttons, active) {
    buttons.forEach((button) => {
      const on = button === active;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function syncPresets() {
    const spacing = Number($("#spacing")?.value);
    const margin = Number($("#margin")?.value);
    for (const [attribute,value] of [["spacing",spacing],["margin",margin]]) {
      const buttons=$$(`[data-${attribute}]`);
      const match=buttons.find(button=>Math.abs(Number(button.dataset[attribute])-value)<.001);
      setPressed(buttons,match);
      const legend=buttons[0]?.closest('fieldset')?.querySelector('legend');
      if (legend) {
        let custom=legend.querySelector('.preset-custom');
        if (!custom) { custom=document.createElement('span');custom.className='preset-custom';legend.append(custom); }
        custom.textContent=match?'':`Custom · ${attribute==='margin'?Math.round(value*100)+'%':value}`;
      }
    }
  }

  function showAppearancePage(name) {
    const fp = $("#font-popover");
    if (fp) {
      fp.hidden = true;
      $("#font-trigger")?.setAttribute("aria-expanded", "false");
    }
    $$("[data-appearance-tab]").forEach((button) => {
      const active = button.dataset.appearanceTab === name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    $$("[data-appearance-page]").forEach((page) => {
      const active = page.dataset.appearancePage === name;
      page.classList.toggle("active", active);
      page.hidden = !active;
    });
  }

  function closeAppearance() {
    aaPanel.hidden = true;
    settingsScrim.classList.remove("open");
    settingsScrim.hidden = true;
    $("#btn-font")?.classList.remove("active");
    const fp = $("#font-popover");
    if (fp) {
      fp.hidden = true;
      $("#font-trigger")?.setAttribute("aria-expanded", "false");
    }
  }

  function syncAppearanceVisibility() {
    if (!aaPanel.hidden) {
      settingsScrim.hidden = false;
      requestAnimationFrame(() => settingsScrim.classList.add("open"));
      syncPresets();
      $("#btn-font")?.classList.add("active");
    } else {
      settingsScrim.classList.remove("open");
      settingsScrim.hidden = true;
      $("#btn-font")?.classList.remove("active");
    }
  }

  $$("[data-appearance-tab]").forEach((button) =>
    button.addEventListener(
      "click",
      () => showAppearancePage(button.dataset.appearanceTab),
    )
  );
  $$("[data-spacing]").forEach((button) =>
    button.addEventListener("click", () => {
      setSpacing(Number(button.dataset.spacing));
      refreshSettingsUi();
      syncPresets();
    })
  );
  $$("[data-margin]").forEach((button) =>
    button.addEventListener("click", () => {
      setMarginScale(Number(button.dataset.margin));
      refreshSettingsUi();
      syncPresets();
    })
  );

  $("#aa-close")?.addEventListener("click", closeAppearance);
  settingsScrim?.addEventListener("click", closeAppearance);
  new MutationObserver(syncAppearanceVisibility).observe(aaPanel, {
    attributes: true,
    attributeFilter: ["hidden"],
  });

  $("#toc-close")?.addEventListener(
    "click",
    () => typeof closeDrawer === "function" && closeDrawer(),
  );
  $("#search-close")?.addEventListener("click", () => {
    searchInput?.blur();
    searchOverlay.hidden = true;
    if (typeof cancelSearch === "function") cancelSearch();
  });
  $("#btn-bottom-bookmark")?.addEventListener("click", () => {
    if (typeof toggleBookmark === "function") toggleBookmark();
  });

  $$("#drawer-tabs button").forEach((button) =>
    button.addEventListener("click", () => {
      $$("#drawer-tabs button").forEach((tab) =>
        tab.setAttribute("aria-selected", String(tab === button))
      );
    })
  );

  $("#progress-line")?.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (typeof scrollScreen === "function") {
      scrollScreen(event.key === "ArrowRight" ? 1 : -1);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!aaPanel.hidden) closeAppearance();
    else if (!searchOverlay.hidden) {
      searchInput?.blur();
      searchOverlay.hidden = true;
      if (typeof cancelSearch === "function") cancelSearch();
    } else if (typeof isDrawerOpen === "function" && isDrawerOpen() && typeof closeDrawer === "function") {
      closeDrawer();
    }
  });

  document.addEventListener("reader-settings-change",syncPresets);
  showAppearancePage("text");
  syncPresets();
})();
