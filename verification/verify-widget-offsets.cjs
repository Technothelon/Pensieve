#!/usr/bin/env node
// Widget controls are not book text, and highlights saved while they were heal in place.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_WIDGET_OUT || 'verification/sol-validation/widget-offsets-2026-10-17/browser');
fs.mkdirSync(out, {recursive:true});
const ref = process.env.SOL_READER_REF;
const prior = ref ? Object.fromEntries(['reader.js','annotation-renderer.js'].map(f=>[f,execFileSync('git',['show',`${ref}:HP-Library/${f}`],{cwd:root})])) : null;
const filler = n => Array.from({length:n},(_,i)=>`<p>Filler paragraph ${i} with ordinary prose for offset checks.</p>`).join('');
// Chapter 0 has no widgets; chapter 1 has a tap-to-play widget (⛶ and ▶) and an autoplay widget (⛶).
// Paragraphs are not separated by whitespace, as in the converted Harry Potter books.
const widget = (bundle, autoplay) => `<object data-bundle-path="${bundle}"${autoplay?' data-autoplay="yes"':''} data-fullscreen-stage-geometry="affineGeometry(400,300,1,0,0,1,0,0)"><figure><img src="poster.png" alt=""/></figure></object>`;
const chapters = [
  `<p id="drift">Drifted text: the fox and the hen and the owl and the end.</p><p id="mixed">Mixed   Case
Text stays put.</p><p id="long">${'Long legacy highlight words. '.repeat(16)}</p>${filler(20)}`,
  `<p id="intro">Intro before the widgets.</p>${widget('tap.wdgt',false)}<p id="mid">Between the widgets.</p>${widget('auto.wdgt',true)}<p id="target">Some words then TARGETWORD and more words.</p><p id="the">the cat and the dog and the bird and the end.</p><p id="first">First paragraph ends here.</p><p id="second">Second paragraph starts here.</p><p id="long">${'Long legacy highlight words. '.repeat(16)}</p>${filler(20)}`,
];
const xhtml = (i, body) => `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>${body}</body></html>`;
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__widgets/book/')) {
    const name=u.pathname.slice('/__widgets/book/'.length);
    if(/\.wdgt\/index\.html$/.test(name)){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><body style="margin:0;background:#123">widget</body>');}
    res.setHeader('Content-Type', name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
    if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if(name==='package.opf')return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Widget offset fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map((_,i)=>`<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if(name==='nav.xhtml')return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${chapters.map((_,i)=>`<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    const m=name.match(/^chapter(\d)\.xhtml$/);if(m&&chapters[+m[1]])return res.end(xhtml(+m[1],chapters[+m[1]]));
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
  if(prior&&prior[path.basename(file)])return res.end(prior[path.basename(file)]);
  fs.createReadStream(file).pipe(res);
});
const results=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}
async function ready(p,i){await p.waitForFunction(i=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&(i==null||current===i),i);await p.evaluate(()=>AnnotationRenderer.ready(curFrame().contentDocument));await p.waitForTimeout(150);}
async function open(p,i){await p.evaluate(i=>loadChapter(i,'start'),i);await ready(p,i);await p.evaluate(()=>Promise.all(frames.map(f=>f.contentDocument&&AnnotationRenderer.ready(f.contentDocument))));}
// Text as search, import and the annotation library count it: the chapter file, unenhanced.
const bookText=(p,i)=>p.evaluate(async i=>{const raw=await (await fetch(ROOT+spine[i])).text();return ReadingLayout.textNodes(parseDocument(raw,'application/xhtml+xml')).map(n=>n.textContent).join('');},i);
const liveOffset=(p,word)=>p.evaluate(word=>{const d=curFrame().contentDocument,w=d.createTreeWalker(d.body,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const i=n.data.indexOf(word);if(i>=0){const r=d.createRange();r.setStart(n,i);r.setEnd(n,i+word.length);return getRangeOffsets(d,r);}}return null;},word);
const painted=(p,id)=>p.evaluate(id=>{for(const f of frames){const s=f.contentDocument?.querySelectorAll(`[data-hn-id="${id}"]`);if(s?.length)return [...s].map(x=>x.textContent).join('');}return null;},id);
const stored=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('hp:book:highlights')||'[]'));
const nth=(text,word,n)=>{let at=-1;for(let i=0;i<=n;i++)at=text.indexOf(word,at+1);return at;};
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{for(const shell of ['HP-Library','original-theme']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  const url=`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__widgets/`;
  await p.goto(url);await ready(p,0);
  const text=[await bookText(p,0),await bookText(p,1)];
  const target=text[1].indexOf('TARGETWORD');

  // 1. The open chapter counts text exactly as the book file does, whatever the widgets show.
  await open(p,1);
  let live=await liveOffset(p,'TARGETWORD');
  check(live?.start===target,`${shell}: open chapter offsets match search/import offsets`,{live,book:target});
  const anchorBefore=await p.evaluate(()=>{const d=curFrame().contentDocument;d.getElementById('target').scrollIntoView({block:'start'});return ReadingLayout.capture(d).offset;});
  const tapped=await p.evaluate(()=>{const cover=[...curFrame().contentDocument.querySelectorAll('.hp-widget div')].find(d=>d.textContent==='▶');cover?.click();return !!cover;});
  live=await liveOffset(p,'TARGETWORD');
  const anchorAfter=await p.evaluate(()=>ReadingLayout.capture(curFrame().contentDocument).offset);
  check(tapped&&live?.start===target,`${shell}: tapping play does not move text offsets`,{tapped,live,book:target});
  check(anchorAfter===anchorBefore,`${shell}: tapping play does not move the reading position anchor`,{anchorBefore,anchorAfter});
  await p.evaluate(()=>curFrame().contentDocument.querySelector('.hp-fsbtn').click());
  const fullscreen=await p.evaluate(()=>({open:!!curFrame().contentDocument.getElementById('hp-fs-close'),controls:ReadingLayout.textNodes(curFrame().contentDocument).filter(n=>/[⛶▶✕]/.test(n.data)).length}));
  live=await liveOffset(p,'TARGETWORD');
  check(fullscreen.open&&fullscreen.controls===0&&live?.start===target,`${shell}: widget and fullscreen controls are not counted as text`,{fullscreen,live});
  await p.evaluate(()=>closeWidgetFullscreen());

  // 2. A highlight made after starting a widget reopens on exactly the selected words.
  await p.evaluate(()=>{const d=curFrame().contentDocument,t=d.getElementById('target').firstChild,i=t.data.indexOf('TARGETWORD');
    const s=d.getSelection();s.removeAllRanges();const r=d.createRange();r.setStart(t,i);r.setEnd(t,i+10);s.addRange(r);pendingSel=captureSelection();commitPendingSelection(d);});
  let saved=(await stored(p)).at(-1);
  check(saved?.start===target&&saved?.end===target+10,`${shell}: a new highlight is saved at the book's offsets`,{saved,book:target});
  await p.reload();await ready(p);await open(p,1);
  check(await painted(p,saved?.id)==='TARGETWORD',`${shell}: the new highlight reopens on exactly the selected word`,{painted:await painted(p,saved?.id)});

  // 3. Search lands on the term itself.
  await p.evaluate(()=>{localStorage.removeItem('hp:book:highlights');});
  await p.reload();await ready(p);await open(p,0);
  await p.evaluate(async()=>{searchInput.value='TARGETWORD';await runSearch();});
  await p.evaluate(()=>document.querySelector('#search-results .sr').click());await ready(p,1);
  const landed=await p.evaluate(()=>{const h=curFrame().contentWindow.CSS.highlights.get('search-result');return h?[...h][0].toString():null;});
  check(landed==='TARGETWORD',`${shell}: search highlights exactly the term`,{landed});

  // 4. Healing. Legacy offsets count the controls before them: ⛶▶ (tap widget) and ⛶ (autoplay widget).
  const the=nth(text[1],'the',3), bird=text[1].indexOf('the bird'), across=text[1].indexOf('here.Second');
  const drift0=text[0].indexOf('the hen'), andThe=nth(text[0],'and the',1), mixed=text[0].indexOf('Mixed'), mixedEnd=text[0].indexOf(' stays put.');
  const long1=text[1].indexOf('Long legacy'), long0=text[0].indexOf('Long legacy'), longLen=16*29-1;
  const seeds=[
    {id:'old-target',ch:1,pid:'document',start:target+3,end:target+13,text:'TARGETWORD',color:'hl-y'},
    {id:'old-the',ch:1,pid:'document',start:bird+3,end:bird+6,text:'the',color:'hl-y'},
    {id:'old-across',ch:1,pid:'document',start:across+3,end:across+3+'here.Second paragraph'.length,text:'here.\nSecond paragraph',color:'hl-y'},
    {id:'old-imported',ch:1,pid:'document',start:the+3,end:the+6,text:'the',anchorQuote:'the',color:'hl-g'},
    {id:'old-truncated',ch:1,pid:'document',start:long1+3,end:long1+3+longLen,text:text[1].slice(long1,long1+300),color:'hl-b'},
    // Chapter 0 has no widgets: drifted saved offsets elsewhere heal the same way.
    {id:'drift-native',ch:0,pid:'document',start:drift0+2,end:drift0+9,text:'the hen',color:'hl-y'},
    {id:'drift-imported',ch:0,pid:'document',start:andThe+3,end:andThe+10,text:'and the',anchorQuote:'and the',color:'hl-g'},
    {id:'case-only',ch:0,pid:'document',start:mixed,end:mixedEnd,text:'MIXED CASE TEXT',color:'hl-y'},
    {id:'not-nearby',ch:0,pid:'document',start:drift0,end:drift0+7,text:'nowhere near here',color:'hl-y'},
    {id:'truncated',ch:0,pid:'document',start:long0,end:long0+longLen,text:text[0].slice(long0,long0+300),color:'hl-b'},
  ];
  await p.evaluate(seeds=>localStorage.setItem('hp:book:highlights',JSON.stringify(seeds)),seeds);
  await p.reload();await ready(p);await open(p,1);await open(p,0);
  let after=Object.fromEntries((await stored(p)).map(h=>[h.id,h]));
  const at=(id,start,end)=>after[id]?.start===start&&after[id]?.end===end&&!after[id]?.unplaced;
  check(at('old-target',target,target+10)&&await painted(p,'old-target')==='TARGETWORD',`${shell}: a legacy highlight after both widgets heals to its words`,{saved:after['old-target'],painted:await painted(p,'old-target')});
  check(at('old-the',bird,bird+3),`${shell}: a legacy "the" heals to its own occurrence, not a neighbour`,{saved:after['old-the'],expected:bird});
  check(at('old-across',across,across+'here.Second paragraph'.length),`${shell}: a legacy two-paragraph highlight heals`,{saved:after['old-across'],expected:across});
  check(at('old-imported',the,the+3),`${shell}: an imported quote that repeats in the chapter heals instead of becoming unplaced`,{saved:after['old-imported'],expected:the});
  check(at('drift-native',drift0,drift0+7)&&at('drift-imported',andThe,andThe+7),`${shell}: drifted highlights in a chapter without widgets heal`,{native:after['drift-native'],imported:after['drift-imported']});
  check(at('case-only',mixed,mixedEnd),`${shell}: a highlight whose text differs only in case and spacing stays put`,{saved:after['case-only']});
  check(at('not-nearby',drift0,drift0+7),`${shell}: a highlight with no nearby copy of its text stays put and placed`,{saved:after['not-nearby']});
  check(at('truncated',long0,long0+longLen)&&after['old-truncated']?.end-after['old-truncated']?.start===longLen&&!after['old-truncated']?.unplaced,`${shell}: highlights with text saved cut short never shrink`,{truncated:after['truncated'],shifted:after['old-truncated']});
  const first=JSON.stringify(await stored(p));
  await p.reload();await ready(p);await open(p,1);await open(p,0);
  check(JSON.stringify(await stored(p))===first,`${shell}: reopening makes no further corrections`,{});
  check(errors.length===0,`${shell}: no browser errors`,errors);
  await p.close();
 }}finally{await browser.close();server.close();}
 fs.writeFileSync(path.join(out,`results${ref?'-'+ref:''}.json`),JSON.stringify(results,null,2));
 const failed=results.filter(r=>!r.passed).length;console.log(`${results.length-failed} passed, ${failed} failed`);if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
