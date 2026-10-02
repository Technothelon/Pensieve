#!/usr/bin/env node
// Real reader documents, text ranges, toolbar clicks and scroll geometry.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'verification/sol-validation/selection-toolbar-2026-10-02');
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
async function select(page, length = 100) {
  await page.evaluate(length => {
    finalizeSelection('discard');
    for (const h of highlights) removeHlSpan(h.id);
    highlights=[]; saveHighlights();
    window.__copied=null;
    const doc=curFrame().contentDocument, w=doc.defaultView;
    w.scrollTo(0,0);
    const p=doc.getElementById('p2');
    p.scrollIntoView({block:'start'});
    const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n)&&n.length>length);
    const range=doc.createRange();range.setStart(node,0);range.setEnd(node,length);
    const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
  }, length);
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
        await select(page,160);
        // Put the selection's bottom one CSS pixel either side of the old
        // below/above switch. The viewport actually scrolls on each sample.
        await page.evaluate(()=>{
          const w=curFrame().contentWindow,r=pendingSel.range.getBoundingClientRect(),fr=curFrame().getBoundingClientRect();
          const threshold=(innerHeight-(__selBarH||48)-16-fr.top-12)/(fr.height/w.innerHeight);
          w.scrollTo(0,r.bottom+w.scrollY-threshold+1);
        });await page.waitForTimeout(50);
        const samples=[];
        for(const d of [-2,2,-2,2,-2,2])samples.push(await scrollBy(page,d));
        const jumps=samples.slice(1).map((s,i)=>Math.abs(s.top-samples[i].top));
        check(Math.max(...jumps)<=3,`${prefix}: two-pixel scrolling cannot flip the toolbar across the selection`,{jumps,samples});

        // A long highlight has differently shaped first/last lines. Its
        // horizontal toolbar anchor must not depend on which lines are visible.
        await select(page,500);await outside(page);
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument;doc.querySelector('.hp-hl').dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}));
        });
        const baseScroll=await page.evaluate(()=>curFrame().contentWindow.scrollY);
        const centers=[];
        for(const d of [0,30,30,30,30,30,30,30]) {
          const state=await scrollBy(page,d);if(state.visibility!=='hidden')centers.push(state.left);
        }
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument,w=doc.defaultView;
          w.scrollTo(0,doc.querySelector('.hp-hl').getBoundingClientRect().bottom+w.scrollY-1);
        });await page.waitForTimeout(50);
        const lastLine=await inspect(page);if(lastLine.visibility!=='hidden')centers.push(lastLine.left);
        check(centers.length>=3&&Math.max(...centers)-Math.min(...centers)<=1,`${prefix}: clipping highlighted lines does not move the toolbar sideways`,{centers});
        const before=await inspect(page);
        await scrollBy(page,1200);s=await inspect(page);
        check(!s.hidden&&s.active===before.active&&s.visibility==='hidden',`${prefix}: offscreen text hides the toolbar without dismissing its selection`,s);
        await page.evaluate(y=>curFrame().contentWindow.scrollTo(0,y),baseScroll);await page.waitForTimeout(50);s=await inspect(page);
        check(!s.hidden&&s.active===before.active&&s.visibility==='visible',`${prefix}: scrolling back restores the same toolbar`,s);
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
