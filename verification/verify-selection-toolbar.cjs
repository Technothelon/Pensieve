#!/usr/bin/env node
// Real reader documents, text ranges, toolbar clicks and scroll geometry.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_SELECTION_OUT || 'verification/sol-validation/selection-scroll-settle-2026-10-02');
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
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Selection toolbar fixture</dc:title></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="chapter2" href="chapter2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/><itemref idref="chapter2"/></spine></package>');
    if (name === 'chapter.xhtml' || name === 'chapter2.xhtml') return res.end(chapter);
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
async function geometry(page) {
  return page.evaluate(() => {
    const bar=document.getElementById('sel-bar'), b=bar.getBoundingClientRect(), strip=bar.querySelector('.selection-colours');
    const box=r=>({l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height});
    const fr=curFrame(), vr=fr.getBoundingClientRect(), w=fr.contentWindow, scale=vr.height/w.innerHeight;
    const sel=(pendingSel?.range || fr.contentDocument.getSelection().getRangeAt(0)).getBoundingClientRect();
    return {hidden:bar.hidden, visibility:bar.style.visibility, bar:box(b), vw:innerWidth, colours:annotationPalette.colors.length,
      swatches:[...bar.querySelectorAll('.selection-colours .selection-action')].map(x=>box(x.getBoundingClientRect())),
      stripOverflow:strip ? strip.scrollWidth-strip.clientWidth : null,
      buttons:[...bar.querySelectorAll('button')].filter(x=>!x.hidden&&x.offsetParent).map(x=>({act:x.dataset.selact,...box(x.getBoundingClientRect())})),
      selTop:sel.top*scale+vr.top, selBottom:Math.min(w.innerHeight,sel.bottom)*scale+vr.top, handleRoom:typeof __selHandleRoom==='number'?__selHandleRoom:null,
      app:document.documentElement.dataset.app||null};
  });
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
    window.__toolbarFrames={frames:[],scrollEvents:[],writes:0,done:false};
    let last=bar.style.left+':'+bar.style.top;
    const observer=new MutationObserver(()=>{
      const next=bar.style.left+':'+bar.style.top;
      if(next!==last){__toolbarFrames.writes++;last=next;}
    });observer.observe(bar,{attributes:true,attributeFilter:['style']});
    const w=curFrame().contentWindow;
    const scroll=()=>__toolbarFrames.scrollEvents.push({y:w.scrollY,visibility:bar.style.visibility});
    w.addEventListener('scroll',scroll);
    const end=performance.now()+900;
    function sample(t){const r=bar.getBoundingClientRect();__toolbarFrames.frames.push({top:r.top,left:r.left,y:w.scrollY,visibility:bar.style.visibility});
      if(t<end)requestAnimationFrame(sample);else {observer.disconnect();w.removeEventListener('scroll',scroll);__toolbarFrames.done=true;}}
    requestAnimationFrame(sample);
  });
  const xy=await page.evaluate(()=>{const r=curFrame().getBoundingClientRect();return {x:r.left+r.width*.85,y:r.top+r.height*.75}});
  await page.mouse.move(xy.x,xy.y);
  for(const delta of [60,-30,60,-30]){await page.mouse.wheel(0,delta);await page.waitForTimeout(100);}
  await page.waitForFunction(()=>__toolbarFrames.done);
  return page.evaluate(()=>{const result=__toolbarFrames;delete window.__toolbarFrames;return result});
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    for (const shell of ['HP-Library','original-theme']) for (const flow of ['scroll','paged']) {
      const page=await browser.newPage({viewport:{width:412,height:732}});
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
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
        const trace=await trackWheelFrames(page),frames=trace.frames;
        const range=key=>Math.max(...frames.map(f=>f[key]))-Math.min(...frames.map(f=>f[key]));
        check(frames.length>=10&&range('y')>20&&trace.scrollEvents.length>=4&&trace.scrollEvents.every(e=>e.visibility==='hidden'),
          `${prefix}: real wheel scrolling immediately suppresses the toolbar on every scroll event`,trace);
        const visibleJumps=frames.slice(1).filter((b,i)=>b.visibility==='visible'&&frames[i].visibility==='visible'&&(b.top!==frames[i].top||b.left!==frames[i].left));
        check(visibleJumps.length===0&&frames.some(f=>f.visibility==='hidden')&&frames.at(-1).visibility==='visible',
          `${prefix}: the toolbar never moves across consecutive visible frames and returns after wheel scrolling settles`,{visibleJumps,trace});
        s=await inspect(page);
        const scrollDelta=frames.at(-1).y-frames[0].y;
        check(!s.hidden&&s.pending&&s.selected.length===100&&s.visibility==='visible'&&Math.abs((s.top-initial.top)+scrollDelta)<=1,
          `${prefix}: the restored pending-selection toolbar follows the text to its new position`,{initial,settled:s,scrollDelta});

        await select(page,100,200);await button(page,'hl-g');
        const savedPosition=await inspect(page),savedScroll=await page.evaluate(()=>curFrame().contentWindow.scrollY);
        s=await scrollBy(page,50);
        check(!s.hidden&&s.active===savedPosition.active&&s.visibility==='hidden'&&s.highlights.length===1,
          `${prefix}: saved-highlight scrolling temporarily hides the box without discarding context`,s);
        await page.waitForTimeout(220);s=await inspect(page);
        const anchored=await page.evaluate(()=>{const r=getHighlightVisibleRect(curFrame().contentDocument,activeHlId),fr=curFrame().getBoundingClientRect();return r.top*fr.height/curFrame().contentWindow.innerHeight+fr.top-__selBarH-12});
        check(s.visibility==='visible'&&Math.abs(s.top-anchored)<=1&&s.highlights.length===1,
          `${prefix}: the saved-highlight toolbar reappears beside the settled passage`,{state:s,anchored});

        await scrollBy(page,1200);await page.waitForTimeout(220);s=await inspect(page);
        check(!s.hidden&&s.active===savedPosition.active&&s.visibility==='hidden'&&s.highlights.length===1,
          `${prefix}: an offscreen passage keeps its action context while the box remains hidden`,s);
        await page.evaluate(y=>curFrame().contentWindow.scrollTo(0,y),savedScroll);await page.waitForTimeout(220);s=await inspect(page);
        check(!s.hidden&&s.active===savedPosition.active&&s.visibility==='visible'&&s.highlights.length===1,
          `${prefix}: returning to the passage automatically restores its toolbar`,s);

        // A finger can pause without ending the scrolling gesture.
        await page.evaluate(()=>{const d=curFrame().contentDocument,touch=new d.defaultView.Touch({identifier:1,target:d.body,clientX:300,clientY:500,screenX:300,screenY:500});d.body.dispatchEvent(new d.defaultView.TouchEvent('touchstart',{bubbles:true,touches:[touch]}));});
        await scrollBy(page,20);await page.waitForTimeout(260);s=await inspect(page);
        check(s.visibility==='hidden'&&!s.hidden&&s.active===savedPosition.active,
          `${prefix}: a quiet pause with the finger still down cannot reveal the toolbar`,s);
        await page.evaluate(()=>{const d=curFrame().contentDocument;d.body.dispatchEvent(new d.defaultView.TouchEvent('touchend',{bubbles:true,touches:[]}));});
        await page.waitForTimeout(220);s=await inspect(page);
        check(s.visibility==='visible'&&s.active===savedPosition.active,
          `${prefix}: releasing the paused gesture restores the same toolbar`,s);

        await scrollBy(page,20);await outside(page);await page.waitForTimeout(220);s=await inspect(page);
        check(s.hidden&&!s.active&&s.highlights.length===1,
          `${prefix}: an outside dismissal during suppression prevents a queued return`,s);
        await select(page,100,200);await scrollBy(page,20);
        await page.evaluate(()=>window.__handleBack());await page.waitForTimeout(220);s=await inspect(page);
        check(s.hidden&&!s.pending,
          `${prefix}: Back during suppression cannot be undone by the scroll timer`,s);

        await select(page,100,200);
        await page.waitForFunction(()=>[...document.querySelectorAll('#chapter,#chapter-b,#chapter-c')].some(f=>f!==curFrame()&&f._readerReady));
        await page.evaluate(()=>{const inactive=[...document.querySelectorAll('#chapter,#chapter-b,#chapter-c')].find(f=>f!==curFrame()&&f._readerReady);inactive.contentDocument.dispatchEvent(new Event('scroll'))});
        await page.waitForTimeout(50);s=await inspect(page);
        check(!s.hidden&&s.visibility==='visible'&&s.pending,
          `${prefix}: a prepared inactive chapter scroll cannot suppress the active selection`,s);

        await scrollBy(page,20);await page.evaluate(()=>loadChapter(1));
        await page.waitForFunction(()=>current===1&&curFrame()._readerReady&&!activeNavigation);
        await page.waitForTimeout(220);s=await inspect(page);
        check(s.hidden&&!s.pending&&!s.active,
          `${prefix}: chapter navigation cancels the old chapter's pending toolbar return`,s);

        await select(page,500);await outside(page);
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument;doc.querySelector('.hp-hl').dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}));
        });
        await page.evaluate(()=>{
          const doc=curFrame().contentDocument,w=doc.defaultView;
          w.scrollTo(0,doc.querySelector('.hp-hl').getBoundingClientRect().bottom+w.scrollY-1);
        });await page.waitForTimeout(220);s=await inspect(page);
        check(!s.hidden&&s.active&&s.visibility==='visible',`${prefix}: a partially visible passage still receives its toolbar after settling`,s);
      }
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await page.close();
    }
    // Layout on a touch phone: every colour on show, 44 px targets, and the bar
    // above the passage when there is room, else below past Android's handles.
    for (const [shell, chrome] of [['HP-Library',''],['original-theme',''],['HP-Library','ink'],['HP-Library','paper']]) {
      const context=await browser.newContext({viewport:{width:412,height:732},isMobile:true,hasTouch:true});
      const page=await context.newPage();
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>localStorage.setItem('hp:book:flow','scroll'));
      const prefix=`${shell}${chrome?' '+chrome:''}/touch layout`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/${chrome?'&chrome='+chrome:''}`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      await select(page,100,320);let g=await geometry(page);
      check(!g.hidden&&g.visibility==='visible'&&(g.app||'')===chrome,`${prefix}: a selection opens the bar`,g);
      check(g.colours>=7&&g.swatches.length===g.colours&&g.stripOverflow<=0&&
        g.swatches.every(s=>s.l>=g.bar.l-0.5&&s.r<=g.bar.r+0.5&&s.t>=g.bar.t-0.5&&s.b<=g.bar.b+0.5),
        `${prefix}: every annotation colour shows inside the bar, none scrolled out of view`,g);
      check(g.buttons.length>=g.colours+5&&g.buttons.every(b=>b.w>=44-0.5&&b.h>=44-0.5),`${prefix}: every colour and action is at least 44 x 44`,g.buttons);
      check(g.bar.l>=8-0.5&&g.bar.r<=g.vw-8+0.5,`${prefix}: the bar fits the screen with a margin`,g.bar);
      check(Math.abs(g.bar.b-(g.selTop-12))<=1,`${prefix}: with room above, a new selection gets the bar just above it`,{bar:g.bar,selTop:g.selTop});
      await select(page,100,0);g=await geometry(page);
      check(g.handleRoom===22&&!g.hidden&&g.visibility==='visible'&&Math.abs(g.bar.t-(g.selBottom+12+g.handleRoom))<=1,
        `${prefix}: at the top of the screen the bar goes below, past the selection handles`,{bar:g.bar,selBottom:g.selBottom,handleRoom:g.handleRoom});
      await page.evaluate(()=>finalizeSelection('discard'));
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await context.close();
    }
  } finally {
    fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({passed,failed,results},null,2));
    await browser.close();await new Promise(r=>server.close(r));
  }
  console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
