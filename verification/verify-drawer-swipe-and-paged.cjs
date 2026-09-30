const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');

(async () => {
  // Sol copy: serve the Sol root, with local engine and fixtures.
  const root = path.resolve(__dirname, '..');
  const server = http.createServer((req, res) => {
    const rawPath = decodeURIComponent(req.url.split('?')[0]);
    const safePath = path.normalize(rawPath).replace(/^(\.\.[\/\\])+/, '');
    const filePath = path.join(root, safePath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.xhtml': 'application/xhtml+xml',
        '.json': 'application/json',
        '.ttf': 'font/ttf',
        '.png': 'image/png'
      }[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end('Not found: ' + safePath);
    }
  });

  const PORT = 8863;
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const browser = await chromium.launch({
    executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox']
  });

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log('  [PASS]', message);
      passed++;
    } else {
      console.error('  [FAIL]', message);
      failed++;
    }
  }

  try {
    for (const theme of ['HP-Library', 'original-theme']) {
      console.log(`\n==============================================`);
      console.log(`Testing Flow 'Paged' & Drawer Swipe: ${theme}`);
      console.log(`==============================================`);

      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true
      });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${PORT}/${theme}/reader.html?book=maleficent&root=../verification/books/`);
      await page.waitForFunction(() => typeof current !== 'undefined' && current >= 0 && curFrame()?._readerReady && !transitioning);

      // 1. Test 'Paged' button in appearance menu
      console.log(`\n--- Part 1: Appearance Flow 'Paged' Button ---`);
      await page.locator('#btn-font').click();
      await page.waitForTimeout(200);
      await page.locator('[data-appearance-tab="page"]').click();
      await page.waitForTimeout(100);

      const pagedBtnText = await page.locator('#flow-paged').textContent();
      assert(pagedBtnText.trim() === 'Paged', `${theme}: #flow-paged has text 'Paged' (got '${pagedBtnText.trim()}')`);

      await page.locator('#flow-paged').click();
      const currentFlow = await page.evaluate(() => flow);
      assert(currentFlow === 'paged', `${theme}: Clicking #flow-paged set flow to 'paged'`);

      await page.locator('#aa-close').click();
      await page.waitForTimeout(200);

      // 2. Test Book Navigation Carousel Elements & Tab Switching
      console.log(`\n--- Part 2: Book Navigation Carousel Structure & Tabs ---`);
      await page.evaluate(() => openDrawer('contents'));
      await page.waitForTimeout(100);

      const hasCarousel = await page.locator('#drawer-carousel').count();
      assert(hasCarousel === 1, `${theme}: #drawer-carousel exists`);

      const hasTrack = await page.locator('#drawer-track').count();
      assert(hasTrack === 1, `${theme}: #drawer-track exists`);

      const hasIndicator = await page.locator('#drawer-tab-indicator').count();
      assert(hasIndicator === 1, `${theme}: #drawer-tab-indicator exists`);

      // Verify initial Contents position
      let trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      let indTransform = await page.evaluate(() => document.getElementById('drawer-tab-indicator').style.transform);
      assert(trackTransform.includes('0%'), `${theme}: Track starts at 0% for Contents (got ${trackTransform})`);
      assert(indTransform.includes('0%'), `${theme}: Indicator starts at 0% for Contents (got ${indTransform})`);

      // Tab click to Highlights
      await page.locator('[data-drawertab="notes"]').click();
      await page.waitForTimeout(350);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      indTransform = await page.evaluate(() => document.getElementById('drawer-tab-indicator').style.transform);
      let activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      assert(trackTransform.includes('-100%'), `${theme}: Track moved to -100% for Highlights (got ${trackTransform})`);
      assert(indTransform.includes('100%'), `${theme}: Indicator moved to 100% for Highlights (got ${indTransform})`);
      assert(activeTab === 'notes', `${theme}: Active tab is 'notes'`);

      // Tab click to Bookmarks
      await page.locator('[data-drawertab="bookmarks"]').click();
      await page.waitForTimeout(350);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      indTransform = await page.evaluate(() => document.getElementById('drawer-tab-indicator').style.transform);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      assert(trackTransform.includes('-200%'), `${theme}: Track moved to -200% for Bookmarks (got ${trackTransform})`);
      assert(indTransform.includes('200%'), `${theme}: Indicator moved to 200% for Bookmarks (got ${indTransform})`);
      assert(activeTab === 'bookmarks', `${theme}: Active tab is 'bookmarks'`);

      // Tab click back to Contents
      await page.locator('[data-drawertab="contents"]').click();
      await page.waitForTimeout(350);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      assert(trackTransform.includes('0%'), `${theme}: Track returned to 0% for Contents (got ${trackTransform})`);
      assert(activeTab === 'contents', `${theme}: Active tab returned to 'contents'`);

      // 3. Test Touch Swipe Gestures
      console.log(`\n--- Part 3: Swipe Gestures (Left & Right) ---`);

      // Helper to dispatch swipe touch events
      async function dispatchSwipe(startX, startY, endX, endY, steps = 10) {
        await page.evaluate(({ startX, startY, endX, endY, steps }) => {
          const carousel = document.getElementById('drawer-carousel');
          const createTouch = (x, y) => new Touch({
            identifier: 1,
            target: carousel,
            clientX: x,
            clientY: y,
            screenX: x,
            screenY: y,
            pageX: x,
            pageY: y
          });

          carousel.dispatchEvent(new TouchEvent('touchstart', {
            bubbles: true,
            cancelable: true,
            touches: [createTouch(startX, startY)],
            targetTouches: [createTouch(startX, startY)],
            changedTouches: [createTouch(startX, startY)]
          }));

          for (let i = 1; i <= steps; i++) {
            const curX = startX + (endX - startX) * (i / steps);
            const curY = startY + (endY - startY) * (i / steps);
            carousel.dispatchEvent(new TouchEvent('touchmove', {
              bubbles: true,
              cancelable: true,
              touches: [createTouch(curX, curY)],
              targetTouches: [createTouch(curX, curY)],
              changedTouches: [createTouch(curX, curY)]
            }));
          }

          carousel.dispatchEvent(new TouchEvent('touchend', {
            bubbles: true,
            cancelable: true,
            touches: [],
            targetTouches: [],
            changedTouches: [createTouch(endX, endY)]
          }));
        }, { startX, startY, endX, endY, steps });
      }

      // Swipe Left: Contents (0) -> Highlights (1)
      console.log(`  Swiping Left from Contents -> Highlights...`);
      await dispatchSwipe(300, 300, 100, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'notes', `${theme}: Swiped left to Highlights (activeTab: ${activeTab})`);
      assert(trackTransform.includes('-100%'), `${theme}: Track translated to -100% after swipe`);

      // Swipe Left: Highlights (1) -> Bookmarks (2)
      console.log(`  Swiping Left from Highlights -> Bookmarks...`);
      await dispatchSwipe(300, 300, 100, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'bookmarks', `${theme}: Swiped left to Bookmarks (activeTab: ${activeTab})`);
      assert(trackTransform.includes('-200%'), `${theme}: Track translated to -200% after swipe`);

      // Swipe Left at boundary: Bookmarks (2) -> stays Bookmarks (2)
      console.log(`  Swiping Left at boundary (Bookmarks)...`);
      await dispatchSwipe(300, 300, 100, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'bookmarks', `${theme}: Boundary preserved on left swipe (activeTab: ${activeTab})`);
      assert(trackTransform.includes('-200%'), `${theme}: Track remains at -200%`);

      // Swipe Right: Bookmarks (2) -> Highlights (1)
      console.log(`  Swiping Right from Bookmarks -> Highlights...`);
      await dispatchSwipe(100, 300, 300, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'notes', `${theme}: Swiped right to Highlights (activeTab: ${activeTab})`);
      assert(trackTransform.includes('-100%'), `${theme}: Track translated to -100% after swipe`);

      // Swipe Right: Highlights (1) -> Contents (0)
      console.log(`  Swiping Right from Highlights -> Contents...`);
      await dispatchSwipe(100, 300, 300, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'contents', `${theme}: Swiped right to Contents (activeTab: ${activeTab})`);
      assert(trackTransform.includes('0%'), `${theme}: Track translated to 0% after swipe`);

      // Swipe Right at boundary: Contents (0) -> stays Contents (0)
      console.log(`  Swiping Right at boundary (Contents)...`);
      await dispatchSwipe(100, 300, 300, 300, 10);
      await page.waitForTimeout(380);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      trackTransform = await page.evaluate(() => document.getElementById('drawer-track').style.transform);
      assert(activeTab === 'contents', `${theme}: Boundary preserved on right swipe (activeTab: ${activeTab})`);
      assert(trackTransform.includes('0%'), `${theme}: Track remains at 0%`);

      // 4. Test Vertical Scroll Isolation
      console.log(`\n--- Part 4: Vertical Scroll vs Horizontal Swipe Disambiguation ---`);
      await dispatchSwipe(200, 400, 200, 100, 10);
      await page.waitForTimeout(100);
      activeTab = await page.evaluate(() => document.querySelector('#drawer-tabs button.active')?.dataset.drawertab);
      assert(activeTab === 'contents', `${theme}: Vertical scroll gesture did not change tabs`);

      // 5. Test Click vs Swipe Distinction (Tapping chapter link works)
      console.log(`\n--- Part 5: Click vs Swipe Distinction ---`);
      const originCh = await page.evaluate(() => current);
      const expectedCh = await page.evaluate(() => {
        const links = [...document.querySelectorAll('#toc-list a')];
        const target = links[2];
        const ch = Number(target?.dataset.chapter);
        if (target) target.click();
        return ch;
      });
      await page.waitForTimeout(400);
      const newCh = await page.evaluate(() => current);
      assert(newCh === expectedCh, `${theme}: Tapping TOC link directly loaded chapter ${expectedCh} (from ${originCh} to ${newCh})`);

      await context.close();
    }

    console.log(`\n==============================================`);
    console.log(`VERIFICATION SUMMARY: ${passed} passed, ${failed} failed`);
    console.log(`==============================================\n`);

    if (failed > 0) process.exit(1);
  } finally {
    await browser.close();
    server.close();
  }
})();
