#!/usr/bin/env node
// Settings' Import data (27 Nov 2026): the storage page plans a merge of an
// exported file into this phone's storage without writing, applies it only if
// nothing changed meanwhile, and undoes it keeping anything changed since.
// User decisions: merge only; conflicts are chosen; a passage highlighted on
// both phones is one highlight; place and settings fill only unopened books.
// Another edition (27 Nov, step 4): highlights are found by their text in this
// phone's edition, read by the storage page, and placed only where the text
// appears exactly once; the rest, and bookmarks and place, are listed.
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_IMPORT_OUT || 'verification/sol-validation/data-import-edition-2026-11-27/browser');
fs.mkdirSync(out, {recursive:true});
const ref = process.env.SOL_READER_REF;
const engine = name => ref ? execFileSync('git', ['show', `${ref}:HP-Library/${name}`], {cwd:root}) : fs.readFileSync(path.join(root, 'HP-Library', name));
const tools = engine('annotation-tools.js');
// A small book on "this phone": an edition with a nav page and three sections.
const xhtml = body => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{color:red}</style></head>\n<body>\n${body}\n</body></html>`;
const BOOK = {
  'META-INF/container.xml': '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  'OEBPS/content.opf': '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Other</dc:title><dc:creator>Ann</dc:creator><dc:identifier>urn:o</dc:identifier></metadata>' +
    '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c0" href="Text/c0.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="Text/c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="Text/c2.xhtml" media-type="application/xhtml+xml"/></manifest>' +
    '<spine><itemref idref="c0"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>',
  'OEBPS/nav.xhtml': xhtml('<nav epub:type="toc" xmlns:epub="http://www.idpf.org/2007/ops"><ol><li><a href="Text/c1.xhtml">One</a></li><li><a href="Text/c2.xhtml">Two</a></li></ol></nav>'),
  'OEBPS/Text/c0.xhtml': xhtml('<h1>Title page</h1>'),
  'OEBPS/Text/c1.xhtml': xhtml('<p>It was a bright <em>cold</em> day in April, and the clocks were striking thirteen.</p>\n  <p>He said \u201chello\u201d to the man.</p>\n<p>The end. The end.</p><script>var x = "Not in this edition";</script>'),
  'OEBPS/Text/c2.xhtml': xhtml('<p>Another chap\u00adter with a once-only line. The end.</p>'),
};
const server = http.createServer((req,res)=>{
  const u = new URL(req.url, 'http://localhost');
  const name = u.pathname.replace(/^\/engine\//, '');
  if (['annotation-tools.js','reading-layout.js','book-content.js','annotation-store.html'].includes(name)) {
    let body; try { body = engine(name); } catch (_) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', name.endsWith('.html') ? 'text/html' : 'text/javascript'); return res.end(body);
  }
  const book = u.pathname.match(/^\/book\/o\/(.+)$/);
  if (book && BOOK[decodeURIComponent(book[1])] !== undefined) { res.setHeader('Content-Type','text/plain; charset=utf-8'); return res.end(BOOK[decodeURIComponent(book[1])]); }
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

// Another edition: this phone's section texts as the storage page reads them.
const TEXTS = ['Title page', 'It was a bright cold day in April, and the clocks were striking thirteen.\n  He said \u201chello\u201d to the man.\n The end. The end.',
  'Another chap\u00adter with a once-only line. The end.'];
const E = (id, o={}) => ({id, ch:4, pid:'p1', start:10, end:20, color:'hl-y', ...o});
const FILE_O = [E('once', {text:'It was a bright cold day in April'}), E('quotes', {text:'He said "hello" to the man.'}),
  E('soft', {text:'Another chapter with a once-only line', note:'why'}), E('twice', {text:'The end.'}), E('none', {text:'Not in this edition'}),
  E('known', {text:'It was'}), E('known2', {text:'It was', note:'file note'}), E('sep-file', {text:'the clocks were striking thirteen'}),
  E('loose', {text:'once-only line', unplaced:true, ch:-1, pid:'document', start:0, end:0})];
const PHONE_O = [{id:'known', ch:1, pid:'document', start:0, end:6, text:'It was', color:'hl-y'},
  {id:'known2', ch:1, pid:'document', start:0, end:6, text:'It was', color:'hl-y', note:'phone note'},
  {id:'sep-phone', ch:1, pid:'document', start:40, end:73, text:'the clocks were striking thirteen', color:'hl-y'}];
const SEED_O = {'hp:o:highlights': JSON.stringify(PHONE_O), 'hp:o:last-chapter': '1'};
const INPUT_O = {removed: [], palette: FILE_PALETTE, colours: {'hl-y':'hl-y'}, choices: [],
  books: [{id:'o', title:'Other', edition:'other', storage:{highlights: JSON.stringify(FILE_O), bookmarks: JSON.stringify([MARK(), MARK({ch:1})]),
    'last-chapter':'2', theme:'night', 'word-counts':'{"v":1}'}}]};

function editionChecks() {
  const ctx = {module:{exports:{}}}; vm.createContext(ctx); vm.runInContext(String(tools), ctx);
  const T = ctx.module.exports;
  check(typeof T.findOnce === 'function', 'edition unit: AnnotationTools.findOnce exists', Object.keys(T));
  if (typeof T.findOnce !== 'function') return;
  const hays = TEXTS.map(t => T.normalize(t));
  check(T.findOnce(hays, 'The end.').found === 2 && T.findOnce(hays, 'nowhere').found === 0 && T.findOnce(hays, '  ').found === 0 &&
    same(T.findOnce(hays, 'bright cold'), {found:1, ch:1, start:9, end:20}),
    'edition unit: a passage is found once (with its place), more than once, or not at all', T.findOnce(hays, 'bright cold'));
  let s = memory(SEED_O);
  const plan = (input, editions = {o:{texts:TEXTS}}) => JSON.parse(JSON.stringify(T.importPlan(s, JSON.parse(JSON.stringify(input)), editions)));
  const p = plan(INPUT_O);
  const O = p.books[0], after = JSON.parse(p.writes.find(w => w.key === 'hp:o:highlights')?.after || '[]'), byId = Object.fromEntries(after.map(h => [h.id, h]));
  check(p.ok && O.edition === 'other' && same(p.writes.map(w => w.key), ['hp:o:highlights']),
    'edition unit: only highlights are written for another edition', p.writes.map(w => w.key));
  const placed = ['once','quotes','soft','loose'].map(id => byId[id]);
  check(placed.every(h => h && h.pid === 'document' && !h.unplaced && TEXTS[h.ch].slice(h.start, h.end) === h.text && h.anchorQuote === h.text) &&
    same(placed.map(h => [h.ch, h.start, h.end]), [[1,0,33],[1,76,103],[2,0,38],[2,24,38]]),
    'edition unit: highlights found once are placed there, with this edition\'s text as their text and anchor', placed.map(h => h && [h.id, h.ch, h.start, h.end, h.text]));
  check(byId.quotes.text === 'He said \u201chello\u201d to the man.' && byId.soft.text.includes('\u00ad') && byId.soft.note === 'why' && byId.loose.text === 'once-only line',
    'edition unit: quote marks, spacing and soft hyphens may differ between editions; notes come along; an unplaced highlight is placed too', [byId.quotes.text, byId.soft.text]);
  check(same(O.highlights.missed, [{text:'The end.', found:2}, {text:'Not in this edition', found:0}]) && !byId.twice && !byId.none,
    'edition unit: a passage found more than once, or not at all, is not imported and is listed', O.highlights.missed);
  check(O.highlights.present === 2 && !byId['sep-file'] && byId['sep-phone'] && byId.known.start === 0 && byId.known.end === 6,
    'edition unit: the same id, or a highlight here on the same text, with the same colour, style and note is already present', O.highlights);
  check(p.conflicts.length === 1 && p.conflicts[0].key === 'o\nknown2' && p.conflicts[0].phone.note === 'phone note' && p.conflicts[0].imported.note === 'file note' &&
    byId.known2.note === 'phone note', 'edition unit: a different note is a conflict; without a choice this phone\'s is kept', p.conflicts);
  check(O.highlights.added === 4 && O.highlights.notes === 1 && same(O.left, {bookmarks:2, place:true}) && O.filled.length === 0 && O.bookmarks.added === 0,
    'edition unit: counts, and the bookmarks and place left with the other edition (word counts aside)', {h:O.highlights, left:O.left});
  s = memory(SEED_O);
  const chosen = plan({...INPUT_O, choices:['o\nknown2']});
  const k2 = JSON.parse(chosen.writes[0].after).find(h => h.id === 'known2');
  check(k2.note === 'file note' && k2.ch === 1 && k2.start === 0 && k2.end === 6 && k2.text === 'It was' && chosen.books[0].highlights.replaced === 1,
    'edition unit: choosing the imported version takes its colour, style and note onto this phone\'s place', k2);
  const original = dump(memory(SEED_O));
  const r = JSON.parse(JSON.stringify(T.applyImport(s, chosen.writes)));
  const again = plan({...INPUT_O, choices:['o\nknown2']});
  check(r.ok && again.ok && again.writes.length === 0 && again.books[0].highlights.present === 7,
    'edition unit: importing the same file again changes nothing (placed highlights are found by id)', again.books[0]?.highlights);
  const u = JSON.parse(JSON.stringify(T.undoImport(s, JSON.parse(JSON.stringify(chosen.undo)))));
  check(u.ok && u.kept === 0 && same(dump(s), original), 'edition unit: undo puts storage back exactly as before', {u});
  // The edition's text is needed only when something must be placed.
  s = memory(SEED_O);
  const byIdOnly = {...INPUT_O, books:[{...INPUT_O.books[0], storage:{highlights: JSON.stringify([E('known', {text:'It was'})])}}]};
  let ok = null; try { ok = plan(byIdOnly, {}); } catch (_) {}
  let refused; try { plan(INPUT_O, {}); } catch (e) { refused = e.message; }
  check(ok?.ok && ok.books[0].highlights.present === 1 && /Other.*hasn't been read/.test(refused || ''),
    'edition unit: without this edition\'s text, a highlight to place stops the import (one found by id doesn\'t need it)', refused);
}

// Tags (29 Nov): a highlight that differs only in its tags is a conflict that
// shows both sides' tags; the same tags in another order or case are the same.
const PHONE_T = [H('t-drop', {tags:['Reaction'], x:{chapter:3, tag:'#Alpha'}}), H('t-case', {start:10,end:15,text:'world',tags:['Reaction','funny']}),
  H('t-add', {start:20,end:25,text:'again'}), H('t-pos-phone', {start:30,end:35,text:'fifth',tags:['Idea']})];
const FILE_T = [H('t-drop', {x:{chapter:3, tag:'#Alpha'}}), H('t-case', {start:10,end:15,text:'world',tags:['Funny','reaction']}),
  H('t-add', {start:20,end:25,text:'again',tags:['  #Reaction ','reaction','Quote']}), H('t-pos-file', {start:30,end:35,text:'fifth',tags:['Question']}),
  H('t-new', {start:40,end:45,text:'sixth',note:'ha',tags:['Reaction'],x:{chapter:3, tag:'#Alpha'}}), H('t-empty', {start:50,end:55,text:'seventh',tags:[' # ']})];
const SEED_T = {'hp:t:highlights': JSON.stringify(PHONE_T), 'hp:t:last-chapter': '1'};
const INPUT_T = {removed: [], palette: FILE_PALETTE, colours: {'hl-y':'hl-y'}, choices: [], books: [{id:'t', title:'Tagged', storage:{highlights: JSON.stringify(FILE_T)}}]};
const PHONE_Q = [{id:'q-phone', ch:1, pid:'document', start:0, end:6, text:'It was', color:'hl-y', tags:['Reaction'], x:{chapter:1, tag:'#Other'}},
  {id:'q-case', ch:1, pid:'document', start:40, end:73, text:'the clocks were striking thirteen', color:'hl-y', tags:['Idea','Quote']},
  {id:'q-hello', ch:1, pid:'document', start:76, end:103, text:'He said \u201chello\u201d to the man.', color:'hl-y', tags:['Reaction']}];
const FILE_Q = [E('q-file', {text:'It was', tags:['Funny'], x:{chapter:4, tag:'#Other'}}), E('q-case2', {text:'the clocks were striking thirteen', tags:['quote','IDEA']}),
  E('q-none', {text:'He said "hello" to the man.'})];
const SEED_Q = {'hp:q:highlights': JSON.stringify(PHONE_Q)};
const INPUT_Q = {removed: [], palette: FILE_PALETTE, colours: {'hl-y':'hl-y'}, choices: [], books: [{id:'q', title:'Quoted', edition:'other', storage:{highlights: JSON.stringify(FILE_Q)}}]};

function tagChecks() {
  const ctx = {module:{exports:{}}}; vm.createContext(ctx); vm.runInContext(String(tools), ctx);
  const T = ctx.module.exports;
  let s = memory(SEED_T);
  const plan = (input, editions) => JSON.parse(JSON.stringify(T.importPlan(s, JSON.parse(JSON.stringify(input)), editions)));
  const p = plan(INPUT_T), R = p.books[0], conflict = key => p.conflicts.find(c => c.key === key);
  const after = JSON.parse(p.writes.find(w => w.key === 'hp:t:highlights')?.after || '[]'), byId = Object.fromEntries(after.map(h => [h.id, h]));
  check(R.highlights.present === 1 && R.highlights.conflicts === 3 && same(p.conflicts.map(c => c.key).sort(), ['t\nt-add', 't\nt-drop', 't\nt-pos-file']),
    'tags unit: a highlight that differs only in its tags is a conflict (on the same id, or on the same passage made on each phone); the same tags in another order or case are already present', {h:R.highlights, keys:p.conflicts.map(c => c.key)});
  check(same(conflict('t\nt-drop')?.phone.tags, ['Reaction']) && same(conflict('t\nt-drop')?.imported.tags, []) &&
    same(conflict('t\nt-add')?.phone.tags, []) && same(conflict('t\nt-add')?.imported.tags, ['Reaction','Quote']) &&
    same(conflict('t\nt-pos-file')?.phone.tags, ['Idea']) && same(conflict('t\nt-pos-file')?.imported.tags, ['Question']),
    'tags unit: each conflict lists both sides\' tags, tidied as the reader shows them', p.conflicts.map(c => [c.key, c.phone.tags, c.imported.tags]));
  check(same(byId['t-drop']?.tags, ['Reaction']) && byId['t-add'] && byId['t-add'].tags === undefined && same(byId['t-pos-phone']?.tags, ['Idea']),
    'tags unit: without a choice, this phone\'s tags are kept', [byId['t-drop'], byId['t-add']]);
  check(same(byId['t-new']?.tags, ['Reaction']) && same(byId['t-new']?.x, {chapter:3, tag:'#Alpha'}) && byId['t-empty'] && !('tags' in byId['t-empty']) && R.highlights.added === 2,
    'tags unit: a new highlight comes with its tags and its Post to X details; tags that tidy to nothing are dropped', [byId['t-new'], byId['t-empty']]);
  s = memory(SEED_T);
  const chosen = plan({...INPUT_T, choices:['t\nt-drop', 't\nt-add']});
  const ch = Object.fromEntries(JSON.parse(chosen.writes[0].after).map(h => [h.id, h]));
  check(!('tags' in ch['t-drop']) && same(ch['t-drop'].x, {chapter:3, tag:'#Alpha'}) && same(ch['t-add'].tags, ['Reaction','Quote']) && chosen.books[0].highlights.replaced === 2,
    'tags unit: choosing the imported version takes its tags (none, or tidied ones)', [ch['t-drop'], ch['t-add']]);
  T.applyImport(s, chosen.writes);
  const again = plan({...INPUT_T, choices:['t\nt-drop', 't\nt-add']});
  check(again.ok && again.writes.length === 0 && again.books[0].highlights.present === 5 && again.conflicts.length === 1,
    'tags unit: importing the same file again changes nothing (only the conflict not chosen remains)', again.books[0]?.highlights);
  // Tags that aren't a list of text stop the import.
  const refuse = (tags, label) => { let e; try { T.importPlan(memory(SEED_T), {...INPUT_T, books:[{id:'t', title:'Tagged', storage:{highlights: JSON.stringify([H('bad', {tags})])}}]}); } catch (x) { e = x.message; }
    check(/highlight 1 is not valid/.test(e || ''), `tags unit: ${label} stops the whole import`, e); };
  refuse('Reaction', 'tags that are not a list');
  refuse(['Reaction', 5], 'a tag that is not text');
  // Another edition.
  s = memory(SEED_Q);
  const q = plan(INPUT_Q, {q:{texts:TEXTS}}), Q = q.books[0];
  const qc = q.conflicts.find(c => c.key === 'q\nq-file'), qn = q.conflicts.find(c => c.key === 'q\nq-none');
  check(Q.highlights.present === 1 && q.conflicts.length === 2 && same(qc?.phone.tags, ['Reaction']) && same(qc?.imported.tags, ['Funny']) &&
    same(qn?.phone.tags, ['Reaction']) && same(qn?.imported.tags, []),
    'edition tags unit: another edition\'s highlight on the same text with other tags is a conflict listing both; the same tags in another order or case are present', {h:Q.highlights, c:q.conflicts.map(c => [c.key, c.phone.tags, c.imported.tags])});
  s = memory(SEED_Q);
  const qChosen = plan({...INPUT_Q, choices:['q\nq-file', 'q\nq-none']}, {q:{texts:TEXTS}});
  const qh = Object.fromEntries(JSON.parse(qChosen.writes[0].after).map(h => [h.id, h]));
  check(same(qh['q-phone']?.tags, ['Funny']) && same(qh['q-phone'].x, {chapter:1, tag:'#Other'}) && qh['q-phone'].start === 0 && qh['q-phone'].ch === 1 &&
    qh['q-hello'] && !('tags' in qh['q-hello']) && !qh['q-file'] && !qh['q-none'],
    'edition tags unit: choosing the imported version takes its tags; the place and the Post to X chapter stay this edition\'s', [qh['q-phone'], qh['q-hello']]);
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
  const files = ['annotation-tools.js','book-content.js','annotation-library.js','annotation-store.html'];
  const copies = files.map(f => ['HP-Library','original-theme','bookshelf-app/app/src/main/assets/engine'].map(d=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,d,f))).digest('hex')));
  check(copies.every(c => new Set(c).size === 1), 'the three engine copies of annotation-tools.js, book-content.js, annotation-library.js and annotation-store.html are identical', copies);
  unitChecks();
  editionChecks();
  tagChecks();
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
    // Another edition, read by the storage page from the book's files.
    const editionsScript = appScript('editionsScript', ['o', 'broken']);
    const forget = kt.match(/fun forgetEditionsScript\(\) = wrap\("(.*?)"\)/);
    const wrapParts = kt.match(/private fun wrap\(call: String\) =\s*"(.*?)\$call(.*?)"\n/s);
    const forgetScript = forget && wrapParts && wrapParts[1].replace(/\\"/g,'"') + forget[1] + wrapParts[2].replace(/\\"/g,'"');
    check(editionsScript && forgetScript, 'the app\'s editions scripts are found in DataImport.kt', null);
    await page.evaluate(seed => { localStorage.clear(); for (const [k,v] of Object.entries(seed)) localStorage.setItem(k,v); }, SEED_O);
    let states = null;
    for (let i = 0; i < 100 && editionsScript; i++) {
      states = await run(editionsScript);
      if (!states?.ok || !states.books.some(b => b.state === 'reading')) break;
      await new Promise(r => setTimeout(r, 50));
    }
    check(same(states?.books?.map(b => [b.id, b.state]), [['o','ready'],['broken','failed']]) && states.books[1].error,
      'page: the app\'s editions script reads this phone\'s edition (and reports a book it can\'t read)', states);
    // The texts, counted independently: body text outside script/style/noscript/[data-reader-ignore].
    const texts = await page.evaluate(book => Object.keys(book).filter(k => /Text\/c\d/.test(k)).sort().map(k => {
      const doc = new DOMParser().parseFromString(book[k], 'application/xhtml+xml'), w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      let t = ''; while (w.nextNode()) if (!w.currentNode.parentElement.closest('script,style,noscript,[data-reader-ignore]')) t += w.currentNode.textContent;
      return t; }), BOOK);
    const held = await page.evaluate(() => window.BookContent?.editions?.o?.texts || null);
    check(same(held, texts), 'page: the texts held are each section\'s text as the reader counts it', {held, texts});
    const planO = await run(appScript('planScript', INPUT_O));
    const placedO = planO?.ok ? JSON.parse(planO.writes[0].after).filter(h => h.anchorQuote) : [];
    check(planO?.ok && placedO.length === 4 && placedO.every(h => texts[h.ch].slice(h.start, h.end) === h.text) &&
      same(planO.books[0].highlights.missed.map(m => m.found), [2, 0]),
      'page: the app\'s plan script places highlights found once in the served book; the script\'s "Not in this edition" doesn\'t count', planO && (planO.error || planO.books));
    const appliedO = planO?.ok ? await run(appScript('applyScript', planO.writes)) : null;
    const againO = await run(appScript('planScript', INPUT_O));
    check(appliedO?.ok && againO?.ok && againO.writes.length === 0, 'page: apply, then importing again changes nothing', againO && (againO.error || againO.writes.length));
    const undoneO = planO?.ok ? await run(appScript('undoScript', planO.undo)) : null;
    const backO = await all();
    check(undoneO?.ok && same(backO, Object.fromEntries(Object.entries(SEED_O).sort())), 'page: undo puts this book back exactly as before', undoneO);
    const forgot = forgetScript ? await run(forgetScript) : null;
    const lost = await run(appScript('planScript', INPUT_O));
    check(forgot?.ok && lost?.ok === false && /hasn't been read/.test(lost.error) && same(await all(), Object.fromEntries(Object.entries(SEED_O).sort())),
      'page: once forgotten, a plan that needs the text answers ok:false and writes nothing', lost);
    check(!errors.length, 'page: no page errors', errors);
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r=>r.passed).length;
  console.log(`\n${passed} passed, ${results.length-passed} failed`);
  fs.writeFileSync(path.join(out,'results.json'), JSON.stringify({ref:ref||'working tree',passed,failed:results.length-passed,results},null,1));
  process.exit(results.length===passed?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
