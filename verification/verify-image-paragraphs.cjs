#!/usr/bin/env node
// Loads complete HTML/XHTML book fixtures through the actual reader. Verifies
// rendered line geometry and centering in cold and switched reading flows.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'verification/sol-validation/image-paragraphs');
fs.mkdirSync(out, {recursive:true});
const image = (id, width=20) => `<img id="${id}" src="image.svg" width="${width}" height="500" alt="Test image"/>`;
function chapter(xml) {
  return `<!DOCTYPE html><html ${xml ? 'xmlns="http://www.w3.org/1999/xhtml"' : ''} lang="en"><head><meta charset="utf-8"/><title>Image paragraphs</title>
  <style>p{margin:10px 0;text-align:justify}img{display:inline}#authored img{display:inline-block;vertical-align:middle}</style></head><body>
  <p id="standalone">${image('standalone-img',96)}</p>
  <p id="whitespace"> \n\t &#160;<!-- illustration -->${image('whitespace-img',96)} \n</p>
  <p id="inline">Before ${image('inline-img')} after.</p>
  <p id="before">Before ${image('before-img')}</p>
  <p id="after">${image('after-img')} after.</p>
  <p id="equation">E = ${image('equation-img')} + 1</p>
  <p id="authored">Before ${image('authored-img')} after.</p>
  <p id="nested-text"><span>Caption</span>${image('nested-text-img')}</p>
  <p id="linked"><a href="#standalone">${image('linked-img')}</a></p>
  <p id="multiple">${image('multiple-img')}${image('second-img')}</p>
  <p id="break">${image('break-img')}<br/></p>
  <p id="extra">${image('extra-img')}<span></span></p>
  <p id="stale" data-reader-illustration="">Before ${image('stale-img')} after.</p>
  <section><p id="nested-standalone">${image('nested-standalone-img',96)}</p></section>
  ${xml ? `<p id="cdata-space"><![CDATA[ \n\t ]]>${image('cdata-space-img',96)}</p><p id="cdata-text"><![CDATA[Equation]]>${image('cdata-text-img')}</p>` : ''}
  <p>${'Additional prose for genuine multi-page layout. '.repeat(140)}</p>
  </body></html>`;
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#298767"/><circle cx="48" cy="24" r="16" fill="#efda86"/></svg>';
fs.writeFileSync(path.join(out,'chapter.xhtml'),chapter(true));
fs.writeFileSync(path.join(out,'chapter.html'),chapter(false));
fs.writeFileSync(path.join(out,'image.svg'),svg);
const server = http.createServer((req,res) => {
  const url = new URL(req.url,'http://localhost');
  const match = url.pathname.match(/^\/__image-paragraphs\/(generic|hp)\/(.*)$/);
  if (match) {
    const [,book,file] = match;
    if (file === 'META-INF/container.xml') {
      res.setHeader('Content-Type','application/xml');
      return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf"/></rootfiles></container>');
    }
    if (file === 'EPUB/package.opf') {
      res.setHeader('Content-Type','application/xml');
      const editionResources = book==='hp' ? '<item id="hp-font" href="assets/fonts/HarryPotterFawkes.otf" media-type="application/x-font-otf"/><item id="hp-widget" href="assets/widgets/B1C1M1.fixture.wdgt/index.html" media-type="text/html"/>' : '';
      return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:image-${book}</dc:identifier><dc:title>${book==='hp'?'Harry Potter Image Fixture':'Generic Image Fixture'}</dc:title><dc:language>en</dc:language></metadata><manifest><item id="xml" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="html" href="chapter.html" media-type="text/html"/><item id="image" href="image.svg" media-type="image/svg+xml"/>${editionResources}</manifest><spine><itemref idref="xml"/><itemref idref="html"/></spine></package>`);
    }
    const name = file.replace(/^EPUB\//,'');
    if (['chapter.xhtml','chapter.html','image.svg'].includes(name)) {
      res.setHeader('Content-Type',name.endsWith('xhtml')?'application/xhtml+xml':name.endsWith('html')?'text/html':'image/svg+xml');
      return res.end(fs.readFileSync(path.join(out,name)));
    }
    res.writeHead(404); return res.end();
  }
  const file = path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {res.writeHead(404);return res.end();}
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.otf':'font/otf'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;
const results=[];
function check(ok,label,state) {
  results.push({label,passed:!!ok,state});
  if(ok){passed++;console.log(`[PASS] ${label}`);}else{failed++;console.error(`[FAIL] ${label}: ${JSON.stringify(state)}`);}
}
function inspectParagraphs() {
  const doc=curFrame().contentDocument,w=doc.defaultView;
  return Object.fromEntries([...doc.querySelectorAll('p[id]')].map(p=>{
    const img=p.querySelector('img'),r=img.getBoundingClientRect(),pr=p.getBoundingClientRect(),style=w.getComputedStyle(img);
    const texts=[...p.childNodes].filter(n=>(n.nodeType===3||n.nodeType===4)&&n.textContent.trim()).map(n=>{
      const range=doc.createRange();range.selectNodeContents(n);const b=range.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};
    });
    return [p.id,{marked:p.hasAttribute('data-reader-illustration'),display:style.display,loaded:img.complete&&img.naturalWidth>0,
      centerError:Math.abs(r.x+r.width/2-pr.x-pr.width/2),ratio:r.width/r.height,
      rect:{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom},texts}];
  }));
}
function inlineGeometry(s) {
  return s.texts.length>0 && s.texts.every(t=>Math.min(t.bottom,s.rect.bottom)>Math.max(t.y,s.rect.y)) &&
    (s.texts.length!==2 || (s.texts[0].right<=s.rect.x+1 && s.rect.right<=s.texts[1].x+1));
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    for(const theme of ['HP-Library','original-theme']) {
      for(const book of ['generic','hp']) {
        const page=await browser.newPage({viewport:{width:400,height:800}});
        const errors=[];page.on('pageerror',e=>errors.push(String(e)));
        // Generic fixture starts in scroll; HP fixture starts in paged mode.
        const initial=book==='generic'?'scroll':'paged';
        await page.addInitScript(({book,initial})=>localStorage.setItem(`hp:${book}:flow`,initial),{book,initial});
        await page.goto(`http://127.0.0.1:${server.address().port}/${theme}/reader.html?book=${book}&root=../__image-paragraphs/`);
        await page.waitForFunction(()=>current>=0&&curFrame()?._readerReady&&!activeNavigation);
        check(await page.evaluate(hp=>curFrame().contentDocument.body.classList.contains('hp-enhanced')===hp,book==='hp'),`${theme}/${book}: fixture uses the intended typography profile`);
        for(const ch of [0,1]) {
          if(ch!==0){await page.evaluate(ch=>loadChapter(ch),ch);await page.waitForFunction(ch=>current===ch&&curFrame()?._readerReady&&!activeNavigation,ch);}
          for(const mode of [initial,initial==='scroll'?'paged':'scroll',initial]) {
            await page.evaluate(mode=>setFlow(mode),mode);
            await page.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));
            const label=`${theme}/${book}/${ch===0?'XHTML':'HTML'}/${mode}`;
            const state=await page.evaluate(inspectParagraphs);
            check(await page.evaluate(mode=>curFrame().contentDocument.body.dataset.hpFlow===mode && (!!curFrame().contentDocument.getElementById('reader-columns')===(mode==='paged')),mode),`${label}: actual flow and column wrapper`,state.standalone);
            for(const id of ['standalone','whitespace','nested-standalone',...(ch===0?['cdata-space']:[])]) {
              const s=state[id];check(s.marked&&s.loaded&&s.display==='block'&&s.centerError<1&&Math.abs(s.ratio-2)<.01,`${label}: ${id} is centered and keeps its aspect`,s);
            }
            for(const id of ['inline','before','after','equation','stale',...(ch===0?['cdata-text']:[])]) {
              const s=state[id];check(!s.marked&&s.loaded&&s.display==='inline'&&inlineGeometry(s),`${label}: ${id} remains in its text line`,s);
            }
            for(const id of ['nested-text','linked','multiple','break','extra']) {
              const s=state[id];check(!s.marked&&s.loaded&&s.display==='inline',`${label}: ${id} preserves authored inline layout`,s);
            }
            const s=state.authored;check(!s.marked&&s.display==='inline-block'&&inlineGeometry(s),`${label}: publisher inline-block alignment survives`,s);
            if(theme==='HP-Library'&&book==='generic'&&ch===0) await page.screenshot({path:path.join(out,`generic-${mode}${process.env.IMAGE_TEST_PHASE==='before'?'-before':''}.png`)});
          }
        }
        check(errors.length===0,`${theme}/${book}: no reader runtime errors`,errors);
        await page.close();
      }
    }
    console.log(`Image paragraphs: ${passed} passed, ${failed} failed`);
    fs.writeFileSync(path.join(out,process.env.IMAGE_TEST_PHASE==='before'?'results-before.json':'results.json'),JSON.stringify({passed,failed,results},null,2));
    process.exitCode=failed?1:0;
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
