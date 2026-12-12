"use strict";
/* Generic e-reader engine for (converted) epubs, including iBooks
 * enhanced editions: mounts .wdgt widget bundles, iBooks-style pop-over
 * annotations, reading-system typography, scroll mode. In the Android
 * app it talks to the native shell through window.BookshelfNative
 * (close / read-aloud / full-book search). */

const BOOK = new URLSearchParams(location.search).get("book") || "";
// Opaque content revision minted at import (meta.json), passed by the
// native shell. Derived caches are trusted only for this exact revision —
// never re-hashed at startup; a fresh import id is the revision.
const BOOK_REV = new URLSearchParams(location.search).get("rev") || "";
let BOOK_TITLE = BOOK ? BOOK.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "";
let BOOK_AUTHOR = '', BOOK_IDENTIFIER = '';
const ROOT = new URL(
  (new URLSearchParams(location.search).get("root") || "../books/") + BOOK + "/",
  location.href).href;
const BASE_FONT = 100;          // html font-size % at scale 1
const K = (k) => `hp:${BOOK}:${k}`;
const NATIVE = window.BookshelfNative || null;
try {
  Object.defineProperty(window, "BookshelfNative", {
    value: undefined,
    writable: false,
    configurable: false
  });
} catch (_) {
  try { delete window.BookshelfNative; } catch (_) {}
}
// Books removed from the library: delete their data before anything here reads storage.
try { AnnotationTools.purgeRemovedBooks(localStorage, NATIVE); } catch (_) {}
const THEME_COLORS = {day:{background:"#ffffff",ink:"#202522",link:"#0066cc"},sepia:{background:"#f5ead6",ink:"#382e22",link:"#9c411e"},night:{background:"#171a18",ink:"#e7ebe6",link:"#f0df69"}};

if (NATIVE && typeof NATIVE.getStatusBarHeight === "function") {
  try {
    const sbH = NATIVE.getStatusBarHeight();
    if (sbH > 0) {
      document.documentElement.style.setProperty("--status-bar-height", sbH + "px");
    }
  } catch (_) {}
}
/* Cached status-bar height: the NATIVE bridge is a synchronous Java call, so
 * reading it per scroll frame (old positionSelBar) stuttered the selection
 * menu. Read once, refresh on boot/resume/resize only. */
let cachedSbH = 0;
function refreshSbH() {
  try {
    cachedSbH = (NATIVE && typeof NATIVE.getStatusBarHeight === "function")
      ? (NATIVE.getStatusBarHeight() || 0) : 0;
  } catch (_) { cachedSbH = 0; }
}
refreshSbH();
/* Cached sel-bar size: offsetWidth/offsetHeight force a sync reflow, so the
 * old per-scroll-frame reads stuttered the floating menu. Measured once when
 * the bar is (re)shown; scroll tracking reuses the cache. */
let __selBarW = 0, __selBarH = 0;
/* On a touch screen Android hangs its selection handles below the selected
 * text (about 22 px); a bar placed below the passage starts past them. */
let __selHandleRoom = 0;
try { __selHandleRoom = window.matchMedia("(pointer: coarse)").matches ? 22 : 0; } catch (_) {}
function measureSelBar() {
  try {
    const bar = document.getElementById("sel-bar");
    if (bar && !bar.hidden) { __selBarW = bar.offsetWidth; __selBarH = bar.offsetHeight; }
  } catch (_) {}
}
try { NATIVE?.setChromeVisible(!document.body.classList.contains("tb-hidden")); } catch (_) {}

const INTERACTIVE_SELECTOR = 'video, audio, button, input, select, textarea, .hp-widget, a[href]';

const VISIBLE_WIDGETS = new Set();   // holders currently ≥25% on screen
// Native onPause can precede (or replace) the WebView visibility event.
let appPlaybackVisible = !document.hidden;
function isDrawerOpen() {
  // Visibility preserves layout from startup. The open class
  // is the shared drawer state for input, toolbar and playback decisions.
  return !!document.getElementById("toc")?.classList.contains("open");
}
function canPlayMedia(doc, holder = null) {
  if (!appPlaybackVisible || document.hidden || !doc || doc.hidden || isDrawerOpen()) return false;
  try {
    // Climb the frame chain: widget media is nested inside a chapter frame.
    // Check document identity too, so callbacks from replaced documents fail.
    let ancestorDoc = doc;
    for (let depth = 0; depth < 4; depth++) {
      const frame = ancestorDoc.defaultView?.frameElement;
      if (!frame || frame.contentDocument !== ancestorDoc) return false;
      holder ||= frame.closest(".hp-widget");
      if (frame === curFrame()) {
        return !holder || (holder.isConnected && holder.ownerDocument === ancestorDoc && VISIBLE_WIDGETS.has(holder));
      }
      ancestorDoc = frame.ownerDocument;
      if (ancestorDoc.hidden) return false;
    }
  } catch (_) {}
  return false;
}

function pauseMediaForReader(media) {
  if (media.paused) return;
  media.__readerResumeWanted = !media.__userPaused;
  const nativePause = media.ownerDocument.__readerNativePause;
  if (nativePause) {
    // Pause events are queued. Their intent is handled synchronously here;
    // a later event must not override a newer user pause/play request.
    media.__handledPauseEvents = (media.__handledPauseEvents || 0) + 1;
    nativePause.call(media);
  } else media.pause();
}

function markUserMediaPause(media) {
  media.__userPaused = true;
  media.__readerResumeWanted = false;
  media.__pauseIntentGen = (media.__pauseIntentGen || 0) + 1;
}

function shouldResumeMedia(media) {
  if (media.__userPaused || (media.ended && !media.__readerDecorativeAutoplay)) return false;
  return !!media.__readerResumeWanted ||
    (!media.__readerPlaybackStarted && (media.autoplay || media.__readerDecorativeAutoplay)) ||
    (!!media.__readerDecorativeAutoplay && media.ended);
}

function pauseDocumentMedia(doc) {
  if (!doc) return;
  try {
    doc.querySelectorAll('audio, video').forEach(media => {
      try {
        pauseMediaForReader(media);
      } catch (_) {}
    });
    doc.querySelectorAll('iframe').forEach(frame => {
      try { pauseDocumentMedia(frame.contentDocument); } catch (_) {}
    });
  } catch (_) {}
}

function pauseAllMedia() {
  pauseDocumentMedia(document);
  if (typeof frames !== "undefined" && Array.isArray(frames)) {
    for (const f of frames) {
      try { pauseDocumentMedia(f?.contentDocument); } catch (_) {}
    }
  }
}
window.pauseAllMedia = pauseAllMedia;

/* Media plays from its book URL on every platform, with shared playback gating.
 * The whole-file blob download that worked around Android byte-range failures
 * was removed after the native fix (3765cd4). */
function installNativeMedia(doc, startAutoplay = true) {
  if (!doc?.defaultView || doc.__nativeMediaInstalled) return;
  const nativeApp = !!NATIVE || !!window.__testNativeMedia;
  if (!nativeApp && !doc.defaultView.frameElement?.closest(".hp-widget")) return;
  doc.__nativeMediaInstalled = true;
  // New media can be inserted and played in the same task, before the mutation
  // observer installs its instance gate. Gate the document's prototype and
  // capture native autoplay events as well, so that gap cannot permit playback.
  const mediaPrototype = doc.defaultView.HTMLMediaElement.prototype;
  const documentPlay = mediaPrototype.play;
  const documentPause = mediaPrototype.pause;
  doc.__readerNativePause = documentPause;
  mediaPrototype.play = function (...args) {
    this.__userPaused = false;
    this.__readerResumeWanted = true;
    return canPlayMedia(doc) ? documentPlay.apply(this, args) : Promise.resolve();
  };
  mediaPrototype.pause = function (...args) {
    // Even pause() on already-suspended or pending media cancels its
    // intent. Such calls do not necessarily produce a browser pause event.
    markUserMediaPause(this);
    if (!this.paused) this.__handledPauseEvents = (this.__handledPauseEvents || 0) + 1;
    return documentPause.apply(this, args);
  };
  doc.addEventListener('play', event => {
    const media = event.target;
    if (!media?.matches?.('audio,video') || media.paused) return;
    media.__readerPlaybackStarted = true;
    if (canPlayMedia(doc)) {
      media.__userPaused = false;
      media.__readerResumeWanted = true;
    } else pauseMediaForReader(media);
  }, true);
  doc.addEventListener('pause', event => {
    const media = event.target;
    if (!media?.matches?.('audio,video')) return;
    if (media.__handledPauseEvents > 0) {
      media.__handledPauseEvents--;
    } else if (media.paused && !media.ended && !media.__userPaused &&
        (canPlayMedia(doc) || (isDrawerOpen() && appPlaybackVisible && !document.hidden && !doc.hidden))) {
      // Native controls bypass the JS method. Their queued pause can arrive
      // after drawer opening; natural-end and background pauses are not intent.
      markUserMediaPause(media);
    }
  }, true);
  doc.addEventListener('ended', event => {
    const media = event.target;
    if (media?.matches?.('audio,video') && media.ended && !media.__readerDecorativeAutoplay) {
      media.__readerResumeWanted = false;
    }
  }, true);
  doc.addEventListener('visibilitychange', () => {
    // A retiring/prepared document can hide after another chapter is active.
    // Pause only its subtree; app/page lifecycle handlers pause the reader.
    if (doc.hidden) pauseDocumentMedia(doc);
  });

  const installOne = (media) => {
    if (media.__readerMediaInstalled) return;
    media.__readerMediaInstalled = true;
    media.__readerPlaybackStarted ||= !media.paused;
    media.__readerDecorativeAutoplay = !!doc.__readerDecorativeAutoplay && media.matches('video:not([controls])');
    // HP moment videos have a silent autoplay default. Apply it only once;
    // resume never changes a user's later mute or volume selection.
    if (media.__readerDecorativeAutoplay && !media.__readerPlaybackStarted && !media.__userPaused) media.muted = true;

    const nativePlay = media.play.bind(media);
    const mayPlay = () => canPlayMedia(doc);

    media.play = async () => {
      media.__userPaused = false;
      media.__readerResumeWanted = true;
      const pauseGen = media.__pauseIntentGen || 0;
      await null; // unchanged ordering: decide one microtask later
      return mayPlay() && !media.__userPaused && (media.__pauseIntentGen || 0) === pauseGen ? nativePlay() : undefined;
    };
    media.addEventListener('play', () => {
      if (!mayPlay() || media.__userPaused) {
        pauseMediaForReader(media);
        return;
      }
    });
    if (startAutoplay && media.autoplay && !media.__userPaused) media.play().catch(() => {});
  };

  doc.querySelectorAll('audio,video').forEach(installOne);

  const observer = new doc.defaultView.MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches?.('audio,video')) installOne(node);
          node.querySelectorAll?.('audio,video').forEach(installOne);
          if (node.matches?.('source')) {
            const parent = node.closest('audio,video');
            if (parent) installOne(parent);
          }
        }
      }
    }
  });
  observer.observe(doc.documentElement, {childList: true, subtree: true});
}

const iframe = document.getElementById("chapter");
const stageEl = document.getElementById("view");   // holds the chapter frames
const titleEl = document.getElementById("chapter-title");
const pageEl = document.getElementById("page-indicator");
const tocEl = document.getElementById("toc");
const tocList = document.getElementById("toc-list");
const progressEl = document.getElementById("progress");

let opfDir = "";                // path of the OPF inside the book, with "/"
let bookLanguage = "";
let bookDirection = "ltr";
let isEnhancedHPEdition = false; // Package identity, resolved once before any chapter loads.
let preferredBookFlow = "paged";
const preferredItemFlow = new Map();
let fixedItems = new Set();
let tocEntries = [];
let navUsed = null;             // href of the nav document (diagnostics)
let spine = [];                 // [href relative to opf dir, ...]
let spineGuid = {};             // opf itemref id -> spine index
let spineFile = {};             // spine index -> file name (for search jumps)
let tocTitles = {};             // href -> title
let current = -1;
// Read the app's default text size once. A size saved for this book wins;
// using the default never stamps it into that book's preferences.
let fontScale = 1;
if (NATIVE && typeof NATIVE.getDefaultFontScale === "function") {
  try {
    const defaultScale = Number(NATIVE.getDefaultFontScale());
    if (Number.isFinite(defaultScale)) fontScale = Math.max(0.8, Math.min(2.5, Math.round(defaultScale * 10) / 10));
  } catch (_) {}
}
const savedFontScale = parseFloat(localStorage.getItem(K("font-scale")));
if (Number.isFinite(savedFontScale)) fontScale = savedFontScale;
const THEMES = ["day", "sepia", "night"];
let theme = localStorage.getItem(K("theme")) || "day";

/* ---------- small helpers ---------- */

/* tallest of the possible scroll-height carriers (older WebViews disagree) */
function docH(w) {
  let h = 0;
  try { h = Math.max(h, w.document.documentElement.scrollHeight); } catch (e) {}
  try { h = Math.max(h, w.document.body.scrollHeight); } catch (e) {}
  return h;
}
/* engine failure banner: surfaces JS errors on devices where there is no
 * console (helps diagnose device-specific WebView issues) */
function fatal(msg) {
  const el = document.getElementById("fatal");
  if (!el) return;
  el.textContent = "Engine notice: " + msg;
  el.hidden = false;
}
window.addEventListener("error", (e) => {
  /* layout-observer churn is harmless noise; don't alarm the user */
  if (/ResizeObserver loop/.test(e.message || "")) return;
  fatal(e.message);
});

let hintTimer = null;
function hint(text) {
  const el = document.getElementById("pull-hint");
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { el.hidden = true; }, 1600);
}

/* ---------- parse package + nav ---------- */

const manifestMediaTypes = new Map();
function getManifestMediaType(href) {
  if (!href) return "";
  const clean = href.split("#")[0].split("?")[0];
  return manifestMediaTypes.get(clean) || "";
}

function parseDocument(text, mediaType = "application/xhtml+xml") {
  return BookContent.parseDocument(text,mediaType);
}

async function parseSpine() {
  const container = new DOMParser().parseFromString(
    await (await fetch(ROOT + "META-INF/container.xml")).text(), "application/xml");
  const opfPath = container.querySelector("rootfile").getAttribute("full-path");
  opfDir = opfPath.replace(/[^/]*$/, "");
  const opf = new DOMParser().parseFromString(
    await (await fetch(ROOT + opfPath)).text(), "application/xml");
  /* real book title from OPF metadata (for the drawer header) */
  const dcTitle = opf.querySelector("metadata > title, title");
  if (dcTitle && dcTitle.textContent.trim()) BOOK_TITLE = dcTitle.textContent.trim();
  BOOK_AUTHOR = opf.querySelector('metadata > creator, creator')?.textContent.trim() || '';
  BOOK_IDENTIFIER = opf.querySelector('metadata > identifier, identifier')?.textContent.trim() || '';
  bookLanguage = opf.querySelector("metadata > language, language")?.textContent.trim() || "";
  bookDirection = opf.querySelector("spine")?.getAttribute("page-progression-direction") || "ltr";
  const flowMeta = [...opf.querySelectorAll('metadata meta')].find(m=>m.getAttribute('property')==='rendition:flow')?.textContent.trim() || '';
  preferredBookFlow = flowMeta.startsWith('scrolled') ? 'scroll' : 'paged';
  const fixedBook = [...opf.querySelectorAll('metadata meta')].some(m => m.getAttribute('property') === 'rendition:layout' && m.textContent.trim() === 'pre-paginated');
  const manifest = {};
  const properties = {};
  let navHref = null;
  manifestMediaTypes.clear();
  for (const it of opf.querySelectorAll("manifest > item")) {
    const href = it.getAttribute("href") || "";
    manifest[it.getAttribute("id")] = href;
    properties[it.getAttribute("id")] = it.getAttribute("properties") || "";
    if ((it.getAttribute("properties") || "").includes("nav"))
      navHref = href;

  }
  isEnhancedHPEdition = BookContent.isEnhancedEdition(Object.values(manifest));
  /* Generic relative-path resolution (RFC 3986): resolves `href` the way a
   * browser would from inside `baseDir` — handles "ch01.xhtml", "sub/x.xhtml",
   * "../styles/../xhtml/ch01.xhtml", "./x", leading "/". One resolver shared
   * by spine, nav AND ncx so every path in the book behaves identically. */
  const resolveRel = (baseDir, href) => {
    let h = href.split("#")[0];
    if (!h) return null;
    if (h.startsWith("/")) return h.slice(1);
    const parts = (baseDir + h).split("/");
    const out = [];
    for (const seg of parts) {
      if (!seg || seg === ".") continue;
      if (seg === "..") out.pop();
      else out.push(seg);
    }
    return out.join("/");
  };
  for (const it of opf.querySelectorAll("manifest > item")) {
    const href = it.getAttribute("href");
    if (href) {
      const resolved = resolveRel(opfDir, href);
      if (resolved) manifestMediaTypes.set(resolved, it.getAttribute("media-type") || "");
    }
  }
  for (const ref of opf.querySelectorAll("spine > itemref")) {
    const href = manifest[ref.getAttribute("idref")];
    if (href && ref.getAttribute("linear") !== "no") {
      spineGuid[ref.getAttribute("id")] = spine.length;
      /* normalize to OPF-ROOT-relative so TOC resolution (whose resolver
       * returns root-relative paths) compares like with like. Frankenstein's
       * OPF lives at OEBPS/content.opf with bare "6955...htm.html" manifest
       * hrefs — without this the TOC matched nothing. */
      const resolvedHref = resolveRel(opfDir, href);
      const itemProps = (ref.getAttribute('properties') || '').split(/\s+/);
      if (itemProps.some(p=>p.startsWith('rendition:flow-scrolled'))) preferredItemFlow.set(resolvedHref,'scroll');
      if (itemProps.includes('rendition:flow-paginated')) preferredItemFlow.set(resolvedHref,'paged');
      if (fixedBook || ((ref.getAttribute('properties') || '') + properties[ref.getAttribute('idref')]).includes('rendition:layout-pre-paginated')) fixedItems.add(resolvedHref);
      spine.push(resolvedHref);
      spineFile[spine.length - 1] = spine[spine.length - 1];
    }
  }
  const titleFor = (resolved) => {          // spine hrefs may carry query strings
    if (tocTitles[resolved]) return;
    const hit = spine.find(s => s.split("#")[0] === resolved);
    if (hit) tocTitles[hit.split("#")[0]] = tocTitles[hit] || tocTitles[resolved];
  };
  void titleFor; // reserved for query-string spines; current matching is exact

  if (navHref) {
    navUsed = navHref;
    const navText = await (await fetch(ROOT + opfDir + navHref)).text();
    const navRel = resolveRel(opfDir, navHref);
    const nav = parseDocument(navText, getManifestMediaType(navRel) || "application/xhtml+xml");
    /* nav links resolve against the NAV DOCUMENT's directory (URL semantics,
     * not an Abundance special-case): xhtml/nav.xhtml linking "ch01.xhtml"
     * means xhtml/ch01.xhtml; "../x/ch02.xhtml" also just works */
    const navDir = opfDir + (navHref.includes("/") ? navHref.replace(/[^/]*$/, "") : "");
    const tocNav = [...nav.querySelectorAll('nav')].find(n => (n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '').split(/\s+/).includes('toc')) || nav.querySelector('nav');
    for (const a of tocNav?.querySelectorAll("a[href]") || []) {
      const resolved = resolveRel(navDir, a.getAttribute("href"));
      if (resolved && spine.includes(resolved)) {
        tocTitles[resolved] = tocTitles[resolved] || a.textContent.trim();
        tocEntries.push({href: resolved, fragment: a.getAttribute('href').split('#')[1] || '', title: a.textContent.trim()});
      }
    }
  } else {
    /* EPUB2 fallback: NCX navPoints; content@src resolves against the NCX's
     * directory, same rule as above */
    const ncxItem = opf.querySelector("manifest > item[media-type~='application/x-dtbncx+xml'], manifest > item[href$='.ncx']");
    if (ncxItem) {
      try {
        const ncxHref = ncxItem.getAttribute("href");
        const ncxDir = opfDir + (ncxHref.includes("/") ? ncxHref.replace(/[^/]*$/, "") : "");
        const ncx = new DOMParser().parseFromString(
          await (await fetch(ROOT + opfDir + ncxHref)).text(), "application/xml");
        for (const p of ncx.querySelectorAll("navPoint")) {
          const label = p.querySelector("navLabel > text");
          const content = p.querySelector("content");
          if (!label || !content) continue;
          const resolved = resolveRel(ncxDir, content.getAttribute("src"));
          if (resolved && spine.some(s => s.split("#")[0] === resolved))
            tocTitles[resolved] = tocTitles[resolved] || label.textContent.trim();
        }
      } catch (e) { console.error("ncx parse failed", e); }
    }
  }
}

function isFrontMatter(href) { return BookContent.isFrontMatter(tocTitles[href]); }

/* ---------- chapter loading (three-frame sliding window) ----------
 * Three iframes cover previous / current / next chapters. Horizontal swipes
 * drag the live frame and its target neighbor; release animates once.
 * loadChapter targets a non-live frame, so a turn is a transform, never a
 * blank reload. Text alone is not preparation — a neighbor only counts when
 * fully laid out (fonts, dimensions, pagination, landing) in its frame. */
let frames = [document.getElementById("chapter")];
(function makeSecondFrame() {
  const f2 = document.createElement("iframe");
  f2.id = "chapter-b";
  f2.name = "chapter-b";
  stageEl.appendChild(f2);
  frames.push(f2);
})();
(function makeThirdFrame() {
  const f3 = document.createElement("iframe");
  f3.id = "chapter-c";
  f3.name = "chapter-c";
  stageEl.appendChild(f3);
  frames.push(f3);
})();
let cur = 0;                     // index into frames[] of the live chapter
function curFrame() { return frames[cur]; }
/* Frame holding chapter i, fully laid out and ready to reveal. */
function frameForChapter(i) {
  if (i < 0 || i >= spine.length) return null;
  const href = spine[i];
  for (const f of frames) {
    if (f._expectedHref === href && f._readerReady && f._loadDoc === f.contentDocument) return f;
  }
  return null;
}
/* Frame already assigned to chapter i, even mid-load (don't restart it). */
function frameHoldingChapter(i) {
  if (i < 0 || i >= spine.length) return null;
  const href = spine[i];
  for (const f of frames) {
    if (f._expectedHref === href || f.dataset.href === href) return f;
  }
  return null;
}
/* A non-live frame to load chapter i into: reuses its in-flight frame,
 * else a stale frame, else (all neighbors ready) any non-live frame —
 * never the live one. Preserves the *other* neighbor when stepping. */
function pickLoadFrame(i) {
  const live = curFrame();
  const holding = frameHoldingChapter(i);
  if (holding && holding !== live) return holding;
  const prevH = current - 1 >= 0 ? spine[current - 1] : null;
  const nextH = current + 1 < spine.length ? spine[current + 1] : null;
  let fallback = null;
  for (const f of frames) {
    if (f === live) continue;
    const h = f._expectedHref || f.dataset.href || null;
    if (h !== prevH && h !== nextH) return f;
    if (!fallback) fallback = f;
  }
  return fallback || frames.find(f => f !== live) || null;
}
function parkFrame(f, side) {
  if (!f) return;
  f.style.transition = "";
  f.style.left = "0";
  f.style.transform = side > 0 ? "translateX(100%)" : "translateX(-100%)";
  f.style.opacity = "0";
}
/* Resting geometry for every non-live frame: neighbors wait just offscreen
 * on their own side; stale frames park right. */
function parkNeighbors() {
  for (const f of frames) {
    if (f === curFrame()) continue;
    const h = f._expectedHref || f.dataset.href || null;
    if (h && current - 1 >= 0 && h === spine[current - 1]) parkFrame(f, -1);
    else if (h && current + 1 < spine.length && h === spine[current + 1]) parkFrame(f, 1);
    else parkFrame(f, 1);
  }
}

/* ---------- reading flow: scroll (default) or paged (columns) ----------
 * Paged mode paginates each chapter with CSS columns — one column per
 * screen, page k at scrollLeft = k*viewportWidth (body margin M per side,
 * column-width = vw-2M, gap = 2M, so every page is inset by M). */
let flow = localStorage.getItem(K("flow")) || "scroll";
if (flow === "auto" && localStorage.getItem(K("flow-version")) !== "2") {
  flow = "scroll";
}
// Read the app default once. A saved book choice (including 0%) wins below;
// using the fallback never stamps it into that book's preferences.
let marginPercent = 5;
if (NATIVE && typeof NATIVE.getDefaultMarginPercent === "function") {
  try {
    const defaultMargin = Number(NATIVE.getDefaultMarginPercent());
    if (Number.isFinite(defaultMargin)) marginPercent = Math.max(0, Math.min(10, defaultMargin));
  } catch (_) {}
}
const savedMargin = localStorage.getItem(K("margin"));
if (savedMargin !== null) {
  const m = parseFloat(savedMargin);
  if (!isNaN(m)) {
    if (localStorage.getItem(K("margin-unit")) === "percent") {
      marginPercent = Math.max(0, Math.min(10, m));
    } else if (m === 1 || m === 1.0) {
      marginPercent = 5;
    } else if (m === 0.6) {
      marginPercent = 3;
    } else if (m === 1.5) {
      marginPercent = 7.5;
    } else {
      marginPercent = Math.max(0, Math.min(10, m));
    }
  }
}
let marginScale = marginPercent / 5;
let pendingPage = null;
let pendingLastPage = false;
function measurePages(w) { return ReadingLayout.measure(w.document); }
function pageOf(w) { return ReadingLayout.page(w.document); }
function showPage(w, p, instant) { ReadingLayout.go(w.document, p, !instant); }
function pageScrollSign(doc) {
  return (doc.documentElement.dir || doc.body.dir || bookDirection) === 'rtl' ? -1 : 1;
}
function logicalPageOffset(w) { return Math.abs(w.scrollX); }
function setLogicalPageOffset(w, offset) {
  w.document.documentElement.scrollLeft = pageScrollSign(w.document) * Math.max(0, offset);
}
function flowFor(href) { return fixedItems.has(href) || (flow === 'auto' ? preferredItemFlow.get(href) || preferredBookFlow : flow) === 'paged'; }
function isPaged() { return flowFor(spine[current]); }
function applyFlow(doc) {
  if (!doc?.body) return;
  const href = doc.defaultView.frameElement?.dataset.href;
  ReadingLayout.configure(doc, {paged: flowFor(href), fixed: fixedItems.has(href), margin: marginPercent, direction: bookDirection});
}
/* page turn with chapter hand-off at the boundaries */
function pageStep(dir) {
  const w = curFrame().contentWindow;
  const pages = measurePages(w);
  const p = pageOf(w);
  if (dir > 0) {
    if (p < pages - 1) { showPage(w, p + 1); return; }
    if (current < spine.length - 1) {
      if (typeof finalizeSelection === "function") finalizeSelection('commit');
      cancelPrefetch();
      pauseAllMedia();
      pendingPage = 0;
      loadChapter(current + 1);
    }
  } else {
    if (p > 0) { showPage(w, p - 1); return; }
    if (current > 0) {
      if (typeof finalizeSelection === "function") finalizeSelection('commit');
      cancelPrefetch();
      pauseAllMedia();
      pendingLastPage = true;
      loadChapter(current - 1);
    }
  }
}

/* ---------- reading checkpoint (one coalesced mechanism) ----------
 * A checkpoint is either exact (text anchor, captured once scrolling
 * settles) or cheap (chapter + page/scroll, written while scrolling without
 * ever scanning text). Navigation and pause persist the latest valid
 * checkpoint — never a fresh scan, never dropped because the frame moved on.
 * Reopening restores the exact line via the anchor, falling back to the
 * cheap position exactly as before. */
/* ---------- reading checkpoint (one coalesced mechanism) ----------
 * A checkpoint is either exact (text anchor, captured once scrolling
 * settles) or cheap (chapter + page/scroll, written while scrolling without
 * ever scanning text). Freshness is explicit: any cheap movement past the
 * settled anchor drops the anchor in memory AND in storage, so restore can
 * never prefer a stale exact position over a newer cheap one. Navigation
 * and pause flush the live cheap position first (no 200ms-throttle loss),
 * then persist a surviving anchor. Reopening restores the newest valid
 * checkpoint — exact line when settled, cheap position otherwise. */
let lastCheckpoint = null;   // {href, ch, anchor|null, page, scroll}
let settleTimer = null;
const SETTLE_MS = 700;
// True once the first restore/landing has bound: before that the document
// sits at a temporary starting position that must never be persisted.
let restoreBound = false;

/* The single writer of cheap positions. Movement past a settled anchor
 * removes that anchor from storage immediately — a newer scroll/page always
 * outranks an older anchor at restore time. */
function noteCheapPosition(href, ch, page, scroll, pagedNow) {
  if (ch < 0 || !href) return;
  if (!restoreBound) return; // pre-restore: the document's starting position is temporary
  // Snapshot stored state BEFORE writing anything. With empty memory the
  // comparison must see the PREVIOUS position — reading after the write
  // below would compare against the just-written value and always conclude
  // "no movement", letting a stale anchor survive a real move.
  let snapSame = false, snapAnchorValid = false;
  try {
    if (pagedNow) {
      const sp = parseInt(localStorage.getItem(K("page-" + href)) || "", 10);
      snapSame = sp === page;
    } else {
      const ss = parseFloat(localStorage.getItem(K("scroll-" + href)) || "");
      snapSame = Number.isFinite(ss) && Math.abs(scroll - ss) <= 2;
    }
    const aRaw = localStorage.getItem(K("anchor-" + href));
    if (aRaw && aRaw !== "null") {
      const t = storedCheckpointTimes(href);
      snapAnchorValid = t.anchorT >= t.posT;
    }
  } catch (_) {}
  try { localStorage.setItem(K("last-chapter"), String(ch)); } catch (_) {}
  try {
    if (pagedNow) localStorage.setItem(K("page-" + href), page);
    else localStorage.setItem(K("scroll-" + href), scroll);
  } catch (_) {}
  if (!lastCheckpoint || lastCheckpoint.href !== href || lastCheckpoint.ch !== ch) {
    const keepAnchor = lastCheckpoint && lastCheckpoint.href === href ? lastCheckpoint.anchor : null;
    lastCheckpoint = { href, ch, anchor: keepAnchor, page: null, scroll: null };
  }
  let moved = false, samePos = false;
  const memAnchor = lastCheckpoint.anchor != null;
  try {
    if (pagedNow) {
      samePos = page === lastCheckpoint.page;
      moved = memAnchor && !samePos;
      lastCheckpoint.page = page;
    } else {
      samePos = lastCheckpoint.scroll != null && Math.abs(scroll - lastCheckpoint.scroll) <= 2;
      moved = memAnchor && lastCheckpoint.scroll != null && !samePos;
      lastCheckpoint.scroll = scroll;
    }
  } catch (_) {}
  // Fresh sessions (or pre-restore flushes, e.g. locking during the initial
  // load) have no memory: the snapshot decides. The same stored spot
  // preserves a competing stored anchor; a different spot is movement that
  // supersedes it — both decided before any settle capture.
  // (Memory verdicts use the live comparison above; the snapshot only
  // matters when memory holds no anchor.)
  const storedSame = memAnchor ? samePos : snapSame;
  const storedAnchorValid = snapAnchorValid;
  if (!memAnchor && storedAnchorValid && !storedSame) moved = true;
  // Stamp only on new information: a same-spot rewrite must not outrank a
  // competing anchor (the restore's own trailing scroll, no-move flushes,
  // pre-restore flushes). Anything else stamps the cheap position new.
  if (!((memAnchor && samePos) || (storedAnchorValid && storedSame))) stampPosT(href);
  if (moved) {
    lastCheckpoint.anchor = null;
    dropStoredAnchor(href);
  }
}

/* Checkpoint freshness across sessions. Every cheap write stamps posT;
 * every anchor write stamps anchorT. At restore the newer wins: a stored
 * anchor survives only when nothing moved after it settled (anchorT >=
 * posT). Fresh sessions bind the restored (or explicitly landed) position
 * immediately, so the first movement already supersedes a stored anchor —
 * no settle capture needed. A restored exact anchor is preserved verbatim
 * while nothing moves (flush re-stamps anchorT, keeping the tie). */
function storedCheckpointTimes(href) {
  let anchorT = 0, posT = 0;
  try { anchorT = parseInt(localStorage.getItem(K("anchorT-" + href)) || "0", 10) || 0; } catch (_) {}
  try { posT = parseInt(localStorage.getItem(K("posT-" + href)) || "0", 10) || 0; } catch (_) {}
  return { anchorT, posT };
}
function stampPosT(href) {
  try { localStorage.setItem(K("posT-" + href), String(Date.now())); } catch (_) {}
}
function dropStoredAnchor(href) {
  try { localStorage.removeItem(K("anchor-" + href)); } catch (_) {}
  try { localStorage.removeItem(K("anchorT-" + href)); } catch (_) {}
}
let __lastRestoreVia = null; // 'anchor' | 'cheap' | 'explicit' (diagnostics)
window.__lastRestoreVia = () => __lastRestoreVia;
/* Binds the just-established position (stored restore or explicit landing)
 * to this document: in-memory checkpoint plus storage plus freshness
 * stamps. A null anchor means this landing supersedes any stored anchor,
 * which is dropped. A non-null anchor is a restored exact position,
 * preserved verbatim until movement supersedes it. */
function bindLandedPosition(href, ch, anchorOrNull) {
  if (ch < 0 || !href) return;
  restoreBound = true; // the document now holds a real position worth persisting
  let page = null, scroll = null;
  try {
    const w = curFrame()?.contentWindow;
    if (w) {
      if (isPaged()) page = pageOf(w);
      else scroll = w.scrollY;
    }
  } catch (_) {}
  lastCheckpoint = { href, ch, anchor: anchorOrNull, page, scroll };
  try { localStorage.setItem(K("last-chapter"), String(ch)); } catch (_) {}
  try {
    if (isPaged()) localStorage.setItem(K("page-" + href), page);
    else localStorage.setItem(K("scroll-" + href), scroll);
  } catch (_) {}
  stampPosT(href);
  if (anchorOrNull) {
    try { localStorage.setItem(K("anchor-" + href), JSON.stringify(anchorOrNull)); } catch (_) {}
    try { localStorage.setItem(K("anchorT-" + href), String(Date.now())); } catch (_) {}
  } else {
    dropStoredAnchor(href);
  }
}
/* Stored restore with freshness: the anchor is tried only when nothing
 * moved after it settled; a newer cheap position drops the stale anchor
 * and wins. A present-but-inapplicable anchor is dropped too. Either way
 * the outcome is bound, so the next movement or flush acts on truth. */
function restoreStoredPosition(doc, win, href, ch) {
  let anchor = null;
  try { anchor = JSON.parse(localStorage.getItem(K("anchor-" + href)) || "null"); } catch (_) { anchor = null; }
  const { anchorT, posT } = storedCheckpointTimes(href);
  if (anchor && anchorT >= posT) {
    if (ReadingLayout.restore(doc, anchor)) {
      bindLandedPosition(href, ch, anchor);
      __lastRestoreVia = 'anchor';
      return true;
    }
    dropStoredAnchor(href); // present but inapplicable to this document
    anchor = null;
  } else if (anchor) {
    dropStoredAnchor(href); // cheap is newer: movement already superseded it
    anchor = null;
  }
  try {
    if (isPaged()) showPage(win, parseInt(localStorage.getItem(K("page-" + href)) || "0", 10), true);
    else win.scrollTo(0, parseFloat(localStorage.getItem(K("scroll-" + href)) || "0"));
  } catch (_) {}
  bindLandedPosition(href, ch, null);
  __lastRestoreVia = 'cheap';
  return false;
}

function cheapCheckpoint(frame, doc, w, href, pos, pagedNow) {
  if (current < 0 || !href) return;
  if (!restoreBound) return; // pre-restore scroll noise is temporary positioning
  try {
    if (pagedNow) noteCheapPosition(href, current, pageOf(w), pos, true);
    else noteCheapPosition(href, current, null, pos, false);
  } catch (_) {}
  // Exact anchor follows once scrolling settles, bound to this exact document.
  try { if (settleTimer) clearTimeout(settleTimer); } catch (_) {}
  const snapFrame = frame, snapDoc = doc, snapHref = href, snapCh = current;
  settleTimer = setTimeout(() => {
    settleTimer = null;
    try {
      if (document.hidden) return;
      if (!restoreBound) return; // never anchor a pre-restore temporary position
      if (snapCh !== current || curFrame() !== snapFrame) return;
      if (!snapDoc?.body || snapFrame.contentDocument !== snapDoc) return;
      if ((snapFrame.dataset.href || null) !== snapHref || snapHref !== spine[current]) return;
      const anchor = ReadingLayout.capture(snapDoc);
      // Bind the anchor to the position settled at: read it fresh so the
      // pair is always same-instant truthful.
      let page = null, scroll = null;
      try {
        if (isPaged()) page = pageOf(snapFrame.contentWindow);
        else scroll = snapFrame.contentWindow.scrollY;
      } catch (_) {}
      if (anchor) {
        lastCheckpoint = { href: snapHref, ch: snapCh, anchor, page, scroll };
        localStorage.setItem(K("anchor-" + snapHref), JSON.stringify(anchor));
        try { localStorage.setItem(K("anchorT-" + snapHref), String(Date.now())); } catch (_) {}
      } else {
        // No text on screen: the settled scroll or page is the position.
        noteCheapPosition(snapHref, snapCh, page, scroll, isPaged());
        if (lastCheckpoint?.href === snapHref) lastCheckpoint.anchor = null;
        dropStoredAnchor(snapHref);
      }
      try { syncBookmarkState(anchor); } catch (_) {}
    } catch (_) {}
  }, SETTLE_MS);
}

function syncReadingProgress() {
  try {
    if (typeof window.__readingState === "function" && NATIVE?.saveReadingProgress) {
      const state = window.__readingState();
      if (state) NATIVE.saveReadingProgress(JSON.stringify(state));
    }
  } catch (_) {}
}

function saveReadingPosition() {
  // Flush: first the LIVE cheap position (never the throttled one — the last
  // movement before pause/navigation must survive), then a surviving anchor.
  // No fresh text scan here — this runs on taps, turns and lock.
  // Pre-restore there is nothing valid to persist: the document still sits
  // at its temporary starting position, and the stored values are the truth.
  if (!restoreBound) return;
  if (current < 0) return;
  const href = spine[current];
  if (!href) return;
  try {
    const frame = curFrame();
    const w = frame?.contentWindow;
    const doc = frame?.contentDocument;
    // A page a book script went to has no place of this chapter.
    if (frame && w && doc?.body && doc !== frame._foreignDoc && (frame.dataset.href || null) === href) {
      if (isPaged()) noteCheapPosition(href, current, pageOf(w), w.scrollY, true);
      else noteCheapPosition(href, current, null, w.scrollY, false);
    } else {
      try { localStorage.setItem(K("last-chapter"), String(current)); } catch (_) {}
    }
  } catch (_) {}
  try {
    if (lastCheckpoint && lastCheckpoint.href === href && lastCheckpoint.ch === current && lastCheckpoint.anchor) {
      localStorage.setItem(K("anchor-" + href), JSON.stringify(lastCheckpoint.anchor));
      // A surviving anchor is current truth: re-stamp so the tie still
      // prefers exact over the just-flushed cheap position.
      try { localStorage.setItem(K("anchorT-" + href), String(Date.now())); } catch (_) {}
    }
  } catch (_) {}
  try { syncReadingProgress(); } catch (_) {}
}
window.addEventListener('pagehide', () => {
  if (typeof finalizeSelection === "function") finalizeSelection('commit');
  saveReadingPosition();
  pauseAllMedia();
  try { if (typeof window.__onPause === 'function') window.__onPause(); } catch (_) {}
});
let __hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (typeof finalizeSelection === "function") finalizeSelection('commit');
    saveReadingPosition();
    pauseAllMedia();
    try { if (typeof window.__onPause === 'function') window.__onPause(); } catch (_) {}
  } else {
    try { if (typeof window.__onResume === 'function') window.__onResume(); } catch (_) {}
  }
});
window.addEventListener('pageshow', () => {
  try { if (typeof window.__onResume === 'function') window.__onResume(); } catch (_) {}
});

/* Lock/unlock lifecycle: timers, rAF and CSS transitions are frozen while
 * the phone is locked, so a mid-swipe lock left frames half-translated with
 * stale .live classes and a stuck loading bar. Pause cancels drags instantly
 * (no animation that can't run hidden); resume re-asserts resting positions
 * and force-settles any orphaned 'settling' op instead of wedging. */
window.__onPause = function () {
  appPlaybackVisible = false;
  __hiddenAt = Date.now();
  try { if (typeof finalizeSelection === "function") finalizeSelection('commit'); } catch (_) {}
  try { saveReadingPosition(); } catch (_) {}
  try { pauseAllMedia(); } catch (_) {}
  try { if (typeof pauseAllWidgets === 'function') pauseAllWidgets(); } catch (_) {}
  try {
    if (activeNavigation && activeNavigation.phase === 'dragging') {
      cancelNavigation(activeNavigation, 'user_cancel');
    }
  } catch (_) {}
  return true;
};
window.__onResume = function () {
  appPlaybackVisible = !document.hidden;
  try {
    // A drag can never survive a lock — double-guard in case pause was missed.
    if (activeNavigation && activeNavigation.phase === 'dragging') {
      try { cancelNavigation(activeNavigation, 'user_cancel'); } catch (_) {}
    } else if (activeNavigation && activeNavigation.phase === 'settling') {
      const op = activeNavigation;
      // The recorded intent survives the lock: a cancelled swipe's snap-back
      // must still cancel even if the destination became ready meanwhile.
      // Only a recorded commit may complete.
      if (op.settleIntent === 'cancel') {
        try { cancelNavigation(op, 'user_cancel'); } catch (_) {}
      } else if (op.settleIntent === 'commit') {
        const ready = op.toFrame && op.toFrame._readerReady &&
          op.toFrame._expectedHref === op.targetHref &&
          op.toFrame._loadDoc === op.toFrame.contentDocument;
        if (ready) { try { completeNavigation(op); } catch (_) {} }
        else { try { cancelNavigation(op, 'user_cancel'); } catch (_) {} }
      } else {
        const ready = op.toFrame && op.toFrame._readerReady &&
          op.toFrame._expectedHref === op.targetHref &&
          op.toFrame._loadDoc === op.toFrame.contentDocument;
        if (ready) { try { completeNavigation(op); } catch (_) {} }
        else { try { cancelNavigation(op, 'user_cancel'); } catch (_) {} }
      }
    } else if (activeNavigation && activeNavigation.phase === 'loading' &&
               activeNavigation.type === 'swipe') {
      // A held commit whose destination finished while hidden would wedge
      // (destinationReady set but animate never kicked): re-kick it.
      const op = activeNavigation;
      try {
        const readyNow = op.toFrame && op.toFrame._readerReady &&
          op.toFrame._expectedHref === op.targetHref &&
          op.toFrame._loadDoc === op.toFrame.contentDocument;
        if (readyNow && op.snapBackDone) {
          op.destinationReady = true;
          checkSwipeReadyToAnimate(op);
        }
      } catch (_) {}
    }
    if (!activeNavigation) {
      try { hideNavLoadingIndicator(); } catch (_) {}
      // Re-assert resting geometry: fixes half-slid frames after lock mid-transition.
      try {
        const on = curFrame();
        if (on) { on.style.transition = ""; on.style.left = "0"; on.style.transform = "translateX(0px)"; on.style.opacity = "1"; }
        parkNeighbors();
        frames.forEach((f, idx) => f.classList.toggle("live", idx === cur));
      } catch (_) {}
    }
    lastWinWidth = window.innerWidth;
    lastWinHeight = window.innerHeight;
    try { refreshSbH(); } catch (_) {}
    // Defer anything that forces layout (measure/pages) — the renderer is
    // still cold right after unlock and measuring synchronously hangs.
    try {
      const schedule = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
      schedule(() => { try { updateGlobalProgress(); } catch (_) {} });
    } catch (_) {}
  } catch (_) {}
  try { resumeVisibleWidgets(); } catch (_) {}
  return true;
};

let lastWinWidth = window.innerWidth;
let lastWinHeight = window.innerHeight;
let isChromeToggling = false;

window.addEventListener('resize', () => {
  if (current < 0) return;
  const newW = window.innerWidth;
  const newH = window.innerHeight;
  const widthChanged = newW !== lastWinWidth;
  const heightDelta = Math.abs(newH - lastWinHeight);
  lastWinWidth = newW;
  lastWinHeight = newH;
  try { refreshSbH(); } catch (_) {}
  try { __selBarW = 0; } catch (_) {}

  const isInputActive = () => {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return true;
    const curActive = curFrame()?.contentDocument?.activeElement;
    if (curActive && (curActive.tagName === 'INPUT' || curActive.tagName === 'TEXTAREA')) return true;
    return false;
  };

  if (!widthChanged && (isChromeToggling || isInputActive() || heightDelta < 60)) {
    return;
  }
  reflowKeepPosition(applyFlow);
});

let isPageDragging = false;
let navGeneration = 0;
let prefetchTimer = null;
let pendingScrollTarget = null;
let pendingBookmark = null;      // {y} to restore after load
let pendingScrubFrac = null;     // fractional position from a scrubber jump
let userCanHide = false;         // toolbar auto-hides only after real input
let transitioning = false;       // a chapter load is in flight; swallow gestures
let slideActive = false;
let slideDirGlobal = 0;          // direction of the slide in progress
let slideLastDx = 0;             // last finger offset (hold unready swipes here — no snap-back)
let prefetchDone = false;        // idle frame finished loading its chapter

/* =========================================================================
 * CHAPTER NAVIGATION LIFECYCLE & STATE MACHINE
 * ========================================================================= */
let activeNavigation = null;
let navOpSeq = 0;
let frameLoadSeq = 0;

function createNavigationOp({
  type = 'direct',
  fromIndex,
  toIndex,
  fromFrame,
  toFrame,
  targetHref,
  landing = null,
  phase = 'loading'
}) {
  return {
    id: ++navOpSeq,
    type, // 'direct' | 'swipe'
    phase, // 'dragging' | 'loading' | 'settling'
    fromIndex,
    toIndex,
    fromFrame,
    toFrame,
    targetHref,
    landing,
    snapBackDone: false,
    destinationReady: false,
    // What a 'settling' phase must do: 'commit' turns the chapter,
    // 'cancel' snaps back. Recorded at release time and preserved through
    // pause/resume, so a lock during snap-back can never turn the page.
    settleIntent: null,
    timers: new Set(),
    animationFrames: new Set(),
    transitionEndCleanup: null
  };
}

function setOpTimeout(op, fn, delay) {
  let timerId = null;
  const wrapped = () => {
    op.timers.delete(timerId);
    if (activeNavigation !== op) return;
    fn();
  };
  timerId = setTimeout(wrapped, delay);
  op.timers.add(timerId);
  return timerId;
}

function requestOpFrame(op, fn) {
  let rafId = null;
  const wrapped = (time) => {
    op.animationFrames.delete(rafId);
    if (activeNavigation !== op) return;
    fn(time);
  };
  rafId = requestAnimationFrame(wrapped);
  op.animationFrames.add(rafId);
  return rafId;
}

function clearOpTimers(op) {
  if (!op) return;
  for (const t of op.timers) clearTimeout(t);
  op.timers.clear();
  for (const r of op.animationFrames) cancelAnimationFrame(r);
  op.animationFrames.clear();
  if (typeof op.transitionEndCleanup === 'function') {
    op.transitionEndCleanup();
    op.transitionEndCleanup = null;
  }
}

function attachTransitionEndOnce(op, frameEl, callback, fallbackMs = 300) {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    cleanup();
    if (activeNavigation !== op) return;
    callback();
  };

  const onTransitionEnd = (e) => {
    if (e.target !== frameEl) return;
    if (e.propertyName && e.propertyName !== 'transform') return;
    finish();
  };

  const timerId = setTimeout(() => {
    op.timers.delete(timerId);
    finish();
  }, fallbackMs);
  op.timers.add(timerId);

  frameEl.addEventListener('transitionend', onTransitionEnd);
  const cleanup = () => {
    frameEl.removeEventListener('transitionend', onTransitionEnd);
    clearTimeout(timerId);
    op.timers.delete(timerId);
  };
  op.transitionEndCleanup = cleanup;
}

function getNavLoadingIndicator() {
  let el = document.getElementById("nav-loading-indicator");
  if (!el) {
    el = document.createElement("div");
    el.id = "nav-loading-indicator";
    el.className = "nav-loading-bar";
    el.innerHTML = '<div class="nav-loading-progress"></div>';
    document.body.appendChild(el);
  }
  return el;
}
function showNavLoadingIndicator() {
  const el = getNavLoadingIndicator();
  el.classList.add("visible");
  // Explicit cancel affordance: tapping the loading bar deliberately drops
  // back to the current chapter. Ordinary touches elsewhere never cancel.
  if (!el.__cancelWired) {
    el.__cancelWired = true;
    el.style.cursor = "pointer";
    el.title = "Tap to cancel";
    el.addEventListener("click", () => {
      try {
        if (activeNavigation && activeNavigation.phase === 'loading') {
          cancelNavigation(activeNavigation, 'user_cancel');
        }
      } catch (_) {}
    });
  }
}
function hideNavLoadingIndicator() {
  const el = document.getElementById("nav-loading-indicator");
  if (el) el.classList.remove("visible");
}

function showNavRetryPrompt(op) {
  let prompt = document.getElementById("nav-retry-prompt");
  if (!prompt) {
    prompt = document.createElement("div");
    prompt.id = "nav-retry-prompt";
    prompt.className = "nav-retry-banner";
    document.body.appendChild(prompt);
  }
  const toIdx = op?.toIndex ?? -1;
  const savedLanding = op?.landing ?? null;
  prompt.innerHTML = `
    <span>Failed to load chapter.</span>
    <button type="button" class="nav-retry-btn">Retry</button>
    <button type="button" class="nav-retry-close" aria-label="Dismiss">&times;</button>
  `;
  prompt.querySelector(".nav-retry-btn").onclick = () => {
    hideNavRetryPrompt();
    if (toIdx >= 0) loadChapter(toIdx, savedLanding);
  };
  prompt.querySelector(".nav-retry-close").onclick = () => {
    hideNavRetryPrompt();
  };
  prompt.classList.add("visible");
}
function hideNavRetryPrompt() {
  const prompt = document.getElementById("nav-retry-prompt");
  if (prompt) prompt.classList.remove("visible");
}

function completeNavigation(op) {
  if (activeNavigation !== op) return;
  clearOpTimers(op);
  hideNavLoadingIndicator();
  hideNavRetryPrompt();

  const toFrame = op.toFrame;
  const fromFrame = op.fromFrame;
  const toIdx = op.toIndex;
  const direction = toIdx - op.fromIndex;

  // 1. Update cur and current together (three rotating frames)
  cur = frames.indexOf(toFrame);
  if (cur < 0) cur = 0;
  current = toIdx;
  frames.forEach((f, idx) => f.classList.toggle("live", idx === cur));

  // 2. Update titles, localStorage, history
  const href = spine[current];
  titleEl.textContent = BOOK_TITLE || tocTitles[href] || "";
  document.title = tocTitles[href] || "Reader";
  localStorage.setItem(K("last-chapter"), String(current));
  updateTocHighlight();
  if (location.hash !== "#" + current) history.replaceState(null, "", "#" + current);

  // 3. Position frames: live chapter rests visible; both neighbors park
  // offscreen on their own sides (third frame included).
  toFrame.style.transition = "";
  toFrame.style.left = "0";
  toFrame.style.transform = "translateX(0px)";
  toFrame.style.opacity = "1";
  parkNeighbors();

  // 4. Apply landing position immediately (layout readiness was already awaited).
  // Every landing binds: an explicit landing supersedes any stored anchor,
  // a stored restore binds whatever won by freshness — so later movement
  // or flushes always act on truth, even before the first settle capture.
  const doc = toFrame.contentDocument;
  const win = toFrame.contentWindow;
  if (win && doc) {
    if (op.landing === 'end') {
      if (isPaged()) showPage(win, measurePages(win) - 1, true);
      else win.scrollTo(0, Math.max(0, docH(win) - win.innerHeight));
      bindLandedPosition(href, toIdx, null);
      __lastRestoreVia = 'explicit';
    } else if (op.landing === 'start') {
      if (isPaged()) showPage(win, 0, true);
      else win.scrollTo(0, 0);
      bindLandedPosition(href, toIdx, null);
      __lastRestoreVia = 'explicit';
    } else if (op.landing?.bookmark) {
      const pb = op.landing.bookmark;
      if (pb.anchor && ReadingLayout.restore(doc, pb.anchor)) {
        updateGlobalProgress();
      } else {
        if (isPaged() && pb.page != null) {
          showPage(win, pb.page, true);
        } else if (isPaged()) {
          let landed = false;
          for (const el of doc.body.children) {
            if (el.offsetTop >= pb.y - 40) { el.scrollIntoView({ block: "start", inline: "start" }); landed = true; break; }
          }
          if (landed) showPage(win, pageOf(win), true);
          else if (pb.page != null) showPage(win, pb.page, true);
        } else {
          win.scrollTo(0, pb.y);
        }
      }
      bindLandedPosition(href, toIdx, null);
      __lastRestoreVia = 'explicit';
    } else if (op.landing?.search) {
      // A destination that can't be found or read leaves the chapter at its start.
      try { scrollToMatch(doc, op.landing.search); } catch (e) { console.warn("Landing failed", e); }
      if (isPaged()) {
        showPage(win, pageOf(win), true);
      }
      bindLandedPosition(href, toIdx, null);
      __lastRestoreVia = 'explicit';
    } else if (op.landing?.annotation) {
      // An older, paragraph-based annotation: its painted words, else its paragraph.
      let landed = false;
      try { landed = landOnAnnotation(doc, win, op.landing.annotation); } catch (e) { console.warn("Landing failed", e); }
      if (landed) {
        bindLandedPosition(href, toIdx, null);
        __lastRestoreVia = 'explicit';
      } else {
        restoreStoredPosition(doc, win, href, toIdx);
      }
    } else if (op.landing?.scrub != null) {
      const frac = op.landing.scrub;
      if (isPaged()) {
        const pages = measurePages(win);
        showPage(win, Math.min(pages - 1, Math.round(frac * (pages - 1))), true);
      } else {
        const max = Math.max(1, docH(win) - win.innerHeight);
        win.scrollTo(0, frac * max);
      }
      bindLandedPosition(href, toIdx, null);
      __lastRestoreVia = 'explicit';
    } else {
      restoreStoredPosition(doc, win, href, toIdx);
    }
  }

  // 5. Update global progress and chrome
  syncBookmarkState();
  updateGlobalProgress();

  // 6. Reset activeNavigation and prepare both neighbors sequentially
  activeNavigation = null;
  transitioning = false;
  slideActive = false;
  slideDirGlobal = 0;
  try { resumeVisibleWidgets(); } catch (_) {}
  scheduleNeighborPrep(300);
}

function cancelNavigation(op, reason) {
  if (activeNavigation !== op) return;
  clearOpTimers(op);
  hideNavLoadingIndicator();

  const toFrame = op.toFrame;
  const fromFrame = op.fromFrame;
  if(AnnotationRenderer.cancel(toFrame?.contentDocument)) {
    toFrame._readerReady=false;toFrame._loadDoc=null;toFrame._loadFailed=op.targetHref;
  }
  const direction = op.toIndex - op.fromIndex;

  // Restore fromFrame (the current chapter) to resting position
  fromFrame.style.transition = "";
  fromFrame.style.left = "0";
  fromFrame.style.transform = "translateX(0px)";
  fromFrame.style.opacity = "1";

  // Park the aborted target on its side; re-park any other non-live frame
  // (three-frame window: the untouched neighbor must stay correctly parked).
  parkFrame(toFrame, direction > 0 ? 1 : -1);

  // Ensure fromFrame remains live
  cur = frames.indexOf(fromFrame);
  if (cur < 0) cur = 0;
  frames.forEach((f, idx) => f.classList.toggle("live", idx === cur));
  parkNeighbors();

  if (reason === 'timeout' || reason === 'load_error') {
    showNavRetryPrompt(op);
  }

  activeNavigation = null;
  transitioning = false;
  slideActive = false;
  slideDirGlobal = 0;
  try { resumeVisibleWidgets(); } catch (_) {}
  scheduleNeighborPrep(300);
}

function endTransition() {
  if (activeNavigation) {
    cancelNavigation(activeNavigation, 'manual_end');
  } else {
    transitioning = false;
    slideActive = false;
    slideDirGlobal = 0;
  }
}
window.endTransition = endTransition;

function cancelPrefetch() {
  if (prefetchTimer) {
    clearTimeout(prefetchTimer);
    prefetchTimer = null;
  }
}
function scheduleNeighborPrep(delay = 300) {
  cancelPrefetch();
  prefetchTimer = setTimeout(prepareNextNeighbor, delay);
}
/* Sequential both-neighbor preparation: next chapter first, then previous,
 * one at a time, only while fully idle (no navigation, drag, hidden page or
 * visible selection menu). A neighbor counts only when fully laid out in its
 * frame — never mere fetched text. Chains via the onFrameLoad idle path. */
function prepareNextNeighbor() {
  prefetchTimer = null;
  if (current < 0 || document.hidden) return;
  if (activeNavigation || slideActive || transitioning || isPageDragging ||
      (typeof pageDrag !== "undefined" && pageDrag)) {
    scheduleNeighborPrep(500);
    return;
  }
  try {
    if (typeof selBar !== "undefined" && selBar && !selBar.hidden) {
      scheduleNeighborPrep(500);
      return;
    }
  } catch (_) {}
  const jobs = [];
  if (current + 1 < spine.length && !frameForChapter(current + 1)) jobs.push(current + 1);
  if (current - 1 >= 0 && !frameForChapter(current - 1)) jobs.push(current - 1);
  if (!jobs.length) return;
  const i = jobs[0];
  const href = spine[i];
  let f = frameHoldingChapter(i);
  if (!f || f === curFrame()) f = pickLoadFrame(i);
  if (!f || f === curFrame()) { scheduleNeighborPrep(500); return; }
  if ((f._expectedHref === href || f.dataset.href === href) && !f._readerReady &&
      f._loadFailed !== href) {
    return; // already loading — onFrameLoad idle path chains the next job
  }
  f._loadId = ++frameLoadSeq;
  f._expectedHref = href;
  f._readerReady = false;
  f._loadDoc = null;
  f._loadFailed = null;
  f.dataset.href = href;
  f.style.transition = "none";
  f.style.transform = "translateX(0px)";
  f.style.opacity = "0";
  if (f.src === ROOT + href) f.src = 'about:blank'; // blank first: same-value assignment may not navigate
  f.src = ROOT + href;
}
/* Position a freshly prepared neighbor at its staged landing (next starts at
 * its beginning, previous at its end) using that chapter's own flow, then it
 * sits parked until swiped to. */
function positionPreparedFrame(frame) {
  const href = frame._expectedHref || frame.dataset.href || "";
  const idx = spine.indexOf(href);
  if (idx < 0 || !frame.contentWindow) return;
  try {
    if (idx === current + 1) {
      if (flowFor(href)) showPage(frame.contentWindow, 0, true);
      else frame.contentWindow.scrollTo(0, 0);
    } else if (idx === current - 1) {
      if (flowFor(href)) showPage(frame.contentWindow, measurePages(frame.contentWindow) - 1, true);
      else frame.contentWindow.scrollTo(0, Math.max(0, docH(frame.contentWindow) - frame.contentWindow.innerHeight));
    }
  } catch (_) {}
}
// Legacy name kept for init call sites.
function prefetchNeighbour() { prepareNextNeighbor(); }

function loadChapter(i, landingParam) {
  if (i < 0 || i >= spine.length) return;
  if (typeof finalizeSelection === "function") finalizeSelection('commit');
  cancelPrefetch();
  pauseAllMedia();
  pauseAllWidgets();
  navGeneration++;
  saveReadingPosition();

  // Cancel any prior navigation operation cleanly
  if (activeNavigation) {
    cancelNavigation(activeNavigation, 'superseded');
  }

  let landing = null;
  if (landingParam) {
    if (typeof landingParam === 'string') {
      if (landingParam === 'start' || landingParam === 'end') landing = landingParam;
      else landing = { search: landingParam };
    } else if (typeof landingParam === 'object') {
      // Fragment and text-offset destinations share scrollToMatch's precise
      // landing path. A bare object otherwise falls through to saved restore.
      landing = landingParam.fragment || landingParam.offset != null
        ? { search: landingParam } : landingParam;
    }
  } else if (pendingBookmark) { landing = { bookmark: pendingBookmark }; pendingBookmark = null; }
  else if (pendingScrubFrac != null) { landing = { scrub: pendingScrubFrac }; pendingScrubFrac = null; }
  else if (pendingPage != null) { landing = 'start'; pendingPage = null; }
  else if (pendingLastPage) { landing = 'end'; pendingLastPage = false; }
  pendingScrollTarget = null;

  const fromFrame = curFrame();
  const targetHref = spine[i];
  // Prefer the laid-out neighbor frame when jumping to it (instant turn);
  // otherwise stage a non-live frame without disturbing the other neighbor.
  let toFrame = frameForChapter(i);
  if (toFrame === fromFrame) toFrame = null;
  let alreadyReady = !!toFrame;
  if (!toFrame) {
    toFrame = pickLoadFrame(i);
    if (!toFrame || toFrame === fromFrame) {
      toFrame = frames.find(f => f !== fromFrame) || fromFrame;
    }
    alreadyReady = false;
  }

  const op = createNavigationOp({
    type: 'direct',
    fromIndex: current,
    toIndex: i,
    fromFrame,
    toFrame,
    targetHref,
    landing,
    phase: 'loading'
  });
  activeNavigation = op;
  transitioning = true;

  // If already laid out in its frame, complete navigation immediately
  if (alreadyReady && toFrame._loadDoc === toFrame.contentDocument) {
    completeNavigation(op);
    return;
  }

  // Otherwise, load the chapter into the staged frame and show indicator.
  // A same-URL assignment is a no-op while its load already died, so a
  // terminally failed frame must restart (Retry path) instead of waiting
  // for an event that will never come.
  showNavLoadingIndicator();
  if (toFrame._expectedHref !== targetHref || toFrame.src !== ROOT + targetHref ||
      toFrame._loadFailed === targetHref) {
    const bounceBlank = toFrame.src === ROOT + targetHref && toFrame._loadFailed === targetHref;
    toFrame._loadId = ++frameLoadSeq;
    toFrame._expectedHref = targetHref;
    toFrame._readerReady = false;
    toFrame._loadDoc = null;
    toFrame._loadFailed = null;
    toFrame.dataset.href = targetHref;
    toFrame.style.transition = "none";
    toFrame.style.transform = "translateX(0px)";
    toFrame.style.opacity = "0";
    if (bounceBlank) toFrame.src = 'about:blank'; // blank first: same-value assignment may not navigate
    toFrame.src = ROOT + targetHref;
  } else {
    toFrame.style.transition = "none";
    toFrame.style.transform = "translateX(0px)";
    toFrame.style.opacity = "0";
  }

  setOpTimeout(op, () => {
    cancelNavigation(op, 'timeout');
  }, 6000);
}

frames.forEach((f) => f.addEventListener("load", () => onFrameLoad(f)));
/* A book script set its chapter's location (location.href = …): the frame was
 * ready, and its document changed while its src stayed the same (every load
 * the reader makes clears _readerReady first and sets src). The page it went
 * to never becomes the reader's. A chapter of this book opens as its link
 * would; anything else (another site, which the app doesn't load, or a book
 * file that isn't a chapter) puts the chapter back at its place. A chapter
 * that keeps leaving is left alone after three tries in ten seconds. */
const bookNavigations = {};      // href -> recent recovery times
function recoverFromBookNavigation(frame) {
  const href = frame._expectedHref;
  frame._readerReady = false;
  frame._loadDoc = null;
  frame._foreignDoc = frame.contentDocument;   // no place is saved from it (null for another site)
  frame._loadFailed = href;       // loaded again before it is shown
  const now = Date.now();
  const recent = (bookNavigations[href] || []).filter(t => now - t < 10000);
  bookNavigations[href] = [...recent, now];
  if (recent.length >= 3) { hint("This chapter keeps leaving the page"); return; }
  let target = -1, fragment = "";
  try {
    const u = new URL(frame.contentWindow.location.href);   // another site's page isn't readable
    if (u.href.startsWith(ROOT)) {
      target = spineIndexForHref(u.href.slice(ROOT.length).split("#")[0].split("?")[0]);
      fragment = u.hash.slice(1);
    }
  } catch (_) {}
  if (frame !== curFrame()) { scheduleNeighborPrep(0); return; }
  const at = spine.indexOf(href);
  if (target >= 0 && (target !== at || fragment)) loadChapter(target, fragment ? { fragment } : "start");
  else if (at >= 0) loadChapter(at);
}
async function onFrameLoad(frame) {
  if (frame._readerReady && frame._loadDoc && frame.contentDocument !== frame._loadDoc && frame.src === frame._loadSrc) {
    recoverFromBookNavigation(frame);
    return;
  }
  /* EVERY frame gets enhanced (widgets, highlights, gestures) so a slide
   * always reveals fully-styled content. Restore-scroll only applies to
   * the frame that is becoming the live chapter. */
  const loadId = frame._loadId || (++frameLoadSeq);
  frame._loadId = loadId;
  const expectedHref = frame._expectedHref || frame.dataset.href;
  frame._expectedHref = expectedHref;
  let doc = frame.contentDocument;
  if (!doc || !expectedHref) return;

  const expectedUrl = new URL(ROOT + expectedHref, window.location.href).href;
  const matchesExpectedUrl = (d) => {
    if (!d) return false;
    if (d.__fallbackForUrl === expectedUrl) return true;
    try {
      const actualUrl = (d.location?.href || d.URL || "").split("#")[0].split("?")[0];
      const cleanExpected = expectedUrl.split("#")[0].split("?")[0];
      return actualUrl === cleanExpected || decodeURIComponent(actualUrl) === decodeURIComponent(cleanExpected);
    } catch (_) {
      return false;
    }
  };

  const isCurrentDoc = (allowParserError = false) => {
    return frame._loadId === loadId &&
           frame._expectedHref === expectedHref &&
           frame.contentDocument === doc &&
           (allowParserError || matchesExpectedUrl(doc));
  };

  try {
    const isParserError = !!(doc.querySelector?.("parsererror") || doc.documentElement?.tagName?.toLowerCase() === "parsererror");
    if (!matchesExpectedUrl(doc) && !isParserError) {
      console.warn("Mismatched loaded document URL:", doc.location?.href, "expected:", expectedUrl);
      return;
    }
    if (!doc.body && !isParserError) {
      // about:blank or transient empty document: wait for the real load,
      // but never wedge navigation — the op timeout (5-6s) guarantees unblock.
      // If this frame is a nav target stuck without body, fail fast.
      if (activeNavigation && activeNavigation.toFrame === frame && activeNavigation.phase === 'loading') {
        if (!frame.__emptyBodyTimer) {
          frame.__emptyBodyTimer = setTimeout(() => {
            frame.__emptyBodyTimer = null;
            if (activeNavigation && activeNavigation.toFrame === frame &&
                frame.contentDocument && !frame.contentDocument.body) {
              cancelNavigation(activeNavigation, 'load_error');
            }
          }, 2500);
        }
      }
      return;
    }
    if (frame.__emptyBodyTimer) { clearTimeout(frame.__emptyBodyTimer); frame.__emptyBodyTimer = null; }
    if (isParserError) {
      console.warn("parsererror detected in XHTML, falling back to text/html for", frame.src);
      try {
        const res = await fetch(frame.src);
        if (!isCurrentDoc(true)) return;
        if (res.ok) {
          const rawText = await res.text();
          if (!isCurrentDoc(true)) return;
          const parsed = new DOMParser().parseFromString(rawText, "text/html");
          if (!parsed.querySelector("base")) {
            const base = parsed.createElement("base");
            base.href = frame.src;
            parsed.head.insertBefore(base, parsed.head.firstChild);
          }
          doc = frame.contentDocument;
          if (!isCurrentDoc(true)) return;
          try {
            const imported = doc.importNode(parsed.documentElement, true);
            if (doc.documentElement) doc.documentElement.replaceWith(imported);
            else doc.appendChild(imported);
          } catch (_) {
            try {
              doc.replaceChild(doc.importNode(parsed.documentElement, true), doc.documentElement);
            } catch (e2) {
              doc.open();
              doc.write("<!DOCTYPE html>\n" + parsed.documentElement.outerHTML);
              doc.close();
            }
          }
          await new Promise(r => setTimeout(r, 20));
          doc = frame.contentDocument;
          if (doc) doc.__fallbackForUrl = expectedUrl;
          if (!isCurrentDoc()) return;
        } else {
          throw new Error("HTTP " + res.status + " while loading chapter");
        }
      } catch (err) {
        console.warn("Fallback HTML parse failed", err);
        throw err;
      }
      if (!doc || !doc.__fallbackForUrl) {
        throw new Error("Failed to recover chapter from parsererror");
      }
    }

    if (doc.contentType && (doc.contentType.includes("text/plain") || doc.contentType.includes("application/problem+json"))) {
      throw new Error("Server error or non-HTML document loaded: " + (doc.body?.textContent || "").slice(0, 100));
    }

    if (!isCurrentDoc()) return;
    enhanceChapter(doc);
    const annotationResult=await AnnotationRenderer.ready(doc);
    if(!isCurrentDoc())return;
    if(annotationResult.status!=='done') {
      frame._readerReady=false;frame._loadDoc=null;frame._loadFailed=expectedHref;
      if(activeNavigation?.toFrame===frame)cancelNavigation(activeNavigation,'load_error');
      return;
    }
  }
  catch (e) {
    console.error("enhance failed", e);
    frame._readerReady = false;
    frame._loadDoc = null;
    if (frame._expectedHref === expectedHref) frame._loadFailed = expectedHref;
    if (activeNavigation && activeNavigation.toFrame === frame) {
      cancelNavigation(activeNavigation, 'load_error');
    }
    return;
  }
  try {
    applyTheme();
    applyFontScale(frame.contentDocument);
    applyFlow(frame.contentDocument);
    applyMargin(frame.contentDocument);
    // Layout readiness is explicit: 'ready' means this document's fonts,
    // image/widget dimensions and pagination all settled, so the landing
    // applied at completion is final — no post-reveal correction jumps.
    // A missed bound ('timedOut') is "still preparing", not terminal
    // failure: while the SAME loading operation still owns this frame
    // (operation, load and document identities all matching), keep waiting
    // — a chapter ready at 900ms opens at 900ms. Only cancellation,
    // supersession, terminal failure ('failed'), or the operation's own
    // deadline (direct 6s / swipe 5s, then the bounded Retry path) ends the
    // wait. Without a live loading owner the miss holds instead: the frame
    // stays unmarked, the current chapter stays on screen with the loading
    // indicator and its cancel control live. Videos and running widgets are
    // never awaited: holders reserve geometry at mount time and subframe
    // loads don't gate readiness. Awaiting yields to the event loop, so the
    // interface stays responsive throughout; only genuine new navigation
    // supersedes the pending turn. Identity guards below ensure an
    // abandoned load can never reveal itself later.
    const loadOwned = () => {
      const op = activeNavigation;
      return !!op && op.toFrame === frame &&
        (op.phase === 'loading' || (op.phase === 'dragging' && op.type === 'swipe'));
    };
    let readiness = await ReadingLayout.ready(doc);
    while (readiness !== 'ready' && loadOwned() && isCurrentDoc()) {
      readiness = await ReadingLayout.ready(doc);
    }
    // Cold start with nothing on screen yet: there is no chapter to retain
    // and (with no live loading owner left) a bare hold would wedge on
    // blank with no recourse — so re-drive readiness boundedly instead.
    // (The first round resolves on real hardware; saturated cold starts can
    // starve rAF past the bound.)
    if (readiness !== 'ready' && current < 0 && isCurrentDoc()) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (!isCurrentDoc()) return;
        if (!activeNavigation || activeNavigation.toFrame !== frame ||
            activeNavigation.phase !== 'loading') break;
        readiness = await ReadingLayout.ready(doc);
        if (readiness === 'ready') break;
      }
    }
    if (!isCurrentDoc()) {
      return; // superseded or replaced mid-preparation: reveal nothing
    }
    if (readiness !== 'ready') {
      // No live loading owner left (cancelled, superseded, timed out, or an
      // idle prefetch): hold. Mark the attempt failed so only a fresh load
      // (new load identity, e.g. via Retry) may ever mark this frame ready
      // — a racing late completion must not flip it underneath.
      frame._readerReady = false;
      frame._loadDoc = null;
      if (frame._expectedHref === expectedHref) frame._loadFailed = expectedHref;
      const ownedByNav = activeNavigation &&
        (activeNavigation.toFrame === frame || activeNavigation.fromFrame === frame);
      if (!ownedByNav && frame !== curFrame()) {
        // Idle missed frame: park it offscreen (an opacity-0 frame at rest
        // would invisibly overlap the live chapter and swallow touches).
        // Geometry owned by a drag/load/animation is never touched here.
        try {
          const h = frame._expectedHref || frame.dataset.href || null;
          parkFrame(frame, (h && current - 1 >= 0 && h === spine[current - 1]) ? -1 : 1);
        } catch (_) {}
      }
      if (frame === curFrame()) {
        // Cold start has no owning operation (hence no op timeout), so a
        // bare hold would wedge on blank: restore the cheap position for a
        // visible provisional chapter, then stop. The stored anchor (if any)
        // is deliberately LEFT alone — unresolved layout cannot validate it,
        // and the freshness machinery decides its fate on later movement.
        // Later turns stage fresh loads and heal from here; the exact anchor
        // follows via the normal settle capture.
        try {
          const href = frame.dataset.href || spine[current];
          const w = curFrame().contentWindow;
          if (isPaged()) showPage(w, parseInt(localStorage.getItem(K("page-" + href)) || "0", 10), true);
          else w.scrollTo(0, parseFloat(localStorage.getItem(K("scroll-" + href)) || "0"));
          let page = null, scroll = null;
          try {
            if (isPaged()) page = pageOf(w);
            else scroll = w.scrollY;
          } catch (_) {}
          lastCheckpoint = { href, ch: current, anchor: null, page, scroll };
          restoreBound = true;
        } catch (_) {}
        frame.style.opacity = 1;
        frame.style.backgroundColor = THEME_COLORS[theme]?.background || "#fff";
        try { syncBookmarkState(); } catch (_) {}
        try { updateGlobalProgress(); } catch (_) {}
      }
      return;
    }
    if (doc.defaultView) measurePages(doc.defaultView);
    wireFramePosition(frame, doc);

    frame._readerReady = true;
    frame._loadDoc = doc;
    frame._loadSrc = frame.src;
    frame._loadFailed = null;
    frame._foreignDoc = null;
    frame.dispatchEvent(new Event("readerready"));
    /* theme flash fix: paint the frame's own background with the theme color
     * BEFORE it becomes visible — the iframe default is white, so night/sepia
     * readers saw a white flash on every turn */
    frame.style.backgroundColor = THEME_COLORS[theme]?.background || "#fff";

    // If an active navigation is waiting in 'loading' phase for this frame
    if (activeNavigation && activeNavigation.toFrame === frame && activeNavigation.phase === 'loading') {
      if (activeNavigation.type === 'swipe') {
        activeNavigation.destinationReady = true;
        checkSwipeReadyToAnimate(activeNavigation);
      } else {
        completeNavigation(activeNavigation);
      }
      return;
    }

    if (frame !== curFrame()) {
      // A frame owned by an active drag/load/animation stays where the
      // finger put it: a destination that finishes loading mid-drag must
      // NOT be parked offscreen here (it would vanish from under the
      // finger). Stage its landing scroll only, reveal it, keep transforms.
      if (activeNavigation &&
          (activeNavigation.toFrame === frame || activeNavigation.fromFrame === frame)) {
        if (activeNavigation.phase === 'dragging' && activeNavigation.toFrame === frame) {
          try { positionPreparedFrame(frame); } catch (_) {}
          try {
            const readyNow = frame._readerReady &&
              frame._expectedHref === activeNavigation.targetHref &&
              frame._loadDoc === frame.contentDocument;
            if (readyNow) frame.style.opacity = "1";
          } catch (_) {}
          return;
        }
        // Loading-held commits and settling animations own their geometry.
        return;
      }
      // Idle frame ready (neighbor preparation, not a turn): stage its
      // landing, park it on its side, and chain the next neighbor job.
      prefetchDone = true;
      try { positionPreparedFrame(frame); } catch (_) {}
      try {
        const h = frame._expectedHref || frame.dataset.href || null;
        if (h && current - 1 >= 0 && h === spine[current - 1]) parkFrame(frame, -1);
        else parkFrame(frame, 1);
      } catch (_) {}
      try { prepareNextNeighbor(); } catch (_) {}
      return;
    }  // idle frame ready

    frame.style.opacity = 1;

    // Cold start initial restoration (when reader is first opened and frame is curFrame())
    const href = frame.dataset.href || spine[current];
    const w = curFrame().contentWindow;
    restoreStoredPosition(doc, w, href, current);

    syncBookmarkState();
    updateGlobalProgress();
  } catch (err) {
    console.error("onFrameLoad post-enhance error", err);
    frame._readerReady = false;
    frame._loadDoc = null;
    if (frame._expectedHref === expectedHref) frame._loadFailed = expectedHref;
    if (activeNavigation && activeNavigation.toFrame === frame) {
      cancelNavigation(activeNavigation, 'load_error');
    }
  }
}

function wireFramePosition(frame, doc) {
  if (doc.__readerPositionWired) return;
  doc.__readerPositionWired = true;
  const w = doc.defaultView, href=frame.dataset.href;
  let lastY = 0;
  let lastSave = 0;
  let uiQueued = false;
  /* smoothness: all UI work happens at most once per animation frame.
   * Measuring docH here is safe — a scroll doesn't dirty layout, so the
   * read is cheap, and measuring (vs caching) keeps the % correct through
   * late font/image/widget reflows. */
  w.addEventListener("scroll", () => {
    if (frame !== curFrame()) return;
    try { lastScrollEventT = Date.now(); } catch (_) {}
    const pagedNow = isPaged();
    const pos = pagedNow ? w.scrollX : w.scrollY;
    const now = Date.now();
    if (now - lastSave > 200) {          // resume checkpoint, throttled
      lastSave = now;
      // Cheap only: chapter + page/scroll, no text scan. The exact anchor
      // follows from the settle debounce inside cheapCheckpoint.
      try { cheapCheckpoint(frame, doc, w, href, pos, pagedNow); } catch (e) {}
    }
    if (!uiQueued) {
      uiQueued = true;
      requestAnimationFrame(() => {
        uiQueued = false;
        if (frame !== curFrame() || w.document !== doc || !doc.documentElement) return;
        const max = pagedNow
          ? Math.max(1, w.document.documentElement.scrollWidth - w.innerWidth)
          : Math.max(1, docH(w) - w.innerHeight);
        const frac = (pagedNow ? w.scrollX : w.scrollY) / max;
        updateGlobalProgress(frac);
        if (pagedNow) {
          try { w.document.body.dataset.page = pageOf(w) + 1; } catch (e) {}
        }
      });
    }
    lastY = pos;
  }, { passive: true });

}

const bottomHintShown = {};      // href -> true (session-only learning hint)

// NOTE: neighbor preparation lives in prepareNextNeighbor() (both-neighbor
// sliding window); prefetchNeighbour() is kept as a legacy alias for it.

let tbTimer = null;
const TB_AUTOHIDE_MS = 4500;
function showToolbar() {
  clearTimeout(tbTimer);
  // A widget in fullscreen covers the page; the toolbar would sit over its ✕.
  if (document.body.classList.contains("fs-open")) return;
  isChromeToggling = true;
  document.body.classList.remove("tb-hidden");
  try { NATIVE?.setChromeVisible(true); } catch (_) {}
  setTimeout(() => { isChromeToggling = false; }, 350);
  /* Lithium parity (review P1-4): chrome ALWAYS auto-hides when visible */
  tbTimer = setTimeout(() => {
    if (!aaPanel.hidden || !overflowMenu.hidden || isDrawerOpen() || !searchOverlay.hidden) { showToolbar(); return; }
    hideToolbarNow();
  }, TB_AUTOHIDE_MS);
}
function hideToolbarNow() {
  isChromeToggling = true;
  document.body.classList.add("tb-hidden");
  try { NATIVE?.setChromeVisible(false); } catch (_) {}
  setTimeout(() => { isChromeToggling = false; }, 350);
}
/* panels/menus live attached to the chrome — they die with it (user: the
 * Aa menu stayed open after the header slid away) */
function dismissChromeFloaters() {
  if (typeof aaPanel !== "undefined" && aaPanel) aaPanel.hidden = true;
  if (typeof overflowMenu !== "undefined" && overflowMenu) overflowMenu.hidden = true;
}
/* THE tap gesture: toggle reader chrome; shown state always re-arms auto-hide */
function toggleChrome() {
  if (document.body.classList.contains("tb-hidden")) showToolbar();
  else { clearTimeout(tbTimer); dismissChromeFloaters(); hideToolbarNow(); }
}

/* find and reveal the paragraph containing a search match */
/* Shows an annotation's words: its painted span (the renderer has finished by
 * the time a chapter lands), else paragraph N as the renderer counts them. */
function landOnAnnotation(doc, win, a) {
  const el = (a.id && doc.querySelector(`[data-hn-id="${CSS.escape(a.id)}"]`)) ||
    (Number.isInteger(a.paragraph) && a.paragraph >= 0 ? doc.body.querySelectorAll('p')[a.paragraph] : null);
  if (!el) return false;
  if (isPaged()) showPage(win, ReadingLayout.pageAt(doc, el.getBoundingClientRect()), true);
  else el.scrollIntoView({ block: 'center' });
  return true;
}
/* A link's destination in a chapter: the element with that id, or a legacy
 * named anchor (<a name>). A malformed escape (#%E0%A4) is used as written. */
function fragmentTarget(doc, fragment) {
  if (!doc || !fragment) return null;
  let decoded = fragment;
  try { decoded = decodeURIComponent(fragment); } catch (_) {}
  for (const name of new Set([decoded, fragment])) {
    const el = doc.getElementById(name) || doc.querySelector(`a[name="${CSS.escape(name)}"],[name="${CSS.escape(name)}"]`);
    if (el) return el;
  }
  return null;
}
function scrollToMatch(doc, text) {
  if (text && typeof text === 'object') {
    if (text.fragment) {
      const el = fragmentTarget(doc, text.fragment);
      if (el) { const w=doc.defaultView; if (!w) return; if(isPaged()) showPage(w,ReadingLayout.pageAt(doc,el.getBoundingClientRect()),true); else el.scrollIntoView({block:'start'}); }
    } else {
      ReadingLayout.restore(doc,text);
      const r=ReadingLayout.rangeAt(doc,text.offset,text.length || 1);
      const win = doc.defaultView;
      if (r && win?.CSS?.highlights) {
        try {
          win.CSS.highlights.set('search-result',new win.Highlight(r));
          const style=doc.createElement('style');style.textContent='::highlight(search-result){background:#ffe082;color:#111}';doc.head?.append(style);
          setTimeout(()=>{
            try { doc.defaultView?.CSS?.highlights?.delete('search-result'); } catch (_) {}
          },2500);
        } catch (_) {}
      }
    }
    return;
  }
  const needle = text.toLowerCase().slice(0, 60);
  for (const p of doc.querySelectorAll("p, li, h1, h2, h3")) {
    if ((p.textContent || "").toLowerCase().includes(needle)) {
      p.scrollIntoView({ block: "center" });
      p.style.transition = "background .3s";
      p.style.background = "#ffe9a8";
      setTimeout(() => p.style.background = "", 2500);
      return;
    }
  }
}

/* ---------- chapter enhancement ---------- */

function markIllustrationParagraphs(doc) {
  for (const p of doc.querySelectorAll("p")) {
    const image = p.children.length === 1 ? p.firstElementChild : null;
    // :only-child ignores text nodes. Be conservative about publisher markup:
    // only a direct image, whitespace (including XHTML CDATA), and comments.
    const imageOnly = image?.localName === "img" && [...p.childNodes].every(node =>
      node === image || node.nodeType === Node.COMMENT_NODE ||
      ((node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) && !node.textContent.trim()));
    p.toggleAttribute("data-reader-illustration", imageOnly);
  }
}

function enhanceChapter(doc) {
  if (!doc.body) return;
  markIllustrationParagraphs(doc);

  if (!doc.documentElement.lang && !doc.documentElement.getAttributeNS("http://www.w3.org/XML/1998/namespace","lang") && bookLanguage) doc.documentElement.lang = bookLanguage;
  const href = doc.defaultView.frameElement?.dataset.href;
  // Every chapter, including marker-less ones, uses the same package decision.
  doc.body.classList.toggle('hp-enhanced', isEnhancedHPEdition);
  doc.body.classList.toggle('hp-front', isEnhancedHPEdition && isFrontMatter(href));

  const style = doc.createElement("style");
  style.id = "hp-reader-style";
  // :where() (not :is()) keeps the rewritten rules at their WRITTEN
  // specificity. :is() borrows #reader-columns' ID specificity and would
  // shadow every ID-less override (e.g. hp-toc centering) in both modes.
  style.textContent = GENERIC_READER_CSS + (doc.body.classList.contains('hp-enhanced') ? READER_CSS.replaceAll("body >", ":where(body, #reader-columns) >") : '');
  doc.head.appendChild(style);

  const themeStyle = doc.createElement("style");
  themeStyle.id = "hp-theme";
  doc.head.appendChild(themeStyle);

  rescaleFixedFontSizes(doc);
  applyFontScale(doc);
  applySelectionColor(doc, lastHighlightColor);

  if (doc.body.classList.contains("hp-front")) tidyFrontMatter(doc);

  /* idempotence guard: a frame's document can be enhanced more than once
   * (initial load + prefetch re-load of the same doc). Without this,
   * wireLinks/wireSelection stack DUPLICATE listeners whose competing
   * closures turn one swipe into contradictory begin/commit sequences. */
  if (doc.__hpWired) return;
  doc.__hpWired = true;

  installNativeMedia(doc);
  const win = doc.defaultView;
  if (win) {
    try {
      win.eval(`
        try { Object.defineProperty(window, 'parent', { get: () => window, configurable: true }); } catch (_) {}
        try { Object.defineProperty(window, 'top', { get: () => window, configurable: true }); } catch (_) {}
      `);
    } catch (_) {
      try { Object.defineProperty(win, 'parent', { get: () => win, configurable: true }); } catch (_) {}
      try { Object.defineProperty(win, 'top', { get: () => win, configurable: true }); } catch (_) {}
    }
    try {
      const prefix = `book:${BOOK}:`;
      const scopedStorage = {
        getItem: (k) => localStorage.getItem(prefix + k),
        setItem: (k, v) => localStorage.setItem(prefix + k, String(v)),
        removeItem: (k) => localStorage.removeItem(prefix + k),
        clear: () => {
          Object.keys(localStorage).forEach(k => { if (k.startsWith(prefix)) localStorage.removeItem(k); });
        },
        key: (i) => {
          const keys = Object.keys(localStorage).filter(k => k.startsWith(prefix));
          return keys[i] ? keys[i].slice(prefix.length) : null;
        },
        get length() {
          return Object.keys(localStorage).filter(k => k.startsWith(prefix)).length;
        }
      };
      Object.defineProperty(win, 'localStorage', { get: () => scopedStorage, configurable: true });
    } catch (_) {}
  }
  enhanceWidgets(doc);
  watchWidgets(doc);
  renderHighlights(doc);
  wireHighlightTaps(doc);
  wireSelection(doc);
  wireLinks(doc);
}

const READER_FONT_URL = new URL('fonts/ArbutusSlab-Regular.ttf', location.href).href;
const GENERIC_READER_CSS = `
@font-face{font-family:ReaderDomine;font-weight:400;font-style:normal;src:url("${new URL("fonts/Domine-Regular.ttf",location.href).href}")}
@font-face{font-family:ReaderDomine;font-weight:700;font-style:normal;src:url("${new URL("fonts/Domine-Bold.ttf",location.href).href}")}
@font-face{font-family:ReaderLato;font-weight:400;font-style:normal;src:url("${new URL("fonts/Lato-Regular.ttf",location.href).href}")}
@font-face{font-family:ReaderLato;font-weight:700;font-style:normal;src:url("${new URL("fonts/Lato-Bold.ttf",location.href).href}")}
@font-face{font-family:ReaderLato;font-weight:400;font-style:italic;src:url("${new URL("fonts/Lato-Italic.ttf",location.href).href}")}
@font-face{font-family:ReaderLato;font-weight:700;font-style:italic;src:url("${new URL("fonts/Lato-BoldItalic.ttf",location.href).href}")}
@font-face{font-family:ReaderOpenSans;font-weight:400;font-style:normal;src:url("${new URL("fonts/OpenSans-Regular.ttf",location.href).href}")}
@font-face{font-family:ReaderOpenSans;font-weight:700;font-style:normal;src:url("${new URL("fonts/OpenSans-Bold.ttf",location.href).href}")}
@font-face{font-family:ReaderOpenSans;font-weight:400;font-style:italic;src:url("${new URL("fonts/OpenSans-Italic.ttf",location.href).href}")}
@font-face{font-family:ReaderOpenSans;font-weight:700;font-style:italic;src:url("${new URL("fonts/OpenSans-BoldItalic.ttf",location.href).href}")}
@font-face{font-family:ReaderPTSerif;font-weight:400;font-style:normal;src:url("${new URL("fonts/PT_Serif-Regular.ttf",location.href).href}")}
@font-face{font-family:ReaderPTSerif;font-weight:700;font-style:normal;src:url("${new URL("fonts/PT_Serif-Bold.ttf",location.href).href}")}
@font-face{font-family:ReaderPTSerif;font-weight:400;font-style:italic;src:url("${new URL("fonts/PT_Serif-Italic.ttf",location.href).href}")}
@font-face{font-family:ReaderPTSerif;font-weight:700;font-style:italic;src:url("${new URL("fonts/PT_Serif-BoldItalic.ttf",location.href).href}")}
@font-face{font-family:ArbutusSlab-Regular;src:url("${READER_FONT_URL}")}
body{font-family:ArbutusSlab-Regular;word-break:break-word}
img,video{max-width:100%!important}
/* Aspect preservation is unconditional: publisher stylesheets pin fixed
 * pt heights on full-page illustrations, and chapters without HP markers
 * never receive READER_CSS (with its own height:auto). Without this,
 * any image wider than the column renders vertically stretched. */
img{height:auto!important}
/* Center only paragraphs verified to contain an image and no meaningful
 * sibling content. The marker survives moving into/out of paged columns. */
p[data-reader-illustration] > img{display:block!important;margin-left:auto!important;margin-right:auto!important}
sup{vertical-align:top!important}sub{vertical-align:bottom!important}
aside[epub\\:type="footnote"]{display:none}
`;
const CHAPTER_TYPO = `
  text-indent: 0 !important; text-align: center !important; margin: 0 0 1.6em !important;
  font-family: "HarryPotterFawkes-Regular", Georgia, serif !important;
  font-size: 1.9em; line-height: 1.25;`;

const READER_CSS = `
  html { overflow-y: auto; }
  body {
    font-family: "CrimsonText-Roman", Georgia, serif !important;
    line-height: 1.65 !important;
    color: #171310 !important;
    max-width: 42em;
    margin: 0 auto !important;
    padding: 1.6em 1.2em 4em !important;
    text-align: justify;
    -webkit-hyphens: auto;
    hyphens: auto;
  }
  body > p { margin: 0 0 .1em !important; text-indent: 1.35em !important; text-align: justify !important; }
  body > p:first-of-type,
  body > p.dropcap-parent { text-indent: 0 !important; }

  body > p.s2 { text-indent: 0 !important; text-align: center !important; margin: 2.6em 0 .6em !important;
    font-size: 1em; letter-spacing: .35em; color: #6d5842; }
  /* split rules: engines without :has support drop only the second rule */
  body > p.s3 { ${CHAPTER_TYPO} }
  body > p:has(span[role="heading"]) { ${CHAPTER_TYPO} }
  /* Only the paragraph's own first span is the drop cap. A highlight,
     search mark or other span nested in the text must not become one. */
  .dropcap-parent > span:first-child:not(.hp-hl) {
    float: left; font-size: 3.1em; line-height: .82; padding: .02em .07em 0 0;
    font-family: "HarryPotterFawkes-Regular", Georgia, serif;
  }
  a { color: inherit; text-decoration: none; }
  img { max-width: 100% !important; height: auto !important; }
  figure { margin: 1.2em 0 !important; }

  body.hp-front { text-align: center; }
  body.hp-front > p { text-indent: 0 !important; font-size: 1rem !important;
    text-align: center !important;
    margin: .5em 1.2em !important; line-height: 1.7 !important; }
  body.hp-front p.hp-title { font-size: 1.6rem !important; margin: 1.2em 0 1em !important;
    font-family: "HarryPotterFawkes-Regular", Georgia, serif; letter-spacing: .08em; }
  body.hp-front img { max-width: min(100%, 640px) !important; height: auto !important; }

  /* iBooks footnotes hidden EXCEPT Rowling's quill pop-overs, which are
   * viewport-widget asides shown inline (parchment card) */
  aside[epub\\:type="footnote"] { display: none !important; }
  aside[id^="viewport-popup"] {
    display: block !important;
    background: #f5efe2 !important;
    border: 1px solid #d8c9a8; border-radius: 10px;
    padding: 1em 1.2em !important; margin: 1.4em auto !important;
    max-width: 40em;
    font-size: .92em; line-height: 1.55 !important; text-align: left !important;
    color: #4a3b26 !important;
    box-shadow: 0 2px 8px rgba(0,0,0,.12);
  }
  aside[id^="viewport-popup"] object { all: unset; display: block !important; }
  aside[id^="viewport-popup"] div, aside[id^="viewport-popup"] p {
    display: block !important; margin: 0 0 .6em !important;
    text-indent: 0 !important; text-align: left !important;
  }
`;

function tidyFrontMatter(doc) { BookContent.tidyFrontMatter(doc); }

function enhanceWidgets(doc) {
  for (const obj of [...doc.querySelectorAll("object[data-bundle-path]")]) {
    const bundle = obj.getAttribute("data-bundle-path");
    const geo = (obj.getAttribute("data-fullscreen-stage-geometry") || "")
      .match(/affineGeometry\((\d+),(\d+)/);
    const w = geo ? +geo[1] : 1024, h = geo ? +geo[2] : 768;
    const autoplay = obj.getAttribute("data-autoplay") === "yes";

    const holder = doc.createElement("div");
    holder.className = "hp-widget";
    // The ⛶/▶ controls are not book text: counted, they shifted every later
    // highlight, search and position offset (and ▶ disappears on tap).
    holder.dataset.readerIgnore = "true";
    let resource = (bundle || '').split(/[?#]/)[0];
    try { resource = decodeURIComponent(resource); } catch (_) {}
    holder.__readerDecorativeAutoplay = isEnhancedHPEdition &&
      /(?:^|\/)B[1-7]C\d+M\d+(?:\.[^/]*)?\.wdgt(?:\/|$)/i.test(resource);
    holder.dataset.w = w; holder.dataset.h = h; holder.dataset.bundle = bundle;
    holder.style.cssText =
      "position:relative;margin:1.2em auto;width:100%;max-width:" + w + "px;" +
      "aspect-ratio:" + w + "/" + h + ";background:#000;overflow:hidden;" +
      "border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.35);";

    const fsBtn = doc.createElement("button");
    fsBtn.textContent = "\u26F6";
    fsBtn.className = "hp-fsbtn";
    /* round-3 P1: .hp-fsbtn styles lived only in the SHELL's reader.css —
     * inside a chapter doc this button was an unstyled 27x24 inline node.
     * Inline styles are frame-proof. */
    fsBtn.style.cssText =
      "position:absolute;top:8px;right:8px;z-index:3;width:44px;height:44px;" +
      "border-radius:22px;border:none;background:rgba(0,0,0,.5);color:#fff;" +
      "font-size:17px;line-height:44px;text-align:center;cursor:pointer;";
    holder.appendChild(fsBtn);

    const start = () => mountWidget(holder, bundle, w, h);
    if (autoplay) start();
    else {
      const poster = obj.querySelector("img");
      const cover = doc.createElement("div");
      cover.style.cssText =
        "position:absolute;inset:0;z-index:2;display:flex;align-items:center;" +
        "justify-content:center;background:#000;cursor:pointer;font-size:52px;color:#fff;";
      if (poster) {
        cover.style.background = "#000 url(" + poster.getAttribute("src") +
          ") center/contain no-repeat";
      }
      cover.textContent = "\u25B6";
      cover.addEventListener("click", () => { cover.remove(); start(); });
      holder.appendChild(cover);
    }

    /* fullscreen: move the LIVE holder to a top-layer black stage
     * (requestFullscreen is unreliable inside WebView iframes) */
    fsBtn.addEventListener("click", () => openWidgetFullscreen(holder));

    obj.replaceWith(holder);
  }
}

let fsReturn = null;             // restore info for the in-place fullscreen
function openWidgetFullscreen(holder) {
  if (fsReturn) return;          // already open
  /* Round-3 P1 fix: MOVING the holder to a shell-level stage killed the
   * widget iframe's document (contentDocument → null, black void). Instead,
   * promote the holder IN PLACE to position:fixed — same node, same iframe,
   * video keeps playing. */
  const doc = holder.ownerDocument;
  fsReturn = { doc: doc, holder, prev: {} };
  for (const k of ["position","top","left","width","maxWidth","height",
                   "margin","zIndex","borderRadius","aspectRatio"]) {
    fsReturn.prev[k] = holder.style[k] || "";
  }
  // The holder's own fullscreen button would sit under the close button.
  const fsBtn = holder.querySelector(":scope > .hp-fsbtn");
  fsReturn.fsBtn = fsBtn || null;
  fsReturn.fsBtnDisplay = fsBtn ? (fsBtn.style.display || "") : "";
  if (fsBtn) fsBtn.style.display = "none";
  Object.assign(holder.style, {
    position: "fixed", top: "0", left: "0",
    width: "100vw", maxWidth: "none", height: "100vh",
    margin: "0", zIndex: "2147483000", borderRadius: "0", aspectRatio: "auto"
  });
  if (!doc.getElementById("hp-fs-close")) {
    const btn = doc.createElement("button");
    btn.id = "hp-fs-close";
    btn.dataset.readerIgnore = "true";
    btn.textContent = "\u2715";
    btn.style.cssText =
      "position:fixed;top:calc(10px + env(safe-area-inset-top));right:10px;" +
      "z-index:2147483600;width:48px;height:48px;border-radius:24px;border:none;" +
      "background:rgba(0,0,0,.55);color:#fff;font-size:18px;cursor:pointer;";
    btn.addEventListener("click", closeWidgetFullscreen);
    doc.body.appendChild(btn);
  }
  document.body.classList.add("fs-open");     // keep reader chrome hidden
  clearTimeout(tbTimer); dismissChromeFloaters(); hideToolbarNow();
}

function closeWidgetFullscreen() {
  if (!fsReturn) return;
  const doc = fsReturn.doc;
  const holder = fsReturn.holder;
  if (holder) {
    for (const k of Object.keys(fsReturn.prev))
      holder.style[k] = fsReturn.prev[k];
  }
  if (fsReturn.fsBtn) {
    try { fsReturn.fsBtn.style.display = fsReturn.fsBtnDisplay; } catch (_) {}
  }
  const btn = doc.getElementById("hp-fs-close");
  if (btn) btn.remove();
  fsReturn = null;
  document.body.classList.remove("fs-open");
}

function mountWidget(holder, bundle, w, h) {
  const doc = holder.ownerDocument;
  const stage = doc.createElement("div");
  stage.style.cssText =
    "position:absolute;top:0;left:0;width:" + w + "px;height:" + h + "px;" +
    "transform-origin:0 0;";
  const wf = doc.createElement("iframe");
  wf.style.cssText = "width:" + w + "px;height:" + h + "px;border:0;";
  wf.allow = "autoplay";
  wf.src = bundle + "/index.html"; // resolved against the chapter doc
  stage.appendChild(wf);
  holder.appendChild(stage);

  const fit = () => {
    // Holder can be 0-size when mounted into a not-yet-laid-out chapter;
    // scaling to 0/NaN stranded widgets invisible or cropped at an edge.
    // Skip until layout gives real dimensions (ResizeObserver re-fires).
    const cw = holder.clientWidth, ch = holder.clientHeight;
    if (!cw || !ch) return;
    // CONTAIN, never cover: min() letterboxes with the holder's black
    // background instead of cropping. (max() here is what blew fullscreen
    // widgets up to a cropped left slice.) In-page the holder keeps the
    // stage aspect, so offsets are 0 and rendering is unchanged.
    const s = Math.min(cw / w, ch / h);
    if (!isFinite(s) || s <= 0) return;
    stage.style.transform = "scale(" + s + ")";
    stage.style.left = Math.max(0, (cw - w * s) / 2) + "px";
    stage.style.top = Math.max(0, (ch - h * s) / 2) + "px";
  };
  fit();
  if (window.ResizeObserver) new ResizeObserver(fit).observe(holder);
  else window.addEventListener("resize", fit);

  wf.addEventListener("load", () => {
    const wd = wf.contentDocument;
    if (!wd) return;
    try { fit(); } catch (_) {}
    // A live getter also gates the converted widget's own resize/load retries.
    // No callback may restore a stale visibility-only permission behind a drawer.
    try {
      Object.defineProperty(wd.defaultView, "__hpWidgetCanPlay", {
        configurable: true,
        get: () => canPlayMedia(wd, holder)
      });
    } catch (_) {}
    wd.__readerDecorativeAutoplay = !!holder.__readerDecorativeAutoplay;
    installNativeMedia(wd, false);
    /* Kick visible autoplay here: the intersection entry often fired before
     * the widget document (and its <video> nodes) existed, so there was
     * nothing to play then — leaving a still poster frame instead of video. */
    try {
      const r = holder.getBoundingClientRect();
      const vw = doc.defaultView;
      const vh = vw ? vw.innerHeight : 0, vww = vw ? vw.innerWidth : 0;
      const area = (r.width * r.height) || 1;
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) *
                  Math.max(0, Math.min(r.right, vww) - Math.max(r.left, 0));
      if (vis >= area * 0.25) {
        try { VISIBLE_WIDGETS.add(holder); } catch (_) {}
      } else VISIBLE_WIDGETS.delete(holder);
    } catch (_) {}
    const tryPlay = () => playWidgetMedia(wd, holder);
    const pause = () => pauseWidgetMedia(wd);
    wd.defaultView.addEventListener('pagehide', pause, { once: true });
    wd.addEventListener('visibilitychange', () => {
      if (!canPlayMedia(wd, holder)) pause();
      else tryPlay();
    });
    /* Chromium natively autoplays muted videos on load regardless of JS,
     * and widget code retries via resize handlers — so enforce visibility
     * for a while after mount. Off-screen moments stay dark until scrolled
     * into view (the IntersectionObserver flips the gate back). */
    const enforce = () => {
      if (!canPlayMedia(wd, holder)) pause();
    };
    enforce();
    setTimeout(enforce, 400);
    setTimeout(enforce, 1200);
    wd.querySelectorAll("video").forEach(v => v.setAttribute("playsinline", ""));
    tryPlay();   // only if eligible; the observer handles the rest
    wd.defaultView.addEventListener("touchstart", tryPlay, { once: true, passive: true });
    const wgt = wd.defaultView.widget;
    if (wgt) {
      try { wgt.didEnterWidgetMode && wgt.didEnterWidgetMode(); } catch (e) {}
    }
    wd.defaultView.dispatchEvent(new Event("resize"));
  });
}

function repairEmptyLinkTargets(root) {
  for (const link of root.querySelectorAll('a[href]')) {
    if ((link.getAttribute('href') || '').trim()) continue;
    // Some EPUBs print the URL but leave href empty (which reloads the chapter).
    // Recover only a whole, explicit URL; preserve all existing destinations.
    const label = link.textContent.trim();
    if (!/^(?:https?:\/\/|mailto:)\S+$/i.test(label)) continue;
    try {
      const url = new URL(label);
      if (["http:", "https:", "mailto:"].includes(url.protocol)) {
        link.setAttribute('href', url.href);
      }
    } catch (_) {}
  }
}

function wireLinks(doc) {
  repairEmptyLinkTargets(doc);
  /* taps NEVER move the book — they only toggle the reader chrome */
  doc.addEventListener("click", async (ev) => {
    if (ev.target.closest?.("video,audio,button,input,select,textarea,.hp-widget")) return;
    const a = ev.target.closest?.("a[href]");
    if (a) {
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('javascript:')) return;
      const guid = rawHref.match(/chapterguid\(([^)]+)\)(?:#(.*))?/);
      if (guid && spineGuid[guid[1]] != null) {
        ev.preventDefault();
        typeof pushNavStack === "function" && pushNavStack();
        // iBooks puts chapterguid(...) after its own URL hash delimiter.
        // Only a fragment following the closing parenthesis is a passage.
        const fragment = guid[2] || '';
        loadChapter(spineGuid[guid[1]], fragment ? { fragment } : 'start');
        return;
      }
      let url;
      try {
        url = new URL(rawHref, doc.URL);
      } catch (err) {
        ev.preventDefault();
        hint("Invalid link");
        return;
      }
      if (!url.href.startsWith(ROOT)) {
        ev.preventDefault();
        if (["http:", "https:", "mailto:"].includes(url.protocol)) {
          window.open(url.href, "_blank");
        } else {
          hint("External links are disabled");
        }
        return;
      }

      const targetFileUrl = url.href.split('#')[0];
      const curDocFileUrl = doc.URL.split('#')[0];
      const isSameDoc = targetFileUrl === curDocFileUrl;
      const fragment = url.hash.slice(1);
      let decodedFrag = '';
      try { decodedFrag = decodeURIComponent(fragment); } catch (e) { decodedFrag = fragment; }

      const type = (a.getAttribute('epub:type') || a.getAttributeNS('http://www.idpf.org/2007/ops','type') || '').split(/\s+/);
      if (type.includes('noteref')) {
        ev.preventDefault();
        (async () => {
          try {
            let targetDoc;
            if (isSameDoc) {
              targetDoc = doc;
            } else {
              const resp = await fetch(targetFileUrl);
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              const text = await resp.text();
              const relPath = targetFileUrl.slice(ROOT.length);
              targetDoc = parseDocument(text, getManifestMediaType(relPath) || 'application/xhtml+xml');
            }
            const note = decodedFrag ? (targetDoc.getElementById(decodedFrag) || targetDoc.querySelector(`[name="${CSS.escape(decodedFrag)}"]`)) : null;
            if (note) {
              showFootnote(note, targetFileUrl);
            } else {
              hint("Note not found");
            }
          } catch (err) {
            console.warn("Failed to load footnote:", err);
            hint("Note not found");
          }
        })();
        return;
      } else if (isSameDoc) {
        if (!fragment) {
          ev.preventDefault();
          typeof pushNavStack === "function" && pushNavStack();
          loadChapter(current, 'start');
          return;
        }
        const targetEl = fragmentTarget(doc, fragment);
        if (targetEl) {
          ev.preventDefault();
          typeof pushNavStack === "function" && pushNavStack();
          scrollToMatch(doc, { fragment });
        } else {
          ev.preventDefault();
          hint("Destination not found");
        }
        return;
      } else {
        let file = '';
        try { file = decodeURI(targetFileUrl.slice(ROOT.length)); } catch (e) { file = targetFileUrl.slice(ROOT.length); }
        const index = spine.findIndex(h => {
          try { return decodeURI(h) === file; } catch (e) { return h === file; }
        });
        if (index >= 0) {
          ev.preventDefault();
          typeof pushNavStack === "function" && pushNavStack();
          loadChapter(index, fragment ? { fragment } : 'start');
          return;
        }
        // Non-spine internal document
        ev.preventDefault();
        (async () => {
          try {
            const resp = await fetch(targetFileUrl);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const text = await resp.text();
            const relPath = targetFileUrl.slice(ROOT.length);
            const targetDoc = parseDocument(text, getManifestMediaType(relPath) || 'application/xhtml+xml');
            const targetEl = decodedFrag ? (targetDoc.getElementById(decodedFrag) || targetDoc.querySelector(`[name="${CSS.escape(decodedFrag)}"]`)) : targetDoc.body;
            if (targetEl) {
              showFootnote(targetEl, targetFileUrl);
            } else {
              hint("Destination not found");
            }
          } catch (e) {
            hint("Destination not found");
          }
        })();
        return;
      }
    }
    /* full-screen on any content image (Lithium parity) — except the
     * popover quill icons and widget internals */
    const img = ev.target.closest && ev.target.closest("img");
    if (img) {
      const src = img.getAttribute("src") || "";
      const w = Math.max(img.naturalWidth || 0, parseInt(img.getAttribute("width") || "0", 10) || 0);
      if (!src.includes("PopoverQuill") &&
          !img.closest(".hp-widget") && !img.closest("aside[id^='viewport-popup']") &&
          (w > 60)) {
        openImageViewer(img.currentSrc || img.src);
        return;
      }
    }
    if (ev.target.closest && ev.target.closest(".hp-widget")) return;
    /* paged mode: edge taps page (Lithium standard: left 25%, right 25%); centre 50%
     * toggles chrome */
    /* During a transition animation touches wait; during a chapter load the
     * interface stays alive — ordinary taps act normally and only genuine
     * new navigation (swipe/beginSlide, loadChapter, scrub) supersedes. */
    if (activeNavigation && activeNavigation.phase === 'settling') {
      return;
    }
    if (isPaged()) {
      const x = ev.clientX, vw = doc.defaultView.innerWidth;
      if (x < vw * 0.25) { pageStep(-1); return; }
      if (x > vw * 0.75) { pageStep(1); return; }
    }
    toggleChrome();              // THE tap gesture: chrome only
  });
  doc.addEventListener("touchstart", () => { userCanHide = true; }, { passive: true });
  doc.addEventListener("wheel", () => { userCanHide = true; }, { passive: true });
  let tsX = null, tsY = null, tsT = 0, slideDir = 0, slideReady = false;
  let pageDrag = false, pageStartLeft = 0, pageStartX = 0;
  doc.addEventListener("touchstart", (e) => {
    tsX = null;
    // Settling (~200ms animation) doesn't track new gestures. A chapter load
    // must NOT cancel here: incidental touches stay ordinary, and a real
    // swipe supersedes explicitly via beginSlide.
    if (activeNavigation && activeNavigation.phase === 'settling') {
      return;
    }
    if (e.touches.length !== 1 || e.target.closest?.(INTERACTIVE_SELECTOR) || !doc.getSelection()?.isCollapsed) return;
    /* screenX: fixed to the APP viewport. clientX is relative to this
     * iframe, which TRANSLATES during a slide — clientX deltas cancel
     * themselves out and the slide never progresses (found the hard way). */
    tsX = e.touches[0].screenX; tsY = e.touches[0].screenY; tsT = Date.now();
    slideDir = 0; slideReady = false; pageDrag = false; isPageDragging = false;
    cancelPrefetch();
  }, { passive: true });
  doc.addEventListener("touchmove", (e) => {
    /* an ESTABLISHED slide keeps tracking regardless of `transitioning`
     * (beginSlide sets it to block taps/scrolls — it must not block the
     * slide's own motion, which is what made turns feel instant/janky) */
    if (slideDir && slideReady) {
      if (tsX === null) return;
      if (e.cancelable) e.preventDefault();
      moveSlide(e.touches[0].screenX - tsX);
      return;
    }
    if (pageDrag) {
      if (tsX === null) return;
      if (e.cancelable) e.preventDefault();
      const dx = e.touches[0].screenX - pageStartX;
      /* at a page boundary the drag hands off to the chapter slide */
      const w2 = curFrame().contentWindow;
      const pages = measurePages(w2);
      const p = pageOf(w2);
      if ((pageStartLeft <= 2 && dx > 0 && p === 0) ||
          (pageStartLeft >= (pages - 1) * w2.innerWidth - 2 && dx < 0 && p === pages - 1)) {
        pageDrag = false;
        isPageDragging = false;
        slideDir = dx > 0 ? -1 : 1;
        const target = current + slideDir;
        if (target < 0 || target >= spine.length) { slideDir = 0; return; }
        slideReady = true;
        beginSlide(slideDir, dx);
        return;
      }
      setLogicalPageOffset(w2, pageStartLeft - dx);
      w2.document.body.dataset.page = pageOf(w2) + 1;
      return;
    }
    if (tsX === null) return;
    if (activeNavigation && activeNavigation.phase === 'settling') return;
    const dx = e.touches[0].screenX - tsX;
    const dy = e.touches[0].screenY - tsY;
    /* lock direction once: horizontal begins a page-slide */
    if (!slideDir && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (isPaged()) {
        /* in-chapter page drag unless the chapter edge is in that direction */
        const w2 = curFrame().contentWindow;
        const pages = measurePages(w2);
        const p = pageOf(w2);
        const atEdgeBack = p === 0, atEdgeFwd = p === pages - 1;
        if (!((dx > 0 && atEdgeBack) || (dx < 0 && atEdgeFwd))) {
          if (e.cancelable) e.preventDefault();
          pageDrag = true;
          isPageDragging = true;
          pageStartLeft = logicalPageOffset(w2);
          pageStartX = e.touches[0].screenX;
          return;
        }
      }
      slideDir = dx > 0 ? -1 : 1;          // drag right = go back, left = forward
      const target = current + slideDir;
      if (target < 0 || target >= spine.length) { slideDir = 0; return; }
      if (e.cancelable) e.preventDefault();
      slideReady = true;
      beginSlide(slideDir, dx);
    }
  }, { passive: false });
  doc.addEventListener('touchcancel', () => {
    if (activeNavigation?.phase === 'dragging') commitSlide(0);
    if (pageDrag) showPage(doc.defaultView,Math.round(pageStartLeft/doc.defaultView.innerWidth),true);
    tsX=null;pageDrag=false;isPageDragging=false;slideReady=false;slideDir=0;
  });
  doc.addEventListener("touchend", (e) => {
    if (tsX === null) return;
    const dx = e.changedTouches[0].screenX - tsX;
    const dy = e.changedTouches[0].screenY - tsY;
    tsX = null;
    if (e.target.closest?.(INTERACTIVE_SELECTOR)) return;
    if (pageDrag) {
      pageDrag = false;
      isPageDragging = false;
      const w2 = curFrame().contentWindow;
      const vw = w2.innerWidth;
      const pages = measurePages(w2);
      const flick = Math.abs(dx) > 36 && Date.now() - (tsT || 0) < 240;
      const far = Math.abs(dx) > vw * 0.18;
      const originPage = Math.round(pageStartLeft / vw);
      let target = originPage;
      if (flick || far) target = originPage + (dx < 0 ? 1 : -1);
      showPage(w2, Math.max(0, Math.min(target, pages - 1)));
      return;
    }
    if (slideDir && slideReady) {
      const w = curFrame().contentWindow;
      const flick = Math.abs(dx) > 36 && Date.now() - (tsT || 0) < 240;
      const far = Math.abs(dx) > 60 || Math.abs(dx) > w.innerWidth * 0.18;
      const sameDir = (slideDir > 0 && dx < -10) || (slideDir < 0 && dx > 10);
      const chosenDir = (sameDir && (flick || far)) ? slideDir : 0;
      slideDir = 0;
      slideReady = false;
      commitSlide(chosenDir);
      return;
    }
    if (activeNavigation && activeNavigation.phase === 'settling') return;   // no chapter turns mid-animation
    /* horizontal chapter turn: short flick OR a 22% drag (user: the old
     * 40% threshold needed too long a thumb travel) */
    if (Math.abs(dx) > Math.abs(dy) &&
        (Math.abs(dx) > curFrame().contentWindow.innerWidth * 0.22 ||
         (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 2.5))) {
      scrollScreen(dx > 0 ? -1 : 1);
      return;
    }
    /* vertical swipes NEVER change chapters (user: removed — janky) */
  }, { passive: true });
}
/* ---------- finger-tracked page-slide (review P1-5) ----------
 * The target neighbor frame rides in from its edge while the live frame
 * follows the finger; the far neighbor stays parked offscreen opposite.
 * Release holds (unready) or animates once (ready) and `cur` flips. */

function beginSlide(dir, initialDx = 0) {
  if (activeNavigation && activeNavigation.phase === 'settling') {
    return;
  }
  if (activeNavigation && activeNavigation.phase === 'loading') {
    try { cancelNavigation(activeNavigation, 'superseded'); } catch (_) {}
  }
  const target = current + dir;
  if (target < 0 || target >= spine.length) {
    if (activeNavigation && activeNavigation.phase === 'dragging') {
      cancelNavigation(activeNavigation, 'out_of_bounds');
    }
    return;
  }
  if (activeNavigation) {
    cancelNavigation(activeNavigation, 'superseded');
  }
  if (typeof finalizeSelection === "function") finalizeSelection('commit');
  cancelPrefetch();
  pauseAllMedia();
  navGeneration++;

  const on = curFrame();
  const targetHref = spine[target];
  // Prefer the laid-out neighbor; otherwise stage a non-live frame without
  // touching the far neighbor.
  let off = frameForChapter(target);
  let isReady = !!off;
  if (!off) {
    off = pickLoadFrame(target);
    isReady = false;
  }

  const op = createNavigationOp({
    type: 'swipe',
    fromIndex: current,
    toIndex: target,
    fromFrame: on,
    toFrame: off,
    targetHref,
    landing: dir < 0 ? 'end' : 'start',
    phase: 'dragging'
  });
  activeNavigation = op;
  slideActive = true;
  slideDirGlobal = dir;
  transitioning = true;

  off.dataset.href = targetHref;
  off._navGen = navGeneration;

  if (off._expectedHref !== targetHref || off.src !== ROOT + targetHref ||
      off._loadFailed === targetHref) {
    const bounceBlank = off.src === ROOT + targetHref && off._loadFailed === targetHref;
    off._loadId = ++frameLoadSeq;
    off._expectedHref = targetHref;
    off._readerReady = false;
    off._loadDoc = null;
    off._loadFailed = null;
    if (bounceBlank) off.src = 'about:blank'; // blank first: same-value assignment may not navigate
    off.src = ROOT + targetHref;
    isReady = false;
  }
  if (dir < 0 && isReady && off.contentWindow) {
    if (isPaged()) showPage(off.contentWindow, measurePages(off.contentWindow) - 1, true);
    else off.contentWindow.scrollTo(0, Math.max(0, docH(off.contentWindow) - off.contentWindow.innerHeight));
  } else if (dir > 0 && isReady && off.contentWindow) {
    if (isPaged()) showPage(off.contentWindow, 0, true);
    else off.contentWindow.scrollTo(0, 0);
  }
  // Park the far neighbor opposite so only two frames ever move.
  for (const f of frames) {
    if (f !== on && f !== off) parkFrame(f, dir > 0 ? -1 : 1);
  }
  // Avoid revealing an unready incoming frame during dragging
  off.style.opacity = isReady ? "1" : "0";
  off.style.transition = "none";
  on.style.transition = "none";
  positionFrames(initialDx, dir);
}

function moveSlide(dx) {
  if (!activeNavigation || activeNavigation.phase !== 'dragging') return;
  const off = activeNavigation.toFrame;
  const isReady = off._readerReady &&
                  off._expectedHref === activeNavigation.targetHref &&
                  off._loadDoc === off.contentDocument;
  off.style.opacity = isReady ? "1" : "0";
  positionFrames(dx, slideDirGlobal);
}

function positionFrames(dx, dir) {
  /* Pure-transform layout: both frames live at left:0; the incoming one
   * rides in from the correct edge (round-2 N1: the old left:∓100% +
   * translateX(d±W) combination cancelled itself, leaving a white void). */
  const W = window.innerWidth;
  const d = Math.max(-W, Math.min(W, dx));
  slideLastDx = d;
  // Frames come from the active operation when one exists so the drag always
  // moves the real chapter pair; the far neighbor stays parked opposite.
  const op = (typeof activeNavigation !== "undefined") ? activeNavigation : null;
  const on = (op && op.fromFrame) || curFrame();
  const off = (op && op.toFrame) || curFrame();
  on.style.left = "0";
  off.style.left = "0";
  on.style.transform = "translateX(" + d + "px)";
  off.style.transform = "translateX(" + (dir === 1 ? (W + d) : (d - W)) + "px)";
  try {
    for (const f of frames) {
      if (f !== on && f !== off) {
        f.style.left = "0";
        f.style.transform = dir > 0 ? "translateX(-100%)" : "translateX(100%)";
      }
    }
  } catch (_) {}
}

function commitSlide(committedDir) {
  const op = activeNavigation;
  if (!op || op.phase !== 'dragging') return;

  const dir = committedDir || 0;
  const W = window.innerWidth;
  const on = op.fromFrame;
  const off = op.toFrame;

  if (dir === 0) {
    op.phase = 'settling';
    op.settleIntent = 'cancel'; // snap-back: resume must cancel, never commit
    on.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    off.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    positionFrames(0, slideDirGlobal);
    attachTransitionEndOnce(op, on, () => {
      cancelNavigation(op, 'snap_back');
    }, 280);
    return;
  }

  const targetIdx = op.toIndex;
  if (targetIdx < 0 || targetIdx >= spine.length) {
    op.phase = 'settling';
    op.settleIntent = 'cancel'; // out of bounds: resume must cancel
    on.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    off.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    positionFrames(0, slideDirGlobal);
    attachTransitionEndOnce(op, on, () => {
      cancelNavigation(op, 'out_of_bounds');
    }, 280);
    return;
  }

  const isReady = off._readerReady &&
                  off._expectedHref === op.targetHref &&
                  off._loadDoc === off.contentDocument;

  if (isReady) {
    op.phase = 'settling';
    op.settleIntent = 'commit'; // forward turn: resume may complete
    saveReadingPosition();

    if (off.contentWindow) {
      const w2 = off.contentWindow;
      if (isPaged()) {
        const pages = measurePages(w2);
        try { w2.document.body.dataset.page = (dir < 0 ? pages : 1); } catch (e) {}
        showPage(w2, dir < 0 ? pages - 1 : 0, true);
      } else {
        const max = Math.max(0, docH(w2) - w2.innerHeight);
        w2.scrollTo(0, dir < 0 ? max : 0);
      }
    }

    off.style.opacity = "1";
    on.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    off.style.transition = "transform .22s cubic-bezier(.4,0,.2,1)";
    if (dir < 0) {
      on.style.left = "0";
      on.style.transform = "translateX(" + W + "px)";
      off.style.left = "0";
      off.style.transform = "translateX(0px)";
    } else {
      on.style.left = "0";
      on.style.transform = "translateX(" + (-W) + "px)";
      off.style.left = "0";
      off.style.transform = "translateX(0px)";
    }

    attachTransitionEndOnce(op, off, () => {
      completeNavigation(op);
    }, 280);
  } else {
    // Destination still loading: HOLD at the release position (no snap-back),
    // show the indicator, and continue the SAME slide when ready. The old
    // snap-back-then-re-slide is what you saw as a double animation.
    op.phase = 'loading';
    op.heldDx = slideLastDx;
    op.settleIntent = 'commit'; // held commit: resume must complete, never cancel
    op.snapBackDone = true; // hold, not snap — ready gate is destinationReady only
    showNavLoadingIndicator();

    on.style.transition = "none";
    off.style.transition = "none";
    positionFrames(op.heldDx, slideDirGlobal);
    off.style.opacity = "0"; // keep unready frame hidden until styled

    setOpTimeout(op, () => {
      cancelNavigation(op, 'timeout');
    }, 5000);
  }
}

function checkSwipeReadyToAnimate(op) {
  if (!op || activeNavigation !== op) return;
  if (!op.snapBackDone || !op.destinationReady) return;

  op.phase = 'settling';
  op.settleIntent = 'commit'; // forward turn: resume may complete
  hideNavLoadingIndicator();

  const on = op.fromFrame;
  const off = op.toFrame;
  const W = window.innerWidth;
  const dir = op.toIndex - op.fromIndex > 0 ? 1 : -1;
  // Continue from the held release point — single forward motion, no re-slide.
  const startDx = (typeof op.heldDx === 'number') ? op.heldDx : 0;

  on.style.transition = "none";
  off.style.transition = "none";
  on.style.left = "0";
  off.style.left = "0";
  on.style.transform = "translateX(" + startDx + "px)";
  off.style.transform = dir > 0 ? "translateX(" + (W + startDx) + "px)" : "translateX(" + (startDx - W) + "px)";
  off.style.opacity = "1";

  if (off.contentWindow) {
    const w2 = off.contentWindow;
    if (isPaged()) {
      const pages = measurePages(w2);
      try { w2.document.body.dataset.page = (dir < 0 ? pages : 1); } catch (_) {}
      showPage(w2, dir < 0 ? pages - 1 : 0, true);
    } else {
      const max = Math.max(0, docH(w2) - w2.innerHeight);
      w2.scrollTo(0, dir < 0 ? max : 0);
    }
  }

  // Force reflow so the held position commits before animating (else no motion).
  try { void on.offsetWidth; void off.offsetWidth; } catch (_) {}
  requestAnimationFrame(() => {
    if (activeNavigation !== op) return;
    // Smooth single motion: duration scales with remaining distance so short
    // holds feel snappy and long holds don't crawl.
    const remain = Math.max(0, W - Math.abs(startDx));
    const ms = Math.max(140, Math.min(260, Math.round(220 * (remain / W) + 60)));
    const ease = "cubic-bezier(.32,.72,.28,1)";
    on.style.transition = "transform " + ms + "ms " + ease;
    off.style.transition = "transform " + ms + "ms " + ease;

    on.style.left = "0";
    on.style.transform = dir > 0 ? "translateX(" + (-W) + "px)" : "translateX(" + W + "px)";
    off.style.left = "0";
    off.style.transform = "translateX(0px)";

    attachTransitionEndOnce(op, off, () => {
      completeNavigation(op);
    }, 280);
  });
}

/* one screenful; chapter boundaries stop scrolling (vertical chapter
 * flow removed — user: janky. Chapters change via horizontal swipe.)
 * In paged mode this is a page turn with chapter hand-off. */
function scrollScreen(dir) {
  if (isPaged()) { pageStep(dir); return; }
  const w = curFrame().contentWindow;
  const max = Math.max(1, docH(w) - w.innerHeight);
  if (dir > 0 && w.scrollY >= max - 4) return;
  if (dir < 0 && w.scrollY <= 4) return;
  w.scrollBy({ top: dir * w.innerHeight * 0.88, behavior: "smooth" });
}
window.scrollScreen = scrollScreen;   // used by the native volume-key bridge

function applyFontScale(doc) {
  if (!doc?.head) return;
  let el = doc.getElementById("hp-font-scale");
  if (!el) {
    el = doc.createElement("style");
    el.id = "hp-font-scale";
    doc.head.appendChild(el);
  } else if (el.parentNode !== doc.head) {
    doc.head.appendChild(el);
  }
  const nextCss = "html{font-size:" + (BASE_FONT * fontScale) + "% !important;}" +
    "body,body *{line-height:" + lineSpacing + " !important;}" +
    (textAlign === "original" ? "" : "body,body *{text-align:" + (textAlign === "justify" ? "justify" : "start") + " !important;}") +
    (fontFamily !== "book" && FONT_STACKS[fontFamily]
      ? "body,body *{font-family:" + FONT_STACKS[fontFamily] + " !important;}" : "");
  if (el.textContent !== nextCss) {
    el.textContent = nextCss;
  }
}

/* Books may size text in fixed units: keywords (Zones of Thought sets
 * body{font-size:small}) or px/pt lengths. Those resolve against the
 * browser default, not the root font-size that A−/A+ scales, so such a book
 * never changes size. Rewrite them, in this chapter's CSSOM only, to the rem
 * of the same size at 100% (the root default and "medium" are both 16px). */
const FIXED_FONT_KEYWORDS = { "xx-small": .5625, "x-small": .625, small: .8125, medium: 1,
  large: 1.125, "x-large": 1.5, "xx-large": 2, "xxx-large": 3 };
const FIXED_FONT_UNITS = { px: 1 / 16, pt: 1 / 12, pc: 1, in: 6, cm: 6 / 2.54, mm: .6 / 2.54, q: .15 / 2.54 };
function rescaleFixedFont(style) {
  const value = style.getPropertyValue("font-size").trim().toLowerCase();
  const m = /^(\d*\.?\d+)(px|pt|pc|in|cm|mm|q)$/.exec(value);
  const rem = FIXED_FONT_KEYWORDS[value] ?? (m ? m[1] * FIXED_FONT_UNITS[m[2]] : null);
  if (rem != null) style.setProperty("font-size", Math.round(rem * 1e5) / 1e5 + "rem", style.getPropertyPriority("font-size"));
}
function rescaleFixedFontSheet(sheet) {
  const walk = rules => {
    for (const rule of rules) {
      if (rule.styleSheet) rescaleFixedFontSheet(rule.styleSheet);   // @import
      if (rule.cssRules) walk(rule.cssRules);                        // @media, @supports, nesting
      if (rule.style) rescaleFixedFont(rule.style);
    }
  };
  try { walk(sheet.cssRules); } catch (_) {}   // unloaded or cross-origin
}
function rescaleFixedFontSizes(doc) {
  for (const sheet of doc.styleSheets) {
    if (!sheet.ownerNode?.id?.startsWith("hp-")) rescaleFixedFontSheet(sheet);   // not the reader's own
  }
  // A re-parsed (parsererror fallback) chapter's stylesheets may still be loading.
  for (const link of doc.querySelectorAll('link[rel~="stylesheet" i]')) {
    if (!link.sheet) link.addEventListener("load", () => rescaleFixedFontSheet(link.sheet), { once: true });
  }
  for (const el of doc.querySelectorAll("[style]")) {
    if (!el.closest("[data-reader-ignore]")) rescaleFixedFont(el.style);
  }
}
/* ---------- margins (Aa panel): scroll-mode body padding ---------- */
function applyMargin(doc) { applyFlow(doc); }

let lineSpacing = 1.5;
const savedSpacing = localStorage.getItem(K("spacing"));
if (savedSpacing !== null) {
  const s = parseFloat(savedSpacing);
  if (!isNaN(s)) {
    lineSpacing = Math.max(1.3, Math.min(2.0, Math.round(s * 20) / 20));
  }
}
let textAlign = localStorage.getItem(K("text-align")) || "original";
let fontFamily = localStorage.getItem(K("font-family")) || "book";
const FONT_STACKS = {
  arbutus: "ArbutusSlab-Regular, serif",
  domine: "ReaderDomine, serif",
  lato: "ReaderLato, sans-serif",
  opensans: "ReaderOpenSans, sans-serif",
  ptserif: "ReaderPTSerif, serif",
  serif: "Georgia, 'Times New Roman', serif",
  sans: "Roboto, system-ui, -apple-system, sans-serif",
};

/* ---------- footnote popup ---------- */

const fnOverlay = document.getElementById("footnote-overlay");
const fnBody = document.getElementById("footnote-body");
document.getElementById("footnote-close").addEventListener("click", hideFootnote);
fnOverlay.addEventListener("click", (e) => {
  if (e.target === fnOverlay) hideFootnote();
});

function showFootnote(fnEl, sourceUrl) {
  const clone = fnEl.cloneNode(true);
  const baseUrl = sourceUrl || curFrame().contentDocument?.URL || location.href;

  function rewriteSrcset(val, base) {
    if (!val) return val;
    return val.split(',').map(item => {
      const trimmed = item.trim();
      if (!trimmed) return trimmed;
      const parts = trimmed.split(/\s+/);
      try {
        parts[0] = new URL(parts[0], base).href;
      } catch (_) {}
      return parts.join(' ');
    }).join(', ');
  }

  // Rewrite relative URLs on resource elements (including clone itself)
  const allElements = [clone, ...clone.querySelectorAll("*")];
  allElements.forEach(el => {
    for (const attr of ["src", "poster", "data"]) {
      const val = el.getAttribute(attr);
      if (val && !val.startsWith("data:") && !val.startsWith("blob:")) {
        try {
          el.setAttribute(attr, new URL(val, baseUrl).href);
        } catch (e) {}
      }
    }
    const srcset = el.getAttribute("srcset");
    if (srcset) {
      el.setAttribute("srcset", rewriteSrcset(srcset, baseUrl));
    }
    const tag = (el.tagName || "").toLowerCase();
    if (tag.endsWith("image") || tag.endsWith("use")) {
      for (const attr of ["href", "xlink:href"]) {
        const val = el.getAttribute(attr);
        if (val && !val.startsWith("#") && !val.startsWith("data:") && !val.startsWith("blob:")) {
          try {
            el.setAttribute(attr, new URL(val, baseUrl).href);
          } catch (e) {}
        }
      }
    }
  });

  // Rewrite relative links on anchors
  repairEmptyLinkTargets(clone);
  clone.querySelectorAll("a[href]").forEach(a => {
    const href = a.getAttribute("href");
    if (href && !href.startsWith("#") && !href.startsWith("javascript:")) {
      try {
        a.setAttribute("href", new URL(href, baseUrl).href);
      } catch (e) {}
    }
  });

  // Attach click listener for links inside the footnote popup
  clone.addEventListener("click", async (ev) => {
    const a = ev.target.closest?.("a[href]");
    if (!a) return;
    ev.preventDefault();
    const href = a.getAttribute("href") || "";
    hideFootnote();
    routeFootnoteLink(href, baseUrl);
  });

  fnBody.replaceChildren(clone);
  fnOverlay.hidden = false;
}
function hideFootnote() { fnOverlay.hidden = true; fnBody.innerHTML = ""; }

/* ---------- offline dictionary ----------
 * Search with no internet: the app looks the selection up in its downloaded
 * Wiktionary (BookshelfNative.define, OfflineDictionary.kt) and this card
 * shows the entries, then those of the word an inflection points to. Until
 * the dictionary is downloaded, the card says where to get it. */
const dictOverlay = document.getElementById("dict-overlay");
const dictWord = document.getElementById("dict-word");
const dictBody = document.getElementById("dict-body");
const DICT_POS = {adj:"adjective", adv:"adverb", intj:"interjection", prep:"preposition", conj:"conjunction",
  pron:"pronoun", det:"determiner", num:"numeral", name:"proper noun", prep_phrase:"prepositional phrase", abbrev:"abbreviation"};
document.getElementById("dict-close").addEventListener("click", hideDefinition);
dictOverlay.addEventListener("click", (e) => { if (e.target === dictOverlay) hideDefinition(); });
function hideDefinition() { dictOverlay.hidden = true; dictBody.replaceChildren(); }
function showDefinition(query) {
  let found = null;
  try { const raw = NATIVE?.define?.(query); found = raw ? JSON.parse(raw) : null; } catch (_) { found = null; }
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const entries = (list, head) => (list || []).map(e => {
    const box = el("section", "dict-entry");
    const pos = DICT_POS[e.p] || String(e.p || "").replace(/_/g, " ");
    box.append(el("p", "dict-pos", e.w && e.w !== head ? `${e.w} · ${pos}` : pos));   // "harry · verb" under "Harry"
    const senses = el("ol", "dict-senses");
    for (const s of e.s || []) senses.append(el("li", null, s));
    box.append(senses);
    return box;
  });
  dictBody.replaceChildren();
  // The heading is the first entry's own spelling ("petrified" for a sentence-initial "Petrified");
  // an entry spelt differently is named on its line.
  const head = g => g.entries?.[0]?.w || g.word;
  if (found?.entries?.length) {
    dictWord.textContent = head(found);
    dictBody.append(...entries(found.entries, head(found)));
    for (const f of found.forms || []) dictBody.append(el("h3", "dict-lemma", head(f)), ...entries(f.entries, head(f)));
  } else {
    dictWord.textContent = query.length > 60 ? query.slice(0, 59).trimEnd() + "…" : query;
    let downloaded = true;
    try { downloaded = NATIVE?.hasDictionary?.() !== false; } catch (_) {}
    if (!downloaded) dictBody.append(el("p", "dict-empty",
      "The offline dictionary isn’t on this phone yet. When you’re back online, download it in Settings, under Downloads."));
    else dictBody.append(el("p", "dict-empty", /\s/.test(query)
      ? "This passage isn’t in the offline dictionary. Select a single word, or search Google when you’re back online."
      : "This word isn’t in the offline dictionary. Search Google when you’re back online."));
  }
  dictOverlay.hidden = false;
  document.getElementById("dict-card").scrollTop = 0;
}

async function routeFootnoteLink(href, baseUrl) {
  if (!href) return;
  let url;
  try {
    url = new URL(href, baseUrl);
  } catch (e) {
    hint("Invalid link");
    return;
  }
  if (!url.href.startsWith(ROOT)) {
    if (["http:", "https:", "mailto:"].includes(url.protocol)) {
      window.open(url.href, "_blank");
    } else {
      hint("External links are disabled");
    }
    return;
  }
  const targetFileUrl = url.href.split('#')[0];
  const fragment = url.hash.slice(1);
  let decodedFrag = '';
  try { decodedFrag = decodeURIComponent(fragment); } catch (e) { decodedFrag = fragment; }

  const curDoc = curFrame().contentWindow?.document;
  if (curDoc && targetFileUrl === curDoc.URL.split('#')[0]) {
    if (decodedFrag) {
      const el = fragmentTarget(curDoc, fragment);
      if (el) {
        typeof pushNavStack === "function" && pushNavStack();
        scrollToMatch(curDoc, { fragment });
        return;
      }
    } else {
      typeof pushNavStack === "function" && pushNavStack();
      loadChapter(current, 'start');
      return;
    }
  }

  let file = '';
  try { file = decodeURI(targetFileUrl.slice(ROOT.length)); } catch (e) { file = targetFileUrl.slice(ROOT.length); }
  const index = spine.findIndex(h => {
    try { return decodeURI(h) === file; } catch (e) { return h === file; }
  });
  if (index >= 0) {
    typeof pushNavStack === "function" && pushNavStack();
    loadChapter(index, fragment ? { fragment } : 'start');
    return;
  }

  // Non-spine note doc or cross-reference note
  try {
    const resp = await fetch(targetFileUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const text = await resp.text();
    const relPath = targetFileUrl.slice(ROOT.length);
    const targetDoc = parseDocument(text, getManifestMediaType(relPath) || 'application/xhtml+xml');
    const noteEl = decodedFrag ? (targetDoc.getElementById(decodedFrag) || targetDoc.querySelector(`[name="${CSS.escape(decodedFrag)}"]`)) : targetDoc.body;
    if (noteEl) {
      showFootnote(noteEl, targetFileUrl);
    } else {
      hint("Destination not found");
    }
  } catch (e) {
    hint("Destination not found");
  }
}

/* ---------- table of contents ---------- */
const notesList = document.getElementById("notes-list");
const bmList = document.getElementById("bm-list");
const drawerCarousel = document.getElementById("drawer-carousel");
const drawerTrack = document.getElementById("drawer-track");
const drawerTabIndicator = document.getElementById("drawer-tab-indicator");
const DRAWER_TABS = ["contents", "notes", "bookmarks"];
let currentDrawerTab = "contents";
let currentDrawerIndex = 0;

function spineIndexForHref(href) {
  if (href == null) return -1;
  let direct = spine.indexOf(href);
  if (direct >= 0) return direct;
  // OPF/TOC encodings differ (spaces, %20, ./ prefixes) — match decoded + normalized.
  try {
    const norm = (s) => {
      let x = s || '';
      try { x = decodeURI(x); } catch (_) {}
      try { x = decodeURIComponent(x); } catch (_) {}
      return x.replace(/^\.\//, '').replace(/\/\.\//g, '/');
    };
    const want = norm(href);
    for (let i = 0; i < spine.length; i++) {
      if (norm(spine[i]) === want) return i;
      if (spine[i].split('#')[0].split('?')[0] === href.split('#')[0].split('?')[0]) return i;
    }
  } catch (_) {}
  return -1;
}

function buildToc() {
  tocList.replaceChildren();
  let entries = tocEntries.length ? tocEntries : spine.map(href => ({href,title:tocTitles[href],fragment:''})).filter(e=>e.title);
  // Fallback: never leave Contents empty — list spine files so user can always navigate.
  if (!entries.length && spine.length) {
    entries = spine.map((href, idx) => ({href, title: tocTitles[href] || href.split('/').pop() || ('Chapter ' + (idx+1)), fragment:''}));
  }
  if (!entries.length) {
    const li = document.createElement('li');
    li.textContent = "No contents found in this book.";
    li.style.cursor = "default";
    tocList.append(li);
    return;
  }
  for(const entry of entries) {
    const index = spineIndexForHref(entry.href);
    if(index<0) continue;
    const li=document.createElement('li'); const a=document.createElement('a');
    a.textContent=entry.title || ('Chapter ' + (index+1));a.href='#'+index;a.dataset.chapter=index;
    a.addEventListener('click',e=>{
      e.preventDefault();
      e.stopPropagation();
      // loadChapter supersedes any in-flight swipe/direct load, so TOC
      // taps work even mid-transition instead of being silently dropped.
      try {
        if (activeNavigation && activeNavigation.phase === 'dragging') {
          try { cancelNavigation(activeNavigation, 'superseded'); } catch (_) {}
        }
      } catch (_) {}
      try { typeof pushNavStack === "function" && pushNavStack(); } catch (_) {}
      closeDrawer();
      // Defer one frame so drawer close doesn't swallow the navigation.
      requestAnimationFrame(() => {
        try { loadChapter(index,entry.fragment ? {fragment:entry.fragment} : 'start'); }
        catch (err) { console.warn("TOC nav failed", err); }
      });
    });
    li.append(a);tocList.append(li);
  }
  try { if (typeof updateTocHighlight === 'function') updateTocHighlight(); } catch (_) {}
}
function setDrawerOpen(open) {
  // Keep both surfaces in sync before any media or rendering callbacks run.
  // Closed controls stay inert while the drawer remains in layout.
  tocEl.classList.toggle("open", open);
  tocEl.inert = !open;
  tocEl.setAttribute("aria-hidden", String(!open));
  scrim.hidden = !open;
  scrim.classList.toggle("open", open);
}
function openDrawer(tab) {
  setDrawerOpen(true); // revoke playback before any pause/load callbacks
  // Park covered video surfaces throughout the open drawer's lifetime.
  try { pauseAllWidgets(); } catch (_) {}
  try { buildToc(); } catch (_) {}
  try { if (typeof updateTocHighlight === 'function') updateTocHighlight(); } catch (_) {}
  switchDrawerTab(tab || "contents", false);
  if (drawerDirty.notes) { renderNotesList(); drawerDirty.notes = false; }
  if (drawerDirty.bookmarks) { renderBookmarks(); drawerDirty.bookmarks = false; }
}
function closeDrawer() {
  setDrawerOpen(false);
  try { resumeVisibleWidgets(); } catch (_) {}
}
let drawerDirty = { notes: true, bookmarks: true };   // rebuild once per open
function switchDrawerTab(tab, animate = true) {
  const targetIndex = DRAWER_TABS.indexOf(tab);
  if (targetIndex === -1) return;
  currentDrawerTab = tab;
  currentDrawerIndex = targetIndex;

  document.querySelectorAll("#drawer-tabs button").forEach((b, idx) => {
    const isActive = idx === targetIndex;
    b.classList.toggle("active", isActive);
    b.setAttribute("aria-selected", isActive ? "true" : "false");
  });

  if (tab === "notes" && drawerDirty.notes) { renderNotesList(); drawerDirty.notes = false; }
  if (tab === "bookmarks" && drawerDirty.bookmarks) { renderBookmarks(); drawerDirty.bookmarks = false; }

  const track = drawerTrack || document.getElementById("drawer-track");
  if (track) {
    track.style.transition = animate ? "transform 0.32s cubic-bezier(0.2, 0, 0, 1)" : "none";
    track.style.transform = `translate3d(-${targetIndex * 100}%, 0, 0)`;
  }
  const indicator = drawerTabIndicator || document.getElementById("drawer-tab-indicator");
  if (indicator) {
    indicator.style.transition = animate ? "transform 0.32s cubic-bezier(0.2, 0, 0, 1)" : "none";
    indicator.style.transform = `translate3d(${targetIndex * 100}%, 0, 0)`;
  }
}

function initDrawerSwipe() {
  const carousel = document.getElementById("drawer-carousel");
  const track = document.getElementById("drawer-track");
  const indicator = document.getElementById("drawer-tab-indicator");
  if (!carousel || !track) return;

  let startX = 0, startY = 0;
  let currentX = 0, currentY = 0;
  let startTime = 0;
  let isTracking = false;
  let isHorizontal = false;
  let isVertical = false;
  let didSwipe = false;

  function onStart(x, y) {
    startX = x;
    startY = y;
    currentX = x;
    currentY = y;
    startTime = Date.now();
    isTracking = true;
    isHorizontal = false;
    isVertical = false;
    didSwipe = false;

    if (drawerDirty.notes) { renderNotesList(); drawerDirty.notes = false; }
    if (drawerDirty.bookmarks) { renderBookmarks(); drawerDirty.bookmarks = false; }
  }

  function onMove(x, y, cancelable, preventDefault) {
    if (!isTracking) return;
    currentX = x;
    currentY = y;

    const dx = currentX - startX;
    const dy = currentY - startY;

    if (!isHorizontal && !isVertical) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        isVertical = true;
        return;
      } else {
        isHorizontal = true;
        // Only suppress clicks on real swipes, not finger jitter.
        if (Math.abs(dx) > 12) didSwipe = true;
      }
    }
    if (isHorizontal && Math.abs(currentX - startX) > 12) didSwipe = true;

    if (isHorizontal) {
      if (cancelable && preventDefault) preventDefault();

      const width = carousel.offsetWidth || 360;
      let dragPct = (dx / width) * 100;

      // Elastic resistance at the boundaries
      if ((currentDrawerIndex === 0 && dx > 0) || (currentDrawerIndex === DRAWER_TABS.length - 1 && dx < 0)) {
        dragPct *= 0.28;
      }

      const trackPct = -(currentDrawerIndex * 100) + dragPct;
      track.style.transition = "none";
      track.style.transform = `translate3d(${trackPct}%, 0, 0)`;

      if (indicator) {
        indicator.style.transition = "none";
        const indicatorPct = (currentDrawerIndex * 100) - dragPct;
        indicator.style.transform = `translate3d(${indicatorPct}%, 0, 0)`;
      }
    }
  }

  function onEnd() {
    if (!isTracking) return;
    isTracking = false;

    if (isHorizontal) {
      const dx = currentX - startX;
      const duration = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(dx) / duration;
      const width = carousel.offsetWidth || 360;
      const pctMoved = Math.abs(dx) / width;

      let targetIndex = currentDrawerIndex;

      // Threshold: dragged > 18% width or fast flick (> 0.3 px/ms and > 25px)
      if (pctMoved > 0.18 || (velocity > 0.3 && Math.abs(dx) > 25)) {
        if (dx < 0 && currentDrawerIndex < DRAWER_TABS.length - 1) {
          targetIndex = currentDrawerIndex + 1; // Swiped Left -> go right
        } else if (dx > 0 && currentDrawerIndex > 0) {
          targetIndex = currentDrawerIndex - 1; // Swiped Right -> go left
        }
      }

      switchDrawerTab(DRAWER_TABS[targetIndex], true);
      // Only suppress the follow-up click when an actual swipe occurred.
      if (Math.abs(currentX - startX) > 12) {
        setTimeout(() => { didSwipe = false; }, 150);
      } else {
        didSwipe = false;
      }
    }
  }

  // Touch handlers (mobile)
  carousel.addEventListener("touchstart", e => {
    if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  carousel.addEventListener("touchmove", e => {
    if (e.touches.length === 1) {
      onMove(e.touches[0].clientX, e.touches[0].clientY, e.cancelable, () => e.preventDefault());
    }
  }, { passive: false });

  carousel.addEventListener("touchend", () => onEnd(), { passive: true });
  carousel.addEventListener("touchcancel", () => onEnd(), { passive: true });

  // Mouse drag handlers (desktop parity)
  let isMouseDown = false;
  carousel.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    isMouseDown = true;
    onStart(e.clientX, e.clientY);
  });

  window.addEventListener("mousemove", e => {
    if (!isMouseDown) return;
    onMove(e.clientX, e.clientY, true, () => e.preventDefault());
  });

  window.addEventListener("mouseup", e => {
    if (!isMouseDown) return;
    isMouseDown = false;
    onEnd();
  });

  // Prevent accidental clicks when dragging/swiping
  carousel.addEventListener("click", e => {
    if (didSwipe) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

document.querySelectorAll("#drawer-tabs button").forEach(b =>
  b.addEventListener("click", () => switchDrawerTab(b.dataset.drawertab, true)));
document.getElementById("drawer-tabs")?.addEventListener("keydown", e => {
  if (e.key === "ArrowLeft" && currentDrawerIndex > 0) {
    switchDrawerTab(DRAWER_TABS[currentDrawerIndex - 1], true);
  } else if (e.key === "ArrowRight" && currentDrawerIndex < DRAWER_TABS.length - 1) {
    switchDrawerTab(DRAWER_TABS[currentDrawerIndex + 1], true);
  }
});
scrim.addEventListener("click", closeDrawer);
initDrawerSwipe();

function getHighlightText(h) {
  let text = (h.text || "").trim();
  const href = spine && spine[h.ch];
  if (href && typeof h.start === "number" && typeof h.end === "number" && h.end > h.start) {
    const fullChapter = readChapterText(href); // LRU read: marks recency
    if (fullChapter && h.start >= 0 && h.end <= fullChapter.length) {
      const snippet = fullChapter.slice(h.start, h.end).trim();
      if (snippet && snippet.length > text.length) {
        text = snippet;
        h.text = snippet;
      }
    }
  }
  return text;
}

let annotationPalette;
try { annotationPalette = AnnotationTools.palette(NATIVE?.getAnnotationPalette?.() || localStorage.getItem('reader:annotation-palette')); }
catch (_) { annotationPalette = AnnotationTools.palette(); }
try { AnnotationTools.migrateStorage(localStorage, annotationPalette); } catch (_) { /* Retry on foreground; never clear malformed storage. */ }
const HL_COLORS = {}, HL_UI_COLORS = {};
function updateAnnotationColours() {
  for(const key of Object.keys(HL_COLORS)) delete HL_COLORS[key];
  for(const key of Object.keys(HL_UI_COLORS)) delete HL_UI_COLORS[key];
  for(const c of annotationPalette.colors) { HL_UI_COLORS[c.id]=c.hex; HL_COLORS[c.id]=c.hex+'4d'; }
}
updateAnnotationColours();
function annotationHex(h) { return HL_UI_COLORS[h.color] || AnnotationTools.hex(h.colorHex) || annotationPalette.colors[0].hex; }
function styleAnnotationSpan(span,h) {
  const underline=h.style==='underline', color=annotationHex(h);
  span.className='hp-hl'+(h.note?' hp-note':'')+(underline?' hp-ul':'');
  span.style.background=underline?'transparent':color+'4d';
  span.style.textDecoration=underline?'underline':'';
  span.style.textDecorationColor=underline?color:'';
  span.style.textDecorationThickness=underline?'2px':'';
  span.style.textUnderlineOffset=underline?'0.12em':'';
  span.style.borderBottom=h.note&&!underline?'2px solid #8a6d3b':'';
}

/* The Highlights tab can show only the annotations with one tag. */
let notesTagFilter = null;
function renderNotesList() {
  notesList.innerHTML = "";
  const withNotes = [...highlights].sort((a,b)=>Number(!!a.unplaced)-Number(!!b.unplaced) || a.ch-b.ch || a.start-b.start);
  if (!withNotes.length) {
    const li = document.createElement("li");
    li.textContent = "No highlights yet. Select text to highlight or add a note.";
    li.style.cursor = "default";
    notesList.appendChild(li);
    return;
  }
  // This book's tags, most used first, each with how many annotations carry it.
  const bookTags = new Map();
  for (const h of withNotes) for (const t of new Set((Array.isArray(h.tags) ? h.tags : []).map(cleanNoteTag).filter(Boolean))) {
    const seen = bookTags.get(tagKey(t)); if (seen) seen.n++; else bookTags.set(tagKey(t), {name: t, n: 1});
  }
  if (notesTagFilter && !bookTags.has(notesTagFilter)) notesTagFilter = null;
  if (bookTags.size) {
    const row = document.createElement("li");
    row.className = "nl-filter";
    row.setAttribute("aria-label", "Show annotations with a tag");
    const chip = (key, name, n) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.tag = key || "";
      b.setAttribute("aria-pressed", String(notesTagFilter === key));
      b.append(name);
      if (n !== undefined) { const c = document.createElement("span"); c.className = "nl-count"; c.textContent = n; b.append(c); }
      b.addEventListener("click", e => { e.stopPropagation(); notesTagFilter = key; renderNotesList(); });
      return b;
    };
    row.append(chip(null, "All", withNotes.length),
      ...[...bookTags].sort((a, b) => b[1].n - a[1].n || a[1].name.localeCompare(b[1].name)).map(([key, t]) => chip(key, t.name, t.n)));
    notesList.appendChild(row);
  }
  for (const h of withNotes) {
    if (notesTagFilter && !(Array.isArray(h.tags) && h.tags.some(t => tagKey(cleanNoteTag(t)) === notesTagFilter))) continue;
    const li = document.createElement("li");
    li.dataset.hnId = h.id;
    const q = document.createElement("div");
    q.className = "nl-quote";
    const quote = getHighlightText(h) || (h.text || "").trim();
    q.textContent = "\u201C" + quote + "\u201D";
    const n = document.createElement("div");
    n.className = "nl-note";
    n.textContent = (h.unplaced?"Unplaced · ":"") + (h.note || tocTitles[spine[h.ch]] || (h.style==="underline"?"Underline":"Highlight"));
    q.style.borderLeft = "3.5px solid " + annotationHex(h);
    q.style.paddingLeft = "10px";
    li.appendChild(q); li.appendChild(n);
    const tags = Array.isArray(h.tags) ? h.tags.map(cleanNoteTag).filter(Boolean) : [];
    if (tags.length) {
      const row = document.createElement("div");
      row.className = "nl-tags";
      row.append(...tags.map(t => { const tag = document.createElement("span"); tag.className = "nl-tag"; tag.textContent = t; return tag; }));
      li.appendChild(row);
    }
    li.addEventListener("click", () => {
      if(h.unplaced) { window.PensieveAnnotations?.showUnplaced(h); return; }
      typeof pushNavStack === "function" && pushNavStack();
      closeDrawer();
      loadChapter(h.ch, h.pid === "document" ? {offset:h.start,length:h.end-h.start}
        : h.pid ? {annotation: {id: h.id, paragraph: parseInt(String(h.pid).slice(1), 10)}} : null);
    });
    notesList.appendChild(li);
  }
}
function updateTocHighlight() {
  [...tocList.children].forEach((li, idx) =>
    li.firstChild && li.firstChild.classList.toggle("active", Number(li.firstChild.dataset.chapter) === current));
}

/* ---------- bookmarks ---------- */

// bmList declared with drawer elements above
let bookmarks = [];
try { bookmarks = JSON.parse(localStorage.getItem(K("bookmarks")) || "[]"); }
catch (e) { bookmarks = []; }

function saveBookmarks() {
  localStorage.setItem(K("bookmarks"), JSON.stringify(bookmarks));
  try { drawerDirty.bookmarks = true; } catch (_) {}
}

function toggleBookmark() {
  const win = curFrame().contentWindow;
  const y = Math.round(win.scrollY);
  const page = isPaged() ? pageOf(win) : null;
  const anchor = ReadingLayout.capture(curFrame().contentDocument);
  const idx = bookmarkIndexAt(anchor, y, page);
  // No alert: the menu's filled/outline icon shows the state (user request).
  // A spot with no text on screen (an illustration) is kept by its scroll or page.
  if (idx >= 0) bookmarks.splice(idx, 1);
  else bookmarks.push({ ch: current, y: y, anchor, ...(page != null && !anchor ? { page } : {}),
    t: bookmarkLabel(), at: Date.now() });
  saveBookmarks();
  renderBookmarks();
  syncBookmarkState(anchor);
}
/* "Chapter 4 · page 23" — user: never "Location N" */
function bookmarkLabel() {
  const chapter = tocTitles[spine[current]] || `Section ${current+1}`;
  const number = pageEl.textContent.split('/')[0];
  return /^\d+$/.test(number) ? `${chapter} · page ${number}` : chapter;
}

const BM_ICON_ADD_SVG = `<svg id="bm-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="none" d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1z"/></svg>`;
const BM_ICON_REMOVE_SVG = `<svg id="bm-toggle-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.5 3h11a1.5 1.5 0 0 1 1.5 1.5v16.74a.75.75 0 0 1-1.173.614L12 17.58l-5.827 4.274A.75.75 0 0 1 5 21.24V4.5A1.5 1.5 0 0 1 6.5 3z"/></svg>`;

/* The one bookmark-at-this-spot rule (toggle, menu label, bottom button). */
function bookmarkIndexAt(anchor, y, page) {
  return bookmarks.findIndex(b => b.ch === current && (b.anchor
    ? !!anchor && Math.abs(b.anchor.offset - anchor.offset) < 80
    : isPaged() ? b.page != null && b.page === page : Math.abs(b.y - y) < 300));
}
/* Bookmark state is shown only by the overflow menu's toggle (and a bottom
 * button, when a shell provides one). It needs a full text scan, so it is
 * computed on demand — never per scroll frame. Pass an anchor that was
 * already captured to avoid a second scan. */
let bookmarkStateShown = null;
function refreshBookmarkState(anchor) {
  const frame = curFrame(), doc = frame?.contentDocument, win = frame?.contentWindow;
  if (current < 0 || !doc?.body || !win) return;
  let here = false;
  if (bookmarks.some(b => b.ch === current)) {
    here = bookmarkIndexAt(anchor || ReadingLayout.capture(doc), Math.round(win.scrollY), isPaged() ? pageOf(win) : null) >= 0;
  }
  const label = document.getElementById("bm-toggle-label");
  if (label) label.textContent = here ? "Remove bookmark" : "Add bookmark";
  const icon = document.getElementById("bm-toggle-icon");
  if (icon && bookmarkStateShown !== here) icon.outerHTML = here ? BM_ICON_REMOVE_SVG : BM_ICON_ADD_SVG;
  bookmarkStateShown = here;
  const button = document.getElementById('btn-bottom-bookmark');
  if (button) {
    button.classList.toggle('on', here);
    button.setAttribute('aria-pressed', String(here));
    button.setAttribute('aria-label', here ? 'Remove bookmark' : 'Add bookmark');
  }
}
/* Refresh only while the state is on screen; opening the menu refreshes it. */
function syncBookmarkState(anchor) {
  const menu = document.getElementById("overflow-menu");
  if ((menu && !menu.hidden) || document.getElementById('btn-bottom-bookmark')) refreshBookmarkState(anchor);
}

function renderBookmarks() {
  bmList.innerHTML = "";
  bookmarks.sort((a, b) => a.ch - b.ch || a.y - b.y);
  if (!bookmarks.length) {
    const d = document.createElement("div");
    d.id = "bm-empty";
    d.textContent = "No bookmarks yet. Use Bookmark in the reading controls.";
    bmList.appendChild(d);
    return;
  }
  for (const b of bookmarks.slice()) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.textContent = b.t || ("Location " + b.ch);
    a.addEventListener("click", () => { closeDrawer(); gotoBookmark(b); });
    const del = document.createElement("button");
    del.className = "bm-del";
    del.setAttribute("aria-label", "Delete bookmark");
    del.textContent = "\u2715";
    del.addEventListener("click", () => {
      bookmarks.splice(bookmarks.indexOf(b), 1);
      saveBookmarks();
      renderBookmarks();
      syncBookmarkState();
    });
    li.append(a, del);
    bmList.appendChild(li);
  }
}

function gotoBookmark(b) {
  typeof pushNavStack === "function" && pushNavStack();
  if (current !== b.ch) {
    pendingBookmark = { y: b.y, anchor: b.anchor, page: b.page };
    loadChapter(b.ch);
  } else {
    pendingBookmark = null;
    const doc = curFrame().contentDocument, win = curFrame().contentWindow;
    if (!(b.anchor && ReadingLayout.restore(doc, b.anchor))) {
      if (isPaged() && b.page != null) showPage(win, b.page, true);
      else win.scrollTo(0, b.y);
    }
    updateGlobalProgress();
    syncBookmarkState();
  }
  showToolbar();
}

/* bookmark toggle now lives in the overflow menu */
/* bookmark list now lives in the drawer's Bookmarks tab */

/* ---------- lazy widget playback (only visible moments run) ---------- */

function pauseWidgetMedia(doc) {
  doc.querySelectorAll("audio,video").forEach(media => {
    try { pauseMediaForReader(media); } catch (_) {}
  });
}
function playWidgetMedia(doc, holder) {
  if (!canPlayMedia(doc, holder)) return;
  doc.querySelectorAll("audio,video").forEach(media => {
    try {
      if (!shouldResumeMedia(media) || (!media.paused && !media.ended)) return;
      if (media.ended && media.__readerDecorativeAutoplay) media.currentTime = 0;
      media.play().catch(() => {});
    } catch (_) {}
  });
}
/* Replay finished moments on re-entry. Finite CSS animations (eyes that
 * blink once, then vanish) leave nothing running behind — finished ones
 * are even pruned from getAnimations() — and an ended <video> ignores
 * play(). iBooks restarts such moments when they come back into view;
 * without that, scroll-away-and-back shows the dead end state while a
 * chapter revisit (fresh iframe) replays — an inconsistency. Restart
 * only spent timelines (nothing running or paused), and only after the
 * holder was genuinely hidden before: first sight runs naturally on
 * load. The class toggle mirrors Apple's own reLoadWdgt convention,
 * present in every widget of both books; elsewhere it is a no-op. */
function replayFinishedMoment(holder) {
  if (!canPlayMedia(holder.ownerDocument, holder)) return;
  for (const f of holder.querySelectorAll("iframe")) {
    let wd = null;
    try { wd = f.contentDocument; } catch (_) {}
    if (!canPlayMedia(wd, holder) || !wd.__readerDecorativeAutoplay) continue;
    try {
      for (const v of wd.querySelectorAll("video")) {
        if (v.__readerDecorativeAutoplay && !v.__userPaused && v.ended) {
          try { v.currentTime = 0; } catch (_) {}
        }
      }
      const anims = (typeof wd.getAnimations === "function") ? wd.getAnimations() : [];
      if (anims.some(a => a.playState === "running" || a.playState === "paused")) continue;
      // Restart CSS timelines via a display toggle. A no-animations class
      // toggle cannot work here: these books' moment animations live on
      // ::before/::after pseudo-elements, which `*` selectors never match.
      // Display:none stops every timeline (elements and pseudos alike);
      // restoring restarts the spent ones from zero, synchronously with
      // no paint in between. Harmless on widgets without animations.
      try {
        const body = wd.body;
        if (!body) continue;
        const prev = body.style.display;
        body.style.display = "none";
        void body.offsetWidth;
        body.style.display = prev;
      } catch (_) {}
    } catch (_) {}
  }
}
function handleWidgetEntries(entries) {
  for (const en of entries) {
    if (en.isIntersecting && en.intersectionRatio >= 0.25) {
      VISIBLE_WIDGETS.add(en.target);
      if (canPlayMedia(en.target.ownerDocument, en.target) && en.target.__hpWasHidden) {
        en.target.__hpWasHidden = false;
        replayFinishedMoment(en.target);
      }
      en.target.querySelectorAll("iframe").forEach(f => {
        try { playWidgetMedia(f.contentDocument, en.target); } catch (_) {}
      });
    } else {
      VISIBLE_WIDGETS.delete(en.target);
      en.target.__hpWasHidden = true;
      en.target.querySelectorAll("iframe").forEach((f) => {
        try { pauseWidgetMedia(f.contentDocument); } catch (_) {}
      });
    }
  }
}
let widgetWatcher = null;
if ("IntersectionObserver" in window) {
  widgetWatcher = new IntersectionObserver(handleWidgetEntries, { root: null, threshold: 0.25 });
}

function watchWidgets(doc) {
  // Observe from INSIDE the chapter document: a shell-realm observer never
  // fires for holders nested in iframe documents, which left VISIBLE_WIDGETS
  // permanently empty — every widget video stayed paused on its poster frame
  // (user saw still images instead of video).
  try {
    const IO = doc.defaultView && doc.defaultView.IntersectionObserver;
    if (typeof IO === "function") {
      if (!doc.__hpWidgetObserver) {
        doc.__hpWidgetObserver = new IO(handleWidgetEntries, { root: null, threshold: 0.25 });
      }
      doc.querySelectorAll(".hp-widget").forEach(h => doc.__hpWidgetObserver.observe(h));
      return;
    }
  } catch (_) {}
  if (!widgetWatcher) return;
  doc.querySelectorAll(".hp-widget").forEach(h => widgetWatcher.observe(h));
}
/* pause everything when leaving a chapter */
function pauseAllWidgets() {
  for (const f of frames) {
    try {
      f.contentDocument.querySelectorAll(".hp-widget iframe").forEach((g) => {
        pauseWidgetMedia(g.contentDocument);
      });
    } catch (e) {}
  }
}
function resumeVisibleWidgets() {
  for (const holder of VISIBLE_WIDGETS) {
    if (!holder.isConnected) { VISIBLE_WIDGETS.delete(holder); continue; }
    if (!canPlayMedia(holder.ownerDocument, holder)) continue;
    holder.querySelectorAll('iframe').forEach(frame => {
      try {
        playWidgetMedia(frame.contentDocument, holder);
      } catch (_) {}
    });
    try { replayFinishedMoment(holder); } catch (_) {}
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseAllWidgets();
  else resumeVisibleWidgets();
});
window.addEventListener('pagehide', pauseAllWidgets);

/* ---------- brightness (in-app dimmer over everything) ---------- */

let brightness = parseFloat(localStorage.getItem("hp:brightness") || "0");
function applyBrightness() {
  document.getElementById("dimmer").style.opacity = String(Math.max(0, Math.min(0.75, brightness)));
}

/* ---------- highlights & notes ---------- */

const HIGHLIGHT_COLOR_KEY = 'reader:highlight-color';
let lastHighlightColor = localStorage.getItem(HIGHLIGHT_COLOR_KEY) || 'hl-y';
if (!HL_COLORS[lastHighlightColor]) lastHighlightColor = annotationPalette.colors[0].id;
let lastAnnotationStyle = localStorage.getItem('reader:annotation-style') === 'underline' ? 'underline' : 'highlight';
function toolbarAnnotationStyle(annotation) {
  return annotation ? (annotation.style || 'highlight') : (pendingSel?.style || lastAnnotationStyle);
}
function applySelectionColor(doc, colorKey) {
  if (!doc) return;
  const key = colorKey || lastHighlightColor || "hl-y";
  const color = HL_COLORS[key] || HL_COLORS["hl-y"];
  let style = doc.getElementById("hp-selection-style");
  if (!style) {
    style = doc.createElement("style");
    style.id = "hp-selection-style";
    (doc.head || doc.documentElement).appendChild(style);
  }
  style.textContent = `
    ::selection {
      background-color: ${color} !important;
      color: #202522 !important;
      -webkit-text-fill-color: #202522 !important;
    }
    ::-moz-selection {
      background-color: ${color} !important;
      color: #202522 !important;
      -webkit-text-fill-color: #202522 !important;
    }
  `;
}
function refreshHighlightUi(mode = barMode) {
  const color = mode === 'hl' ? (highlights.find(h => h.id === activeHlId)?.color || lastHighlightColor) : (pendingSel?.color || lastHighlightColor);
  selBar.style.setProperty('--highlight-color', HL_COLORS[color] || HL_COLORS['hl-y']);
  selBar.classList.toggle('existing-highlight', mode === 'hl');
  selBar.querySelectorAll('[data-selact^="hl-"]').forEach(button => {
    button.classList.toggle('on', button.dataset.selact === color);
    button.setAttribute('aria-pressed', String(button.dataset.selact === color));
  });
  const remove = selBar.querySelector('[data-selact="del"]');
  if (remove) remove.hidden = false;
  const underline = selBar.querySelector('[data-selact="underline"]');
  const selected = activeHlId && highlights.find(h=>h.id===activeHlId);
  if(underline) underline.setAttribute('aria-pressed',String(toolbarAnnotationStyle(selected)==='underline'));
  try { measureSelBar(); } catch (_) {}
}
/* A new annotation from a selection. Its id keeps when it was made (the only
 * record of that) and adds a random part, so two made in the same millisecond
 * never share one. */
function newHighlight(s) {
  return {
    id: 'hn' + Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 8),
    ch: s.ch,
    pid: s.pid,
    start: s.start,
    end: s.end,
    text: (s.text || '').trim(),
    color: s.color || lastHighlightColor || 'hl-y',
    style: s.style || lastAnnotationStyle
  };
}
function commitPendingSelection(doc, keepToolbar = false) {
  if (!pendingSel) return;
  if (!keepToolbar) cancelSelBarScroll();
  const s = pendingSel;
  pendingSel = null;
  activeHlId = null;
  selectedHlId = null;
  barMode = null;
  if (!keepToolbar) selBar.hidden = true;

  if (!s.text?.trim() || s.end <= s.start) return;

  const d = doc || curFrame()?.contentDocument;
  const h = newHighlight(s);
  const nid = h.id;
  highlights.push(h);
  saveHighlights();
  if (d) {
    if (keepToolbar && s.pid === 'document') {
      paintTextHighlight(d, h);
    } else if (s.range) {
      wrapLiveRange(d, h, s.range);
    } else {
      paintTextHighlight(d, h);
    }
    if (!keepToolbar) d.getSelection()?.removeAllRanges();
  }
  if (keepToolbar && d) {
    activeHlId = nid;
    selectedHlId = nid;
    barMode = "hl";
    restoreToolbarSelection(d);
    refreshHighlightUi("hl");
  }
}

function finalizeSelection(action = 'commit') {
  cancelSelBarScroll();
  if (action === 'discard') {
    pendingSel = null;
    activeHlId = null;
    selectedHlId = null;
    barMode = null;
    if (typeof selBar !== "undefined" && selBar) selBar.hidden = true;
    curFrame()?.contentDocument?.getSelection()?.removeAllRanges();
    return;
  }
  if (pendingSel) {
    commitPendingSelection(curFrame()?.contentDocument);
  } else if (activeHlId) {
    activeHlId = null;
    selectedHlId = null;
    barMode = null;
    if (typeof selBar !== "undefined" && selBar) selBar.hidden = true;
    curFrame()?.contentDocument?.getSelection()?.removeAllRanges();
  } else if (typeof selBar !== "undefined" && selBar && !selBar.hidden) {
    selBar.hidden = true;
    barMode = null;
    curFrame()?.contentDocument?.getSelection()?.removeAllRanges();
  }
}
window.finalizeSelection = finalizeSelection;
const HN = K("highlights");     // [{ch, start, end, text, color, note?}]
let highlights = [];
let annotationRevision = 0;
try { highlights = JSON.parse(localStorage.getItem(HN) || "[]"); } catch (e) {}

const selBar = document.getElementById("sel-bar");
const noteOverlay = document.getElementById("note-overlay");
const noteText = document.getElementById("note-text");

/* stable text anchors survive font-size/theme/reflow changes */
function textOffset(container, node, offset) {
  /* element-anchored boundary: walk INWARD until a text node (the element
   * may nest — dropcap spans etc.). offset 0 → first text position;
   * otherwise → last text position. Without this the TreeWalker never
   * matches and we returned -1, so the selection bar never appeared. */
  if (node.nodeType === Node.ELEMENT_NODE) {
    const doc = node.ownerDocument || container.ownerDocument;
    const wantEnd = offset !== 0;
    if (wantEnd) {
      let tn = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
      let last = null, cur = null;
      while ((cur = tn.nextNode())) last = cur;
      node = last || node;
      offset = node.nodeValue ? node.nodeValue.length : 0;
    } else {
      /* FRESH walker: firstChild() fails if this walker already advanced */
      let tn = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
      node = tn.firstChild();
      offset = 0;
    }
    if (!node) return -1;
  }
  let total = offset;
  const walker = container.ownerDocument.createTreeWalker(
    container, NodeFilter.SHOW_TEXT, null);
  let n;
  while ((n = walker.nextNode())) {
    if (n === node) return total;
    total += n.nodeValue.length;
  }
  return -1;
}
function locateOffset(container, target) {
  const walker = container.ownerDocument.createTreeWalker(
    container, NodeFilter.SHOW_TEXT, null);
  let n, seen = 0;
  while ((n = walker.nextNode())) {
    if (seen + n.nodeValue.length >= target)
      return { node: n, offset: target - seen };
    seen += n.nodeValue.length;
  }
  return null;
}
function paraId(p, doc) {
  if (!p.dataset.hpIdx) {
    const all = [...doc.body.querySelectorAll("p")];
    p.dataset.hpIdx = "p" + all.indexOf(p);
  }
  return p.dataset.hpIdx;
}
function getRangeOffsets(doc, range) {
  let start = -1;
  let end = -1;
  let total = 0;
  const nodes = ReadingLayout.textNodes(doc);
  for (const node of nodes) {
    if (start === -1) {
      if (node === range.startContainer) {
        start = total + range.startOffset;
      } else if (range.startContainer.nodeType === Node.ELEMENT_NODE && range.startContainer.contains(node)) {
        start = total;
      }
    }
    if (end === -1) {
      if (node === range.endContainer) {
        end = total + range.endOffset;
      } else if (range.endContainer.nodeType === Node.ELEMENT_NODE && range.endContainer.contains(node)) {
        end = total + node.textContent.length;
      }
    }
    total += node.textContent.length;
    if (start !== -1 && end !== -1) break;
  }
  if (start === -1) start = 0;
  if (end === -1) end = total;
  return { start, end };
}

function captureSelection() {
  const doc = curFrame()?.contentDocument;
  if (!doc) return null;
  const sel = doc.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const text = sel.toString();
  if (!text.trim()) return null;
  const { start, end } = getRangeOffsets(doc, range);
  if (end <= start) return null;
  return { ch: current, pid: 'document', start, end, text, style:lastAnnotationStyle, range: range.cloneRange() };
}
/* Whole words only. Chrome lets a handle stop inside a word where automatic
 * hyphenation broke it across two lines. Saving such a range splits the word
 * between elements, Chrome stops hyphenating it, and the paragraph re-flows:
 * the page below jumps a line (justified, hyphenated HP books). An end inside
 * a word moves out to that word's edge in what the bar acts on and saves.
 * The native selection is left alone: changing it from script takes away
 * Android's selection handles (seen on the phone, 28 Nov). */
const __wordSegmenter = (() => {
  try { return new Intl.Segmenter(undefined, { granularity: "word" }); } catch (_) { return null; }
})();
function snapSelectionToWords(doc, s) {
  if (!s || !__wordSegmenter || !doc) return s;
  const R = 48, want = [[Math.max(0, s.start - R), s.start + R], [Math.max(0, s.end - R), s.end + R]];
  const parts = [[], []];
  let base = 0;
  for (const n of ReadingLayout.textNodes(doc)) {
    const len = n.length, next = base + len;
    for (let i = 0; i < 2; i++) {
      const [a, b] = want[i];
      if (next > a && base < b) parts[i].push(n.data.slice(Math.max(0, a - base), Math.min(len, b - base)));
    }
    base = next;
    if (base >= want[1][1]) break;
  }
  // The word around a boundary, when the boundary falls strictly inside it.
  const wordAround = (i, at) => {
    const text = parts[i].join(""), p = at - want[i][0];
    if (p <= 0 || p >= text.length) return null;
    const seg = __wordSegmenter.segment(text).containing(p);
    return seg && seg.isWordLike && seg.index < p ? { start: want[i][0] + seg.index, end: want[i][0] + seg.index + seg.segment.length } : null;
  };
  const first = wordAround(0, s.start), last = wordAround(1, s.end);
  const start = first ? first.start : s.start, end = last ? last.end : s.end;
  if (start === s.start && end === s.end) return s;
  const range = ReadingLayout.rangeAt(doc, start, end - start);
  if (!range) return s;
  // The added letters sit inside one word, so they join the selected text as they are.
  const piece = (i, a, b) => parts[i].join("").slice(a - want[i][0], b - want[i][0]);
  const text = piece(0, start, s.start) + s.text + piece(1, s.end, end);
  return { ...s, start, end, text, range };
}
function paintTextHighlight(doc,h) {
  const pending=AnnotationRenderer.pending(doc);
  AnnotationRenderer.cancel(doc);
  AnnotationRenderer.paint(doc,h,styleAnnotationSpan);
  __hlSpanCache={doc:null,id:null,n:-1,spans:null};
  if(pending)renderHighlights(doc);
}

function renderHighlights(targetDoc) {
  const doc=targetDoc||curFrame()?.contentDocument;
  if(!doc?.body)return Promise.resolve({status:'cancelled'});
  const frame=doc.defaultView?.frameElement,href=frame?.dataset.href,loadId=frame?._loadId;
  const chapter=spine.indexOf(href);
  __hlSpanCache={doc:null,id:null,n:-1,spans:null};
  return AnnotationRenderer.render(doc,{
    annotations:()=>highlights.filter(h=>!h.unplaced&&h.ch===chapter),
    revision:()=>annotationRevision,
    isCurrent:()=>!frame||(frame.contentDocument===doc&&frame.dataset.href===href&&frame._loadId===loadId),
    styleSpan:styleAnnotationSpan,
    preserveSelection:doc===curFrame()?.contentDocument&&!selBar.hidden,
    onCorrections:corrections=>{
      for(const {source,changes}of corrections)Object.assign(source,changes);
      try {saveHighlights();}catch(e){console.warn('Could not save corrected annotation locations',e);hint('Could not save corrected annotation locations');}
    }
  }).then(()=>AnnotationRenderer.ready(doc)).then(result=>{__hlSpanCache={doc:null,id:null,n:-1,spans:null};return result;});
}

/* span-list cache: re-querying [data-hn-id] across a huge chapter on every
 * scroll frame stuttered highlight tracking. Spans are stable per highlight
 * id (recolor keeps nodes); invalidated when the highlight set changes. */
let __hlSpanCache = { doc: null, id: null, n: -1, spans: null };
function getHighlightVisibleRect(doc, id) {
  if (!doc) return null;
  let spans = null;
  if (__hlSpanCache.doc === doc && __hlSpanCache.id === id &&
      __hlSpanCache.n === highlights.length && __hlSpanCache.spans) {
    spans = __hlSpanCache.spans;
  } else {
    spans = doc.querySelectorAll('[data-hn-id="' + id + '"]');
    if (spans.length) __hlSpanCache = { doc, id, n: highlights.length, spans };
  }
  if (!spans.length) return null;
  const win = doc.defaultView;
  const viewH = win ? win.innerHeight : window.innerHeight;
  const viewW = win ? win.innerWidth : window.innerWidth;

  const allRects = [];
  for (const span of spans) {
    const crs = span.getClientRects();
    for (let i = 0; i < crs.length; i++) {
      const r = crs[i];
      if (r.width > 0 && r.height > 0) allRects.push(r);
    }
  }
  if (!allRects.length) return spans[0].getBoundingClientRect();

  const visibleRects = allRects.filter(r => r.bottom > 0 && r.top < viewH && r.right > 0 && r.left < viewW);
  let top = Infinity, left = Infinity, right = -Infinity, bottom = -Infinity;
  // Keep one anchor for the whole passage. Filtering its bounds to visible
  // lines made the menu jump sideways as each line crossed the viewport edge.
  for (const r of allRects) {
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return {
    top,
    left,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    isOffscreen: visibleRects.length === 0
  };
}

const SEL_BAR_SCROLL_QUIET_MS = 160;
let selBarScrollState = null;
function cancelSelBarScroll() {
  if (selBarScrollState) clearTimeout(selBarScrollState.timer);
  selBarScrollState = null;
}
function isSelBarScrolling(doc) {
  return selBarScrollState?.doc === doc;
}
function getSelBarAnchor(doc) {
  if (activeHlId) return getHighlightVisibleRect(doc, activeHlId);
  if (pendingSel?.range?.startContainer.ownerDocument === doc) return pendingSel.range.getBoundingClientRect();
  return null;
}
function positionSelBar(r, mode = barMode) {
  if (!r) return;
  const fr = curFrame();
  if (!fr || !fr.contentWindow) return;
  const w = fr.contentWindow;
  if (isSelBarScrolling(fr.contentDocument) || r.isOffscreen ||
      r.bottom <= 0 || r.top >= w.innerHeight || r.right <= 0 || r.left >= w.innerWidth) {
    selBar.style.visibility = "hidden";
    return;
  }
  const vr = fr.getBoundingClientRect();
  const scale = vr.width / w.innerWidth;
  const yScale = vr.height / w.innerHeight;
  const x = (r.left + r.width / 2) * scale + vr.left;
  const sbHeight = cachedSbH || 0;
  const minTop = document.body.classList.contains("tb-hidden") ? (sbHeight + 8) : (56 + sbHeight + 8);
  if (!__selBarW || !__selBarH) measureSelBar();
  const barW = __selBarW || selBar.offsetWidth;
  const barH = __selBarH || selBar.offsetHeight;
  // Above the passage whenever there is room, for a new selection as for a
  // saved highlight: the handles hang below the text, and the finger that made
  // the selection is there too. Otherwise below, clear of the handles.
  const above = Math.max(0, r.top) * yScale + vr.top - barH - 12;
  const below = Math.min(w.innerHeight, r.bottom) * yScale + vr.top + 12 + __selHandleRoom;
  const y = above >= minTop ? above : below;
  const pixel = value => Math.round(value * devicePixelRatio) / devicePixelRatio;
  // Reposition while invisible, then reveal at the settled passage. No moving
  // toolbar is painted while the chapter scrolls on the compositor thread.
  selBar.style.left = pixel(Math.max(8, Math.min(window.innerWidth - barW - 8, x - barW / 2))) + "px";
  selBar.style.top = pixel(Math.max(minTop, Math.min(window.innerHeight - barH - 8, y))) + "px";
  selBar.style.visibility = "visible";
}

function showSelBar(r, mode = barMode) {
  refreshHighlightUi(mode);
  selBar.hidden = false;
  selBar.style.visibility = "hidden";
  measureSelBar();
  positionSelBar(r, mode);
}

let activeHlId = null;
let selectedHlId = null;         // saved highlight still owning the text range
const WEB_SEARCH_MAX = 500;      // characters sent to Google; it reads only the first 32 words
let pendingSel = null;
let barMode = null;              // 'sel' | 'hl'

// A touch/mouse color choice must not collapse the chapter's native selection
// before its click handler runs. Keyboard focus remains available normally.
selBar.addEventListener("pointerdown", e => {
  if ((pendingSel || (activeHlId && selectedHlId === activeHlId)) && e.target.closest("button")) e.preventDefault();
});
selBar.addEventListener("click", (e) => {
  let act = e.target.closest("button") && e.target.closest("button").dataset.selact;
  if (!act) return;
  if (act === "underline") {
    const h=activeHlId&&highlights.find(h=>h.id===activeHlId);
    lastAnnotationStyle=toolbarAnnotationStyle(h)==='underline'?'highlight':'underline';
    localStorage.setItem('reader:annotation-style',lastAnnotationStyle);
    if(h) {h.style=lastAnnotationStyle;saveHighlights();restyleHl(h);}
    else if(pendingSel) {pendingSel.style=lastAnnotationStyle;commitPendingSelection(curFrame()?.contentDocument,true);}
    restoreToolbarSelection(curFrame()?.contentDocument);refreshHighlightUi();return;
  } else if (act === "del") {
    if (activeHlId) {
      highlights = highlights.filter(h => h.id !== activeHlId);
      saveHighlights();
      removeHlSpan(activeHlId);          // unwrap in place — no reload flicker
    }
    finalizeSelection('discard');
    return;
  } else if (act === "copy") {
    let textToCopy = "";
    if (activeHlId) {
      const h = highlights.find(x => x.id === activeHlId);
      textToCopy = h?.text || "";
    } else if (pendingSel) {
      textToCopy = pendingSel.text || "";
    } else {
      textToCopy = curFrame()?.contentDocument?.getSelection()?.toString() || "";
    }
    if (textToCopy) {
      if (NATIVE?.copyToClipboard) {
        NATIVE.copyToClipboard(textToCopy);
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(textToCopy).then(() => {
          hint("Copied to clipboard");
        }).catch(() => fallbackCopy(textToCopy));
      } else {
        fallbackCopy(textToCopy);
      }
    }
    finalizeSelection('discard');
    return;
  } else if (act === "claude") {
    let textForClaude = "";
    if (activeHlId) {
      const h = highlights.find(x => x.id === activeHlId);
      textForClaude = h?.text || "";
    } else if (pendingSel) {
      textForClaude = pendingSel.text || "";
    } else {
      textForClaude = curFrame()?.contentDocument?.getSelection()?.toString() || "";
    }
    if (textForClaude.trim()) {
      const title = BOOK_TITLE || document.title || "";
      if (NATIVE?.askClaude) {
        NATIVE.askClaude(textForClaude.trim(), title);
      } else {
        const prompt = title
          ? `Explain this excerpt from ${title}:\n\n"${textForClaude.trim()}"`
          : `Explain this excerpt:\n\n"${textForClaude.trim()}"`;
        const url = "https://claude.ai/new?q=" + encodeURIComponent(prompt);
        window.open(url, "_blank");
      }
    }
    finalizeSelection('discard');
    return;
  } else if (act === "google") {
    let query = "";
    if (activeHlId) query = highlights.find(x => x.id === activeHlId)?.text || "";
    else if (pendingSel) query = pendingSel.text || "";
    else query = curFrame()?.contentDocument?.getSelection()?.toString() || "";
    // One line, cut at a word so a long passage still makes a working search address.
    query = query.replace(/\s+/g, " ").trim();
    if (query.length > WEB_SEARCH_MAX) {
      const cut = query.lastIndexOf(" ", WEB_SEARCH_MAX);
      query = query.slice(0, cut > 0 ? cut : WEB_SEARCH_MAX);
    }
    let offline = false;
    if (query) {
      // The app opens the browser, or answers false when there is no internet.
      if (NATIVE?.searchWeb) offline = NATIVE.searchWeb(query) === false;
      else window.open("https://www.google.com/search?q=" + encodeURIComponent(query), "_blank", "noopener");
    }
    finalizeSelection('discard');
    if (offline) showDefinition(query);
    return;
  } else if (act === "note") {
    if (pendingSel) {
      const s = pendingSel;
      pendingSel = null;
      barMode = null;
      selBar.hidden = true;
      const d = curFrame()?.contentDocument;
      d?.getSelection()?.removeAllRanges();

      const h = newHighlight(s);
      const nid = h.id;
      highlights.push(h);
      saveHighlights();
      if (d) {
        if (s.range) wrapLiveRange(d, h, s.range);
        else paintTextHighlight(d, h);
      }
      activeHlId = nid;
    }
    editingNote = highlights.find(h => h.id === activeHlId) || null;
    if (!editingNote) return;
    noteText.value = editingNote.note || "";
    openNoteExtras(editingNote);
    selBar.hidden = true;
    noteOverlay.hidden = false;
    fitNoteToViewport();
    setTimeout(() => { noteText.focus(); try { NATIVE?.showKeyboard?.(); } catch (_) {} }, 50);
    return;
  } else if (act && act.startsWith("hl-")) {
    lastHighlightColor = act;
    localStorage.setItem(HIGHLIGHT_COLOR_KEY, act);
    applySelectionColor(curFrame()?.contentDocument, act);
    try { for (const f of frames) { if (f !== curFrame()) applySelectionColor(f?.contentDocument, act); } } catch (_) {}
    if (activeHlId) {
      /* RECOLOR the active highlight (newly auto-applied or existing) in place */
      const h = highlights.find(x => x.id === activeHlId);
      if (h) {
        h.color = act;
        saveHighlights();
        restyleHl(h);
      }
    } else if (pendingSel) {
      pendingSel.color = act;
      commitPendingSelection(curFrame()?.contentDocument, true);
    }
    restoreToolbarSelection(curFrame()?.contentDocument);
    refreshHighlightUi();
    return;
  }
  finalizeSelection('commit');
});

function restoreToolbarSelection(doc) {
  const selection = doc?.getSelection();
  if (!selection) return;
  const h = activeHlId && selectedHlId === activeHlId ? highlights.find(h => h.id === activeHlId) : null;
  const wanted = pendingSel?.text || h?.text;
  if (!wanted || (!selection.isCollapsed && selection.toString().trim() === wanted.trim())) return;
  const range = pendingSel?.range?.cloneRange() || (h && ReadingLayout.rangeAt(doc, h.start, h.end - h.start));
  if (range) selection.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
}

let editingNote = null;
function closeNoteEditor(saved = false) {
  stopNoteDictation(true);
  if (saved && editingNote) {
    addNoteTag(noteTagInput.value);      // a tag typed but not yet added
    editingNote.note = noteText.value.trim() || undefined;
    if (noteTags.length) editingNote.tags = [...noteTags]; else delete editingNote.tags;
    if (noteX.checked) {
      const tag = XPost.cleanTag(noteHashtag.value);
      try { localStorage.setItem(X_TAG_KEY, tag); } catch (_) {}
      // A card still following the note is made for the note as saved (typing may not have paused yet).
      if (noteCard && noteCardAuto && typeof QuoteCard !== "undefined") noteCard = noteCardBrief(noteText.value);
      editingNote.x = {chapter: noteChapter, tag, ...(noteCard ? {card: noteCard} : {})};
    } else delete editingNote.x;
    saveHighlights();
    restyleHl(editingNote);              // underline toggle in place — no reload
  }
  editingNote = null;
  noteOverlay.hidden = true;
  fitNoteToViewport();
  for (const field of [noteText, noteTagInput, noteHashtag]) field.blur();
  try { NATIVE?.hideKeyboard?.(); } catch (_) {}
  finalizeSelection('commit');
}
document.getElementById("note-save").addEventListener("click", () => closeNoteEditor(true));
document.getElementById("note-cancel").addEventListener("click", () => closeNoteEditor(false));

/* ---------- Tags and Post to X, in the note editor ----------
 * A note can carry tags (h.tags). Reaction is always offered first, then
 * the tags used in any book, most used first, so a tag such as "Clue" stays
 * one tag across books. "Post to X" (h.x) keeps what the note's X posts
 * need: the chapter number, the book's hashtag and the quote card's design.
 * Turning it on adds the Reaction tag, which can be taken off again.
 * Posting itself comes later. */
const noteTagList = document.getElementById("note-tag-list");
const noteTagInput = document.getElementById("note-tag-input");
const noteTagSuggest = document.getElementById("note-tag-suggest");
const noteX = document.getElementById("note-x");
const noteXPanel = document.getElementById("note-x-panel");
const noteHashtag = document.getElementById("note-hashtag");
const noteParts = document.getElementById("note-parts");
const noteXLabel = document.getElementById("note-x-label");
const REACTION_TAG = "Reaction";
const X_TAG_KEY = K("x-hashtag");
const MAX_NOTE_TAGS = 12;
let noteTags = [], noteChapter = null, noteChapterKnown = false;
function tagKey(t) { return t.toLocaleLowerCase(); }   // tags match whatever their case
function cleanNoteTag(raw) { return AnnotationTools.tagName(raw); }   // the same rule as the annotations file
/* Tags used in every book on this device, most used first; Reaction first. */
function libraryTags() {
  const counts = new Map();
  const count = list => { if (Array.isArray(list)) for (const h of list) if (Array.isArray(h?.tags)) for (const t of h.tags) {
    const name = cleanNoteTag(t); if (!name) continue;
    const seen = counts.get(tagKey(name)); if (seen) seen.n++; else counts.set(tagKey(name), {name, n: 1});
  } };
  count(highlights);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== HN && /^hp:.+:highlights$/.test(key)) { try { count(JSON.parse(localStorage.getItem(key))); } catch (_) {} }
    }
  } catch (_) {}
  const reaction = counts.get(tagKey(REACTION_TAG));
  counts.delete(tagKey(REACTION_TAG));
  return [reaction?.name || REACTION_TAG, ...[...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map(t => t.name)];
}
let knownTags = [REACTION_TAG];
function addNoteTag(raw) {
  const typed = cleanNoteTag(raw);
  noteTagInput.value = "";
  if (!typed || noteTags.length >= MAX_NOTE_TAGS || noteTags.some(t => tagKey(t) === tagKey(typed))) { renderNoteTags(); return; }
  noteTags.push(knownTags.find(t => tagKey(t) === tagKey(typed)) || typed);   // an existing tag keeps its spelling
  renderNoteTags();
}
function removeNoteTag(name) {
  noteTags = noteTags.filter(t => tagKey(t) !== tagKey(name));
  renderNoteTags();
}
function renderNoteTags() {
  noteTagList.replaceChildren(...noteTags.map(name => {
    const li = document.createElement("li"), label = document.createElement("span"), remove = document.createElement("button");
    label.textContent = name;
    remove.type = "button"; remove.textContent = "\u00d7"; remove.setAttribute("aria-label", `Remove ${name}`);
    remove.addEventListener("mousedown", e => e.preventDefault());   // the keyboard stays where it is
    remove.addEventListener("click", () => removeNoteTag(name));
    li.append(label, remove);
    return li;
  }));
  const typed = tagKey(cleanNoteTag(noteTagInput.value));
  const offered = knownTags.filter(t => !noteTags.some(n => tagKey(n) === tagKey(t)) && (!typed || tagKey(t).includes(typed))).slice(0, 8);
  noteTagSuggest.replaceChildren(...(noteTags.length >= MAX_NOTE_TAGS ? [] : offered).map(name => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.tag = name; b.textContent = `+ ${name}`; b.setAttribute("aria-label", `Add the tag ${name}`);
    b.addEventListener("mousedown", e => e.preventDefault());
    b.addEventListener("click", () => addNoteTag(name));
    return b;
  }));
  noteTagInput.disabled = noteTags.length >= MAX_NOTE_TAGS;
}
function bookHashtag() {
  try { const saved = localStorage.getItem(X_TAG_KEY); if (saved !== null) return saved; } catch (_) {}
  return XPost.suggestTag(BOOK_TITLE);
}
/* "Ch 4" comes from the chapter's opening words ("Chapter 4 …", "CHAPTER
 * FOUR"), else from its contents title ("4. The Burrow"). None: no chapter. */
function reactionChapter(ch) {
  const frame = curFrame(), doc = frame?.contentDocument;
  if (doc?.body && frame.dataset.href === spine[ch]) {
    // Text from separate blocks is kept apart: "Chapter 15" then "Aragog"
    // must not read as "Chapter 15Aragog".
    let opening = "", block = null;
    for (const node of ReadingLayout.textNodes(doc)) {
      const b = node.parentElement?.closest("p,div,h1,h2,h3,h4,h5,h6,li,dt,dd,blockquote,section,header,figcaption,td,th,pre");
      if (opening && b !== block) opening += "\n";
      block = b; opening += node.textContent;
      if (opening.length >= 240) break;
    }
    const n = XPost.chapterNumber(opening.slice(0, 240));
    if (n) return n;
  }
  for (let i = ch; i >= 0; i--) if (tocTitles[spine[i]]) return XPost.chapterNumber(tocTitles[spine[i]], true);
  return null;
}
function renderNoteParts() {
  if (noteXPanel.hidden) return;
  const parts = XPost.split(noteText.value, XPost.header(noteChapter, XPost.cleanTag(noteHashtag.value)));
  noteParts.replaceChildren(...parts.map(text => {
    const li = document.createElement("li"), body = document.createElement("p"), size = document.createElement("span");
    body.className = "note-part-text"; body.textContent = text;
    size.className = "note-part-size"; size.textContent = `${XPost.weight(text)}/${XPost.LIMIT}`;
    li.append(body, size);
    return li;
  }));
  noteXLabel.textContent = !parts.length ? "On X, as you type" : parts.length === 1 ? "On X · 1 post" : `On X · ${parts.length} posts`;
}
function showNoteX(on) {
  noteX.checked = on;
  noteXPanel.hidden = !on;
  if (on && !noteChapterKnown) { noteChapter = editingNote ? reactionChapter(editingNote.ch) : null; noteChapterKnown = true; }
  const chapterEl = document.getElementById("note-chapter");
  chapterEl.textContent = noteChapter ? `Ch ${noteChapter}` : "";
  chapterEl.hidden = !noteChapter;
  renderNoteParts();
  renderNoteCard();
}
/* The quote card: the picture for the note's first post (quote-card.js).
 * Its design comes from the passage's words and the note's, with the
 * offline dictionary for words it doesn't know; Shuffle tries another. The
 * design (a "brief") is kept with the note in h.x.card, so the card stays as
 * chosen. While the card is the rules' own choice it follows the note as
 * it's typed; once shuffled, it stays put. */
const noteCardCanvas = document.getElementById("note-card-canvas");
const noteCardWhy = document.getElementById("note-card-why");
const noteCardShuffle = document.getElementById("note-card-shuffle");
let noteCard = null, noteCardShuffles = 0, noteCardTurn = 0, noteDefinitions = new Map(), noteCardAuto = true, noteCardDrawn = "", noteCardTimer = 0;
function noteDefine(word) {
  if (!noteDefinitions.has(word)) {
    let found = null;
    try { const raw = NATIVE?.define?.(word); found = raw ? JSON.parse(raw) : null; } catch (_) { found = null; }
    noteDefinitions.set(word, found);
  }
  return noteDefinitions.get(word);
}
/* Every card in a book has the book's colours: from its cover, or, for a
 * book without one, from the cover Home typesets for its title (meta.json's
 * title, else the book's folder name, as Home has it). Worked out once, the
 * first time the editor opens; null if that fails, and the cards keep their
 * own palettes. The brief only says "book", so a saved card follows the
 * cover and never depends on the exact pixels. */
let bookColours, bookColoursLoading = null;
function loadBookColours() {
  if (!bookColoursLoading) bookColoursLoading = (async () => {
    let meta = {};
    try { const r = await fetch(ROOT + "meta.json"); if (r.ok) meta = await r.json(); } catch (_) { meta = {}; }
    let colours = null;
    if (typeof meta?.cover === "string" && meta.cover) {
      try {
        const img = new Image();
        img.src = ROOT + meta.cover.split("/").map(encodeURIComponent).join("/");
        await Promise.race([img.decode(), new Promise((_, fail) => setTimeout(() => fail(new Error("cover too slow")), 5000))]);
        // A small copy is all the colours need.
        const w = 48, h = Math.max(1, Math.min(96, Math.round(48 * img.naturalHeight / img.naturalWidth)));
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const ctx = c.getContext("2d", {willReadFrequently: true});
        ctx.drawImage(img, 0, 0, w, h);
        colours = QuoteCard.coverColours(ctx.getImageData(0, 0, w, h).data, w, h);
      } catch (_) { colours = null; }
    }
    try { bookColours = colours || QuoteCard.typesetColours(typeof meta?.title === "string" ? meta.title : BOOK); }
    catch (_) { bookColours = null; }
  })();
  return bookColoursLoading;
}
// The moods of the book's other cards, in book order: a passage too quiet to
// choose a mood takes the one that leads them.
const bookCardMoods = () => highlights.filter(h => h.id !== editingNote?.id && h.x?.card?.read && !h.x.card.read.weak).map(h => h.x.card.read.mood);
const noteCardBrief = (note, shuffle = 0) => QuoteCard.brief(editingNote.text, {define: noteDefine, note, shuffle, book: !!bookColours, earlier: bookCardMoods()});
const sameCard = (a, b) => { const key = c => JSON.stringify(Object.keys(c || {}).sort().map(k => [k, c[k]])); return key(a) === key(b); };
function renderNoteCard() {
  if (noteXPanel.hidden || !editingNote || typeof QuoteCard === "undefined") return;
  if (bookColours === undefined) { loadBookColours().then(renderNoteCard); return; }   // the card waits for the book's colours
  if (!noteCard) {
    // A saved card that the rules would choose again for the saved note
    // was never shuffled: it goes on following the note. (One saved before
    // cards had the book's colours counts too: only its palette differs.)
    const saved = editingNote.x?.card;
    if (QuoteCard.valid(saved)) { noteCard = {...saved}; const rules = noteCardBrief(editingNote.note || ""); noteCardAuto = sameCard({...saved, palette: rules.palette}, rules); }
    else noteCardAuto = true;
  }
  if (noteCardAuto) noteCard = noteCardBrief(noteText.value);
  noteCardWhy.textContent = QuoteCard.label(noteCard, !noteCardAuto);
  const card = {text: editingNote.text, title: BOOK_TITLE, chapter: noteChapter, colours: bookColours || undefined}, drawn = JSON.stringify([noteCard, card]);
  if (drawn === noteCardDrawn && noteCardCanvas.dataset.shape) return;   // the same picture: no redraw
  noteCardDrawn = drawn;
  const turn = ++noteCardTurn, brief = noteCard;
  QuoteCard.ready().then(() => {
    if (turn !== noteCardTurn || noteXPanel.hidden) return;   // a newer card, or the panel closed meanwhile
    const geo = QuoteCard.draw(noteCardCanvas, brief, card);
    noteCardCanvas.dataset.shape = geo.shape;
    noteCardCanvas.setAttribute("aria-label", `Quote card: ${QuoteCard.alt(card.text)}`);
  });
}
noteCardShuffle.addEventListener("mousedown", e => e.preventDefault());   // the keyboard stays where it is
noteCardShuffle.addEventListener("click", () => {
  if (!editingNote || typeof QuoteCard === "undefined" || bookColours === undefined) return;   // no card yet
  // On the phone the tap can scroll the editor back up to the focused note
  // box, taking the new card out of view; it goes back to where it was.
  const scroller = document.getElementById("note-card"), top = scroller.scrollTop;
  const keep = () => { if (!noteOverlay.hidden && scroller.scrollTop < top) scroller.scrollTop = top; };
  requestAnimationFrame(keep);
  for (const ms of [120, 300, 600]) setTimeout(keep, ms);
  let next;
  do { noteCardShuffles++; next = noteCardBrief(noteText.value, noteCardShuffles); }
  while (sameCard(next, noteCard) && noteCardShuffles < 100);   // a saved design may be the next one in line
  noteCard = next; noteCardAuto = false;
  renderNoteCard();
});
function openNoteExtras(h) {
  knownTags = libraryTags();
  noteTags = Array.isArray(h.tags) ? h.tags.map(cleanNoteTag).filter(Boolean) : [];
  noteTagInput.value = "";
  noteChapterKnown = !!h.x;
  noteChapter = h.x ? h.x.chapter ?? null : null;
  noteHashtag.value = h.x ? h.x.tag || "" : bookHashtag();
  noteCard = null; noteCardShuffles = 0; noteDefinitions = new Map(); noteCardAuto = true; noteCardDrawn = "";
  clearTimeout(noteCardTimer);
  if (typeof QuoteCard !== "undefined") loadBookColours();   // ready by the time Post to X is on
  delete noteCardCanvas.dataset.shape;
  renderNoteTags();
  showNoteX(!!h.x);
}
/* With the keyboard up the page keeps its height and the keyboard covers
 * its lower part, so the open editor is fitted to the part still visible
 * (the visual viewport); its card then scrolls, with Save kept in view. */
function fitNoteToViewport() {
  const vv = window.visualViewport, s = noteOverlay.style;
  if (!vv || noteOverlay.hidden) { s.top = s.height = s.bottom = ""; return; }
  s.top = `${vv.offsetTop}px`;
  s.height = `${vv.height}px`;
  s.bottom = "auto";
}
window.visualViewport?.addEventListener("resize", fitNoteToViewport);
window.visualViewport?.addEventListener("scroll", fitNoteToViewport);
noteTagInput.addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addNoteTag(noteTagInput.value); }
  else if (e.key === "Backspace" && !noteTagInput.value && noteTags.length) removeNoteTag(noteTags.at(-1));
});
noteTagInput.addEventListener("input", () => {
  // Android keyboards may send the comma as text rather than as a key.
  if (noteTagInput.value.includes(",")) { const [first] = noteTagInput.value.split(","); addNoteTag(first); return; }
  renderNoteTags();
});
// Flipping the switch leaves the keyboard where it is, as the tag buttons do.
document.getElementById("note-x-row").addEventListener("mousedown", e => e.preventDefault());
noteX.addEventListener("change", () => {
  if (noteX.checked && noteTags.length < MAX_NOTE_TAGS && !noteTags.some(t => tagKey(t) === tagKey(REACTION_TAG))) { noteTags.push(knownTags[0] || REACTION_TAG); renderNoteTags(); }
  showNoteX(noteX.checked);
});
noteText.addEventListener("input", () => {
  renderNoteParts();
  // The card follows the note once typing pauses.
  clearTimeout(noteCardTimer);
  if (noteCardAuto) noteCardTimer = setTimeout(renderNoteCard, 400);
});
noteHashtag.addEventListener("input", renderNoteParts);

/* ---------- Dictation, in the note editor ----------
 * In the app, on a phone that can run it, the microphone beside the title
 * dictates into the note with the app's on-device speech model (Dictation.kt).
 * The title says "Listening…", and the words come at the cursor about a
 * minute at a time, as the model hears each piece. Tap again to stop: the
 * model hears the rest, the whole is punctuated as one text, and that
 * replaces what was shown. Typing, Save and Cancel stop at once and keep
 * what the note shows. Names from the passage being noted and the chapter
 * around it go to the model, so they come out spelled the book's way. */
const noteDictate = document.getElementById("note-dictate");
const noteTitle = document.getElementById("note-title");
const DICTATION_CONTEXT_MAX = 200000;
let dictation = null;   // while dictating: {before, after, said, live, names}
try { noteDictate.hidden = !NATIVE?.canDictate?.(); } catch (_) { noteDictate.hidden = true; }
function dictationContext() {
  let chapter = "";
  try { chapter = curFrame()?.contentDocument?.body?.innerText || ""; } catch (_) {}
  return ((editingNote?.text || "") + "\n\n" + chapter).slice(0, DICTATION_CONTEXT_MAX);
}
function joinSpoken(a, b) {
  if (!a || !b) return a || b;
  return /\s$/.test(a) || /^[\s,.;:!?)]/.test(b) ? a + b : a + " " + b;
}
/* Names in the book: words written with a capital in the middle of a sentence, and never in
 * lower case ("You" in "You-Know-Who" is not a name). The speech model favours them. */
function bookNames(text) {
  const names = new Set(), lower = new Set(text.match(/[a-z]+/g)), re = /[a-z,;] ([A-Z][a-z]+)/g;
  for (let m; (m = re.exec(text));) if (!lower.has(m[1].toLowerCase())) names.add(m[1]);
  return names;
}
/* Names the book writes side by side ("Diagon Alley"), so the app can put one right when it
 * hears a single word for the two ("Diagonali"). */
function bookPhrases(text, names) {
  const phrases = new Set(), re = /\b([A-Z][a-z]+)(?= ([A-Z][a-z]+)\b)/g;
  for (let m; (m = re.exec(text));) if (names.has(m[1]) && names.has(m[2])) phrases.add(m[1] + " " + m[2]);
  return phrases;
}
/* The punctuated text replaces the pieces shown while dictating. After words left open (no
 * full stop, or a comma) it goes on in lower case, unless it starts with "I", a name from the
 * book or an abbreviation; when the note goes on in lower case, it gives up its last stop. */
function finishDictation(text) {
  const d = dictation, word = /^[A-Z][A-Za-z]*/.exec(text)?.[0];
  if (word && word !== "I" && !/[A-Z]/.test(word.slice(1)) && !d.names.has(word) && /[A-Za-z0-9,;:][ \t]*$/.test(d.before))
    text = text[0].toLowerCase() + text.slice(1);
  if (/^\s*[a-z,.;:!?)]/.test(d.after)) text = text.replace(/[.!?]$/, "");
  d.said = text;
  d.live = "";
  showDictation();
}
function showDictation() {
  const d = dictation, head = joinSpoken(d.before, joinSpoken(d.said, d.live)), top = noteText.scrollTop;
  const text = head.length > d.before.length && d.after && !/^\s/.test(d.after) ? head + " " + d.after : head + d.after;
  // Without focus the note doesn't follow the cursor, so it is scrolled here. Alone in the
  // box, the text up to the cursor is as tall as the cursor is low.
  let below = 0;
  if (text.length > head.length) { noteText.value = head; below = noteText.scrollHeight; }
  noteText.value = text;
  if (!below) below = noteText.scrollHeight;
  noteText.setSelectionRange(head.length, head.length);
  noteText.scrollTop = top;   // measuring may have moved it
  followCursor(Math.max(noteFollow ? noteFollowTo : top, below - noteText.clientHeight));
  noteText.dispatchEvent(new Event("input"));   // the X parts and the card follow, as for typing
}
/* The note glides to where the cursor is, a little each frame, rather than jumping a line
 * at a time. A touch on the note stops it, until the next words come. */
let noteFollow = 0, noteFollowTo = 0;
function followCursor(to) {
  noteFollowTo = to;
  if (noteFollow) return;
  const step = () => {
    const from = noteText.scrollTop, gap = noteFollowTo - from;
    if (Math.abs(gap) > 1) noteText.scrollTop = from + Math.sign(gap) * Math.max(1, Math.abs(gap) * 0.2);
    // Close enough, or as far as the note goes.
    if (Math.abs(gap) <= 1 || noteText.scrollTop === from) { noteText.scrollTop = noteFollowTo; noteFollow = 0; return; }
    noteFollow = requestAnimationFrame(step);
  };
  noteFollow = requestAnimationFrame(step);
}
noteText.addEventListener("touchstart", () => { cancelAnimationFrame(noteFollow); noteFollow = 0; }, {passive: true});
function setDictationState(state, label) {
  noteDictate.dataset.state = state;
  noteDictate.setAttribute("aria-pressed", String(state === "listening" || state === "loading"));
  noteDictate.setAttribute("aria-label", label ||
    (state === "listening" ? "Stop dictating" : state === "loading" ? "Getting ready to listen" : "Dictate"));
}
/* While dictating, the title says what's happening: "Listening…", then, while the model hears
 * the last of the note after the stop, "Checking the note…". Null puts the title back. */
function showNoteStatus(text) {
  if (text) { if (!noteTitle.dataset.title) noteTitle.dataset.title = noteTitle.textContent; noteTitle.textContent = text; }
  else if (noteTitle.dataset.title) { noteTitle.textContent = noteTitle.dataset.title; delete noteTitle.dataset.title; }
}
function startNoteDictation() {
  const start = noteText.selectionStart ?? noteText.value.length, end = noteText.selectionEnd ?? start;
  const context = dictationContext();
  dictation = {before: noteText.value.slice(0, start), after: noteText.value.slice(end), said: "", live: "",
    names: bookNames(context)};
  setDictationState("loading");
  // While the note has focus, Android brings the keyboard back after any tap, the mic's included.
  noteText.blur();
  try { NATIVE.startDictation([...dictation.names, ...bookPhrases(context, dictation.names)].join("\n")); } catch (_) { endNoteDictation(); }
}
/* Stops listening. The model hears the rest and the note is punctuated, unless `now` (Save,
 * Cancel, typing): then the note keeps what it shows. */
function stopNoteDictation(now = false) {
  if (!dictation) return;
  try { if (now && NATIVE?.cancelDictation) NATIVE.cancelDictation(); else NATIVE?.stopDictation?.(); } catch (_) {}
  if (now) endNoteDictation(); else setDictationState("stopping");
}
function endNoteDictation() {
  dictation = null;
  setDictationState("idle");
  showNoteStatus(null);
}
// The app reports here: "listening", "line" (a piece's text), "finishing" (the model is hearing the last
// of it), "final" (the whole dictation again, punctuated), "idle".
window.onNativeDictation = ev => {
  if (ev?.type === "idle") { endNoteDictation(); return; }
  if (!dictation || !ev) return;
  if (ev.type === "listening") { if (noteDictate.dataset.state !== "stopping") { setDictationState("listening"); showNoteStatus("Listening…"); } }
  else if (ev.type === "line") { dictation.said = joinSpoken(dictation.said, ev.text); dictation.live = ""; showDictation(); }
  else if (ev.type === "finishing") { setDictationState("stopping", "Checking the note"); showNoteStatus("Checking the note…"); }
  else if (ev.type === "final") finishDictation(ev.text);
};
// Like the tag buttons, the microphone leaves focus where it is.
noteDictate.addEventListener("mousedown", e => e.preventDefault());
noteDictate.addEventListener("click", () => {
  if (!dictation) startNoteDictation();
  else if (noteDictate.dataset.state !== "stopping") stopNoteDictation();
});
noteText.addEventListener("beforeinput", () => stopNoteDictation(true));

function saveHighlights() {
  annotationRevision++;
  localStorage.setItem(HN, JSON.stringify(highlights));
  try { drawerDirty.notes = true; } catch (_) {}
}
/* in-place span surgery — replaces the old full-chapter reload that made
 * the page flicker on every highlight action */
function wrapLiveRange(doc, h, range) {
  if(h.pid === "document") {paintTextHighlight(doc,h);doc.getSelection()?.removeAllRanges();return;}
  try {
    const span = doc.createElement("span");
    span.className = "hp-hl" + (h.note ? " hp-note" : "");
    span.dataset.hnId = h.id;
    styleAnnotationSpan(span,h);
    try { range.surroundContents(span); }
    catch (e) {
      const frag = range.extractContents();
      span.appendChild(frag);
      range.insertNode(span);
    }
  } catch (e) {}
}
function findHlSpan(id) {
  return curFrame().contentDocument.querySelector('span[data-hn-id="' + id + '"]');
}
function restyleHl(h) {
  const doc=curFrame()?.contentDocument,pending=AnnotationRenderer.pending(doc);
  if(pending)AnnotationRenderer.cancel(doc);
  for(const span of curFrame().contentDocument.querySelectorAll('[data-hn-id="'+h.id+'"]')) {
    styleAnnotationSpan(span,h);
  }
  if(pending)renderHighlights(doc);
}
function removeHlSpan(id) {
  const doc=curFrame()?.contentDocument,pending=AnnotationRenderer.pending(doc);
  if(pending)AnnotationRenderer.cancel(doc);
  __hlSpanCache={doc:null,id:null,n:-1,spans:null};
  for(const span of curFrame().contentDocument.querySelectorAll('[data-hn-id="'+id+'"]')) {
    const parent=span.parentNode;span.replaceWith(...span.childNodes);parent.normalize();
  }
  if(pending)renderHighlights(doc);
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    hint("Copied to clipboard");
  } catch (e) {
    hint("Could not copy");
  }
}

/* find a highlight under or immediately adjacent to a tap (Option 3 Intelligent Hit-Tester) */
function findHighlightAtPoint(doc, x, y, target) {
  // If text is currently selected, let tap clear selection
  const sel = doc.getSelection ? doc.getSelection() : null;
  if (sel && !sel.isCollapsed) return null;

  // Layer 1: Never intercept interactive content (links, footnotes, images, media, widgets)
  const el = target || (x != null && y != null ? doc.elementFromPoint(x, y) : null);
  if (el?.closest?.('a[href], button, input, select, textarea, img, video, audio, .hp-widget, aside[id^="viewport-popup"]')) {
    return null;
  }

  // Layer 2: Fast-path direct hit on highlight span (via target or point hit)
  const direct = el?.closest?.('.hp-hl') || (x != null && y != null ? doc.elementFromPoint(x, y)?.closest?.('.hp-hl') : null);
  if (direct) {
    const h = highlights.find(item => item.id === direct.dataset.hnId);
    if (h) {
      if (x != null && y != null) {
        const rects = direct.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
            return { highlight: h, element: direct, rect: r };
          }
        }
      }
      return { highlight: h, element: direct, rect: direct.getBoundingClientRect() };
    }
  }

  // Layer 3: Line-rect geometry hit test with strict dead-zones
  if (x == null || y == null) return null;
  const win = doc.defaultView || window;
  const vw = win.innerWidth;
  const vh = win.innerHeight;
  const spans = doc.querySelectorAll('.hp-hl');
  if (!spans.length) return null;

  let bestMatch = null;
  let minDistance = Infinity;

  for (let s = 0; s < spans.length; s++) {
    const span = spans[s];
    const hnId = span.dataset.hnId;
    const h = highlights.find(item => item.id === hnId);
    if (!h) continue;

    const parent = span.parentElement || span;
    const style = win.getComputedStyle(parent);
    const fontSize = parseFloat(style.fontSize) || 18;
    const lineHeight = parseFloat(style.lineHeight) || (fontSize * 1.6);
    const halfLeading = Math.max(3, (lineHeight - fontSize) / 2);
    // Strict vertical cap: 5px preserves the 16-32px paragraph gap as a non-triggering dead zone
    const vSlack = Math.min(5, halfLeading);
    // Horizontal slack: 8px bridges inter-word spaces, punctuation, and justified text expansion
    const hSlack = 8;

    const rects = span.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      // Exclude off-screen rects in multi-column paged mode
      if (r.right < 0 || r.left > vw || r.bottom < 0 || r.top > vh) continue;

      if (x >= r.left - hSlack && x <= r.right + hSlack &&
          y >= r.top - vSlack && y <= r.bottom + vSlack) {
        // Tie-breaker for touching/contiguous highlights: closest Euclidean distance to line center
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        const dist = Math.hypot(x - cx, y - cy);
        if (dist < minDistance) {
          minDistance = dist;
          bestMatch = { highlight: h, element: span, rect: r };
        }
      }
    }
  }
  return bestMatch;
}

/* tap an existing highlight → action bar (edit/remove) */
function wireHighlightTaps(doc) {
  doc.addEventListener("click", (ev) => {
    const hit = findHighlightAtPoint(doc, ev.clientX, ev.clientY, ev.target);
    if (hit) {
      ev.stopPropagation();
      if (!selBar.hidden && activeHlId === hit.highlight.id) {
        // Menu is already visible for this highlight:
        // Do not re-summon or jump the menu on further taps within the passage.
        return;
      }
      activeHlId = hit.highlight.id;
      selectedHlId = null;
      pendingSel = null;
      barMode = "hl";
      showSelBar(getHighlightVisibleRect(doc, activeHlId) || hit.rect, "hl");
    } else if (!selBar.hidden) {
      if (selBar.contains(ev.target)) return;
      finalizeSelection('commit');
      ev.stopPropagation();
    }
  }, true);
}

/* text selection → floating action bar (auto-highlight in remembered color) */
function wireSelection(doc) {
  let t = null;
  let isPointerDown = false;
  let isTouchDown = false;

  doc.addEventListener("pointerdown", () => {
    isPointerDown = true;
  }, { passive: true });

  doc.addEventListener("pointerup", () => {
    isPointerDown = false;
    triggerSelectionSettled();
  }, { passive: true });

  doc.addEventListener("pointercancel", () => {
    isPointerDown = false;
    triggerSelectionSettled();
  }, { passive: true });

  function triggerSelectionSettled() {
    clearTimeout(t);
    t = setTimeout(settleSelection, 120);
  }
  /* Android drags its selection handles natively: the page gets selectionchange
   * and no touch events until the handle is let go, when Chrome fires
   * contextmenu. A bar left up meanwhile redrew at every pause of the finger,
   * climbing ahead of it or flipping below the passage, and sat where Android
   * draws its magnifier, which then showed the bar instead of the text. So while
   * the passage under a shown bar changes, the bar hides, as Android's own
   * selection toolbar does, and returns once the handle is released (or the
   * selection has been still for a while, if no release event comes). That
   * wait is long: at 600 ms a finger resting mid-drag brought the bar back
   * under the magnifier on the phone. */
  const ADJUST_QUIET_MS = 1500;
  let adjusting = false;
  function isBarPassage(text) {
    const want = text.trim();
    if (!want) return true;
    const h = activeHlId ? highlights.find(x => x.id === activeHlId) : null;
    return [pendingSel?.rawText, pendingSel?.text, h?.text].some(x => x && x.trim() === want);
  }
  function settleSelection() {
    if (isPointerDown || isSelBarScrolling(doc) || doc !== curFrame()?.contentDocument) return;
    const wasAdjusting = adjusting;
    adjusting = false;
    // The same passage after all: bring the hidden bar back where it was.
    const keep = () => {
      if (!wasAdjusting || selBar.hidden) return;
      const r = getSelBarAnchor(doc);
      if (r) positionSelBar(r, barMode);
    };
    let s = captureSelection();
    if(s && window.PensieveAnnotations?.attachSelection(s)) return;
    if (s) {
      const h = activeHlId && selectedHlId === activeHlId ? highlights.find(h => h.id === activeHlId) : null;
      // Recoloring/focus restoration keeps the same saved highlight selected;
      // its queued selectionchange must not open a second pending selection.
      if (h && h.ch === s.ch && h.start === s.start && h.end === s.end) return keep();
      const shown = x => pendingSel && pendingSel.ch === x.ch && pendingSel.start === x.start && pendingSel.end === x.end &&
          pendingSel.range?.startContainer.ownerDocument === doc;
      if (shown(s)) return keep();
      const rawText = s.text;
      // After the saved-highlight check, so a saved range is never widened.
      s = snapSelectionToWords(doc, s);
      if (shown(s)) return keep();
      pendingSel = s;
      pendingSel.rawText = rawText;
      pendingSel.color = lastHighlightColor;
      barMode = "sel";
      activeHlId = null;
      selectedHlId = null;
      const rect = s.range.getBoundingClientRect();
      showSelBar(rect, "sel");
    } else if (barMode === "sel" && pendingSel) {
      commitPendingSelection(doc);
    }
  }

  doc.addEventListener("selectionchange", () => {
    if (isPointerDown) return;
    if (!adjusting && !selBar.hidden && (pendingSel || activeHlId) && doc === curFrame()?.contentDocument) {
      const sel = doc.getSelection();
      if (sel && !sel.isCollapsed && !isBarPassage(sel.toString())) adjusting = true;
    }
    if (!adjusting) { triggerSelectionSettled(); return; }
    selBar.style.visibility = "hidden";
    clearTimeout(t);
    t = setTimeout(settleSelection, ADJUST_QUIET_MS);
  });
  // Chrome on Android fires contextmenu as a selection handle is let go.
  doc.addEventListener("contextmenu", () => {
    if (!adjusting || isPointerDown) return;
    clearTimeout(t);
    settleSelection();
  });

  doc.addEventListener("touchstart", () => { isTouchDown = true; }, { passive: true });
  doc.addEventListener("touchend", () => { isTouchDown = false; }, { passive: true });
  doc.addEventListener("touchcancel", () => { isTouchDown = false; }, { passive: true });

  function handleScroll() {
    if (selBar.hidden || doc !== curFrame()?.contentDocument) return;
    clearTimeout(t);
    let state = selBarScrollState;
    if (!state || state.doc !== doc) {
      cancelSelBarScroll();
      state = selBarScrollState = { doc, timer: null };
    }
    // Visibility keeps the selection/action context alive for Back, outside
    // taps and offscreen return; it also removes hidden controls from input.
    selBar.style.visibility = "hidden";
    clearTimeout(state.timer);
    function restoreAfterScroll() {
      if (selBarScrollState !== state) return;
      if (selBar.hidden || doc !== curFrame()?.contentDocument) { cancelSelBarScroll(); return; }
      if (isPointerDown || isTouchDown) {
        state.timer = setTimeout(restoreAfterScroll, SEL_BAR_SCROLL_QUIET_MS);
        return;
      }
      selBarScrollState = null;
      settleSelection();
      if (selBar.hidden || doc !== curFrame()?.contentDocument) return;
      const r = getSelBarAnchor(doc);
      if (r) positionSelBar(r, barMode);
    }
    state.timer = setTimeout(restoreAfterScroll, SEL_BAR_SCROLL_QUIET_MS);
  }
  doc.defaultView?.addEventListener("scroll", handleScroll, { passive: true });
  doc.addEventListener("scroll", handleScroll, { capture: true, passive: true });
  window.addEventListener("scroll", handleScroll, { passive: true });

  window.addEventListener("resize", () => {
    if (selBar.hidden || doc !== curFrame()?.contentDocument) return;
    const r = getSelBarAnchor(doc);
    if (r) positionSelBar(r, barMode);
  });
}

/* ---------- image full-screen viewer (Back closes, pinch to zoom) ---------- */

const imgViewerState = {
  scale: 1,
  tx: 0,
  ty: 0,
  reset: function () {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
  }
};

function openImageViewer(src) {
  if (!src) return;
  const v = document.getElementById("img-viewer");
  const img = document.getElementById("img-viewer-img");
  if (!v || !img) return;

  imgViewerState.reset();
  img.style.transition = "none";
  img.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
  img.__scale = 1;
  img.src = src;

  v.hidden = false;
  void v.offsetWidth;
  v.classList.add("open");
}

function closeImageViewer() {
  const v = document.getElementById("img-viewer");
  const img = document.getElementById("img-viewer-img");
  if (!v || v.hidden) return;

  v.classList.remove("open");
  imgViewerState.reset();
  if (img) {
    img.style.transition = "transform 0.2s ease, opacity 0.2s ease";
    img.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
  }
  setTimeout(() => {
    v.hidden = true;
    if (img) {
      img.src = "";
      img.style.transform = "";
      img.style.transition = "";
    }
  }, 230);
}

const imgViewerCloseBtn = document.getElementById("img-viewer-close");
if (imgViewerCloseBtn) {
  imgViewerCloseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeImageViewer();
  });
}

window.openImageViewer = openImageViewer;
window.closeImageViewer = closeImageViewer;
window.imgViewerState = imgViewerState;

/* pinch-zoom: bounded focal-point multi-touch zoom & pan;
 * zero black-screen pan; snap-back on release; double-tap toggle 1x/2.5x */
(function initImgZoom() {
  const v = document.getElementById("img-viewer");
  const img = document.getElementById("img-viewer-img");
  if (!v || !img) return;

  let mode = null; // 'pinch' | 'pan' | null
  let startDist = 1;
  let startScale = 1;
  let startTx = 0;
  let startTy = 0;
  let startFocalX = 0;
  let startFocalY = 0;
  let startTouchX = 0;
  let startTouchY = 0;
  let lastTouchTime = 0;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let lastTouchEndTime = 0;
  let hasMoved = false;

  function getBaseDimensions() {
    const vw = v.clientWidth || window.innerWidth || 1;
    const vh = v.clientHeight || window.innerHeight || 1;
    let w = img.offsetWidth;
    let h = img.offsetHeight;
    if (!w || !h) {
      const nw = img.naturalWidth || vw;
      const nh = img.naturalHeight || vh;
      const r = Math.min(vw / Math.max(1, nw), vh / Math.max(1, nh), 1);
      w = nw * r;
      h = nh * r;
    }
    return { baseW: w, baseH: h, vw, vh };
  }

  function getPanBounds(scale) {
    const { baseW, baseH, vw, vh } = getBaseDimensions();
    const curW = baseW * scale;
    const curH = baseH * scale;
    const maxTx = curW > vw ? (curW - vw) / 2 : 0;
    const maxTy = curH > vh ? (curH - vh) / 2 : 0;
    return { maxTx, maxTy, curW, curH, vw, vh };
  }

  function applyTransform(tx, ty, scale, animated) {
    if (animated) {
      img.style.transition = "transform 0.26s cubic-bezier(0.25, 1, 0.5, 1)";
    } else {
      img.style.transition = "none";
    }
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0px) scale(${scale})`;
    imgViewerState.scale = scale;
    imgViewerState.tx = tx;
    imgViewerState.ty = ty;
    img.__scale = scale;
  }

  function snapToBounds(animated = true) {
    let targetScale = Math.max(1, Math.min(5, imgViewerState.scale));
    if (imgViewerState.scale < 1.02) targetScale = 1;

    const { maxTx, maxTy } = getPanBounds(targetScale);
    let targetTx = targetScale === 1 ? 0 : Math.max(-maxTx, Math.min(maxTx, imgViewerState.tx));
    let targetTy = targetScale === 1 ? 0 : Math.max(-maxTy, Math.min(maxTy, imgViewerState.ty));

    applyTransform(targetTx, targetTy, targetScale, animated);
  }

  function applyResistance(val, min, max) {
    if (min >= max) {
      return val * 0.2;
    }
    if (val < min) {
      return min + (val - min) * 0.3;
    }
    if (val > max) {
      return max + (val - max) * 0.3;
    }
    return val;
  }

  v.addEventListener("touchstart", (e) => {
    if (v.hidden) return;
    hasMoved = false;

    if (e.touches.length === 2) {
      mode = "pinch";
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      startDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1;
      startScale = imgViewerState.scale || 1;
      startTx = imgViewerState.tx || 0;
      startTy = imgViewerState.ty || 0;

      const { vw, vh } = getBaseDimensions();
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      startFocalX = midX - vw / 2;
      startFocalY = midY - vh / 2;
      img.style.transition = "none";
    } else if (e.touches.length === 1) {
      const t0 = e.touches[0];
      startTouchX = t0.clientX;
      startTouchY = t0.clientY;
      startTx = imgViewerState.tx || 0;
      startTy = imgViewerState.ty || 0;
      mode = imgViewerState.scale > 1.01 ? "pan" : null;
      img.style.transition = "none";
    } else {
      mode = null;
    }
  }, { passive: false });

  v.addEventListener("touchmove", (e) => {
    if (v.hidden) return;
    hasMoved = true;

    if (mode === "pinch" && e.touches.length === 2) {
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const curDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1;
      const pinchFactor = curDist / startDist;
      let newScale = startScale * pinchFactor;

      if (newScale < 0.75) newScale = 0.75;
      if (newScale > 6.0) newScale = 6.0;

      const { vw, vh } = getBaseDimensions();
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const curFocalX = midX - vw / 2;
      const curFocalY = midY - vh / 2;

      const imgPtX = (startFocalX - startTx) / startScale;
      const imgPtY = (startFocalY - startTy) / startScale;
      let newTx = curFocalX - imgPtX * newScale;
      let newTy = curFocalY - imgPtY * newScale;

      if (newScale <= 1.0) {
        const factor = Math.max(0, newScale - 0.75) / 0.25;
        newTx = newTx * factor;
        newTy = newTy * factor;
      } else {
        const { maxTx, maxTy } = getPanBounds(newScale);
        newTx = applyResistance(newTx, -maxTx, maxTx);
        newTy = applyResistance(newTy, -maxTy, maxTy);
      }

      applyTransform(newTx, newTy, newScale, false);
    } else if (mode === "pan" && e.touches.length === 1) {
      e.preventDefault();
      const t0 = e.touches[0];
      const dx = t0.clientX - startTouchX;
      const dy = t0.clientY - startTouchY;
      const rawTx = startTx + dx;
      const rawTy = startTy + dy;

      const { maxTx, maxTy } = getPanBounds(imgViewerState.scale);
      const boundedTx = applyResistance(rawTx, -maxTx, maxTx);
      const boundedTy = applyResistance(rawTy, -maxTy, maxTy);

      applyTransform(boundedTx, boundedTy, imgViewerState.scale, false);
    }
  }, { passive: false });

  v.addEventListener("touchend", (e) => {
    if (v.hidden) return;

    if (e.touches.length === 1) {
      const t0 = e.touches[0];
      startTouchX = t0.clientX;
      startTouchY = t0.clientY;
      startTx = imgViewerState.tx || 0;
      startTy = imgViewerState.ty || 0;
      mode = imgViewerState.scale > 1.01 ? "pan" : null;
      return;
    }

    if (e.touches.length === 0) {
      const now = Date.now();
      lastTouchEndTime = now;
      const changed = e.changedTouches[0];
      const endX = changed ? changed.clientX : startTouchX;
      const endY = changed ? changed.clientY : startTouchY;
      const drift = Math.hypot(endX - startTouchX, endY - startTouchY);

      const isQuickTap = !hasMoved || drift < 15;
      if (isQuickTap && (now - lastTouchTime < 350) && Math.hypot(endX - lastTouchX, endY - lastTouchY) < 55) {
        lastTouchTime = 0;
        if (e.cancelable) e.preventDefault();
        if (imgViewerState.scale > 1.05) {
          applyTransform(0, 0, 1, true);
        } else {
          const targetScale = 2.5;
          const { vw, vh } = getBaseDimensions();
          const focalX = endX - vw / 2;
          const focalY = endY - vh / 2;
          const targetTx = -focalX * (targetScale - 1);
          const targetTy = -focalY * (targetScale - 1);
          const { maxTx, maxTy } = getPanBounds(targetScale);
          const clampedTx = Math.max(-maxTx, Math.min(maxTx, targetTx));
          const clampedTy = Math.max(-maxTy, Math.min(maxTy, targetTy));
          applyTransform(clampedTx, clampedTy, targetScale, true);
        }
      } else {
        if (isQuickTap) {
          lastTouchTime = now;
          lastTouchX = endX;
          lastTouchY = endY;
        }
        snapToBounds(true);
      }
      mode = null;
    }
  });

  v.addEventListener("touchcancel", () => {
    snapToBounds(true);
    mode = null;
  });

  v.addEventListener("click", (e) => {
    if (e.target === v && imgViewerState.scale <= 1.05) {
      closeImageViewer();
    }
  });

  // Desktop / mouse wheel & drag support
  let isMouseDown = false;
  let mouseStartX = 0;
  let mouseStartY = 0;
  let mouseTx0 = 0;
  let mouseTy0 = 0;

  v.addEventListener("wheel", (e) => {
    if (v.hidden) return;
    e.preventDefault();

    const { vw, vh } = getBaseDimensions();
    const curScale = imgViewerState.scale || 1;
    const delta = -e.deltaY;
    const zoomFactor = delta > 0 ? 1.18 : 0.85;
    let targetScale = Math.max(1, Math.min(5, curScale * zoomFactor));
    if (targetScale < 1.02) targetScale = 1;

    if (targetScale === 1) {
      applyTransform(0, 0, 1, true);
      return;
    }

    const mouseFocalX = e.clientX - vw / 2;
    const mouseFocalY = e.clientY - vh / 2;
    const imgPtX = (mouseFocalX - (imgViewerState.tx || 0)) / curScale;
    const imgPtY = (mouseFocalY - (imgViewerState.ty || 0)) / curScale;
    const newTx = mouseFocalX - imgPtX * targetScale;
    const newTy = mouseFocalY - imgPtY * targetScale;

    const { maxTx, maxTy } = getPanBounds(targetScale);
    const clampedTx = Math.max(-maxTx, Math.min(maxTx, newTx));
    const clampedTy = Math.max(-maxTy, Math.min(maxTy, newTy));

    applyTransform(clampedTx, clampedTy, targetScale, true);
  }, { passive: false });

  v.addEventListener("mousedown", (e) => {
    if (v.hidden || e.button !== 0) return;
    if (Date.now() - lastTouchEndTime < 600) return;
    if (e.target === imgViewerCloseBtn) return;
    isMouseDown = true;
    mouseStartX = e.clientX;
    mouseStartY = e.clientY;
    mouseTx0 = imgViewerState.tx || 0;
    mouseTy0 = imgViewerState.ty || 0;
    img.style.transition = "none";
  });

  window.addEventListener("mousemove", (e) => {
    if (!isMouseDown || v.hidden) return;
    if (imgViewerState.scale > 1.01) {
      const dx = e.clientX - mouseStartX;
      const dy = e.clientY - mouseStartY;
      const rawTx = mouseTx0 + dx;
      const rawTy = mouseTy0 + dy;
      const { maxTx, maxTy } = getPanBounds(imgViewerState.scale);
      const boundedTx = applyResistance(rawTx, -maxTx, maxTx);
      const boundedTy = applyResistance(rawTy, -maxTy, maxTy);
      applyTransform(boundedTx, boundedTy, imgViewerState.scale, false);
    }
  });

  window.addEventListener("mouseup", () => {
    if (!isMouseDown) return;
    isMouseDown = false;
    if (v.hidden) return;
    snapToBounds(true);
  });

  v.addEventListener("dblclick", (e) => {
    if (v.hidden) return;
    if (Date.now() - lastTouchEndTime < 600) return;
    if (imgViewerState.scale > 1.05) {
      applyTransform(0, 0, 1, true);
    } else {
      const targetScale = 2.5;
      const { vw, vh } = getBaseDimensions();
      const focalX = e.clientX - vw / 2;
      const focalY = e.clientY - vh / 2;
      const targetTx = -focalX * (targetScale - 1);
      const targetTy = -focalY * (targetScale - 1);
      const { maxTx, maxTy } = getPanBounds(targetScale);
      const clampedTx = Math.max(-maxTx, Math.min(maxTx, targetTx));
      const clampedTy = Math.max(-maxTy, Math.min(maxTy, targetTy));
      applyTransform(clampedTx, clampedTy, targetScale, true);
    }
  });

  window.addEventListener("resize", () => {
    if (!v.hidden && imgViewerState.scale > 1) {
      snapToBounds(false);
    }
  });
})();
/* snapshot of reading state for the native side (library progress badges).
 * Pure read: flushing goes through saveReadingPosition(), never the reverse,
 * so no call cycle can form. */
window.__readingState = function () {
  try { rsFinalize(); } catch (e) {}
  const w = curFrame().contentWindow;
  const max = Math.max(1, docH(w) - w.innerHeight);
  const state = {
    chapter: current,
    chapters: spine.length,
    frac: isPaged() ? pageOf(w)/Math.max(1,measurePages(w)-1) : Math.max(0, Math.min(1, w.scrollY / max)),
    title: (tocTitles[spine[current]] || "")
  };
  /* The whole-book share and minutes left, by the same word math as the
   * progress readout, and only once every chapter is counted: until then
   * the library keeps to the chapter it is in rather than guess. */
  try {
    if (wordCounts && totalWords > 0 && cacheComplete("counts") && current >= 0) {
      let before = 0;
      for (let i = 0; i < current; i++) before += wordCounts[i] || 0;
      const local = Math.max(0, Math.min(1, Number(state.frac) || 0));
      const read = before + (wordCounts[current] || 0) * local;
      state.percent = Math.max(0, Math.min(1, read / totalWords));
      state.minutesLeft = Math.max(1, Math.round((totalWords - read) / readingSpeed.wpm));
    }
  } catch (e) {}
  return state;
};
/* ---------- navigation history stack ---------- */
let navBackStack = [];
const MAX_NAV_STACK = 50;

function captureCurrentPosition() {
  if (current < 0) return null;
  const frame = curFrame();
  const doc = frame?.contentDocument;
  const win = frame?.contentWindow;
  if (!doc?.body) return null;

  const anchor = (typeof ReadingLayout !== "undefined" && ReadingLayout.capture)
    ? ReadingLayout.capture(doc)
    : null;
  const y = win ? win.scrollY : 0;
  const page = (typeof ReadingLayout !== "undefined" && typeof pageOf === "function" && win)
    ? pageOf(win)
    : 0;

  return {
    ch: current,
    anchor: anchor,
    y: y,
    page: page,
    timestamp: Date.now()
  };
}

function pushNavStack() {
  try {
    const pos = captureCurrentPosition();
    if (!pos) return;
    const top = navBackStack[navBackStack.length - 1];
    if (top && top.ch === pos.ch) {
      if (typeof isPaged === "function" && isPaged()) {
        if (top.page != null && pos.page != null && top.page === pos.page) return;
      } else if (top.anchor && pos.anchor) {
        if (Math.abs(top.anchor.offset - pos.anchor.offset) < 20) return;
      } else {
        if (top.y != null && pos.y != null && Math.abs(top.y - pos.y) < 30) return;
      }
    }
    navBackStack.push(pos);
    if (navBackStack.length > MAX_NAV_STACK) {
      navBackStack.shift();
    }
  } catch (e) {
    console.warn("pushNavStack failed:", e);
  }
}

function restoreNavPosition(entry) {
  if (!entry || entry.ch == null || entry.ch < 0 || entry.ch >= spine.length) return false;
  if (entry.ch === current) {
    const doc = curFrame().contentDocument;
    const win = curFrame().contentWindow;
    let restored = false;
    if (entry.anchor && typeof ReadingLayout !== "undefined" && ReadingLayout.restore) {
      restored = ReadingLayout.restore(doc, entry.anchor);
    }
    if (!restored) {
      if (typeof isPaged === "function" && isPaged() && entry.page != null && typeof showPage === "function") {
        showPage(win, entry.page, true);
      } else if (entry.y != null) {
        win.scrollTo(0, entry.y);
      }
    }
    updateGlobalProgress();
    syncBookmarkState();
  } else {
    pendingBookmark = { y: entry.y, anchor: entry.anchor, page: entry.page };
    loadChapter(entry.ch);
  }
  return true;
}

function popNavStack() {
  if (!navBackStack || navBackStack.length === 0) return false;
  const prev = navBackStack.pop();
  return restoreNavPosition(prev);
}

window.__pushNavStack = pushNavStack;
window.__popNavStack = popNavStack;
window.__getNavStack = () => navBackStack;

function closeAnyOverlay() {
  const chain = [
    () => window.PensieveAnnotations?.close() || false,
    () => window.PensieveAnnotations?.cancelAttach() || false,
    () => { const v = document.getElementById("img-viewer"); if (v && !v.hidden) { closeImageViewer(); return true; } return false; },
    () => { const s = document.getElementById("fs-stage"); if (fsReturn || (s && !s.hidden)) { closeWidgetFullscreen(); return true; } return false; },
    () => { const n = document.getElementById("note-overlay"); if (n && !n.hidden) { closeNoteEditor(false); return true; } return false; },
    () => { const d = document.getElementById("dict-overlay"); if (d && !d.hidden) { hideDefinition(); return true; } return false; },
    () => { const f = document.getElementById("footnote-overlay"); if (f && !f.hidden) { hideFootnote(); return true; } return false; },
    () => { const so = document.getElementById("search-overlay"); if (so && !so.hidden) { typeof cancelSearch === "function" && cancelSearch(); so.hidden = true; searchInput?.blur(); try { NATIVE?.hideKeyboard?.(); } catch (_) {} return true; } return false; },
    () => { if (typeof aaPanel !== "undefined" && aaPanel && !aaPanel.hidden) { aaPanel.hidden = true; return true; } return false; },
    () => { if (typeof overflowMenu !== "undefined" && overflowMenu && !overflowMenu.hidden) { overflowMenu.hidden = true; return true; } return false; },
    () => { if (isDrawerOpen()) { closeDrawer(); return true; } return false; },
    () => { if (typeof selBar !== "undefined" && selBar && !selBar.hidden) { finalizeSelection('commit'); return true; } return false; }
  ];
  for (const step of chain) if (step()) return true;
  return false;
}

/* Back closes the TOPMOST overlay first; if no overlay was open,
 * pops the jump history backstack (review jump navigation);
 * returns true if back was handled, false when ready to exit reader. */
window.__closeTopOverlay = function () {
  if (closeAnyOverlay()) return true;
  return popNavStack();
};

window.__handleBack = function () {
  if (closeAnyOverlay()) return true;
  return popNavStack();
};

/* ---------- global book progress ---------- */

/* ---------- measured reading speed ----------
 * Bursts of continuous reading (progress while engaged) become WPM
 * samples; an EMA blends them into a personal speed that replaces the
 * 230 wpm guess in the "~N min left" estimate. Global across books —
 * reading speed is a reader trait, not a book trait. */
const RS_KEY = "hp:reading-speed";
let readingSpeed = (() => {
  try {
    const o = JSON.parse(localStorage.getItem(RS_KEY) || "null");
    if (o && o.wpm >= 150 && o.wpm <= 1200) return o;
  } catch (e) {}
  return { wpm: 230, samples: 0 };
})();
let rsBurstWords = 0, rsBurstMs = 0, rsLastWords = null, rsLastT = 0;
const RS_IDLE_MS = 90000;       // gap that ends a burst (user paused)
const RS_MIN_MS = 8000;         // shorter bursts are noise (page peeks)
const RS_MIN_WORDS = 15;
const RS_MAX_WPM = 1200;        // faster = flipping, not reading

function rsTrack(wordsRead, now) {
  if (rsLastT) {
    const dt = now - rsLastT;
    if (dt > RS_IDLE_MS) { rsFinalize(); }        // idle closed the burst
    else rsBurstMs += dt;
  }
  if (rsLastWords != null && wordsRead > rsLastWords)
    rsBurstWords += wordsRead - rsLastWords;      // forward progress only
  rsLastWords = wordsRead; rsLastT = now;
}
function rsFinalize() {
  /* charge the time spent reading the CURRENT page (no scroll event fires
   * while a page is being read — without this, every burst loses its
   * final stretch and fast readers get absurd rejected samples) */
  if (rsLastT) {
    const pending = Date.now() - rsLastT;
    if (pending > 0 && pending <= RS_IDLE_MS) rsBurstMs += pending;
    rsLastT = 0;
  }
  if (rsBurstMs >= RS_MIN_MS && rsBurstWords >= RS_MIN_WORDS) {
    const sample = rsBurstWords / (rsBurstMs / 60000);
    if (sample <= RS_MAX_WPM) {
      // EMA; longer bursts carry more weight, capped for responsiveness
      const alpha = Math.min(0.5, Math.max(0.15, (rsBurstMs / 60000) / 10));
      readingSpeed.wpm = Math.round(readingSpeed.wpm * (1 - alpha) + sample * alpha);
      readingSpeed.samples++;
      try { localStorage.setItem(RS_KEY, JSON.stringify(readingSpeed)); } catch (e) {}
    }
  }
  rsBurstWords = 0; rsBurstMs = 0;
}
window.__rs = {                  // diagnostics + native-side access
  wpm: () => readingSpeed.wpm,
  flush: () => rsFinalize(),
  samples: () => readingSpeed.samples,
  feed: (wpm) => {               // manual calibration (also used by tests)
    readingSpeed.wpm = Math.max(150, Math.min(1200, Math.round(wpm)));
    readingSpeed.samples++;
    try { localStorage.setItem(RS_KEY, JSON.stringify(readingSpeed)); } catch (e) {}
  },
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) rsFinalize();
});
const WORDS_PER_PAGE = 280;      // "print edition" page estimate (Lithium-style N/M)
let sourcePages = null;
const chapterTextCache = new Map();
let wordCounts = null;           // words per spine item (loaded/built async)
let totalWords = 0;

const WORD_CACHE_VERSION = 2; // bump on any counting change: old stores recompute once
function spineFingerprint() {
  try { return spine.join("\n"); } catch (_) { return ""; }
}

function loadWordCache() {
  // Adopts only stores computed for THIS content revision by THIS counting
  // algorithm for THIS exact spine. Anything else — legacy unversioned
  // formats, other algorithm versions, changed books, or a new content
  // revision under identical filenames — recomputes from scratch instead of
  // trusting stale numbers. One migration: legacy stores predate revisions,
  // so a revision-less store with a matching spine is adopted once (existing
  // books keep their counts) and stamped with the revision IMMEDIATELY —
  // complete caches skip both phases, so no later save would ever stamp
  // them. Annotations and reading positions live under separate keys and
  // are never touched here. Entries may be null (= incomplete): those
  // phases run for the missing indices only.
  try {
    const c = JSON.parse(localStorage.getItem(K("word-counts")) || "null");
    if (!c || typeof c !== "object" || Array.isArray(c)) return;
    if (c.v !== WORD_CACHE_VERSION) return;
    const legacy = typeof c.rev !== "string";
    if (!legacy && c.rev !== BOOK_REV) return; // content changed
    if (typeof c.spine !== "string" || c.spine !== spineFingerprint()) return;
    const take = (arr) => Array.isArray(arr) && arr.length === spine.length &&
      arr.every(n => n === null || typeof n === "number") ? arr.slice() : null;
    const pages = take(c.pages);
    if (pages) sourcePages = pages;
    const counts = take(c.counts);
    if (counts) {
      wordCounts = counts;
      totalWords = counts.reduce((a, b) => a + (typeof b === "number" ? b : 0), 0);
    }
    if (legacy && (pages || counts)) saveWordCache(); // stamp the migration now
  } catch (e) {}
}
function saveWordCache() {
  try { localStorage.setItem(K("word-counts"), JSON.stringify({ v: WORD_CACHE_VERSION, rev: BOOK_REV, spine: spineFingerprint(), counts: wordCounts, pages: sourcePages })); } catch (_) {}
}
function cacheComplete(kind) {
  const arr = kind === "pages" ? sourcePages : wordCounts;
  return Array.isArray(arr) && arr.length === spine.length && arr.every(n => typeof n === "number");
}

/* count words of every chapter once per book (cached in localStorage).
 * Two phases, both yielding to reading: fast parallel page estimates, then
 * idle word counts. Saved results are reused (missing indices only) and
 * versioned against the book + algorithm, so reopening a finished book
 * computes nothing. Failures stay null (incomplete, retried later) and are
 * never recorded as real zeros. */
let __wordCountRunning = false;
/* Text cache is a genuine least-recently-used map: retention governed by
 * characters held against a budget (~1MB for real books against a 32M
 * safety net, per on-phone measurement), never by chapter counts or
 * per-book cutoffs. The budget counts retained characters — roughly ~2
 * bytes each in memory — not a precise measurement of JS heap usage.
 * A Map preserves insertion order, so iteration order IS recency order:
 * every read and every insert deletes + reinserts to mark most-recent,
 * and eviction drops from the front (oldest) first. */
let TEXT_CACHE_BUDGET = 32 * 1024 * 1024; // chars (see above: approximate)
let textCacheChars = 0;
function readChapterText(href) {
  // The one LRU read path: a hit is reinserted as most-recently-used.
  try {
    if (!chapterTextCache.has(href)) return null;
    const t = chapterTextCache.get(href);
    chapterTextCache.delete(href);
    chapterTextCache.set(href, t);
    return (typeof t === "string") ? t : null;
  } catch (_) { return null; }
}
function noteCacheEvict() {
  try {
    while (textCacheChars > TEXT_CACHE_BUDGET && chapterTextCache.size > 1) {
      const oldest = chapterTextCache.keys().next().value;
      const t = chapterTextCache.get(oldest);
      textCacheChars -= (typeof t === "string" ? t.length : 0);
      chapterTextCache.delete(oldest);
    }
  } catch (_) {}
}
function cacheChapterText(href, text) {
  // The one LRU write path: subtract-then-replace keeps accounting exact
  // when a key is rewritten, and the delete + reinsert moves a replacement
  // to most-recent (a bare Map.set would keep the OLD position). An entry
  // bigger than the whole budget stays usable by the caller but is NOT
  // retained — keeping it would silently exceed the entire budget and
  // evict everything else behind it.
  if (typeof text !== "string" || text.length > TEXT_CACHE_BUDGET) return text;
  try {
    const prev = chapterTextCache.get(href);
    if (typeof prev === "string") textCacheChars -= prev.length;
    chapterTextCache.delete(href);
    chapterTextCache.set(href, text);
    textCacheChars += text.length;
    noteCacheEvict();
  } catch (_) {
    try { chapterTextCache.set(href, text); } catch (_) {}
  }
  return text;
}
window.__textCacheStats = function () {
  return { entries: chapterTextCache.size, chars: textCacheChars, budget: TEXT_CACHE_BUDGET };
};
/* One idle yield. Shared by every background walk so input always runs. */
function idleYield() {
  return new Promise(r => {
    if (window.requestIdleCallback) window.requestIdleCallback(() => r(), { timeout: 500 });
    else setTimeout(r, 80);
  });
}
function backgroundBlocked() {
  if (activeNavigation || document.hidden) return true;
  try { if (typeof selBar !== "undefined" && selBar && !selBar.hidden) return true; } catch (_) {}
  return false;
}
/* Active scrolling counts as interaction too: background work pauses while
 * the reader's finger is moving, not just during chapter turns. One cheap
 * timestamp write on the scroll hot path; readers check its age. */
let lastScrollEventT = 0;
function scrollActive() {
  try { return Date.now() - lastScrollEventT < 600; } catch (_) { return false; }
}
/* Bounded raw-text handoff between phases: phase 1 keeps what fits so
 * phase 2 usually never refetches. Capped small — local files refetch in
 * milliseconds, so overflow just refetches instead of retaining markup. */
const phaseHandoff = new Map();
let phaseHandoffChars = 0;
const HANDOFF_BUDGET = 8 * 1024 * 1024;
function handoffRaw(href, txt) {
  try {
    if (phaseHandoff.has(href)) return;
    if (phaseHandoffChars + txt.length > HANDOFF_BUDGET) return;
    phaseHandoff.set(href, txt);
    phaseHandoffChars += txt.length;
  } catch (_) {}
}
function takeHandoff(href) {
  const t = phaseHandoff.get(href);
  if (typeof t === "string") {
    phaseHandoff.delete(href);
    phaseHandoffChars -= t.length;
    return t;
  }
  return null;
}
/* Time-budgeted cooperative yield for background walks. Awaiting an
 * already-satisfied waitReadable() is only a microtask — input never
 * runs. So synchronous bursts (parse + node collect + count) are
 * budgeted: once BG_BURST_MS accrues without a genuine yield, pay for
 * one idle yield, then RECHECK interaction state (a finger may have
 * moved during the yield) before continuing. The budget resets at every
 * genuine yield: waitReadable sleeps, fetch awaits, slice idle yields.
 * Measured on-phone (HP, real device): parse 1–6ms, textNodes collect
 * 0.1–1.8ms per chapter — each small alone, but consecutive handoff-hit
 * chapters stack past a frame without this. The collect stays a single
 * call at that cost; consumption stays sliced at 256KB. No worker. */
let __bgWorkT = 0;
let __bgYieldCount = 0;
const BG_BURST_MS = 10;
function __bgNow() {
  try { return performance.now(); } catch (_) { return Date.now(); }
}
async function bgYield() {
  if (__bgNow() - __bgWorkT < BG_BURST_MS) return;
  await idleYield();       // genuine yield — input events run here
  __bgYieldCount++;
  __bgWorkT = __bgNow();
  await waitReadable();    // recheck after the yield, never resume blind
}
window.__bgYieldCount = () => __bgYieldCount;
/* Wait until background work is allowed again: no navigation, no active
 * scrolling/dragging, no selection UI, page visible. */
async function waitReadable() {
  for (;;) {
    if (!backgroundBlocked() && !scrollActive()) return;
    __bgWorkT = __bgNow(); // sleeping 300ms runs the event loop — budget resets
    await new Promise(r => setTimeout(r, 300));
  }
}
async function buildWordCounts() {
  if (!BOOK || __wordCountRunning) return;
  __wordCountRunning = true;
  try {
    await new Promise(r => setTimeout(r, 800));
    __bgWorkT = __bgNow(); // the startup sleep ran the event loop — budget starts here
    // Phase 1 (fast): page estimates for chapters missing them only.
    // Completed estimates persist in batches (and at phase completion), so
    // an interrupted run resumes at the missing entries instead of starting
    // over. Failures stay null (incomplete) — never recorded as one page.
    if (!cacheComplete("pages")) {
      const pages = Array.isArray(sourcePages) && sourcePages.length === spine.length
        ? sourcePages.slice() : new Array(spine.length).fill(null);
      const queue = [];
      for (let i = 0; i < spine.length; i++) {
        if (typeof pages[i] !== "number") queue.push(i);
      }
      // One persistence mechanism for all four workers: the shared array is
      // snapshotted (never a stale copy) exactly when a batch boundary is
      // crossed — slice + publish + save hold no awaits between them, so no
      // interleaving can wedge older nulls over newer results.
      const PHASE1_BATCH = 5;
      let phase1Done = 0, phase1SavedBatches = 0;
      const maybeSavePhase1 = () => {
        if (Math.floor(phase1Done / PHASE1_BATCH) <= phase1SavedBatches) return;
        phase1SavedBatches = Math.floor(phase1Done / PHASE1_BATCH);
        sourcePages = pages.slice(); // publish the shared partial (UI stays provisional)
        saveWordCache();
      };
      const runOne = async () => {
        while (queue.length) {
          await waitReadable();
          const i = queue.shift();
          if (i == null) return;
          let txt = null;
          try {
            const res = await fetch(ROOT + spine[i]);
            if (!res || !res.ok) continue; // failed request: stays null, work kept
            txt = await res.text(); // body-read failure: same — per-chapter, never aborts siblings
          } catch (_) { continue; } // incomplete: retried on a later launch
          if (txt == null) continue;
          await waitReadable(); // recheck AFTER the fetch, before processing
          handoffRaw(spine[i], txt);
          try {
            pages[i] = fixedItems.has(spine[i]) ? 1 : Math.max(1, Math.ceil(txt.replace(/<[^>]*>/g, "").length / 1800));
          } catch (_) { pages[i] = null; }
          phase1Done++;
          maybeSavePhase1();
        }
      };
      await Promise.all([runOne(), runOne(), runOne(), runOne()]);
      sourcePages = pages;
      saveWordCache(); // phase completion (covers the tail under a full batch)
      try { updateGlobalProgress(); } catch (_) {}
    }
    // Phase 2 (slow, idle): word counts for chapters missing them only.
    // Same chapter text as phase 1 via the handoff when it fits; otherwise
    // refetched (local, milliseconds). Budgeted bgYield() yields across
    // chapters even with zero fetch awaits; sliced walks yield inside
    // giant chapters and recheck interaction state after every yield;
    // failures stay null and retry later.
    if (!cacheComplete("counts")) {
      const counts = Array.isArray(wordCounts) && wordCounts.length === spine.length
        ? wordCounts.slice() : new Array(spine.length).fill(null);
      const queue = [];
      for (let idx = 0; idx < spine.length; idx++) {
        if (typeof counts[idx] !== "number") queue.push(idx);
      }
      let saved = 0;
      while (queue.length) {
        await waitReadable();
        // Genuine time-budgeted yield ACROSS chapters: with handoff text
        // there is no fetch await, so consecutive small chapters would
        // otherwise process back-to-back with only microtask gaps and
        // starve input. Yields (then rechecks) once BG_BURST_MS accrues.
        await bgYield();
        const idx = queue.shift();
        if (idx == null) break;
        const href = spine[idx];
        let txt = takeHandoff(href);
        if (txt == null) {
          try {
            const res = await fetch(ROOT + href);
            if (!res || !res.ok) continue; // failed request: stays null, work kept
            txt = await res.text(); // body-read failure: same — per-chapter, never aborts the run
          } catch (_) { continue; } // incomplete: retried on a later launch
          if (txt == null) continue;
          __bgWorkT = __bgNow(); // the fetch awaited the event loop — budget resets
          await waitReadable(); // recheck AFTER the fetch, before parsing
        }
        let d = null;
        try {
          d = parseDocument(txt, getManifestMediaType(href) || "application/xhtml+xml");
        } catch (_) { d = null; }
        if (!d?.body) continue; // incomplete: retried on a later launch
        // Batched walk: slice node texts (~256KB), yield between slices so
        // input events run even inside a giant chapter. Word counting folds
        // into the same slices (trailing partial words carried over), so no
        // second full-text pass is needed. (parseDocument itself stays one
        // atomic call — it cannot be split; measured separately on-phone.)
        const nodes = ReadingLayout.textNodes(d);
        const parts = [];
        let words = 0, carry = "", sliceChars = 0, sliceParts = [];
        const flushSlice = () => {
          if (!sliceParts.length && !carry) return;
          const text = carry + sliceParts.join("");
          carry = "";
          let core = text;
          if (sliceParts.incomplete) {
            const tail = text.match(/\S+$/);
            if (tail && !/\s$/.test(text)) { carry = tail[0]; core = text.slice(0, -carry.length); }
          }
          const w = core.match(/\S+/g);
          if (w) words += w.length;
          if (core) parts.push(core);
          sliceParts = [];
          sliceChars = 0;
        };
        for (let n = 0; n < nodes.length; n++) {
          const t = nodes[n].textContent;
          sliceParts.push(t);
          sliceChars += t.length;
          if (sliceChars >= 262144) {
            sliceParts.incomplete = n < nodes.length - 1;
            flushSlice();
            await idleYield();     // genuine yield inside giant chapters
            __bgWorkT = __bgNow(); // the event loop ran — burst budget resets
            await waitReadable();  // recheck AFTER the yield: input may have
                                   // started mid-yield; never resume blind
          }
        }
        sliceParts.incomplete = false;
        flushSlice();
        const full = parts.join("") + carry;
        if (full) cacheChapterText(href, full);
        counts[idx] = words + (carry ? 1 : 0);
        if (++saved % 5 === 0) {
          wordCounts = counts.slice();
          totalWords = counts.reduce((a, b) => a + (typeof b === "number" ? b : 0), 0);
          saveWordCache();
        }
      }
      wordCounts = counts;
      totalWords = counts.reduce((a, b) => a + (typeof b === "number" ? b : 0), 0);
      saveWordCache();
      try { updateGlobalProgress(); } catch (_) {}
    }
  } catch (e) { console.error("word count failed", e); }
  finally { __wordCountRunning = false; }
}

function updateGlobalProgress(localFrac) {
  const w = curFrame().contentWindow;
  if (!w?.document?.documentElement || !w.document.body || current < 0) return;
  const local = (typeof localFrac === "number" && isFinite(localFrac))
    ? Math.max(0, Math.min(1, localFrac))
    : (isPaged()
        ? Math.min(1, Math.abs(w.scrollX) / Math.max(1, (measurePages(w)-1)*w.innerWidth))
        : (docH(w) > w.innerHeight ? Math.min(1, w.scrollY / Math.max(1, docH(w) - w.innerHeight)) : 0));
  let pct, left, wordsRead;
  // Exact word math only when EVERY chapter is known. Partial counts sum
  // the known and silently zero the unknown — progress would overstate and
  // time-left understate — so partial falls back to the provisional
  // per-chapter estimate, same as before counting finishes.
  if (wordCounts && totalWords > 0 && cacheComplete("counts")) {
    let before = 0;
    for (let i = 0; i < current; i++) before += wordCounts[i] || 0;
    wordsRead = before + (wordCounts[current] || 0) * local;
    rsTrack(Math.round(wordsRead), Date.now());
    pct = wordsRead / totalWords;
    left = Math.max(1, Math.round((totalWords - wordsRead) / readingSpeed.wpm));
  } else {
    const pct0 = (current + local) / spine.length;
    wordsRead = pct0 * 80000;
    pct = pct0;
    left = Math.max(1, Math.round(spine.length * (1 - pct) * 1.8));
  }
  const localPct = pct;
  const pagesDone = cacheComplete("pages");
  if (!pagesDone) {
    // The scrub track allocates equal shares until pages complete, so the
    // displayed thumb must show that same allocation — never word-weighted —
    // or preview, commit and display disagree (halfway through a word-heavy
    // chapter would show ~45% on a 25% allocation). Word statistics above
    // stay word-based; only the displayed fraction is provisional.
    pct = (current + local) / spine.length;
  }
  // Page numbers only when EVERY chapter is known: summing with nulls as
  // zero prints shifting totals and steals the unknown chapters' share.
  // Until complete the label stays '…' (the provisional indicator) and the
  // scrubber allocates per-chapter below.
  const total = pagesDone ? sourcePages.reduce((a,b) => a+b,0) : null;
  const beforePage = pagesDone ? sourcePages.slice(0,current).reduce((a,b) => a+b,0) : 0;
  const pageNumber = beforePage + Math.round(Math.max(0,(sourcePages?.[current] || 1)-1)*local) + 1;
  pageEl.textContent = total ? `${pageNumber}/${total}` : '…';
  if (total) pct = (pageNumber-1)/Math.max(1,total-1);
  const line = document.getElementById("progress-line");
  if (line && !line.dataset.scrubbing) paintScrub(pct);
  const sl = document.getElementById("section-label");
  if (sl) sl.textContent = tocTitles[spine[current]] || "";
  if (line) line.setAttribute("aria-valuenow",String(Math.round(pct*100)));
}

/* scrubbing the progress thumb jumps anywhere in the book.
 * Review P0-2 fix: thumb+fill track the finger LIVE, the chapter jump is
 * debounced to fire once on release (no load-thrash), and a tooltip shows
 * the target chapter while scrubbing. */
/* scrubber geometry: track inset 12px per side; fill stops at the thumb's
 * leading edge so the line never runs into the circle (user report). */
const SCRUB_INSET = 12, SCRUB_THUMB_R = 6;
function paintScrub(frac) {
  const line = document.getElementById("progress-line");
  const fill = document.getElementById("progress");
  const thumb = document.getElementById("progress-thumb");
  if (!line || !fill || !thumb) return;
  const w = Math.max(1, line.clientWidth - SCRUB_INSET * 2);
  const x = SCRUB_INSET + frac * w;
  fill.style.width = Math.max(0, x - SCRUB_INSET - SCRUB_THUMB_R) + "px";
  thumb.style.left = x + "px";
}
(function initScrubber() {
  const line = document.getElementById("progress-line");
  if (!line) return;
  const fill = document.getElementById("progress");
  const thumb = document.getElementById("progress-thumb");
  let activeFrac = null, jumpTimer = null;

  function fracFor(clientX) {
    const r = line.getBoundingClientRect();
    const inset = 12, span = Math.max(1, r.width - inset * 2);
    return Math.max(0, Math.min(1, (clientX - r.left - inset) / span));
  }
  function paint(frac) { paintScrub(frac); }
  /* Provisional equal-chapter allocation (page totals still incomplete):
   * the track divides into equal shares; the position inside the chapter
   * is the fractional part of the scaled fraction — NOT the whole-book
   * fraction (25% of 10 chapters lands HALFWAY through chapter 3, not a
   * quarter through). 100% reaches the last chapter's end. Preview,
   * commit and the provisional progress display all share this, so the
   * round trip is exact: (chapter + local) / count === frac. */
  function provisionalAlloc(frac, count) {
    const scaled = Math.max(0, Math.min(1, frac)) * count;
    const chapter = Math.min(count - 1, Math.floor(scaled));
    return { chapter, local: scaled - chapter };
  }
  function chapterFor(frac) {
    // Unknown chapters get zero width in a partial sum and vanish from the
    // track — so until every chapter is known, allocate per-chapter.
    if (!cacheComplete("pages"))
      return provisionalAlloc(frac, spine.length).chapter;
    let acc = 0;
    const targetWord = frac * (sourcePages.reduce((a,b)=>a+b,0)-1);
    for (let i = 0; i < spine.length; i++) {
      acc += sourcePages[i] || 0;
      if (acc > targetWord) return i;
    }
    return spine.length - 1;
  }
  function scrubTo(clientX) {
    activeFrac = fracFor(clientX);
    paint(activeFrac);
    const i = chapterFor(activeFrac);
    hint((tocTitles[spine[i]] || ("Chapter " + (i + 1))));
    clearTimeout(jumpTimer);
  }
  function commit() {
    if (activeFrac == null) return;
    const frac = activeFrac;
    activeFrac = null;
    clearTimeout(jumpTimer);
    const pagesDone = cacheComplete("pages");
    const i = pagesDone ? chapterFor(frac) : provisionalAlloc(frac, spine.length).chapter;
    const total = pagesDone ? sourcePages.reduce((a,b)=>a+b,0) : spine.length;
    const before = pagesDone ? sourcePages.slice(0,i).reduce((a,b)=>a+b,0) : 0;
    const local = pagesDone
      ? Math.max(0,Math.min(1,(frac*(total-1)-before)/Math.max(1,sourcePages[i]-1)))
      : provisionalAlloc(frac, spine.length).local;
    if (i !== current) {
      typeof pushNavStack === "function" && pushNavStack();
      pendingScrubFrac = local;
      loadChapter(i);
    } else {
      typeof pushNavStack === "function" && pushNavStack();
      const w = curFrame().contentWindow;
      if (isPaged()) showPage(w, Math.round(local*(measurePages(w)-1)),true);
      else w.scrollTo(0, local * Math.max(1, docH(w) - w.innerHeight));
    }
  }
  // Diagnostics probes for the scrub allocation (used by tests).
  window.__chapterForFrac = chapterFor;
  window.__provisionalAlloc = provisionalAlloc;
  line.addEventListener("touchstart", (e) => {
    e.preventDefault();
    line.dataset.scrubbing = "1";
    scrubTo(e.touches[0].clientX);
  });  line.addEventListener("touchmove", (e) => {
    if (line.dataset.scrubbing) { e.preventDefault(); scrubTo(e.touches[0].clientX); }
  });
  line.addEventListener("touchend", () => {
    delete line.dataset.scrubbing;
    commit();
    showToolbar();          // re-arm normal auto-hide after release
  });
  line.addEventListener("mousedown", (e) => { scrubTo(e.clientX); });
  window.addEventListener("mouseup", () => { if (activeFrac != null) commit(); });
})();

/* ---------- search (native file scan via bridge) ---------- */

const searchOverlay = document.getElementById("search-overlay");
const searchInput = document.getElementById("search-input");
const searchResults = document.getElementById("search-results");
const searchCard = document.getElementById("search-card");
const searchCount = document.getElementById("search-count");
const searchBookTitle = document.getElementById("search-book-title");

const searchClear = document.getElementById("search-clear");
const searchClose = document.getElementById("search-close");
let searchGeneration = 0;
let __searchScanYields = 0; // budget yields fired while scanning (matches or not)
window.__searchScanYields = () => __searchScanYields;
function cancelSearch() {
  searchGeneration++;
  if (searchCount) searchCount.textContent = "";
  if (searchResults && (searchResults.textContent.trim() === "Searching…" || searchResults.textContent.trim() === "Searching...")) {
    searchResults.textContent = "";
  }
}
window.cancelSearch = cancelSearch;

function getSearchHistory() {
  try {
    const raw = localStorage.getItem(K("search_history"));
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveSearchHistory(history) {
  try {
    localStorage.setItem(K("search_history"), JSON.stringify(history.slice(0, 15)));
  } catch (e) {}
}

function recordSearchHistory(q) {
  const term = (q || "").trim();
  if (!term) return;
  let history = getSearchHistory();
  history = [term, ...history.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, 15);
  saveSearchHistory(history);
}

function renderSearchHistory() {
  searchResults.replaceChildren();
  const history = getSearchHistory();
  if (!history || history.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Enter a word or phrase to search this book.";
    searchResults.append(empty);
    return;
  }

  const container = document.createElement("div");
  container.className = "search-history-container";

  const header = document.createElement("div");
  header.className = "search-history-header";

  const title = document.createElement("span");
  title.className = "search-history-title";
  title.textContent = "Recent Searches";

  const clearAllBtn = document.createElement("button");
  clearAllBtn.type = "button";
  clearAllBtn.id = "btn-clear-history";
  clearAllBtn.className = "search-history-clear-all";
  clearAllBtn.textContent = "Clear all";
  clearAllBtn.addEventListener("click", () => {
    saveSearchHistory([]);
    renderSearchHistory();
  });

  header.append(title, clearAllBtn);
  container.append(header);

  const list = document.createElement("ul");
  list.className = "search-history-list";

  history.forEach(term => {
    const li = document.createElement("li");
    li.className = "search-history-item";

    const itemBtn = document.createElement("button");
    itemBtn.type = "button";
    itemBtn.className = "history-item-btn";
    itemBtn.innerHTML = `
      <svg class="history-clock-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <polyline points="12 6 12 12 16 14"></polyline>
      </svg>
      <span class="history-item-text"></span>
    `;
    itemBtn.querySelector(".history-item-text").textContent = term;
    itemBtn.addEventListener("click", () => {
      searchInput.value = term;
      searchClear.hidden = false;
      runSearch();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "history-item-delete";
    deleteBtn.setAttribute("aria-label", `Delete "${term}" from history`);
    deleteBtn.setAttribute("title", "Remove");
    deleteBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const currentHist = getSearchHistory();
      const updated = currentHist.filter(t => t.toLowerCase() !== term.toLowerCase());
      saveSearchHistory(updated);
      renderSearchHistory();
    });

    li.append(itemBtn, deleteBtn);
    list.append(li);
  });

  container.append(list);
  searchResults.append(container);
}

window.__getSearchHistory = getSearchHistory;
window.__renderSearchHistory = renderSearchHistory;
window.__recordSearchHistory = recordSearchHistory;

if (searchClose) {
  searchClose.addEventListener("click", () => {
    cancelSearch();
    searchInput.blur();
    try { NATIVE?.hideKeyboard?.(); } catch (_) {}
    searchOverlay.hidden = true;
  });
}

searchInput.addEventListener("input", () => {
  searchClear.hidden = !searchInput.value;
  if (!searchInput.value.trim()) {
    cancelSearch();
    if (searchCount) searchCount.textContent = "";
    renderSearchHistory();
  }
});
searchClear.addEventListener("click", () => {
  cancelSearch();
  searchInput.value = "";
  searchClear.hidden = true;
  if (searchCount) searchCount.textContent = "";
  renderSearchHistory();
  searchInput.focus();
});
document.getElementById("btn-search").addEventListener("click", () => {
  searchOverlay.hidden = false;
  if (searchBookTitle) searchBookTitle.textContent = BOOK_TITLE || document.title || "";
  if (searchCount) searchCount.textContent = "";
  cancelSearch();
  searchInput.value = "";
  searchClear.hidden = true;
  renderSearchHistory();
  // Immediately focus and summon keyboard so input goes directly to search box
  searchInput.removeAttribute("readonly");
  searchInput.focus();
  requestAnimationFrame(() => {
    searchInput.focus();
    try { NATIVE?.showKeyboard?.(); } catch (_) {}
  });
});
document.getElementById("search-run").addEventListener("click", runSearch);
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") runSearch();
});

/* Chunked text scanner with whole-text-equivalent matching. Windows overlap
 * so boundary-crossing matches are found whole, but the end offset of the
 * last accepted match carries across chunks: each window starts at the
 * first eligible absolute position instead of restarting at its boundary.
 * Overlapping re-matches (query "aba" in "...ababa...") are therefore never
 * double-reported — offsets and lengths are identical to a whole-text
 * regex scan, including repeaters and Unicode. Pure and synchronous: the
 * caller drives windows (for yields/cancel) via next(). */
function scanTextWindows(text, q) {
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const SCAN_CHARS = 65536;
  const overlap = q.length + 32; // query plus Unicode case-fold slack
  const step = (overlap >= SCAN_CHARS || text.length <= SCAN_CHARS) ? (text.length || 1) : SCAN_CHARS;
  let base = 0;
  let lastMatchEnd = 0; // absolute end of the last accepted match
  return {
    next() {
      // One window's worth: {hits: [{offset, length}], done}.
      if (base >= text.length) return { hits: [], done: true };
      let winEnd = Math.min(text.length, base + step + (step >= text.length ? 0 : overlap));
      const lead = text.charCodeAt(winEnd - 1);
      // Never split a surrogate pair across windows: an astral query char
      // truncated at the edge would match in neither chunk.
      if (winEnd < text.length && lead >= 0xD800 && lead <= 0xDBFF) winEnd++;
      const win = (base === 0 && winEnd === text.length) ? text : text.slice(base, winEnd);
      const hits = [];
      re.lastIndex = Math.max(0, Math.min(lastMatchEnd - base, win.length));
      let m;
      while ((m = re.exec(win)) !== null) {
        const abs = base + m.index;
        if (abs >= base + step) break; // trailing-overlap match: next chunk owns it
        if (abs < lastMatchEnd) continue; // already consumed by an earlier match
        if (m[0].length === 0) { re.lastIndex++; continue; } // unreachable for literal q; guard
        lastMatchEnd = abs + m[0].length;
        hits.push({ offset: abs, length: m[0].length });
      }
      base += step;
      return { hits, done: base >= text.length };
    }
  };
}
window.__scanTextWindows = scanTextWindows; // diagnostics: equivalence tests

async function runSearch() {
  const q = searchInput.value.trim(); if (!q) return;
  searchInput.blur();
  try { NATIVE?.hideKeyboard?.(); } catch (_) {}
  recordSearchHistory(q);
  const generation = ++searchGeneration;
  if (searchCount) searchCount.textContent = "SEARCHING…";
  searchResults.replaceChildren();
  const loading = document.createElement("p");
  loading.className = "empty-state";
  loading.textContent = "Searching…";
  searchResults.append(loading);
  const hits = [];
  // Scan budget shared across chapters: yields are driven by elapsed
  // processing (or text scanned), never by match count, so a zero-match
  // cached book yields exactly like a dense one.
  const SEARCH_YIELD_MS = 12;
  let lastScanYieldT = __bgNow();
  try {
    for (let ch = 0; ch < spine.length; ch++) {
      if (generation !== searchGeneration) return;
      const href = spine[ch];
      let text = readChapterText(href); // LRU read: marks recency
      if (text == null) {
        try {
          const response = await fetch(ROOT + href);
          if (generation !== searchGeneration) return; // recheck after the read…
          if (!response.ok) continue;
          const raw = await response.text();
          if (generation !== searchGeneration) return; // …before extraction
          const doc = parseDocument(raw, getManifestMediaType(href) || 'application/xhtml+xml');
          if (generation !== searchGeneration) return; // …before the node walk
          if (!doc?.body) continue;
          text = ReadingLayout.textNodes(doc).map(n => n.textContent).join('');
          cacheChapterText(href, text); // total write path (never throws out)
        } catch (err) {
          console.warn('Search text extraction failed for', href, err);
          continue;
        }
      }
      if (generation !== searchGeneration) return;
      // Chunked scan (never match-count-gated): the scanner carries match
      // continuity across windows, so chunked offsets equal whole-text ones.
      const scanner = scanTextWindows(text, q);
      for (;;) {
        if (generation !== searchGeneration) return;
        const { hits: found, done } = scanner.next();
        for (const f of found) {
          hits.push({ ch, offset: f.offset, length: f.length, snippet: text.slice(Math.max(0, f.offset - 45), f.offset + q.length + 80) });
          if (generation !== searchGeneration) return;
        }
        if (__bgNow() - lastScanYieldT >= SEARCH_YIELD_MS) {
          if (searchCount) searchCount.textContent = `SEARCHING… ${hits.length}`;
          await new Promise(r => setTimeout(r, 0));
          if (generation !== searchGeneration) return; // recheck after the yield
          __searchScanYields++;
          lastScanYieldT = __bgNow();
        }
        if (done) break;
      }
    }
  } catch (err) {
    console.error('Search error', err);
    if (generation === searchGeneration) {
      if (searchCount) searchCount.textContent = "SEARCH FAILED";
      searchResults.replaceChildren();
      const errEl = document.createElement("p");
      errEl.className = "empty-state";
      errEl.textContent = "Search failed.";
      searchResults.append(errEl);
      return;
    }
  }
  if (generation !== searchGeneration) return;
  if (searchCount) {
    searchCount.textContent = hits.length ? `${hits.length} RESULTS` : "NO RESULTS";
  }
  searchResults.replaceChildren();
  if (!hits.length) {
    const noResults = document.createElement("p");
    noResults.className = "empty-state";
    noResults.textContent = `No results found for "${q}".`;
    searchResults.append(noResults);
    return;
  }
  const qRegex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  // Batched rendering: 25 rows per frame keeps long result lists smooth and
  // lets a late cancel/close drop the remainder instead of blocking on it.
  const ROW_BATCH = 25;
  for (let bi = 0; bi < hits.length; bi += ROW_BATCH) {
    if (generation !== searchGeneration) return;
    const frag = document.createDocumentFragment();
    for (const hit of hits.slice(bi, bi + ROW_BATCH)) {
      const row = document.createElement('button'); row.className = 'sr';
      const label = document.createElement('div'); label.className = 'sr-meta'; label.textContent = tocTitles[spine[hit.ch]] || `Section ${hit.ch+1}`;
      const snippet = document.createElement('div'); snippet.className = 'sr-snippet';
      const rawSnippet = '…' + hit.snippet + '…';
      qRegex.lastIndex = 0;
      let lastIdx = 0;
      let m;
      while ((m = qRegex.exec(rawSnippet)) !== null) {
        if (m.index > lastIdx) {
          snippet.append(document.createTextNode(rawSnippet.slice(lastIdx, m.index)));
        }
        const mark = document.createElement('mark');
        mark.className = 'sr-highlight';
        mark.textContent = m[0];
        snippet.append(mark);
        lastIdx = m.index + m[0].length;
        if (qRegex.lastIndex === m.index) qRegex.lastIndex++;
      }
      if (lastIdx < rawSnippet.length) {
        snippet.append(document.createTextNode(rawSnippet.slice(lastIdx)));
      }
      row.append(label, snippet);
      row.addEventListener('click', () => {
        typeof pushNavStack === "function" && pushNavStack();
        cancelSearch();
        searchOverlay.hidden = true;
        searchInput.blur();
        try { NATIVE?.hideKeyboard?.(); } catch (_) {}
        loadChapter(hit.ch, hit);
      });
      frag.append(row);
    }
    searchResults.append(frag);
    await new Promise(r => requestAnimationFrame(() => r()));
  }
}

/* ---------- toolbar ---------- */

for (const [id, tab] of [["btn-drawer-contents", "contents"],
                          ["btn-drawer-notes", "notes"],
                          ["btn-drawer-bookmarks", "bookmarks"]]) {
  const b = document.getElementById(id);
  if (b) b.addEventListener("click", (e) => {
    e.stopPropagation();
    closeSettingsUi && closeSettingsUi();
    overflowMenu.hidden = true;
    openDrawer(tab);
  });
}
document.getElementById("btn-back").addEventListener("click", () => {
  if (NATIVE) NATIVE.close();
  else location.href = "index.html";
});
/* drawer opens from overflow menu / Contents action */
document.getElementById("toc-close") && null; /* legacy guard removed */

/* overflow menu (⋮): re-homes bookmark/contents/theme actions */
const overflowMenu = document.getElementById("overflow-menu");
const btnMenu = document.getElementById("btn-menu");
btnMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  if (overflowMenu.hidden) refreshBookmarkState(); // dynamic Add/Remove (user request)
  overflowMenu.hidden = !overflowMenu.hidden;
  aaPanel.hidden = true;
});
document.addEventListener("click", (e) => {
  if (!overflowMenu.hidden && !overflowMenu.contains(e.target) && e.target !== btnMenu)
    overflowMenu.hidden = true;
});
overflowMenu.addEventListener("click", (e) => {
  const act = e.target.closest("button") && e.target.closest("button").dataset.menuact;
  if (!act) return;
  overflowMenu.hidden = true;
  if (act === "bm-toggle") toggleBookmark();
  else if (act === "notes" || act === "highlights") openDrawer("notes");
  else if (act === "bookmarks") openDrawer("bookmarks");
  else if (act === "contents") openDrawer("contents");
});

/* typography & brightness panel */
const FONT_STEPS = Array.from({ length: 18 }, (_, i) => +(0.8 + i * 0.1).toFixed(1));  // 80%–250%
const aaPanel = document.getElementById("aa-panel");
const fontPct = document.getElementById("font-pct");
function closeSettingsUi() {
  aaPanel.hidden = true;
  overflowMenu.hidden = true;
}
document.getElementById("btn-font").addEventListener("click", (e) => {
  e.stopPropagation();
  const show = aaPanel.hidden;
  closeSettingsUi();
  aaPanel.hidden = !show;
  if (!aaPanel.hidden) refreshSettingsUi();
});
/* tap anywhere outside the panel closes it (user: menu stuck open) */
document.addEventListener("click", (e) => {
  if (!aaPanel.hidden && !aaPanel.contains(e.target)) { aaPanel.hidden = true; return; }
  if (!overflowMenu.hidden && !overflowMenu.contains(e.target) &&
      e.target !== btnMenu && !btnMenu.contains(e.target)) overflowMenu.hidden = true;
  if (typeof selBar !== "undefined" && selBar && !selBar.hidden && !selBar.contains(e.target)) {
    finalizeSelection('commit');
  }
});
/* typography changes reflow the chapter: keep the reading position (in
 * paged mode re-paginate and land on the same relative page) */
let reflowGeneration = 0;
async function reflowKeepPosition(apply, options = {}) {
  const doc = curFrame().contentDocument;
  if (!doc?.body) return;
  const isPagedMode = isPaged();
  const anchor = ReadingLayout.capture(doc), generation = ++reflowGeneration;
  for (const f of frames) {
    if (f.contentDocument?.body) {
      apply(f.contentDocument);
      if (options.flowChanged) applyFlow(f.contentDocument);
    }
  }
  ReadingLayout.restore(doc, anchor);
  updateGlobalProgress();
  if (!isPagedMode && !options.flowChanged) {
    syncBookmarkState(anchor);
    return;
  }
  await ReadingLayout.ready(doc);
  if (generation !== reflowGeneration || curFrame().contentDocument !== doc) return;
  ReadingLayout.restore(doc, anchor);
  updateGlobalProgress();
  syncBookmarkState(anchor);
}
function setFontScale(v) {
  fontScale = v;
  localStorage.setItem(K("font-scale"), fontScale);
  reflowKeepPosition(applyFontScale);
}
const SPACING_STEPS = [1.3, 1.35, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65, 1.7, 1.75, 1.8, 1.85, 1.9, 1.95, 2.0];
const MARGIN_STEPS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

function setSpacing(v) {
  lineSpacing = Math.max(1.3, Math.min(2.0, Math.round(v * 20) / 20));
  localStorage.setItem(K("spacing"), lineSpacing);
  reflowKeepPosition(applyFontScale);
}
function setMarginPercent(v) {
  marginPercent = Math.max(0, Math.min(10, Math.round(v * 2) / 2));
  marginScale = marginPercent / 5;
  localStorage.setItem(K("margin"), marginPercent);
  localStorage.setItem(K("margin-unit"), "percent");
  reflowKeepPosition(() => {}, { flowChanged: true });
}
const setMarginScale = setMarginPercent;
function setFontFamily(f) {
  fontFamily = f;
  localStorage.setItem(K("font-family"), fontFamily);
  reflowKeepPosition(applyFontScale);
}
function refreshSettingsUi() {
  const fontChoiceSelect = document.getElementById("font-choice");
  if (fontChoiceSelect) fontChoiceSelect.value = fontFamily;
  const textAlignSelect = document.getElementById("text-align");
  if (textAlignSelect) textAlignSelect.value = textAlign;

  const fontTriggerLabel = document.getElementById("font-trigger-label");
  if (fontTriggerLabel) {
    const fontNames = {
      book: "Original",
      arbutus: "Arbutus Slab",
      domine: "Domine",
      lato: "Lato",
      opensans: "Open Sans",
      ptserif: "PT Serif",
      serif: "System serif",
      sans: "System sans"
    };
    fontTriggerLabel.textContent = fontNames[fontFamily] || "Original";
  }
  document.querySelectorAll("#font-popover .popover-option").forEach(opt => {
    opt.classList.toggle("active", opt.dataset.value === fontFamily);
  });
  document.querySelectorAll("#align-group [data-align]").forEach(btn => {
    const isMatch = btn.dataset.align === textAlign;
    btn.classList.toggle("on", isMatch);
    btn.setAttribute("aria-pressed", String(isMatch));
  });
  if (fontPct) fontPct.textContent = Math.round(fontScale * 100) + "%";
  const btnFontMinus = document.getElementById("btn-font-minus");
  const btnFontPlus = document.getElementById("btn-font-plus");
  if (btnFontMinus) btnFontMinus.disabled = fontScale <= FONT_STEPS[0] + 0.005;
  if (btnFontPlus) btnFontPlus.disabled = fontScale >= FONT_STEPS[FONT_STEPS.length - 1] - 0.005;

  document.querySelectorAll(".theme-dot").forEach(d => {
    d.classList.toggle("on", d.dataset.theme === theme);
    d.setAttribute('aria-pressed', String(d.dataset.theme === theme));
  });
  const fs = document.getElementById("flow-scroll");
  const fp = document.getElementById("flow-paged");
  const fa = document.getElementById("flow-auto");
  if (fs) fs.classList.toggle("on", flow === "scroll");
  if (fp) fp.classList.toggle("on", flow === "paged");
  if (fa) fa.classList.toggle("on", flow === "auto");
  const fb = document.getElementById("font-book");
  const fr = document.getElementById("font-serif");
  const fn = document.getElementById("font-sans");
  if (fb) fb.classList.toggle("on", fontFamily === "book");
  if (fr) fr.classList.toggle("on", fontFamily === "serif");
  if (fn) fn.classList.toggle("on", fontFamily === "sans");

  const formattedSpacing = lineSpacing.toFixed(2).replace(/0$/, "");
  const sp = document.getElementById("spacing");
  const sv = document.getElementById("spacing-value");
  const sVal = document.getElementById("spacing-val");
  if (sp && sp.value !== String(lineSpacing)) sp.value = String(lineSpacing);
  if (sv) sv.textContent = formattedSpacing;
  if (sVal) sVal.textContent = formattedSpacing;
  const btnSpacingMinus = document.getElementById("btn-spacing-minus");
  const btnSpacingPlus = document.getElementById("btn-spacing-plus");
  if (btnSpacingMinus) btnSpacingMinus.disabled = lineSpacing <= SPACING_STEPS[0] + 0.005;
  if (btnSpacingPlus) btnSpacingPlus.disabled = lineSpacing >= SPACING_STEPS[SPACING_STEPS.length - 1] - 0.005;

  const rsv = document.getElementById("rs-value");
  if (rsv) rsv.textContent = window.__rs.wpm() + " wpm" +
    (window.__rs.samples() ? " · " + window.__rs.samples() + " sessions" : " · default");

  const formattedMargin = (Math.round(marginPercent * 10) / 10) + "%";
  const mg = document.getElementById("margin");
  const mv = document.getElementById("margin-value");
  const mVal = document.getElementById("margin-pct");
  if (mg && mg.value !== String(marginPercent)) mg.value = String(marginPercent);
  if (mv) mv.textContent = formattedMargin;
  if (mVal) mVal.textContent = formattedMargin;
  const btnMarginMinus = document.getElementById("btn-margin-minus");
  const btnMarginPlus = document.getElementById("btn-margin-plus");
  if (btnMarginMinus) btnMarginMinus.disabled = marginPercent <= MARGIN_STEPS[0] + 0.05;
  if (btnMarginPlus) btnMarginPlus.disabled = marginPercent >= MARGIN_STEPS[MARGIN_STEPS.length - 1] - 0.05;

  document.dispatchEvent(new CustomEvent("reader-settings-change"));
}
/* switch reading flow, preserving the reading position across the
 * scroll↔pagination reflow of the live chapter */
function setFlow(f) {
  if (f === flow) return;
  flow = f;
  localStorage.setItem(K('flow'), flow);
  localStorage.setItem(K('flow-version'), '2');
  reflowKeepPosition(() => {}, { flowChanged: true });
  refreshSettingsUi();
}
for (const id of ["flow-auto", "flow-scroll", "flow-paged"]) {
  const b = document.getElementById(id);
  if (b) b.addEventListener("click", (e) => {
    e.stopPropagation();
    setFlow(id === "flow-paged" ? "paged" : id === "flow-auto" ? "auto" : "scroll");
  });
}
for (const id of ["font-book", "font-serif", "font-sans"]) {
  const b = document.getElementById(id);
  if (b) b.addEventListener("click", (e) => {
    e.stopPropagation();
    setFontFamily(id === "font-book" ? "book" : id === "font-serif" ? "serif" : "sans");
    refreshSettingsUi();
  });
}
document.getElementById('font-choice')?.addEventListener('change',e=>{setFontFamily(e.target.value);refreshSettingsUi();});
document.getElementById('text-align')?.addEventListener('change', e => {
  textAlign = e.target.value; localStorage.setItem(K('text-align'),textAlign);reflowKeepPosition(applyFontScale);refreshSettingsUi();
});

// Custom Popover for Font Selection
const fontTrigger = document.getElementById("font-trigger");
const fontPopover = document.getElementById("font-popover");
if (fontTrigger && fontPopover) {
  const closePopover = () => {
    fontPopover.hidden = true;
    fontTrigger.setAttribute("aria-expanded", "false");
  };

  fontTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const isExpanded = fontTrigger.getAttribute("aria-expanded") === "true";
    if (isExpanded) {
      closePopover();
    } else {
      fontPopover.hidden = false;
      fontTrigger.setAttribute("aria-expanded", "true");
    }
  });

  fontPopover.querySelectorAll(".popover-option").forEach((opt) => {
    opt.addEventListener("click", (e) => {
      e.stopPropagation();
      const chosen = opt.dataset.value;
      closePopover();
      if (chosen && chosen !== fontFamily) {
        setFontFamily(chosen);
        const fontChoiceSelect = document.getElementById("font-choice");
        if (fontChoiceSelect) fontChoiceSelect.value = chosen;
        refreshSettingsUi();
      }
    });
  });

  document.addEventListener("click", (e) => {
    if (!fontPopover.hidden && !fontTrigger.contains(e.target) && !fontPopover.contains(e.target)) {
      closePopover();
    }
  });
}

// Segmented Pill for Alignment
const alignGroup = document.getElementById("align-group");
if (alignGroup) {
  alignGroup.querySelectorAll("[data-align]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const chosen = btn.dataset.align;
      if (chosen && chosen !== textAlign) {
        textAlign = chosen;
        localStorage.setItem(K("text-align"), textAlign);
        const alignSelect = document.getElementById("text-align");
        if (alignSelect) alignSelect.value = textAlign;
        reflowKeepPosition(applyFontScale);
        refreshSettingsUi();
      }
    });
  });
}
const spacingInput = document.getElementById("spacing");
if (spacingInput) spacingInput.addEventListener("change", () => {
  setSpacing(parseFloat(spacingInput.value) || 1.5);
  refreshSettingsUi();
});
const marginInput = document.getElementById("margin");
if (marginInput) marginInput.addEventListener("change", () => {
  setMarginScale(parseFloat(marginInput.value) || 5);
  refreshSettingsUi();
});
document.getElementById("btn-spacing-plus")?.addEventListener("click", () => {
  const next = SPACING_STEPS.find(s => s > lineSpacing + 0.005) ?? SPACING_STEPS[SPACING_STEPS.length - 1];
  setSpacing(next);
  refreshSettingsUi();
});
document.getElementById("btn-spacing-minus")?.addEventListener("click", () => {
  const prev = [...SPACING_STEPS].reverse().find(s => s < lineSpacing - 0.005) ?? SPACING_STEPS[0];
  setSpacing(prev);
  refreshSettingsUi();
});
document.getElementById("btn-margin-plus")?.addEventListener("click", () => {
  const next = MARGIN_STEPS.find(m => m > marginPercent + 0.05) ?? MARGIN_STEPS[MARGIN_STEPS.length - 1];
  setMarginPercent(next);
  refreshSettingsUi();
});
document.getElementById("btn-margin-minus")?.addEventListener("click", () => {
  const prev = [...MARGIN_STEPS].reverse().find(m => m < marginPercent - 0.05) ?? MARGIN_STEPS[0];
  setMarginPercent(prev);
  refreshSettingsUi();
});
document.getElementById("btn-font-plus").addEventListener("click", () => {
  const next = FONT_STEPS.find(s => s > fontScale + 0.01) || FONT_STEPS[FONT_STEPS.length - 1];
  setFontScale(next);
  refreshSettingsUi();          // keep the % readout live (verifier finding)
});
document.getElementById("btn-font-minus").addEventListener("click", () => {
  const prev = [...FONT_STEPS].reverse().find(s => s < fontScale - 0.01) || FONT_STEPS[0];
  setFontScale(prev);
  refreshSettingsUi();
});
const brightnessInput = document.getElementById("brightness");
/* brightness slider: 25..100, right = brighter (user: was inverted).
 * The dimmer overlay opacity = (100 - value)/100.
 * Smooth 60fps raf throttling with step=1 granularity. */
brightnessInput.min = "25";
brightnessInput.max = "100";
brightnessInput.step = "1";
brightnessInput.value = String(Math.round((1 - brightness) * 100));
let brightnessRafId = null;
brightnessInput.addEventListener("input", () => {
  const v = parseFloat(brightnessInput.value);
  brightness = (100 - v) / 100;
  localStorage.setItem("hp:brightness", brightness);
  if (!brightnessRafId) {
    brightnessRafId = requestAnimationFrame(() => {
      brightnessRafId = null;
      applyBrightness();
    });
  }
});

function setTheme(value) {
  if (!THEME_COLORS[value]) return;
  theme = value;
  localStorage.setItem(K('theme'), theme);
  applyTheme();
  refreshSettingsUi();
}
document.querySelectorAll('.theme-dot').forEach(button => {
  button.addEventListener('click', () => setTheme(button.dataset.theme));
});
function applyTheme() {
  if (!THEME_COLORS[theme]) theme = 'day';
  const colors = THEME_COLORS[theme];
  document.body.classList.remove('day', 'sepia', 'night');
  document.body.classList.add(theme);
  document.body.style.setProperty('--page-bg', colors.background);
  frames.forEach(frame => {
    frame.style.backgroundColor = colors.background;
    const doc = frame.contentDocument;
    if (!doc?.head || !doc.body) return;
    let style = doc.getElementById('hp-theme');
    if (!style) { style=doc.createElement('style');style.id='hp-theme';doc.head.append(style); }
    style.textContent = `html,body{background-color:${colors.background}!important;}` +
      (theme === 'day' ? '' : `body{color:${colors.ink}!important;}body :not(img):not(video):not(audio):not(svg):not(svg *):not(.hp-widget):not(iframe):not(.hp-hl):not(a):not(a *){color:inherit!important;background-color:transparent!important;}`) +
      `a[href],a[href] *{color:${colors.link}!important;-webkit-text-fill-color:currentColor!important;}` +
      // Highlights sit on a light wash, so their words are dark in every reading colour.
      // Underlines have no wash: their words keep the page's ink, or the link colour.
      '.hp-hl:not(.hp-ul),.hp-hl:not(.hp-ul) *,a[href].hp-hl:not(.hp-ul),a[href] .hp-hl:not(.hp-ul),a[href] .hp-hl:not(.hp-ul) *{color:#202522!important;-webkit-text-fill-color:#202522!important;}' +
      '.hp-ul{color:inherit!important;}.hp-ul,.hp-ul *{-webkit-text-fill-color:currentColor!important;}' +
      '.hp-hl{box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:2px;}';
  });
}

window.addEventListener("hashchange", () => {
  const i = parseInt(location.hash.slice(1), 10);
  if (Number.isInteger(i) && i >= 0 && i < spine.length) {
    pushNavStack();
    loadChapter(i, 'start');
  }
});

window.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.target.closest?.("input,textarea,select,[role=slider]")) return;
  if (e.key === "ArrowRight") scrollScreen(1);
  else if (e.key === "ArrowLeft") scrollScreen(-1);
});

(async function init() {

  applyBrightness();
  if (!BOOK) {
    if (!NATIVE) location.href = "index.html";
    return;
  }
  try { await parseSpine(); }
  catch (e) {
    titleEl.textContent = "Could not load book";
    fatal(String(e));
    console.error(e);
    return;
  }
  buildToc();
  renderBookmarks();
  applyTheme();
  loadWordCache();
  buildWordCounts();
  const fromHash = parseInt(location.hash.slice(1), 10);
  let start = Number.isInteger(fromHash) && fromHash >= 0 ? fromHash
    : parseInt(localStorage.getItem(K("last-chapter")) || "0", 10);
  if (!(start >= 0 && start < spine.length)) start = 0;
  loadChapter(start);
  /* prime the idle frame so the first page-slide already has content */
  setTimeout(prefetchNeighbour, 1200);
})();
