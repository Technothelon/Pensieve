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
const out = path.join(root, 'verification/sol-validation/external-links-2026-10-15', prior ? 'browser-before' : 'browser-after');
fs.mkdirSync(out, {recursive:true});
const results = [];
const check = (ok, label, evidence) => {
  results.push({passed:!!ok,label,evidence});
  console.log(`[${ok?'PASS':'FAIL'}] ${label}` + (ok?'':': '+JSON.stringify(evidence)));
};
let port;
const chapter = i => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Chapter ${i}</title></head><body>
<h1>Local-only fixture ${i}</h1><p>Original synthetic prose for checking reader navigation.</p>
${Array.from({length:5},(_,n)=>`<p>Introduction ${n}. ${'Original prose puts the test links below the top of the chapter. '.repeat(4)}</p>`).join('')}
<p><a id="external" href="http://localhost:${port}/external.html">External chapter link</a></p>
<p><a id="external-https" href="https://example.com/?book-link=1">HTTPS chapter link</a></p>
<p><a id="external-mail" href="mailto:reader-test@example.com?subject=Pensieve">Email chapter link</a></p>
<p><a id="unsupported" href="ftp://example.com/book">Unsupported chapter link</a></p>
<p><a id="note-ref" epub:type="noteref" href="#note">Open a footnote</a></p>
<p><a id="internal" href="chapter1.xhtml">Continue to chapter one</a></p>
<aside id="note" epub:type="footnote"><p>Original footnote text. <a id="note-external" href="http://localhost:${port}/external.html">External footnote link</a> <a id="note-unsupported" href="ftp://example.com/note">Unsupported footnote link</a></p></aside>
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
    try {const d=curFrame().contentDocument;result.readable=!!d?.body;result.url=d?.URL||null;result.x=d?.defaultView.scrollX;result.y=d?.defaultView.scrollY;result.text=d?.body?.textContent?.slice(0,100);}catch(e){result.error=String(e);}
    return result;
  });
}
async function scriptClickProbe(browser, url, shell) {
  // Fresh context, real window.open and normal Chromium popup blocking. CDP
  // explicitly disables the evaluation gesture; Playwright evaluate can grant it.
  const context=await browser.newContext({viewport:{width:412,height:732}});
  try {
    const page=await context.newPage(),popups=[];
    page.on('popup',p=>popups.push(p));
    await page.addInitScript(()=>{
      if(window!==top)return;
      window.__scriptOpens=[];
      const original=window.open;
      window.open=function(url,target){
        const active=navigator.userActivation.isActive;
        const opened=original.call(this,url,target);
        window.__scriptOpens.push({url,target,active,returnedWindow:!!opened});
        return opened;
      };
    });
    await page.goto(url);
    const cdp=await context.newCDPSession(page);
    for(let i=0;i<100;i++) {
      const r=await cdp.send('Runtime.evaluate',{expression:"typeof curFrame==='function'&&!!curFrame()?._readerReady&&!activeNavigation",returnByValue:true,userGesture:false});
      if(r.result.value)break;
      await page.waitForTimeout(100);
    }
    // Do not use Playwright evaluate anywhere in this context: even an earlier
    // inspection can grant sticky activation. This page has never had input.
    const probe=await cdp.send('Runtime.evaluate',{expression:`(()=>{const w=curFrame().contentWindow;const active=w.navigator.userActivation.isActive,hasBeenActive=w.navigator.userActivation.hasBeenActive,before=w.location.href;w.eval("document.getElementById('external').click()");return {active,hasBeenActive,before,calls:window.__scriptOpens};})()`,returnByValue:true,userGesture:false});
    await page.waitForTimeout(300);
    const state=await cdp.send('Runtime.evaluate',{expression:'({readable:!!curFrame().contentDocument?.body,url:curFrame().contentDocument?.URL})',returnByValue:true,userGesture:false});
    const evidence={...probe.result.value,popups:popups.length,state:state.result.value};
    console.log(`[INFO] ${shell}: Chromium script-click popup policy: ${JSON.stringify(evidence)}`);
    check(!evidence.active&&!evidence.hasBeenActive&&popups.length===0&&evidence.state.readable&&evidence.state.url===evidence.before,
      `${shell}: unactivated script click opens no Chromium window (desktop policy only)`,evidence);
    for(const popup of popups)await popup.close().catch(()=>{});
  } finally {await context.close();}
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));port=server.address().port;
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox'],ignoreDefaultArgs:['--disable-popup-blocking']});
  try {
    for(const shell of ['HP-Library','original-theme']) {
      const page=await browser.newPage({viewport:{width:412,height:732}}),popups=[];
      page.on('popup',popup=>popups.push(popup));
      const url=`http://127.0.0.1:${port}/${shell}/reader.html?book=book&root=/__local_only/`;
      try {
        await page.addInitScript(()=>{
          if(window!==top)return;
          window.__externalOpens=[];
          window.open=(url,target)=>{window.__externalOpens.push({url,target});return null;};
        });
        await page.goto(url);await ready(page);
        for(const [id,expected] of [['external',`http://localhost:${port}/external.html`],['external-https','https://example.com/?book-link=1'],['external-mail','mailto:reader-test@example.com?subject=Pensieve']]) {
          const link=page.frameLocator('iframe.live').locator('#'+id);
          await link.scrollIntoViewIfNeeded();
          const before=await frameState(page),count=await page.evaluate(()=>__externalOpens.length);
          await link.click();
          const state=await frameState(page),calls=await page.evaluate(()=>__externalOpens);
          check(state.readable&&state.url===before.url&&state.chapter===before.chapter,`${shell}/${id}: tap keeps the same readable chapter`,{before,state});
          check(state.x===before.x&&state.y===before.y&&before.y>0,`${shell}/${id}: tap preserves the scrolled position`,{before,state});
          check(calls.length===count+1&&calls.at(-1).url===expected&&calls.at(-1).target==='_blank',`${shell}/${id}: tap calls window.open exactly once with its URL`,calls);
        }
        await page.frameLocator('iframe.live').locator('#note-ref').click();
        await page.locator('#footnote-overlay').waitFor({state:'visible'});
        const topUrl=page.url(),beforeNote=await frameState(page),count=await page.evaluate(()=>__externalOpens.length);
        await page.locator('#footnote-body #note-external').click();
        let state=await frameState(page),calls=await page.evaluate(()=>__externalOpens);
        check(page.url()===topUrl,`${shell}: external footnote link keeps the top page URL`,{before:topUrl,after:page.url()});
        check(state.readable&&state.url===beforeNote.url&&state.chapter===beforeNote.chapter,`${shell}: external footnote link keeps the same readable chapter`,{beforeNote,state});
        check(state.x===beforeNote.x&&state.y===beforeNote.y&&beforeNote.y>0,`${shell}: external footnote link preserves the scrolled position`,{beforeNote,state});
        check(calls.length===count+1&&calls.at(-1).url===`http://localhost:${port}/external.html`&&calls.at(-1).target==='_blank',`${shell}: footnote tap calls window.open exactly once with its URL`,calls);

        const unsupported=page.frameLocator('iframe.live').locator('#unsupported');
        await unsupported.scrollIntoViewIfNeeded();
        const unsupportedBefore=await frameState(page),unsupportedCount=calls.length;
        await unsupported.click();state=await frameState(page);
        check(state.hintVisible&&state.hint==='External links are disabled',`${shell}: unsupported chapter scheme shows the disabled notice`,state);
        check(await page.evaluate(()=>__externalOpens.length)===unsupportedCount,`${shell}: unsupported chapter scheme calls no opener`);
        check(state.readable&&state.url===unsupportedBefore.url&&state.y===unsupportedBefore.y,`${shell}: unsupported chapter scheme preserves the document and position`,{unsupportedBefore,state});

        await page.frameLocator('iframe.live').locator('#note-ref').click();
        await page.locator('#footnote-body #note-unsupported').click();state=await frameState(page);
        check(state.hintVisible&&state.hint==='External links are disabled'&&await page.evaluate(()=>__externalOpens.length)===unsupportedCount,`${shell}: unsupported footnote scheme shows the notice and calls no opener`,state);

        await page.frameLocator('iframe.live').locator('#internal').click();await ready(page,1);
        state=await frameState(page);
        check(state.readable&&state.chapter===1&&state.url.endsWith('/chapter1.xhtml')&&state.text.includes('fixture 1'),`${shell}: internal chapter links still navigate`,state);
        check(popups.length===0,`${shell}: supported-link checks use only the recorded opener`);
        await scriptClickProbe(browser,url,shell);
      } catch(error) {check(false,`${shell}: browser workflow completes`,String(error));}
      finally {await page.close();}
    }
  } finally {await browser.close();server.close();}
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
  const failed=results.filter(result=>!result.passed).length;
  console.log(`${results.length-failed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
})().catch(error=>{console.error(error);server.close();console.log('0 passed, 1 failed');process.exitCode=1;});
