#!/usr/bin/env node
// Muse/verification/verify-muse-three-frames.cjs
// Both-neighbor sliding window: three reusable frames (prev/current/next),
// sequential prep after settle, rotation on turns, parking discipline.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');

const PORT = 8794;
const ROOT_DIR = path.resolve(__dirname, '..');

function serve() {
  return http.createServer((req, res) => {
    const rawPath = decodeURIComponent(req.url.split('?')[0]);
    const safe = path.normalize(rawPath).replace(/^(\.\.[\/\\])+/, '');
    const fp = path.join(ROOT_DIR, safe);
    if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      const ext = path.extname(fp).toLowerCase();
      const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.xhtml': 'application/xhtml+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.opf': 'application/xml', '.ncx': 'application/xml' }[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(fp).pipe(res);
    } else { res.writeHead(404); res.end('nf:' + safe); }
  });
}

(async () => {
  const server = serve();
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
    await page.goto(`http://127.0.0.1:${PORT}/HP-Library/reader.html?book=maleficent&root=../verification/books/`, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning, null, { timeout: 15000 });
    ok(true, 'initial load ready');

    // 1. Three frames, exactly one live.
    const f1 = await page.evaluate(() => ({
      n: frames.length,
      live: frames.filter(f => f.classList.contains('live')).length,
      liveIsCur: curFrame().classList.contains('live')
    }));
    ok(f1.n === 3 && f1.live === 1 && f1.liveIsCur, `three frames, exactly one live (n=${f1.n} live=${f1.live})`);

    // 2. Jump mid-book; both neighbors prepared sequentially after settle.
    await page.evaluate(() => loadChapter(5));
    await page.waitForFunction(() => current === 5 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    await page.waitForFunction(() => !!frameForChapter(6) && !!frameForChapter(4), null, { timeout: 10000 });
    const nb = await page.evaluate(() => ({
      next: !!frameForChapter(current + 1),
      prev: !!frameForChapter(current - 1),
      liveCount: frames.filter(f => f.classList.contains('live')).length
    }));
    ok(nb.next && nb.prev && nb.liveCount === 1, 'both neighbors laid out after settle, still one live');

    // 3. Backward swipe from prepared neighbor: ready immediately, no loading.
    const backPhase = await page.evaluate(() => {
      beginSlide(-1, 80);
      const ready = activeNavigation && activeNavigation.phase === 'dragging' &&
        activeNavigation.toFrame._readerReady;
      commitSlide(-1);
      const phase = activeNavigation && activeNavigation.phase;
      return { ready: !!ready, phase };
    });
    ok(backPhase.ready && backPhase.phase === 'settling', `backward swipe starts ready, straight to settling (phase=${backPhase.phase})`);
    await page.waitForFunction(() => current === 4 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    ok(true, 'backward turn completed to chapter 4');

    // 4. Forward swipe likewise ready (neighbor prepared while reading 4).
    await page.waitForFunction(() => !!frameForChapter(5), null, { timeout: 10000 });
    const fwdPhase = await page.evaluate(() => {
      beginSlide(1, -80);
      const ready = activeNavigation && activeNavigation.phase === 'dragging' &&
        activeNavigation.toFrame._readerReady;
      commitSlide(1);
      return { ready: !!ready, phase: activeNavigation && activeNavigation.phase };
    });
    ok(fwdPhase.ready && fwdPhase.phase === 'settling', `forward swipe starts ready (phase=${fwdPhase.phase})`);
    await page.waitForFunction(() => current === 5 && !transitioning && !activeNavigation, null, { timeout: 6000 });

    // 5. Parked geometry: non-live neighbors offscreen, invisible.
    const park = await page.evaluate(() => frames.filter(f => f !== curFrame()).map(f => ({
      t: f.style.transform, o: f.style.opacity, pe: f.style.pointerEvents || 'css'
    })));
    ok(park.every(p => p.o === '0' && /translateX\((100%|-100%)\)/.test(p.t)),
      `idle neighbors parked offscreen + hidden (${JSON.stringify(park.map(p => p.t))})`);

    // 6. Rotation: turn forward twice; window follows (prev/cur/next track).
    await page.evaluate(() => loadChapter(8));
    await page.waitForFunction(() => current === 8 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    await page.waitForFunction(() => !!frameForChapter(9) && !!frameForChapter(7), null, { timeout: 10000 });
    const rot = await page.evaluate(() => ({
      chapters: frames.map(f => { const h = f._expectedHref || ''; const i = spine.indexOf(h); return i; }).sort((a, b) => a - b).join(','),
      cur: current
    }));
    ok(rot.chapters === '7,8,9', `window rotated to 7,8,9 around current (got ${rot.chapters})`);

    // 7. Book start: no previous neighbor; backward swipe is a safe no-op.
    await page.evaluate(() => loadChapter(0));
    await page.waitForFunction(() => current === 0 && !transitioning && !activeNavigation, null, { timeout: 6000 });
    const edge = await page.evaluate(() => {
      beginSlide(-1, 80);
      const noOp = !activeNavigation;
      if (activeNavigation && activeNavigation.phase === 'dragging') commitSlide(0);
      return { noOp };
    });
    ok(edge.noOp, 'backward swipe at chapter 0 is a safe no-op');
    await page.waitForFunction(() => !!frameForChapter(1), null, { timeout: 10000 });
    const edgeFwd = await page.evaluate(() => !!frameForChapter(1) && !frameForChapter(-1));
    ok(edgeFwd, 'only forward neighbor prepared at book start');

    await ctx.close();
  } catch (e) { console.error('  [FAIL] harness', e); fail++; }
  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
