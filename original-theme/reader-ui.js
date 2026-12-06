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

  showAppearancePage("text");
})();
