#!/usr/bin/env node
// Bookmark state is computed on demand, never per scroll frame, and stays truthful.
// Toggling shows no alert: the menu's filled/outline icon is the feedback (user request, 27 Nov 2026).
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_BOOKMARK_OUT || 'verification/sol-validation/bookmark-state-2026-10-17/browser');
fs.mkdirSync(out, {recursive:true});
const prior = process.env.SOL_READER_REF ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const paragraph = (i,p) => `<p id="p${p}">Chapter ${i}, paragraph ${p}. ${'Ordinary readable prose for bookmark state checks. '.repeat(6)}</p>`;
const chapter = (i,count) => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>
${Array.from({length:count},(_,p)=>paragraph(i,p)).join('\n')}
</body></html>`;
const sizes = [40, 3000];
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__bookmarks/book/')) {
    const name=u.pathname.slice('/__bookmarks/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
    if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if(name==='package.opf')return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Bookmark state fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${sizes.map((_,i)=>`<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${sizes.map((_,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if(name==='nav.xhtml')return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${sizes.map((_,i)=>`<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    const m=name.match(/^chapter(\d)\.xhtml$/);if(m&&sizes[+m[1]])return res.end(chapter(+m[1],sizes[+m[1]]));
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
  if(prior&&path.basename(file)==='reader.js')return res.end(prior);
  fs.createReadStream(file).pipe(res);
});
const results=[], timings=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}
async function ready(p,i){await p.waitForFunction(i=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&(i==null||current===i),i);await p.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));await p.waitForTimeout(80);}
const settle=p=>p.waitForTimeout(1000); // SETTLE_MS is 700
const captures=p=>p.evaluate(()=>window.__captures);
const resetCaptures=p=>p.evaluate(()=>{window.__captures=0;});
// Opens the overflow menu (computes on demand), reads the label, closes it again.
async function menuLabel(p){return p.evaluate(()=>{const b=document.getElementById('btn-menu');b.click();const label=document.getElementById('bm-toggle-label').textContent;b.click();return label;});}
async function openMenu(p){await p.evaluate(()=>{if(document.getElementById('overflow-menu').hidden)document.getElementById('btn-menu').click();});}
async function liveLabel(p){return p.evaluate(()=>document.getElementById('bm-toggle-label').textContent);}
// Clears the alert line, toggles from the menu, and reports whether any alert appeared.
async function toggleFromMenu(p){await openMenu(p);await p.evaluate(()=>{const h=document.getElementById('pull-hint');h.hidden=true;h.textContent='';document.querySelector('[data-menuact="bm-toggle"]').click();});await p.waitForTimeout(100);return p.evaluate(()=>{const h=document.getElementById('pull-hint');return {shown:!h.hidden,text:h.textContent};});}
// Opens the menu (which refreshes the state), reads the icon, closes it again.
async function menuIcon(p){return p.evaluate(()=>{const b=document.getElementById('btn-menu');b.click();const fill=document.getElementById('bm-toggle-icon').getAttribute('fill');b.click();return fill==='currentColor'?'filled':'outline';});}
async function direct(p,i){await p.evaluate(i=>loadChapter(i,'start'),i);await ready(p,i);}
// Moves to a paragraph in either flow, then lets scrolling settle.
async function moveTo(p,id){await p.evaluate(id=>{const w=curFrame().contentWindow,el=w.document.getElementById(id);el.scrollIntoView({block:'start',inline:'start'});if(isPaged())showPage(w,pageOf(w),true);},id);await settle(p);}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{for(const shell of ['HP-Library','original-theme'])for(const flow of ['scroll','paged']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),prefix=`${shell}/${flow}`,errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(flow=>localStorage.setItem('hp:book:flow',flow),flow);
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__bookmarks/`);
  await ready(p,0);
  await p.evaluate(()=>{window.__captures=0;const capture=ReadingLayout.capture;ReadingLayout.capture=d=>{window.__captures++;return capture(d);};
    const progress=updateGlobalProgress;window.__progressMs=[];updateGlobalProgress=function(...a){const t=performance.now();try{return progress.apply(this,a);}finally{window.__progressMs.push(performance.now()-t);}};});
  await direct(p,1);await settle(p);

  // 1. No text scans while scrolling/turning pages; at most the checkpoint's own scan after settling.
  await resetCaptures(p);
  const moved=await p.evaluate(async()=>{const w=curFrame().contentWindow,start=isPaged()?pageOf(w):w.scrollY;
    for(let i=0;i<40;i++){if(isPaged())showPage(w,pageOf(w)+1,true);else w.scrollBy(0,400);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
    return {start,end:isPaged()?pageOf(w):w.scrollY,captures:window.__captures};});
  check(moved.end>moved.start&&moved.captures===0,`${prefix}: 40 scroll/page steps perform no text scans before settling`,moved);
  await settle(p);
  const settled=await captures(p);
  check(settled<=1,`${prefix}: settling costs at most the checkpoint's own scan`,{settled});

  // 2. Opening the menu in a chapter without bookmarks needs no scan.
  await resetCaptures(p);
  let label=await menuLabel(p);
  check(label==='Add bookmark'&&await captures(p)===0,`${prefix}: menu without bookmarks shows Add with no text scan`,{label,captures:await captures(p)});

  // 3. Real menu toggle, then away and back.
  await moveTo(p,'p1200');
  let hint=await toggleFromMenu(p);
  const bookmark=await p.evaluate(()=>bookmarks.find(b=>b.ch===current));
  label=await menuLabel(p);let icon=await menuIcon(p);
  check(!hint.shown&&!hint.text&&!!bookmark&&label==='Remove bookmark'&&icon==='filled',`${prefix}: adding from the menu shows no alert; the menu shows a filled icon and Remove bookmark`,{hint,label,icon});
  await moveTo(p,'p2400');label=await menuLabel(p);
  check(label==='Add bookmark',`${prefix}: far from the bookmark the menu shows Add`,{label});
  await p.evaluate(a=>ReadingLayout.restore(curFrame().contentDocument,a),bookmark.anchor);await settle(p);label=await menuLabel(p);
  check(label==='Remove bookmark',`${prefix}: back at the bookmark the menu shows Remove`,{label});

  // 4. While the menu stays open, settling updates its label.
  await openMenu(p);
  await moveTo(p,'p2400');
  check(await liveLabel(p)==='Add bookmark',`${prefix}: an open menu updates after scrolling settles`,{label:await liveLabel(p)});
  await p.evaluate(a=>ReadingLayout.restore(curFrame().contentDocument,a),bookmark.anchor);await settle(p);
  check(await liveLabel(p)==='Remove bookmark',`${prefix}: an open menu updates on return to the bookmark`,{label:await liveLabel(p)});
  await p.evaluate(()=>document.getElementById('btn-menu').click());

  // 5. Other chapter via Contents, then the drawer bookmark, then removal via the menu.
  await p.evaluate(()=>openDrawer('contents'));await p.locator('#toc-list a[data-chapter="0"]').click();await ready(p,0);
  label=await menuLabel(p);check(label==='Add bookmark',`${prefix}: another chapter shows Add after landing`,{label});
  await p.evaluate(()=>openDrawer('bookmarks'));await p.locator('#bm-list a').first().click();await ready(p,1);await settle(p);
  label=await menuLabel(p);check(label==='Remove bookmark',`${prefix}: going to the bookmark from the drawer shows Remove`,{label});
  hint=await toggleFromMenu(p);label=await menuLabel(p);icon=await menuIcon(p);
  check(!hint.shown&&!hint.text&&label==='Add bookmark'&&icon==='outline'&&!(await p.evaluate(()=>bookmarks.length)),`${prefix}: removing from the menu shows no alert; the menu shows an outline icon and Add`,{hint,label,icon});

  // 6. Drawer deletion while the menu is open updates it immediately.
  await toggleFromMenu(p);await openMenu(p);
  check(await liveLabel(p)==='Remove bookmark',`${prefix}: re-added bookmark shows Remove`,{label:await liveLabel(p)});
  await p.evaluate(()=>{openDrawer('bookmarks');document.querySelector('#bm-list .bm-del').click();});
  check(await liveLabel(p)==='Add bookmark'&&await p.evaluate(()=>!bookmarks.length),`${prefix}: deleting from the drawer updates the open menu`,{label:await liveLabel(p)});
  await p.evaluate(()=>{closeDrawer();if(!document.getElementById('overflow-menu').hidden)document.getElementById('btn-menu').click();});

  // 7. Same-chapter Back returns the state for a precise jump.
  await moveTo(p,'p1500');await toggleFromMenu(p);const target=await p.evaluate(()=>bookmarks[0].anchor);
  await moveTo(p,'p300');await p.evaluate(a=>{pushNavStack();ReadingLayout.restore(curFrame().contentDocument,a);},target);await settle(p);
  label=await menuLabel(p);check(label==='Remove bookmark',`${prefix}: same-chapter jump to the bookmark shows Remove`,{label});
  await p.evaluate(()=>__handleBack());await settle(p);label=await menuLabel(p);
  check(label==='Add bookmark',`${prefix}: Back away from the bookmark shows Add`,{label});
  await p.evaluate(()=>{bookmarks=[];saveBookmarks();renderBookmarks();});

  // Timing (report only): per-frame progress work near the end of the long chapter.
  await moveTo(p,'p2950');
  await p.evaluate(()=>{bookmarks=[{ch:current,y:0,anchor:{offset:0,viewportY:0},t:'far'}];saveBookmarks();window.__progressMs=[];});
  await p.evaluate(async()=>{const w=curFrame().contentWindow;for(let i=0;i<12;i++){if(isPaged())showPage(w,Math.max(0,pageOf(w)-1),true);else w.scrollBy(0,-120);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}});
  const ms=await p.evaluate(()=>window.__progressMs.slice());
  timings.push({prefix,samples:ms.length,averageMs:ms.length?Math.round(ms.reduce((a,b)=>a+b,0)/ms.length*100)/100:null,maxMs:ms.length?Math.round(Math.max(...ms)*100)/100:null});
  await p.evaluate(()=>{bookmarks=[];saveBookmarks();});
  check(errors.length===0,`${prefix}: no browser errors`,errors);
  await p.close();
 }}finally{await browser.close();server.close();}
 console.log('Per-frame updateGlobalProgress near the end of a 3,000-paragraph chapter (one bookmark in the chapter):');
 for(const t of timings)console.log(`  ${t.prefix}: ${t.samples} frames, average ${t.averageMs} ms, max ${t.maxMs} ms`);
 fs.writeFileSync(path.join(out,`results${prior?'-'+process.env.SOL_READER_REF:''}.json`),JSON.stringify({results,timings},null,2));
 const failed=results.filter(r=>!r.passed).length;console.log(`${results.length-failed} passed, ${failed} failed`);if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
