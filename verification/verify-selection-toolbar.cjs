#!/usr/bin/env node
// Real reader documents, text ranges, toolbar clicks and scroll geometry.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_SELECTION_OUT || 'verification/sol-validation/selection-scroll-2026-10-02');
fs.mkdirSync(out, { recursive: true });
const priorReader = process.env.SOL_READER_REF ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Toolbar fixture</title></head><body>
  ${Array.from({length: 24}, (_, i) => `<p id="p${i}">${('Selection toolbar behavior with ordinary readable prose and enough text to span several lines. ').repeat(8)}</p>`).join('\n')}
  </body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__selection/book/')) {
    const name = u.pathname.slice('/__selection/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Selection toolbar fixture</dc:title></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>');
    if (name === 'chapter.xhtml') return res.end(chapter);
    res.writeHead(404); return res.end();
  }
  const f = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', {'.html':'text/html', '.js':'text/javascript', '.css':'text/css'}[path.extname(f)] || 'application/octet-stream');
  if (priorReader && path.basename(f) === 'reader.js') return res.end(priorReader);
  fs.createReadStream(f).pipe(res);
});
let passed = 0, failed = 0;
const results = [];
function check(condition, label, evidence) {
  results.push({label, passed:!!condition, evidence});
  if (condition) { passed++; console.log(`[PASS] ${label}`); }
  else { failed++; console.error(`[FAIL] ${label}: ${JSON.stringify(evidence)}`); }
}
async function inspect(page) {
  return page.evaluate(() => {
    const bar = document.getElementById('sel-bar'), r = bar.getBoundingClientRect();
    return {hidden:bar.hidden, visibility:bar.style.visibility, pending:!!pendingSel, active:activeHlId,
      mode:barMode, selected:curFrame().contentDocument.getSelection().toString(),
      color:pendingSel?.color || highlights.find(h=>h.id===activeHlId)?.color,
      pressed:[...bar.querySelectorAll('[aria-pressed="true"]')].map(b=>b.dataset.selact),
      highlights:JSON.parse(localStorage.getItem(HN) || '[]'), copied:window.__copied,
      noteOpen:!noteOverlay.hidden, left:r.left, top:r.top, width:r.width, height:r.height};
  });
}
async function select(page, length = 100, viewportTop = 0) {
  await page.evaluate(({length, viewportTop}) => {
    finalizeSelection('discard');
    for (const h of highlights) removeHlSpan(h.id);
    highlights=[]; saveHighlights();
    window.__copied=null;
    const doc=curFrame().contentDocument, w=doc.defaultView;
    w.scrollTo(0,0);
    const p=doc.getElementById('p2');
    p.scrollIntoView({block:'start'});
    w.scrollBy(0,-viewportTop);
    const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n)&&n.length>length);
    const range=doc.createRange();range.setStart(node,0);range.setEnd(node,length);
    const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
  }, {length, viewportTop});
  await page.waitForTimeout(180);
}
async function button(page, action) {
  const visible = await page.locator(`#sel-bar [data-selact="${action}"]`).isVisible();
  // Preserve failure evidence in old builds rather than hanging on a closed bar.
  if (visible) await page.locator(`#sel-bar [data-selact="${action}"]`).click();
  else await page.evaluate(action=>document.querySelector(`#sel-bar [data-selact="${action}"]`).click(), action);
  await page.waitForTimeout(160);
}
async function outside(page) {
  const xy=await page.evaluate(()=>{const r=curFrame().getBoundingClientRect();return {x:r.left+3,y:r.top+150}});
  await page.mouse.click(xy.x,xy.y);await page.waitForTimeout(160);
}
async function scrollBy(page, delta) {
  await page.evaluate(delta=>curFrame().contentWindow.scrollBy(0,delta),delta);
  await page.waitForTimeout(35);
  return inspect(page);
}
async function trackWheelFrames(page) {
  await page.evaluate(() => {
    const bar=document.getElementById('sel-bar');
    window.__toolbarFrames={frames:[],writes:0,done:false};
    let last=bar.style.left+':'+bar.style.top;
    const observer=new MutationObserver(()=>{
      const next=bar.style.left+':'+bar.style.top;
      if(next!==last){__toolbarFrames.writes++;last=next;}
    });observer.observe(bar,{attributes:true,attributeFilter:['style']});
    const end=performance.now()+700;
    function sample(t){const r=bar.getBoundingClientRect();__toolbarFrames.frames.push({top:r.top,left:r.left,y:curFrame().contentWindow.scrollY});
      if(t<end)requestAnimationFrame(sample);else {observer.disconnect();__toolbarFrames.done=true;}}
    requestAnimationFrame(sample);
  });
  const xy=await page.evaluate(()=>{const r=curFrame().getBoundingClientRect();return {x:r.left+r.width*.85,y:r.top+r.height*.75}});
  await page.mouse.move(xy.x,xy.y);
  for(const delta of [60,-60,60,-60]){await page.mouse.wheel(0,delta);await page.waitForTimeout(100);}
  await page.waitForFunction(()=>__toolbarFrames.done);
  return page.evaluate(()=>{const result=__toolbarFrames;delete window.__toolbarFrames;return result});
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    for (const shell of ['HP-Library','original-theme']) for (const flow of ['scroll','paged']) {
      const page=await browser.newPage({viewport:{width:412,height:732}});
      const errors=[];page.on('pageerror', e=>errors.push(String(e)));
      await page.addInitScript(flow=>{
        localStorage.setItem('hp:book:flow',flow);
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text}}});
        window.open=url=>{window.__opened=url;return null};
      },flow);
      const prefix=`${shell}/${flow}`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      await select(page);
      await button(page,'hl-g');let s=await inspect(page);
      check(!s.hidden&&s.active&&s.selected.length===100&&s.highlights.length===1, `${prefix}: color click saves one highlight while preserving toolbar and native selection`,s);
      check(s.color==='hl-g'&&s.pressed.includes('hl-g'),`${prefix}: active swatch and preview update`,s);
      await button(page,'hl-b');s=await inspect(page);
      check(!s.hidden&&s.active&&s.color==='hl-b'&&s.highlights.length===1,`${prefix}: repeated color changes stay in the same selection`,s);
      await page.evaluate(()=>{
        const sel=curFrame().contentDocument.getSelection();
        if(!sel.isCollapsed){const r=sel.getRangeAt(0);sel.collapse(r.startContainer,r.startOffset);}
        document.querySelector('#sel-bar [data-selact="hl-b"]').click();
      });await page.waitForTimeout(160);s=await inspect(page);
      check(!s.hidden&&s.active&&s.selected.length===100,`${prefix}: color click restores a range collapsed by iframe focus`,s);
      await outside(page);s=await inspect(page);
      check(s.hidden&&!s.pending&&s.highlights.length===1&&s.highlights[0].color==='hl-b',`${prefix}: outside tap closes without duplicating the chosen highlight`,s);

      await page.evaluate(()=>{
        const doc=curFrame().contentDocument, span=doc.querySelector('.hp-hl');
        span.dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}));
      });
      await button(page,'hl-p');s=await inspect(page);
      check(!s.hidden&&s.active&&s.highlights[0].color==='hl-p',`${prefix}: existing highlight recolors without dismissal`,s);
      await button(page,'copy');s=await inspect(page);
      check(s.hidden&&!s.active&&s.copied===s.highlights[0].text&&s.highlights.length===1,`${prefix}: Copy dismisses while preserving the existing highlight`,s);

      await select(page);await button(page,'hl-g');await button(page,'copy');s=await inspect(page);
      check(s.hidden&&!s.pending&&s.highlights.length===1&&s.copied===s.highlights[0].text,`${prefix}: Copy after a color choice dismisses and preserves the chosen highlight`,s);
      await select(page);await button(page,'hl-b');await button(page,'del');s=await inspect(page);
      check(s.hidden&&!s.pending&&s.highlights.length===0,`${prefix}: Delete after a color choice removes the chosen highlight`,s);
      await select(page);await button(page,'hl-g');await button(page,'note');s=await inspect(page);
      check(s.hidden&&s.noteOpen&&s.highlights.length===1&&s.highlights[0].color==='hl-g',`${prefix}: Note replaces the toolbar with the editor`,s);
      await page.evaluate(()=>closeNoteEditor(false));
      await page.evaluate(()=>{
        const doc=curFrame().contentDocument;doc.querySelector('.hp-hl').dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}));
      });await button(page,'note');s=await inspect(page);
      check(s.hidden&&s.noteOpen,`${prefix}: existing-highlight Note also closes the toolbar`,s);
      await page.evaluate(()=>closeNoteEditor(false));
      await select(page);await button(page,'hl-b');await button(page,'claude');s=await inspect(page);
      check(s.hidden&&!s.pending&&s.highlights.length===1&&s.highlights[0].color==='hl-b',`${prefix}: Explain dismisses and preserves the chosen highlight`,s);

      if(flow==='scroll') {
        await select(page,100,200);
        const initial=await inspect(page);
        const samples=[];
        for(const d of [-2,2,-2,2,-2,2])samples.push(await scrollBy(page,d));
        check(samples.every(s=>s.top===initial.top&&s.left===initial.left),`${prefix}: small reversing scrolls never move the toolbar`,{initial,samples});
        const trace=await trackWheelFrames(page),frames=trace.frames;
        const range=key=>Math.max(...frames.map(f=>f[key]))-Math.min(...frames.map(f=>f[key]));
        check(frames.length>=10&&range('y')>20&&range('top')===0&&range('left')===0&&trace.writes===0,
          `${prefix}: every animation frame stays fixed during real wheel scrolling with no position writes`,trace);

        await select(page,500);await outside(page);
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument;doc.querySelector('.hp-hl').dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}));
        });
        const baseScroll=await page.evaluate(()=>curFrame().contentWindow.scrollY);
        const savedPosition=await inspect(page),positions=[];
        for(const d of [0,30,30,30,30,30,30,30]) {
          positions.push(await scrollBy(page,d));
        }
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument,w=doc.defaultView;
          w.scrollTo(0,doc.querySelector('.hp-hl').getBoundingClientRect().bottom+w.scrollY-1);
        });await page.waitForTimeout(50);
        positions.push(await inspect(page));
        check(positions.every(s=>s.top===savedPosition.top&&s.left===savedPosition.left&&s.visibility==='visible'),`${prefix}: clipping saved-highlight lines leaves the toolbar fixed`,{savedPosition,positions});
        const before=await inspect(page);
        await scrollBy(page,1200);s=await inspect(page);
        check(!s.hidden&&s.active===before.active&&s.visibility==='visible'&&s.top===savedPosition.top,`${prefix}: offscreen text retains the visible toolbar and highlight`,s);
        await page.evaluate(y=>curFrame().contentWindow.scrollTo(0,y),baseScroll);await page.waitForTimeout(50);s=await inspect(page);
        check(!s.hidden&&s.active===before.active&&s.visibility==='visible'&&s.top===savedPosition.top,`${prefix}: scrolling back retains the same toolbar position`,s);
        await select(page,80,220);s=await inspect(page);
        check(!s.hidden&&s.pending&&s.selected.length===80&&Math.abs(s.top-savedPosition.top)>5,`${prefix}: a new selection receives its own placement beside the new text`,{savedPosition,newSelection:s});
        await select(page,40);
        await page.evaluate(()=>{
          const range=pendingSel.range.cloneRange(),doc=curFrame().contentDocument;
          finalizeSelection('discard');doc.defaultView.scrollBy(0,range.getBoundingClientRect().bottom-8);
          showToolbar();clearTimeout(tbTimer);doc.getSelection().addRange(range);
        });await page.waitForTimeout(180);
        const clamped=await inspect(page);
        await page.evaluate(()=>{hideToolbarNow();window.dispatchEvent(new Event('resize'))});
        await page.waitForTimeout(50);s=await inspect(page);
        check(!s.hidden&&s.pending&&s.top===clamped.top,`${prefix}: hiding reader chrome retains the actual clamped screen position`,{clamped,afterHide:s});
      }
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await page.close();
    }
  } finally {
    fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({passed,failed,results},null,2));
    await browser.close();await new Promise(r=>server.close(r));
  }
  console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
