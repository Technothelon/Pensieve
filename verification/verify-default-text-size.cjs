#!/usr/bin/env node
// Runs the real reader against a mock BookshelfNative and checks that the app's
// default text size applies to books with no saved size, and that a book's own
// size, once chosen, wins and survives later changes to the default.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..'),out=path.join(root,process.env.TEXT_SIZE_OUT||'verification/sol-validation/default-text-size-2026-11-27/browser');
const fixture=path.join(out,'books/size-fixture');fs.mkdirSync(path.join(fixture,'META-INF'),{recursive:true});
fs.writeFileSync(path.join(fixture,'META-INF/container.xml'),'<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>');
fs.writeFileSync(path.join(fixture,'content.opf'),'<package xmlns="http://www.idpf.org/2007/opf"><metadata><title>Size fixture</title><language>en</language></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>');
fs.writeFileSync(path.join(fixture,'chapter.xhtml'),'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head><body><h1>Size fixture</h1>'+Array.from({length:40},(_,i)=>`<p>Paragraph ${i}. `+'A paragraph with enough text to fill the reading viewport and continue through several pages. '.repeat(6)+'</p>').join('')+'</body></html>');
const mime={'.html':'text/html','.xhtml':'application/xhtml+xml','.js':'text/javascript','.css':'text/css','.xml':'application/xml','.opf':'application/xml'};
// TEXT_SIZE_READER=<file> serves that reader.js instead (to run against the engine before this change).
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));const swap=process.env.TEXT_SIZE_READER&&/\/(HP-Library|original-theme)\/reader\.js$/.test(file);if(swap)file=path.resolve(process.env.TEXT_SIZE_READER);else if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
const results=[];
if(process.env.TEXT_SIZE_READER&&!fs.existsSync(process.env.TEXT_SIZE_READER))throw new Error('no reader at '+process.env.TEXT_SIZE_READER);
function check(ok,label,state){results.push({passed:!!ok,label,state});console.log(`[${ok?'PASS':'FAIL'}] ${label}${ok?'':': '+JSON.stringify(state)}`);}
async function ready(page){await page.waitForFunction(()=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation);await page.evaluate(()=>Promise.all([document.fonts.ready,ReadingLayout.ready(curFrame().contentDocument)]));}
function measure(){refreshSettingsUi();const doc=curFrame().contentDocument,w=curFrame().contentWindow;return {scale:fontScale,px:parseFloat(w.getComputedStyle(doc.documentElement).fontSize),pct:document.getElementById('font-pct').textContent,minus:document.getElementById('btn-font-minus').disabled,plus:document.getElementById('btn-font-plus').disabled,stored:localStorage.getItem(K('font-scale')),calls:window.__sizeCalls,margin:marginPercent,columns:!!doc.getElementById('reader-columns')};}
const near=(a,b)=>Math.abs(a-b)<0.01;
// Press a Text size button and let the reflow finish; a wrong size is left for the checks to report.
async function press(page,which,expect){await page.evaluate(w=>document.getElementById('btn-font-'+w).click(),which);await page.waitForFunction(e=>Math.abs(parseFloat(curFrame().contentWindow.getComputedStyle(curFrame().contentDocument.documentElement).fontSize)-16*e)<0.05,expect,{timeout:5000}).catch(()=>{});await ready(page);}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 const bookRoot='../'+path.relative(root,out).split(path.sep).join('/')+'/books/';
 try{
  const variants=[{folder:'HP-Library',chrome:'current'},{folder:'HP-Library',chrome:'original'},{folder:'original-theme',chrome:''}];
  const cases=[
   {label:'default 130%',value:1.3,expected:1.3},
   {label:'default 80% (lowest)',value:0.8,expected:0.8,minus:true},
   {label:'default 250% (highest)',value:2.5,expected:2.5,plus:true},
   {label:'default below range',value:0.5,expected:0.8,minus:true},
   {label:'default above range',value:9,expected:2.5,plus:true},
   {label:'default off a step',value:1.26,expected:1.3},
   {label:'default not a number',value:'abc',expected:1},
   {label:'native default throws',throws:true,expected:1},
   {label:'older app without the default',noDefault:true,expected:1},
   {label:'browser with no native',noNative:true,expected:1},
   {label:'saved 160% beats default 120%',value:1.2,saved:'1.6',expected:1.6},
   {label:'saved 100% beats default 150%',value:1.5,saved:'1',expected:1},
  ];
  for(const variant of variants)for(const mode of ['scroll','paged'])for(const c of cases){
   const context=await browser.newContext({viewport:{width:412,height:850},hasTouch:true});
   await context.addInitScript(({c,mode})=>{
    const key='hp:size-fixture:';localStorage.setItem(key+'flow',mode);
    if(c.saved!==undefined)localStorage.setItem(key+'font-scale',c.saved);
    window.__sizeCalls=0;
    if(c.noNative)return;
    const n={getDefaultMarginPercent(){return 7.5;}};
    if(!c.noDefault)n.getDefaultFontScale=function(){window.__sizeCalls++;if(c.throws)throw new Error('bridge gone');const t=localStorage.getItem('test-default');return t===null?(typeof c.value==='number'?c.value:Number(c.value)):Number(t);};
    window.BookshelfNative=n;
   },{c,mode});
   const page=await context.newPage(),url=`http://127.0.0.1:${server.address().port}/${variant.folder}/reader.html?book=size-fixture&root=${bookRoot}&chrome=${variant.chrome}`;
   await page.goto(url);await ready(page);
   const label=`${variant.folder}/${variant.chrome||'classic'} ${mode} ${c.label}`,state=await page.evaluate(measure);
   const calls=c.noNative||c.noDefault?0:1;
   check(near(state.scale,c.expected)&&near(state.px,16*c.expected)&&state.pct===Math.round(c.expected*100)+'%'&&state.columns===(mode==='paged'),label+' opens at '+Math.round(c.expected*100)+'%',state);
   check(state.stored===(c.saved??null)&&state.calls===calls,label+(c.saved===undefined?' reads the default once and saves nothing for the book':' reads the default once and leaves the saved size alone'),state);
   check(state.minus===!!c.minus&&state.plus===!!c.plus,label+' enables the right Text size buttons',state);
   if(!c.noNative)check(state.margin===7.5,label+' still applies the default margin',state);
   if(c.label==='default 130%'){
    await page.evaluate(()=>localStorage.setItem('test-default','1.1'));await page.reload();await ready(page);
    let s=await page.evaluate(measure);check(near(s.scale,1.1)&&near(s.px,17.6)&&s.stored===null,label+' follows a changed default on reopening',s);
    await press(page,'minus',1.0);
    s=await page.evaluate(measure);check(near(s.scale,1)&&s.stored==='1'&&s.pct==='100%',label+' − steps down from the default and saves the book size',s);
    await press(page,'plus',1.1);await press(page,'plus',1.2);
    s=await page.evaluate(measure);check(near(s.scale,1.2)&&s.stored==='1.2'&&s.pct==='120%',label+' + steps up and saves the book size',s);
    await page.evaluate(()=>localStorage.setItem('test-default','0.9'));await page.reload();await ready(page);
    s=await page.evaluate(measure);check(near(s.scale,1.2)&&near(s.px,19.2)&&s.stored==='1.2'&&s.calls===1,label+' keeps the book size after the default changes',s);
    await page.evaluate(()=>localStorage.setItem('test-default','2'));await page.reload();await ready(page);
    s=await page.evaluate(measure);check(near(s.scale,1.2)&&s.stored==='1.2'&&s.pct==='120%',label+' keeps the book size when the default rises past it',s);
   }
   await context.close();
  }
 }finally{await browser.close();server.close();fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}
 const failed=results.filter(r=>!r.passed);console.log(`${results.length-failed.length} passed, ${failed.length} failed`);if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
