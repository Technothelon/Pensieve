#!/usr/bin/env node
// Books that size text in fixed units (keywords such as body{font-size:small}, px, pt)
// follow the A−/A+ font scale, and look the same as before at 100%.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_FONT_OUT || 'verification/sol-validation/fixed-font-sizes-2026-11-26/browser');
fs.mkdirSync(out, {recursive:true});
const ref = process.env.SOL_READER_REF;
const prior = ref ? {'reader.js': execFileSync('git',['show',`${ref}:HP-Library/reader.js`],{cwd:root})} : null;
// Expected px at 100%: what Chromium resolves for the authored values (medium = 16px).
const expected = {plain:13, px:12, pt:12, short:13.3333, imp:14, rel:19.5, media:10, imported:18, emb:14.6667, inline:10};
const css = `@import url(imported.css);
body { font-size: small; }
p.px { font-size: 12px; }
p.pt { font-size: 9pt; }
p.short { font: 10pt serif; }
p.imp { font-size: 14px !important; }
p.rel { font-size: 1.5em; }
@media screen { p.media { font-size: x-small; } }`;
const files = {
  'style.css': css,
  'imported.css': 'p.imported { font-size: large; }',
  'chapter0.xhtml': `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter 0</title><link rel="stylesheet" type="text/css" href="style.css"/><style>p.emb { font-size: 11pt; }</style></head><body>
${Object.keys(expected).filter(k=>k!=='inline').map(k=>`<p class="${k}">The ${k} paragraph, with enough words to wrap across more than one line on a phone.</p>`).join('\n')}
<p class="inline" style="font-size: 10px">The inline paragraph, with enough words to wrap across more than one line on a phone.</p>
<p class="plain"><span class="ignore" data-reader-ignore="true" style="font-size: 20px">reader control</span></p></body></html>`,
  // Malformed XHTML: the reader re-parses it as HTML and its stylesheet loads afterwards.
  'chapter1.xhtml': `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter 1</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body><p class="px">Fallback px paragraph<br></p><p class="plain">Fallback plain paragraph.</p></body></html>`,
};
const spine = ['chapter0.xhtml','chapter1.xhtml'];
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__fonts/book/')) {
    const name=u.pathname.slice('/__fonts/book/'.length);
    if(name==='META-INF/container.xml'){res.setHeader('Content-Type','application/xml');return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');}
    if(name==='package.opf'){res.setHeader('Content-Type','application/xml');return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Fixed font fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${spine.map((h,i)=>`<item id="ch${i}" href="${h}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${spine.map((_,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`);}
    if(name==='nav.xhtml'){res.setHeader('Content-Type','application/xhtml+xml');return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${spine.map((h,i)=>`<a href="${h}">Chapter ${i}</a>`).join('')}</nav></body></html>`);}
    if(files[name]!=null){res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'application/xhtml+xml');return res.end(files[name]);}
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
  if(prior&&prior[path.basename(file)])return res.end(prior[path.basename(file)]);
  fs.createReadStream(file).pipe(res);
});
const results=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}
async function ready(p,i){await p.waitForFunction(i=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&(i==null||current===i),i);await p.waitForTimeout(150);}
async function open(p,i){await p.evaluate(i=>loadChapter(i,'start'),i);await ready(p,i);}
const sizes=p=>p.evaluate(()=>{const d=curFrame().contentDocument,o={};
  for(const el of d.querySelectorAll('p[class], span.ignore'))if(!(el.className in o))o[el.className]=parseFloat(d.defaultView.getComputedStyle(el).fontSize);
  o.plainHeight=d.querySelector('p.plain').getBoundingClientRect().height;return o;});
async function scaleTo(p,v,probe){
  await p.evaluate(v=>setFontScale(v),v);
  // Wait for the reflow; on unfixed code the probe never changes, so the wait is soft.
  await p.waitForFunction(([cls,px])=>{const d=curFrame().contentDocument,el=d.querySelector('p.'+cls);return el&&Math.abs(parseFloat(d.defaultView.getComputedStyle(el).fontSize)-px)<0.05;},probe,{timeout:3000}).catch(()=>{});
  await p.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));await p.waitForTimeout(200);
}
const near=(a,b,tol)=>Math.abs(a-b)<=tol;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{for(const shell of ['HP-Library','original-theme']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__fonts/`);await ready(p,0);
  await p.evaluate(()=>setFontScale(1));await ready(p,0);
  const base=await sizes(p);
  for(const [k,px] of Object.entries(expected))check(near(base[k],px,0.05),`${shell}: ${k} renders at its authored ${px}px at 100%`,{k,got:base[k]});
  check(base.ignore===20,`${shell}: a reader-owned inline size is left alone`,{got:base.ignore});
  for(const scale of [1.5,0.8]){
    await scaleTo(p,scale,['plain',13*scale]);
    const s=await sizes(p);
    for(const k of Object.keys(expected))check(near(s[k]/base[k],scale,0.01),`${shell}: ${k} follows the font scale to ${scale*100}%`,{k,base:base[k],got:s[k]});
    check(s.ignore===20,`${shell}: the reader-owned size stays at 20px at ${scale*100}%`,{got:s.ignore});
    check(scale>1?s.plainHeight>base.plainHeight:s.plainHeight<base.plainHeight,`${shell}: text reflows at ${scale*100}%`,{base:base.plainHeight,got:s.plainHeight});
  }
  // The re-parsed chapter: its stylesheet arrives after the document is replaced.
  await scaleTo(p,1,['plain',13]);await open(p,1);
  check(await p.evaluate(()=>!!curFrame().contentDocument.__fallbackForUrl),`${shell}: the malformed chapter took the re-parse path`,null);
  const fb=await sizes(p);
  check(near(fb.px,12,0.05)&&near(fb.plain,13,0.05),`${shell}: a re-parsed chapter keeps its authored sizes at 100%`,fb);
  await scaleTo(p,1.5,['plain',19.5]);
  const fb2=await sizes(p);
  check(near(fb2.px,18,0.05)&&near(fb2.plain,19.5,0.05),`${shell}: a re-parsed chapter follows the font scale`,fb2);
  await p.screenshot({path:path.join(out,`${shell}-150.png`)});
  check(!errors.length,`${shell}: no page errors`,errors);
  await p.close();
 }}finally{await browser.close();server.close();}
 const passed=results.filter(r=>r.passed).length;
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({ref:ref||'working tree',passed,total:results.length,results},null,1));
 console.log(`${passed}/${results.length} passed`);
 process.exit(passed===results.length?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
