#!/usr/bin/env node
// Real PCM decoding in both shells: authored media URLs, byte ranges and playback gating.
const fs=require('fs'),path=require('path'),http=require('http');
const {execFileSync}=require('child_process');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..');
const out=path.resolve(root,process.env.SOL_DIRECT_OUT||'verification/sol-validation/direct-media-2026-10-17/browser');
fs.mkdirSync(out,{recursive:true});
const prior=process.env.SOL_READER_REF?execFileSync('git',['show',`${process.env.SOL_READER_REF}:HP-Library/reader.js`],{cwd:root}):null;
function wav(frequency){
 const rate=96000,samples=rate*16,b=Buffer.alloc(44+samples*4);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*4,40);
 for(let i=0;i<samples;i++){const value=Math.round(2000*Math.sin(2*Math.PI*frequency*i/rate));b.writeInt16LE(value,44+i*4);b.writeInt16LE(value,46+i*4);}
 return b;
}
const tones={'tone.wav':wav(220),'alternate.wav':wav(330)},requests=[],results=[];
const xhtml=(ch)=>`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Direct media ${ch}</title></head><body><p>Original synthetic chapter ${ch}.</p><audio id="chapter-audio" src="tone.wav" controls="controls" muted="muted" loop="loop" preload="none"></audio>${ch===0?'<object data-autoplay="yes" data-bundle-path="sample.wdgt" data-fullscreen-stage-geometry="affineGeometry(240,120,1,0,0,1,0,0)"><figure><img src="poster.svg" alt="fixture"/></figure></object>':''}<p>End of the synthetic chapter.</p></body></html>`;
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/__direct/book/')){
  const name=u.pathname.slice('/__direct/book/'.length);
  if(tones[name]){
   const data=tones[name],range=req.headers.range;let start=0,end=data.length-1;
   if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m){res.writeHead(416);return res.end();}start=m[1]?Number(m[1]):Math.max(0,data.length-Number(m[2]));end=!m[1]||!m[2]?end:Math.min(end,Number(m[2]));if(start>end||start>=data.length){res.writeHead(416);return res.end();}}
   const status=range?206:200;requests.push({url:u.pathname,range:range||null,start,end,status});
   res.writeHead(status,{'Content-Type':'audio/wav','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store',...(range?{'Content-Range':`bytes ${start}-${end}/${data.length}`}:{})});
   // Throttle the initial media response so a seek lands well beyond its
   // buffer. Nonzero ranges and whole-file fetches finish immediately; the
   // no-fetch/no-blob assertions do not depend on artificial fetch latency.
   if(start>0||!range)return res.end(data.subarray(start,end+1));
   let at=start;const timer=setInterval(()=>{if(res.destroyed){clearInterval(timer);return;}const next=Math.min(at+8192,end+1);res.write(data.subarray(at,next));at=next;if(at>end){clearInterval(timer);res.end();}},25);
   res.on('close',()=>clearInterval(timer));return;
  }
  if(name==='sample.wdgt/index.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><body style="margin:0;background:#dde"><audio id="widget-audio" src="../tone.wav" controls muted loop preload="none"></audio><script>window.widget={didEnterWidgetMode(){window.mounted=true}};</script>');}
  if(name==='poster.svg'){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="#dde"/></svg>');}
  res.setHeader('Content-Type',name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
  if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
  if(name==='package.opf')return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Direct media fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ch0" href="chapter0.xhtml" media-type="application/xhtml+xml"/><item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch0"/><itemref idref="ch1"/></spine></package>');
  if(name==='nav.xhtml')return res.end('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="chapter0.xhtml">First</a><a href="chapter1.xhtml">Second</a></nav></body></html>');
  const m=/^chapter([01])\.xhtml$/.exec(name);if(m)return res.end(xhtml(+m[1]));
  res.writeHead(404);return res.end();
 }
 const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
 if(prior&&path.basename(file)==='reader.js')return res.end(prior);
 fs.createReadStream(file).pipe(res);
});
function check(ok,label,evidence){results.push({passed:!!ok,label,evidence});console.log(`[${ok?'PASS':'FAIL'}] ${label}${ok?'':': '+JSON.stringify(evidence)}`);}
async function ready(p,ch){await p.waitForFunction(ch=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&current===ch,ch);}
async function settle(p){await p.waitForTimeout(250);}
async function state(p){return p.evaluate(()=>{
 const snap=m=>({src:m.src,currentSrc:m.currentSrc,time:m.currentTime,duration:m.duration,paused:m.paused,ready:m.readyState,error:m.error?.code||null});
 return {chapter:snap(__media.chapter),widget:snap(__media.widget),drawer:isDrawerOpen(),fetches:[window,__media.chapter.ownerDocument.defaultView,__media.widget.ownerDocument.defaultView].flatMap(w=>w.__audit.fetches).filter(s=>/\/(?:tone|alternate)\.wav(?:$|[?#])/.test(s)),blobs:[window,__media.chapter.ownerDocument.defaultView,__media.widget.ownerDocument.defaultView].reduce((n,w)=>n+w.__audit.blobs,0)};
});}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{for(const shell of ['HP-Library','original-theme']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(()=>{
   window.__testNativeMedia=true;window.__audit={fetches:[],blobs:0};
   const originalFetch=window.fetch;window.fetch=function(url,...args){__audit.fetches.push(String(url));return originalFetch.call(this,url,...args);};
   const create=URL.createObjectURL;URL.createObjectURL=function(...args){__audit.blobs++;return create.apply(this,args);};
  });
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__direct/`);await ready(p,0);
  await p.waitForFunction(()=>curFrame().contentDocument.querySelector('.hp-widget iframe')?.contentWindow?.mounted);
  await p.evaluate(()=>{
   const d=curFrame().contentDocument,h=d.querySelector('.hp-widget'),w=h.querySelector('iframe').contentDocument;
   h.scrollIntoView({block:'center'});window.__media={chapter:d.getElementById('chapter-audio'),widget:w.getElementById('widget-audio'),holder:h};
   d.__hpWidgetObserver?.unobserve(h);widgetWatcher?.unobserve(h);handleWidgetEntries([{target:h,isIntersecting:true,intersectionRatio:1}]);
  });
  await p.evaluate(()=>Promise.race([Promise.all([__media.chapter.play(),__media.widget.play()]),new Promise((_,reject)=>setTimeout(()=>reject(Error("media play timeout")),25000))]));
  const initial=await state(p);await p.waitForTimeout(400);let s=await state(p);
  for(const name of ['chapter','widget']){
   check(!s[name].paused&&s[name].time>initial[name].time&&s[name].ready>=2,`${shell}: ${name} audio decodes and advances`,{initial:initial[name],after:s[name]});
   check(s[name].currentSrc===`http://127.0.0.1:${server.address().port}/__direct/book/tone.wav`&&!s[name].currentSrc.startsWith('blob:'),`${shell}: ${name} currentSrc is the authored book URL`,s[name]);
  }
  check(s.fetches.length===0,`${shell}: reader and media documents issue no media fetch()`,s.fetches);
  check(s.blobs===0,`${shell}: no document creates an object URL`,s.blobs);
  for(const name of ['chapter','widget']){
   const firstRequest=requests.length;
   const seek=await p.evaluate(async name=>{
    const m=__media[name],target=m.duration*.6,buffered=Array.from({length:m.buffered.length},(_,i)=>[m.buffered.start(i),m.buffered.end(i)]),t=performance.now();
    const event=new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),10000);m.addEventListener('seeked',()=>{clearTimeout(timer);resolve(true);},{once:true});});
    m.currentTime=target;const seeked=await event;const at=m.currentTime;await new Promise(r=>setTimeout(r,350));return {seeked,target,at,time:m.currentTime,paused:m.paused,ready:m.readyState,ms:performance.now()-t,buffered};
   },name);
   check(seek.seeked&&Math.abs(seek.at-seek.target)<.5&&!seek.paused&&seek.time>seek.at&&seek.ready>=2,`${shell}: ${name} seeking to 60% completes and keeps playing`,seek);
   check(requests.slice(firstRequest).some(r=>r.range&&r.start>0&&r.status===206),`${shell}: ${name} seek receives a nonzero-start 206 Range`,requests.slice(firstRequest));
  }
  // Explicitly paused chapter media is used to test a new request while closed;
  // drawer resumption below exercises the existing visible-widget policy.
  await p.evaluate(async()=>{__media.chapter.pause();openDrawer('contents');await Promise.all([__media.chapter.play(),__media.widget.play()]);});await settle(p);s=await state(p);
  check(s.drawer&&s.chapter.paused&&s.widget.paused,`${shell}: an open drawer blocks chapter and widget play requests`,s);
  await p.evaluate(()=>closeDrawer());await settle(p);s=await state(p);
  check(!s.drawer&&!s.widget.paused,`${shell}: closing drawer resumes wanted widget playback`,s);
  await p.evaluate(()=>{__media.widget.pause();openDrawer('contents');closeDrawer();});await settle(p);s=await state(p);
  check(s.widget.paused,`${shell}: deliberate pause survives drawer open and close`,s);
  await p.evaluate(async()=>{await __media.widget.play();openDrawer('contents');__media.widget.src=ROOT+'alternate.wav';__media.widget.load();await __media.widget.play();});await settle(p);s=await state(p);
  check(s.drawer&&s.widget.paused,`${shell}: source replacement plus play intent stays paused behind drawer`,s);
  await p.evaluate(()=>closeDrawer());
  await p.waitForFunction(()=>!__media.widget.paused&&__media.widget.readyState>=2,{},{timeout:20000});
  s=await state(p);
  check(!s.widget.paused&&s.widget.currentSrc===`http://127.0.0.1:${server.address().port}/__direct/book/alternate.wav`,`${shell}: drawer close plays the authored replacement URL`,s.widget);
  await p.waitForFunction(()=>frameForChapter(1)?._readerReady);
  const neighbour=await p.evaluate(async()=>{const a=frameForChapter(1).contentDocument.getElementById('chapter-audio');await a.play();await new Promise(r=>setTimeout(r,250));return {paused:a.paused,time:a.currentTime};});
  check(neighbour.paused&&neighbour.time===0,`${shell}: prefetched neighbour media never starts on play request`,neighbour);
  await p.evaluate(()=>__media.chapter.play());await settle(p);await p.evaluate(()=>loadChapter(1,'start'));await ready(p,1);await settle(p);s=await state(p);
  check(s.chapter.paused&&s.widget.paused,`${shell}: chapter departure pauses outgoing chapter and widget audio`,s);
  await p.evaluate(()=>Promise.race([Promise.all([__media.chapter.play(),__media.widget.play()]),new Promise((_,reject)=>setTimeout(()=>reject(Error("media play timeout")),25000))]));await settle(p);s=await state(p);
  check(s.chapter.paused&&s.widget.paused,`${shell}: retained outgoing callbacks cannot restart audio`,s);
  check(s.fetches.length===0&&s.blobs===0,`${shell}: the full lifecycle uses no media fetch or object URL`,s);
  check(errors.length===0,`${shell}: direct media lifecycle has no page errors`,errors);
  await p.close();
 }}catch(e){check(false,'harness completed all checks',e.stack||String(e));}
 finally{await browser.close();server.close();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));fs.writeFileSync(path.join(out,'ranges.json'),JSON.stringify(requests,null,2));}
 const passed=results.filter(r=>r.passed).length,failed=results.length-passed;console.log(`\n${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
