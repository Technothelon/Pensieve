"""Focused on-device benchmarks. No install, force-stop, book edits or data clearing."""
import datetime,json,pathlib,subprocess,sys,time,urllib.request
BASE=pathlib.Path(__file__).resolve().parent
HERE=BASE / sys.argv[2] if len(sys.argv)>2 else BASE
HERE.mkdir(exist_ok=True)
ns={}; client=(BASE.parent/'phone-cdp.py').read_text();exec(client[:client.index('ws = WS(get_page_ws())')],ns)
ADB=['/home/technothelon/Software/platform-tools-latest-linux/platform-tools/adb']
def adb(*args):return subprocess.check_output(ADB+list(args),timeout=25)
def js(expression):
    pages=json.load(urllib.request.urlopen('http://127.0.0.1:9222/json',timeout=8))
    p=next(p for p in pages if p.get('url','').startswith('https://appassets.androidplatform.net/assets/engine/reader.html'))
    ws=ns['WS'](p['webSocketDebuggerUrl']);ws.sock.settimeout(40)
    try:
        r=ws.call({'id':1,'method':'Runtime.evaluate','params':{'expression':expression,'returnByValue':True,'awaitPromise':True}})['result']
        if 'exceptionDetails' in r:raise RuntimeError(json.dumps(r['exceptionDetails']))
        return r.get('result',{}).get('value')
    finally:ws.sock.close()
def save(name,data):
    (HERE/(name+'.json')).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
    print(json.dumps({'artifact':name+'.json','items':len(data) if isinstance(data,list) else None},ensure_ascii=False))
mode=sys.argv[1]
if mode=='init':
    data=js('''(()=>{
      if(window.__astraBench) throw Error('Benchmark already initialized');
      const prefix='hp:'+BOOK+':';
      const baseline={book:BOOK,url:location.href,current,href:spine[current],x:curFrame().contentWindow.scrollX,y:curFrame().contentWindow.scrollY,
        flow,hidden:document.body.classList.contains('tb-hidden'),storage:Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>[k,localStorage.getItem(k)]))};
      const b=window.__astraBench={baseline,phase:'idle',tasks:[],errors:[],gaps:[],last:0};
      b.error=e=>b.errors.push({phase:b.phase,message:e.message||String(e.reason)});
      window.addEventListener('error',b.error);window.addEventListener('unhandledrejection',b.error);
      b.observer=new PerformanceObserver(list=>{for(const e of list.getEntries())b.tasks.push({phase:b.phase,start:e.startTime,duration:e.duration})});
      b.observer.observe({type:'longtask',buffered:false});
      b.tick=t=>{if(b.last&&t-b.last>50)b.gaps.push({phase:b.phase,ms:t-b.last});b.last=t;b.raf=requestAnimationFrame(b.tick)};b.raf=requestAnimationFrame(b.tick);
      b.state=()=>({current,href:curFrame().dataset.href,url:curFrame().contentDocument.URL,nav:activeNavigation?.phase||null,live:frames.filter(f=>f.classList.contains('live')).length,
        transform:curFrame().style.transform,ready:curFrame()._readerReady,scroll:curFrame().contentWindow.scrollY,label:pageEl.textContent,
        cache:window.__textCacheStats(),frames:frames.map(f=>({href:f.dataset.href,ready:f._readerReady,failed:f._loadFailed||null}))});
      return {baseline,state:b.state(),counts:wordCounts,pages:sourcePages,spine,ua:navigator.userAgent};
    })()''');save('baseline',data)
    (HERE/'memory-before.txt').write_bytes(adb('shell','dumpsys','meminfo','com.bookshelf.reader.parity'))
elif mode=='readybaseline':
    (HERE/'baseline-startup.json').write_bytes((HERE/'baseline.json').read_bytes())
    save('baseline',js('''(async()=>{const b=window.__astraBench,t=performance.now();while((typeof current==='undefined'||current<0||activeNavigation||!curFrame()._readerReady)&&performance.now()-t<10000)await new Promise(r=>setTimeout(r,20));if(current<0||activeNavigation)throw Error('Initial readiness failed');Object.assign(b.baseline,{current,href:spine[current],x:curFrame().contentWindow.scrollX,y:curFrame().contentWindow.scrollY});return {baseline:b.baseline,state:b.state(),counts:wordCounts,pages:sourcePages,spine,ua:navigator.userAgent}})()'''))
elif mode=='nav':
    results=[]
    # Physical Android touch injection through adb, alternating chapter directions.
    for i in range(6):
        direction=1 if i%2==0 else -1
        before=js("(()=>{const b=window.__astraBench;b.phase='physical-swipe-"+str(i)+"';b.started=performance.now();b.from=current;b.first=null;b.samples=[];const watch=()=>{b.samples.push({t:performance.now()-b.started,ch:current,nav:activeNavigation?.phase||null});if(current!==b.from&&!activeNavigation){b.first=performance.now()-b.started;}else if(performance.now()-b.started<6500)b.watch=requestAnimationFrame(watch);};b.watch=requestAnimationFrame(watch);return b.state()})()")
        adb('shell','input','swipe',str(590 if direction==1 else 130),'850',str(130 if direction==1 else 590),'850','260')
        after=js('''(async()=>{const b=window.__astraBench,t=performance.now();while((current===b.from||activeNavigation)&&performance.now()-t<6500)await new Promise(r=>setTimeout(r,30));await new Promise(r=>setTimeout(r,150));return {state:b.state(),completionMs:b.first,samples:b.samples}})()''')
        results.append({'direction':direction,'before':before,'after':after,'pass':after['state']['current']==before['current']+direction and after['state']['nav'] is None and after['state']['live']==1})
        save('navigation-partial',results)
        time.sleep(.5)
    save('navigation',results)
elif mode=='jumps':
    save('direct-jumps',js('''(async()=>{const b=window.__astraBench,out=[];for(const target of [5,Math.min(45,spine.length-2),b.baseline.current]){b.phase='unprepared-jump-'+target;const warm=!!frameForChapter(target),t=performance.now();loadChapter(target);while((current!==target||activeNavigation)&&performance.now()-t<6500)await new Promise(r=>setTimeout(r,10));out.push({target,warm,ms:performance.now()-t,state:b.state(),pass:current===target&&!activeNavigation});await new Promise(r=>setTimeout(r,500));}return out})()'''))
elif mode=='search':
    save('search',js('''(async()=>{const b=window.__astraBench,out=[];for(const q of ['astra_no_such_phrase_937261',BOOK.includes('harry')?'wand':'Mysore',BOOK.includes('harry')?'wand':'Mysore','the']){b.phase='search-'+q;const warm=window.__textCacheStats(),t=performance.now();searchInput.value=q;await runSearch();out.push({q,ms:performance.now()-t,beforeCache:warm,afterCache:window.__textCacheStats(),label:searchCount.textContent,rows:searchResults.querySelectorAll('.sr').length});await new Promise(r=>setTimeout(r,100));}b.phase='search-cancellation';searchInput.value='the';const t=performance.now();let cancelledAt=null;const job=runSearch();const timer=setTimeout(()=>{cancelledAt=performance.now()-t;cancelSearch()},20);await job;clearTimeout(timer);out.push({cancellation:{ms:performance.now()-t,cancelledAt}});return out})()'''))
elif mode=='chapters':
    save('chapter-processing',js('''(async()=>{const out=[],b=window.__astraBench;b.phase='chapter-processing';for(let i=0;i<spine.length;i++){const href=spine[i],t=performance.now();const r=await fetch(ROOT+href),raw=await r.text(),f=performance.now();const doc=parseDocument(raw,getManifestMediaType(href)||'application/xhtml+xml'),p=performance.now();const nodes=doc.body?ReadingLayout.textNodes(doc):[],w=performance.now();out.push({i,href,status:r.status,rawChars:raw.length,textChars:nodes.reduce((a,n)=>a+n.textContent.length,0),nodes:nodes.length,fetchMs:f-t,parseMs:p-f,walkMs:w-p});await new Promise(r=>setTimeout(r,40))}return out})()'''))
elif mode=='widgets':
    save('widgets',js('''(async()=>{const b=window.__astraBench;b.phase='widget-playback';const t=performance.now();loadChapter(12);while((current!==12||activeNavigation)&&performance.now()-t<6500)await new Promise(r=>setTimeout(r,20));const doc=curFrame().contentDocument,h=doc.querySelector('.hp-widget');if(!h)return {chapter:current,found:false};h.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,1500));const snap=()=>{const out=[];for(const f of frames){for(const holder of f.contentDocument?.querySelectorAll('.hp-widget')||[]){for(const sub of holder.querySelectorAll('iframe')){for(const v of sub.contentDocument?.querySelectorAll('video')||[])out.push({chapter:f.dataset.href,live:f===curFrame(),paused:v.paused,time:v.currentTime,ready:v.readyState,width:v.videoWidth,height:v.videoHeight,muted:v.muted})}}}return out};const first=snap();await new Promise(r=>setTimeout(r,1000));return {chapter:current,found:true,rect:h.getBoundingClientRect().toJSON(),viewport:[curFrame().contentWindow.innerWidth,curFrame().contentWindow.innerHeight],first,second:snap()}})()'''))
    (HERE/'widget-screen.png').write_bytes(adb('exec-out','screencap','-p'))
elif mode=='widget-stability':
    save('widget-stability',js('''(async()=>{const b=window.__astraBench;b.phase='widget-stability';const h=curFrame().contentDocument.querySelector('.hp-widget'),f=h.querySelector('iframe'),d=f.contentDocument,w=f.contentWindow;
      const startErrors=b.errors.length,t=performance.now();let replacements=0,resizes=0,added=0,removed=0,prev=d.querySelector('video');const samples=[];
      const onresize=()=>resizes++;w.addEventListener('resize',onresize);
      const mo=new MutationObserver(es=>{for(const e of es){added+=e.addedNodes.length;removed+=e.removedNodes.length}});mo.observe(d.body,{childList:true,subtree:true});
      try{for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,100));const v=d.querySelector('video');if(v!==prev)replacements++;prev=v;samples.push({ms:performance.now()-t,paused:v?.paused,time:v?.currentTime,ready:v?.readyState,muted:v?.muted,holder:[h.clientWidth,h.clientHeight],iframe:[f.clientWidth,f.clientHeight]})}}finally{mo.disconnect();w.removeEventListener('resize',onresize)}
      return {elapsedMs:performance.now()-t,replacements,resizes,added,removed,resizeErrors:b.errors.length-startErrors,scripts:[...d.scripts].map(s=>s.src||'[inline]'),samples}})()'''))
elif mode=='reopened':
    baseline=json.loads((HERE/'baseline.json').read_text())['baseline']
    actual=js('''(async()=>{const t=performance.now();while((typeof current==='undefined'||current<0||activeNavigation||!curFrame()._readerReady)&&performance.now()-t<10000)await new Promise(r=>setTimeout(r,20));await new Promise(r=>setTimeout(r,100));return {book:BOOK,chapter:current,x:curFrame().contentWindow.scrollX,y:curFrame().contentWindow.scrollY,ready:curFrame()._readerReady,nav:activeNavigation?.phase||null,label:pageEl.textContent}})()''')
    save('normal-reopen',{'actual':actual,'expected':{k:baseline.get(k) for k in ['book','current','x','y']},'pass':actual['book']==baseline['book'] and actual['chapter']==baseline['current'] and abs(actual['y']-baseline['y'])<2 and actual['nav'] is None})
elif mode=='missing':
    save('missing-estimates',js('''(async()=>{const out=[];for(let i=0;i<spine.length;i++){if(sourcePages?.[i]!=null)continue;const t=performance.now();try{const r=await fetch(ROOT+spine[i]);const txt=await r.text();out.push({chapter:i,href:spine[i],status:r.status,type:r.headers.get('content-type'),chars:txt.length,estimated:Math.max(1,Math.ceil(txt.replace(/<[^>]*>/g,'').length/1800)),ms:performance.now()-t})}catch(e){out.push({chapter:i,error:String(e)})}}return out})()'''))
elif mode=='restore':
    data=js('''(async()=>{const b=window.__astraBench;if(!b)throw Error('No baseline');b.phase='restoration';cancelSearch();const s=b.baseline;if(BOOK!==s.book)throw Error('Book changed externally');const t=performance.now();if(current!==s.current)loadChapter(s.current);while((current!==s.current||activeNavigation)&&performance.now()-t<6500)await new Promise(r=>setTimeout(r,20));if(current!==s.current||activeNavigation)throw Error('Restore navigation failed');curFrame().contentWindow.scrollTo(s.x,s.y);await new Promise(r=>setTimeout(r,900));syncReadingProgress();if(settleTimer){clearTimeout(settleTimer);settleTimer=null;}const prefix='hp:'+BOOK+':';for(const k of Object.keys(localStorage))if(k.startsWith(prefix)&&!(k in s.storage))localStorage.removeItem(k);for(const [k,v]of Object.entries(s.storage))localStorage.setItem(k,v);loadWordCache();updateGlobalProgress();document.body.classList.toggle('tb-hidden',s.hidden);try{NATIVE?.setChromeVisible(!s.hidden)}catch(_){}b.observer.disconnect();cancelAnimationFrame(b.raf);cancelAnimationFrame(b.watch);window.removeEventListener('error',b.error);window.removeEventListener('unhandledrejection',b.error);const stored=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>[k,localStorage.getItem(k)]));return {final:b.state(),baselinePosition:{chapter:s.current,x:s.x,y:s.y},positionRestored:current===s.current&&Math.abs(curFrame().contentWindow.scrollY-s.y)<2,storageRestored:Object.keys(stored).length===Object.keys(s.storage).length&&Object.entries(s.storage).every(([k,v])=>stored[k]===v),longtasks:b.tasks,frameGaps:b.gaps,errors:b.errors}})()''');save('restoration-and-performance',data)
    (HERE/'memory-after.txt').write_bytes(adb('shell','dumpsys','meminfo','com.bookshelf.reader.parity'))
    (HERE/'final-screen.png').write_bytes(adb('exec-out','screencap','-p'))
else:raise SystemExit('Unknown mode')
