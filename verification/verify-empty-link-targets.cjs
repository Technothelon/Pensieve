#!/usr/bin/env node
// Real clicks on malformed EPUB anchors, including a fetched footnote body.
const fs=require('fs'),path=require('path'),http=require('http');
const {execFileSync}=require('child_process');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..');
const prior=process.env.SOL_READER_REF?execFileSync('git',['show',`${process.env.SOL_READER_REF}:HP-Library/reader.js`],{cwd:root}):null;
const out=path.join(root,'verification/sol-validation/link-flicker-2026-10-16',prior?'browser-before':'browser-after');
fs.mkdirSync(out,{recursive:true});
const results=[];
function check(ok,label,evidence){results.push({passed:!!ok,label,evidence});console.log(`[${ok?'PASS':'FAIL'}] ${label}${ok?'':': '+JSON.stringify(evidence)}`);}
const chapter=i=>`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Empty target ${i}</title></head><body><h1>Empty target ${i}</h1>
${Array.from({length:5},(_,n)=>`<p>Introduction ${n}. ${'Original prose makes this a genuinely scrolled chapter. '.repeat(5)}</p>`).join('')}
<p><a id="https-empty" href="">https://example.com/?empty=chapter</a></p>
<p><a id="http-empty" href="  ">http://example.com/empty</a></p>
<p><a id="mail-empty" href="">mailto:reader-test@example.com</a></p>
<p><a id="nested-empty" href=""><span>https://example.com/</span><em>?nested=1</em></a></p>
<p><a id="existing" href="https://example.com/actual">https://example.com/visible-label</a></p>
<p><a id="relative" href="chapter1.xhtml">https://example.com/visible-label</a></p>
<p><a id="ordinary-empty" href="">Next chapter</a></p>
<p><a id="prose-empty" href="">Visit https://example.com/ for details</a></p>
<p><a id="script-empty" href="">javascript:alert(1)</a></p>
<p><a id="ftp-empty" href="">ftp://example.com/file</a></p>
<p><a id="invalid-empty" href="">https://</a></p>
<p><a id="noteref" href="chapter1.xhtml#note" epub:type="noteref">Fetched footnote</a></p>
<aside id="note" epub:type="footnote"><p>Remote footnote: <a id="note-empty" href="">https://example.com/?empty=footnote</a></p></aside>
${Array.from({length:10},(_,n)=>`<p>Closing ${n}. ${'More original prose to preserve a nonzero scroll location. '.repeat(5)}</p>`).join('')}
</body></html>`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/__empty_links/book/')){
  const name=url.pathname.slice('/__empty_links/book/'.length);
  res.setHeader('Content-Type',name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
  if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
  if(name==='package.opf')return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Empty targets fixture</dc:title></metadata><manifest><item id="a" href="chapter0.xhtml" media-type="application/xhtml+xml"/><item id="b" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>');
  const match=name.match(/^chapter([01])\.xhtml$/);if(match)return res.end(chapter(+match[1]));
  res.writeHead(404);return res.end();
 }
 const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'}[path.extname(file)]||'application/octet-stream');
 if(prior&&path.basename(file)==='reader.js')return res.end(prior);
 fs.createReadStream(file).pipe(res);
});
async function ready(page,ch=0){await page.waitForFunction(ch=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&current===ch,ch);await page.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));}
async function mark(page){return page.evaluate(()=>{const d=curFrame().contentDocument;d.__emptyLinkProbe=true;return {url:d.URL,x:d.defaultView.scrollX,y:d.defaultView.scrollY};});}
async function state(page){return page.evaluate(()=>{const d=curFrame().contentDocument;return {same:!!d?.__emptyLinkProbe,url:d?.URL,x:d?.defaultView.scrollX,y:d?.defaultView.scrollY,calls:window.__emptyOpens};});}
async function footnoteChecks(browser,url,shell){
 // Keep earlier malformed-link reloads out of the fetched-footnote lifecycle.
 const page=await browser.newPage({viewport:{width:412,height:732}});
 try{
  await page.addInitScript(()=>{if(window===top){window.__emptyOpens=[];window.open=(url,target)=>{__emptyOpens.push({url,target});return null;};}});
  await page.goto(url+'&case=footnote');await ready(page);
  await page.frameLocator('iframe.live').locator('#noteref').click();await page.locator('#footnote-overlay').waitFor({state:'visible'});
  const note=page.locator('#footnote-body #note-empty');
  const href=await note.getAttribute('href');
  check(href==='https://example.com/?empty=footnote',`${shell}: fetched footnote repairs its empty URL destination`,{href});
  const before=await mark(page);await note.click();const after=await state(page);
  check(after.same&&after.url===before.url&&after.y===before.y&&before.y>0,`${shell}: fetched footnote tap preserves document and position`,{before,after});
  check(after.calls.length===1&&after.calls[0].url==='https://example.com/?empty=footnote'&&after.calls[0].target==='_blank',`${shell}: fetched footnote opens the displayed URL once`,after.calls);
  await page.frameLocator('iframe.live').locator('#relative').click();await ready(page,1);
  check(await page.evaluate(()=>current===1&&curFrame().contentDocument.URL.endsWith('/chapter1.xhtml')),`${shell}: existing relative chapter links remain internal`);
 }finally{await page.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{
  for(const shell of ['HP-Library','original-theme']){
   const page=await browser.newPage({viewport:{width:412,height:732}});
   await page.addInitScript(()=>{if(window===top){window.__emptyOpens=[];window.open=(url,target)=>{__emptyOpens.push({url,target});return null;};}});
   const url=`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__empty_links/`;
   try{
    for(const [id,expected] of [['https-empty','https://example.com/?empty=chapter'],['http-empty','http://example.com/empty'],['mail-empty','mailto:reader-test@example.com'],['nested-empty','https://example.com/?nested=1']]){
     await page.goto(url+'&case='+id);await ready(page);
     const link=page.frameLocator('iframe.live').locator('#'+id);await link.scrollIntoViewIfNeeded();
     const href=await link.getAttribute('href');
     check(href===expected,`${shell}/${id}: empty destination uses the whole visible URL`,{href,expected});
     const before=await mark(page);await link.click();await page.waitForTimeout(150);const after=await state(page);
     check(after.same&&after.url===before.url&&after.x===before.x&&after.y===before.y&&before.y>0,`${shell}/${id}: tap preserves the same document and scrolled position`,{before,after});
     check(after.calls.length===1&&after.calls[0].url===expected&&after.calls[0].target==='_blank',`${shell}/${id}: tap opens the displayed URL exactly once`,after.calls);
    }
    await page.goto(url+'&case=existing');await ready(page);
    const existing=page.frameLocator('iframe.live').locator('#existing');
    check(await existing.getAttribute('href')==='https://example.com/actual',`${shell}: an existing destination takes priority over its URL label`);
    await existing.click();const calls=await page.evaluate(()=>__emptyOpens);
    check(calls.length===1&&calls[0].url==='https://example.com/actual',`${shell}: existing valid link still opens its original destination`,calls);
    const untouched=await page.evaluate(()=>['ordinary-empty','prose-empty','script-empty','ftp-empty','invalid-empty'].map(id=>({id,href:curFrame().contentDocument.getElementById(id).getAttribute('href')})));
    check(untouched.every(a=>a.href===''),`${shell}: ordinary labels, prose, unsupported schemes and invalid URLs are not guessed`,untouched);
    await footnoteChecks(browser,url,shell);
   }catch(e){check(false,`${shell}: malformed-link workflow completes`,String(e));}
   finally{await page.close();}
  }
 }finally{await browser.close();server.close();}
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
 const failed=results.filter(x=>!x.passed).length;console.log(`${results.length-failed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
