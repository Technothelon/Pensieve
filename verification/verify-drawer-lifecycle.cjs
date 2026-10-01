#!/usr/bin/env node
// Runs the actual reader/UI in Chromium. Checks state in the same task as
// each action, then after animation frames and the former hide-timer window.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); return res.end();
  }
  const mime = { '.html':'text/html', '.xhtml':'application/xhtml+xml', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.ttf':'font/ttf', '.otf':'font/otf' };
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
let passed = 0, failed = 0;
function check(ok, label, state) {
  if (ok) { passed++; console.log(`[PASS] ${label}`); }
  else { failed++; console.error(`[FAIL] ${label}: ${JSON.stringify(state)}`); }
}
function matches(state, open) {
  return state.drawer === open && state.drawerVisible === open &&
    state.scrim === open && state.scrimHidden === !open &&
    state.scrimOpacity === (open ? '1' : '0') &&
    (state.scrimHit === open) && (open || state.scrimPointerEvents === 'none');
}
async function nextFrames(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args:['--no-sandbox']
  });
  try {
    for (const theme of ['HP-Library', 'original-theme']) {
      const page = await browser.newPage({ viewport:{width:400,height:740}, hasTouch:true });
      await page.goto(`http://127.0.0.1:${server.address().port}/${theme}/reader.html?book=maleficent&root=../verification/books/`);
      await page.waitForFunction(() => current >= 0 && curFrame()?._readerReady && !activeNavigation);
      await page.evaluate(() => {
        const drawerPredicate = isDrawerOpen;
        window.drawerPredicateReads = 0;
        // Observe the shared predicate without replacing its actual decision.
        isDrawerOpen = function() { drawerPredicateReads++; return drawerPredicate(); };
        window.drawerState = () => {
          const drawer = document.getElementById('toc'), scrim = document.getElementById('scrim');
          const style = getComputedStyle(scrim);
          return { drawer:isDrawerOpen(), drawerVisible:!drawer.hidden && getComputedStyle(drawer).visibility === 'visible',
            scrim:scrim.classList.contains('open'), scrimHidden:scrim.hidden, scrimOpacity:style.opacity,
            scrimPointerEvents:style.pointerEvents, scrimHit:document.elementFromPoint(2, innerHeight / 2) === scrim,
            tab:document.querySelector('#drawer-tabs button.active')?.dataset.drawertab, chapter:current };
        };
        window.drawerCallbacks = [];
        // Observe the real media lifecycle callbacks; continue calling originals.
        const pause = pauseAllWidgets, resume = resumeVisibleWidgets;
        pauseAllWidgets = function(...args) { drawerCallbacks.push({action:'pause',...drawerState()}); return pause(...args); };
        resumeVisibleWidgets = function(...args) { drawerCallbacks.push({action:'resume',...drawerState()}); return resume(...args); };
      });
      let state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: initially closed`, state);
      state = await page.evaluate(() => {
        drawerPredicateReads = 0; drawerCallbacks.length = 0;
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
        return {reads:drawerPredicateReads,resumes:drawerCallbacks.filter(c=>c.action==='resume').length,hidden:tocEl.hidden};
      });
      check(state.reads > 0 && state.resumes === 0 && !state.hidden, `${theme}: Escape before first opening uses shared state and does not resume widgets`, state);

      state = await page.evaluate(() => { document.getElementById('btn-drawer-contents').click(); return drawerState(); });
      check(matches(state, true), `${theme}: first opening updates drawer and backdrop immediately`, state);
      state = await page.evaluate(() => { document.getElementById('toc-close').click(); return drawerState(); });
      check(matches(state, false), `${theme}: close button hides backdrop immediately`, state);

      state = await page.evaluate(() => { openDrawer('contents'); closeDrawer(); return drawerState(); });
      check(matches(state, false), `${theme}: same-task open-close ends closed`, state);
      await nextFrames(page);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: queued frames cannot restore backdrop after close`, state);
      await page.waitForTimeout(300);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: closed state survives former timer window`, state);

      state = await page.evaluate(() => { openDrawer('contents'); closeDrawer(); openDrawer('notes'); return drawerState(); });
      check(matches(state, true) && state.tab === 'notes', `${theme}: rapid open-close-open ends open on requested tab`, state);
      await nextFrames(page);
      await page.waitForTimeout(300);
      state = await page.evaluate(() => drawerState());
      check(matches(state, true) && state.tab === 'notes', `${theme}: reopening stays open after frames and timer window`, state);

      state = await page.evaluate(() => {
        for (let i = 0; i < 12; i++) { closeDrawer(); openDrawer(['contents','notes','bookmarks'][i % 3]); }
        closeDrawer(); return drawerState();
      });
      check(matches(state, false), `${theme}: repeated rapid toggles end closed`, state);
      await nextFrames(page);
      await page.waitForTimeout(300);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: repeated toggles leave no orphan backdrop`, state);

      state = await page.evaluate(() => { openDrawer('bookmarks'); const handled = window.__handleBack(); return {handled,...drawerState()}; });
      check(state.handled && matches(state, false), `${theme}: Back closes drawer and backdrop immediately`, state);
      await nextFrames(page);
      await page.waitForTimeout(300);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: backdrop stays closed after Back`, state);
      state = await page.evaluate(() => {
        drawerPredicateReads = 0; drawerCallbacks.length = 0;
        const handled = window.__handleBack();
        return {handled,reads:drawerPredicateReads,resumes:drawerCallbacks.filter(c=>c.action==='resume').length,hidden:tocEl.hidden};
      });
      check(!state.handled && state.reads > 0 && state.resumes === 0 && !state.hidden, `${theme}: closed, laid-out drawer does not consume another Back or resume widgets`, state);

      state = await page.evaluate(() => {
        openDrawer('notes'); document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); return drawerState();
      });
      check(matches(state, false), `${theme}: Escape closes drawer and backdrop immediately`, state);
      const extraClose = await page.evaluate(() => {
        drawerPredicateReads = 0; drawerCallbacks.length = 0;
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
        return {reads:drawerPredicateReads,resumes:drawerCallbacks.filter(c => c.action === 'resume').length,hidden:tocEl.hidden};
      });
      check(extraClose.reads >= 2 && extraClose.resumes === 0 && !extraClose.hidden, `${theme}: repeated Escape uses shared state without closing/resuming the laid-out closed drawer`, extraClose);

      state = await page.evaluate(() => {
        drawerPredicateReads = 0;
        const allowed = canPlayMedia(curFrame().contentDocument);
        return {allowed,reads:drawerPredicateReads,hidden:tocEl.hidden};
      });
      check(state.allowed && state.reads > 0 && !state.hidden, `${theme}: playback permission uses shared state and permits the closed, laid-out drawer`, state);

      await page.evaluate(() => openDrawer('contents'));
      state = await page.evaluate(() => {
        drawerPredicateReads = 0;
        const allowed = canPlayMedia(curFrame().contentDocument);
        return {allowed,reads:drawerPredicateReads};
      });
      check(!state.allowed && state.reads > 0, `${theme}: playback permission uses shared state and denies an open drawer`, state);

      // Let the real production auto-hide deadline expire, then the retry
      // deadline after closing. State snapshots do not call the helper, so
      // they cannot masquerade as predicate reads by the timer callback.
      await page.evaluate(() => { showToolbar(); drawerPredicateReads = 0; });
      await page.waitForTimeout(await page.evaluate(() => TB_AUTOHIDE_MS + 150));
      state = await page.evaluate(() => ({hidden:document.body.classList.contains('tb-hidden'),reads:drawerPredicateReads,drawerVisible:getComputedStyle(tocEl).visibility}));
      check(!state.hidden && state.reads > 0 && state.drawerVisible === 'visible', `${theme}: toolbar auto-hide uses shared state and keeps chrome visible while the drawer is open`, state);
      await page.evaluate(() => { closeDrawer(); showToolbar(); drawerPredicateReads = 0; });
      await page.waitForFunction(() => document.body.classList.contains('tb-hidden'));
      state = await page.evaluate(() => ({hidden:document.body.classList.contains('tb-hidden'),reads:drawerPredicateReads,drawerVisible:getComputedStyle(tocEl).visibility,drawerHidden:tocEl.hidden}));
      check(state.hidden && state.reads > 0 && state.drawerVisible === 'hidden' && !state.drawerHidden, `${theme}: toolbar auto-hide uses shared state and expires after the drawer closes`, state);
      await page.evaluate(() => showToolbar());

      // Actual pointer event on the strip outside the drawer, testing hit targets.
      await page.evaluate(() => openDrawer('contents'));
      await page.mouse.click(2, 370);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false), `${theme}: backdrop click closes both surfaces`, state);

      const origin = await page.evaluate(() => current);
      state = await page.evaluate(() => {
        openDrawer('contents');
        const link = [...document.querySelectorAll('#toc-list a')].find(a => Number(a.dataset.chapter) !== current);
        const target = Number(link.dataset.chapter); link.click();
        return {target,...drawerState()};
      });
      check(matches(state, false), `${theme}: chapter selection closes both surfaces in its click handler`, state);
      await page.waitForFunction(target => current === target && curFrame()?._readerReady && !activeNavigation, state.target);
      await page.waitForTimeout(300);
      state = await page.evaluate(() => drawerState());
      check(matches(state, false) && state.chapter !== origin, `${theme}: selected chapter renders without an orphan backdrop`, state);
      const handled = await page.evaluate(() => window.__handleBack());
      await page.waitForFunction(ch => current === ch && curFrame()?._readerReady && !activeNavigation, origin);
      state = await page.evaluate(() => drawerState());
      check(handled && matches(state, false) && state.chapter === origin, `${theme}: Back after selection returns to prior chapter`, state);

      const callbacks = await page.evaluate(() => drawerCallbacks);
      check(callbacks.some(c => c.action === 'pause' && c.drawer) && callbacks.some(c => c.action === 'resume' && !c.drawer) &&
        callbacks.every(c => matches(c, c.drawer)),
        `${theme}: real playback callbacks observe paired drawer/backdrop state`, callbacks);
      await page.close();
    }
    console.log(`Drawer lifecycle: ${passed} passed, ${failed} failed`);
    process.exitCode = failed ? 1 : 0;
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
