#!/usr/bin/env node
// Executes the actual reader and measures live scroll/paged chapter layout.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..'),out=path.join(root,'verification/sol-validation/library-settings-2026-10-02');
const fixture=path.join(out,'books/margin-fixture');fs.mkdirSync(path.join(fixture,'META-INF'),{recursive:true});
fs.writeFileSync(path.join(fixture,'META-INF/container.xml'),'<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>');
fs.writeFileSync(path.join(fixture,'content.opf'),'<package xmlns="http://www.idpf.org/2007/opf"><metadata><title>Margin fixture</title><language>en</language></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>');
fs.writeFileSync(path.join(fixture,'chapter.xhtml'),'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head><body><h1>Margin fixture</h1>'+Array.from({length:50},(_,i)=>`<p>Paragraph ${i}. `+'A paragraph with enough text to fill the reading viewport and continue through several pages. '.repeat(8)+'</p>').join('')+'</body></html>');
const mime={'.html':'text/html','.xhtml':'application/xhtml+xml','.js':'text/javascript','.css':'text/css','.xml':'application/xml','.opf':'application/xml'};
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(process.env.SETTINGS_PHASE==='before'&&/\/(HP-Library|original-theme)\/reader\.(html|js)$/.test(file))file=path.join(out,'before',path.relative(root,file));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
const phase=process.env.SETTINGS_PHASE==='before'?'before':'after';
const results=[];
function check(ok,label,state){results.push({passed:!!ok,label,state});console.log(`[${ok?'PASS':'FAIL'}] ${label}${ok?'':': '+JSON.stringify(state)}`);}
async function ready(page){await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);await page.evaluate(()=>Promise.all([document.fonts.ready,ReadingLayout.ready(curFrame().contentDocument)]));}
function measure(){const doc=curFrame().contentDocument,w=curFrame().contentWindow,cs=w.getComputedStyle(doc.body);return {percent:marginPercent,width:w.innerWidth,left:parseFloat(cs.marginLeft),right:parseFloat(cs.marginRight),height:doc.scrollingElement.scrollHeight,columns:!!doc.getElementById('reader-columns'),stored:localStorage.getItem(K('margin')),unit:localStorage.getItem(K('margin-unit')),defaultCalls:window.__defaultCalls,theme,flow};}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{
  const variants=[{folder:'HP-Library',chrome:'current',bg:'rgb(28, 50, 84)',accent:'#2EE59D'},{folder:'HP-Library',chrome:'original',bg:'rgb(255, 255, 255)',accent:'#356451'},{folder:'original-theme',chrome:'',bg:'rgb(255, 255, 255)',accent:'#356451'}];
  for(const variant of variants)for(const mode of ['scroll','paged']){
   const cases=[{label:'default zero',value:0,expected:0},{label:'default 7.5',value:7.5,expected:7.5},{label:'saved 3',value:8,saved:'3',unit:'percent',expected:3},{label:'saved zero',value:8,saved:'0',unit:'percent',expected:0},{label:'legacy .6',value:8,saved:'0.6',expected:3},{label:'browser fallback',noNative:true,expected:5}];
   for(const c of cases){
    const context=await browser.newContext({viewport:{width:412,height:850},hasTouch:true});
    await context.addInitScript(({c,mode})=>{
     const key='hp:margin-fixture:';localStorage.setItem(key+'flow',mode);
     if(c.saved!==undefined)localStorage.setItem(key+'margin',c.saved);
     if(c.unit)localStorage.setItem(key+'margin-unit',c.unit);
     window.__defaultCalls=0;
     if(!c.noNative)window.BookshelfNative={getDefaultMarginPercent(){window.__defaultCalls++;return Number(localStorage.getItem('test-default')??c.value);}};
    },{c,mode});
    const page=await context.newPage(),url=`http://127.0.0.1:${server.address().port}/${variant.folder}/reader.html?book=margin-fixture&root=../verification/sol-validation/library-settings-2026-10-02/books/&chrome=${variant.chrome}`;
    await page.goto(url);await ready(page);
    const label=`${variant.folder}/${variant.chrome||'classic'} ${mode} ${c.label}`,state=await page.evaluate(measure);
    check(state.percent===c.expected&&Math.abs(state.left-state.width*c.expected/100)<1&&Math.abs(state.right-state.left)<1&&state.columns===(mode==='paged'),label+' renders the expected inset',state);
    check(state.stored===(c.saved??null)&&state.unit===(c.unit??null)&&state.defaultCalls===(c.noNative?0:1),label+' reads once and preserves book preferences',state);
    if(c.label==='default 7.5'){
     for(const themeName of ['day','sepia','night']){
      await page.evaluate(t=>{setTheme(t);showToolbar();},themeName);
      const colors=await page.evaluate(()=>({top:getComputedStyle(document.getElementById('topbar')).backgroundColor,bottom:getComputedStyle(document.getElementById('botbar')).backgroundColor,accent:getComputedStyle(document.documentElement).getPropertyValue('--chrome-accent').trim(),theme,margin:marginPercent,page:curFrame().contentWindow.getComputedStyle(curFrame().contentDocument.body).backgroundColor}));
      check(colors.top===variant.bg&&colors.bottom===variant.bg&&colors.accent.toLowerCase()===variant.accent.toLowerCase()&&colors.theme===themeName&&colors.margin===7.5,label+' retains chrome in '+themeName,colors);
     }
     await page.evaluate(()=>localStorage.setItem('test-default','2.5'));await page.reload();await ready(page);
     let changed=await page.evaluate(measure);check(changed.percent===2.5&&changed.stored===null&&Math.abs(changed.left-changed.width*.025)<1,label+' picks up changed global default on reopening',changed);
     await page.evaluate(()=>setMarginPercent(4));await page.waitForFunction(()=>Math.abs(parseFloat(curFrame().contentWindow.getComputedStyle(curFrame().contentDocument.body).marginLeft)-curFrame().contentWindow.innerWidth*.04)<1);
     await page.evaluate(()=>localStorage.setItem('test-default','9'));await page.reload();await ready(page);
     changed=await page.evaluate(measure);check(changed.percent===4&&changed.stored==='4'&&changed.unit==='percent'&&Math.abs(changed.left-changed.width*.04)<1,label+' keeps an explicit Appearance choice after default changes',changed);
    }
    await context.close();
   }
  }
 }finally{await browser.close();server.close();fs.writeFileSync(path.join(out,'browser-'+phase+'-results.json'),JSON.stringify(results,null,2));}
 const failed=results.filter(r=>!r.passed);console.log(`${results.length-failed.length} passed, ${failed.length} failed`);if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
