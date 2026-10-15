#!/usr/bin/env node
// Real reader link clicks in synthetic chapters and the actual footnote popup.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const prior = process.env.SOL_READER_REF
  ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const out = path.join(root, 'verification/sol-validation/local-only-2026-10-15', prior ? 'browser-before' : 'browser-after');
fs.mkdirSync(out, {recursive:true});
const results = [];
const check = (ok, label, evidence) => {
  results.push({passed:!!ok,label,evidence});
  console.log(`[${ok?'PASS':'FAIL'}] ${label}` + (ok?'':': '+JSON.stringify(evidence)));
};
let port;
const chapter = i => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Chapter ${i}</title></head><body>
<h1>Local-only fixture ${i}</h1><p>Original synthetic prose for checking reader navigation.</p>
<p><a id="external" href="http://localhost:${port}/external.html">External chapter link</a></p>
<p><a id="note-ref" epub:type="noteref" href="#note">Open a footnote</a></p>
<p><a id="internal" href="chapter1.xhtml">Continue to chapter one</a></p>
<aside id="note" epub:type="footnote"><p>Original footnote text. <a href="http://localhost:${port}/external.html">External footnote link</a></p></aside>
${Array.from({length:12},(_,n)=>`<p>Chapter ${i}, paragraph ${n}. ${'Original sample text for a local reading fixture. '.repeat(5)}</p>`).join('')}
</body></html>`;
const server = http.createServer((req,res)=>{
  const url = new URL(req.url, 'http://localhost');
  if(url.pathname==='/external.html') {
    res.setHeader('Content-Type','text/html');return res.end('<html><body>External origin fixture.</body></html>');
  }
  if(url.pathname.startsWith('/__local_only/book/')) {
    const name=url.pathname.slice('/__local_only/book/'.length);
    res.setHeader('Content-Type',name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
    if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if(name==='package.opf')return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Local-only link fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="chapter0.xhtml" media-type="application/xhtml+xml"/><item id="b" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>');
    if(name==='nav.xhtml')return res.end('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="chapter0.xhtml">Chapter zero</a><a href="chapter1.xhtml">Chapter one</a></nav></body></html>');
    const match=name.match(/^chapter([01])\.xhtml$/);
    if(match)return res.end(chapter(+match[1]));
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()) {res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'}[path.extname(file)]||'application/octet-stream');
  if(prior&&path.basename(file)==='reader.js')return res.end(prior);
  fs.createReadStream(file).pipe(res);
});
async function ready(page, chapter=0) {
  await page.waitForFunction(ch=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&current===ch,chapter);
  await page.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));
}
async function frameState(page) {
  return page.evaluate(()=>{
    const result={chapter:current,readable:false,url:null,hint:document.getElementById('pull-hint').textContent,hintVisible:!document.getElementById('pull-hint').hidden};
    try {const d=curFrame().contentDocument;result.readable=!!d?.body;result.url=d?.URL||null;result.text=d?.body?.textContent?.slice(0,100);}catch(e){result.error=String(e);}
    return result;
  });
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));port=server.address().port;
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    for(const shell of ['HP-Library','original-theme']) {
      const page=await browser.newPage({viewport:{width:412,height:732}}),popups=[];
      page.on('popup',popup=>popups.push(popup));
      const url=`http://127.0.0.1:${port}/${shell}/reader.html?book=book&root=/__local_only/`;
      try {
        await page.goto(url);await ready(page);
        const before=await frameState(page);
        await page.frameLocator('iframe.live').locator('#external').click();await page.waitForTimeout(250);
        let state=await frameState(page);
        check(state.readable,`${shell}: external chapter link keeps the frame document readable`,state);
        check(state.url===before.url&&state.chapter===before.chapter,`${shell}: external chapter link keeps the same chapter URL`,{before,state});
        check(state.hintVisible&&state.hint==='External links are disabled',`${shell}: external chapter link shows the disabled notice`,state);

        // Reset after the old implementation navigates the chapter cross-origin.
        await page.goto(url);await ready(page);
        await page.frameLocator('iframe.live').locator('#note-ref').click();
        await page.locator('#footnote-overlay').waitFor({state:'visible'});
        const topUrl=page.url(),windows=popups.length;
        await page.locator('#footnote-body a').click();await page.waitForTimeout(250);
        state=await frameState(page);
        check(page.url()===topUrl,`${shell}: external footnote link keeps the top page URL`,{before:topUrl,after:page.url()});
        check(state.hintVisible&&state.hint==='External links are disabled',`${shell}: external footnote link shows the disabled notice`,state);
        check(popups.length===windows,`${shell}: external footnote link opens no new window`,{before:windows,after:popups.length});
        for(const popup of popups)await popup.close().catch(()=>{});

        await page.frameLocator('iframe.live').locator('#internal').click();await ready(page,1);
        state=await frameState(page);
        check(state.readable&&state.chapter===1&&state.url.endsWith('/chapter1.xhtml')&&state.text.includes('fixture 1'),`${shell}: internal chapter links still navigate`,state);
      } catch(error) {check(false,`${shell}: browser workflow completes`,String(error));}
      finally {await page.close();}
    }
  } finally {await browser.close();server.close();}
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
  const failed=results.filter(result=>!result.passed).length;
  console.log(`${results.length-failed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
})().catch(error=>{console.error(error);server.close();console.log('0 passed, 1 failed');process.exitCode=1;});
