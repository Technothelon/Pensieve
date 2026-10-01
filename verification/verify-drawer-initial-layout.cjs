#!/usr/bin/env node
// Cold first opening, repeat opening and dirty-list opening are measured
// separately. Uses actual reader HTML/CSS/JS, browser hit testing and keyboard.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'verification/sol-validation/drawer-initial-layout');
fs.mkdirSync(out,{recursive:true});
const phase=process.env.DRAWER_LAYOUT_PHASE==='before'?'before':'after';
const samples=3;
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  const mime={'.html':'text/html','.xhtml':'application/xhtml+xml','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.otf':'font/otf'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;
const results=[],measurements=[];
function check(ok,label,state){results.push({label,passed:!!ok,state});if(ok){passed++;console.log(`[PASS] ${label}`);}else{failed++;console.error(`[FAIL] ${label}: ${JSON.stringify(state)}`);}}
function state(){
  const d=document.getElementById('toc'),s=getComputedStyle(d),r=d.getBoundingClientRect(),track=document.getElementById('drawer-track').getBoundingClientRect();
  const first=document.querySelector('#toc-list a')?.getBoundingClientRect();
  return {hidden:d.hidden,inert:d.inert,ariaHidden:d.getAttribute('aria-hidden'),open:d.classList.contains('open'),display:s.display,visibility:s.visibility,pointerEvents:s.pointerEvents,
    width:r.width,height:r.height,trackWidth:track.width,trackHeight:track.height,firstRowHeight:first?.height||0,
    noteCount:document.querySelectorAll('#notes-list li[data-hn-id]').length,bookmarkCount:document.querySelectorAll('#bm-list .bm-del').length,
    notesScroll:document.getElementById('notes-list').scrollHeight,notesHeight:document.getElementById('notes-list').clientHeight,scrimHidden:document.getElementById('scrim').hidden,
    drawerFocused:d.contains(document.activeElement)};
}
function seed(count){
  const notes=Array.from({length:count},(_,i)=>({id:`note-${i}`,ch:10,start:i*20,end:i*20+10,text:`Selected passage ${i}`,note:`Note ${i}: `+'A dynamically populated highlight entry. '.repeat(5),color:'hl-y'}));
  const marks=Array.from({length:Math.floor(count/2)},(_,i)=>({ch:10,y:i*100,t:`Bookmark ${i}`}));
  localStorage.setItem('hp:maleficent:highlights',JSON.stringify(notes));
  localStorage.setItem('hp:maleficent:bookmarks',JSON.stringify(marks));
  localStorage.setItem('hp:maleficent:flow','scroll');
}
async function frames(page){await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function metrics(cdp){return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));}
async function measureOpen(page,cdp,tab){
  const before=await metrics(cdp);
  const syncMs=await page.evaluate(tab=>{window.__drawerOpenStart=performance.now();openDrawer(tab);return performance.now()-window.__drawerOpenStart;},tab);
  await frames(page);
  const frameMs=await page.evaluate(()=>performance.now()-window.__drawerOpenStart),after=await metrics(cdp);
  return {syncMs,twoFramesMs:frameMs,layoutCount:after.LayoutCount-before.LayoutCount,layoutMs:1000*(after.LayoutDuration-before.LayoutDuration),styleCount:after.RecalcStyleCount-before.RecalcStyleCount,styleMs:1000*(after.RecalcStyleDuration-before.RecalcStyleDuration)};
}
async function closedAccess(page,label){
  await page.evaluate(()=>{
    const d=document.getElementById('toc');
    if(!document.getElementById('focus-before')){
      for(const [id,before] of [['focus-before',true],['focus-after',false]]){
        const b=document.createElement('button');b.id=id;b.textContent=id;
        b.style.cssText='position:fixed;width:1px;height:1px;opacity:0;left:0;top:0;';
        if(before)d.before(b);else d.after(b);
      }
      window.__closedDrawerClicks=0;
      d.addEventListener('click',()=>__closedDrawerClicks++);
    }
    document.getElementById('focus-before').focus();
  });
  await page.keyboard.press('Tab');
  check(await page.evaluate(()=>document.activeElement.id==='focus-after'),`${label}: Tab skips all closed drawer controls`);
  await page.keyboard.press('Shift+Tab');
  check(await page.evaluate(()=>document.activeElement.id==='focus-before'),`${label}: reverse Tab skips closed controls`);
  const focus=await page.evaluate(()=>{
    const d=document.getElementById('toc'),controls=[...d.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')];
    const accepted=[];
    for(const c of controls){c.focus();if(d.contains(document.activeElement))accepted.push(c.id||c.textContent.trim());}
    return {count:controls.length,accepted};
  });
  check(focus.count>=4&&focus.accepted.length===0,`${label}: closed controls reject programmatic keyboard focus`,focus);
  const points=await page.evaluate(()=>{
    const controls=[document.getElementById('toc-close'),document.querySelector('#drawer-tabs button'),document.querySelector('#toc-list a')].filter(Boolean);
    return controls.map(c=>{const r=c.getBoundingClientRect(),x=r.width?r.x+r.width/2:innerWidth-24,y=r.height?r.y+r.height/2:24;const hit=document.elementFromPoint(x,y);return {x,y,hitsDrawer:!!hit&&document.getElementById('toc').contains(hit)};});
  });
  check(points.length>=2&&points.every(p=>!p.hitsDrawer),`${label}: closed control rectangles do not intercept hit testing`,points);
  // A genuine browser tap at the would-be close control; observe bubbling.
  await page.touchscreen.tap(points[0].x,points[0].y);
  check(await page.evaluate(()=>__closedDrawerClicks===0&&!document.getElementById('toc').classList.contains('open')),`${label}: real tap cannot activate a closed drawer control`);
  await page.evaluate(()=>{if(typeof closeSettingsUi==='function')closeSettingsUi();});
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try{
    for(const theme of ['HP-Library','original-theme']){
      const url=`http://127.0.0.1:${server.address().port}/${theme}/reader.html?book=maleficent&root=../verification/books/`;
      const staticPage=await browser.newPage({javaScriptEnabled:false,viewport:{width:400,height:800},hasTouch:true});
      await staticPage.goto(url);
      const initial=await staticPage.evaluate(state);
      check(!initial.hidden&&initial.display==='flex'&&initial.visibility==='hidden'&&initial.width>0&&initial.trackHeight>0,`${theme}: initial HTML/CSS lays out the closed drawer before JavaScript`,initial);
      check(initial.inert&&initial.ariaHidden==='true'&&initial.scrimHidden,`${theme}: initial markup disables closed interaction and accessibility`,initial);
      await staticPage.close();
      for(const width of [400,900])for(const count of [0,100])for(let sample=0;sample<samples;sample++){
        const page=await browser.newPage({viewport:{width,height:800},hasTouch:true}),errors=[];
        page.on('pageerror',e=>errors.push(String(e)));
        await page.addInitScript(seed,count);
        await page.goto(url);
        await page.waitForFunction(()=>current===0&&curFrame()?._readerReady&&!activeNavigation&&frames.filter(f=>f._readerReady).length>=2);
        await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(frames.filter(f=>f._readerReady).map(f=>ReadingLayout.ready(f.contentDocument)));});
        await frames(page);
        const label=`${theme}/${width}px/${count} notes/sample-${sample+1}`;
        const closed=await page.evaluate(state);
        check(!closed.hidden&&closed.display==='flex'&&closed.visibility==='hidden'&&closed.width>0&&closed.trackWidth>0&&closed.trackHeight>0,`${label}: cold closed drawer has real layout`,closed);
        check(closed.firstRowHeight>=46&&closed.bookmarkCount===count/2,`${label}: startup Contents/bookmarks are laid out before first opening`,closed);
        if(sample===0)await closedAccess(page,`${label}/initial`);
        const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
        const first=await measureOpen(page,cdp,'contents');
        let open=await page.evaluate(state);
        check(open.open&&!open.inert&&open.ariaHidden==='false'&&open.visibility==='visible'&&open.noteCount===count,`${label}: first opening enables controls and renders initial notes`,open);
        if(sample===0){
          await page.evaluate(()=>document.getElementById('focus-before').focus());await page.keyboard.press('Tab');
          check(await page.evaluate(()=>document.activeElement.id==='toc-close'),`${label}: open drawer controls are keyboard reachable`);
        }
        await page.evaluate(()=>closeDrawer());await frames(page);
        const repeat=await measureOpen(page,cdp,'contents');
        open=await page.evaluate(state);
        check(open.open&&Math.abs(open.width-closed.width)<1&&open.trackHeight>0,`${label}: repeat opening retains drawer geometry`,open);
        await page.evaluate(()=>{
          closeDrawer();
          for(let i=0;i<80;i++)highlights.push({id:`new-${i}`,ch:10,start:0,end:10,text:'New highlight',note:'New note '+i,color:'hl-g'});
          for(let i=0;i<40;i++)bookmarks.push({ch:10,y:i*100,t:'New bookmark '+i});
          drawerDirty.notes=true;drawerDirty.bookmarks=true;
        });await frames(page);
        const dirty=await measureOpen(page,cdp,'notes');
        open=await page.evaluate(state);
        check(open.noteCount===count+80&&open.bookmarkCount===count/2+40&&open.notesScroll>open.notesHeight,`${label}: dirty lists render new entries with scrollable geometry`,open);
        check(dirty.layoutCount>0&&dirty.layoutMs>0,`${label}: dynamic list population still incurs measured layout`,dirty);
        if(sample===0){
          await page.evaluate(()=>document.getElementById('toc-close').focus());
          await page.keyboard.press('Escape');await frames(page);
          const afterClose=await page.evaluate(state);
          check(!afterClose.open&&!afterClose.hidden&&afterClose.inert&&afterClose.ariaHidden==='true'&&!afterClose.drawerFocused&&afterClose.visibility==='hidden',`${label}: Escape removes access/focus while keeping layout`,afterClose);
          await closedAccess(page,`${label}/after dynamic lists`);
        }else await page.evaluate(()=>closeDrawer());
        check(errors.length===0,`${label}: no reader runtime errors`,errors);
        measurements.push({theme,width,initialNotes:count,sample:sample+1,closed,first,repeat,dirty});
        await cdp.detach();await page.close();
      }
    }
    const median=values=>{const v=[...values].sort((a,b)=>a-b);return v[Math.floor(v.length/2)];};
    const summary=[];
    for(const theme of ['HP-Library','original-theme'])for(const width of [400,900])for(const count of [0,100]){
      const rows=measurements.filter(m=>m.theme===theme&&m.width===width&&m.initialNotes===count),row={theme,width,initialNotes:count};
      for(const kind of ['first','repeat','dirty'])row[kind]=Object.fromEntries(['syncMs','twoFramesMs','layoutCount','layoutMs','styleMs'].map(k=>[k,median(rows.map(r=>r[kind][k]))]));
      summary.push(row);
    }
    fs.writeFileSync(path.join(out,`results-${phase}.json`),JSON.stringify({phase,passed,failed,samplesPerCase:samples,results,measurements,summary},null,2));
    console.log(`Drawer initial layout: ${passed} passed, ${failed} failed`);console.log(JSON.stringify(summary));
    process.exitCode=failed?1:0;
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
