#!/usr/bin/env node
// Removing a book deletes its data (user decision, 27 Nov 2026): the app hands
// the reader and annotation pages the removed ids, and they delete hp:<id>:… and
// book:<id>:… before reading anything, so a re-imported copy starts clean.
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_REMOVED_OUT || 'verification/sol-validation/removed-book-data-2026-11-27/browser');
fs.mkdirSync(out, {recursive:true});
const ENGINE = ['reader.js', 'annotation-tools.js', 'annotation-library.js'];
const ref = process.env.SOL_READER_REF;
const prior = Object.fromEntries(ENGINE.map(f => [f, ref ? execFileSync('git', ['show', `${ref}:HP-Library/${f}`], {cwd:root}) : null]));
const chapter = i => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>
<h1>Chapter ${i}</h1>${Array.from({length:12},(_,p)=>`<p>Chapter ${i}, paragraph ${p}. ${'Plain prose for the removed-book check. '.repeat(5)}</p>`).join('\n')}
</body></html>`;
const CHAPTERS = 3;
const server = http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  const m=u.pathname.match(/^\/__removed\/([a-z0-9-]+)\/(.+)$/);
  if(m) {
    const name=m[2];
    res.setHeader('Content-Type', name.endsWith('xhtml')?'application/xhtml+xml':'application/xml');
    if(name==='META-INF/container.xml')return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if(name==='package.opf')return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Removed book fixture ${m[1]}</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${Array.from({length:CHAPTERS},(_,i)=>`<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${Array.from({length:CHAPTERS},(_,i)=>`<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if(name==='nav.xhtml')return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${Array.from({length:CHAPTERS},(_,i)=>`<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    const c=name.match(/^chapter(\d)\.xhtml$/);if(c&&+c[1]<CHAPTERS)return res.end(chapter(+c[1]));
    res.writeHead(404);return res.end();
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
  if(prior[path.basename(file)])return res.end(prior[path.basename(file)]);
  fs.createReadStream(file).pipe(res);
});
const results=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}

// Book "a" was removed. "a-2" shares its prefix but is another book; "b" is the book opened.
const bookmark = {ch:1,y:40,anchor:null,t:'Chapter 1',at:1};
const highlight = {id:'h1',ch:1,start:5,end:20,text:'paragraph 0',color:'hl-y'};
const SEED = {
  'hp:a:last-chapter':'1', 'hp:a:bookmarks':JSON.stringify([bookmark]), 'hp:a:highlights':JSON.stringify([highlight]),
  'hp:a:font-scale':'1.4', 'hp:a:posT-chapter1.xhtml':'123', 'book:a:script-state':'kept by the book',
  'hp:a-2:last-chapter':'2', 'hp:a-2:highlights':JSON.stringify([highlight]), 'book:a-2:script-state':'other book',
  'hp:ab:last-chapter':'2', 'hp:a':'no trailing colon', 'xhp:a:odd':'not a book key',
  'hp:b:bookmarks':JSON.stringify([bookmark]), 'hp:b:highlights':JSON.stringify([highlight]),
  'hp:reading-speed':JSON.stringify({wpm:300,n:4}), 'hp:brightness':'0.2',
  'reader:highlight-color':'hl-g', 'reader:annotation-style':'underline',
};
const removedKeys = Object.keys(SEED).filter(k => k.startsWith('hp:a:') || k.startsWith('book:a:'));
const keptKeys = Object.keys(SEED).filter(k => !removedKeys.includes(k));

// Unit checks of the shared helper, on the served annotation-tools.js.
function unitChecks() {
  const src = prior['annotation-tools.js'] ? String(prior['annotation-tools.js']) : fs.readFileSync(path.join(root,'HP-Library/annotation-tools.js'),'utf8');
  const ctx = {module:{exports:{}}}; vm.createContext(ctx); vm.runInContext(src, ctx);
  const purge = ctx.module.exports.purgeRemovedBooks;
  check(typeof purge === 'function', 'unit: AnnotationTools.purgeRemovedBooks exists', typeof purge);
  if (typeof purge !== 'function') return;
  const store = seed => { const m = new Map(Object.entries(seed)); return {map:m, get length(){return m.size;}, key:i=>[...m.keys()][i]??null, getItem:k=>m.has(k)?m.get(k):null, removeItem:k=>{m.delete(k);}}; };
  const s = store(SEED);
  const n = purge(s, {takeRemovedBooks:()=>'["a"]'});
  check(n === removedKeys.length && removedKeys.every(k=>!s.map.has(k)) && keptKeys.every(k=>s.map.get(k)===SEED[k]),
    'unit: removes exactly hp:a:… and book:a:…, keeping a-2, ab, globals and unprefixed keys', {n,left:[...s.map.keys()]});
  const two = store(SEED); purge(two, {takeRemovedBooks:()=>'["a","a-2"]'});
  check(!two.map.has('hp:a-2:last-chapter') && !two.map.has('book:a-2:script-state') && two.map.has('hp:ab:last-chapter') && two.map.has('hp:b:bookmarks'),
    'unit: several removed ids are all purged', [...two.map.keys()]);
  const bad = [['no native',null],['no method',{}],['throws',{takeRemovedBooks(){throw Error('x');}}],['not JSON',{takeRemovedBooks:()=>'not json'}],
    ['object',{takeRemovedBooks:()=>'{"a":1}'}],['empty id',{takeRemovedBooks:()=>'[""]'}],['id with colon',{takeRemovedBooks:()=>'["a:b"]'}],
    ['non-strings',{takeRemovedBooks:()=>'[5,null,{}]'}],['empty list',{takeRemovedBooks:()=>'[]'}]];
  for (const [label, native] of bad) { const t = store(SEED); const r = purge(t, native); check(r === 0 && t.map.size === Object.keys(SEED).length, `unit: ${label} removes nothing`, {r,size:t.map.size}); }
  const colon = store({'hp:a:b:x':'1','hp:a:x':'2'}); purge(colon, {takeRemovedBooks:()=>'["a:b"]'});
  check(colon.map.size === 2, 'unit: an id containing ":" cannot reach another book\'s keys', [...colon.map.keys()]);
}

async function readerReady(p,i){await p.waitForFunction(i=>typeof curFrame==='function'&&curFrame()?._readerReady&&!activeNavigation&&(i==null||current===i),i,{timeout:20000});await p.waitForTimeout(150);}
const storage = p => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
// Seeds storage once per tab and fakes the app's take-once list (sessionStorage survives reloads).
async function open(browser, {page:pagePath, book, pending, native=true, flow='scroll'}) {
  const context = await browser.newContext({viewport:{width:412,height:732}});
  await context.addInitScript(({SEED,pending,native,flow})=>{
    if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k,v] of Object.entries(SEED)) localStorage.setItem(k,v); localStorage.setItem('hp:a:flow',flow); localStorage.setItem('hp:b:flow',flow); sessionStorage.setItem('seeded','1'); }
    if (native) window.BookshelfNative = { takeRemovedBooks() {
      sessionStorage.setItem('takes', String(+(sessionStorage.getItem('takes')||0)+1));
      if (sessionStorage.getItem('taken')) return '[]';
      sessionStorage.setItem('taken','1'); return pending; } };
  },{SEED,pending,native,flow});
  const p = await context.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(`http://127.0.0.1:${server.address().port}/${pagePath}?book=${book}&root=/__removed/`);
  return {p, context, errors};
}
const takes = p => p.evaluate(() => +(sessionStorage.getItem('takes')||0));

(async()=>{
 unitChecks();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try { for (const shell of ['HP-Library','original-theme']) for (const flow of ['scroll','paged']) {
  const tag = `${shell}/${flow}`;
  // 1. Opening another book purges the removed book's keys and nothing else.
  { const {p,context,errors} = await open(browser,{page:`${shell}/reader.html`,book:'b',pending:'["a"]',flow}); await readerReady(p,0);
    const s = await storage(p), left = removedKeys.filter(k => k in s), changed = keptKeys.filter(k => !k.startsWith('hp:b:') && s[k] !== SEED[k]);
    check(!left.length, `${tag} reader (other book): the removed book's keys are deleted`, left);
    check(!changed.length && s['hp:b:bookmarks'] === SEED['hp:b:bookmarks'] && s['hp:b:highlights'] === SEED['hp:b:highlights'], `${tag} reader (other book): every other key is untouched`, changed);
    check(await takes(p) === 1 && !errors.length, `${tag} reader (other book): asks the app once, no page errors`, {takes:await takes(p),errors});
    await p.screenshot({path:path.join(out,`${shell}-${flow}-other-book.png`)}); await context.close(); }
  // 2. A re-imported copy with the removed id starts clean, and keeps its own new data.
  { const {p,context,errors} = await open(browser,{page:`${shell}/reader.html`,book:'a',pending:'["a"]',flow}); await readerReady(p);
    const st = await p.evaluate(() => ({current, bookmarks:bookmarks.length, highlights:highlights.length, scale:localStorage.getItem('hp:a:font-scale'), script:localStorage.getItem('book:a:script-state')}));
    check(st.current === 0 && st.bookmarks === 0 && st.highlights === 0 && st.scale === null && st.script === null, `${tag} re-imported book: opens at the start with no inherited bookmarks, highlights, settings or script state`, st);
    await p.evaluate(() => loadChapter(2, 'start')); await readerReady(p, 2); await p.waitForTimeout(900);
    await p.evaluate(() => saveReadingPosition());
    await p.reload(); await readerReady(p);
    const again = await p.evaluate(() => current);
    check(again === 2 && await takes(p) === 2, `${tag} re-imported book: its own new place survives the next start (purged once only)`, {again,takes:await takes(p)});
    check(!errors.length, `${tag} re-imported book: no page errors`, errors); await context.close(); }
  // 3. Control: without a removal recorded, the same id inherits the old data (the bug this fixes).
  { const {p,context} = await open(browser,{page:`${shell}/reader.html`,book:'a',pending:'[]',flow}); await readerReady(p);
    const st = await p.evaluate(() => ({current, bookmarks:bookmarks.length, highlights:highlights.length}));
    check(st.current === 1 && st.bookmarks === 1 && st.highlights === 1, `${tag} control: with nothing recorded, the old data is still there (not a purge-everything)`, st); await context.close(); }
 }
 for (const shell of ['HP-Library','original-theme']) {
  // 4. The annotations screen purges too.
  { const {p,context,errors} = await open(browser,{page:`${shell}/annotation-library.html`,book:'b',pending:'["a"]'});
    await p.waitForFunction(() => window.AnnotationLibrary?.ready, null, {timeout:20000});
    const s = await storage(p), left = removedKeys.filter(k => k in s), changed = keptKeys.filter(k => s[k] !== SEED[k]);
    check(!left.length && !changed.length && await takes(p) === 1 && !errors.length, `${shell} annotations screen: deletes the removed book's keys only`, {left,changed,errors}); await context.close(); }
  // 5. The desktop shell (no app) deletes nothing.
  { const {p,context,errors} = await open(browser,{page:`${shell}/reader.html`,book:'b',pending:'["a"]',native:false}); await readerReady(p,0);
    const s = await storage(p), missing = Object.keys(SEED).filter(k => !(k in s));
    check(!missing.length && !errors.length, `${shell} desktop (no app): nothing is deleted`, {missing,errors}); await context.close(); }
  // 6. A malformed answer from the app deletes nothing and doesn't break the reader.
  { const {p,context,errors} = await open(browser,{page:`${shell}/reader.html`,book:'b',pending:'not json'}); await readerReady(p,0);
    const s = await storage(p), missing = Object.keys(SEED).filter(k => !(k in s));
    check(!missing.length && !errors.length, `${shell} malformed app answer: nothing deleted, reader opens`, {missing,errors}); await context.close(); }
 }
 } finally { await browser.close(); server.close(); }
 const passed = results.filter(r=>r.passed).length;
 fs.writeFileSync(path.join(out,'results.json'), JSON.stringify({ref:ref||'working tree',passed,failed:results.length-passed,results},null,1));
 console.log(`\n${passed} passed, ${results.length-passed} failed`);
 process.exit(results.length===passed?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
