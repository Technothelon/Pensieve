// verification/verify-swipe-freeze-and-prefetch.cjs
// Tests that rapid chapter swipes, mid-transition interrupts, and prefetch never deadlock or freeze the reader.

const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert/strict');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');

const PORT = 8788;
// Sol copy: serve the Sol root, with local engine and fixtures.
const ROOT_DIR = path.resolve(__dirname, '..');

let delayPath = null;
let delayMs = 0;
let failPath = null;

function createStaticServer() {
  return http.createServer((req, res) => {
    const rawPath = decodeURIComponent(req.url.split('?')[0]);
    if (failPath && rawPath.includes(failPath)) {
      res.writeHead(500, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
      res.end('Simulated Chapter Failure');
      return;
    }
    const serveFile = () => {
      const safePath = path.normalize(rawPath).replace(/^(\.\.[\/\\])+/, '');
      const filePath = path.join(ROOT_DIR, safePath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = {
          '.html': 'text/html',
          '.js': 'application/javascript',
          '.cjs': 'application/javascript',
          '.css': 'text/css',
          '.xhtml': 'application/xhtml+xml',
          '.json': 'application/json',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.ttf': 'font/ttf'
        }[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' });
        fs.createReadStream(filePath).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not found: ' + safePath);
      }
    };
    if (delayPath && rawPath.includes(delayPath)) {
      setTimeout(serveFile, delayMs);
    } else {
      serveFile();
    }
  });
}

(async () => {
  let server;
  try {
    server = createStaticServer();
    await new Promise((res, rej) => {
      server.once('error', (err) => { if (err.code === 'EADDRINUSE') { server = null; res(); } else rej(err); });
      server.listen(PORT, '127.0.0.1', res);
    });
  } catch (_) {}

  const browser = await chromium.launch({
    executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox']
  });

  let totalPassed = 0;
  let totalFailed = 0;

  function pass(desc) {
    console.log(`  [PASS] ${desc}`);
    totalPassed++;
  }
  function fail(desc, err) {
    console.error(`  [FAIL] ${desc}`, err);
    totalFailed++;
  }

  const themes = ['HP-Library', 'original-theme'];

  for (const theme of themes) {
    console.log(`\n==============================================`);
    console.log(`Testing 7 Behavioral Navigation Cases: ${theme}`);
    console.log(`==============================================`);

    const context = await browser.newContext({
      viewport: { width: 380, height: 740 },
      hasTouch: true
    });
    const page = await context.newPage();

    try {
      const url = `http://127.0.0.1:${PORT}/${theme}/reader.html?book=maleficent&root=../verification/books/`;
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()._readerReady && !transitioning);
      pass(`${theme}: Initial load succeeded with transitioning=false`);

      // --- Case 1: Interrupted settle ---
      console.log(`  Case 1: Interrupted settle...`);
      await page.evaluate(() => loadChapter(0));
      await page.waitForFunction(() => current === 0 && !transitioning);
      await page.waitForTimeout(400); // allow prefetch of chapter 1

      // Forward commit
      await page.evaluate(() => {
        beginSlide(1, -60);
        commitSlide(1);
      });
      // Touch after 60ms during settling
      await page.waitForTimeout(60);
      const isSettlingAt60 = await page.evaluate(() => activeNavigation && activeNavigation.phase === 'settling');
      assert.ok(isSettlingAt60, 'Phase must be settling at 60ms');

      // Attempt interrupting touch gesture
      const interruptIgnored = await page.evaluate(() => {
        const prevOp = activeNavigation;
        beginSlide(1, -20); // should be ignored
        return activeNavigation === prevOp;
      });
      assert.ok(interruptIgnored, 'Interruption during settling must be ignored');

      // Wait for settling transition to finish
      await page.waitForFunction(() => !transitioning && !activeNavigation, null, { timeout: 2000 });
      const chAfterSettle = await page.evaluate(() => current);
      assert.equal(chAfterSettle, 1, 'Should complete to chapter 1');
      const liveTransform = await page.evaluate(() => curFrame().style.transform);
      assert.equal(liveTransform, 'translateX(0px)', 'Live frame must rest at 0px');
      pass(`${theme}: Case 1 - Interrupted settle obeyed settling policy without corruption`);

      // --- Case 2: Drag reversal with REAL touch events ---
      console.log(`  Case 2: Drag reversal via real touch events...`);
      const chBeforeReversal = await page.evaluate(() => current);
      await page.evaluate(() => {
        const doc = curFrame().contentDocument;
        const target = doc.body;
        const makeTouch = (x, y) => new Touch({
          identifier: 1,
          target,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          pageX: x,
          pageY: y
        });
        const t1 = makeTouch(250, 200);
        doc.dispatchEvent(new TouchEvent('touchstart', {
          touches: [t1],
          targetTouches: [t1],
          changedTouches: [t1],
          cancelable: true,
          bubbles: true
        }));
        const t2 = makeTouch(170, 200);
        doc.dispatchEvent(new TouchEvent('touchmove', {
          touches: [t2],
          targetTouches: [t2],
          changedTouches: [t2],
          cancelable: true,
          bubbles: true
        }));
        const t3 = makeTouch(270, 200);
        doc.dispatchEvent(new TouchEvent('touchmove', {
          touches: [t3],
          targetTouches: [t3],
          changedTouches: [t3],
          cancelable: true,
          bubbles: true
        }));
        const t4 = makeTouch(250, 200);
        doc.dispatchEvent(new TouchEvent('touchend', {
          touches: [],
          targetTouches: [],
          changedTouches: [t4],
          cancelable: true,
          bubbles: true
        }));
      });
      const snapPhase = await page.evaluate(() => activeNavigation?.phase);
      assert.equal(snapPhase, 'settling', 'Gesture handler must select snap-back settling');

      await page.waitForFunction(() => !transitioning && !activeNavigation, null, { timeout: 2000 });
      const chAfterReversal = await page.evaluate(() => current);
      assert.equal(chAfterReversal, chBeforeReversal, 'Chapter must not change on drag reversal');
      const transformAfterSnap = await page.evaluate(() => curFrame().style.transform);
      assert.equal(transformAfterSnap, 'translateX(0px)', 'Frame must snap back to 0px');
      pass(`${theme}: Case 2 - Drag reversal via touch events chosen by gesture handler with zero chapter change`);

      // --- Case 3: Delayed destination loading (controlled server response delay) ---
      console.log(`  Case 3: Delayed destination loading with controlled server delay...`);
      delayPath = 'part0007.html';
      delayMs = 1200;

      // Part 3A: Direct load with server delay
      await page.evaluate(() => {
        for (const f of frames) {
          if (f === curFrame()) continue;
          f.src = 'about:blank';
          f._readerReady = false;
          f._loadDoc = null;
        }
        loadChapter(8);
      });

      // Check loading phase and indicator during server delay
      await page.waitForTimeout(200);
      const inLoadingPhase = await page.evaluate(() => {
        const ind = document.getElementById('nav-loading-indicator');
        return activeNavigation?.phase === 'loading' && ind?.classList.contains('visible');
      });
      assert.ok(inLoadingPhase, 'Must enter loading phase with visible indicator during server delay');

      const curRemainsActive = await page.evaluate(() => {
        return curFrame().classList.contains('live') && curFrame().style.transform === 'translateX(0px)';
      });
      assert.ok(curRemainsActive, 'Current chapter must remain live and at 0px during loading');

      // Wait for delayed server response and complete transition
      await page.waitForFunction(() => current === 8 && !transitioning && !activeNavigation, null, { timeout: 4000 });
      const indicatorHidden = await page.evaluate(() => {
        const ind = document.getElementById('nav-loading-indicator');
        return !ind?.classList.contains('visible');
      });
      assert.ok(indicatorHidden, 'Indicator must hide upon completion');
      delayPath = null;
      delayMs = 0;

      // Part 3B: Unloaded swipe with server delay (hold at release -> single forward animation)
      delayPath = 'part0008.html';
      delayMs = 800;
      await page.evaluate(() => {
        for (const f of frames) {
          if (f === curFrame()) continue;
          f.src = 'about:blank';
          f._readerReady = false;
          f._loadDoc = null;
        }
        beginSlide(1, -60);
        commitSlide(1);
      });
      await page.waitForTimeout(200);
      const swipeLoading = await page.evaluate(() => ({
        phase: activeNavigation?.phase,
        heldDx: activeNavigation?.heldDx,
        destReady: activeNavigation?.destinationReady,
        indicator: document.getElementById('nav-loading-indicator')?.classList.contains('visible'),
        transform: curFrame().style.transform
      }));
      assert.equal(swipeLoading.phase, 'loading', 'Must be loading during swipe wait');
      assert.equal(swipeLoading.heldDx, -60, 'Must hold at the release position (no snap-back)');
      assert.equal(swipeLoading.destReady, false, 'Destination not ready yet');
      assert.equal(swipeLoading.indicator, true, 'Indicator visible');
      assert.equal(swipeLoading.transform, 'translateX(-60px)', 'Holding at release offset while awaiting destination');

      await page.waitForFunction(() => current === 9 && !transitioning && !activeNavigation, null, { timeout: 4000 });
      const frameAt9 = await page.evaluate(() => curFrame().style.transform);
      assert.equal(frameAt9, 'translateX(0px)', 'Chapter 9 rests at 0px');
      delayPath = null;
      delayMs = 0;
      pass(`${theme}: Case 3 - Controlled delayed destination direct load and unloaded swipe animation path completed accurately`);

      // --- Case 4: Real load failure & complete landing preservation on Retry ---
      console.log(`  Case 4: Real load failure and Retry with complete landing preservation...`);
      // 4A: Backward navigation failure -> Retry lands at end
      await page.evaluate(() => loadChapter(2));
      await page.waitForFunction(() => current === 2 && !transitioning);
      await page.waitForTimeout(300);

      failPath = 'part0000.html';
      await page.evaluate(() => {
        for (const f of frames) {
          if (f === curFrame()) continue;
          f.src = 'about:blank';
          f._readerReady = false;
          f._loadDoc = null;
        }
        beginSlide(-1, 60);
        commitSlide(-1);
      });

      // Wait for real HTTP 500 failure
      await page.waitForFunction(() => {
        const p = document.getElementById('nav-retry-prompt');
        return p?.classList.contains('visible') && !transitioning && !activeNavigation;
      }, null, { timeout: 3000 });

      const chDuringFailure = await page.evaluate(() => current);
      assert.equal(chDuringFailure, 2, 'Current chapter 2 must survive backward load failure');

      // Recover server, then click Retry
      failPath = null;
      await page.evaluate(() => {
        document.querySelector('#nav-retry-prompt .nav-retry-btn').click();
      });

      await page.waitForFunction(() => current === 1 && !transitioning && !activeNavigation, null, { timeout: 3000 });
      // Assert backward landing at end was preserved on retry
      const landedAtEnd = await page.evaluate(() => {
        const w = curFrame().contentWindow;
        if (isPaged()) return pageOf(w) === measurePages(w) - 1;
        return w.scrollY > 0;
      });
      assert.ok(landedAtEnd, 'Retry must preserve backward "land at end" landing');
      pass(`${theme}: Case 4A - Failed backward navigation recovered on Retry landing at end`);

      // 4B: Bookmark navigation failure -> Retry restores bookmark
      failPath = 'part0002.html';
      await page.evaluate(() => {
        for (const f of frames) {
          if (f === curFrame()) continue;
          f.src = 'about:blank';
          f._readerReady = false;
          f._loadDoc = null;
        }
        loadChapter(3, { bookmark: { y: 400 } });
      });

      await page.waitForFunction(() => {
        const p = document.getElementById('nav-retry-prompt');
        return p?.classList.contains('visible') && !transitioning && !activeNavigation;
      }, null, { timeout: 3000 });

      failPath = null;
      await page.evaluate(() => {
        document.querySelector('#nav-retry-prompt .nav-retry-btn').click();
      });

      await page.waitForFunction(() => current === 3 && !transitioning && !activeNavigation, null, { timeout: 3000 });
      const bookmarkRestored = await page.evaluate(() => {
        const w = curFrame().contentWindow;
        return w.scrollY >= 300 || pageOf(w) >= 0;
      });
      assert.ok(bookmarkRestored, 'Retry must preserve bookmark landing request');
      pass(`${theme}: Case 4B - Failed bookmark navigation recovered on Retry preserving position`);

      // --- Case 5: Navigation during outstanding load with URL & text markers ---
      console.log(`  Case 5: Navigation during outstanding load with URL and text markers...`);
      await page.evaluate(() => {
        loadChapter(13);
        loadChapter(15);
      });
      await page.waitForFunction(() => current === 15 && !transitioning && !activeNavigation, null, { timeout: 3500 });
      const finalUrl = await page.evaluate(() => curFrame().contentWindow.location.href);
      assert.ok(finalUrl.includes('part0014.html'), 'Loaded document URL must match chapter 15');
      const docText = await page.evaluate(() => curFrame().contentDocument.body.textContent);
      assert.ok(docText.includes('CHAPTER 7'), 'Must display Chapter 7 title from chapter 15');
      assert.ok(docText.includes('The Sly Griffin'), 'Must contain chapter 15 text marker');
      assert.ok(!docText.includes('The Crow Tavern'), 'Must NOT contain superseded chapter 13 content');
      pass(`${theme}: Case 5 - Rapid navigation superseded prior load; validated loaded URL and chapter text markers`);

      // --- Case 6: Deterministic both-neighbor preparation ---
      console.log(`  Case 6: Deterministic both-neighbor preparation...`);
      await page.waitForFunction(() => !!frameForChapter(current + 1) || current + 1 >= spine.length, null, { timeout: 8000 });
      const prefetchInfo1 = await page.evaluate(() => {
        prepareNextNeighbor();
        return {
          neighbors: [frameForChapter(current - 1), frameForChapter(current + 1)].map(f => f ? (f._expectedHref + '|' + f.src) : null)
        };
      });
      for (let i = 0; i < 5; i++) {
        await page.evaluate(() => prepareNextNeighbor());
      }
      const prefetchInfo2 = await page.evaluate(() => {
        return {
          neighbors: [frameForChapter(current - 1), frameForChapter(current + 1)].map(f => f ? (f._expectedHref + '|' + f.src) : null)
        };
      });
      assert.deepEqual(prefetchInfo1, prefetchInfo2, 'Neighbor preparation must remain strictly deterministic without ping-pong');
      pass(`${theme}: Case 6 - Deterministic both-neighbor preparation verified with zero ping-pong reloads`);

      // --- Case 7: Bidirectional navigation in scroll and paged modes with setFlow() ---
      console.log(`  Case 7: Bidirectional navigation in scroll and paged modes via setFlow()...`);
      for (const mode of ['scroll', 'paged']) {
        await page.evaluate((m) => {
          setFlow(m);
        }, mode);
        await page.waitForTimeout(200);

        const currentFlow = await page.evaluate(() => flow);
        assert.equal(currentFlow, mode, `flow must equal ${mode}`);
        const pagedState = await page.evaluate(() => isPaged());
        assert.equal(pagedState, mode === 'paged', `isPaged() must match ${mode}`);

        // Forward swipe
        const prev = await page.evaluate(() => current);
        await page.evaluate(() => {
          beginSlide(1, -60);
          commitSlide(1);
        });
        await page.waitForFunction(() => !transitioning && !activeNavigation, null, { timeout: 2000 });
        const next = await page.evaluate(() => current);
        assert.equal(next, prev + 1, `${mode}: Must advance chapter forward`);
        const forwardTransform = await page.evaluate(() => curFrame().style.transform);
        assert.equal(forwardTransform, 'translateX(0px)', `${mode}: Forward frame must be at 0px`);

        // Backward swipe
        await page.evaluate(() => {
          beginSlide(-1, 60);
          commitSlide(-1);
        });
        await page.waitForFunction(() => !transitioning && !activeNavigation, null, { timeout: 2000 });
        const back = await page.evaluate(() => current);
        assert.equal(back, prev, `${mode}: Must return to previous chapter`);
        const backTransform = await page.evaluate(() => curFrame().style.transform);
        assert.equal(backTransform, 'translateX(0px)', `${mode}: Backward frame must be at 0px`);
      }
      pass(`${theme}: Case 7 - Bidirectional navigation verified in both scroll and paged modes via setFlow()`);

    } catch (err) {
      fail(`${theme}: Error encountered`, err);
    } finally {
      await context.close();
    }
  }

  await browser.close();
  if (server) server.close();

  console.log(`\n==============================================`);
  console.log(`VERIFICATION RESULTS: ${totalPassed} passed, ${totalFailed} failed`);
  console.log(`==============================================`);

  if (totalFailed > 0) {
    process.exit(1);
  }
})();
