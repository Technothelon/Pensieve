#!/usr/bin/env node
// Deterministic browser lifecycle regression tests. Media calls are instrumented
// inside real widget iframes; native app mode exercises direct sources and the
// shared playback gate without depending on a codec or a connected device.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const pendingMedia = [];
const widgetHtml = `<!doctype html><html><body style="margin:0">
<video id="video" muted></video><audio id="audio"></audio>
<script>
Object.defineProperty(HTMLMediaElement.prototype, 'paused', { get() { return !this.__playing; } });
Object.defineProperty(HTMLMediaElement.prototype, 'ended', { get() { return !!this.__ended; } });
window.rawPlay = function(media) {
  media.__calls = (media.__calls || 0) + 1;
  media.__playing = true;
  media.dispatchEvent(new Event('play'));
  return Promise.resolve();
};
HTMLMediaElement.prototype.play = function() { return rawPlay(this); };
HTMLMediaElement.prototype.pause = function() {
  if (this.__playing) { this.__playing = false; this.dispatchEvent(new Event('pause')); }
};
window.widget = { didEnterWidgetMode() { window.__mounted = true; } };
window.addEventListener('resize', () => document.querySelector('video').play().catch(() => {}));
</script></body></html>`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.endsWith('/__widget-playback/pending.mp4')) {
    pendingMedia.push(res); // test releases this response after changing eligibility
    return;
  }
  if (url.pathname.startsWith('/__widget-playback/')) {
    res.setHeader('Content-Type', 'text/html');
    return setTimeout(() => res.end(widgetHtml), url.pathname.includes('/late/') ? 80 : 0);
  }
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); return res.end();
  }
  const mime = { '.html':'text/html', '.xhtml':'application/xhtml+xml', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.ttf':'font/ttf', '.otf':'font/otf' };
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
let passed = 0, failed = 0;
function check(ok, label, state) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.error(`  [FAIL] ${label}: ${JSON.stringify(state)}`); }
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({
    executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',
    args:['--no-sandbox']
  });
  try {
    for (const theme of ['HP-Library', 'original-theme']) {
      for (const native of [false, true]) {
        const prefix = `${theme}/${native ? 'native app' : 'browser media'}`;
        const page = await browser.newPage({ viewport:{width:400,height:740}, hasTouch:true });
        await page.addInitScript(mode => { window.__testNativeMedia = mode; }, native);
        await page.goto(`http://127.0.0.1:${server.address().port}/${theme}/reader.html?book=maleficent&root=../verification/books/`);
        await page.waitForFunction(() => current >= 0 && curFrame()._readerReady && !activeNavigation);
        await page.evaluate(() => {
          window.playbackFixtures = {};
          window.makePlaybackFixture = async (id, frame = curFrame(), late = false) => {
            const doc = frame.contentDocument;
            const holder = doc.createElement('div');
            holder.className = 'hp-widget';
            holder.style.cssText = 'position:relative;width:180px;height:100px;overflow:hidden';
            doc.body.prepend(holder);
            doc.defaultView.scrollTo(0, 0);
            mountWidget(holder, `/__widget-playback/${late ? 'late/' : ''}${id}`, 180, 100);
            const iframe = holder.querySelector('iframe');
            playbackFixtures[id] = { holder, iframe };
            await new Promise((resolve, reject) => {
              const limit = setTimeout(() => reject(new Error('widget did not mount')), 5000);
              const poll = () => {
                if (iframe.contentWindow?.__mounted) { clearTimeout(limit); resolve(); }
                else setTimeout(poll, 10);
              };
              poll();
            });
            // Drive real observer callbacks deterministically instead of depending
            // on incidental page layout or observer delivery order.
            doc.__hpWidgetObserver?.unobserve(holder);
            widgetWatcher?.unobserve(holder);
            handleWidgetEntries([{target:holder,isIntersecting:true,intersectionRatio:1}]);
          };
          window.readPlaybackFixture = (id) => {
            const {holder,iframe} = playbackFixtures[id];
            const media = [...iframe.contentDocument.querySelectorAll('audio,video')];
            return { calls:media.reduce((n,m)=>n+(m.__calls||0),0), paused:media.every(m=>m.paused), gate:iframe.contentWindow.__hpWidgetCanPlay, drawer:document.getElementById('toc').classList.contains('open'), connected:holder.isConnected };
          };
          window.resetPlaybackCalls = (id) => playbackFixtures[id].iframe.contentDocument.querySelectorAll('audio,video').forEach(m=>m.__calls=0);
        });
        await page.evaluate(() => makePlaybackFixture('main'));
        let state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls > 0 && !state.paused && state.gate, `${prefix}: eligible active widget plays`, state);
        await page.evaluate(() => {
          const video=playbackFixtures.main.iframe.contentDocument.querySelector('video');
          video.addEventListener('pause', () => video.play().catch(() => {}), {once:true});
          resetPlaybackCalls('main');
          openDrawer('contents');
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate && state.drawer, `${prefix}: opening drawer revokes permission before reentrant pause callbacks`, state);
        const attempts = {
          observer: () => { const h=playbackFixtures.main.holder; handleWidgetEntries([{target:h,isIntersecting:true,intersectionRatio:1}]); },
          'widget visibility': () => { const d=playbackFixtures.main.iframe.contentDocument; d.dispatchEvent(new d.defaultView.Event('visibilitychange')); },
          'touch retry': () => { const w=playbackFixtures.main.iframe.contentWindow; w.dispatchEvent(new w.Event('touchstart')); },
          'widget script resize': () => { const w=playbackFixtures.main.iframe.contentWindow; w.dispatchEvent(new w.Event('resize')); },
          'resume callback': () => resumeVisibleWidgets(),
          'native pause/resume': () => { window.__onPause(); window.__onResume(); },
          'shell visibility': () => document.dispatchEvent(new Event('visibilitychange')),
          'pageshow': () => window.dispatchEvent(new Event('pageshow'))
        };
        for (const [name, action] of Object.entries(attempts)) {
          await page.evaluate(action);
          state = await page.evaluate(() => readPlaybackFixture('main'));
          check(state.calls === 0 && state.paused && !state.gate && state.drawer, `${prefix}: drawer blocks ${name}`, state);
        }
        const replayPosition = await page.evaluate(() => {
          const video=playbackFixtures.main.iframe.contentDocument.querySelector('video');
          let position=7;
          Object.defineProperty(video,'currentTime',{configurable:true,get:()=>position,set:value=>position=value});
          video.__ended=true;
          replayFinishedMoment(playbackFixtures.main.holder);
          video.__ended=false;
          delete video.currentTime;
          return position;
        });
        check(replayPosition === 7, `${prefix}: open drawer blocks finished-moment replay`, replayPosition);
        // Browser/native autoplay can bypass the JS play wrapper. Its play event
        // must still stop it, rather than waiting for a 400/1200ms timer.
        state = await page.evaluate(() => {
          const w=playbackFixtures.main.iframe.contentWindow;
          w.rawPlay(w.document.querySelector('video'));
          const s=readPlaybackFixture('main'); resetPlaybackCalls('main'); return s;
        });
        check(state.paused && !state.gate, `${prefix}: unsolicited play event is stopped immediately`, state);
        await page.evaluate(async () => {
          const doc=playbackFixtures.main.iframe.contentDocument;
          const extra=doc.createElement('video'); extra.id='dynamic'; doc.body.append(extra);
          await extra.play(); // same task, before the MutationObserver installs a resolver
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused, `${prefix}: newly inserted media stays suppressed before observer delivery`, state);
        state = await page.evaluate(() => {
          const w=playbackFixtures.main.iframe.contentWindow;
          const audio=w.document.createElement('audio'); w.document.body.append(audio);
          w.rawPlay(audio); // simulate native autoplay before instance wiring
          const s=readPlaybackFixture('main'); resetPlaybackCalls('main'); return s;
        });
        check(state.paused && !state.gate, `${prefix}: new media autoplay is stopped before observer delivery`, state);
        await page.evaluate(() => makePlaybackFixture('late', curFrame(), true));
        state = await page.evaluate(() => readPlaybackFixture('late'));
        check(state.calls === 0 && state.paused && !state.gate && state.drawer, `${prefix}: widget finishes loading behind open drawer without playback`, state);
        await page.evaluate(() => { closeDrawer(); });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls > 0 && !state.paused && state.gate && !state.drawer, `${prefix}: closing drawer resumes eligible media`, state);
        state = await page.evaluate(() => readPlaybackFixture('late'));
        check(state.calls > 0 && !state.paused && state.gate, `${prefix}: late widget also resumes on close`, state);
        state = await page.evaluate(() => {
          resetPlaybackCalls('main'); resetPlaybackCalls('late');
          document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
          document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
          return {main:readPlaybackFixture('main'),late:readPlaybackFixture('late'),hidden:document.getElementById('toc').hidden};
        });
        check(!state.hidden && [state.main,state.late].every(s=>s.calls===0&&!s.paused&&s.gate&&!s.drawer), `${prefix}: repeated Escape on closed drawer does not retry already-playing widgets`, state);
        state = await page.evaluate(() => ({handled:window.__handleBack(),main:readPlaybackFixture('main'),late:readPlaybackFixture('late')}));
        check(!state.handled && [state.main,state.late].every(s=>s.calls===0&&!s.paused&&s.gate&&!s.drawer), `${prefix}: Back on closed drawer does not consume the event or retry widgets`, state);
        // Native pause without document.hidden changing still has to revoke permission.
        await page.evaluate(() => { window.__onPause(); resetPlaybackCalls('main'); });
        await page.evaluate(attempts.observer);
        await page.evaluate(attempts['widget visibility']);
        await page.evaluate(() => { closeDrawer(); });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: paused app blocks callbacks and drawer-close resumption`, state);
        await page.evaluate(() => window.__onResume());
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls > 0 && !state.paused && state.gate, `${prefix}: foreground resumes eligible widget`, state);
        await page.evaluate(() => {
          openDrawer('notes');
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange'));
          resetPlaybackCalls('main');
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate && state.drawer, `${prefix}: background/foreground preserves open-drawer suppression`, state);
        await page.evaluate(() => closeDrawer());
        await page.evaluate(() => {
          const h=playbackFixtures.main.holder;
          handleWidgetEntries([{target:h,isIntersecting:false,intersectionRatio:0}]);
          resetPlaybackCalls('main');
          resumeVisibleWidgets();
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: offscreen widget cannot resume`, state);
        await page.evaluate(() => {
          const h=playbackFixtures.main.holder;
          handleWidgetEntries([{target:h,isIntersecting:true,intersectionRatio:0.1}]);
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: below-25-percent intersection stays ineligible`, state);
        await page.evaluate(attempts.observer);
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls > 0 && !state.paused && state.gate, `${prefix}: visible re-entry resumes playback`, state);
        if (native) {
          state = await page.evaluate(async () => {
            const d=playbackFixtures.main.iframe.contentDocument, w=d.defaultView;
            const calls=[];
            for (const target of [window,w]) {
              const original=target.fetch;
              target.fetch=function(url,...args){calls.push(String(url));return original.call(this,url,...args);};
            }
            const media=d.createElement('video'); media.id='direct'; media.preload='none';
            media.src=ROOT+'__widget-playback/direct.mp4'; d.body.append(media);
            await new Promise(r=>setTimeout(r,20));
            await media.play();
            window.directMediaFixture={media,calls};
            return {src:media.src,expected:ROOT+'__widget-playback/direct.mp4',fetches:calls};
          });
          check(state.src===state.expected && state.fetches.length===0, `${prefix}: new media keeps its authored URL without a reader or widget fetch`, state);
          state = await page.evaluate(async () => {
            const pending=directMediaFixture.media.play();
            openDrawer('contents'); resetPlaybackCalls('main'); await pending;
            return readPlaybackFixture('main');
          });
          check(state.calls===0 && state.paused && !state.gate, `${prefix}: play requested just before drawer opening remains suppressed`, state);
          await page.evaluate(() => closeDrawer());
          state=await page.evaluate(() => readPlaybackFixture('main'));
          check(state.calls>0 && !state.paused && state.gate, `${prefix}: wanted direct media resumes after drawer close`, state);
        }
        await page.waitForFunction(() => !!frameForChapter(current+1), null, {timeout:10000});
        await page.evaluate(() => makePlaybackFixture('prefetched', frameForChapter(current+1)));
        state = await page.evaluate(() => readPlaybackFixture('prefetched'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: prefetched chapter stays ineligible even with visible holder`, state);
        await page.evaluate(() => {
          openDrawer('contents'); closeDrawer(); window.__onPause(); window.__onResume();
        });
        state = await page.evaluate(() => readPlaybackFixture('prefetched'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: resumption does not start inactive chapter`, state);
        await page.evaluate(() => loadChapter(current+1,'start'));
        await page.waitForFunction(() => current === 1 && !activeNavigation);
        state = await page.evaluate(() => readPlaybackFixture('prefetched'));
        check(state.calls > 0 && !state.paused && state.gate, `${prefix}: activating prepared chapter permits its widget`, state);
        await page.evaluate(() => {
          resetPlaybackCalls('main');
          playbackFixtures.main.iframe.contentDocument.querySelector('video').play();
          resumeVisibleWidgets();
        });
        state = await page.evaluate(() => readPlaybackFixture('main'));
        check(state.calls === 0 && state.paused && !state.gate, `${prefix}: outgoing chapter cannot restart from retained callback`, state);

        // Retirement can deliver a visibility event after another chapter is
        // active. It must pause the old subtree without stopping live media.
        if (native) {
          state = await page.evaluate(async () => {
            resumeVisibleWidgets();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            resetPlaybackCalls('prefetched');
            const oldDoc = playbackFixtures.main.holder.ownerDocument;
            if (!oldDoc.__nativeMediaInstalled) throw new Error('chapter visibility handler not installed');
            for (const id of ['main', 'late']) {
              playbackFixtures[id].iframe.contentDocument.querySelectorAll('audio,video').forEach(m => { m.__playing = true; });
            }
            Object.defineProperty(oldDoc, 'hidden', {configurable:true,value:true});
            oldDoc.dispatchEvent(new oldDoc.defaultView.Event('visibilitychange'));
            const result = {active:readPlaybackFixture('prefetched'),oldMain:readPlaybackFixture('main'),oldLate:readPlaybackFixture('late')};
            delete oldDoc.hidden;
            return result;
          });
          check(state.active.calls === 0 && !state.active.paused && state.active.gate, `${prefix}: retired chapter visibility cannot pause active chapter`, state);
          check(state.oldMain.paused && state.oldLate.paused, `${prefix}: hidden chapter pauses media in both nested widget documents`, state);
        }
        state = await page.evaluate(async () => {
          resumeVisibleWidgets();
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          resetPlaybackCalls('prefetched');
          const oldDoc = playbackFixtures.main.iframe.contentDocument;
          oldDoc.querySelectorAll('audio,video').forEach(m => { m.__playing = true; });
          Object.defineProperty(oldDoc, 'hidden', {configurable:true,value:true});
          oldDoc.dispatchEvent(new oldDoc.defaultView.Event('visibilitychange'));
          const result = {active:readPlaybackFixture('prefetched'),old:readPlaybackFixture('main')};
          delete oldDoc.hidden;
          return result;
        });
        check(state.active.calls === 0 && !state.active.paused && state.active.gate, `${prefix}: retired widget visibility cannot pause active chapter`, state);
        check(state.old.paused, `${prefix}: retired widget visibility still pauses its own media`, state);
        await page.evaluate(() => { resumeVisibleWidgets(); });
        await page.evaluate(() => makePlaybackFixture('sibling'));
        state = await page.evaluate(() => ({first:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')}));
        check([state.first,state.sibling].every(s=>!s.paused&&s.gate), `${prefix}: both active widgets play before scoped hiding`, state);
        state = await page.evaluate(() => {
          resetPlaybackCalls('sibling');
          const doc = playbackFixtures.prefetched.iframe.contentDocument;
          Object.defineProperty(doc, 'hidden', {configurable:true,value:true});
          doc.dispatchEvent(new doc.defaultView.Event('visibilitychange'));
          const result = {hidden:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')};
          delete doc.hidden;
          return result;
        });
        check(state.hidden.paused && !state.hidden.gate, `${prefix}: active widget hiding revokes permission and pauses it`, state);
        check(state.sibling.calls === 0 && !state.sibling.paused && state.sibling.gate, `${prefix}: hidden widget cannot pause its active sibling`, state);
        state = await page.evaluate(() => {
          resumeVisibleWidgets(); window.__onPause();
          return {first:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')};
        });
        check([state.first,state.sibling].every(s=>s.paused&&!s.gate), `${prefix}: actual app-pause handler still suppresses both active widgets`, state);
        state = await page.evaluate(async () => {
          window.__onResume();
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          return {first:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')};
        });
        check([state.first,state.sibling].every(s=>!s.paused&&s.gate), `${prefix}: app-resume handler restores both eligible widgets`, state);
        state = await page.evaluate(() => {
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange'));
          return {first:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')};
        });
        check([state.first,state.sibling].every(s=>s.paused&&!s.gate), `${prefix}: reader-page hiding still pauses the whole reader`, state);
        state = await page.evaluate(async () => {
          delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          return {first:readPlaybackFixture('prefetched'),sibling:readPlaybackFixture('sibling')};
        });
        check([state.first,state.sibling].every(s=>!s.paused&&s.gate), `${prefix}: reader-page foreground restores eligible active widgets`, state);
        await page.close();
      }
    }
  } catch(error) { failed++; console.error('[FAIL] harness',error); }
  finally {
    for(const response of pendingMedia.splice(0)) response.end();
    await browser.close(); server.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
