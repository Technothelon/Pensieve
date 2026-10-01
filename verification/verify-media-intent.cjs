#!/usr/bin/env node
// Actual reader/widget lifecycle; instrumented media and asynchronous pause
// events make playback choices observable without needing an audio device.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..'),pending=[];
const widget=`<!doctype html><html><body>
<video id="manual" controls></video><audio id="audible" controls></audio>
<video id="decorative"></video><video id="authored" controls autoplay muted></video>
<audio id="idle-audio"></audio><video id="idle-video" controls></video>
<script>
Object.defineProperty(HTMLMediaElement.prototype,'paused',{get(){return !this.__playing}});
Object.defineProperty(HTMLMediaElement.prototype,'ended',{get(){return !!this.__ended}});
window.rawPlay=m=>{m.__calls=(m.__calls||0)+1;m.__playing=true;m.__ended=false;m.dispatchEvent(new Event('play'));return Promise.resolve()};
window.rawPause=m=>{if(m.__playing){m.__playing=false;setTimeout(()=>m.dispatchEvent(new Event('pause')),0)}};
HTMLMediaElement.prototype.play=function(){return rawPlay(this)};
HTMLMediaElement.prototype.pause=function(){rawPause(this)};
window.widget={didEnterWidgetMode(){window.__mounted=true}};
</script></body></html>`;
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),p=url.pathname;
  if(p.startsWith('/__media-intent/books/')){
    const book=p.split('/')[3],enhanced=book!=='ordinary';
    if(p.endsWith('/pending.mp4')){pending.push(res);return}
    let body,mime;
    if(p.endsWith('/META-INF/container.xml')){mime='application/xml';body='<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>'}
    else if(p.endsWith('/content.opf')){mime='application/xml';body=`<package><metadata><title>Media intent fixture</title><meta property="rendition:flow">scrolled-continuous</meta></metadata><manifest><item id="chapter" href="chapter.html" media-type="text/html"/>${enhanced?'<item id="font" href="HarryPotterFawkes.otf"/><item id="moment" href="B2C6M1.fixture.wdgt/index.html"/>':''}</manifest><spine><itemref idref="chapter"/></spine></package>`}
    else if(p.endsWith('/chapter.html')){mime='text/html';body=`<!doctype html><html><body><h1>Fixture</h1><object data-bundle-path="/__media-intent/widgets/${book==='enhanced-generic'?'ordinary':'B2C6M1.fixture'}.wdgt" data-autoplay="yes" data-fullscreen-stage-geometry="affineGeometry(180,100)"></object><p>Text</p></body></html>`}
    else {res.writeHead(404);return res.end()}
    res.setHeader('Content-Type',mime);return res.end(body);
  }
  if(p.startsWith('/__media-intent/widgets/')&&p.endsWith('/index.html')){res.setHeader('Content-Type','text/html');return res.end(widget)}
  const file=path.resolve(root,'.'+decodeURIComponent(p));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;
function check(ok,label,s){if(ok){passed++;console.log('[PASS] '+label)}else{failed++;console.error('[FAIL] '+label+': '+JSON.stringify(s))}}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try{
    for(const shell of ['HP-Library','original-theme'])for(const native of [false,true])for(const book of ['enhanced','ordinary','enhanced-generic']){
      const prefix=`${shell}/${native?'native':'browser'}/${book}`,page=await browser.newPage({viewport:{width:400,height:740},hasTouch:true});
      await page.addInitScript(mode=>window.__testNativeMedia=mode,native);
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=${book}&root=../__media-intent/books/`);
      await page.waitForFunction(()=>current===0&&curFrame()._readerReady&&!activeNavigation&&curFrame().contentDocument.querySelector('.hp-widget iframe')?.contentWindow.__mounted);
      await page.evaluate(()=>{
        const h=curFrame().contentDocument.querySelector('.hp-widget'),f=h.querySelector('iframe');
        curFrame().contentDocument.__hpWidgetObserver?.unobserve(h);widgetWatcher?.unobserve(h);VISIBLE_WIDGETS.add(h);
        window.intentFixture={h,f};window.mediaById=id=>f.contentDocument.getElementById(id);
        window.intentState=()=>Object.fromEntries([...f.contentDocument.querySelectorAll('audio,video')].map(m=>[m.id,{paused:m.paused,muted:m.muted,volume:m.volume,calls:m.__calls||0,ended:m.ended,time:m.currentTime}]));
      });
      const settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(r,35)));
      const state=()=>page.evaluate(()=>intentState());
      const test=(ok,label,s)=>check(ok,prefix+': '+label,s);
      await settle();let s=await state();
      test(s.manual.paused&&s['idle-video'].paused&&s['idle-audio'].paused&&s.audible.paused,'ordinary media without autoplay remains idle at mount',s);
      test(!s.manual.muted&&!s.audible.muted&&!s['idle-video'].muted&&!s['idle-audio'].muted,'mount preserves ordinary media mute choices',s);
      test(!s.authored.paused&&s.authored.muted,'explicit authored autoplay starts with its authored mute default',s);
      test(book==='enhanced'?!s.decorative.paused&&s.decorative.muted:s.decorative.paused&&!s.decorative.muted,'decorative autoplay requires enhanced edition and HP moment resource',s);

      await page.evaluate(async()=>{const v=mediaById('manual');await v.play();v.pause();const a=mediaById('audible');a.muted=false;a.volume=.35;await a.play()});await settle();
      s=await state();const calls=s.manual.calls;
      test(s.manual.paused&&!s.audible.paused&&!s.audible.muted,'positive control: manual video pause and audible audio play take effect',s);
      await page.evaluate(()=>{openDrawer('contents');pauseAllWidgets();pauseAllMedia()});await settle();s=await state();
      test(Object.values(s).every(m=>m.paused)&&!s.audible.muted&&s.audible.volume===.35,'reader suspension pauses running media without changing volume/mute',s);
      await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(s.manual.paused&&s.manual.calls===calls,'closing drawer preserves deliberate video pause',s);
      test(!s.audible.paused&&!s.audible.muted&&s.audible.volume===.35,'closing drawer resumes reader-paused audio with audible choice intact',s);
      test(s['idle-video'].paused&&s['idle-audio'].paused,'closing drawer does not start media that was idle',s);
      test(!s.authored.paused,'reader-paused authored autoplay resumes',s);
      await page.evaluate(()=>{const d=intentFixture.f.contentDocument,m=d.createElement('video');m.id='early-pause';m.controls=true;m.autoplay=true;d.body.append(m);m.pause()});await settle();
      await page.evaluate(()=>{openDrawer('contents');closeDrawer()});await settle();s=await state();
      test(s['early-pause'].paused&&s['early-pause'].calls===0,'pause before instance wiring prevents a newly inserted autoplay element from starting',s);

      // A controls pause can bypass JavaScript's pause() method. Deliver the
      // same asynchronous pause event that native controls would dispatch.
      await page.evaluate(async()=>{await mediaById('manual').play();intentFixture.f.contentWindow.rawPause(mediaById('manual'))});await settle();
      await page.evaluate(()=>{openDrawer('contents');closeDrawer()});await settle();s=await state();
      test(s.manual.paused,'native-controls pause also survives drawer close',s);
      await page.evaluate(async()=>{await mediaById('manual').play();intentFixture.f.contentWindow.rawPause(mediaById('manual'));openDrawer('contents')});await settle();
      await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(s.manual.paused,'native-controls pause delivered after drawer opening retains deliberate pause',s);

      // Explicit pause while already suspended produces no new browser pause
      // event; intent must still be cancelled synchronously by the method call.
      await page.evaluate(async()=>{await mediaById('manual').play();openDrawer('contents');mediaById('manual').pause()});await settle();
      await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(s.manual.paused,'pause while reader-suspended cancels resumption even without a pause event',s);
      await page.evaluate(async()=>{const m=mediaById('manual');await m.play();m.pause();await m.play()});await settle();
      await page.evaluate(()=>openDrawer('contents'));await settle();await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(!s.manual.paused,'queued event from an earlier user pause cannot cancel a newer Play request',s);
      await page.evaluate(async()=>{mediaById('manual').muted=false;mediaById('manual').volume=.6;await mediaById('manual').play();window.__onPause();window.__onPause()});await settle();
      await page.evaluate(()=>window.__onResume());await settle();s=await state();
      test(!s.manual.paused&&!s.manual.muted&&s.manual.volume===.6,'app foreground resumes reader-paused video and preserves unmute/volume',s);
      await page.evaluate(()=>{mediaById('manual').pause();mediaById('audible').pause()});await settle();
      await page.evaluate(()=>{window.__onPause();window.__onResume();resumeVisibleWidgets()});await settle();s=await state();
      test(s.manual.paused&&s.audible.paused,'foreground and observer-style retries preserve deliberate audio/video pauses',s);
      await page.evaluate(()=>handleWidgetEntries([{target:intentFixture.h,isIntersecting:false,intersectionRatio:0}]));await settle();
      await page.evaluate(()=>handleWidgetEntries([{target:intentFixture.h,isIntersecting:true,intersectionRatio:1}]));await settle();s=await state();
      test(s.manual.paused&&s.audible.paused,'scroll out and back preserves deliberately paused media',s);

      await page.evaluate(async()=>{const m=mediaById('authored');m.muted=false;m.volume=.45;await m.play();openDrawer('contents')});await settle();
      await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(!s.authored.paused&&!s.authored.muted&&s.authored.volume===.45,'autoplay media retains later user unmute choice on resume',s);
      await page.evaluate(()=>mediaById('authored').pause());await settle();
      await page.evaluate(()=>{openDrawer('contents');closeDrawer()});await settle();s=await state();
      test(s.authored.paused&&!s.authored.muted,'explicit autoplay never overrides a later deliberate pause',s);
      if(book==='enhanced'){
        await page.evaluate(()=>{const m=mediaById('decorative');m.muted=false;m.volume=.25;openDrawer('contents')});await settle();
        await page.evaluate(()=>closeDrawer());await settle();s=await state();
        test(!s.decorative.paused&&!s.decorative.muted&&s.decorative.volume===.25,'HP decorative video retains user unmute on resume',s);
        await page.evaluate(()=>mediaById('decorative').pause());await settle();
        await page.evaluate(()=>{openDrawer('contents');closeDrawer();handleWidgetEntries([{target:intentFixture.h,isIntersecting:false,intersectionRatio:0}]);handleWidgetEntries([{target:intentFixture.h,isIntersecting:true,intersectionRatio:1}])});await settle();s=await state();
        test(s.decorative.paused&&!s.decorative.muted,'HP decorative policy respects deliberate pause through drawer and re-entry',s);
        await page.evaluate(()=>{const m=mediaById('decorative');let position=7;Object.defineProperty(m,'currentTime',{configurable:true,get:()=>position,set:x=>position=x});m.__ended=true;openDrawer('contents');closeDrawer();replayFinishedMoment(intentFixture.h)});await settle();s=await state();
        test(s.decorative.paused&&s.decorative.time===7,'finished HP video remains paused and unrewound after deliberate pause',s);
        await page.evaluate(async()=>{const m=mediaById('decorative');await m.play();m.__ended=true;m.__playing=false;handleWidgetEntries([{target:intentFixture.h,isIntersecting:false,intersectionRatio:0}]);handleWidgetEntries([{target:intentFixture.h,isIntersecting:true,intersectionRatio:1}])});await settle();s=await state();
        test(!s.decorative.paused&&s.decorative.time===0&&!s.decorative.muted,'unpaused decorative HP moments still replay on visible re-entry',s);
        await page.evaluate(()=>{const m=mediaById('decorative');m.__ended=true;intentFixture.f.contentWindow.rawPause(m);m.dispatchEvent(new intentFixture.f.contentWindow.Event('ended'))});await settle();
        await page.evaluate(()=>{handleWidgetEntries([{target:intentFixture.h,isIntersecting:false,intersectionRatio:0}]);handleWidgetEntries([{target:intentFixture.h,isIntersecting:true,intersectionRatio:1}])});await settle();s=await state();
        test(!s.decorative.paused&&!s.decorative.ended,'natural end pause events do not disable decorative HP replay',s);
      }
      // Completed ordinary media is not an invitation to replay; even HP
      // documents can contain ordinary controls/audio with their own intent.
      await page.evaluate(()=>{const m=mediaById('manual');let position=7;Object.defineProperty(m,'currentTime',{configurable:true,get:()=>position,set:x=>position=x});m.__ended=true;const a=mediaById('audible');a.__ended=true});
      await page.evaluate(()=>{openDrawer('contents');closeDrawer();replayFinishedMoment(intentFixture.h)});await settle();s=await state();
      test(s.manual.paused&&s.manual.time===7&&s.audible.paused,'resume/replay helpers do not rewind or restart ordinary finished media',s);

      if(native&&book==='enhanced'){
        await page.evaluate(async()=>{const d=intentFixture.f.contentDocument,m=d.createElement('video');m.id='pending';m.controls=true;m.preload='none';m.src=ROOT+'pending.mp4';d.body.append(m);await new Promise(r=>setTimeout(r,0));window.intentPending=m.play()});
        for(let i=0;pending.length===0&&i<100;i++)await page.waitForTimeout(10);
        test(pending.length===1,'native positive control: user play begins delayed source resolution');
        await page.evaluate(()=>mediaById('pending').pause());
        for(const r of pending.splice(0)){r.setHeader('Content-Type','video/mp4');r.end('test bytes')}
        await page.evaluate(()=>intentPending);await settle();s=await state();
        test(s.pending.paused&&s.pending.calls===0,'explicit pause cancels an unresolved play before native entry',s);
        await page.evaluate(()=>{openDrawer('contents');closeDrawer()});await settle();s=await state();
        test(s.pending.paused&&s.pending.calls===0,'resolved pending media remains manually paused after drawer close',s);
        await page.evaluate(()=>mediaById('pending').play());await settle();s=await state();
        test(!s.pending.paused&&s.pending.calls>0,'later explicit play overrides the previous deliberate pause',s);
      }
      await page.close();
    }
  }catch(e){failed++;console.error('[FAIL] harness',e)}finally{for(const r of pending.splice(0))r.end();await browser.close();server.close()}
  console.log(`\n${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
