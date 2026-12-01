#!/usr/bin/env node
// Real reader documents, text ranges, toolbar clicks and scroll geometry.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const { execFileSync } = require('child_process');
const QC = require('../HP-Library/quote-card.js');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_SELECTION_OUT || 'verification/sol-validation/selection-scroll-settle-2026-10-02');
fs.mkdirSync(out, { recursive: true });
const priorReader = process.env.SOL_READER_REF ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Toolbar fixture</title></head><body>
  ${Array.from({length: 24}, (_, i) => `<p id="p${i}">${('Selection toolbar behavior with ordinary readable prose and enough text to span several lines. ').repeat(8)}</p>`).join('\n')}
  <p id="words">They couldn’t agree on a well-known answer.</p>
  </body></html>`;
// select() takes 100 characters, which ends inside "Selec|tion". The reader
// saves whole words (104 characters) and leaves the native selection at 100;
// after a colour choice it re-selects the saved range, so it reads 104.
const SNAPPED_100 = 104;
let fixtureMeta = null;
const served = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__selection/book/')) {
    const name = u.pathname.slice('/__selection/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Selection toolbar fixture</dc:title></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="chapter2" href="chapter2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/><itemref idref="chapter2"/></spine></package>');
    if (name === 'chapter.xhtml' || name === 'chapter2.xhtml') return res.end(chapter);
    // The book's meta.json, as the app keeps it, and its cover (Harry Potter's), when the run has them.
    if (name === 'meta.json' && fixtureMeta) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(fixtureMeta)); }
    if (decodeURIComponent(name) === 'images/front cover.jpg' && fixtureMeta?.cover) { served.push(name); res.setHeader('Content-Type', 'image/jpeg'); return fs.createReadStream(path.join(root, 'HP-Library/books/harry-potter-and-the-sorcerer-s-stone/cover.jpg')).pipe(res); }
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
      check(!s.hidden&&s.active&&s.selected.length===SNAPPED_100&&s.highlights.length===1, `${prefix}: color click saves one highlight while preserving toolbar and native selection`,s);
      check(s.color==='hl-g'&&s.pressed.includes('hl-g'),`${prefix}: active swatch and preview update`,s);
      await button(page,'hl-b');s=await inspect(page);
      check(!s.hidden&&s.active&&s.color==='hl-b'&&s.highlights.length===1,`${prefix}: repeated color changes stay in the same selection`,s);
      await page.evaluate(()=>{
        const sel=curFrame().contentDocument.getSelection();
        if(!sel.isCollapsed){const r=sel.getRangeAt(0);sel.collapse(r.startContainer,r.startOffset);}
        document.querySelector('#sel-bar [data-selact="hl-b"]').click();
      });await page.waitForTimeout(160);s=await inspect(page);
      check(!s.hidden&&s.active&&s.selected.length===SNAPPED_100,`${prefix}: color click restores a range collapsed by iframe focus`,s);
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
      // Search Google: the passage on one line, in a Google search; the bar closes as it does for Copy.
      await select(page);
      const passage=await page.evaluate(()=>{window.__opened=null;return pendingSel.text});
      await button(page,'google');s=await inspect(page);let opened=await page.evaluate(()=>window.__opened);
      check(s.hidden&&!s.pending&&s.highlights.length===0&&passage.length===SNAPPED_100&&
        opened==='https://www.google.com/search?q='+encodeURIComponent(passage.replace(/\s+/g,' ').trim()),
        `${prefix}: Search Google searches the whole-word passage and closes the bar without saving it`,{s,opened,passage});
      await select(page);await button(page,'hl-g');await page.evaluate(()=>{window.__opened=null});
      await button(page,'google');s=await inspect(page);opened=await page.evaluate(()=>window.__opened);
      check(s.hidden&&!s.active&&s.highlights.length===1&&s.highlights[0].color==='hl-g'&&
        opened==='https://www.google.com/search?q='+encodeURIComponent(s.highlights[0].text.replace(/\s+/g,' ').trim()),
        `${prefix}: Search Google after a colour choice searches the highlight and keeps it`,{s,opened});
      await select(page,700);
      const long=await page.evaluate(()=>{window.__opened=null;return pendingSel.text.replace(/\s+/g,' ').trim()});
      await button(page,'google');opened=await page.evaluate(()=>window.__opened);
      const sent=opened?decodeURIComponent(opened.split('?q=')[1]):'';
      check(long.length>500&&sent.length>400&&sent.length<=500&&long.startsWith(sent)&&long[sent.length]===' ',
        `${prefix}: a long passage is cut at a word, within 500 characters`,{passage:long.length,sent:sent.length,end:sent.slice(-20)});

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
      const row=await page.evaluate(()=>[...document.querySelectorAll('#sel-bar > .selection-action')].filter(b=>!b.hidden).map(b=>({act:b.dataset.selact,t:Math.round(b.getBoundingClientRect().top)})));
      check(row.map(b=>b.act).join(' ')==='underline note copy google claude del'&&row.every(b=>b.t===row[0].t),
        `${prefix}: Search Google sits between Copy and Explain, all actions in one row`,row);
      await select(page,100,0);g=await geometry(page);
      check(g.handleRoom===22&&!g.hidden&&g.visibility==='visible'&&Math.abs(g.bar.t-(g.selBottom+12+g.handleRoom))<=1,
        `${prefix}: at the top of the screen the bar goes below, past the selection handles`,{bar:g.bar,selBottom:g.selBottom,handleRoom:g.handleRoom});
      // The narrowest common phone (320 px): the six actions still share one row.
      await page.setViewportSize({width:320,height:640});await page.waitForTimeout(200);
      await select(page,100,320);
      const narrow=await page.evaluate(()=>[...document.querySelectorAll('#sel-bar > .selection-action')].filter(b=>!b.hidden).map(b=>{const r=b.getBoundingClientRect();return {act:b.dataset.selact,t:Math.round(r.top),r:Math.round(r.right)}}));
      check(narrow.length===6&&narrow.every(b=>b.t===narrow[0].t&&b.r<=320-8),`${prefix}: on a 320 px screen the actions still fit in one row`,narrow);
      await page.evaluate(()=>finalizeSelection('discard'));
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await context.close();
    }
    // Handle drags: while Android moves a selection handle the page gets only
    // selectionchange, then contextmenu as the handle is let go.
    for (const shell of ['HP-Library','original-theme']) {
      const context=await browser.newContext({viewport:{width:412,height:732},isMobile:true,hasTouch:true});
      const page=await context.newPage();
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>localStorage.setItem('hp:book:flow','scroll'));
      const prefix=`${shell}/handle drag`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      const drag=len=>page.evaluate(len=>{const sel=curFrame().contentDocument.getSelection(),r=sel.getRangeAt(0);sel.setBaseAndExtent(r.startContainer,r.startOffset,r.startContainer,len);},len);
      const release=()=>page.evaluate(()=>{const d=curFrame().contentDocument;d.dispatchEvent(new d.defaultView.MouseEvent('contextmenu',{bubbles:true}));});
      await select(page,100,320);
      const before=await geometry(page);
      await drag(120);await page.waitForTimeout(40);let s=await inspect(page);
      check(!s.hidden&&s.visibility==='hidden'&&s.pending,`${prefix}: moving a handle hides the bar at once and keeps the selection open`,s);
      await drag(140);await page.waitForTimeout(1000);s=await inspect(page);
      check(!s.hidden&&s.visibility==='hidden',`${prefix}: a one-second pause in the middle of a drag does not bring the bar back`,s);
      await release();await page.waitForTimeout(40);let g=await geometry(page);s=await inspect(page);
      check(s.visibility==='visible'&&s.selected.length===140&&Math.abs(g.bar.b-(g.selTop-12))<=1,`${prefix}: letting go brings the bar back beside the new passage`,{s,bar:g.bar,selTop:g.selTop});
      await drag(160);await page.waitForTimeout(1000);s=await inspect(page);
      const hiddenWhileQuiet=s.visibility==='hidden';
      await page.waitForTimeout(700);s=await inspect(page);
      check(hiddenWhileQuiet&&s.visibility==='visible'&&s.selected.length===160,`${prefix}: without a release event the bar returns once the selection has been still`,s);
      await drag(100);await page.waitForTimeout(40);s=await inspect(page);
      const hiddenAgain=s.visibility==='hidden';
      await release();await page.waitForTimeout(40);g=await geometry(page);
      check(hiddenAgain&&g.visibility==='visible'&&Math.abs(g.bar.t-before.bar.t)<=1&&Math.abs(g.bar.l-before.bar.l)<=1,`${prefix}: dragging back to the same passage puts the bar back where it was`,{before:before.bar,after:g.bar});
      await page.evaluate(()=>{
        const bar=document.getElementById('sel-bar');window.__hides=0;
        window.__barWatch=new MutationObserver(()=>{if(bar.style.visibility==='hidden')window.__hides++;});
        window.__barWatch.observe(bar,{attributes:true,attributeFilter:['style','hidden']});
      });
      await button(page,'hl-g');await page.waitForTimeout(300);
      const blink=await page.evaluate(()=>{window.__barWatch.disconnect();return {hides:window.__hides,visibility:document.getElementById('sel-bar').style.visibility,hidden:document.getElementById('sel-bar').hidden}});
      check(blink.hides===0&&blink.visibility==='visible'&&!blink.hidden,`${prefix}: choosing a colour does not hide the bar, even for a moment`,blink);
      await page.evaluate(()=>finalizeSelection('discard'));
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await context.close();
    }
    // Whole words: a selection end inside a word moves out to that word's edge,
    // so a saved highlight never splits a word (which re-flows hyphenated text).
    {
      const page=await browser.newPage({viewport:{width:412,height:732}});
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>localStorage.setItem('hp:book:flow','scroll'));
      const prefix='HP-Library/whole words';
      await page.goto(`http://127.0.0.1:${server.address().port}/HP-Library/reader.html?book=book&root=/__selection/`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      const pick=async(id,from,to)=>{
        await page.evaluate(({id,from,to})=>{
          finalizeSelection('discard');for(const h of highlights)removeHlSpan(h.id);highlights=[];saveHighlights();
          const doc=curFrame().contentDocument,p=doc.getElementById(id);p.scrollIntoView({block:'center'});
          const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n));
          const range=doc.createRange();range.setStart(node,from);range.setEnd(node,to);
          const sel=doc.getSelection();sel.removeAllRanges();sel.addRange(range);
        },{id,from,to});
        await page.waitForTimeout(400);
        return page.evaluate(()=>({pending:pendingSel?.text??null,selected:curFrame().contentDocument.getSelection().toString(),hidden:selBar.hidden,mode:barMode}));
      };
      let w=await pick('p2',0,100);
      check(w.pending==='Selection toolbar behavior with ordinary readable prose and enough text to span several lines. Selection'&&!w.hidden&&w.mode==='sel',
        `${prefix}: an end inside a word moves to the end of that word`,w);
      check(w.selected.length===100,`${prefix}: the native selection is left as it was made, so Android keeps its handles`,w);
      const saved=await page.evaluate(()=>{finalizeSelection('commit');return highlights.map(h=>h.text)});
      check(saved.length===1&&saved[0].endsWith('lines. Selection'),`${prefix}: the confirmed highlight holds the whole word`,saved);
      w=await pick('p2',3,26);
      check(w.pending==='Selection toolbar behavior',`${prefix}: a start inside a word moves back to the word's beginning`,w);
      w=await pick('p2',10,17);
      check(w.pending==='toolbar'&&w.selected==='toolbar',`${prefix}: a selection already on word edges is left as it is`,w);
      w=await pick('words',5,11);
      check(w.pending==='couldn’t',`${prefix}: an apostrophe inside a word belongs to the word`,w);
      w=await pick('words',25,29);
      check(w.pending==='well',`${prefix}: a hard hyphen is a word edge, so "well" of "well-known" stays "well"`,w);
      w=await pick('words',25,32);
      check(w.pending==='well-known',`${prefix}: only the word the end falls in is completed`,w);
      const kept=await page.evaluate(async()=>{
        finalizeSelection('discard');for(const h of highlights)removeHlSpan(h.id);highlights=[];saveHighlights();
        const doc=curFrame().contentDocument,p=doc.getElementById('p2');
        const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n));
        const r=doc.createRange();r.setStart(node,3);r.setEnd(node,100);
        const {start,end}=getRangeOffsets(doc,r);
        const h={id:'hnmid',ch:current,pid:'document',start,end,text:r.toString(),color:'hl-y',style:'highlight'};
        highlights.push(h);saveHighlights();await renderHighlights(doc);
        activeHlId=selectedHlId=h.id;barMode='hl';restoreToolbarSelection(doc);showSelBar(getHighlightVisibleRect(doc,h.id),'hl');
        await new Promise(r=>setTimeout(r,400));
        const out={mode:barMode,pending:!!pendingSel,active:activeHlId,selected:doc.getSelection().toString(),text:h.text,count:highlights.length};
        finalizeSelection('discard');return out;
      });
      check(kept.mode==='hl'&&!kept.pending&&kept.active==='hnmid'&&kept.selected===kept.text&&kept.count===1,
        `${prefix}: a saved highlight that starts and ends inside words keeps its own range when selected`,kept);
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await page.close();
    }
    // In the app the page hands the passage to Android, which opens the browser.
    for (const shell of ['HP-Library','original-theme']) {
      const page=await browser.newPage({viewport:{width:412,height:732}});
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>{
        localStorage.setItem('hp:book:flow','scroll');
        window.open=url=>{window.__opened=url;return null};
        window.BookshelfNative={searchWeb:text=>{window.__searched=text}};
      });
      const prefix=`${shell}/app search`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      await select(page);
      const passage=await page.evaluate(()=>pendingSel.text.replace(/\s+/g,' ').trim());
      await button(page,'google');const s=await inspect(page);
      const got=await page.evaluate(()=>({searched:window.__searched??null,opened:window.__opened??null}));
      check(got.searched===passage&&got.opened===null&&s.hidden&&!s.pending&&await page.evaluate(()=>document.getElementById('dict-overlay').hidden),
        `${prefix}: the passage goes to Android, which opens the browser`,{got,passage,s});
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await page.close();
    }
    // Note: tags (Reaction first, then the tags used in any book) and Post to X,
    // with the note's posts shown as they will read on X.
    for (const [shell, chrome] of [['HP-Library',''],['original-theme',''],['HP-Library','ink'],['HP-Library','paper']]) {
      // The book's colours come from its cover; without one, from Home's typeset cover for meta.json's title; without meta.json, for the folder name.
      fixtureMeta = shell==='original-theme' ? {id:'book',title:'Persuasion'} : chrome==='paper' ? null : {id:'book',title:'Selection toolbar fixture',cover:'images/front cover.jpg'};
      served.length = 0;
      const context=await browser.newContext({viewport:{width:412,height:732},isMobile:true,hasTouch:true});
      const page=await context.newPage();
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>{
        localStorage.setItem('hp:book:flow','scroll');
        // Another book on this device, with its own tags: Clue twice (in two spellings), Foreshadowing once.
        localStorage.setItem('hp:other-book:highlights',JSON.stringify([
          {id:'hnx1',ch:0,start:0,end:5,text:'Hello',color:'hl-y',note:'A',tags:['Foreshadowing','Clue']},
          {id:'hnx2',ch:0,start:9,end:14,text:'world',color:'hl-y',tags:['clue']}]));
        window.__keyboard=[];
        window.__defined=[];
        window.BookshelfNative={showKeyboard:()=>window.__keyboard.push('show'),hideKeyboard:()=>window.__keyboard.push('hide'),define:w=>{window.__defined.push(w);return ''}};
      });
      const prefix=`${shell}${chrome?' '+chrome:''}/note tags`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/${chrome?'&chrome='+chrome:''}`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow();tocTitles[spine[current]]='4. The Burrow';});await page.waitForTimeout(400);
      const editor=()=>page.evaluate(()=>{
        const o=document.getElementById('note-overlay'),c=document.getElementById('note-card').getBoundingClientRect(),ch=document.getElementById('note-chapter');
        return {open:!o.hidden,tags:[...document.querySelectorAll('#note-tag-list li span')].map(s=>s.textContent),
          offered:[...document.querySelectorAll('#note-tag-suggest button')].map(b=>b.dataset.tag),
          x:document.getElementById('note-x').checked,panel:!document.getElementById('note-x-panel').hidden,
          chapter:ch.hidden?null:ch.textContent,hashtag:document.getElementById('note-hashtag').value,label:document.getElementById('note-x-label').textContent,
          parts:[...document.querySelectorAll('#note-parts li')].map(li=>({text:li.querySelector('.note-part-text').textContent,size:li.querySelector('.note-part-size').textContent})),
          card:{l:c.left,t:c.top,r:c.right,b:c.bottom},vw:innerWidth,vh:innerHeight,bar:document.getElementById('sel-bar').hidden,
          saved:JSON.parse(localStorage.getItem(HN)||'[]'),focused:document.activeElement?.id||null,keyboard:[...window.__keyboard]};
      });
      const tap=async selector=>{await page.tap(selector);await page.waitForTimeout(80);};
      // The quote card: drawn once its fonts are in; `sig` tells one picture from another.
      const cardState=async()=>{
        await page.waitForFunction(()=>document.getElementById('note-x-panel').hidden||!!document.getElementById('note-card-canvas').dataset.shape,null,{timeout:5000}).catch(()=>{});
        await page.waitForTimeout(60);
        return page.evaluate(()=>{
          const c=document.getElementById('note-card-canvas'),f=document.getElementById('note-card-figure').getBoundingClientRect(),card=document.getElementById('note-card').getBoundingClientRect();
          let ink=0;const d=c.width>300?c.getContext('2d').getImageData(0,0,c.width,c.height).data:[];for(let i=0;i<d.length;i+=4*101)ink+=d[i]+d[i+1]*3+d[i+2]*7;
          const h=editingNote;
          const paperShare=d=>{if(!bookColours||!d.length)return 0;const hx=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),a=hx(bookColours.bg),ab=hx(bookColours.bg2).map((v,k)=>v-a[k]),L=ab.reduce((s,v)=>s+v*v,0)||1;
            let n=0,seen=0;for(let i=0;i<d.length;i+=4*97){seen++;const p=[d[i],d[i+1],d[i+2]],t=Math.max(0,Math.min(1,ab.reduce((s,v,k)=>s+v*(p[k]-a[k]),0)/L));if(Math.hypot(...p.map((v,k)=>v-(a[k]+ab[k]*t)))<=14)n++;}return n/seen};
          return {shown:!document.getElementById('note-x-panel').hidden&&f.height>0,w:c.width,h:c.height,shape:c.dataset.shape||null,
            why:document.getElementById('note-card-why').textContent,brief:noteCard,label:noteCard?QuoteCard.label(noteCard,!noteCardAuto):null,
            note:document.getElementById('note-text').value,rules:h?QuoteCard.brief(h.text,{note:document.getElementById('note-text').value,book:!!bookColours}):null,
            colours:bookColours??null,paper:paperShare(d),valid:QuoteCard.valid(noteCard),alt:c.getAttribute('aria-label'),passage:h?QuoteCard.alt(h.text):null,
            sig:`${c.width}x${c.height}:${ink}`,fits:f.left>=card.left-0.5&&f.right<=card.right+0.5,
            focused:document.activeElement?.id||null,defined:[...window.__defined]};
        });
      };
      const reopen=async()=>{
        await page.evaluate(()=>{activeHlId=highlights[0].id;selectedHlId=activeHlId;});await page.waitForTimeout(100);
        await page.evaluate(()=>document.querySelector('#sel-bar [data-selact="note"]').click());await page.waitForTimeout(120);
        return editor();
      };
      const list=()=>page.evaluate(()=>{renderNotesList();return {
        filter:[...notesList.querySelectorAll('.nl-filter button')].map(b=>({tag:b.dataset.tag,text:b.textContent,on:b.getAttribute('aria-pressed')==='true'})),
        entries:[...notesList.querySelectorAll('li[data-hn-id]')].map(li=>({id:li.dataset.hnId,tags:[...li.querySelectorAll('.nl-tag')].map(t=>t.textContent)}))}});

      await select(page,100,320);
      await button(page,'note');
      let e=await editor();
      check(e.open&&e.bar&&e.saved.length===1&&!e.saved[0].tags&&e.tags.length===0,`${prefix}: Note opens the editor on a new highlight with no tags`,e);
      check(e.offered.join(',')==='Reaction,Clue,Foreshadowing',`${prefix}: it offers Reaction first, then the tags used in other books, most used first`,e.offered);
      check(!e.x&&!e.panel,`${prefix}: Post to X starts off, with no posts shown`,{x:e.x,panel:e.panel});
      check(e.focused==='note-text'&&e.keyboard.includes('show'),`${prefix}: the note box is focused with the keyboard up`,{focused:e.focused,keyboard:e.keyboard});
      check(e.card.l>=0&&e.card.r<=e.vw&&e.card.t>=0&&e.card.b<=e.vh,`${prefix}: the editor fits the screen`,e.card);
      let l=await list();
      check(l.filter.length===0&&l.entries.length===1&&l.entries[0].tags.length===0,`${prefix}: with no tags in the book the Highlights tab has no tag row`,l);

      await tap('#note-tag-suggest button[data-tag="Clue"]');e=await editor();
      check(e.tags.join(',')==='Clue'&&!e.offered.includes('Clue')&&e.focused==='note-text',`${prefix}: tapping a suggested tag adds it, and the note box keeps the keyboard`,e);
      await page.fill('#note-tag-input','#plot  twist');await page.press('#note-tag-input','Enter');e=await editor();
      check(e.tags.join(',')==='Clue,plot twist',`${prefix}: a typed tag is added on Enter, without its # and extra spaces`,e.tags);
      await page.fill('#note-tag-input','CLUE');await page.press('#note-tag-input','Enter');e=await editor();
      check(e.tags.join(',')==='Clue,plot twist',`${prefix}: the same tag in other letters is not added twice`,e.tags);
      await page.fill('#note-tag-input','fore');e=await editor();
      check(e.offered.join(',')==='Foreshadowing',`${prefix}: typing narrows the suggestions`,e.offered);
      await page.fill('#note-tag-input','foreshadowing,');e=await editor();
      check(e.tags.join(',')==='Clue,plot twist,Foreshadowing',`${prefix}: a comma adds the tag, spelled as it already is in other books`,e.tags);
      await tap('#note-tag-list li:nth-child(2) button');e=await editor();
      check(e.tags.join(',')==='Clue,Foreshadowing'&&e.offered.includes('Reaction'),`${prefix}: × takes a tag off`,e);

      await page.fill('#note-text','Oh no, Dobby.');
      await page.focus('#note-text');
      await tap('#note-x');e=await editor();
      check(e.x&&e.panel&&e.tags.join(',')==='Clue,Foreshadowing,Reaction'&&e.focused==='note-text',`${prefix}: turning on Post to X adds the Reaction tag and leaves the keyboard up`,e);
      check(e.chapter==='Ch 4'&&e.hashtag==='#SelectionToolbarFixture',`${prefix}: it offers the chapter number and a hashtag made from the title`,{chapter:e.chapter,hashtag:e.hashtag});
      let card=await cardState();
      check(card.shown&&card.valid&&JSON.stringify(card.brief)===JSON.stringify(card.rules)&&card.w===1200&&card.h===675&&card.shape==='wide'&&card.fits,
        `${prefix}: Post to X shows the quote card the rules chose for the passage, drawn 1200 x 675 and fitting the editor`,card);
      check(card.why===card.label&&card.why.length>0&&card.alt===`Quote card: ${card.passage}`&&card.focused==='note-text',
        `${prefix}: under the card it says why (${card.why}); the card is described by its passage; the keyboard stays up`,{why:card.why,alt:card.alt,focused:card.focused});
      check(card.defined.length>=1&&card.defined.length<=6&&card.defined.every(w=>w.length>=5&&(card.passage.toLowerCase().includes(w)||card.note.toLowerCase().includes(w))),
        `${prefix}: words the lists don't know, in the passage and the note, are looked up in the offline dictionary, six at most`,card.defined);
      const want=fixtureMeta?.cover?await page.evaluate(async()=>{const img=new Image();img.src='/__selection/book/images/front%20cover.jpg';await img.decode();
          const w=48,h=Math.max(1,Math.min(96,Math.round(48*img.naturalHeight/img.naturalWidth))),c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(img,0,0,w,h);
          return QuoteCard.coverColours(x.getImageData(0,0,w,h).data,w,h)}):QC.typesetColours(fixtureMeta?fixtureMeta.title:'book');
      check(card.brief?.palette==='book'&&JSON.stringify(card.colours)===JSON.stringify(want)&&card.paper>0.5&&(!fixtureMeta?.cover||served.includes('images/front%20cover.jpg')),
        `${prefix}: the card has the book's colours, ${fixtureMeta?.cover?'from its cover (its path in meta.json, a space and all)':fixtureMeta?'from Home\'s typeset cover for its title':'from the typeset cover for its folder name, with no meta.json'}`,{brief:card.brief,colours:card.colours,want,paper:card.paper,served});
      const legacy=await page.evaluate(()=>{const before={x:editingNote.x,note:editingNote.note};
        editingNote.x={chapter:4,card:{...noteCard,palette:'midnight'}};editingNote.note=document.getElementById('note-text').value;noteCard=null;noteCardDrawn='';renderNoteCard();
        const out={auto:noteCardAuto,palette:noteCard.palette,label:QuoteCard.label(noteCard,!noteCardAuto)};
        editingNote.x=before.x;editingNote.note=before.note;noteCard=null;noteCardDrawn='';renderNoteCard();return out});
      check(legacy.auto&&legacy.palette==='book'&&!legacy.label.startsWith('Shuffled'),`${prefix}: a card saved before cards had the book's colours still follows the note, now in the book's colours`,legacy);
      card=await cardState();
      const firstCard=card;
      await page.fill('#note-text','So creepy. A nightmare.');await page.waitForTimeout(600);card=await cardState();
      check(card.brief?.mood==='fear'&&!card.brief.quiet&&card.why.startsWith('Dread \u00b7 from \u201ccreepy\u201d')&&JSON.stringify(card.brief)===JSON.stringify(card.rules)&&card.sig!==firstCard.sig,
        `${prefix}: the card follows the note as it's typed ("creepy" makes it Dread)`,{brief:card.brief,why:card.why});
      await page.fill('#note-text','Oh no, Dobby.');await page.waitForTimeout(600);card=await cardState();
      check(JSON.stringify(card.brief)===JSON.stringify(firstCard.brief)&&card.sig===firstCard.sig&&card.why===firstCard.why,
        `${prefix}: taking those words out brings the first card back`,{brief:card.brief,first:firstCard.brief});
      const beforeShuffle=card;
      await page.screenshot({path:path.join(out,`note-card-${shell}${chrome?'-'+chrome:''}.png`)});
      await tap('#note-card-shuffle');card=await cardState();
      check(card.valid&&JSON.stringify(card.brief)!==JSON.stringify(firstCard.brief)&&card.sig!==firstCard.sig&&card.why.startsWith('Shuffled \u00b7 ')&&card.focused==='note-text'&&card.brief.palette==='book'&&card.paper>0.5,
        `${prefix}: Shuffle draws another design in the same colours, says so, and leaves the keyboard up`,{before:firstCard.brief,after:card.brief,why:card.why});
      check(card.defined.length===beforeShuffle.defined.length,`${prefix}: Shuffle doesn't look the words up again`,card.defined);
      // As on the phone: the tap scrolls the editor up to the focused note box. The card comes back into view.
      const kept=await page.evaluate(async()=>{const c=document.getElementById('note-card');c.style.maxHeight='300px';
        document.getElementById('note-card-figure').scrollIntoView({block:'nearest'});const top=c.scrollTop;
        document.getElementById('note-card-shuffle').click();c.scrollTop=0;
        await new Promise(r=>setTimeout(r,700));const out={top,now:c.scrollTop,scrolls:c.scrollHeight>c.clientHeight};c.style.maxHeight='';return out});
      check(kept.scrolls&&kept.top>0&&Math.abs(kept.now-kept.top)<=1,`${prefix}: if the editor jumps up after Shuffle, it goes back to the card`,kept);
      card=await cardState();
      const shuffledCard=card.brief;
      const short='Ch 4 · #SelectionToolbarFixture\nOh no, Dobby.';
      check(e.parts.length===1&&e.parts[0].text===short&&e.label==='On X · 1 post'&&e.parts[0].size===`${short.length}/280`,`${prefix}: a short note shows as one post, chapter and hashtag on top, with its size`,e.parts);
      await tap('#note-tag-list li:nth-child(3) button');e=await editor();
      check(e.x&&e.tags.join(',')==='Clue,Foreshadowing',`${prefix}: the Reaction tag can be taken off with Post to X still on`,e);
      await tap('#note-tag-suggest button[data-tag="Reaction"]');
      const long='He is warning him, not threatening him. '.repeat(16).trim();
      await page.fill('#note-text',long);e=await editor();
      check(e.parts.length===3&&e.parts.every((p,i)=>p.text.endsWith(` (${i+1}/3)`)&&Number(p.size.split('/')[0])<=280)&&e.label==='On X · 3 posts'&&e.parts[0].text.startsWith('Ch 4 · #SelectionToolbarFixture\n')&&!e.parts[1].text.includes('#'),
        `${prefix}: a long note shows as (1/3) to (3/3), each under 280, the header on the first`,e.parts);
      // A keyboard covering the lower 45% of the page, as on the phone: the page keeps its
      // height and only the visual viewport shrinks. The card fits above it with Save in view.
      const kb=await page.evaluate(()=>{const visible=Math.round(innerHeight*0.55),real=Object.getOwnPropertyDescriptor(window,'visualViewport');
        Object.defineProperty(window,'visualViewport',{configurable:true,value:{height:visible,offsetTop:0,addEventListener(){}}});
        fitNoteToViewport();
        const card=document.getElementById('note-card'),save=document.getElementById('note-save'),cr=card.getBoundingClientRect(),sr=save.getBoundingClientRect();
        const hit=document.elementFromPoint(sr.left+sr.width/2,sr.top+sr.height/2);
        const out={visible,card:{t:cr.top,b:cr.bottom},scrolls:card.scrollHeight>card.clientHeight+1,save:{t:sr.top,b:sr.bottom},saveHit:save.contains(hit)};
        if(real)Object.defineProperty(window,'visualViewport',real);else delete window.visualViewport;fitNoteToViewport();out.restored=document.getElementById('note-overlay').getBoundingClientRect().height===innerHeight;return out});
      check(kb.card.t>=0&&kb.card.b<=kb.visible+0.5&&kb.scrolls&&kb.save.b<=kb.visible+0.5&&kb.saveHit&&kb.restored,
        `${prefix}: with the keyboard up the editor fits above it, scrolls, and Save stays in view`,kb);
      await page.fill('#note-hashtag','my book club');e=await editor();
      check(e.parts[0].text.startsWith('Ch 4 · #MyBookClub\n'),`${prefix}: a hashtag typed with spaces is joined the way X needs`,e.parts[0]);
      await page.fill('#note-text','The way he says it like a warning.');
      await page.fill('#note-tag-input','Dobby');
      await page.click('#note-save');await page.waitForTimeout(250);
      e=await editor();
      const h=e.saved[0];
      check(!e.open&&e.saved.length===1&&h.note==='The way he says it like a warning.'&&h.tags?.join(',')==='Clue,Foreshadowing,Reaction,Dobby'&&h.x?.chapter===4&&h.x?.tag==='#MyBookClub'&&!('reaction' in h),
        `${prefix}: Save keeps the note, its tags (with one still being typed), and the chapter and hashtag for X`,h);
      check(JSON.stringify(h.x?.card)===JSON.stringify(shuffledCard),`${prefix}: Save keeps the card's design with the note`,{saved:h.x?.card,shown:shuffledCard});
      check(e.keyboard.includes('hide'),`${prefix}: closing the editor puts the keyboard away`,e.keyboard);
      const look=await page.evaluate(id=>{const doc=curFrame().contentDocument,s=doc.querySelector(`[data-hn-id="${id}"]`);return {note:s?.classList.contains('hp-note'),line:s?.style.borderBottom,after:s&&doc.defaultView.getComputedStyle(s,'::after').content}},h.id);
      check(look.note&&!!look.line&&(look.after==='none'||look.after==='normal'),`${prefix}: on the page it looks like any other note, with no mark`,look);

      // The Highlights tab: each entry's tags, and a row of this book's tags to show only one.
      await page.evaluate(()=>{highlights.push({...highlights[0],id:'hnz',note:undefined,tags:['Clue'],x:undefined},{...highlights[0],id:'hnw',note:undefined,tags:undefined,x:undefined});saveHighlights();});
      l=await list();
      check(l.filter.map(f=>f.text).join('|')==='All3|Clue2|Dobby1|Foreshadowing1|Reaction1'&&l.filter[0].on,`${prefix}: the Highlights tab shows this book's tags, most used first, with All chosen`,l.filter);
      check(l.entries.length===3&&l.entries.find(x=>x.id===h.id)?.tags.join(',')==='Clue,Foreshadowing,Reaction,Dobby'&&l.entries.find(x=>x.id==='hnw')?.tags.length===0,`${prefix}: each entry shows its tags`,l.entries);
      await page.evaluate(()=>notesList.querySelector('.nl-filter button[data-tag="clue"]').click());l=await list();
      check(l.entries.map(x=>x.id).sort().join()===[h.id,'hnz'].sort().join()&&l.filter.find(f=>f.tag==='clue')?.on,`${prefix}: tapping a tag shows only the annotations with it`,l);
      await page.evaluate(()=>notesList.querySelector('.nl-filter button[data-tag="reaction"]').click());l=await list();
      check(l.entries.map(x=>x.id).join()===h.id,`${prefix}: Reaction shows only the reactions`,l.entries);
      await page.evaluate(()=>notesList.querySelector('.nl-filter button[data-tag=""]').click());l=await list();
      check(l.entries.length===3&&l.filter[0].on,`${prefix}: All shows every annotation again`,l);
      await page.evaluate(()=>{highlights=highlights.slice(0,1);saveHighlights();});

      // Opening it again: tags and X as saved; Cancel changes nothing; Post to X off keeps the tags.
      e=await reopen();
      check(e.open&&e.tags.join(',')==='Clue,Foreshadowing,Reaction,Dobby'&&e.x&&e.chapter==='Ch 4'&&e.hashtag==='#MyBookClub'&&e.parts[0]?.text==='Ch 4 · #MyBookClub\nThe way he says it like a warning.',
        `${prefix}: Note on the saved note reopens its tags and its X posts as written`,e);
      card=await cardState();
      check(JSON.stringify(card.brief)===JSON.stringify(shuffledCard)&&card.why===QC.label(shuffledCard,true)&&card.why.startsWith('Shuffled'),
        `${prefix}: it reopens with the card as chosen, still saying it was shuffled`,{brief:card.brief,why:card.why});
      await page.fill('#note-text','So creepy. A nightmare.');await page.waitForTimeout(600);card=await cardState();
      check(JSON.stringify(card.brief)===JSON.stringify(shuffledCard),`${prefix}: a shuffled card stays put while the note is edited`,card.brief);
      await page.fill('#note-text','The way he says it like a warning.');
      const reopened=card;await tap('#note-card-shuffle');card=await cardState();
      check(JSON.stringify(card.brief)!==JSON.stringify(shuffledCard)&&card.sig!==reopened.sig,`${prefix}: Shuffle on a saved card moves on to a design not already shown`,card.brief);
      await tap('#note-tag-list li:nth-child(1) button');await tap('#note-x');
      await page.click('#note-cancel');await page.waitForTimeout(150);e=await editor();
      check(!e.open&&e.saved[0].tags?.length===4&&e.saved[0].x?.tag==='#MyBookClub'&&JSON.stringify(e.saved[0].x?.card)===JSON.stringify(shuffledCard),`${prefix}: Cancel leaves the note (and its card) as it was`,e.saved);
      e=await reopen();await tap('#note-x');await page.click('#note-save');await page.waitForTimeout(150);e=await editor();
      check(!e.saved[0].x&&e.saved[0].tags?.includes('Reaction'),`${prefix}: turning Post to X off drops the X part and keeps the Reaction tag`,e.saved[0]);
      e=await reopen();
      await page.fill('#note-text','Not saved.');
      const handled=await page.evaluate(()=>closeAnyOverlay());e=await editor();
      check(handled&&!e.open&&e.saved[0].note==='The way he says it like a warning.',`${prefix}: Back closes the editor and keeps nothing`,{handled,e});
      e=await reopen();
      for (let i=0;i<4;i++) await tap('#note-tag-list li:nth-child(1) button');
      await page.click('#note-save');await page.waitForTimeout(150);e=await editor();
      check(!('tags' in e.saved[0]),`${prefix}: with every tag taken off the note keeps no tags`,e.saved[0]);
      // The next note in the book starts its X part with the hashtag used last.
      await select(page,100,320);await button(page,'note');await tap('#note-x');e=await editor();
      check(e.open&&e.hashtag==='#MyBookClub',`${prefix}: the next note in the book starts with the hashtag used last`,{hashtag:e.hashtag});
      await page.click('#note-cancel');await page.waitForTimeout(120);

      // The chapter number from a chapter's own opening words.
      const fromText=await page.evaluate(()=>{const doc=curFrame().contentDocument,h=doc.createElement('h1');h.textContent='Chapter Two';doc.body.prepend(h);const n=reactionChapter(current);h.remove();return n});
      // As the phone's copy has it: "Chapter 15" and the title in separate paragraphs, no space between.
      const split=await page.evaluate(()=>{const doc=curFrame().contentDocument,box=doc.createElement('div');box.innerHTML='<p> </p><p>Chapter 15</p><p><span role="heading">Aragog</span></p>';doc.body.prepend(box);const n=reactionChapter(current);box.remove();return n});
      const none=await page.evaluate(()=>{delete tocTitles[spine[current]];return reactionChapter(current)});
      check(split===15,`${prefix}: "Chapter 15" in its own paragraph above the title still gives 15`,{split});
      check(fromText===2&&none===null,`${prefix}: the chapter comes from its opening "Chapter Two"; with no number anywhere there is none`,{fromText,none});
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await context.close();
    }
    // No internet: Android answers false and the page shows the offline dictionary's card.
    for (const [shell, chrome] of [['HP-Library',''],['original-theme',''],['HP-Library','ink'],['HP-Library','paper']]) {
      const context=await browser.newContext({viewport:{width:412,height:732},isMobile:true,hasTouch:true});
      const page=await context.newPage();
      const errors=[];page.on('pageerror', e=>errors.push(e.stack || String(e)));
      await page.addInitScript(()=>{
        localStorage.setItem('hp:book:flow','scroll');
        window.open=url=>{window.__opened=url;return null};
        window.__online=false;window.__definition='';
        window.BookshelfNative={searchWeb:text=>{window.__searched=text;return window.__online},define:text=>{window.__defined=text;return window.__definition}};
      });
      const prefix=`${shell}${chrome?' '+chrome:''}/offline dictionary`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/${chrome?'&chrome='+chrome:''}`);
      await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);
      await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
      const word=async(definition,online=false)=>{
        await page.evaluate(({definition,online})=>{
          finalizeSelection('discard');hideDefinition();
          window.__online=online;window.__definition=definition;window.__defined=null;window.__searched=null;
          const doc=curFrame().contentDocument,p=doc.getElementById('words');p.scrollIntoView({block:'center'});
          const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n));
          const r=doc.createRange();r.setStart(node,5);r.setEnd(node,13);   // "couldn’t"
          const sel=doc.getSelection();sel.removeAllRanges();sel.addRange(r);
        },{definition,online});
        await page.waitForTimeout(400);
        await button(page,'google');
        return page.evaluate(()=>{
          const o=document.getElementById('dict-overlay'),c=document.getElementById('dict-card'),r=c.getBoundingClientRect();
          return {open:!o.hidden,searched:window.__searched,defined:window.__defined,opened:window.__opened??null,
            barHidden:selBar.hidden,pending:!!pendingSel,saved:highlights.length,word:document.getElementById('dict-word').textContent,
            pos:[...c.querySelectorAll('.dict-pos')].map(x=>x.textContent),lemmas:[...c.querySelectorAll('.dict-lemma')].map(x=>x.textContent),
            senses:c.querySelectorAll('.dict-senses li').length,empty:c.querySelector('.dict-empty')?.textContent||null,
            credit:document.getElementById('dict-credit').textContent,
            box:{l:r.left,t:r.top,r:r.right,b:r.bottom},vw:innerWidth,vh:innerHeight,scrolls:c.scrollHeight>c.clientHeight};
        });
      };
      const found=JSON.stringify({query:'couldn’t',word:"couldn't",
        entries:[{w:"couldn't",p:'verb',s:['Could not (negative auxiliary).']}],
        forms:[{word:'could',entries:[{w:'could',p:'verb',s:['simple past of can','Used to express possibility.']},{w:'Could',p:'name',s:['A surname.']}]}]});
      let d=await word(found);
      check(d.open&&d.searched==='couldn’t'&&d.defined==='couldn’t'&&d.opened===null&&d.barHidden&&!d.pending&&d.saved===0,
        `${prefix}: offline, Search asks the dictionary and opens its card in place of the bar, saving nothing`,d);
      check(d.word==="couldn't"&&d.pos.join('|')==='verb|verb|Could · proper noun'&&d.lemmas.join('|')==='could'&&d.senses===4&&/Wiktionary, CC BY-SA 4\.0/.test(d.credit),
        `${prefix}: the card shows the word, its senses, then the word it is a form of, with the credit`,d);
      check(d.box.l>=0&&d.box.t>=0&&d.box.r<=d.vw&&d.box.b<=d.vh,`${prefix}: the card fits the screen`,d);
      await page.click('#dict-close');
      check(await page.evaluate(()=>document.getElementById('dict-overlay').hidden&&!document.querySelector('#dict-body *')),`${prefix}: Close hides and empties the card`,null);
      await word(found);
      const back=await page.evaluate(()=>[window.__handleBack(),document.getElementById('dict-overlay').hidden]);
      check(back[0]===true&&back[1]===true,`${prefix}: Android Back closes the card first`,back);
      d=await word(JSON.stringify({query:'Couldn’t',word:'Couldn’t',entries:[{w:"couldn't",p:'verb',s:['Could not.']},{w:"Couldn't",p:'name',s:['A made-up name.']}],forms:[]}));
      check(d.word==="couldn't"&&d.pos.join('|')==="verb|Couldn't · proper noun",`${prefix}: the heading is the first entry's spelling; other spellings are named on their line`,d);
      d=await word('');
      check(d.open&&d.word==='couldn’t'&&/isn’t in the offline dictionary/.test(d.empty||'')&&d.senses===0,`${prefix}: a word it lacks gets a plain message`,d);
      const many=JSON.stringify({query:'couldn’t',word:"couldn't",entries:[{w:"couldn't",p:'verb',s:Array.from({length:12},(_,i)=>`Sense ${i+1}: `+'a long definition that wraps across several lines of the card. '.repeat(2))},{w:"couldn't",p:'noun',s:Array.from({length:12},(_,i)=>`Noun sense ${i+1}.`)}],forms:[]});
      d=await word(many);
      check(d.open&&d.scrolls&&d.box.t>=0&&d.box.b<=d.vh&&d.senses===24,`${prefix}: a long entry scrolls inside the card`,d);
      d=await word(found,true);
      check(!d.open&&d.searched==='couldn’t'&&d.defined===null,`${prefix}: online, Search opens Google and leaves the dictionary closed`,d);
      await page.evaluate(()=>{finalizeSelection('discard');hideDefinition()});
      check(errors.length===0,`${prefix}: no reader errors`,errors);
      await context.close();
    }
  } finally {
    fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({passed,failed,results},null,2));
    await browser.close();await new Promise(r=>server.close(r));
  }
  console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
