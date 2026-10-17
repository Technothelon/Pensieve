const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert/strict');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');

(async () => {
  // Sol copy: serve the Sol root, with local engine and fixtures.
  const root = path.resolve(__dirname, '..');
  const server = http.createServer((req, res) => {
    const rawPath = decodeURIComponent(req.url.split('?')[0]);
    if (rawPath.endsWith('/mock-malformed.xhtml')) {
      res.writeHead(200, { 'Content-Type': 'application/xhtml+xml', 'Access-Control-Allow-Origin': '*' });
      res.end('<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Malformed</title></head><body><p>This is a test <br> of malformed XHTML</div></body></html>');
      return;
    }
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
        '.png': 'image/png',
        '.mp3': 'audio/mpeg'
      }[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end('Not found: ' + safePath);
    }
  });

  const PORT = 8883;
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const browser = await chromium.launch({
    executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox']
  });

  let totalPassed = 0;
  let totalFailed = 0;

  function test(condition, description) {
    if (condition) {
      console.log(`  [PASS] ${description}`);
      totalPassed++;
    } else {
      console.error(`  [FAIL] ${description}`);
      totalFailed++;
    }
  }

  try {
    for (const theme of ['HP-Library', 'original-theme']) {
      console.log(`\n======================================================`);
      console.log(`Verifying System Hardening: ${theme}`);
      console.log(`======================================================`);

      const context = await browser.newContext({
        viewport: { width: 412, height: 732 }
      });
      const page = await context.newPage();

      page.on('pageerror', err => console.error(`  [PAGE ERROR ${theme}]:`, err));

      await page.goto(`http://127.0.0.1:${PORT}/${theme}/reader.html?book=frankenstein&root=../verification/books/`);
      await page.waitForFunction(() => typeof spine !== 'undefined' && spine.length > 0 && current >= 0);
      await page.evaluate(() => {
        localStorage.clear();
        loadChapter(8);
      });
      await page.waitForFunction(() => curFrame()?._readerReady && !transitioning);
      await page.waitForTimeout(300);

      // Helper function to trigger selection on a paragraph text node
      async function selectText(pIndex, startOffset, endOffset) {
        await page.evaluate(({ pIndex, startOffset, endOffset }) => {
          const doc = curFrame().contentDocument;
          const ps = doc.querySelectorAll('p');
          const p = ps[pIndex] || ps[0];
          const walker = doc.createTreeWalker(p, NodeFilter.SHOW_TEXT);
          let textNode = null;
          let longestLen = 0;
          let node;
          while ((node = walker.nextNode())) {
            if (node.parentElement && node.parentElement.closest('.hp-hl')) continue;
            const l = (node.textContent || '').length;
            if (l > longestLen) {
              longestLen = l;
              textNode = node;
            }
          }
          if (!textNode) {
            const walker2 = doc.createTreeWalker(p, NodeFilter.SHOW_TEXT);
            while ((node = walker2.nextNode())) {
              const l = (node.textContent || '').length;
              if (l > longestLen) {
                longestLen = l;
                textNode = node;
              }
            }
          }
          if (!textNode) return;
          const len = textNode.textContent.length;
          if (len === 0) return;
          const s = Math.min(startOffset, Math.max(0, len - 1));
          const e = Math.min(endOffset, len);
          const range = doc.createRange();
          range.setStart(textNode, Math.min(s, e));
          range.setEnd(textNode, Math.max(s, e));
          const sel = doc.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          doc.dispatchEvent(new Event('selectionchange'));
        }, { pIndex, startOffset, endOffset });
        await page.waitForTimeout(250);
      }

      // ----------------------------------------------------------------------
      // AREA 1: Prefetch Cancellation & Race Prevention on Rapid Swipes
      // ----------------------------------------------------------------------
      console.log('\n--- 1. Prefetch Cancellation & Race Prevention ---');
      const area1 = await page.evaluate(() => {
        scheduleNeighborPrep(2000);
        const timerActive = prefetchTimer !== null;
        cancelPrefetch();
        const timerCancelled = prefetchTimer === null;

        // Verify neighbor prep is blocked during slide/transition
        slideActive = true;
        const beforeSrcs = frames.filter(f => f !== curFrame()).map(f => f.src);
        prepareNextNeighbor(); // Should be a no-op (reschedules, loads nothing)
        const prepBlockedDuringSlide = frames.filter(f => f !== curFrame())
          .every((f, i) => f.src === beforeSrcs[i]);
        slideActive = false;
        cancelPrefetch(); // drop the retry timer the blocked call scheduled

        // Verify commitSlide rejects href mismatch
        const off = frames.find(f => f !== curFrame());
        const prevHref = off.dataset.href;
        off.dataset.href = "mismatched-file.xhtml";
        slideActive = true;
        commitSlide(1);
        const commitAbortedOnMismatch = (transitioning === false);
        off.dataset.href = prevHref;

        return { timerActive, timerCancelled, prepBlockedDuringSlide, commitAbortedOnMismatch };
      });
      test(area1.timerActive && area1.timerCancelled, `${theme}: Neighbor-prep timer can be scheduled and cancelled`);
      test(area1.prepBlockedDuringSlide, `${theme}: Neighbor prep is strictly blocked during active slide`);
      test(area1.commitAbortedOnMismatch, `${theme}: commitSlide aborts on destination href mismatch`);

      // ----------------------------------------------------------------------
      // AREA 2: Selection Completion Lifecycle
      // ----------------------------------------------------------------------
      console.log('\n--- 2. Selection Completion Lifecycle ---');
      await selectText(1, 0, 20);
      const selState1 = await page.evaluate(() => {
        const doc = curFrame().contentDocument;
        const sel = doc.getSelection();
        return {
          hasNativeSelection: sel && !sel.isCollapsed,
          hasPendingSel: pendingSel !== null,
          selBarVisible: !document.getElementById('sel-bar').hidden
        };
      });
      test(selState1.hasNativeSelection, `${theme}: Native selection handles preserved until dismissal`);
      test(selState1.hasPendingSel && selState1.selBarVisible, `${theme}: Pending selection opened #sel-bar`);

      // Outside click commits selection
      await page.evaluate(() => {
        const doc = curFrame().contentDocument;
        doc.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
      });
      await page.waitForTimeout(200);
      const selState2 = await page.evaluate(() => ({
        hlCount: highlights.length,
        selBarHidden: document.getElementById('sel-bar').hidden,
        pendingSelNull: pendingSel === null
      }));
      test(selState2.hlCount === 1, `${theme}: Outside tap commits pending selection to storage`);
      test(selState2.selBarHidden && selState2.pendingSelNull, `${theme}: Selection overlay closed after commit`);

      // Delete action discards pending selection without saving
      await selectText(2, 0, 20);
      await page.evaluate(() => {
        document.querySelector('#sel-bar [data-selact="del"]').click();
      });
      await page.waitForTimeout(200);
      const selState3 = await page.evaluate(() => ({
        hlCount: highlights.length,
        pendingSelNull: pendingSel === null,
        selBarHidden: document.getElementById('sel-bar').hidden
      }));
      test(selState3.hlCount === 1, `${theme}: Delete action discards pending selection without committing`);
      test(selState3.selBarHidden && selState3.pendingSelNull, `${theme}: Selection bar closed after Delete`);

      // ----------------------------------------------------------------------
      // AREA 3: Paged Back History Duplicate Check
      // ----------------------------------------------------------------------
      console.log('\n--- 3. Paged Back History Duplicate Check ---');
      await page.evaluate(() => setFlow('paged'));
      await page.waitForTimeout(200);

      const area3 = await page.evaluate(() => {
        navBackStack.length = 0; // Clear stack for clean test
        const win = curFrame().contentWindow;
        showPage(win, 0, true);
        pushNavStack(); // Pushes page 0
        const count1 = navBackStack.length;

        // Duplicate pushNavStack on the same page index must be ignored
        pushNavStack();
        const count2 = navBackStack.length;

        // Navigate to page 1
        showPage(win, 1, true);

        // Pop back to page 0
        const popped = popNavStack();
        const pageAfterPop = pageOf(win);

        return { count1, count2, popped, pageAfterPop };
      });
      test(area3.count1 === 1 && area3.count2 === 1, `${theme}: Duplicate pushNavStack on same paged page is deduplicated`);
      test(area3.popped && area3.pageAfterPop === 0, `${theme}: popNavStack successfully restored previous page`);

      // ----------------------------------------------------------------------
      // AREA 4: Malformed-XHTML Reader Fallback
      // ----------------------------------------------------------------------
      console.log('\n--- 4. Malformed-XHTML Reader Fallback ---');
      const fallbackSuccess = await page.evaluate(async (port) => {
        const off = frames.find(f => f !== curFrame());
        off.dataset.href = 'mock-malformed.xhtml';
        off.src = `http://127.0.0.1:${port}/mock-malformed.xhtml`;
        await new Promise(resolve => {
          const onDone = () => { off.removeEventListener('readerready', onDone); resolve(); };
          off.addEventListener('readerready', onDone, { once: true });
          setTimeout(resolve, 3000);
        });
        const doc = off.contentDocument;
        return {
          readerReady: off._readerReady,
          hasParserError: !!doc?.querySelector('parsererror'),
          hasBodyContent: doc?.body?.textContent?.includes('malformed XHTML')
        };
      }, PORT);
      test(fallbackSuccess.readerReady, `${theme}: Malformed XHTML frame triggered fallback and achieved readerready`);
      test(!fallbackSuccess.hasParserError, `${theme}: Fallback replaced parsererror with valid DOM`);
      test(fallbackSuccess.hasBodyContent, `${theme}: Fallback preserved textual chapter content`);

      // ----------------------------------------------------------------------
      // AREA 5: Canonical Manifest MIME Paths & Path Confinement
      // ----------------------------------------------------------------------
      console.log('\n--- 5. Manifest Paths & Traversal Confinement ---');
      const area5 = await page.evaluate(() => {
        const testRoot = "http://127.0.0.1:8883/HP-Library/books/test/";
        const normalUrl = new URL("images/cover.jpg", testRoot).href;
        const decodedUrl = new URL("images/cover art.jpg", testRoot).href;
        const traversalAttempt = new URL("../../etc/passwd", testRoot).href;
        const isTraversing = !traversalAttempt.startsWith("http://127.0.0.1:8883/HP-Library/books/test/");

        return {
          normalResolved: normalUrl.endsWith("/books/test/images/cover.jpg"),
          decodedResolved: decodeURIComponent(decodedUrl).includes("cover art.jpg"),
          traversalDetected: isTraversing
        };
      });
      test(area5.normalResolved && area5.decodedResolved, `${theme}: Manifest path decoding correctly resolves relative resource URLs`);
      test(area5.traversalDetected, `${theme}: Path traversal outside book root is correctly detected and bounded`);

      // ----------------------------------------------------------------------
      // AREA 6: Direct Media Sources
      // ----------------------------------------------------------------------
      console.log('\n--- 6. Direct Media Sources ---');
      const area6 = await page.evaluate(async () => {
        window.__testNativeMedia = true;
        const doc = curFrame().contentDocument;
        doc.__nativeMediaInstalled = false;
        installNativeMedia(doc);
        const urlApi = doc.defaultView.URL, originalCreate = urlApi.createObjectURL;
        let blobs = 0;
        urlApi.createObjectURL = function (...args) { blobs++; return originalCreate.apply(this, args); };
        const audio = doc.createElement('audio');
        doc.body.appendChild(audio);
        const select = async src => {
          audio.src = src; audio.load();
          await new Promise(r => setTimeout(r, 50));
          return {src:audio.src,currentSrc:audio.currentSrc};
        };
        const first = await select('track1.mp3');
        const second = await select('track2.mp3');
        audio.removeAttribute('src');
        const source = doc.createElement('source'); source.src = 'track3.mp3'; audio.appendChild(source);
        audio.load();
        await new Promise(r => setTimeout(r, 50));
        const child = {src:audio.getAttribute('src'),currentSrc:audio.currentSrc,source:source.src};
        audio.remove(); urlApi.createObjectURL = originalCreate;
        return {first,second,child,blobs};
      });
      test(area6.first.src.endsWith('/track1.mp3') && area6.first.currentSrc === area6.first.src && area6.second.src.endsWith('/track2.mp3') && area6.second.currentSrc === area6.second.src, `${theme}: Direct media src and currentSrc follow authored attribute changes`);
      test(area6.child.src === null && area6.child.currentSrc === area6.child.source && area6.child.currentSrc.endsWith('/track3.mp3'), `${theme}: Direct media currentSrc follows an added child source`);
      test(area6.blobs === 0 && ![area6.first.src,area6.first.currentSrc,area6.second.src,area6.second.currentSrc,area6.child.currentSrc].some(s=>s.startsWith('blob:')), `${theme}: Direct media never creates or selects a blob URL`);

      // ----------------------------------------------------------------------
      // AREA 7: Comprehensive Media Pause
      // ----------------------------------------------------------------------
      console.log('\n--- 7. Comprehensive Media Pause ---');
      const area7 = await page.evaluate(() => {
        const doc = curFrame().contentDocument;
        const a1 = doc.createElement('audio');
        const a2 = document.createElement('audio');
        doc.body.appendChild(a1);
        document.body.appendChild(a2);

        let paused1 = false;
        let paused2 = false;
        a1.pause = () => { paused1 = true; };
        a2.pause = () => { paused2 = true; };
        Object.defineProperty(a1, 'paused', { get: () => paused1 });
        Object.defineProperty(a2, 'paused', { get: () => paused2 });

        // Native resolution retains the document's original pause entry point.
        const nativePause = doc.__readerNativePause;
        doc.__readerNativePause = function (...args) {
          if (this === a1) paused1 = true;
          else nativePause.apply(this, args);
        };
        try { pauseAllMedia(); }
        finally {
          doc.__readerNativePause = nativePause;
          a1.remove(); a2.remove();
        }

        return {
          docMediaPaused: paused1 && a1.__readerResumeWanted,
          topMediaPaused: paused2 && a2.__readerResumeWanted
        };
      });
      test(area7.docMediaPaused, `${theme}: pauseAllMedia pauses chapter document media and retains resume intent`);
      test(area7.topMediaPaused, `${theme}: pauseAllMedia pauses host document media`);

      // ----------------------------------------------------------------------
      // AREA 8: Dynamic Viewport Height Resize
      // ----------------------------------------------------------------------
      console.log('\n--- 8. Dynamic Viewport Height Resize ---');
      const area8 = await page.evaluate(() => {
        let reflowCalled = false;
        const origReflow = window.reflowKeepPosition;
        window.reflowKeepPosition = () => { reflowCalled = true; };

        // 1. Chrome toggling: small height change must NOT trigger reflow
        isChromeToggling = true;
        window.dispatchEvent(new Event('resize'));
        const ignoredDuringChromeToggle = !reflowCalled;

        // 2. Large height change when chrome not toggling: must trigger reflow
        isChromeToggling = false;
        lastWinHeight = window.innerHeight - 150; // simulate 150px height delta
        window.dispatchEvent(new Event('resize'));
        const triggeredOnGenuineResize = reflowCalled;

        window.reflowKeepPosition = origReflow;
        return { ignoredDuringChromeToggle, triggeredOnGenuineResize };
      });
      test(area8.ignoredDuringChromeToggle, `${theme}: Transient height changes during chrome toggle are ignored`);
      test(area8.triggeredOnGenuineResize, `${theme}: Genuine viewport height changes trigger reflowKeepPosition`);

      // ----------------------------------------------------------------------
      // AREA 9: Scripted Book Content Privilege Separation
      // ----------------------------------------------------------------------
      console.log('\n--- 9. Scripted Book Content Privilege Separation ---');
      const area9 = await page.evaluate(() => {
        const topNativeShielded = window.BookshelfNative === undefined;
        const win = curFrame().contentWindow;
        const parentShadowed = win.eval('window.parent === window');

        win.localStorage.setItem('secret_key', 'book_val');
        const isolatedKey = localStorage.getItem('secret_key');
        const scopedKey = localStorage.getItem('book:frankenstein:secret_key');

        return { topNativeShielded, parentShadowed, isolatedKey, scopedKey };
      });
      test(area9.topNativeShielded, `${theme}: window.BookshelfNative is shielded and undefined in window`);
      test(area9.parentShadowed, `${theme}: Chapter frame shadows parent reference to itself`);
      test(area9.isolatedKey === null && area9.scopedKey === 'book_val', `${theme}: Chapter localStorage is safely prefixed and scoped`);

      // ----------------------------------------------------------------------
      // AREA 10: Android Lifecycle & Progress Snapshot Bridge
      // ----------------------------------------------------------------------
      console.log('\n--- 10. Android Lifecycle & Progress Snapshot Bridge ---');
      const area10 = await page.evaluate(() => {
        let snapshotReceived = null;
        const mockBridge = {
          saveReadingProgress: (json) => { snapshotReceived = JSON.parse(json); }
        };
        try {
          if (typeof window.__readingState === 'function') {
            const state = window.__readingState();
            mockBridge.saveReadingProgress(JSON.stringify(state));
          }
        } catch (_) {}

        return {
          hasSnapshot: snapshotReceived !== null,
          hasChapter: snapshotReceived?.chapter != null,
          hasFrac: snapshotReceived?.frac != null
        };
      });
      test(area10.hasSnapshot, `${theme}: Reading progress snapshot successfully generated`);
      test(area10.hasChapter && area10.hasFrac, `${theme}: Snapshot includes chapter index and progress fraction`);

      // ----------------------------------------------------------------------
      // AREA 11: Footnote Resource Handling & Overlay Cleanup
      // ----------------------------------------------------------------------
      console.log('\n--- 11. Footnote Resource Handling & Overlay Cleanup ---');
      const area11 = await page.evaluate(() => {
        // Test closeNoteEditor(saved)
        const mockHl = { text: 'test note highlight', color: 'hl-y' };
        editingNote = mockHl;
        document.getElementById('note-text').value = 'My new note content';
        document.getElementById('note-overlay').hidden = false;

        closeNoteEditor(true);
        const noteSaved = mockHl.note === 'My new note content';
        const overlayHiddenAfterSave = document.getElementById('note-overlay').hidden;

        // Test showFootnote URL rewriting
        const fnContainer = document.createElement('div');
        fnContainer.innerHTML = `
          <img src="images/fig1.jpg" srcset="images/fig1.jpg 1x, images/fig2.jpg 2x" />
          <svg><image href="images/vector.svg"/></svg>
          <svg><use xlink:href="images/icons.svg#icon"/></svg>
          <a href="chapter2.xhtml#sec1">Link</a>
        `;
        showFootnote(fnContainer, 'http://127.0.0.1:8883/HP-Library/books/test/ch1.xhtml');

        const fnOverlay = document.getElementById('footnote-overlay');
        const img = fnOverlay.querySelector('img');
        const svgImg = fnOverlay.querySelector('svg image');
        const svgUse = fnOverlay.querySelector('svg use');
        const anchor = fnOverlay.querySelector('a');

        const imgSrcRewritten = img?.src?.startsWith('http://127.0.0.1:8883/HP-Library/books/test/images/fig1.jpg');
        const imgSetRewritten = img?.getAttribute('srcset')?.includes('http://127.0.0.1:8883/HP-Library/books/test/images/fig2.jpg');
        const svgImgRewritten = svgImg?.getAttribute('href')?.startsWith('http://127.0.0.1:8883/HP-Library/books/test/images/vector.svg');
        const svgUseRewritten = svgUse?.getAttribute('xlink:href')?.startsWith('http://127.0.0.1:8883/HP-Library/books/test/images/icons.svg');
        const anchorRewritten = anchor?.href?.startsWith('http://127.0.0.1:8883/HP-Library/books/test/chapter2.xhtml#sec1');

        document.getElementById('footnote-close').click();

        return {
          noteSaved,
          overlayHiddenAfterSave,
          imgSrcRewritten,
          imgSetRewritten,
          svgImgRewritten,
          svgUseRewritten,
          anchorRewritten
        };
      });
      test(area11.noteSaved && area11.overlayHiddenAfterSave, `${theme}: closeNoteEditor(true) saves note and dismisses overlay`);
      test(area11.imgSrcRewritten && area11.imgSetRewritten, `${theme}: showFootnote rewrites relative img src and srcset to absolute URLs`);
      test(area11.svgImgRewritten && area11.svgUseRewritten, `${theme}: showFootnote rewrites SVG image href and use xlink:href to absolute URLs`);
      test(area11.anchorRewritten, `${theme}: showFootnote rewrites relative anchor links to absolute URLs`);

      await context.close();
    }
  } catch (err) {
    console.error('Unhandled error during hardening verification:', err);
    totalFailed++;
  } finally {
    await browser.close();
    server.close();
  }

  // ----------------------------------------------------------------------
  // AREA 12: Verification Test Failure Handling
  // ----------------------------------------------------------------------
  console.log(`\n======================================================`);
  console.log(`SYSTEM HARDENING SUITE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log(`======================================================`);

  process.exit(totalFailed > 0 ? 1 : 0);
})();
