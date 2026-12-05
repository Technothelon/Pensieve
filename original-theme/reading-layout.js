/* Reading layout and text locations. Independent implementation based on
 * the measured behavior of Lithium 0.24.6.1; no Lithium application code. */
"use strict";
window.ReadingLayout = (() => {
  const state = new WeakMap();
  function textNodes(doc) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.parentElement.closest('script,style,noscript,[data-reader-ignore]')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }
  function capture(doc) {
    let offset = 0;
    const w = doc.defaultView;
    for (const node of textNodes(doc)) {
      if (node.textContent.trim()) {
        const r = doc.createRange(); r.selectNodeContents(node);
        const rect = [...r.getClientRects()].find(r => r.top >= -0.5 && r.top < w.innerHeight && r.right > 1 && r.left < w.innerWidth);
        if (rect) {
          const caret = doc.caretRangeFromPoint?.(Math.max(1, rect.left + 1), Math.max(1, rect.top + 2));
          return {
            offset: offset + (caret?.startContainer === node ? caret.startOffset : 0),
            viewportY: rect.top,
          };
        }
      }
      offset += node.textContent.length;
    }
    // No text on screen (a tall illustration): no anchor. Callers keep the
    // settled scroll or page instead of a made-up offset at the chapter's start.
    return null;
  }
  function rangeAt(doc, offset, length = 1) {
    const nodes = textNodes(doc); let base = 0;
    const r = doc.createRange(); let found = false;
    for (const n of nodes) {
      const end = base + n.length;
      if (!found && offset < end) { r.setStart(n, Math.max(0, offset - base)); found = true; }
      if (found && offset + length <= end) { r.setEnd(n, Math.max(0, offset + length - base)); return r; }
      base = end;
    }
    if (found) { r.setEndAfter(nodes[nodes.length - 1]); return r; }
    return null;
  }
  function measure(doc) {
    const s = state.get(doc);
    if (!doc?.body || !doc.documentElement) return 1;
    if (!s || !s.paged || s.fixed) return 1;
    const w = doc.defaultView;
    // Measure content independently of the end spacer. Temporarily shrinking
    // the document clamps scrollX on its last page (especially Android WebView).
    const width = s.wrapper.scrollWidth + 2 * s.margin;
    const pages = Math.max(1, Math.ceil((width - 1) / w.innerWidth));
    s.end.style.left = (pages * w.innerWidth - 1) + 'px';
    doc.body.dataset.pages = pages;
    return pages;
  }
  function go(doc, page, smooth = false) {
    if (!doc?.body) return;
    const s = state.get(doc), w = doc.defaultView;
    const target = Math.max(0, Math.min(page, measure(doc) - 1));
    w.scrollTo({ left: (s?.rtl ? -1 : 1) * target * w.innerWidth, top: 0, behavior: smooth ? 'smooth' : 'instant' });
    doc.body.dataset.page = target + 1;
  }
  function page(doc) { return Math.max(0, Math.round(Math.abs(doc.defaultView.scrollX) / doc.defaultView.innerWidth)); }
  /* The page a box on screen is on, counted from the book's first page in
   * either direction (right-to-left pages run to negative scrollX). */
  function pageAt(doc, rect) {
    const w = doc.defaultView, s = state.get(doc);
    const x = s?.rtl ? -(rect.right + w.scrollX - w.innerWidth) : rect.left + w.scrollX;
    return Math.floor(Math.max(0, x) / w.innerWidth);
  }
  function restore(doc, anchor) {
    if (!anchor || !Number.isFinite(anchor.offset)) return false;
    const range = rangeAt(doc, anchor.offset);
    if (!range) return false;
    const rect = range.getBoundingClientRect(), w = doc.defaultView, s = state.get(doc);
    if (s?.paged) {
      go(doc, pageAt(doc, rect));
    } else {
      const targetViewportY = Number.isFinite(anchor.viewportY) ? anchor.viewportY : (s?.margin || 0);
      w.scrollTo({ top: Math.max(0, rect.top + w.scrollY - targetViewportY), behavior: 'instant' });
    }
    return true;
  }
  /* Paged mode puts the publisher's body children under #reader-columns so
   * CSS columns can paginate them. Rewrite only direct-child body selectors
   * while that wrapper exists; keep the original selector text so switching
   * back to scroll mode restores the publisher stylesheet exactly. */
  function rewriteDirectChildSelectors(doc, s, paged) {
    if (paged === s.selectorsRewritten) return;
    if (!paged) {
      for (const saved of s.selectorRules || []) {
        try { saved.rule.selectorText = saved.selector; } catch (_) {}
      }
      s.selectorRules = [];
      s.selectorsRewritten = false;
      return;
    }
    s.selectorRules = [];
    const directBody = /(^|[^\w-])body((?:\s*(?:[#.:][\w-]+|\[[^\]]*\]))*)\s*>\s*/gi;
    const visit = rules => {
      for (const rule of rules || []) {
        try {
          if (rule.selectorText) {
            const selector = rule.selectorText;
            const rewritten = selector.replace(directBody, (_, prefix, suffix) =>
              `${prefix}body${suffix} > :where(#reader-columns) > `);
            if (rewritten !== selector) {
              rule.selectorText = rewritten;
              s.selectorRules.push({ rule, selector });
            }
          }
          if (rule.cssRules) visit(rule.cssRules);
        } catch (_) {
          /* A stylesheet may be inaccessible; leave that sheet untouched. */
        }
      }
    };
    for (const sheet of doc.styleSheets || []) {
      try { visit(sheet.cssRules); } catch (_) {}
    }
    s.selectorsRewritten = true;
  }
  function configure(doc, options) {
    const w = doc.defaultView;
    let s = state.get(doc);
    if (!s) {
      s = { style: doc.createElement('style'), end: doc.createElement('div'), wrapper: null,
        selectorRules: [], selectorsRewritten: false };
      s.style.id = 'reader-layout';
      s.end.dataset.readerIgnore = 'true';
      s.end.style.cssText = 'position:absolute;top:0;width:1px;height:1px;pointer-events:none;';
      doc.head.appendChild(s.style); state.set(doc, s);
    }
    s.paged = options.paged; s.fixed = options.fixed;
    s.rtl = (doc.documentElement.dir || doc.body.dir || options.direction) === 'rtl';
    s.margin = Math.round(w.innerWidth * options.margin / 100);
    /* Restore selectors before unwrapping children so body > X rules apply
     * again during the transition back to scroll or fixed layout. */
    rewriteDirectChildSelectors(doc, s, !!s.paged && !s.fixed);
    if (s.wrapper && (!s.paged || s.fixed)) {
      s.wrapper.replaceWith(...s.wrapper.childNodes); s.wrapper = null; s.end.remove();
    }
    if (s.fixed) {
      const viewport = doc.querySelector('meta[name=viewport]')?.content || '';
      const width = +(viewport.match(/width\s*=\s*([\d.]+)/)?.[1] || w.innerWidth);
      const height = +(viewport.match(/height\s*=\s*([\d.]+)/)?.[1] || w.innerHeight);
      const scale = Math.min(w.innerWidth / width, w.innerHeight / height);
      s.style.textContent = `html{overflow:hidden!important}body{width:${width}px!important;height:${height}px!important;margin:0!important;transform-origin:0 0;transform:translate(${(w.innerWidth-width*scale)/2}px,${(w.innerHeight-height*scale)/2}px) scale(${scale})}`;
      doc.body.dataset.pages = '1'; return;
    }
    if (s.paged && !s.wrapper) {
      s.wrapper = doc.createElement('div'); s.wrapper.id = 'reader-columns';
      while (doc.body.firstChild) s.wrapper.appendChild(doc.body.firstChild);
      doc.body.append(s.wrapper, s.end);
    }
    rewriteDirectChildSelectors(doc, s, !!s.paged && !s.fixed);
    /* The reader owns the body box. A book's body{width:100%} (Engineering a
     * Nation's figure pages) plus these margins would push the body past the
     * screen edge, where overflow-x:hidden cuts off text and images. */
    const m = s.margin;
    s.style.textContent = s.paged
      ? `html{overflow:hidden!important;margin:0!important;padding:0!important}body{margin:${options.margin}%!important;padding:0!important;width:auto!important;max-width:none!important;min-height:0!important;height:auto!important;overflow:visible!important}#reader-columns{width:${w.innerWidth-2*m}px!important;height:${Math.max(1,w.innerHeight-2*m)}px!important;column-width:${w.innerWidth-2*m}px!important;column-gap:${2*m}px!important;column-fill:auto!important;margin:0!important;padding:0!important;border:0!important;-webkit-margin-collapse:separate;display:flow-root}#reader-columns img,#reader-columns video{max-height:${Math.max(1,w.innerHeight-2*m)}px;object-fit:contain}.hp-widget{break-inside:avoid}`
      : `html{margin:0!important;padding:0!important;overflow-x:hidden!important}body{margin:${options.margin}%!important;padding:0!important;width:auto!important;max-width:none!important}img,video{max-width:100%}`;
    doc.body.dataset.hpFlow = s.paged ? 'paged' : 'scroll';
    measure(doc);
  }
  /* Layout readiness with an explicit outcome: 'ready' when this
   * document's fonts, dimension-affecting images and two animation frames
   * have all settled, 'timedOut' when the ~800ms bound wins first, or
   * 'failed' when there is no document to prepare. Never resolves ready on
   * timeout — callers must hold (not reveal) on anything but 'ready' and
   * let their own operation timeout drive the Retry path. Videos are never
   * awaited (holders reserve geometry at mount time) and widget subframe
   * loads do not gate readiness; only this document's own fonts and images
   * do. Resource failures resolve, not reject: an undecodable image leaves
   * 'ready' (nothing more to wait for); only genuinely pending work times
   * out. */
  async function ready(doc) {
    if (!doc) return 'failed';
    try {
      return await Promise.race([
        (async () => {
          try { await doc.fonts?.ready; } catch (_) {}
          try {
            await Promise.all([...(doc.images || [])].map(img => img.complete ? null : img.decode?.().catch(() => {})));
          } catch (_) {}
          try {
            if (doc.defaultView) {
              await new Promise(resolve => {
                const raf = doc.defaultView.requestAnimationFrame || window.requestAnimationFrame;
                if (typeof raf === 'function') raf(() => raf(resolve));
                else setTimeout(resolve, 30);
              });
            }
          } catch (_) {}
          return 'ready';
        })(),
        new Promise(resolve => setTimeout(() => resolve('timedOut'), 800))
      ]);
    } catch (_) {
      return 'failed';
    }
  }
  return { configure, capture, restore, pageAt, rangeAt, textNodes, measure, go, page, ready };
})();
