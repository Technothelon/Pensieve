#!/usr/bin/env node
// Real DOM text/spans, overlapping ranges, correction writes, and event-loop work.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..'),out=path.join(root,'verification/sol-validation/highlight-rendering-2026-10-13');
fs.mkdirSync(out,{recursive:true});let passed=0,failed=0;const results=[];
function check(ok,name,evidence){results.push({name,passed:!!ok,evidence});console.log(`[${ok?'PASS':'FAIL'}] ${name}`+(ok?'':': '+JSON.stringify(evidence)));ok?passed++:failed++;}
const pageSetup=`window.anns=[];window.revision=0;window.saves=0;
window.doc=()=>document.getElementById('fixture').contentDocument;
window.styleSpan=(s,h)=>{s.style.background=h.style==='underline'?'transparent':h.color||'#ffe082';if(h.style==='underline'){s.style.textDecorationLine='underline';s.style.textDecorationColor=h.color||'#4fc3f7'}};
window.render=(budgetMs=8,extra={})=>AnnotationRenderer.render(doc(),{annotations:()=>anns,revision:()=>revision,styleSpan,budgetMs,onCorrections:c=>{for(const x of c)Object.assign(x.source,x.changes);saves++;},...extra});
window.seed=(count=4000,size=250)=>{const d=doc();d.body.replaceChildren();anns=[];saves=0;revision++;const parts=[];for(let i=0;i<count;i++){const p=d.createElement('p'),text=('Paragraph '+String(i).padStart(5,'0')+' unique prose '+'abcdefghijklmnopqrstuvwxyz. '.repeat(20)).slice(0,size);p.textContent=text;d.body.append(p);parts.push(text)}return parts.join('')};
window.inspect=()=>({text:doc().body.textContent,ids:[...doc().querySelectorAll('[data-hn-id]')].map(n=>n.dataset.hnId),annotations:anns,saves});`;
const chapter=Array.from({length:80},(_,i)=>`<p id="p${i}">Anchor ${String(i).padStart(4,'0')} — preserved passage with an emoji 🟩. Ordinary paragraph content.</p>`).join('');
const fulltext=chapter.replace(/<[^>]*>/g,'');
const initial=Array.from({length:40},(_,i)=>{const quote=`Anchor ${String(i).padStart(4,'0')} — preserved passage with an emoji 🟩.`;return {id:'boot-'+i,ch:0,pid:'document',start:0,end:2,text:quote,anchorQuote:quote,color:'hl-y',note:'note '+i}});
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/fixture/')){
  const name=url.pathname.slice('/fixture/book/'.length);res.setHeader('Content-Type',name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
  if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
  if(name==='package.opf')return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Annotation rendering fixture</dc:title></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="b" href="next.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>');
  return res.end('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Rendering</title></head><body>'+chapter+'</body></html>');
 }
 let rel=url.pathname;try{rel=decodeURIComponent(rel)}catch(_){}
 const file=path.resolve(root,'.'+rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.xhtml':'application/xhtml+xml','.xml':'application/xml','.opf':'application/oebps-package+xml','.ncx':'application/x-dtbncx+xml','.json':'application/json','.jpg':'image/jpeg','.png':'image/png'}[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});try{
for(const shell of ['HP-Library','original-theme']){
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.setContent('<iframe id="fixture" data-href="chapter.xhtml"></iframe>');
 for(const file of ['annotation-tools.js','annotation-renderer.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,shell,file),'utf8')});
 await page.addScriptTag({content:pageSetup});
 for(const imported of [false,true]){
  const r=await page.evaluate(async imported=>{const text=seed();anns=Array.from({length:200},(_,i)=>{const start=i*17*250+7,end=start+34;return {id:'h'+i,pid:'document',start,end,text:text.slice(start,end),...(imported?{anchorQuote:text.slice(start,end)}:{})}});let walks=0;const d=doc(),old=d.createTreeWalker.bind(d);d.createTreeWalker=(root,...args)=>{if(root===d.body)walks++;return old(root,...args)};let ticks=0;const timer=setInterval(()=>ticks++,0);const result=await render();clearInterval(timer);d.createTreeWalker=old;return {...result,walks,ticks,length:text.length,unchanged:doc().body.textContent===text,painted:new Set([...doc().querySelectorAll('[data-hn-id]')].map(s=>s.dataset.hnId)).size,saves};},imported);
  check(r.status==='done'&&r.walks===1&&r.stats.indexBuilds===1&&r.unchanged&&r.painted===200,`${shell}: one million characters / 200 ${imported?'imported':'ordinary'} annotations use one text walk`,r);
  check(r.ticks>0&&r.stats.yields>0&&r.stats.maxSliceMs<150,`${shell}: large ${imported?'imported':'ordinary'} paint yields to live event-loop work`,r);
  check(r.saves===0&&r.stats.textBuilds===(imported?1:0)&&r.stats.normalizedBuilds===0,`${shell}: valid saved positions avoid full normalization and unnecessary saves`,r);
 }
 let r=await page.evaluate(async()=>{const text=seed(80,120);anns=[{id:'cross-a',pid:'document',start:3,end:170,color:'#ffe082',note:'kept'},{id:'cross-b',pid:'document',start:70,end:260,color:'#adf77c'},{id:'identical',pid:'document',start:70,end:260,style:'underline',color:'#7cc6f7'},{id:'nested',pid:'document',start:90,end:110,color:'#ff75b7'}];const before=JSON.stringify(anns),result=await render();const coverage=anns.map(h=>({id:h.id,actual:[...doc().querySelectorAll('[data-hn-id="'+h.id+'"]')].map(s=>s.textContent).join(''),expected:text.slice(h.start,h.end)}));return {...result,coverage,unchanged:doc().body.textContent===text,annotationsUnchanged:JSON.stringify(anns)===before,note:!!doc().querySelector('[data-hn-id="cross-a"].hp-note'),underline:[...doc().querySelectorAll('[data-hn-id="identical"]')].every(s=>s.style.textDecorationLine==='underline')};});
 check(r.unchanged&&r.annotationsUnchanged&&r.coverage.every(h=>h.actual===h.expected)&&r.note&&r.underline,`${shell}: crossing, nested and identical ranges retain every passage, colour/style and note`,r);
 r=await page.evaluate(async()=>{const before=doc().querySelectorAll('[data-hn-id]').length;const result=await render();return {...result,before,after:doc().querySelectorAll('[data-hn-id]').length}});
 check(r.before===r.after&&r.stats.indexBuilds===1,`${shell}: repaint is idempotent and builds a fresh index after wrapping`,r);
 r=await page.evaluate(async()=>{seed(40,160);const d=doc();d.body.insertAdjacentHTML('afterbegin','<script>ignored script</script><style>ignored style</style><aside data-reader-ignore="true">ignored spacer</aside><span class="hp-hl">publisher markup</span>');const p=d.querySelector('p');p.innerHTML='left <em>important 🟩 words</em> right';anns=[{id:'legacy',pid:'p0',start:5,end:23,color:'#ffe082'},{id:'ignored-filter',pid:'document',start:0,end:16,color:'#7cc6f7'}];const r=await render();return {...r,legacy:[...d.querySelectorAll('[data-hn-id="legacy"]')].map(n=>n.textContent).join(''),em:d.querySelector('em')?.textContent,publisher:!!d.querySelector('span.hp-hl:not([data-hn-id])'),filtered:[...d.querySelectorAll('[data-hn-id="ignored-filter"]')].map(n=>n.textContent).join(''),ignoredPaint:d.querySelectorAll('script [data-hn-id],style [data-hn-id],aside [data-hn-id]').length};});
 check(r.legacy==='important 🟩 words'&&r.em==='important 🟩 words'&&r.publisher&&r.filtered==='publisher markup'&&r.ignoredPaint===0,`${shell}: legacy paragraph locations preserve publisher markup and ignored text boundaries`,r);
 r=await page.evaluate(async()=>{const text=seed();anns=Array.from({length:200},(_,i)=>{const start=i*17*250+7,end=start+34;return {id:'m'+i,pid:'document',start:0,end:2,anchorQuote:text.slice(start,end),text:text.slice(start,end),note:'keep '+i}});const result=await render();return {...result,saves,allCorrect:anns.every((h,i)=>h.start===i*17*250+7&&h.end===i*17*250+41&&h.note==='keep '+i)};});
 check(r.allCorrect&&r.saves===1&&r.stats.textBuilds===1&&r.stats.normalizedBuilds===1,`${shell}: 200 stale imported locations reuse one normalized chapter and save once`,r);
 r=await page.evaluate(async()=>{const d=doc();d.body.insertBefore(d.createTextNode('New prefix '),d.body.firstChild);d.body.normalize();const result=await render();return {...result,correct:anns.every((h,i)=>h.start===11+i*17*250+7),saves};});
 check(r.correct&&r.saves===2&&r.stats.indexBuilds===1,`${shell}: text insertion and normalization invalidate offsets for the next pass`,r);
 r=await page.evaluate(async()=>{const text=seed(80,120);anns=[{id:'bad',pid:'document',start:0,end:1,anchorQuote:'missing quotation',note:'do not delete'},{id:'ambiguous',pid:'document',start:0,end:1,anchorQuote:'unique prose',note:'ambiguous note'}];const result=await render();return {...result,saves,unplaced:anns.every(h=>h.unplaced&&h.note),spans:doc().querySelectorAll('[data-hn-id]').length};});
 check(r.unplaced&&r.spans===0&&r.saves===1,`${shell}: missing and ambiguous quotations remain unplaced with their notes in one save`,r);
 r=await page.evaluate(async()=>{const text=seed(1800,250);anns=[{id:'mut',pid:'document',start:7,end:41,anchorQuote:text.slice(7,41),note:'kept'}];const promise=render(.2);setTimeout(()=>{doc().body.insertBefore(doc().createTextNode('Changed '),doc().body.firstChild)},0);const result=await promise;return {...result,start:anns[0].start,saves,coverage:doc().querySelector('[data-hn-id="mut"]')?.textContent,expected:text.slice(7,41)};});
 check(r.status==='done'&&r.stats.restarts>=1&&r.start===15&&r.saves===1&&r.coverage===r.expected,`${shell}: a DOM edit during a yielded pass restarts its index before saving`,r);
 r=await page.evaluate(async()=>{const text=seed(1800,250);anns=[{id:'obsolete',pid:'document',start:0,end:2,anchorQuote:text.slice(7,41)}];const old=render(.2);anns=[{id:'replacement',pid:'document',start:8,end:31}];revision++;const fresh=render(.2);const [a,b]=await Promise.all([old,fresh]);return {old:a.status,fresh:b.status,saves,ids:[...doc().querySelectorAll('[data-hn-id]')].map(n=>n.dataset.hnId)};});
 check(r.old==='cancelled'&&r.fresh==='done'&&r.saves===0&&r.ids.length&&r.ids.every(id=>id==='replacement'),`${shell}: a newer pass cancels old painting and corrected-location writes`,r);
 r=await page.evaluate(async()=>{const text=seed(1800,250);anns=[{id:'abort',pid:'document',start:0,end:2,anchorQuote:text.slice(7,41)}];const signal=new AbortController(),promise=render(.2,{signal:signal.signal});signal.abort();const result=await promise;const before=doc().body.innerHTML;await new Promise(r=>setTimeout(r,30));return {...result,saves,noLatePaint:before===doc().body.innerHTML};});
 check(r.status==='cancelled'&&r.saves===0&&r.noLatePaint,`${shell}: explicit cancellation stops delayed painting and saves`,r);
 r=await page.evaluate(async()=>{seed(40,120);const node=doc().querySelector('p').firstChild,s=doc().getSelection();s.setBaseAndExtent(node,35,node,6);const before=s.toString();anns=[{id:'selected',pid:'document',start:7,end:38}];await render(8,{preserveSelection:true});return {same:s.toString()===before,backward:s.anchorNode===s.focusNode?s.anchorOffset>s.focusOffset:!!(s.anchorNode.compareDocumentPosition(s.focusNode)&Node.DOCUMENT_POSITION_PRECEDING)};});
 check(r.same&&r.backward,`${shell}: repaint preserves selected text and backward selection direction`,r);
 r=await page.evaluate(async()=>{seed(40,120);const node=doc().querySelector('p').firstChild,s=doc().getSelection();s.setBaseAndExtent(node,0,node,node.length);const before=s.toString();anns=[{id:'whole-p',pid:'document',start:0,end:120}];await render(8,{preserveSelection:true});return {same:s.toString()===before,length:s.toString().length};});
 check(r.same&&r.length===120,`${shell}: selection ending at a paragraph boundary gains no extra line breaks`,r);
 r=await page.evaluate(async()=>{const text=seed(1800,250);anns=[{id:'rev',pid:'document',start:0,end:2,anchorQuote:text.slice(7,41),note:'before'}];const promise=render(.2);setTimeout(()=>{anns=[{id:'rev',pid:'document',start:0,end:2,anchorQuote:text.slice(257,291),note:'latest'}];revision++},0);const result=await promise;return {...result,start:anns[0].start,note:anns[0].note,saves};});
 check(r.status==='done'&&r.stats.restarts>=1&&r.start===257&&r.note==='latest'&&r.saves===1,`${shell}: annotation changes during work commit only the latest record`,r);
 r=await page.evaluate(async()=>{const text=seed(1800,250);anns=[{id:'image',pid:'document',start:7,end:41,anchorQuote:text.slice(7,41)}];const promise=render(.2);setTimeout(()=>{const image=doc().createElement('img');image.width=1;image.height=1;doc().body.append(image)},0);const result=await promise;return {...result,saves};});
 check(r.status==='done'&&r.stats.restarts===0&&r.stats.indexBuilds===1&&r.saves===0,`${shell}: textless image changes do not invalidate the text index`,r);
 check(!errors.length,`${shell}: renderer has no unhandled errors`,errors);await page.close();
 for(const flow of ['scroll','paged']){
  const p=await browser.newPage({viewport:{width:412,height:732}});
  await p.addInitScript(({initial,flow})=>{localStorage.setItem('hp:book:highlights',JSON.stringify(initial));localStorage.setItem('hp:book:flow',flow);window.annotationWrites=0;const old=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='hp:book:highlights')window.annotationWrites++;return old.call(this,k,v)};},{initial,flow});
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/fixture/`);
  await p.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
  const state=await p.evaluate(()=>({writes:annotationWrites,h:highlights,painted:new Set([...curFrame().contentDocument.querySelectorAll('[data-hn-id]')].map(n=>n.dataset.hnId)).size,notes:highlights.every(h=>h.note),ready:curFrame()._loadDoc===curFrame().contentDocument}));
  check(state.writes===1&&state.painted===40&&state.notes&&state.ready&&state.h.every(h=>h.start>=0&&h.end>h.start),`${shell}/${flow}: real chapter readiness waits for painting and batches corrected storage`,{writes:state.writes,painted:state.painted,ready:state.ready});
  await p.evaluate(()=>{
    cancelPrefetch();const href=spine[1];
    for(const frame of frames)if(frame._expectedHref===href){AnnotationRenderer.cancel(frame.contentDocument);frame._readerReady=false;frame._loadFailed=href;}
    highlights.push(...Array.from({length:10000},(_,i)=>({id:'cancel-'+i,ch:1,pid:'document',start:0,end:2,anchorQuote:'Anchor 0000 — preserved passage with an emoji 🟩.',color:'hl-y',note:'preserve'})));
    saveHighlights();window.cancelWritesBefore=annotationWrites;
    const original=AnnotationRenderer.render;AnnotationRenderer.render=(doc,options)=>original(doc,{...options,budgetMs:.2});
    loadChapter(1);
  });
  await p.waitForFunction(()=>activeNavigation?.toFrame&&AnnotationRenderer.pending(activeNavigation.toFrame.contentDocument));
  const cancelled=await p.evaluate(async()=>{
    const frame=activeNavigation.toFrame,doc=frame.contentDocument;cancelNavigation(activeNavigation,'user_cancel');
    const result=await AnnotationRenderer.ready(doc);await new Promise(r=>setTimeout(r,50));
    return {status:result.status,current,ready:frame._readerReady,writes:annotationWrites,before:cancelWritesBefore,unchanged:highlights.filter(h=>h.ch===1).every(h=>h.start===0&&!h.unplaced&&h.note==='preserve')};
  });
  check(cancelled.status==='cancelled'&&cancelled.current===0&&!cancelled.ready&&cancelled.writes===cancelled.before&&cancelled.unchanged,`${shell}/${flow}: cancelled navigation never reveals a partially painted chapter or saves stale corrections`,cancelled);
  await p.close();
 }
 // The HP stylesheet's drop cap is the first paragraph's own first span. A
 // highlight inside that paragraph must keep body size and never float.
 for(const flow of ['scroll','paged']){
  const p=await browser.newPage({viewport:{width:412,height:732}});const pageErrors=[];p.on('pageerror',e=>pageErrors.push(String(e)));
  await p.addInitScript(flow=>localStorage.setItem('hp:harry-potter-and-the-sorcerer-s-stone:flow',flow),flow);
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=harry-potter-and-the-sorcerer-s-stone&root=/HP-Library/books/`);
  await p.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation,null,{timeout:60000});
  await p.evaluate(()=>{
    const ch=spine.findIndex(h=>/content12\.xhtml$/.test(h));window.dropcapChapter=ch;
    window.dropcapMark=(id,quote,note)=>({id,ch,pid:'document',start:0,end:2,anchorQuote:quote,text:quote,color:'hl-y',...(note?{note}:{})});
    window.dropcapMeasure=id=>{
      const d=curFrame().contentDocument,w=d.defaultView,style=n=>w.getComputedStyle(n),size=n=>parseFloat(style(n).fontSize);
      const para=d.querySelector('p.dropcap-parent'),cap=para.firstElementChild,base=size(para);
      return {enhanced:d.body.classList.contains('hp-enhanced'),cap:{text:cap.textContent,float:style(cap).float,ratio:+(size(cap)/base).toFixed(2)},
        spans:[...d.querySelectorAll(`[data-hn-id="${id}"]`)].map(n=>({text:n.textContent,float:style(n).float,ratio:+(size(n)/base).toFixed(2),firstElement:n.parentNode.firstElementChild===n,inCap:cap.contains(n)}))};
    };
    // As on the phone: a note on "Flying lessons", mid-way through the first paragraph.
    highlights.push(dropcapMark('dc-inside','Flying lessons would be starting','test note'));
    saveHighlights();loadChapter(dropcapChapter);
  });
  await p.waitForFunction(()=>current===dropcapChapter&&curFrame()?._readerReady&&!activeNavigation,null,{timeout:60000});
  let r=await p.evaluate(()=>dropcapMeasure('dc-inside'));
  check(r.enhanced&&r.cap.text==='H'&&r.cap.float==='left'&&r.cap.ratio>2.5,`${shell}/${flow}: the chapter's first letter is still the drop cap`,r);
  check(r.spans.length>0&&r.spans.some(x=>x.firstElement)&&r.spans.every(x=>x.float==='none'&&x.ratio===1),`${shell}/${flow}: a highlight in the drop-cap paragraph keeps body size and does not float`,r);
  r=await p.evaluate(async()=>{
    const d=curFrame().contentDocument;
    highlights.push(dropcapMark('dc-letter','Harry had never believed'));saveHighlights();
    await renderHighlights(d);return dropcapMeasure('dc-letter');
  });
  check(r.cap.float==='left'&&r.cap.ratio>2.5&&r.spans.some(x=>x.inCap&&x.text==='H')&&r.spans.some(x=>!x.inCap)&&r.spans.every(x=>x.float==='none'&&(x.inCap||x.ratio===1)),`${shell}/${flow}: a highlight over the drop cap keeps the big letter and normal-size text`,r);
  check(!pageErrors.length,`${shell}/${flow}: drop-cap chapter loads without page errors`,pageErrors);
  await p.close();
 }
}
}finally{await browser.close();await new Promise(r=>server.close(r));fs.writeFileSync(path.join(out,'render-results.json'),JSON.stringify({passed,failed,results},null,2));}console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;})().catch(e=>{console.error(e);process.exitCode=1});
