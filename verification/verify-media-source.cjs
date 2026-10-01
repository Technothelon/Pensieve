#!/usr/bin/env node
// Real reader/widget documents and resolver; media playback is instrumented.
// Controlled fetches deliberately allow late completion after cancellation to
// verify request identity, rather than relying on the network abort alone.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const widget = `<!doctype html><html><body><script>
Object.defineProperty(HTMLMediaElement.prototype,'paused',{get(){return !this.__playing}});
HTMLMediaElement.prototype.play=function(){
  (this.__plays ||= []).push({source:this.__declaredSource,src:this.getAttribute('src'),ready:this.__ready});
  this.__playing=true;if(this.__ready)this.dispatchEvent(new Event('play'));return Promise.resolve();
};
HTMLMediaElement.prototype.pause=function(){if(this.__playing){this.__playing=false;this.dispatchEvent(new Event('pause'))}};
window.widget={didEnterWidgetMode(){window.__mounted=true}};
</script></body></html>`;
const server = http.createServer((req,res) => {
  const url = new URL(req.url,'http://localhost');
  if(url.pathname==='/__media-source/index.html'){res.setHeader('Content-Type','text/html');return res.end(widget)}
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  const mime={'.html':'text/html','.xhtml':'application/xhtml+xml','.js':'text/javascript','.css':'text/css','.json':'application/json'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;
function check(ok,label,state){if(ok){passed++;console.log('[PASS] '+label)}else{failed++;console.error('[FAIL] '+label+': '+JSON.stringify(state))}}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try{
    for(const shell of ['HP-Library','original-theme']){
      const page=await browser.newPage({viewport:{width:400,height:740},hasTouch:true});
      await page.addInitScript(()=>{window.__testNativeMedia=true});
      await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=maleficent&root=../verification/books/`);
      await page.waitForFunction(()=>current>=0&&curFrame()._readerReady&&!activeNavigation);
      await page.evaluate(async()=>{
        const doc=curFrame().contentDocument,h=doc.createElement('div');h.className='hp-widget';
        h.style.cssText='position:relative;width:180px;height:100px';doc.body.prepend(h);doc.defaultView.scrollTo(0,0);
        mountWidget(h,'/__media-source',180,100);const f=h.querySelector('iframe');
        await new Promise((resolve,reject)=>{const end=setTimeout(()=>reject(Error('widget load timeout')),5000);const poll=()=>{if(f.contentWindow?.__mounted){clearTimeout(end);resolve()}else setTimeout(poll,10)};poll()});
        doc.__hpWidgetObserver?.unobserve(h);widgetWatcher?.unobserve(h);VISIBLE_WIDGETS.add(h);
        window.sourceFixture={h,f,requests:[],plays:[],revoked:[]};
        const savedFetch=window.fetch;
        window.fetch=(url,options={})=>{
          if(!String(url).includes('/__source-test/'))return savedFetch(url,options);
          return new Promise((resolve,reject)=>{
            const request={url:String(url),signal:options.signal,resolve,reject};sourceFixture.requests.push(request);
            if(String(url).includes('honour-abort'))options.signal?.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true});
          });
        };
        const originalRevoke=f.contentWindow.URL.revokeObjectURL.bind(f.contentWindow.URL);
        f.contentWindow.URL.revokeObjectURL=url=>{sourceFixture.revoked.push(url);originalRevoke(url)};
        window.newSourceMedia=async(name,child=false)=>{
          sourceFixture.f.contentDocument.querySelectorAll('video').forEach(m=>m.remove());sourceFixture.requests=[];
          const d=sourceFixture.f.contentDocument,m=d.createElement('video');m.id='subject';m.preload='none';m.muted=true;
          const url=ROOT+'__source-test/'+name;
          if(child){const s=d.createElement('source');s.src=url;m.append(s)}else m.src=url;
          d.body.append(m);await new Promise(r=>setTimeout(r,0));sourceFixture.m=m;sourceFixture.child=child;sourceFixture.plays=[];
        };
        window.replaceSource=name=>{const m=sourceFixture.m,url=ROOT+'__source-test/'+name;if(sourceFixture.child)m.querySelector('source').src=url;else m.src=url};
        window.attemptSourcePlay=()=>{const result={done:false,error:null};sourceFixture.plays.push(result);sourceFixture.m.play().then(()=>result.done=true,e=>{result.done=true;result.error=e.message});};
        window.finishSourceFetch=(i,status=200)=>sourceFixture.requests[i]?.resolve(new Response('test bytes',{status,headers:{'Content-Type':'video/mp4'}}));
        window.sourceState=()=>{const m=sourceFixture.m;return {requests:sourceFixture.requests.map(r=>({url:r.url,aborted:r.signal?.aborted||false})),plays:sourceFixture.plays,native:m.__plays||[],ready:m.__ready,declared:m.__declaredSource,blob:m.__blobUrl||null,paused:m.paused,drawer:isDrawerOpen()}};
      });
      const state=()=>page.evaluate(()=>sourceState());
      const settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(r,50)));
      const hasRequest=async(n)=>{for(let i=0;i<40;i++){if((await state()).requests.length>=n)return true;await page.waitForTimeout(10)}return false};
      const test=(ok,label,s)=>check(ok,shell+': '+label,s);

      // Old completion while the replacement is still pending must not release
      // its lock or permit native playback. Both callers follow the latest URL.
      await page.evaluate(()=>newSourceMedia('old.mp4'));
      await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{replaceSource('new.mp4');attemptSourcePlay();attemptSourcePlay()});await hasRequest(2);
      let s=await state();test(s.requests.length===2&&s.requests[1].url.endsWith('/new.mp4'),'replacement starts its own fetch and repeated calls share it',s);
      test(s.requests[0].aborted,'source replacement cancels the old request',s);
      await page.evaluate(()=>finishSourceFetch(0));await settle();s=await state();
      test(!s.ready&&s.native.length===0&&!s.blob,'obsolete success cannot resolve or play the replacement',s);
      await page.evaluate(()=>attemptSourcePlay());await settle();s=await state();
      test(s.requests.length===2&&s.native.length===0,'obsolete finally cannot erase the newer pending request',s);
      await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.ready&&s.native.length>0&&s.native.every(p=>p.ready&&p.source.endsWith('/new.mp4')&&p.src===s.blob),'native playback uses only the resolved current source',s);
      test(s.plays.every(p=>p.done&&!p.error),'all outstanding play callers finish after the replacement resolves',s);

      await page.evaluate(()=>newSourceMedia('failure.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>finishSourceFetch(0,503));await settle();s=await state();
      test(!s.ready&&s.native.length===0&&s.plays[0].error?.includes('503'),'current HTTP failure rejects without native playback',s);
      await page.evaluate(()=>attemptSourcePlay());await hasRequest(2);s=await state();
      test(s.requests.length===2&&s.requests.every(r=>r.url.endsWith('/failure.mp4')),'failed fetch releases pending state for an explicit retry',s);
      await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.ready&&s.native.length===1&&s.plays[1].done&&!s.plays[1].error,'successful retry resolves and plays',s);

      await page.evaluate(()=>newSourceMedia('network-failure.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>sourceFixture.requests[0].reject(new TypeError('Network unavailable')));await settle();s=await state();
      test(!s.ready&&s.native.length===0&&s.plays[0].error==='Network unavailable','network failure rejects without playing',s);
      await page.evaluate(()=>attemptSourcePlay());await hasRequest(2);await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.requests.length===2&&s.ready&&s.native.length===1&&s.plays[1].done&&!s.plays[1].error,'network failure also permits successful retry',s);

      await page.evaluate(()=>newSourceMedia('stale-failure.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{replaceSource('after-failure.mp4');attemptSourcePlay()});await hasRequest(2);
      await page.evaluate(()=>finishSourceFetch(0,500));await settle();await page.evaluate(()=>attemptSourcePlay());await settle();s=await state();
      test(s.requests.length===2&&s.native.length===0&&s.plays.every(p=>!p.done),'obsolete failure leaves newer request intact and callers waiting',s);
      await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.ready&&s.plays.every(p=>p.done&&!p.error)&&s.native.every(p=>p.source.endsWith('/after-failure.mp4')),'obsolete failure does not reject current-source playback',s);

      await page.evaluate(()=>newSourceMedia('honour-abort.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{replaceSource('after-abort.mp4');attemptSourcePlay()});await hasRequest(2);s=await state();
      test(s.requests.length===2&&s.requests[0].aborted&&s.plays.every(p=>!p.error),'aborted fetch follows the current request without leaking AbortError',s);
      await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.ready&&s.plays.every(p=>p.done&&!p.error),'original caller completes when the cancelled request is replaced',s);

      await page.evaluate(()=>newSourceMedia('honour-abort-single.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>replaceSource('single-current.mp4'));await hasRequest(2);s=await state();
      test(s.requests.length===2&&s.requests[0].aborted&&s.native.length===0&&!s.plays[0].done,'original caller follows source change without another playback attempt',s);
      await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.ready&&s.native.length===1&&s.plays[0].done&&!s.plays[0].error,'single caller plays only after its current source resolves',s);
      const previousBlob=s.blob;
      await page.evaluate(()=>{sourceFixture.m.pause();replaceSource('after-ready.mp4');attemptSourcePlay()});await hasRequest(3);s=await state();
      const revoked=await page.evaluate(()=>sourceFixture.revoked);
      test(!s.ready&&!s.blob&&revoked.includes(previousBlob),'replacing a resolved source revokes its old blob and readiness',s);
      test(s.native.length===1&&s.requests.length===3,'resolved-source replacement waits for a fresh current fetch',s);
      await page.evaluate(()=>finishSourceFetch(2));await settle();s=await state();
      test(s.ready&&s.native.length===2&&s.native[1].source.endsWith('/after-ready.mp4')&&s.blob!==previousBlob,'replacement after successful playback uses a new current blob',s);

      await page.evaluate(()=>newSourceMedia('reused-a.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{replaceSource('reused-b.mp4');attemptSourcePlay()});await hasRequest(2);
      await page.evaluate(()=>{replaceSource('reused-a.mp4');attemptSourcePlay()});await hasRequest(3);
      await page.evaluate(()=>{finishSourceFetch(0);finishSourceFetch(1)});await settle();s=await state();
      test(s.requests.length===3&&s.requests[0].aborted&&s.requests[1].aborted&&!s.ready&&s.native.length===0,'A-B-A replacement rejects both obsolete generations, including the same URL',s);
      await page.evaluate(()=>attemptSourcePlay());await settle();s=await state();
      test(s.requests.length===3,'both obsolete completions leave the latest same-URL request intact',s);
      await page.evaluate(()=>finishSourceFetch(2));await settle();s=await state();
      test(s.ready&&s.native.length>0&&s.native.every(p=>p.source.endsWith('/reused-a.mp4'))&&s.plays.every(p=>p.done&&!p.error),'only the latest generation resolves and finishes all callers',s);

      await page.evaluate(()=>newSourceMedia('child-old.mp4',true));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{replaceSource('child-new.mp4');attemptSourcePlay()});await hasRequest(2);
      await page.evaluate(()=>{finishSourceFetch(0);finishSourceFetch(1)});await settle();s=await state();
      test(s.requests.length===2&&s.ready&&s.native.length>0&&s.native.every(p=>p.source.endsWith('/child-new.mp4')),'source-element replacement also resolves the current URL',s);

      // Reinstallation (e.g. inserting a source element) must retain the same
      // resolver closure, including the cancellation hook and pending identity.
      await page.evaluate(()=>newSourceMedia('reinstall-old.mp4',true));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{const m=sourceFixture.m;m.querySelector('source').remove();const n=m.ownerDocument.createElement('source');n.src=ROOT+'__source-test/reinstall-new.mp4';m.append(n)});
      await settle();await page.evaluate(()=>attemptSourcePlay());await hasRequest(2);
      await page.evaluate(()=>{finishSourceFetch(0);finishSourceFetch(1)});await settle();s=await state();
      test(s.requests.length===2&&s.requests[0].aborted&&s.ready&&s.native.every(p=>p.source.endsWith('/reinstall-new.mp4')),'source insertion reuses the original resolver state',s);

      await page.evaluate(()=>newSourceMedia('drawer-old.mp4'));await page.evaluate(()=>attemptSourcePlay());await hasRequest(1);
      await page.evaluate(()=>{openDrawer('contents');replaceSource('drawer-new.mp4');attemptSourcePlay();window.__onPause();window.__onResume();resumeVisibleWidgets()});await settle();s=await state();
      test(s.drawer&&s.paused&&s.requests.length===1&&s.requests[0].aborted&&s.native.length===0,'open drawer cancels changed source and blocks replacement fetch/play across resume',s);
      await page.evaluate(()=>finishSourceFetch(0));await settle();s=await state();
      test(s.drawer&&!s.ready&&s.native.length===0&&s.plays.every(p=>p.done&&!p.error),'obsolete completion behind drawer neither strands callers nor plays',s);
      await page.evaluate(()=>{closeDrawer();attemptSourcePlay()});await hasRequest(2);s=await state();
      test(s.requests.length===2&&s.requests[1].url.endsWith('/drawer-new.mp4')&&s.native.length===0,'closing drawer resolves replacement before native playback',s);
      await page.evaluate(()=>openDrawer('contents'));await page.evaluate(()=>finishSourceFetch(1));await settle();s=await state();
      test(s.drawer&&s.ready&&s.paused&&s.native.length===0,'current fetch completing after drawer reopens remains suppressed',s);
      await page.evaluate(()=>closeDrawer());await settle();s=await state();
      test(s.ready&&!s.paused&&s.native.length>0&&s.native.every(p=>p.source.endsWith('/drawer-new.mp4')),'resolved replacement resumes on close without refetching',s);
      test(s.requests.length===2,'drawer retries retain the resolved current source',s);
      await page.close();
    }
  }catch(e){failed++;console.error('[FAIL] harness',e)}finally{await browser.close();server.close()}
  console.log(`\n${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
