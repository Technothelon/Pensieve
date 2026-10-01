#!/usr/bin/env node
// Full reader loads with synthetic editions and the manifests of supplied EPUBs.
// The sample-backed fixtures reuse package resources, not the books' chapters.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'verification/sol-validation/edition-profile');
fs.mkdirSync(out, {recursive:true});
const escapeXml = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const font = 'assets/fonts/HarryPotterFawkes.otf';
const moment = 'assets/widgets/B1C1M1.privet-drive.v8.wdgt/index.html';
const item = (href, type='application/octet-stream') => ({href, type});
const cases = [
  {id:'enhanced', title:'Harry Potter and the Same Title', enhanced:true, items:[item(font),item(moment)], full:true},
  {id:'ordinary', title:'Harry Potter and the Same Title', enhanced:false, items:[], full:true},
  {id:'renamed', title:'My Renamed Book', enhanced:true, items:[item(font),item(moment)], full:true},
  {id:'font-only', title:'Harry Potter Font Edition', enhanced:false, items:[item(font)]},
  {id:'widget-only', title:'Harry Potter Widget Edition', enhanced:false, items:[item(moment)]},
  {id:'generic-ibooks', title:'Harry Potter iBooks Fixture', enhanced:false, items:[item(font),item('assets/widgets/demo.wdgt/AppleClasses/iBooks.js')]},
  {id:'misleading-paths', title:'Harry Potter Near Match', enhanced:false, items:[item('assets/fonts/NotHarryPotterFawkes.otf'),item('assets/widgets/B8C1M1.demo.wdgt/index.html')]},
  {id:'encoded', title:'Encoded Resource Names', enhanced:true, items:[item('assets/fonts/%48arry%50otterFawkes.OTF?v=1#font'),item('assets/widgets/%42%37C12M3.demo.wdgt/index.html')]},
  {id:'bad-escape', title:'Harry Potter Malformed Escape', enhanced:false, items:[item('assets/fonts/%ZZHarryPotterFawkes.otf'),item(moment)]},
];
// Read only the OPF/container ZIP entries. Keep originals unchanged and never
// unzip chapters or media just to classify an edition.
const samples = JSON.parse(execFileSync('python3', ['-c', `
import json, pathlib, zipfile, xml.etree.ElementTree as ET
ns={'c':'urn:oasis:names:tc:opendocument:xmlns:container','o':'http://www.idpf.org/2007/opf','dc':'http://purl.org/dc/elements/1.1/'}
out=[]
for p in sorted(pathlib.Path('samples/epubs').glob('*.epub')):
    with zipfile.ZipFile(p) as z:
        container=ET.fromstring(z.read('META-INF/container.xml'))
        opf=ET.fromstring(z.read(container.find('.//c:rootfile',ns).get('full-path')))
        out.append({'source':p.name,'title':opf.find('o:metadata/dc:title',ns).text,'items':[{'href':i.get('href'),'type':i.get('media-type')} for i in opf.findall('o:manifest/o:item',ns)]})
print(json.dumps(out))
`], {cwd:root, encoding:'utf8'}));
if(samples.length<6 || samples.filter(s=>s.source.includes('(Enhanced Edition)')).length<2) {
  throw new Error('The six supplied sample EPUBs, including both enhanced HP editions, are required.');
}
fs.writeFileSync(path.join(out,'sample-manifests.json'),JSON.stringify(samples,null,2));
for (const [i,sample] of samples.entries()) cases.push({...sample,id:`sample-${i}`,enhanced:sample.source.includes('(Enhanced Edition)')});

function packageXml(book) {
  return `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:edition:${book.id}</dc:identifier><dc:title>${escapeXml(book.title)}</dc:title><dc:language>en</dc:language></metadata><manifest>
  ${book.items.map((r,i)=>`<item id="source-${i}" href="${escapeXml(r.href)}" media-type="${escapeXml(r.type)}"/>`).join('')}
  <item id="nav" href="fixture-nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  ${[0,1,2].map(i=>`<item id="chapter-${i}" href="fixture-${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
  </manifest><spine>${[0,1,2].map(i=>`<itemref idref="chapter-${i}"/>`).join('')}</spine></package>`;
}
function chapter(i) {
  return `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Fixture ${i}</title>
  ${i===1?'<link rel="stylesheet" href="ibooks.css"/>':''}
  <style>body{font-family:Georgia,serif}p.s2{font-size:4em}p.s3{font-size:6em;text-align:left}p.prose{text-indent:0}</style>
  </head><body><p class="s2">${i===2?'Copyright':'CHAPTER '+(i+1)}</p><p class="s3">Edition Heading</p>
  ${i===2?'<p id="blank"> </p>':''}<p class="prose">${'Prose for a genuine chapter and page layout. '.repeat(80)}</p>
  ${i===1?'<object data-bundle-path="assets/widgets/demo.wdgt" data-fullscreen-stage-geometry="affineGeometry(320,200)"></object>':''}
  <aside id="viewport-popup-note" epub:type="footnote"><p>Publisher note</p></aside></body></html>`;
}
const requests = new Map();
const server = http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const match=url.pathname.match(/^\/__edition-profile\/([^/]+)\/(.*)$/);
  if(match) {
    const [,id,file]=match,book=cases.find(b=>b.id===id);
    if(!book){res.writeHead(404);return res.end();}
    requests.set(id,[...(requests.get(id)||[]),file]);
    res.setHeader('Content-Type','application/xhtml+xml');
    if(file==='META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf"/></rootfiles></container>');
    if(file==='EPUB/package.opf') return res.end(packageXml(book));
    if(file==='EPUB/fixture-nav.xhtml') return res.end('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="fixture-0.xhtml">First chapter</a><a href="fixture-1.xhtml">Widget chapter</a><a href="fixture-2.xhtml">Copyright</a></nav></body></html>');
    const chapterMatch=file.match(/^EPUB\/fixture-([012])\.xhtml$/);
    if(chapterMatch) return res.end(chapter(Number(chapterMatch[1])));
    if(file==='EPUB/ibooks.css'){res.setHeader('Content-Type','text/css');return res.end('p.prose{font-style:italic}');}
    if(file==='EPUB/assets/widgets/demo.wdgt/index.html') return res.end('<html><body><p id="widget-loaded">Actual widget document</p></body></html>');
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.otf':'font/otf','.ttf':'font/ttf'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;
const results=[];
function check(ok,label,state){results.push({label,passed:!!ok,state});if(ok){passed++;console.log(`[PASS] ${label}`);}else{failed++;console.error(`[FAIL] ${label}: ${JSON.stringify(state)}`);}}
function inspect() {
  const doc=curFrame().contentDocument,w=doc.defaultView,heading=doc.querySelector('.s3'),number=doc.querySelector('.s2');
  const body=w.getComputedStyle(doc.body),h=w.getComputedStyle(heading),n=w.getComputedStyle(number);
  return {chapter:current,hp:doc.body.classList.contains('hp-enhanced'),front:doc.body.classList.contains('hp-front'),flow:doc.body.dataset.hpFlow,
    headingRatio:parseFloat(h.fontSize)/parseFloat(body.fontSize),headingFamily:h.fontFamily,headingAlign:h.textAlign,
    numberRatio:parseFloat(n.fontSize)/parseFloat(body.fontSize),noteBackground:w.getComputedStyle(doc.querySelector('aside')).backgroundColor,
    blank:!!doc.getElementById('blank'),widget:!!doc.querySelector('.hp-widget'),title:BOOK_TITLE};
}
async function ready(page,ch) {await page.waitForFunction(ch=>current===ch&&curFrame()?._readerReady&&!activeNavigation,ch);}
function typography(state,enhanced) {return Math.abs(state.headingRatio-(enhanced?1.9:6))<.01&&Math.abs(state.numberRatio-(enhanced?1:4))<.01&&state.headingAlign===(enhanced?'center':'left')&&state.headingFamily.includes(enhanced?'HarryPotterFawkes-Regular':'ArbutusSlab-Regular');}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    for(const theme of ['HP-Library','original-theme']) {
      for(const book of cases) {
        if(process.env.EDITION_CASE && book.id!==process.env.EDITION_CASE) continue;
        // Edge cases need one cold load; both cold flows cover the full editions.
        for(const initial of book.full?['scroll','paged']:['paged']) {
          requests.set(book.id,[]);
          const page=await browser.newPage({viewport:{width:400,height:800}}),errors=[];
          page.on('pageerror',e=>errors.push(String(e)));
          await page.addInitScript(({id,initial})=>localStorage.setItem(`hp:${id}:flow`,initial),{id:book.id,initial});
          await page.goto(`http://127.0.0.1:${server.address().port}/${theme}/reader.html?book=${book.id}&root=../__edition-profile/`);
          await ready(page,0);
          const label=`${theme}/${book.id}/cold-${initial}`;
          let state=await page.evaluate(inspect);
          check(state.hp===book.enhanced&&state.flow===initial,`${label}: marker-less chapter uses package identity`,state);
          check(typography(state,book.enhanced),`${label}: rendered heading and chapter number`,state);
          check(state.noteBackground===(book.enhanced?'rgb(245, 239, 226)':'rgba(0, 0, 0, 0)'),`${label}: enhanced note treatment is scoped`,state);

          // Changing title after package loading must not influence later chapters.
          await page.evaluate(enhanced=>{BOOK_TITLE=enhanced?'Renamed after loading':'Harry Potter after loading';},book.enhanced);
          await page.evaluate(()=>{openDrawer('contents');document.querySelector('#toc-list a[data-chapter="1"]').click();});
          await ready(page,1);
          state=await page.evaluate(inspect);
          check(state.hp===book.enhanced&&state.widget&&!state.front,`${label}: widget/iBooks chapter keeps identity after title change`,state);
          check(typography(state,book.enhanced),`${label}: chapter selection preserves typography`,state);
          // Exercise the production mount without synthesizing an edge tap in
          // a paged chapter whose widget may lie outside the current page.
          await page.evaluate(()=>{const h=curFrame().contentDocument.querySelector('.hp-widget');mountWidget(h,h.dataset.bundle,+h.dataset.w,+h.dataset.h);});
          try {
            await page.waitForFunction(()=>curFrame().contentDocument.querySelector('.hp-widget iframe')?.contentDocument?.getElementById('widget-loaded'));
          } catch(e) {
            console.error('Widget timeout state',await page.evaluate(()=>({chapter:current,html:curFrame().contentDocument.querySelector('.hp-widget')?.outerHTML,base:curFrame().contentDocument.baseURI})),requests.get(book.id));
            throw e;
          }
          check(await page.evaluate(()=>!!curFrame().contentDocument.querySelector('.hp-widget iframe')?.contentDocument?.getElementById('widget-loaded')),`${label}: widget actually loads for either edition`);

          const other=initial==='scroll'?'paged':'scroll';
          await page.evaluate(mode=>setFlow(mode),other);
          await page.evaluate(()=>ReadingLayout.ready(curFrame().contentDocument));
          state=await page.evaluate(inspect);
          check(state.hp===book.enhanced&&state.flow===other&&typography(state,book.enhanced),`${label}: mode switch preserves identity and styling`,state);
          await page.evaluate(()=>{openDrawer('contents');document.querySelector('#toc-list a[data-chapter="2"]').click();});
          await ready(page,2);
          state=await page.evaluate(inspect);
          check(state.hp===book.enhanced&&state.front===book.enhanced&&state.blank===!book.enhanced,`${label}: marker-less front matter only receives enhanced cleanup`,state);
          await page.evaluate(()=>window.__handleBack());await ready(page,1);
          state=await page.evaluate(inspect);
          check(state.hp===book.enhanced&&!state.front&&typography(state,book.enhanced),`${label}: Back restores consistent chapter styling`,state);
          const frames=await page.evaluate(()=>frames.filter(f=>f._readerReady&&f.contentDocument?.getElementById('hp-reader-style')).map(f=>({href:f.dataset.href,hp:f.contentDocument.body.classList.contains('hp-enhanced')})));
          check(frames.length>=2&&frames.every(f=>f.hp===book.enhanced),`${label}: prepared and active chapters share identity`,frames);
          const fetched=requests.get(book.id);
          check(fetched.filter(f=>f==='META-INF/container.xml').length===1&&fetched.filter(f=>f==='EPUB/package.opf').length===1&&!fetched.some(f=>!['META-INF/container.xml','EPUB/package.opf','EPUB/fixture-nav.xhtml','EPUB/fixture-0.xhtml','EPUB/fixture-1.xhtml','EPUB/fixture-2.xhtml','EPUB/ibooks.css','EPUB/assets/widgets/demo.wdgt/index.html'].includes(f)),`${label}: one package read and no signature resource reads`,fetched);
          check(errors.length===0,`${label}: no reader runtime errors`,errors);
          if(theme==='HP-Library'&&book.full&&initial==='scroll') await page.screenshot({path:path.join(out,`${book.id}-${process.env.EDITION_TEST_PHASE==='before'?'before':'after'}.png`)});
          await page.close();
        }
      }
    }
    console.log(`Edition profile: ${passed} passed, ${failed} failed`);
    fs.writeFileSync(path.join(out,process.env.EDITION_TEST_PHASE==='before'?'results-before.json':'results.json'),JSON.stringify({passed,failed,results},null,2));
    process.exitCode=failed?1:0;
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
