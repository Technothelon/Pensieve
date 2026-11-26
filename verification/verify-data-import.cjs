#!/usr/bin/env node
// Settings' Import data (27 Nov 2026): the storage page plans a merge of an
// exported file into this phone's storage without writing, applies it only if
// nothing changed meanwhile, and undoes it keeping anything changed since.
// User decisions: merge only; conflicts are chosen; a passage highlighted on
// both phones is one highlight; place and settings fill only unopened books.
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_IMPORT_OUT || 'verification/sol-validation/data-import-2026-11-27/browser');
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
const same = (x,y) => JSON.stringify(x) === JSON.stringify(y);
const memory = seed => { const m = new Map(Object.entries(seed)); return {map:m, get length(){return m.size;}, key:i=>[...m.keys()][i]??null,
  getItem:k=>m.has(k)?m.get(k):null, removeItem:k=>{m.delete(k);}, setItem:(k,v)=>{m.set(k,String(v));}}; };
const dump = s => Object.fromEntries([...s.map].sort(([a],[b])=>a<b?-1:a>b?1:0));

const H = (id, o={}) => ({id, ch:1, pid:'p2', start:0, end:5, text:'Hello', color:'hl-y', ...o});
const PHONE_A = [H('same'), H('edited', {start:10,end:20,text:'second',note:'phone note'}), H('mine', {start:30,end:40,text:'third'}),
  H('pos-phone', {start:50,end:60,text:'fourth'}), H('pos-diff-phone', {start:70,end:80,text:'fifth',style:'underline'})];
const FILE_A = [H('same'), H('edited', {start:10,end:20,text:'second',note:'file note'}), H('new', {start:90,end:95,text:'sixth',note:'why'}),
  H('pos-file', {start:50,end:60,text:'fourth'}), H('pos-diff-file', {start:70,end:80,text:'fifth'}),
  H('green', {start:100,end:105,text:'seventh',color:'hl-g'}), H('moved', {start:110,end:115,text:'eighth',color:'hl-old'}),
  H('dropped', {start:120,end:125,text:'ninth',color:'hl-gone'}), H('loose', {ch:-1,start:0,end:0,text:'unplaced one',pid:'document',unplaced:true})];
const MARK = (o={}) => ({ch:2, y:0, anchor:{offset:100, viewportY:3}, t:'Chapter 2 · page 4', at:1000, ...o});
const FILE_PALETTE = {version:1, colors:[{id:'hl-y',name:'Yellow',hex:'#f7ed7c'},{id:'hl-g',name:'Green',hex:'#adf77c'},{id:'hl-r',name:'Red',hex:'#ff0000'}],
  rules:{'hl-old':'hl-r','hl-gone':null}};
// a: opened here (has a place). b: never opened here (highlights only). c: re-imported after a removal.
const SEED = {
  'hp:a:highlights': JSON.stringify(PHONE_A), 'hp:a:bookmarks': JSON.stringify([MARK()]),
  'hp:a:last-chapter': '3', 'hp:a:font-scale': '1.2', 'hp:a:word-counts': '{"v":2}',
  'hp:b:highlights': JSON.stringify([H('b1')]),
  'hp:c:last-chapter': '9', 'hp:c:theme': 'night', 'book:c:state': 'old',
  'hp:other:last-chapter': '1', 'hp:reading-speed': '{"wpm":250}',
};
const INPUT = {
  removed: ['c'], palette: FILE_PALETTE, colours: {'hl-y':'hl-y','hl-g':'hl-sea','hl-r':'hl-r'}, choices: [],
  books: [
    {id:'a', title:'Alpha', storage:{highlights: JSON.stringify(FILE_A),
      bookmarks: JSON.stringify([MARK({at:1000}), MARK({at:2000, anchor:{offset:150}}), MARK({at:3000, anchor:{offset:900}})]),
      'last-chapter':'7', 'font-scale':'1.5', theme:'sepia', 'word-counts':'{"v":1}'}},
    {id:'b', title:'Beta', storage:{highlights: JSON.stringify([H('b1')]), 'last-chapter':'5', 'anchor-ch5.xhtml':'{"offset":4}', theme:'night', 'word-counts':'{"v":1}', search_history:'["owl"]'}},
    {id:'c', title:'Gamma', storage:{'last-chapter':'2', theme:'day'}},
  ],
};

function unitChecks() {
  const ctx = {module:{exports:{}}}; vm.createContext(ctx); vm.runInContext(String(tools), ctx);
  const T = ctx.module.exports;
  check(['importPlan','applyImport','undoImport'].every(f => typeof T[f] === 'function'), 'unit: AnnotationTools.importPlan, applyImport and undoImport exist', Object.keys(T));
  if (typeof T.importPlan !== 'function') return;
  const plan = input => JSON.parse(JSON.stringify(T.importPlan(s, JSON.parse(JSON.stringify(input)))));
  let s = memory(SEED);
  const p = plan(INPUT);
  const after = dump(s);
  check(p.ok === true, 'unit: the plan succeeds', p);
  check(same(Object.keys(after), Object.keys(dump(memory(SEED))).filter(k => !/^(hp|book):c:/.test(k))) && Object.entries(after).every(([k,v]) => SEED[k] === v),
    'unit: planning writes nothing; it only applies the pending removal of c', Object.keys(after));
  const A = p.books.find(b => b.id === 'a'), B = p.books.find(b => b.id === 'b'), C = p.books.find(b => b.id === 'c');
  const aWrite = JSON.parse(p.writes.find(w => w.key === 'hp:a:highlights').after);
  const byId = Object.fromEntries(aWrite.map(h => [h.id, h]));
  check(A.highlights.present === 2 && byId.same && byId['pos-phone'] && !byId['pos-file'],
    'unit: the same id with the same content, and the same passage highlighted separately, are already present', A.highlights);
  check(p.conflicts.length === 2 && same(p.conflicts.map(c => c.key).sort(), ['a\nedited', 'a\npos-diff-file']) &&
    p.conflicts.find(c => c.key === 'a\nedited').phone.note === 'phone note' && p.conflicts.find(c => c.key === 'a\nedited').imported.note === 'file note',
    'unit: a different note on the same id, and a different style on the same passage, are conflicts with both versions', p.conflicts);
  check(byId.edited.note === 'phone note' && byId['pos-diff-phone'].style === 'underline' && A.highlights.replaced === 0,
    'unit: without a choice, conflicts keep this phone\'s version', byId.edited);
  check(byId.mine && byId.new?.note === 'why' && A.highlights.added === 4 && A.highlights.notes === 1,
    'unit: highlights only on this phone stay; new ones are added (4, 1 with a note)', A.highlights);
  check(byId.green?.color === 'hl-sea', 'unit: colours are mapped to this phone\'s (Green to the phone\'s same-hex colour)', byId.green);
  check(byId.moved?.color === 'hl-r' && !byId.dropped, 'unit: the file\'s own colour rules apply first (moved to Red; deleted there, so not imported)', [byId.moved, byId.dropped]);
  check(byId.loose?.unplaced === true, 'unit: an unplaced highlight is added, never matched by position', byId.loose);
  const aMarks = JSON.parse(p.writes.find(w => w.key === 'hp:a:bookmarks').after);
  check(A.bookmarks.present === 2 && A.bookmarks.added === 1 && aMarks.length === 2 && aMarks[1].at === 3000,
    'unit: bookmarks at the same spot (same time, or within 80 characters) are present; a new spot is added', A.bookmarks);
  check(A.opened === true && A.filled.length === 0 && !p.writes.some(w => /^hp:a:(last-chapter|font-scale|theme|word-counts)$/.test(w.key)),
    'unit: a book opened here keeps its place and settings; nothing else is filled', A);
  check(B.opened === false && same(B.filled, ['anchor-ch5.xhtml','last-chapter','search_history','theme']) && B.highlights.present === 1,
    'unit: a book never opened here gets its place, settings and search history; word counts are never imported', B);
  check(C.opened === false && same(C.filled, ['last-chapter','theme']) && p.writes.find(w => w.key === 'hp:c:theme').before === null,
    'unit: a re-imported book with a pending removal starts clean, so it takes the file\'s place and settings', C);
  check(p.writes.every(w => w.before === (SEED[w.key] ?? null) || /^hp:c:/.test(w.key)), 'unit: every write records the value it replaces', p.writes.map(w=>w.key));
  // Choosing the imported version.
  s = memory(SEED);
  const chosen = plan({...INPUT, choices:['a\nedited']});
  const chosenA = JSON.parse(chosen.writes.find(w => w.key === 'hp:a:highlights').after);
  const edited = chosenA.find(h => h.note === 'file note');
  check(edited && edited.id === 'edited' && chosenA.filter(h => h.id === 'edited').length === 1 && chosenA.find(h => h.id === 'pos-diff-phone').style === 'underline',
    'unit: choosing the imported version replaces this phone\'s, keeping its id; the other conflict keeps the phone\'s', chosenA.filter(h=>/edited|pos-diff/.test(h.id)));
  // Apply, idempotency and undo.
  const original = dump(memory(SEED));
  const r = JSON.parse(JSON.stringify(T.applyImport(s, chosen.writes)));
  check(r.ok === true && r.written === chosen.writes.length && chosen.writes.every(w => s.getItem(w.key) === w.after), 'unit: apply writes exactly the plan', r);
  const again = plan({...INPUT, removed: [], choices:['a\nedited']});
  check(again.ok && again.writes.length === 0, 'unit: importing the same file again changes nothing', again.writes.map(w=>w.key));
  const changedLater = memory(dump(s));
  const u = JSON.parse(JSON.stringify(T.undoImport(s, JSON.parse(JSON.stringify(chosen.undo)))));
  const undone = dump(s);
  check(u.ok && u.kept === 0 && same(undone, Object.fromEntries(Object.entries(original).filter(([k]) => !/^(hp|book):c:/.test(k)))),
    'unit: undo puts storage back exactly as before the import (the removed book\'s old data stays gone)', {u, diff: Object.keys(undone).filter(k => undone[k] !== original[k])});
  // Undo keeps later changes.
  const hl = JSON.parse(changedLater.getItem('hp:a:highlights'));
  hl.push(H('later', {start:200,end:205,text:'added after'}));
  hl.find(h => h.id === 'new').note = 'edited after';
  changedLater.setItem('hp:a:highlights', JSON.stringify(hl));
  changedLater.setItem('hp:b:theme', 'day');
  const u2 = JSON.parse(JSON.stringify(T.undoImport(changedLater, JSON.parse(JSON.stringify(chosen.undo)))));
  const hl2 = JSON.parse(changedLater.getItem('hp:a:highlights'));
  check(u2.kept === 2 && hl2.some(h => h.id === 'later') && hl2.find(h => h.id === 'new')?.note === 'edited after' &&
    !hl2.some(h => h.id === 'green') && hl2.find(h => h.id === 'edited').note === 'phone note' && changedLater.getItem('hp:b:theme') === 'day' &&
    changedLater.getItem('hp:b:last-chapter') === null,
    'unit: undo removes and restores only what is unchanged since; a later highlight, a later note edit and a later setting stay', {u2});
  check(changedLater.getItem('hp:c:theme') === null, 'unit: a list or value the import created is removed again', changedLater.getItem('hp:c:theme'));
  // apply refuses a stale plan, and rolls back a failing write.
  const stale = memory(SEED); stale.setItem('hp:a:highlights', '[]');
  check(same(T.applyImport(stale, chosen.writes), {ok:false, error:'changed'}) && stale.getItem('hp:a:bookmarks') === SEED['hp:a:bookmarks'],
    'unit: apply refuses a plan when storage changed since, writing nothing', null);
  const full = memory(SEED); let n = 0; const set = full.setItem; full.setItem = (k, v) => { if (++n === 3) throw Error('QuotaExceededError'); set(k, v); };
  const fr = T.applyImport(full, chosen.writes.filter(w => !/^hp:c:/.test(w.key)));
  check(fr.ok === false && same(dump(full), dump(memory(SEED))), 'unit: a write that fails midway rolls back the ones before it', {fr});
  // Validation and unreadable phone data.
  const bad = (storage, label, want) => { const q = memory(SEED); let e; try { T.importPlan(q, {...INPUT, books:[{id:'a', title:'Alpha', storage}]}); } catch (x) { e = x.message; }
    check(e && e.includes(want), `unit: ${label} stops the whole import before anything is written`, e); };
  bad({highlights: JSON.stringify([{id:'x', ch:'one', start:0, end:1, text:'t', color:'hl-y'}])}, 'a damaged highlight', 'highlight 1 is not valid');
  bad({highlights: '{"not":"a list"}'}, 'highlights that are not a list', 'highlights are not valid');
  bad({bookmarks: JSON.stringify([{ch:1, anchor:{offset:'x'}}])}, 'a damaged bookmark', 'bookmark 1 is not valid');
  bad({'bad\u0001key': 'x'}, 'a key with a control character', 'not valid');
  bad({theme: 5}, 'a value that is not text', 'not valid');
  const broken = memory({...SEED, 'hp:b:highlights': '{broken'});
  const bp = JSON.parse(JSON.stringify(T.importPlan(broken, JSON.parse(JSON.stringify(INPUT)))));
  check(bp.ok && same(bp.skipped, ['b']) && !bp.books.some(b => b.id === 'b') && !bp.writes.some(w => /^hp:b:/.test(w.key)),
    'unit: a book whose saved data on this phone can\'t be read is skipped and listed', bp.skipped);
}

// The app's scripts, assembled from DataImport.kt's own literal parts.
const kt = fs.readFileSync(path.join(root, 'bookshelf-app/app/src/main/java/com/bookshelf/reader/DataImport.kt'), 'utf8');
function appScript(name, data) {
  const wrap = kt.match(/private fun wrap\(call: String\) =\s*"(.*?)\$call(.*?)"\n/s);
  const call = kt.match(new RegExp(`fun ${name}\\([^)]*\\) = wrap\\("(.*?)\\$\\{JSONObject\\.quote\\([a-z]+\\.toString\\(\\)\\)\\}(.*?)"\\)`));
  if (!wrap || !call) return null;
  return wrap[1].replace(/\\"/g,'"') + call[1] + JSON.stringify(JSON.stringify(data)) + call[2] + wrap[2].replace(/\\"/g,'"');
}

(async()=>{
  const copies = ['HP-Library','original-theme','bookshelf-app/app/src/main/assets/engine'].map(d=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,d,'annotation-tools.js'))).digest('hex'));
  check(new Set(copies).size === 1, 'the three engine copies of annotation-tools.js are identical', copies);
  unitChecks();
  const planned = appScript('planScript', INPUT);
  check(planned && planned.startsWith('JSON.stringify((()=>{try{return AnnotationTools.importPlan(localStorage,JSON.parse("') && appScript('applyScript', []) && appScript('undoScript', {}),
    'the app\'s plan, apply and undo scripts are found in DataImport.kt', planned && planned.slice(0, 120));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base = `http://127.0.0.1:${server.address().port}/engine/annotation-store.html`;
  const browser = await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
  try {
    const page = await browser.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base);
    await page.evaluate(seed => { localStorage.clear(); for (const [k,v] of Object.entries(seed)) localStorage.setItem(k,v); }, SEED);
    await page.reload(); await page.waitForLoadState('load');
    const all = () => page.evaluate(() => Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).sort().map(k=>[k,localStorage.getItem(k)])));
    const run = async script => { try { return JSON.parse(await page.evaluate(script)); } catch (_) { return null; } };
    const p = planned ? await run(planned) : null;
    check(p?.ok === true && p.conflicts.length === 2 && p.writes.length > 0, 'page: the app\'s plan script returns the plan', p && {ok:p.ok, error:p.error});
    const choose = p?.ok ? await run(appScript('planScript', {...INPUT, removed: [], choices: ['a\nedited']})) : null;
    const applied = choose?.ok ? await run(appScript('applyScript', choose.writes)) : null;
    const afterApply = await all();
    check(applied?.ok === true && choose.writes.every(w => afterApply[w.key] === w.after), 'page: the app\'s apply script writes the plan', applied);
    const again = await run(appScript('planScript', {...INPUT, removed: [], choices: ['a\nedited']}));
    check(again?.ok && again.writes.length === 0, 'page: importing again changes nothing', again?.writes?.length);
    // Undo with a record that went through the app's JSON (org.json reorders object keys; strings are kept exactly).
    const shuffled = choose?.ok ? JSON.parse(JSON.stringify(choose.undo, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)) : {};
    const u = await run(appScript('undoScript', shuffled));
    const afterUndo = await all();
    const expected = Object.fromEntries(Object.entries(SEED).filter(([k]) => !/^(hp|book):c:/.test(k)).sort(([a],[b])=>a<b?-1:a>b?1:0));
    check(u?.ok && u.kept === 0 && same(afterUndo, expected), 'page: the app\'s undo script puts storage back exactly as before', {u, diff: Object.keys({...afterUndo, ...expected}).filter(k => afterUndo[k] !== expected[k])});
    const bad = await run(appScript('planScript', {...INPUT, books:[{id:'a', title:'Alpha', storage:{highlights:'nope'}}]}));
    check(bad?.ok === false && /Alpha/.test(bad.error) && same(await all(), expected), 'page: a damaged file answers ok:false with the reason and writes nothing', bad);
    check(!errors.length, 'page: no page errors', errors);
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r=>r.passed).length;
  console.log(`\n${passed} passed, ${results.length-passed} failed`);
  fs.writeFileSync(path.join(out,'results.json'), JSON.stringify({ref:ref||'working tree',passed,failed:results.length-passed,results},null,1));
  process.exit(results.length===passed?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
