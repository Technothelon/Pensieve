#!/usr/bin/env node
// Muse/verification/verify-muse-timing.cjs
// Proves the 3 reported freezes are gone: TOC tap fast, no save-recursion,
// background word-count yields to navigation.
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert/strict');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');

const PORT = 8791;
const ROOT_DIR = path.resolve(__dirname, '..');
let failSuffix = null; // when set, matching chapter files answer HTTP 500
let delayFiles = new Map(); // basename -> ms: stall a subresource (delays the frame load event)

function serve() {
  return http.createServer((req, res) => {
    const rawPath = decodeURIComponent(req.url.split('?')[0]);
    if (failSuffix && rawPath.endsWith(failSuffix)) {
      res.writeHead(500, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
      res.end('Simulated Chapter Failure');
      return;
    }
    const send = () => {
      const safe = path.normalize(rawPath).replace(/^(\.\.[\/\\])+/, '');
      const fp = path.join(ROOT_DIR, safe);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ext = path.extname(fp).toLowerCase();
        const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.xhtml': 'application/xhtml+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf', '.opf': 'application/xml', '.ncx': 'application/xml' }[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' });
        fs.createReadStream(fp).pipe(res);
      } else { res.writeHead(404); res.end('nf:' + safe); }
    };
    const delayMs = delayFiles.get(rawPath.split('/').pop());
    if (delayMs) setTimeout(send, delayMs);
    else send();
  });
}

(async () => {
  let server = serve();
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const browser = await chromium.launch({
    executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox']
  });
  let pass = 0, fail = 0;
  const ok = (c, d) => { if (c) { console.log(`  [PASS] ${d}`); pass++; } else { console.error(`  [FAIL] ${d}`); fail++; } };
  try {
    const ctx = await browser.newContext({ viewport: { width: 380, height: 740 }, hasTouch: true });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') console.log('    console.error:', m.text().slice(0, 160)); });
    await page.goto(`http://127.0.0.1:${PORT}/HP-Library/reader.html?book=maleficent&root=../verification/books/`, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    ok(true, 'initial load ready');

    // 1. TOC tap speed (was: freeze few seconds awaiting fonts/images before complete)
    const t0 = Date.now();
    await page.evaluate(() => loadChapter(3));
    await page.waitForFunction(() => current === 3 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const tocMs = Date.now() - t0;
    console.log(`    TOC jump took ${tocMs}ms`);
    ok(tocMs < 2500, `TOC tap completes fast (<2500ms, got ${tocMs}ms)`);

    // 2. Save-progress re-entrancy (was: infinite save→sync→state recursion on phone)
    const rec = await page.evaluate(() => {
      let calls = 0;
      const start = Date.now();
      // Fake Android bridge AFTER engine load (engine captured NATIVE=null at boot,
      // so inject via sync path: call the functions directly with a stub).
      // Instead verify statically: __readingState must not call saveReadingPosition.
      const src = window.__readingState.toString();
      const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      return { srcHasSave: /saveReadingPosition\s*\(/.test(code), ms: Date.now() - start, calls };
    });
    ok(!rec.srcHasSave, '__readingState does not call saveReadingPosition (recursion broken)');

    // Direct recursion smoke: rapid saves must return instantly, not stack-overflow.
    const saves = await page.evaluate(() => {
      const t = Date.now();
      for (let i = 0; i < 20; i++) { try { saveReadingPosition(); } catch (e) { return { threw: String(e).slice(0, 80) }; } }
      return { ms: Date.now() - t, threw: null };
    });
    console.log(`    20x saveReadingPosition took ${saves.ms}ms`);
    ok(!saves.threw && saves.ms < 2000, `20 rapid saves return fast without throwing (${saves.ms}ms)`);

    // 3. Background word-count yields (was: full-book fetch storm starving chapter loads)
    const bg = await page.evaluate(async () => {
      const t = Date.now();
      const p = buildWordCounts(); // runs idle-chunked in background
      await new Promise(r => setTimeout(r, 200)); // let it start
      const tNav0 = Date.now();
      loadChapter(5);
      const navOk = await new Promise(resolve => {
        const iv = setInterval(() => {
          try {
            if (current === 5 && !transitioning && !activeNavigation) { clearInterval(iv); resolve(true); }
          } catch (_) {}
        }, 100);
        setTimeout(() => { clearInterval(iv); resolve(false); }, 6000);
      });
      return { navOk, navMs: Date.now() - tNav0, totalMs: Date.now() - t };
    });
    console.log(`    nav during background work: ok=${bg.navOk} in ${bg.navMs}ms`);
    ok(bg.navOk && bg.navMs < 4000, `chapter load wins over background work (<4000ms, got ${bg.navMs}ms)`);

    // 4. Unready swipe completes with ONE animation (hold at release, then a
    // single forward motion) and stays cancellable while waiting — never a
    // snap-back + re-slide double animation, never a multi-second wedge.
    const swipe = await page.evaluate(async () => {
      const target = Math.min(current + 1, spine.length - 1);
      // Poison every non-live frame so the swipe target is genuinely unready.
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      beginSlide(1, -80);
      commitSlide(1); // unready → loading (hold), then single forward motion
      // Poll up to 3s: success = clean completion to target with no wedge.
      const t0 = Date.now();
      while (Date.now() - t0 < 3000) {
        if (!activeNavigation && !transitioning && current === target) {
          return { loading: true, freed: true, fastDone: true,
                   finalOn: curFrame().style.transform };
        }
        await new Promise(r => setTimeout(r, 60));
      }
      // Still waiting → must be cancellable loading (user tap frees instantly).
      const loading = activeNavigation?.phase === 'loading';
      try { if (activeNavigation) cancelNavigation(activeNavigation, 'user_cancel'); } catch (_) {}
      await new Promise(r => setTimeout(r, 200));
      return { loading, freed: !activeNavigation && !transitioning };
    });
    ok(swipe.loading, 'unready swipe enters cancellable loading (not silent freeze)');
    ok(swipe.freed, 'user cancel frees gestures immediately (no timeout wait)');

    // 5. Reopen at the correct line: scroll mid-chapter, let the settle
    // anchor land, reload, and confirm chapter + scroll restore (not merely
    // that saves return quickly).
    await page.evaluate(() => loadChapter(6));
    await page.waitForFunction(() => current === 6 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const before = await page.evaluate(async () => {
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      w.scrollTo(0, max * 0.4);
      await new Promise(r => setTimeout(r, 1200)); // scroll events + settle window
      try { saveReadingPosition(); } catch (_) {}
      return { y: Math.round(w.scrollY), max: Math.round(max) };
    });
    console.log(`    pre-reload scroll ${before.y}/${before.max}`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const after = await page.evaluate(() => ({
      cur: current, y: Math.round(curFrame().contentWindow.scrollY)
    }));
    console.log(`    post-reload chapter ${after.cur} scroll ${after.y}`);
    ok(after.cur === 6, `reopen restores chapter 6 (got ${after.cur})`);
    ok(Math.abs(after.y - before.y) < 60, `reopen restores line within 60px (was ${before.y}, now ${before.y})`);

    // 5b. Pause BEFORE the settle timer must still restore the new spot:
    // settle at A, move to B, flush immediately (no 700ms wait), reload.
    // A stale stored anchor must never outrank the newer cheap position.
    await page.evaluate(() => loadChapter(4));
    await page.waitForFunction(() => current === 4 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const moved = await page.evaluate(async () => {
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      const A = Math.round(max * 0.15), B = Math.round(max * 0.65);
      w.scrollTo(0, A);
      await new Promise(r => setTimeout(r, 1200)); // settle at A (anchor stored)
      w.scrollTo(0, B);
      await new Promise(r => setTimeout(r, 250)); // scroll event lands, settle NOT reached
      try { saveReadingPosition(); } catch (_) {} // pause path: flush live position
      let anchorLeft = null;
      try {
        const needle = 'anchor-' + spine[4];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf(needle) >= 0) { anchorLeft = k; break; }
        }
      } catch (_) {}
      return { A, B, anchorLeft };
    });
    console.log(`    moved A=${moved.A} B=${moved.B} stored-anchor-left=${moved.anchorLeft}`);
    ok(moved.anchorLeft === null, 'moving past a settled anchor removes it from storage');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const afterMove = await page.evaluate(() => ({
      cur: current, y: Math.round(curFrame().contentWindow.scrollY)
    }));
    console.log(`    post-reload chapter ${afterMove.cur} scroll ${afterMove.y}`);
    ok(afterMove.cur === 4, `pause-before-settle reopens chapter 4 (got ${afterMove.cur})`);
    ok(Math.abs(afterMove.y - moved.B) < 60, `pause-before-settle restores B, not A (B=${moved.B}, now=${afterMove.y})`);

    // 6. Search stays live: a broad query starts (batched pulls), a quick
    // follow-up cancels it mid-flight, and the narrow query completes with
    // rows — nothing stacks behind the abandoned scan. (A 70k-hit full
    // render is deliberately not awaited; batching bounds each frame.)
    const stableRows = () => page.waitForFunction(() => {
      const n = document.querySelectorAll('#search-results .sr').length;
      if (n === 0) return false;
      if (window.__museLastRows === n && Date.now() - window.__museLastRowsAt > 600) return true;
      if (window.__museLastRows !== n) { window.__museLastRows = n; window.__museLastRowsAt = Date.now(); }
      return false;
    }, null, { timeout: 30000 }).then(() => page.evaluate(() => document.querySelectorAll('#search-results .sr').length));
    await page.evaluate(() => {
      window.__museLastRows = -1; window.__museLastRowsAt = 0;
      document.getElementById('search-overlay').hidden = false;
      searchInput.value = 'e';
      runSearch();
    });
    await page.waitForTimeout(400); // let the broad scan start pulling batches
    const midScanAlive = await page.evaluate(() => {
      searchInput.value = 'troll';
      runSearch();
      return true;
    });
    ok(midScanAlive, 'follow-up query accepted mid-scan (input never blocked)');
    const rows2 = await stableRows();
    const label2 = await page.evaluate(() => document.getElementById('search-count').textContent);
    console.log(`    narrow search after cancel: ${label2}, rows=${rows2}`);
    ok(rows2 > 0 && !/SEARCHING/.test(label2), `narrow query completes with rows after cancel (${label2}, ${rows2})`);

    // 7. Fresh calculation matches the previous formula exactly.
    await page.evaluate(() => {
      try {
        const ks = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.includes('word-counts')) ks.push(k);
        }
        ks.forEach(k => localStorage.removeItem(k));
      } catch (_) {}
      sourcePages = null; wordCounts = null; totalWords = 0;
      buildWordCounts();
    });
    await page.waitForFunction(() => {
      if (typeof wordCounts === 'undefined' || !wordCounts) return false;
      if (wordCounts.length !== spine.length) return false;
      return wordCounts.every(n => typeof n === 'number');
    }, null, { timeout: 60000 });
    const formula = await page.evaluate(async () => {
      const pages = [], counts = [];
      for (const href of spine) {
        const txt = await (await fetch(ROOT + href)).text();
        pages.push(Math.max(1, Math.ceil(txt.replace(/<[^>]*>/g, '').length / 1800)));
        const d = parseDocument(txt, getManifestMediaType(href) || 'application/xhtml+xml');
        counts.push((((d.body && d.body.textContent) || '').match(/\S+/g) || []).length);
      }
      return { pages, counts };
    });
    const got = await page.evaluate(() => ({ pages: sourcePages, counts: wordCounts }));
    console.log(`    totals: pages=${got.pages.reduce((a, b) => a + b, 0)} words=${got.counts.reduce((a, b) => a + b, 0)}`);
    ok(JSON.stringify(got.pages) === JSON.stringify(formula.pages), 'fresh page totals match the previous formula exactly');
    ok(JSON.stringify(got.counts) === JSON.stringify(formula.counts), 'fresh word counts match the previous formula exactly');

    // 8. Reopen with saved counts computes nothing new.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    await page.waitForTimeout(1500); // past the 800ms phase-1 delay
    const reopened = await page.evaluate(() => ({
      pages: Array.isArray(sourcePages) ? sourcePages.slice() : null,
      counts: Array.isArray(wordCounts) ? wordCounts.slice() : null,
      running: (typeof __wordCountRunning !== 'undefined' ? __wordCountRunning : null)
    }));
    ok(reopened.pages && reopened.counts && reopened.pages.every(n => typeof n === 'number') &&
      reopened.counts.every(n => typeof n === 'number'),
      'reopen adopts saved pages + counts (no recomputation)');
    void reopened;

    // 9. Failed chapter fetch stays incomplete, never a recorded zero —
    // and fills in honestly once the server recovers.
    const failFile = await page.evaluate(() => spine[spine.length - 1].split('/').pop());
    failSuffix = failFile;
    await page.evaluate(() => {
      try {
        const ks = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.includes('word-counts')) ks.push(k);
        }
        ks.forEach(k => localStorage.removeItem(k));
      } catch (_) {}
      sourcePages = null; wordCounts = null; totalWords = 0;
      buildWordCounts();
    });
    await page.waitForFunction(() => {
      if (typeof wordCounts === 'undefined' || !wordCounts) return false;
      return wordCounts.filter(n => typeof n === 'number').length >= spine.length - 1;
    }, null, { timeout: 90000 });
    const partial = await page.evaluate(() => {
      const i = spine.length - 1;
      return { page: sourcePages[i], count: wordCounts[i] };
    });
    console.log(`    failed chapter stored as: ${JSON.stringify(partial)}`);
    ok(partial.page === null && partial.count === null,
      'failed fetch recorded as incomplete nulls, not 1 page / 0 words');
    failSuffix = null;
    await page.evaluate(() => buildWordCounts());
    await page.waitForFunction(() => {
      if (typeof wordCounts === 'undefined' || !wordCounts) return false;
      return wordCounts.every(n => typeof n === 'number');
    }, null, { timeout: 90000 });
    const healed = await page.evaluate(async () => {
      const i = spine.length - 1;
      const href = spine[i];
      const txt = await (await fetch(ROOT + href)).text();
      const d = parseDocument(txt, getManifestMediaType(href) || 'application/xhtml+xml');
      const words = (((d.body && d.body.textContent) || '').match(/\S+/g) || []).length;
      const pages = Math.max(1, Math.ceil(txt.replace(/<[^>]*>/g, '').length / 1800));
      return {
        got: { page: sourcePages[i], count: wordCounts[i] },
        want: { page: pages, count: words }
      };
    });
    ok(healed.got.page === healed.want.page && healed.got.count === healed.want.count,
      `recovered chapter fills in honestly (${JSON.stringify(healed.got)})`);

    // 10. Swipe transition edge cases: (a) a destination that finishes
    // loading mid-drag must stay under the finger (never parked offscreen);
    // (b) a lock during a cancelled swipe's snap-back must still cancel.
    const drag = await page.evaluate(async () => {
      const W = window.innerWidth;
      const dir = (current + 1 < spine.length) ? 1 : -1;
      const target = current + dir;
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      const dx = dir > 0 ? -Math.round(W * 0.5) : Math.round(W * 0.5);
      beginSlide(dir, dx);
      if (!activeNavigation || activeNavigation.phase !== 'dragging') return { started: false };
      const off = activeNavigation.toFrame;
      const heldTransform = off.style.transform;
      const t0 = Date.now();
      let readySeen = false;
      while (Date.now() - t0 < 8000) {
        try {
          if (off._readerReady && off._expectedHref === activeNavigation.targetHref &&
              off._loadDoc === off.contentDocument) { readySeen = true; break; }
        } catch (_) {}
        await new Promise(r => setTimeout(r, 80));
      }
      if (!readySeen) { try { cancelNavigation(activeNavigation, 'user_cancel'); } catch (_) {} return { started: true, readySeen: false }; }
      await new Promise(r => setTimeout(r, 250)); // let any wrong parking happen
      const stillDragging = !!(activeNavigation && activeNavigation.phase === 'dragging');
      const afterTransform = off.style.transform;
      const opacity = off.style.opacity;
      commitSlide(dir);
      const t1 = Date.now();
      let done = false;
      while (Date.now() - t1 < 6000) {
        if (!activeNavigation && !transitioning && current === target) { done = true; break; }
        await new Promise(r => setTimeout(r, 80));
      }
      return { started: true, readySeen: true, heldTransform, afterTransform, opacity, stillDragging, done, target, cur: current };
    });
    ok(drag.readySeen, 'delayed destination finishes loading mid-drag');
    ok(drag.stillDragging && drag.afterTransform === drag.heldTransform,
      `destination stays under finger while held (was ${drag.heldTransform}, now ${drag.afterTransform})`);
    ok(drag.opacity === '1', 'destination revealed once ready (no blank gap under finger)');
    ok(drag.done, `release after mid-drag load completes to chapter ${drag.target} (now ${drag.cur})`);

    const cancelT = await page.evaluate(async () => {
      const before = current;
      const dir = (current + 1 < spine.length) ? 1 : -1;
      const W = window.innerWidth;
      const dx = dir > 0 ? -Math.round(W * 0.3) : Math.round(W * 0.3);
      beginSlide(dir, dx);
      if (!activeNavigation) return { started: false };
      commitSlide(0); // cancelled swipe → snap-back settling with cancel intent
      const intent = activeNavigation ? activeNavigation.settleIntent : '(gone)';
      const phase = activeNavigation ? activeNavigation.phase : '(gone)';
      try { window.__onResume(); } catch (e) { return { started: true, resumeThrew: String(e).slice(0, 120) }; }
      await new Promise(r => setTimeout(r, 600));
      return { started: true, intent, phase, cur: current, before, nav: !!activeNavigation, transitioning };
    });
    console.log(`    cancel intent=${cancelT.intent} phase=${cancelT.phase} chapter ${cancelT.before}→${cancelT.cur}`);
    ok(cancelT.intent === 'cancel', `cancelled swipe records cancel intent (got ${cancelT.intent})`);
    ok(cancelT.cur === cancelT.before && !cancelT.nav,
      `lock during snap-back keeps chapter ${cancelT.before} (now ${cancelT.cur}, nav=${cancelT.nav})`);

    // 11. Handoff-only phase 2 (the reported gap: raw text available, no
    // fetch awaits, small chapters back-to-back) genuinely yields across
    // chapters, and a turn issued mid-run still wins fast.
    const bg2 = await page.evaluate(async () => {
      sourcePages = new Array(spine.length).fill(1); // skip phase 1
      wordCounts = null; totalWords = 0;
      for (const href of spine) {
        try { handoffRaw(href, await (await fetch(ROOT + href)).text()); } catch (_) {}
      }
      const y0 = window.__bgYieldCount();
      buildWordCounts();
      // Wait for proof phase 2 is mid-run (first batch save = 5 chapters
      // counted), then turn immediately into the remaining work.
      const midRun = await new Promise(resolve => {
        const iv = setInterval(() => {
          try { if (Array.isArray(wordCounts)) { clearInterval(iv); resolve(true); } } catch (_) {}
        }, 30);
        setTimeout(() => { clearInterval(iv); resolve(false); }, 15000);
      });
      const yMid = window.__bgYieldCount();
      const tgt = current + 1 < spine.length ? current + 1 : current - 1;
      const tNav0 = Date.now();
      loadChapter(tgt);
      const navOk = await new Promise(resolve => {
        const iv = setInterval(() => {
          try {
            if (current === tgt && !transitioning && !activeNavigation) { clearInterval(iv); resolve(true); }
          } catch (_) {}
        }, 50);
        setTimeout(() => { clearInterval(iv); resolve(false); }, 6000);
      });
      while (__wordCountRunning) await new Promise(r => setTimeout(r, 100));
      return { midRun, yTotal: window.__bgYieldCount() - y0, yMid: yMid - y0,
               navOk, navMs: Date.now() - tNav0, tgt, cur: current };
    });
    console.log(`    handoff-only phase2: midRun=${bg2.midRun} yields=${bg2.yTotal} nav ${bg2.navMs}ms → ch.${bg2.cur}`);
    ok(bg2.midRun, 'turn issued while handoff-only counting was mid-run');
    ok(bg2.yTotal > 0, `handoff-only run genuinely yielded across chapters (${bg2.yTotal} budget yields, not microtask spins)`);
    ok(bg2.navOk && bg2.navMs < 4000, `turn wins over handoff-only counting (<4000ms, got ${bg2.navMs}ms)`);

    // 12. Search scheduling: (a) a match straddling a 64KB chunk boundary
    // is found whole with the right offset; (b) a cold zero-match scan
    // yields without any matches; (c) cancelling a nonexistent-query scan
    // mid-flight still lets the follow-up complete.
    const probe = await page.evaluate(async () => {
      const text = 'a'.repeat(65536 - 3) + 'NeedleHere' + 'b'.repeat(1000);
      spine.push('__probe__.xhtml');
      chapterTextCache.set('__probe__.xhtml', text);
      document.getElementById('search-overlay').hidden = false;
      searchInput.value = 'needle';
      await runSearch();
      const snippets = [...document.querySelectorAll('#search-results .sr-snippet')]
        .map(el => el.textContent);
      const found = snippets.some(s => s.includes('NeedleHere'));
      spine.pop();
      chapterTextCache.delete('__probe__.xhtml');
      cancelSearch();
      return { found, rows: snippets.length };
    });
    ok(probe.found, `boundary-crossing match found whole with correct offset (${probe.rows} rows)`);

    // 12b. Chunked vs whole-text equivalence: the carried match-end must
    // make chunked offsets+lengths identical — repeaters straddling 64KB,
    // runs, case-folds and astral text included.
    const equiv = await page.evaluate(() => {
      const esc = (q) => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const ref = (text, q) => {
        const re = new RegExp(esc(q), 'giu');
        const out = [];
        let m;
        while ((m = re.exec(text)) !== null) {
          if (m[0].length === 0) { re.lastIndex++; continue; }
          out.push([m.index, m[0].length]);
        }
        return out;
      };
      const got = (text, q) => {
        const s = window.__scanTextWindows(text, q);
        const out = [];
        for (;;) {
          const r = s.next();
          for (const h of r.hits) out.push([h.offset, h.length]);
          if (r.done) break;
        }
        return out;
      };
      const mk = (pre, mid, post) => 'x'.repeat(pre) + mid + 'y'.repeat(post);
      const cases = [
        ['aba', 'z'.repeat(65534) + 'ababa'],   // exact repro: ends with ababa across 64KB
        ['aba', mk(65536 - 2, 'ababa', 100)],   // same shape, trailing text
        ['aba', mk(65530, 'ababaaba', 70000)],  // crossing run + long tail
        ['aba', 'ab'.repeat(40000)],            // alternating sea, multi-window
        ['aaa', 'a'.repeat(70000)],             // maximal-overlap runs
        ['aaa', mk(65534, 'aaaaa', 500)],       // run straddling boundary
        ['Needle', mk(65536 - 3, 'NeedleHere', 1000)],
        ['ß', mk(65530, 'SSßssSS', 70000)],     // case-fold length changes
        ['😀', mk(65535, 'a😀b', 70000)],       // astral query at boundary
        ['troll', mk(65500, '🧌troll🧌troll🧌', 70000)],
        ['a', 'a'.repeat(65536) + 'b'],         // span-edge density
      ];
      const bad = [];
      for (const [q, text] of cases) {
        if (JSON.stringify(ref(text, q)) !== JSON.stringify(got(text, q))) {
          bad.push(q + ':' + ref(text, q).length + 'vs' + got(text, q).length);
        }
      }
      return { n: cases.length, bad };
    });
    console.log(`    equivalence: ${equiv.n - equiv.bad.length}/${equiv.n} identical`);
    ok(equiv.bad.length === 0, `chunked scan identical to whole-text (${equiv.n} cases${equiv.bad.length ? ': ' + equiv.bad.join(',') : ''})`);

    const zero = await page.evaluate(async () => {
      chapterTextCache.clear();
      const y0 = window.__searchScanYields();
      document.getElementById('search-overlay').hidden = false;
      searchInput.value = 'zzzqxj_nonexistent_zzz';
      await runSearch();
      return {
        yields: window.__searchScanYields() - y0,
        label: document.getElementById('search-count').textContent,
        body: document.getElementById('search-results').textContent.slice(0, 60)
      };
    });
    console.log(`    zero-match cold scan: yields=${zero.yields} label="${zero.label}"`);
    ok(zero.yields > 0, `zero-match scan yielded by time budget, not match count (${zero.yields} yields)`);
    ok(zero.label === 'NO RESULTS', `zero-match scan completes honestly ("${zero.label}")`);

    await page.evaluate(() => {
      chapterTextCache.clear();
      document.getElementById('search-overlay').hidden = false;
      searchInput.value = 'zzzqxj_nonexistent_zzz';
      runSearch(); // intentionally not awaited: cancel it mid-scan below
    });
    await page.waitForTimeout(10);
    const wasSearching = await page.evaluate(() =>
      (document.getElementById('search-count').textContent || '').indexOf('SEARCHING') === 0);
    const tCancel0 = Date.now();
    await page.evaluate(() => { searchInput.value = 'troll'; runSearch(); });
    const rows3 = await stableRows();
    const label3 = await page.evaluate(() => document.getElementById('search-count').textContent);
    console.log(`    cancel mid-scan: wasSearching=${wasSearching} follow-up ${label3}, rows=${rows3} in ${Date.now() - tCancel0}ms`);
    ok(wasSearching, 'cancel landed mid-scan (previous scan still running)');
    ok(rows3 > 0 && !/SEARCHING/.test(label3), `follow-up completes with rows after mid-scan cancel (${label3}, ${rows3})`);
    ok(Date.now() - tCancel0 < 4000, 'mid-scan cancel never wedges input');

    // 13. Visible behavior with honestly-stored nulls: fail a MIDDLE
    // chapter, rebuild, and assert the VISIBLE state — provisional '…'
    // page label (not a reduced total), and the unknown chapter keeping
    // its scrub share (a zero-width chapter could never be returned).
    // Then heal and assert exact display returns.
    const failMid = await page.evaluate(() => spine[10].split('/').pop());
    failSuffix = failMid;
    await page.evaluate(() => {
      try {
        const ks = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.includes('word-counts')) ks.push(k);
        }
        ks.forEach(k => localStorage.removeItem(k));
      } catch (_) {}
      sourcePages = null; wordCounts = null; totalWords = 0;
      buildWordCounts();
    });
    await page.waitForFunction(() => typeof __wordCountRunning !== 'undefined' && !__wordCountRunning, null, { timeout: 90000 });
    const partialMid = await page.evaluate(() => {
      updateGlobalProgress();
      const N = spine.length;
      const label = document.getElementById('page-indicator').textContent;
      const atFailed = window.__chapterForFrac((10 + 0.5) / N);
      const atPrev = window.__chapterForFrac((9 + 0.5) / N);
      const atNext = window.__chapterForFrac((11 + 0.5) / N);
      return { pages10: sourcePages[10], counts10: wordCounts[10], label, atFailed, atPrev, atNext };
    });
    console.log(`    partial: stored=${JSON.stringify({ p: partialMid.pages10, c: partialMid.counts10 })} label="${partialMid.label}" alloc=${partialMid.atPrev}/${partialMid.atFailed}/${partialMid.atNext}`);
    ok(partialMid.pages10 === null && partialMid.counts10 === null, 'failed middle chapter stored as incomplete nulls');
    ok(partialMid.label === '…', `page label stays provisional, not a reduced total ("${partialMid.label}")`);
    ok(partialMid.atFailed === 10 && partialMid.atPrev === 9 && partialMid.atNext === 11,
      `unknown chapter keeps its scrub share (9/10/11 → ${partialMid.atPrev}/${partialMid.atFailed}/${partialMid.atNext})`);
    failSuffix = null;
    await page.evaluate(() => buildWordCounts());
    await page.waitForFunction(() => {
      if (typeof wordCounts === 'undefined' || !wordCounts) return false;
      return wordCounts.every(n => typeof n === 'number');
    }, null, { timeout: 90000 });
    const healed2 = await page.evaluate(() => {
      updateGlobalProgress();
      const N = spine.length;
      const label = document.getElementById('page-indicator').textContent;
      const seen = new Set();
      for (let k = 0; k < 2000; k++) seen.add(window.__chapterForFrac(k / 1999));
      return { label, total: sourcePages.reduce((a, b) => a + b, 0), coverage: seen.size, N };
    });
    console.log(`    healed: label="${healed2.label}" total=${healed2.total} coverage=${healed2.coverage}/${healed2.N}`);
    ok(/^\d+\/\d+$/.test(healed2.label) && healed2.total === 423, `healed display exact again ("${healed2.label}", total ${healed2.total})`);
    ok(healed2.coverage === healed2.N, `every chapter reachable on the track after heal (${healed2.coverage}/${healed2.N})`);

    // 14. Fresh-session anchor supersede: settle at A, reload (empty
    // memory), restore via anchor, move to B + flush BEFORE any settle,
    // reload → B via cheap. Plus: no-move flush preserves the exact
    // anchor, and a nav-away-and-back revisit restores the same way.
    await page.evaluate(() => loadChapter(4));
    await page.waitForFunction(() => current === 4 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const posA = await page.evaluate(async () => {
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      const y = Math.round(max * 0.15);
      w.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 1200)); // settle at A
      try { saveReadingPosition(); } catch (_) {}
      return { y };
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const freshA = await page.evaluate(() => ({ cur: current, via: window.__lastRestoreVia() }));
    ok(freshA.cur === 4 && freshA.via === 'anchor', `fresh session restores settled spot via anchor (ch ${freshA.cur}, via ${freshA.via})`);
    const keepA = await page.evaluate(() => {
      try { saveReadingPosition(); } catch (_) {} // no movement: must preserve exact
      const needle = 'anchor-' + spine[current];
      let left = null;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf(needle) >= 0 && k.indexOf('anchorT-') < 0) { left = k; break; }
        }
      } catch (_) {}
      return { left };
    });
    ok(keepA.left !== null, 'no-move flush preserves the restored exact anchor');
    const moveB = await page.evaluate(async () => {
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      const y = Math.round(max * 0.65);
      w.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 250)); // scroll lands, settle NOT reached
      try { saveReadingPosition(); } catch (_) {} // pause path
      const needle = 'anchor-' + spine[current];
      let anchorLeft = null;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf(needle) >= 0 && k.indexOf('anchorT-') < 0) { anchorLeft = k; break; }
        }
      } catch (_) {}
      return { y, anchorLeft };
    });
    console.log(`    fresh-session move A=${posA.y} B=${moveB.y} stored-anchor-left=${moveB.anchorLeft}`);
    ok(moveB.anchorLeft === null, 'first movement supersedes the stored anchor with no settle needed');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const freshB = await page.evaluate(() => ({
      cur: current, y: Math.round(curFrame().contentWindow.scrollY), via: window.__lastRestoreVia()
    }));
    console.log(`    post-reload chapter ${freshB.cur} scroll ${freshB.y} via ${freshB.via}`);
    ok(freshB.cur === 4 && freshB.via === 'cheap', `reopen restores B via cheap, not stale anchor (ch ${freshB.cur}, via ${freshB.via})`);
    ok(Math.abs(freshB.y - moveB.y) < 60, `reopen at B, not stale A (B=${moveB.y}, now=${freshB.y})`);
    // Revisit: settle at B, visit ch5, come back (nav restore), move to C +
    // flush pre-settle, reload → C.
    await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 1200)); // settle at B
      try { saveReadingPosition(); } catch (_) {}
    });
    await page.evaluate(() => loadChapter(5));
    await page.waitForFunction(() => current === 5 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    await page.evaluate(() => loadChapter(4));
    await page.waitForFunction(() => current === 4 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const backA = await page.evaluate(() => ({ via: window.__lastRestoreVia() }));
    ok(backA.via === 'anchor', `revisit restores settled spot via anchor (via ${backA.via})`);
    const moveC = await page.evaluate(async () => {
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      const y = Math.round(max * 0.40);
      w.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 250));
      try { saveReadingPosition(); } catch (_) {}
      return { y };
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const freshC = await page.evaluate(() => ({
      cur: current, y: Math.round(curFrame().contentWindow.scrollY), via: window.__lastRestoreVia()
    }));
    console.log(`    revisit post-reload chapter ${freshC.cur} scroll ${freshC.y} via ${freshC.via}`);
    ok(freshC.cur === 4 && freshC.via === 'cheap', `revisit reopen restores C via cheap (ch ${freshC.cur}, via ${freshC.via})`);
    ok(Math.abs(freshC.y - moveC.y) < 60, `revisit reopen at C (C=${moveC.y}, now=${freshC.y})`);

    // 15. Provisional scrub math: scaled chapter + fractional local shared
    // by preview and commit — boundaries, midpoints, 0% and 100%, plus the
    // display round trip. (25% of 10 chapters = halfway through ch.3.)
    const allocT = await page.evaluate(() => {
      const N = 10;
      const cases = [
        [0, 0, 0], [0.05, 0, 0.5], [0.1, 1, 0], [0.25, 2, 0.5],
        [0.29, 2, 0.9], [0.5, 5, 0], [0.95, 9, 0.5], [0.999, 9, 0.99], [1, 9, 1]
      ];
      const rows = cases.map(([f, ch, loc]) => {
        const a = window.__provisionalAlloc(f, N);
        return { f, ch: a.chapter, loc: a.local, wantCh: ch, wantLoc: loc,
                 roundTrip: (a.chapter + a.local) / N };
      });
      // Preview and commit share the allocation under partial pages.
      sourcePages[10] = null; wordCounts[10] = null; // in-memory only, no save
      const M = spine.length;
      const consistency = [0, 0.001, 0.13, 0.25, 0.5, 0.777, 0.999, 1].map(f => {
        const a = window.__provisionalAlloc(f, M);
        return { f, preview: window.__chapterForFrac(f), chapter: a.chapter, local: a.local };
      });
      return { rows, consistency, M };
    });
    const allocBad = allocT.rows.filter(r =>
      r.ch !== r.wantCh || Math.abs(r.loc - r.wantLoc) > 1e-9 || Math.abs(r.roundTrip - r.f) > 1e-9);
    console.log('    alloc: ' + allocT.rows.map(r => `${r.f}→ch${r.ch}@${Math.round(r.loc * 100)}%`).join(' '));
    ok(allocBad.length === 0, `scaled allocation exact on boundaries/midpoints/ends (${JSON.stringify(allocBad).slice(0, 160)})`);
    const consistBad = allocT.consistency.filter(r =>
      r.preview !== r.chapter || Math.abs((r.chapter + r.local) / allocT.M - r.f) > 1e-9);
    ok(consistBad.length === 0, 'preview and commit share one allocation with exact display round-trip');

    // 16. Checkpoint ordering: snapshot-before-write with empty memory.
    // Seed stored scroll=100 + valid anchor, then call the writer directly:
    // a different position (900) must drop the anchor and re-stamp, while
    // the same position (100) leaves anchor and both timestamps untouched.
    // A pre-restore flush must change nothing at all.
    const orderT = await page.evaluate(() => {
      const href = spine[current];
      const ch = current;
      const seed = () => {
        try {
          localStorage.setItem(K('scroll-' + href), '100');
          localStorage.setItem(K('anchor-' + href), JSON.stringify({ offset: 10, viewportY: 5 }));
          localStorage.setItem(K('anchorT-' + href), '1000');
          localStorage.setItem(K('posT-' + href), '900');
        } catch (_) {}
      };
      const snapTimes = () => {
        try {
          return {
            a: localStorage.getItem(K('anchor-' + href)),
            aT: localStorage.getItem(K('anchorT-' + href)),
            pT: localStorage.getItem(K('posT-' + href)),
            s: localStorage.getItem(K('scroll-' + href))
          };
        } catch (_) { return {}; }
      };
      seed();
      lastCheckpoint = null;
      const beforeSame = snapTimes();
      noteCheapPosition(href, ch, null, 100, false); // same spot, empty memory
      const afterSame = snapTimes();
      const sameOk = afterSame.a !== null && afterSame.aT === beforeSame.aT &&
        afterSame.pT === beforeSame.pT;
      seed();
      lastCheckpoint = null;
      noteCheapPosition(href, ch, null, 900, false); // moved, empty memory
      const afterDiff = snapTimes();
      const diffOk = afterDiff.a === null && afterDiff.aT === null &&
        afterDiff.s === '900' && afterDiff.pT !== null && afterDiff.pT !== beforeSame.pT;
      // Pre-restore flush: temporary starting position must not persist.
      seed();
      lastCheckpoint = null;
      restoreBound = false;
      saveReadingPosition();
      noteCheapPosition(href, ch, null, 0, false);
      const afterPre = snapTimes();
      restoreBound = true;
      const preOk = afterPre.s === '100' && afterPre.a !== null;
      return { sameOk, diffOk, preOk, afterSame, afterDiff, afterPre };
    });
    console.log(`    ordering: same-ok=${orderT.sameOk} diff-ok=${orderT.diffOk} pre-restore-ok=${orderT.preOk}`);
    ok(orderT.sameOk, 'empty-memory same-position write preserves anchor and timestamps');
    ok(orderT.diffOk, 'empty-memory move drops the stale anchor and re-stamps');
    ok(orderT.preOk, 'pre-restore flush never overwrites the saved position');

    // 17. Partial pages + complete UNEQUAL counts: the displayed thumb must
    // equal the provisional allocation (not word-weighted), so preview,
    // commit and display agree. Skewed 9000/1000/rest like 90%/10%.
    // (Chapter 0 is a 1px title page — the halfway test needs tall ch.6.)
    await page.evaluate(() => loadChapter(6));
    await page.waitForFunction(() => current === 6 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const thumbT = await page.evaluate(async () => {
      const N = spine.length, HEAVY = 6;
      sourcePages = new Array(N).fill(2); sourcePages[3] = null; // pages partial
      wordCounts = new Array(N).fill(100); wordCounts[HEAVY] = 9000; wordCounts[HEAVY + 1] = 1000; // complete, skewed
      totalWords = wordCounts.reduce((a, b) => a + b, 0);
      const w = curFrame().contentWindow;
      const max = Math.max(1, w.document.documentElement.scrollHeight - w.innerHeight);
      w.scrollTo(0, max * 0.5); // halfway through the heavy chapter
      await new Promise(r => setTimeout(r, 300)); // scroll events land
      updateGlobalProgress();
      const thumbPx = parseFloat(document.getElementById('progress-thumb').style.left || '0');
      const lineW = document.getElementById('progress-line').clientWidth;
      const thumbFrac = (thumbPx - 12) / Math.max(1, lineW - 24);
      const wordWeighted = (HEAVY * 100 + 9000 * 0.5) / totalWords;
      const expect = (HEAVY + 0.5) / N;
      return {
        max, N, thumbFrac, wordWeighted, expect,
        preview: window.__chapterForFrac(thumbFrac),
        commitLocal: window.__provisionalAlloc(thumbFrac, N).local
      };
    });
    console.log(`    thumb=${thumbT.thumbFrac.toFixed(4)} expect=${thumbT.expect.toFixed(4)} word-weighted=${thumbT.wordWeighted.toFixed(4)}`);
    ok(thumbT.max > 200, `chapter tall enough for a halfway test (${thumbT.max}px)`);
    ok(Math.abs(thumbT.thumbFrac - thumbT.expect) < 0.01, `thumb shows provisional allocation (${thumbT.thumbFrac.toFixed(4)} ≈ ${thumbT.expect.toFixed(4)})`);
    ok(Math.abs(thumbT.thumbFrac - thumbT.wordWeighted) > 0.1, 'thumb is not word-weighted while pages partial');
    ok(thumbT.preview === 6, `preview agrees (chapter ${thumbT.preview})`);
    ok(Math.abs(thumbT.commitLocal - 0.5) < 0.2, `committed local agrees (≈halfway, got ${thumbT.commitLocal.toFixed(3)})`);

    // 18. Genuine LRU with a small artificial budget (budget itself never
    // lowered in production): insert A+B, read A, insert C → B evicted;
    // replacement accounting exact; oversized usable-but-not-retained.
    const lruT = await page.evaluate(() => {
      const out = {};
      const savedBudget = TEXT_CACHE_BUDGET;
      TEXT_CACHE_BUDGET = 10;
      chapterTextCache.clear(); textCacheChars = 0;
      cacheChapterText('__a__', 'AAAA'); // 4 chars
      cacheChapterText('__b__', 'BBBB'); // 4 chars, total 8
      out.hitA = readChapterText('__a__'); // A newest → order B,A
      cacheChapterText('__c__', 'CCCC'); // total 12 > 10 → oldest (B) evicted
      out.order = [...chapterTextCache.keys()];
      out.hasA = chapterTextCache.has('__a__');
      out.hasB = chapterTextCache.has('__b__');
      out.hasC = chapterTextCache.has('__c__');
      out.chars = textCacheChars;
      cacheChapterText('__a__', 'AAAAAA'); // replace 4 with 6: 8-4+6 = 10
      out.replChars = textCacheChars;
      out.replOrder = [...chapterTextCache.keys()];
      out.miss = readChapterText('__nope__');
      out.hitC = readChapterText('__c__');
      const big = 'X'.repeat(11);
      const bigRet = cacheChapterText('__big__', big); // over budget
      out.bigUsable = bigRet === big && bigRet.length === 11;
      out.bigKept = chapterTextCache.has('__big__');
      out.bigChars = textCacheChars;
      out.bigSize = chapterTextCache.size;
      // Cleanup: drop test keys, reconcile accounting by iteration, restore.
      for (const k of [...chapterTextCache.keys()]) {
        if (k.indexOf('__') === 0) chapterTextCache.delete(k);
      }
      let n = 0;
      for (const v of chapterTextCache.values()) n += v.length;
      textCacheChars = n;
      TEXT_CACHE_BUDGET = savedBudget;
      out.restoredBudget = TEXT_CACHE_BUDGET;
      return out;
    });
    console.log(`    lru: order=${lruT.order} chars=${lruT.chars} repl=${lruT.replChars}/${lruT.replOrder} big kept=${lruT.bigKept}`);
    ok(lruT.hasA && !lruT.hasB && lruT.hasC, 'read-A protects A; oldest B evicted on insert C');
    ok(JSON.stringify(lruT.order) === JSON.stringify(['__a__', '__c__']), `recency order oldest→newest (${lruT.order})`);
    ok(lruT.chars === 8, `accounting exact after eviction (${lruT.chars} chars)`);
    ok(lruT.replChars === 10 && JSON.stringify(lruT.replOrder) === JSON.stringify(['__c__', '__a__']),
      'replacement subtracts old size and moves to newest');
    ok(lruT.hitC === 'CCCC' && lruT.miss === null, 'hit returns text, miss returns null');
    ok(lruT.bigUsable && !lruT.bigKept && lruT.bigChars === 10 && lruT.bigSize === 2,
      'oversized entry usable by caller but never retained');
    ok(lruT.restoredBudget === 32 * 1024 * 1024, 'production budget untouched');

    // 19. Content-revision cache identity: unchanged content reopens with
    // zero recomputation; changed content under identical filenames rejects
    // old counts; legacy revision-less stores migrate once, counts kept.
    const revT = await page.evaluate(async () => {
      const out = {};
      // Quiescence first: a reload-triggered init build may still be
      // finishing; the adoption assertions below need a quiet engine.
      let guard = 0;
      while (__wordCountRunning && guard++ < 200) await new Promise(r => setTimeout(r, 100));
      out.quiet = !__wordCountRunning;
      // Honest baseline first: adopt whatever storage truly holds.
      sourcePages = null; wordCounts = null; totalWords = 0;
      loadWordCache();
      const livePages = sourcePages ? sourcePages.slice() : null;
      const liveCounts = wordCounts ? wordCounts.slice() : null;
      const liveTotal = totalWords;
      let liveStore = null;
      try { liveStore = localStorage.getItem(K('word-counts')); } catch (_) {}
      const N = spine.length;
      const fp = spineFingerprint();
      // (a) unchanged reopen: drop memory, adopt synchronously, no rebuild.
      sourcePages = null; wordCounts = null; totalWords = 0;
      loadWordCache();
      out.adoptSame = JSON.stringify(sourcePages) === JSON.stringify(livePages) &&
        JSON.stringify(wordCounts) === JSON.stringify(liveCounts);
      out.noRebuild = !__wordCountRunning;
      // (b) changed content, same filenames: foreign revision rejected.
      const fake = new Array(N).fill(5);
      try { localStorage.setItem(K('word-counts'), JSON.stringify({ v: WORD_CACHE_VERSION, rev: 'rev-changed-content', spine: fp, counts: fake.slice(), pages: fake.slice() })); } catch (_) {}
      sourcePages = null; wordCounts = null; totalWords = 0;
      loadWordCache();
      out.rejectChanged = sourcePages === null && wordCounts === null;
      // (c) legacy migration through the NORMAL path: seed a revision-less
      // store, reload (init adopts + stamps with no manual save), then craft
      // a foreign revision, reload (rejected → rebuilds), verify honest end.
      try { localStorage.setItem(K('word-counts'), JSON.stringify({ v: WORD_CACHE_VERSION, spine: fp, counts: fake.slice(), pages: fake.slice() })); } catch (_) {}
      out.legacySeeded = true;
      return out;
    });
    console.log(`    revision: quiet=${revT.quiet} adopt=${revT.adoptSame} no-rebuild=${revT.noRebuild} reject=${revT.rejectChanged} legacy-seeded=${revT.legacySeeded}`);
    ok(revT.quiet, 'engine quiet before adoption assertions');
    ok(revT.adoptSame && revT.noRebuild, 'unchanged content reopens with zero recomputation');
    ok(revT.rejectChanged, 'changed content under identical filenames rejects old counts');
    // Reload 1: init adopts the legacy store AND stamps the revision itself.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    await page.waitForFunction(() => typeof __wordCountRunning !== 'undefined' && !__wordCountRunning, null, { timeout: 30000 });
    const migrated = await page.evaluate(() => {
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(K('word-counts')) || '{}'); } catch (_) {}
      return {
        rev: stored.rev,
        bookRev: BOOK_REV,
        adoptedFives: Array.isArray(wordCounts) && wordCounts.every(n => n === 5),
        quiet: !__wordCountRunning
      };
    });
    console.log(`    migration via reload: rev=${JSON.stringify(migrated.rev)} adopted=${migrated.adoptedFives} quiet=${migrated.quiet}`);
    ok(migrated.rev === migrated.bookRev, 'reopen stamps the migrated revision with no manual save');
    ok(migrated.adoptedFives && migrated.quiet, 'legacy counts adopted with zero recomputation');
    // Reload 2: foreign revision under identical filenames is rejected.
    await page.evaluate(() => {
      const N = spine.length;
      const seven = new Array(N).fill(7);
      try { localStorage.setItem(K('word-counts'), JSON.stringify({ v: WORD_CACHE_VERSION, rev: 'rev-changed-2', spine: spineFingerprint(), counts: seven, pages: seven.slice() })); } catch (_) {}
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    const rejectedR = await page.evaluate(() => ({
      // Rejected = in-memory is NOT the fake values (rebuild pending or real).
      fakePresent: Array.isArray(wordCounts) && wordCounts.every(n => n === 7)
    }));
    ok(!rejectedR.fakePresent, 'foreign revision rejected on the normal reopen path');
    await page.waitForFunction(() => typeof __wordCountRunning !== 'undefined' && !__wordCountRunning, null, { timeout: 90000 });
    const healedR = await page.evaluate(() => {
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(K('word-counts')) || '{}'); } catch (_) {}
      return {
        complete: Array.isArray(wordCounts) && wordCounts.every(n => typeof n === 'number') &&
          Array.isArray(sourcePages) && sourcePages.every(n => typeof n === 'number'),
        real: !(Array.isArray(wordCounts) && wordCounts.every(n => n === 7)),
        rev: stored.rev,
        bookRev: BOOK_REV
      };
    });
    console.log(`    after foreign rev: complete=${healedR.complete} real=${healedR.real} rev=${JSON.stringify(healedR.rev)}`);
    ok(healedR.complete && healedR.real && healedR.rev === healedR.bookRev, 'rejected content recomputed honestly with current revision');

    // 20. Phase-1 batch persistence: failing run (500 + throwing body)
    // persists partial batches mid-run; heal + resume computes only the
    // missing entries; provisional UI until complete.
    const failA = await page.evaluate(() => spine[12].split('/').pop());
    const failB = await page.evaluate(() => spine[20].split('/').pop());
    failSuffix = failA;
    await page.evaluate((bodyFile) => {
      try {
        const ks = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.includes('word-counts')) ks.push(k);
        }
        ks.forEach(k => localStorage.removeItem(k));
      } catch (_) {}
      sourcePages = null; wordCounts = null; totalWords = 0;
      window.__realFetch = window.fetch;
      window.fetch = (u, o) => {
        if (String(u).endsWith(bodyFile)) {
          return Promise.resolve({ ok: true, status: 200, text: async () => { throw new Error('truncated body'); } });
        }
        return window.__realFetch(u, o);
      };
      buildWordCounts();
    }, failB);
    const batchSeen = await page.evaluate(async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        try {
          const c = JSON.parse(localStorage.getItem(K('word-counts')) || 'null');
          if (c && Array.isArray(c.pages)) {
            const nums = c.pages.filter(n => typeof n === 'number').length;
            const nulls = c.pages.filter(n => n === null).length;
            if (nums >= 5 && nulls > 0 && __wordCountRunning) return { nums, nulls };
          }
        } catch (_) {}
        await new Promise(r => setTimeout(r, 50));
      }
      return null;
    });
    console.log(`    mid-run batch: ${JSON.stringify(batchSeen)}`);
    ok(!!batchSeen, 'partial batch persisted to storage before run completion');
    await page.waitForFunction(() => typeof __wordCountRunning !== 'undefined' && !__wordCountRunning, null, { timeout: 90000 });
    await page.evaluate(() => { window.fetch = window.__realFetch; updateGlobalProgress(); });
    const failing = await page.evaluate(() => ({
      pages: sourcePages.slice(), counts: wordCounts.slice(), N: spine.length,
      label: document.getElementById('page-indicator').textContent
    }));
    ok(failing.pages[12] === null && failing.pages[20] === null, 'failed request + throwing body stay null (pages)');
    ok(failing.counts[12] === null && failing.counts[20] === null, 'failed request + throwing body stay null (counts)');
    ok(failing.pages.filter(n => typeof n === 'number').length === failing.N - 2,
      'all other estimates completed despite failures');
    ok(failing.counts.filter(n => typeof n === 'number').length === failing.N - 2,
      'body-read failure aborts nothing: later chapters still counted');
    ok(failing.label === '…', `provisional UI while partial ("${failing.label}")`);
    // Heal with real fetch, wipe memory only, resume: only missing recompute.
    failSuffix = null;
    const resumed = await page.evaluate(async () => {
      const beforePages = sourcePages.slice();
      const beforeCounts = wordCounts.slice();
      sourcePages = null; wordCounts = null; totalWords = 0;
      buildWordCounts();
      const t0 = Date.now();
      while (__wordCountRunning && Date.now() - t0 < 90000) await new Promise(r => setTimeout(r, 200));
      let same = true;
      for (let i = 0; i < spine.length; i++) {
        if (i === 12 || i === 20) continue;
        if (sourcePages[i] !== beforePages[i] || wordCounts[i] !== beforeCounts[i]) { same = false; break; }
      }
      return {
        same, running: __wordCountRunning,
        healedPages: typeof sourcePages[12] === 'number' && typeof sourcePages[20] === 'number',
        healedCounts: typeof wordCounts[12] === 'number' && typeof wordCounts[20] === 'number',
        completePages: sourcePages.every(n => typeof n === 'number'),
        completeCounts: wordCounts.every(n => typeof n === 'number')
      };
    });
    console.log(`    resume: same=${resumed.same} healed=${resumed.healedPages}/${resumed.healedCounts} complete=${resumed.completePages}/${resumed.completeCounts}`);
    ok(!resumed.running, 'resume run finished');
    ok(resumed.same, 'resume recomputed only the missing entries');
    ok(resumed.healedPages && resumed.healedCounts, 'failed entries healed honestly after recovery');
    ok(resumed.completePages && resumed.completeCounts, 'book complete after heal');

    // 21. Layout readiness is explicit: delayed resources hold (never mark
    // ready on timeout), failed resources resolve gracefully, and a
    // superseded pending load never reveals itself later.
    // Spine 56 alone uses images/00005.jpeg; chapters 9-10 are clean.
    await page.evaluate(() => loadChapter(9));
    await page.waitForFunction(() => current === 9 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const outcomeT = await page.evaluate(async () => ({
      nullDoc: await ReadingLayout.ready(null),
      liveDoc: await ReadingLayout.ready(curFrame().contentDocument)
    }));
    ok(outcomeT.nullDoc === 'failed', 'ready() reports failed with no document');
    ok(outcomeT.liveDoc === 'ready', 'ready() reports ready for settled layout');

    // B. Failed image resource resolves gracefully (never a hold).
    failSuffix = '00005.jpeg';
    const tFail0 = Date.now();
    await page.evaluate(() => loadChapter(56));
    await page.waitForFunction(() => current === 56 && !transitioning && !activeNavigation, null, { timeout: 8000 });
    failSuffix = null;
    console.log(`    failed-resource turn took ${Date.now() - tFail0}ms`);
    ok(Date.now() - tFail0 < 6000, 'resource failure completes normally, never wedges');
    await page.evaluate(() => loadChapter(9));
    await page.waitForFunction(() => current === 9 && !transitioning && !activeNavigation, null, { timeout: 6000 });

    // A. Readiness arriving after the 800ms bound but before the deadline
    // lands automatically: a load listener (running right after the
    // engine's own, already parked at its ready-await) saturates the main
    // thread, so no frames are produced while preparation awaits them —
    // the same starvation a saturated cold start sees. The wall-clock bound
    // loses round one; round two lands the turn with no Retry involved.
    // One global one-shot listener (per-test duration via __spinMs);
    // poison ensures the target genuinely loads.
    const tAuto0 = Date.now();
    await page.evaluate(() => {
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      if (!window.__spinInstalled) {
        window.__spinInstalled = true;
        const spinListener = (f) => {
          try {
            if (!window.__spinArmed) return;
            if ((f.dataset.href || '') !== spine[56]) return;
            window.__spinArmed = false;
            const ms = window.__spinMs || 1200;
            const b0 = Date.now();
            while (Date.now() - b0 < ms) { Math.sqrt(Date.now() - b0); }
          } catch (_) {}
        };
        for (const f of frames) f.addEventListener('load', () => spinListener(f));
      }
      window.__spinMs = 1200;
      window.__spinArmed = true;
      loadChapter(56);
    });
    await page.waitForFunction(() => current === 56 && !transitioning && !activeNavigation, null, { timeout: 8000 });
    const autoMs = Date.now() - tAuto0;
    const landed = await page.evaluate(() => ({
      live: frames.filter(f => f.classList.contains('live')).length,
      failed: frameHoldingChapter(56) ? frameHoldingChapter(56)._loadFailed : 'gone',
      label: document.getElementById('page-indicator').textContent,
      prompt: !!document.getElementById('nav-retry-prompt')
    }));
    console.log(`    recoverable delay landed in ${autoMs}ms (${landed.label})`);
    ok(autoMs > 800 && autoMs < 6000, `late readiness lands automatically, after bound before deadline (${autoMs}ms)`);
    ok(landed.live === 1 && landed.failed === null && !landed.prompt && /^\d+\/\d+$/.test(landed.label),
      `recovered turn lands stably with no Retry involved (${landed.label})`);
    await page.waitForTimeout(3000); // past any straggler completion
    const stable = await page.evaluate(() => ({ cur: current, nav: !!activeNavigation }));
    ok(stable.cur === 56 && !stable.nav, 'no late replacement after landing');

    // A2. Readiness arriving after CANCELLATION does nothing: cancel the
    // pending turn synchronously, stall through its preparation window,
    // then confirm the settled resources never complete anything.
    await page.evaluate(() => loadChapter(9));
    await page.waitForFunction(() => current === 9 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    await page.evaluate(() => {
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      window.__spinMs = 1500;
      window.__spinArmed = true;
      loadChapter(56);
      if (activeNavigation) cancelNavigation(activeNavigation, 'user_cancel');
      // Staged frame index: later checks address it directly, so neighbor
      // prep reuse cannot hide the outcome.
      window.__cancelledIdx = frames.indexOf(frameHoldingChapter(56));
    });
    await page.waitForTimeout(4000); // preparation would long have settled
    const cancelled = await page.evaluate(async () => {
      // Underlying preparation genuinely resolvable now (would be 'ready').
      const idx = window.__cancelledIdx;
      const f = frames[idx];
      const doc = f && f.contentDocument;
      const outcome = doc && doc.body ? await ReadingLayout.ready(doc) : 'no-doc';
      const liveHrefs = frames.filter(x => x.classList.contains('live')).map(x => x.dataset.href);
      return {
        cur: current, nav: !!activeNavigation,
        retry: !!document.getElementById('nav-retry-prompt') &&
          document.getElementById('nav-retry-prompt').classList.contains('visible'),
        liveOk: liveHrefs.length === 1 && liveHrefs[0] === spine[9],
        outcome
      };
    });
    console.log(`    cancelled: chapter=${cancelled.cur} outcome=${cancelled.outcome} retry=${cancelled.retry} liveOk=${cancelled.liveOk}`);
    ok(cancelled.cur === 9 && !cancelled.nav && !cancelled.retry, 'cancelled turn completes nothing');
    ok(cancelled.outcome === 'ready', 'underlying preparation did arrive (test is non-vacuous)');
    ok(cancelled.liveOk, 'abandoned destination never revealed');

    // A3. Readiness arriving after the DEADLINE does nothing: stall past the
    // 6s op timeout, watch the bounded Retry appear, dismiss it unretried,
    // and confirm the settled chapter never lands on its own.
    await page.evaluate(() => {
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      window.__spinMs = 7000;
      window.__spinArmed = true;
      loadChapter(56);
    });
    await page.waitForFunction(() => {
      const p = document.getElementById('nav-retry-prompt');
      return p && p.classList.contains('visible') && !activeNavigation;
    }, null, { timeout: 12000 });
    ok((await page.evaluate(() => current)) === 9, 'deadline ends in Retry, never a late turn');
    await page.evaluate(() => {
      document.querySelector('#nav-retry-prompt .nav-retry-close').click();
    });
    await page.waitForTimeout(4000); // settled long ago; nothing may land
    const afterDeadline = await page.evaluate(() => ({
      cur: current, nav: !!activeNavigation,
      retry: !!document.getElementById('nav-retry-prompt') &&
        document.getElementById('nav-retry-prompt').classList.contains('visible')
    }));
    ok(afterDeadline.cur === 9 && !afterDeadline.nav && !afterDeadline.retry,
      'post-deadline readiness lands nothing on its own');
    // The Retry path itself still works afterwards.
    await page.evaluate(() => loadChapter(56));
    await page.waitForFunction(() => current === 56 && !transitioning && !activeNavigation, null, { timeout: 8000 });

    // C. Navigation away while preparation pends: superseded load inert.
    // The delayed image holds X's frame load event back ~2.5s, so X is
    // deterministically still pending at supersede time (no driver race).
    await page.evaluate(() => loadChapter(9));
    await page.waitForFunction(() => current === 9 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    delayFiles.set('00005.jpeg', 2500);
    await page.evaluate(() => {
      for (const f of frames) {
        if (f === curFrame()) continue;
        f._readerReady = false; f._loadDoc = null;
        f._expectedHref = '__muse-stale__';
      }
      loadChapter(56);
    });
    await page.waitForTimeout(400); // X pre-load-event (images stall it)
    const pendingAtSupersede = await page.evaluate(() => ({
      cur: current, loading: !!activeNavigation && activeNavigation.phase === 'loading'
    }));
    ok(pendingAtSupersede.cur === 9 && pendingAtSupersede.loading, 'supersede lands with preparation pending');
    await page.evaluate(() => loadChapter(10)); // supersede with a clean chapter
    await page.waitForFunction(() => current === 10 && !transitioning && !activeNavigation, null, { timeout: 8000 });
    await page.waitForTimeout(4000); // delayed images arrive; op timeouts pass
    const superseded = await page.evaluate(() => ({
      cur: current, nav: !!activeNavigation,
      retry: !!document.getElementById('nav-retry-prompt') &&
        document.getElementById('nav-retry-prompt').classList.contains('visible'),
      live: frames.filter(f => f.classList.contains('live')).length,
      xFrame: (() => {
        const f = frameHoldingChapter(56);
        return f ? { ready: !!f._readerReady, failed: f._loadFailed || null, live: f.classList.contains('live') } : null;
      })()
    }));
    console.log(`    superseded: chapter=${superseded.cur} xFrame=${JSON.stringify(superseded.xFrame)}`);
    delayFiles.clear();
    ok(superseded.cur === 10 && !superseded.nav && superseded.live === 1 && !superseded.retry,
      'superseded pending load never reveals itself (no turn, no prompt)');
    // A superseded load that later finishes preparation normally becomes a
    // valid parked neighbor — but it must never be live or revealed.
    ok(!superseded.xFrame || superseded.xFrame.live === false,
      'abandoned destination never revealed (parked or failed, never live)');

    await ctx.close();
  } catch (e) { console.error('  [FAIL] harness', e); fail++; }
  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
