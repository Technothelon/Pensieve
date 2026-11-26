#!/usr/bin/env node
// A book's own body width (Engineering a Nation: body{width:100%;margin:0 5pt}) must not push
// the page past the screen edge once the reader adds its margins; nothing may be cut off.
const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_WIDTH_OUT || 'verification/sol-validation/body-width-2026-11-26/browser');
fs.mkdirSync(out, {recursive:true});
const ref = process.env.SOL_READER_REF;
const prior = ref ? Object.fromEntries(['reader.js','reading-layout.js'].map(f=>[f,execFileSync('git',['show',`${ref}:HP-Library/${f}`],{cwd:root})])) : null;
// A plain 400x250 grey PNG standing in for the figure's map.
function png(w,h){const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c>>>1^(c&1?0xedb88320:0);}return ~c>>>0;};
  const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=0;
  const raw=Buffer.alloc((w+1)*h,0x99);for(let y=0;y<h;y++)raw[y*(w+1)]=0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);}
const caption = 'Fig. 17.3. The eight blocks of land to be reclaimed, as envisaged in the reclamation scheme begun in the 1920s. The top of this map represents the east.';
const files = {
  'style.css': `.fig { display:block; width:100%; margin:0 5pt; padding:0; }
.figbox { text-align:center; } .figimg { width:100%; height:auto; }
.cap { text-align:center; text-indent:1em; } .narrow { width:80%; }`,
  'chapter0.xhtml': `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Figure</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body class="fig">
<div class="figbox"><img class="figimg" src="map.png" alt="map"/></div><p class="cap">${caption}</p><p class="src">Source: a committee report with a long title that wraps across several lines of the page.</p></body></html>`,
  'chapter1.xhtml': `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Normal</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>
<p class="cap">${caption}</p><p class="src">An ordinary chapter whose body has no width of its own, with enough words to wrap.</p></body></html>`,
  'chapter2.xhtml': `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Narrow</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body class="narrow">
<p class="cap">${caption}</p><p class="src">A book that asks for a narrower body column, with enough words to wrap.</p></body></html>`,
};
const spine = ['chapter0.xhtml','chapter1.xhtml','chapter2.xhtml'];
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__width/book/')) {
    const name=u.pathname.slice('/__width/book/'.length);
    if(name==='META-INF/container.xml'){res.setHeader('Content-Type','application/xml');return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');}
    if(name==='package.opf'){res.setHeader('Content-Type','application/xml');return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Body width fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/><item id="map" href="map.png" media-type="image/png"/>${spine.map((h,i)=>`<item id="ch${i}" href="${h}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${spine.map((_,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`);}
    if(name==='nav.xhtml'){res.setHeader('Content-Type','application/xhtml+xml');return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${spine.map((h,i)=>`<a href="${h}">Chapter ${i}</a>`).join('')}</nav></body></html>`);}
    if(name==='map.png'){res.setHeader('Content-Type','image/png');return res.end(png(400,250));}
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
async function open(p,i){await p.evaluate(i=>loadChapter(i,'start'),i);await ready(p,i);await p.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));await p.waitForTimeout(200);}
const layout=p=>p.evaluate(()=>{const d=curFrame().contentDocument,w=d.defaultView,W=w.innerWidth,b=d.body.getBoundingClientRect();
  const cols=d.getElementById('reader-columns');const colW=cols?cols.getBoundingClientRect().width:null;
  const els=[...d.querySelectorAll('.figbox,.figimg,.cap,.src')].map(e=>{const r=e.getBoundingClientRect();return {cls:e.className,left:r.left,right:r.right,width:r.width};});
  return {W,flow:d.body.dataset.hpFlow,margin:Math.round(W*marginPercent/100),bodyLeft:b.left,bodyRight:b.right,bodyWidth:b.width,colW,scrollWidth:d.documentElement.scrollWidth,els};});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try{for(const shell of ['HP-Library','original-theme']){
  const p=await browser.newPage({viewport:{width:412,height:732}}),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__width/`);await ready(p,0);
  for(const flow of ['scroll','paged']){
   await p.evaluate(f=>setFlow(f),flow);await ready(p);
   for(const margin of [3,10]){
    await p.evaluate(m=>setMarginPercent(m),margin);await ready(p);
    const tag=`${shell} ${flow} ${margin}%`;
    for(const [i,name] of [[0,'figure page (body width:100%)'],[1,'normal page'],[2,'narrow page (body width:80%)']]){
      await open(p,i);const L=await layout(p);
      check(L.flow===flow,`${tag}: ${name} is in ${flow} mode`,{flow:L.flow});
      check(L.bodyLeft>=L.margin-1&&L.bodyRight<=L.W-L.margin+1,`${tag}: ${name} body sits inside the reader margins`,L);
      const limit=flow==='paged'?L.colW+1:L.W-L.margin+1;
      check(L.els.every(e=>e.width<=limit),`${tag}: ${name} text and images fit the ${flow==='paged'?'column':'screen'}`,L.els);
      if(flow==='scroll')check(L.scrollWidth<=L.W,`${tag}: ${name} has nothing past the screen edge`,{scrollWidth:L.scrollWidth,W:L.W});
      if(i===0){await p.screenshot({path:path.join(out,`${shell}-${flow}-${margin}.png`)});}
    }
   }
  }
  await p.evaluate(()=>{setFlow('scroll');setMarginPercent(5);});
  check(!errors.length,`${shell}: no page errors`,errors);
  await p.close();
 }}finally{await browser.close();server.close();}
 const passed=results.filter(r=>r.passed).length;
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({ref:ref||'working tree',passed,total:results.length,results},null,1));
 console.log(`${passed}/${results.length} passed`);
 process.exit(passed===results.length?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
