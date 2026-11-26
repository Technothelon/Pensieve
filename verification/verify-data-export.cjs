#!/usr/bin/env node
// Settings' Export data (27 Nov 2026): the storage page hands the app every
// library book's reader data as stored (hp:<id>:<suffix>), after applying
// removals still pending. Word counts, book:<id>:… script storage and app-wide
// keys stay out. The browser part runs the app's own script, taken from
// DataExport.kt, in the page the app uses (annotation-store.html).
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_EXPORT_OUT || 'verification/sol-validation/data-export-2026-11-27/browser');
fs.mkdirSync(out, {recursive:true});
const ref = process.env.SOL_READER_REF;
const tools = ref ? execFileSync('git', ['show', `${ref}:HP-Library/annotation-tools.js`], {cwd:root})
  : fs.readFileSync(path.join(root, 'HP-Library/annotation-tools.js'));
const STORE = path.join(root, 'bookshelf-app/app/src/main/assets/engine');
const server = http.createServer((req,res)=>{
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/engine/annotation-tools.js') { res.setHeader('Content-Type','text/javascript'); return res.end(tools); }
  if (u.pathname === '/engine/annotation-store.html') { res.setHeader('Content-Type','text/html'); return fs.createReadStream(path.join(STORE,'annotation-store.html')).pipe(res); }
  res.writeHead(404); res.end();
});
const results=[];
function check(value,label,evidence){results.push({passed:!!value,label,evidence});console.log(`[${value?'PASS':'FAIL'}] ${label}${value?'':': '+JSON.stringify(evidence)}`);}

// "a" and "b" are in the library. "a-2" and "ab" share a's prefix but aren't
// asked for; "gone" was removed and is still pending; "c" is in the library
// and was re-imported after a removal, so its old data must not be exported.
const highlight = {id:'hn1',ch:1,pid:'p3',start:5,end:20,text:'paragraph “0”',color:'hl-y',style:'highlight',note:'Why: ünïcode ✓\nline two'};
const SEED = {
  'hp:a:highlights':JSON.stringify([highlight]), 'hp:a:bookmarks':JSON.stringify([{ch:1,y:40,t:'Chapter 1',at:1}]),
  'hp:a:last-chapter':'1', 'hp:a:anchor-OEBPS/text/ch:1.xhtml':'{"pid":"p3","off":12}', 'hp:a:font-scale':'1.4',
  'hp:a:theme':'night', 'hp:a:search_history':'["owl"]', 'hp:a:word-counts':'{"v":2,"rev":"r1"}', 'book:a:script-state':'kept by the book',
  'hp:b:flow':'paged', 'hp:b:empty':'',
  'hp:a-2:highlights':JSON.stringify([highlight]), 'hp:ab:last-chapter':'2', 'hp:a':'no trailing colon', 'xhp:a:odd':'not a book key',
  'hp:gone:highlights':JSON.stringify([highlight]), 'book:gone:x':'1',
  'hp:c:last-chapter':'9', 'hp:c:bookmarks':'[{}]',
  'hp:reading-speed':JSON.stringify({wpm:300,n:4}), 'hp:brightness':'0.2', 'reader:highlight-color':'hl-g',
  'reader:annotation-style':'underline', 'reader:annotation-palette':JSON.stringify({version:1,colors:[{id:'hl-y',name:'Yellow',hex:'#f7ed7c'}],rules:{}}),
};
const LIBRARY = ['a', 'b', 'c'];
const REMOVED = ['gone', 'c'];
const EXPECTED = {
  a: Object.fromEntries(Object.keys(SEED).filter(k=>k.startsWith('hp:a:') && k!=='hp:a:word-counts').map(k=>[k.slice(5),SEED[k]]).sort(([x],[y])=>x<y?-1:x>y?1:0)),
  b: {empty:'', flow:'paged'},
};
const PURGED = Object.keys(SEED).filter(k => /^(hp|book):(gone|c):/.test(k));

const memory = seed => { const m = new Map(Object.entries(seed)); return {map:m, get length(){return m.size;}, key:i=>[...m.keys()][i]??null, getItem:k=>m.has(k)?m.get(k):null, removeItem:k=>{m.delete(k);}, setItem:(k,v)=>{m.set(k,String(v));}}; };
const same = (x,y) => JSON.stringify(x) === JSON.stringify(y);

function unitChecks() {
  const ctx = {module:{exports:{}}}; vm.createContext(ctx); vm.runInContext(String(tools), ctx);
  const exp = ctx.module.exports.exportBookData;
  check(typeof exp === 'function', 'unit: AnnotationTools.exportBookData exists', typeof exp);
  if (typeof exp !== 'function') return;
  const s = memory(SEED);
  const books = JSON.parse(JSON.stringify(exp(s, LIBRARY, REMOVED)));
  check(same(books, EXPECTED), 'unit: exports exactly the library books\' hp:<id>:… values, raw and sorted, without word counts', books);
  check(same(Object.keys(books.a), Object.keys(EXPECTED.a)), 'unit: key suffixes come out in sorted order', Object.keys(books.a));
  check(PURGED.every(k=>!s.map.has(k)), 'unit: pending removals are deleted first, so a re-imported book exports nothing old', PURGED.filter(k=>s.map.has(k)));
  check(!('c' in books), 'unit: the re-imported book has no exported data', books.c);
  check([...s.map.keys()].length === Object.keys(SEED).length - PURGED.length && [...s.map].every(([k,v])=>SEED[k]===v),
    'unit: nothing else in storage changes', [...s.map.keys()]);
  const untouched = memory(SEED); exp(untouched, LIBRARY);
  check(untouched.map.size === Object.keys(SEED).length, 'unit: with no removals pending nothing is deleted', untouched.map.size);
  const bad = memory(SEED);
  const r = JSON.parse(JSON.stringify(exp(bad, ['a:b', '', 5, null, {}, 'zz'], 'not a list')));
  check(same(r, {}) && bad.map.size === Object.keys(SEED).length, 'unit: ids with ":", empty or non-string ids and an unknown book export nothing; a malformed removal list deletes nothing', r);
  check(same(JSON.parse(JSON.stringify(exp(memory(SEED), 'a'))), {}), 'unit: ids that are not a list export nothing', null);
  const colon = memory({'hp:a:b:x':'1'});
  check(same(JSON.parse(JSON.stringify(exp(colon, ['a:b']))), {}), 'unit: an id containing ":" cannot reach another book\'s keys', null);
  check(same(JSON.parse(JSON.stringify(exp(colon, ['a']))), {a:{'b:x':'1'}}), 'unit: a suffix containing ":" stays whole', null);
}

// The script the app runs, assembled from DataExport.kt's own literal parts.
function appScript(ids, removed) {
  const kt = fs.readFileSync(path.join(root, 'bookshelf-app/app/src/main/java/com/bookshelf/reader/DataExport.kt'), 'utf8');
  const m = kt.match(/return "(JSON\.stringify\(.*?localStorage,)" \+\s*JSONArray\(ids\) \+ "," \+ pending \+ "(\)\}\}catch.*?)"\s*\n/s);
  if (!m) return null;
  return m[1] + JSON.stringify(ids) + ',' + JSON.stringify(removed) + m[2];
}

(async()=>{
  const copies = ['HP-Library','original-theme','bookshelf-app/app/src/main/assets/engine'].map(d=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,d,'annotation-tools.js'))).digest('hex'));
  check(new Set(copies).size === 1, 'the three engine copies of annotation-tools.js are identical', copies);
  unitChecks();
  const script = appScript(LIBRARY, REMOVED);
  check(script && script.includes('AnnotationTools.exportBookData(localStorage,["a","b","c"],["gone","c"])'), 'the app\'s script is found in DataExport.kt', script);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base = `http://127.0.0.1:${server.address().port}/engine/annotation-store.html`;
  const browser = await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    const context = await browser.newContext();
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base);
    await page.evaluate(seed => { localStorage.clear(); for (const [k,v] of Object.entries(seed)) localStorage.setItem(k,v); }, SEED);
    await page.reload(); await page.waitForLoadState('load');
    const answer = script ? await page.evaluate(script) : null;
    let parsed = null; try { parsed = JSON.parse(answer); } catch (_) {}
    check(parsed?.ok === true && same(parsed.books, EXPECTED), 'page: the app\'s script returns the library books\' data', parsed);
    const left = await page.evaluate(() => Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).map(k=>[k,localStorage.getItem(k)])));
    check(PURGED.every(k=>!(k in left)) && Object.keys(left).length === Object.keys(SEED).length - PURGED.length && Object.entries(left).every(([k,v])=>SEED[k]===v),
      'page: pending removals are deleted and nothing else changes', Object.keys(left));
    check(!errors.length, 'page: no page errors', errors);

    // A large library: 40 books x 500 highlights, each with a note.
    const big = {}; const bigIds = [];
    for (let b = 0; b < 40; b++) {
      const id = `book-${b}`; bigIds.push(id);
      big[`hp:${id}:highlights`] = JSON.stringify(Array.from({length:500},(_,i)=>({...highlight,id:'hn'+i,note:`Note ${i} `+'x'.repeat(120)})));
      big[`hp:${id}:last-chapter`] = String(b);
    }
    await page.evaluate(seed => { localStorage.clear(); for (const [k,v] of Object.entries(seed)) localStorage.setItem(k,v); }, big);
    const bigAnswer = script ? await page.evaluate(appScript(bigIds, [])) : null;
    let bigParsed = null; try { bigParsed = JSON.parse(bigAnswer); } catch (_) {}
    check(bigParsed?.ok && bigIds.every(id=>bigParsed.books[id]?.highlights===big[`hp:${id}:highlights`]),
      `page: a large library (40 books, 20,000 highlights, ${Math.round((bigAnswer||'').length/1024)} KB) comes back intact`, bigAnswer?.length);

    // The page without the helper (an older engine) answers ok:false; the app then reports a failure.
    const broken = await context.newPage();
    await broken.route('**/annotation-tools.js', r => r.fulfill({contentType:'text/javascript', body:'window.AnnotationTools={};'}));
    await broken.goto(base);
    const brokenAnswer = script ? await broken.evaluate(script) : null;
    check(brokenAnswer === '{"ok":false}', 'page: without the helper the script answers {"ok":false}', brokenAnswer);
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r=>r.passed).length;
  console.log(`\n${passed} passed, ${results.length-passed} failed`);
  fs.writeFileSync(path.join(out,'results.json'), JSON.stringify({ref:ref||'working tree',passed,failed:results.length-passed,results},null,1));
  process.exit(results.length===passed?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
