#!/usr/bin/env node
// Actual reader navigation: saved chapters, real Contents/index clicks and Back.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_JUMPS_OUT || 'verification/sol-validation/chapter-jump-start-2026-10-02/browser');
fs.mkdirSync(out, {recursive:true});
const prior = process.env.SOL_READER_REF ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const chapter = i => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>
${Array.from({length:32},(_,p)=>`<p id="p${p}">${(`Chapter ${i}, paragraph ${p}. Ordinary readable prose for navigation and precise position checks. `).repeat(7)}</p>${p===4?`<p><a id="bare" href="chapter3.xhtml">Chapter three</a> · <a id="guid" href="ibooks:///#chapterguid(guid3)">GUID chapter three</a> · <a id="precise" href="chapter3.xhtml#p12">Passage three</a> · <a id="guidprecise" href="ibooks:///#chapterguid(guid3)#p12">GUID passage</a> · <a id="self" href="chapter${i}.xhtml">This chapter</a></p>`:''}`).join('\n')}
</body></html>`;
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__jumps/book/')) {
    const name=u.pathname.slice('/__jumps/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
    if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if(name==='package.opf')return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Chapter jump fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${[0,1,2,3].map(i=>`<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${[0,1,2,3].map(i=>`<itemref idref="ch${i}" id="guid${i}"/>`).join('')}</spine></package>`);
    if(name==='nav.xhtml')return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${[0,1,2,3].map(i=>`<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}<a href="chapter3.xhtml#p12">Specific subsection</a></nav></body></html>`);
    const m=name.match(/^chapter([0-3])\.xhtml$/);if(m)return res.end(chapter(+m[1]));
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
  if(prior&&path.basename(file)==='reader.js')return res.end(prior);
  fs.createReadStream(file).pipe(res);
});
const results=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}
async function ready(p,i){await p.waitForFunction(i=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&(i==null||current===i),i);await p.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));await p.waitForTimeout(80);}
async function state(p){return p.evaluate(()=>({chapter:current,x:curFrame().contentWindow.scrollX,y:curFrame().contentWindow.scrollY,page:pageOf(curFrame().contentWindow),anchor:ReadingLayout.capture(curFrame().contentDocument),via:__lastRestoreVia,stack:__getNavStack().length,drawer:isDrawerOpen()}));}
const start=s=>s.page===0&&Math.abs(s.x)<1&&Math.abs(s.y)<1;
const same=(a,b)=>a.chapter===b.chapter&&a.page===b.page&&a.anchor.offset===b.anchor.offset&&Math.abs((a.anchor.viewportY||0)-(b.anchor.viewportY||0))<2;
async function direct(p,i,landing='start'){await p.evaluate(({i,landing})=>loadChapter(i,landing),{i,landing});await ready(p,i);}
async function move(p,paragraph='p6'){await p.evaluate(id=>{const el=curFrame().contentDocument.getElementById(id);el.scrollIntoView({block:'start',inline:'start'});if(isPaged())showPage(curFrame().contentWindow,pageOf(curFrame().contentWindow),true);},paragraph);await p.waitForTimeout(380);await p.evaluate(()=>saveReadingPosition());return state(p);}
async function toc(p,i,title){await p.evaluate(()=>openDrawer('contents'));const row=title?p.locator('#toc-list a').filter({hasText:title}):p.locator(`#toc-list a[data-chapter="${i}"]`).first();await row.click();await ready(p,i);return state(p);}
async function back(p){const handled=await p.evaluate(()=>__handleBack());await ready(p);return {handled,position:await state(p)};}
async function link(p,id){
 await p.evaluate(id=>{const w=curFrame().contentWindow,el=w.document.getElementById(id);el.scrollIntoView({block:'center',inline:'start'});if(isPaged()){const r=el.getClientRects()[0];showPage(w,Math.floor((r.left+w.scrollX)/w.innerWidth),true);}hideToolbarNow();},id);
 await p.waitForTimeout(350);
 const xy=await p.evaluate(id=>{const f=curFrame(),w=f.contentWindow,fr=f.getBoundingClientRect(),r=[...w.document.getElementById(id).getClientRects()].find(r=>r.left>=0&&r.right<=w.innerWidth&&r.top>=0&&r.bottom<=w.innerHeight);if(!r)throw new Error('Link has no visible rect');return {x:fr.left+(r.left+r.width/2)*fr.width/w.innerWidth,y:fr.top+(r.top+r.height/2)*fr.height/w.innerHeight};},id);
 const origin=await state(p);await p.mouse.click(xy.x,xy.y);await p.waitForTimeout(200);await ready(p);return origin;
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{for(const shell of ['HP-Library','original-theme'])for(const flow of ['scroll','paged']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),prefix=`${shell}/${flow}`,errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(flow=>localStorage.setItem('hp:book:flow',flow),flow);
  const url=`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__jumps/`;
  await p.goto(url);await ready(p,0);
  // Saved positions are created through real layout/movement and the production writer.
  const stored={};for(const i of [3,1,0]){await direct(p,i);stored[i]=await move(p);}
  check(Object.values(stored).every(s=>s.page>0||s.y>100),`${prefix}: fixture stores real non-start positions`,stored);
  await p.evaluate(()=>navBackStack=[]);const origin=await state(p);
  await p.waitForFunction(()=>!!frameForChapter(1));
  let s=await toc(p,1);check(start(s)&&s.chapter===1&&s.via==='explicit'&&!s.drawer,`${prefix}: Contents starts a prepared previously visited chapter`,s);
  let b=await back(p);check(b.handled&&same(b.position,origin),`${prefix}: Back restores the departure passage after a Contents jump`,{origin,...b});
  check(await p.evaluate(()=>!frameForChapter(3)),`${prefix}: distant target requires a fresh frame load`);
  s=await toc(p,3);check(start(s)&&s.via==='explicit',`${prefix}: Contents starts an unprepared previously visited chapter`,s);
  await back(p);
  const middle=await move(p,'p10');s=await toc(p,0);check(start(s),`${prefix}: Contents selecting the current chapter returns to its start`,s);
  b=await back(p);check(same(b.position,middle),`${prefix}: Back restores the passage after a same-chapter start jump`,{middle,...b});

  await direct(p,3);await move(p);await direct(p,0);
  let before=await link(p,'bare');s=await state(p);check(s.chapter===3&&start(s),`${prefix}: a bare in-book index link starts a visited chapter`,s);
  b=await back(p);check(same(b.position,before),`${prefix}: Back from an index link restores its origin`,{before,...b});
  await direct(p,3);await move(p);await direct(p,0);
  before=await link(p,'guid');s=await state(p);check(s.chapter===3&&start(s),`${prefix}: enhanced-edition chapterguid index links start the chapter`,s);
  await back(p);await move(p,'p6');before=await link(p,'self');s=await state(p);check(s.chapter===0&&start(s),`${prefix}: a bare link to the current chapter starts that chapter`,s);
  b=await back(p);check(same(b.position,before),`${prefix}: same-chapter index Back retains the exact origin`,{before,...b});

  for(const id of ['precise','guidprecise']){
   await direct(p,3);await move(p,'p6');await direct(p,0);
   before=await link(p,id);s=await state(p);
   const precise=await p.evaluate(()=>{const w=curFrame().contentWindow,r=w.document.getElementById('p12').getBoundingClientRect();return {top:r.top,left:r.left,width:w.innerWidth,page:pageOf(w),expectedPage:Math.floor((r.left+w.scrollX)/w.innerWidth)};});
   check(s.chapter===3&&!start(s)&&(flow==='paged'?precise.page===precise.expectedPage:Math.abs(precise.top)<1),`${prefix}: ${id} fragment link lands at its specific passage`,{s,precise});
   b=await back(p);check(same(b.position,before),`${prefix}: ${id} Back retains its origin`,{before,...b});
  }
  s=await toc(p,3,'Specific subsection');
  const section=await p.evaluate(()=>{const w=curFrame().contentWindow,r=w.document.getElementById('p12').getBoundingClientRect();return {top:r.top,page:pageOf(w),expectedPage:Math.floor((r.left+w.scrollX)/w.innerWidth)};});
  check(!start(s)&&(flow==='paged'?section.page===section.expectedPage:Math.abs(section.top)<1),`${prefix}: Contents with an explicit subsection fragment remains precise`,{s,section});

  await direct(p,3);await move(p,'p6');await direct(p,0);before=await move(p,'p7');
  await p.evaluate(()=>routeFootnoteLink('chapter3.xhtml',ROOT+spine[current]));await ready(p,3);s=await state(p);
  check(start(s),`${prefix}: bare links routed from a footnote popup start the destination`,s);
  b=await back(p);check(same(b.position,before),`${prefix}: footnote-route Back restores its departure passage`,{before,...b});
  await move(p,'p7');await p.evaluate(()=>routeFootnoteLink('chapter0.xhtml',ROOT+spine[current]));await ready(p,0);s=await state(p);
  check(start(s),`${prefix}: a same-chapter footnote route starts page zero in either flow`,s);

  await direct(p,3);const bm=await move(p,'p16');await p.evaluate(()=>{bookmarks=[{ch:current,y:curFrame().contentWindow.scrollY,anchor:ReadingLayout.capture(curFrame().contentDocument),t:'Precise bookmark'}];saveBookmarks();renderBookmarks();});
  await move(p,'p6');await direct(p,0);const bookmarkOrigin=await move(p,'p5');await p.evaluate(()=>openDrawer('bookmarks'));await p.locator('#bm-list a').click();await ready(p,3);s=await state(p);
  check(same(s,bm),`${prefix}: bookmark restores its precise saved passage`,{bm,s});
  b=await back(p);check(same(b.position,bookmarkOrigin),`${prefix}: bookmark Back restores the departure passage`,{bookmarkOrigin,...b});

  await direct(p,3);await move(p,'p16');const hit=await p.evaluate(()=>ReadingLayout.capture(curFrame().contentDocument));
  await move(p,'p6');await direct(p,0);await p.evaluate(hit=>loadChapter(3,{offset:hit.offset,viewportY:hit.viewportY,length:8}),hit);await ready(p,3);s=await state(p);
  check(same(s,bm),`${prefix}: text-offset/search destinations remain precise`,{bm,s});
  await direct(p,0);await move(p,'p7');before=await state(p);await p.evaluate(()=>location.hash='#3');await ready(p,3);s=await state(p);
  check(start(s),`${prefix}: chapter-number hash jumps start the destination`,s);
  b=await back(p);check(same(b.position,before),`${prefix}: hash-jump Back restores the previous passage`,{before,...b});

  await direct(p,1);const resume=await move(p,'p9');await p.reload();await ready(p,1);s=await state(p);
  check(same(s,resume),`${prefix}: reopening the reader still restores the reading position`,{resume,s});
  check(errors.length===0,`${prefix}: navigation produces no browser errors`,errors);
  await p.close();
 }}finally{await browser.close();server.close();}
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
 const failed=results.filter(r=>!r.passed).length;console.log(`${results.length-failed} passed, ${failed} failed`);if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
