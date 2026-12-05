/* Pensieve annotation interchange and palette rules. No reader/application code
 * is taken from Lithium; its HTML structure is treated as an external format. */
"use strict";
(function (host) {
  const defaults = [
    {id:'hl-y',name:'Yellow',hex:'#f7ed7c'}, {id:'hl-g',name:'Green',hex:'#adf77c'},
    {id:'hl-t',name:'Turquoise',hex:'#44ffc7'}, {id:'hl-b',name:'Blue',hex:'#7cc6f7'},
    {id:'hl-r',name:'Coral',hex:'#f77c7c'}, {id:'hl-v',name:'Lavender',hex:'#b699ff'},
    {id:'hl-p',name:'Pink',hex:'#ff75b7'}
  ];
  const hex = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : null;
  function palette(input) {
    if (typeof input === 'string') input = JSON.parse(input);
    if (!input) return {version:1,colors:defaults.map(c=>({...c})),rules:{}};
    if (input.version!==1 || !Array.isArray(input.colors) || !input.colors.length || input.colors.length>64) throw Error('Invalid colour settings');
    const ids=new Set();
    const colors=input.colors.map(c=>{
      if (!/^hl-[a-z0-9-]{1,80}$/.test(c.id||'') || ids.has(c.id) || !hex(c.hex) || typeof c.name!=='string' || !c.name.trim() || c.name.length>80) throw Error('Invalid colour entry');
      ids.add(c.id);return {id:c.id,name:c.name.trim(),hex:hex(c.hex)};
    });
    const rules={};
    for(const [from,to] of Object.entries(input.rules||{})) {
      if (!/^hl-[a-z0-9-]{1,80}$/.test(from) || (to!==null && !ids.has(to))) throw Error('Invalid colour replacement');
      rules[from]=to;
    }
    if(colors.some(c=>Object.hasOwn(rules,c.id))) throw Error('A removed colour cannot remain in the picker');
    return {version:1,colors,rules};
  }
  function migrate(records, config) {
    return records.flatMap(h=>{
      const replacement=config.rules[h.color];
      if (replacement===null) return [];
      return [replacement ? {...h,color:replacement} : h];
    });
  }
  function migrateStorage(storage, config) {
    if(!Object.keys(config.rules).length)return 0;
    let changed=0,failed=0;
    const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>/^hp:.+:highlights$/.test(k||''));
    for(const key of keys) {
      try {
      const before=JSON.parse(storage.getItem(key)||'[]');
      if(!Array.isArray(before)) throw Error('Invalid stored annotations');
      const after=migrate(before,config);
      if(JSON.stringify(before)!==JSON.stringify(after)) {storage.setItem(key,JSON.stringify(after));changed++;}
      } catch(_) {failed++;}
    }
    if(failed)throw Error(`${failed} books could not be updated; their saved annotations were retained`);
    return changed;
  }
  /* Books removed from the library lose their data: positions, bookmarks,
   * highlights and notes, per-book settings (hp:<id>:…) and the book's own
   * script storage (book:<id>:…). The app keeps the removed ids and hands
   * them over once (taking clears its list); pages call this before they
   * read storage, so a re-imported copy with the same id starts clean. */
  function purgeRemovedBooks(storage, native) {
    let ids;
    try { ids = JSON.parse(native?.takeRemovedBooks?.() || '[]'); } catch (_) { return 0; }
    if (!Array.isArray(ids)) return 0;
    const prefixes = ids.filter(id => typeof id === 'string' && id && !id.includes(':'))
      .flatMap(id => ['hp:' + id + ':', 'book:' + id + ':']);
    if (!prefixes.length) return 0;
    const keys = Array.from({length: storage.length}, (_, i) => storage.key(i))
      .filter(k => k && prefixes.some(p => k.startsWith(p)));
    for (const k of keys) storage.removeItem(k);
    return keys.length;
  }
  /* Settings' Export data: each library book's reader data exactly as stored
   * (hp:<id>:<suffix> → raw string), keyed by book id, then by suffix in
   * sorted order. Removals still pending (`removed`) are applied first, so a
   * re-imported book can't carry its removed copy's data into the file.
   * Left out: word counts, which are rebuilt from the book; the book's own
   * script storage (book:<id>:…); and app-wide keys, which aren't exported. */
  function exportBookData(storage, ids, removed) {
    purgeRemovedBooks(storage, {takeRemovedBooks: () => JSON.stringify(Array.isArray(removed) ? removed : [])});
    const wanted = new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && id && !id.includes(':')));
    const found = {};
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i), m = /^hp:([^:]+):(.+)$/.exec(key || '');
      if (!m || !wanted.has(m[1]) || m[2] === 'word-counts') continue;
      const value = storage.getItem(key);
      if (typeof value !== 'string') continue;
      (found[m[1]] = found[m[1]] || {})[m[2]] = value;
    }
    const books = {};
    for (const id of Object.keys(found).sort()) {
      books[id] = {};
      for (const suffix of Object.keys(found[id]).sort()) books[id][suffix] = found[id][suffix];
    }
    return books;
  }
  /* Settings' Import data merges an exported file into this phone's storage;
   * it never deletes and never overwrites a value without a choice.
   *
   * importPlan only reads. For each matched book it merges highlights and
   * bookmarks record by record, and fills in everything else (reading place,
   * book settings, search history) only for a book never opened on this
   * phone, and only where the phone has no value. It returns the exact
   * writes, the conflicts to choose, counts for the preview and what Undo
   * needs. A book that is another edition of one here takes only its
   * highlights: each is found by its text in this phone's edition (`editions`,
   * read by BookContent.readEditions) and placed only where that text appears
   * exactly once in the book; the rest are listed, not imported.
   * applyImport writes the plan only if nothing changed meanwhile;
   * undoImport takes back what an import added or changed, keeping anything
   * changed since. */
  const RECORD_KEYS = ['highlights', 'bookmarks'];
  const isInt = Number.isSafeInteger;
  const isRecord = r => !!r && typeof r === 'object' && !Array.isArray(r);
  const validHighlight = h => isRecord(h) && typeof h.id === 'string' && h.id.length > 0 && h.id.length <= 200 &&
    isInt(h.ch) && isInt(h.start) && isInt(h.end) && typeof h.text === 'string' && h.text.length <= 200000 &&
    typeof h.color === 'string' && h.color.length <= 100 && (h.pid === undefined || typeof h.pid === 'string') &&
    (h.note === undefined || h.note === null || (typeof h.note === 'string' && h.note.length <= 200000)) &&
    (h.style === undefined || h.style === 'highlight' || h.style === 'underline') &&
    (h.sourceId === undefined || typeof h.sourceId === 'string') &&
    (h.tags === undefined || (Array.isArray(h.tags) && h.tags.length <= 100 && h.tags.every(t => typeof t === 'string' && t.length <= 1000)));
  const validBookmark = b => isRecord(b) && isInt(b.ch) && (b.y === undefined || typeof b.y === 'number') &&
    (b.anchor === undefined || b.anchor === null || (isRecord(b.anchor) && typeof b.anchor.offset === 'number')) &&
    (b.t === undefined || typeof b.t === 'string') && (b.at === undefined || typeof b.at === 'number') &&
    (b.page === undefined || (isInt(b.page) && b.page >= 0));
  // A highlight's tags, tidied as the reader shows them; compared ignoring order and case.
  const tagsOf = h => Array.isArray(h.tags) ? tagList(h.tags.filter(t => typeof t === 'string')) : [];
  const tagsKey = h => tagsOf(h).map(t => t.toLocaleLowerCase()).sort().join('\n');
  const tidyTags = h => { if (h.tags === undefined) return h; const next = {...h}, tags = tagsOf(h); if (tags.length) next.tags = tags; else delete next.tags; return next; };
  // What a reader sees: the same text, note, tags, colour, style and place.
  const highlightContent = h => JSON.stringify([h.text, h.note || '', h.color, h.style || 'highlight', h.ch, h.pid ?? null, h.start, h.end, !!h.unplaced, tagsKey(h)]);
  // The same annotation: same id or source id, or exactly the same text position (made separately on each phone).
  const sameHighlight = (p, f) => p.id === f.id || (!!f.sourceId && p.sourceId === f.sourceId) ||
    (!f.unplaced && !p.unplaced && p.ch === f.ch && (p.pid ?? null) === (f.pid ?? null) && p.start === f.start && p.end === f.end);
  // The reader's own rule for "a bookmark is already here". With no text anchor
  // (an illustration), a page-turning bookmark is its page, a scrolling one its scroll.
  const sameBookmark = (p, f) => p.ch === f.ch && ((f.at !== undefined && p.at === f.at) ||
    (p.anchor && f.anchor ? Math.abs(p.anchor.offset - f.anchor.offset) < 80 : !p.anchor && !f.anchor &&
      (p.page != null || f.page != null ? p.page === f.page : Math.abs((p.y || 0) - (f.y || 0)) < 300)));
  // Another edition: what a reader sees apart from the place, which is this phone's.
  const editionContent = h => JSON.stringify([h.note || '', h.color, h.style || 'highlight', tagsKey(h)]);
  const quoteKey = text => normalize(String(text || '')).text.trim();
  // Where a passage appears in a book's sections: {found: 0, 1 or 2 (two or more)}, with the place when once.
  function findOnce(hays, quote) {
    const needle = quoteKey(quote);
    if (!needle) return {found: 0};
    let found = 0, hit = null;
    for (let ch = 0; ch < hays.length && found < 2; ch++)
      for (const m of findMatches(hays[ch], needle, 2 - found)) { found++; hit = {ch, start: m.start, end: m.end}; }
    return found === 1 ? {found, ...hit} : {found};
  }
  function bookKeys(storage, id) {
    const prefix = 'hp:' + id + ':', found = {};
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(prefix)) found[key.slice(prefix.length)] = storage.getItem(key);
    }
    return found;
  }
  function importPlan(storage, input, editions) {
    purgeRemovedBooks(storage, {takeRemovedBooks: () => JSON.stringify(Array.isArray(input.removed) ? input.removed : [])});
    const filePalette = palette(input.palette), colours = isRecord(input.colours) ? input.colours : {};
    const chosen = new Set(Array.isArray(input.choices) ? input.choices : []);
    const books = [], conflicts = [], writes = [], undo = {keys: [], records: []}, skipped = [];
    for (const book of input.books) {
      const name = book.title || book.id;
      if (typeof book.id !== 'string' || !book.id || book.id.includes(':') || !isRecord(book.storage)) throw Error(`“${name}” is not valid in this file`);
      const file = book.storage;
      if (Object.entries(file).some(([k, v]) => typeof k !== 'string' || !k || k.length > 300 || /[\u0000-\u001f]/.test(k) || typeof v !== 'string'))
        throw Error(`“${name}” has saved data that is not valid`);
      const parse = (raw, check, what) => {
        if (raw === undefined) return [];
        let list; try { list = JSON.parse(raw); } catch (_) { list = null; }
        if (!Array.isArray(list) || list.length > 100000) throw Error(`“${name}”: its ${what} are not valid`);
        list.forEach((r, i) => { if (!check(r)) throw Error(`“${name}”: ${what.replace(/s$/, '')} ${i + 1} is not valid`); });
        return list;
      };
      const fileHighlights = migrate(parse(file.highlights, validHighlight, 'highlights'), filePalette)
        .map(h => Object.prototype.hasOwnProperty.call(colours, h.color) ? {...h, color: colours[h.color]} : h).map(tidyTags);
      const fileBookmarks = parse(file.bookmarks, validBookmark, 'bookmarks');
      const phone = bookKeys(storage, book.id);
      let phoneHighlights, phoneBookmarks;
      try {
        phoneHighlights = phone.highlights == null ? [] : JSON.parse(phone.highlights);
        phoneBookmarks = phone.bookmarks == null ? [] : JSON.parse(phone.bookmarks);
        if (!Array.isArray(phoneHighlights) || !Array.isArray(phoneBookmarks) || !phoneHighlights.every(isRecord) || !phoneBookmarks.every(isRecord)) throw Error();
      } catch (_) { skipped.push(book.id); continue; }
      const result = {id: book.id, opened: false, filled: [], highlights: {added: 0, notes: 0, present: 0, conflicts: 0, replaced: 0}, bookmarks: {added: 0, present: 0}};
      if (book.edition === 'other') {
        const texts = isRecord(editions) && isRecord(editions[book.id]) ? editions[book.id].texts : null;
        otherEdition(book, file, fileHighlights, fileBookmarks, phone, phoneHighlights, texts, result, chosen, conflicts, writes, undo);
        books.push(result);
        continue;
      }
      // Highlights, record by record.
      const merged = phoneHighlights.slice(), added = [], replaced = [];
      for (const f of fileHighlights) {
        const at = merged.findIndex(p => sameHighlight(p, f));
        if (at < 0) {
          merged.push(f); added.push(JSON.stringify(f)); result.highlights.added++;
          if ((f.note || '').trim()) result.highlights.notes++;
          continue;
        }
        const p = merged[at];
        if (highlightContent(p) === highlightContent(f)) { result.highlights.present++; continue; }
        const key = book.id + '\n' + f.id;
        result.highlights.conflicts++;
        conflicts.push({key, book: book.id, text: p.text,
          phone: {color: p.color, style: p.style || 'highlight', note: p.note || '', tags: tagsOf(p)},
          imported: {color: f.color, style: f.style || 'highlight', note: f.note || '', tags: tagsOf(f)}});
        if (chosen.has(key)) {
          const next = {...f, id: p.id};
          replaced.push({before: JSON.stringify(p), after: JSON.stringify(next)});
          merged[at] = next; result.highlights.replaced++;
        }
      }
      if (added.length || replaced.length) {
        writes.push({key: 'hp:' + book.id + ':highlights', before: phone.highlights ?? null, after: JSON.stringify(merged)});
        undo.records.push({key: 'hp:' + book.id + ':highlights', kind: 'highlights', created: phone.highlights == null, added, replaced});
      }
      // Bookmarks: added unless one is already at that spot.
      const marks = phoneBookmarks.slice(), addedMarks = [];
      for (const f of fileBookmarks) {
        if (marks.some(p => sameBookmark(p, f))) { result.bookmarks.present++; continue; }
        marks.push(f); addedMarks.push(JSON.stringify(f)); result.bookmarks.added++;
      }
      if (addedMarks.length) {
        writes.push({key: 'hp:' + book.id + ':bookmarks', before: phone.bookmarks ?? null, after: JSON.stringify(marks)});
        undo.records.push({key: 'hp:' + book.id + ':bookmarks', kind: 'bookmarks', created: phone.bookmarks == null, added: addedMarks, replaced: []});
      }
      // Place, settings and the rest: only for a book never opened here.
      result.opened = Object.keys(phone).some(k => !RECORD_KEYS.includes(k) && k !== 'word-counts');
      if (!result.opened) {
        for (const suffix of Object.keys(file).sort()) {
          if (RECORD_KEYS.includes(suffix) || suffix === 'word-counts' || phone[suffix] != null) continue;
          const key = 'hp:' + book.id + ':' + suffix;
          writes.push({key, before: null, after: file[suffix]}); undo.keys.push({key, before: null, after: file[suffix]});
          result.filled.push(suffix);
        }
      }
      books.push(result);
    }
    return {ok: true, books, skipped, conflicts, writes, undo};
  }
  // Highlights from another edition, found by their text here. The same
  // highlight is the same id or source id, or (as the text is unique in the
  // book) a highlight here on that same text; it differs if its colour, style,
  // note or tags do. Bookmarks, place and settings stay with the other edition.
  function otherEdition(book, file, fileHighlights, fileBookmarks, phone, phoneHighlights, texts, result, chosen, conflicts, writes, undo) {
    result.edition = 'other';
    result.highlights.missed = [];
    result.left = {bookmarks: fileBookmarks.length, place: Object.keys(file).some(k => !RECORD_KEYS.includes(k) && k !== 'word-counts')};
    const merged = phoneHighlights.slice(), added = [], replaced = [], keys = new Map();
    const keyOf = h => { if (!keys.has(h)) keys.set(h, quoteKey(h.text)); return keys.get(h); };
    let hays = null;
    for (const f of fileHighlights) {
      let at = merged.findIndex(p => p.id === f.id || (!!f.sourceId && p.sourceId === f.sourceId)), g = f;
      if (at < 0) {
        if (!hays) {
          if (!Array.isArray(texts) || !texts.every(t => typeof t === 'string')) throw Error(`“${book.title || book.id}”: this phone's edition of it hasn't been read`);
          hays = texts.map(t => normalize(t));
        }
        const spot = findOnce(hays, f.text);
        if (spot.found !== 1) { result.highlights.missed.push({text: f.text.trim().slice(0, 300), found: spot.found}); continue; }
        const text = texts[spot.ch].slice(spot.start, spot.end);
        g = {...f, ch: spot.ch, pid: 'document', start: spot.start, end: spot.end, text, anchorQuote: text};
        delete g.unplaced; delete g.chapterLabel;
        at = merged.findIndex(p => !p.unplaced && p.ch === g.ch && keyOf(p) === keyOf(g));
        if (at < 0) {
          merged.push(g); added.push(JSON.stringify(g)); result.highlights.added++;
          if ((g.note || '').trim()) result.highlights.notes++;
          continue;
        }
      }
      const p = merged[at];
      if (editionContent(p) === editionContent(g)) { result.highlights.present++; continue; }
      const key = book.id + '\n' + f.id;
      result.highlights.conflicts++;
      conflicts.push({key, book: book.id, text: p.text,
        phone: {color: p.color, style: p.style || 'highlight', note: p.note || '', tags: tagsOf(p)},
        imported: {color: g.color, style: g.style || 'highlight', note: g.note || '', tags: tagsOf(g)}});
      if (chosen.has(key)) {
        // The imported colour, style, note and tags, on this phone's place.
        const next = {...p, color: g.color, style: g.style || 'highlight'};
        if ((g.note || '') !== '') next.note = g.note; else delete next.note;
        const tags = tagsOf(g);
        if (tags.length) next.tags = tags; else delete next.tags;
        if (g.colorHex) next.colorHex = g.colorHex; else delete next.colorHex;
        replaced.push({before: JSON.stringify(p), after: JSON.stringify(next)});
        merged[at] = next; result.highlights.replaced++;
      }
    }
    if (added.length || replaced.length) {
      writes.push({key: 'hp:' + book.id + ':highlights', before: phone.highlights ?? null, after: JSON.stringify(merged)});
      undo.records.push({key: 'hp:' + book.id + ':highlights', kind: 'highlights', created: phone.highlights == null, added, replaced});
    }
    return result;
  }
  function applyImport(storage, writes) {
    if (!Array.isArray(writes) || !writes.every(w => isRecord(w) && typeof w.key === 'string' && typeof w.after === 'string' && (w.before === null || typeof w.before === 'string')))
      return {ok: false, error: 'invalid'};
    if (writes.some(w => storage.getItem(w.key) !== w.before)) return {ok: false, error: 'changed'};
    const done = [];
    try {
      for (const w of writes) { storage.setItem(w.key, w.after); done.push(w); }
    } catch (e) {
      for (const w of done.reverse()) { try { if (w.before === null) storage.removeItem(w.key); else storage.setItem(w.key, w.before); } catch (_) {} }
      return {ok: false, error: String(e && e.message || e)};
    }
    return {ok: true, written: done.length};
  }
  function undoImport(storage, undo) {
    let restored = 0, kept = 0;
    for (const k of (undo && undo.keys) || []) {
      const now = storage.getItem(k.key);
      if (now === k.after) { if (k.before === null) storage.removeItem(k.key); else storage.setItem(k.key, k.before); restored++; }
      else if (now !== k.before) kept++;
    }
    for (const r of (undo && undo.records) || []) {
      let list; try { list = JSON.parse(storage.getItem(r.key) || '[]'); } catch (_) { list = null; }
      if (!Array.isArray(list)) { kept += r.added.length + r.replaced.length; continue; }
      let changed = false;
      for (const s of r.added) {
        const at = list.findIndex(x => JSON.stringify(x) === s);
        if (at >= 0) { list.splice(at, 1); restored++; changed = true; }
        else kept++;
      }
      for (const x of r.replaced) {
        const at = list.findIndex(y => JSON.stringify(y) === x.after);
        if (at >= 0) { list[at] = JSON.parse(x.before); restored++; changed = true; }
        else kept++;
      }
      // A list the import created and Undo emptied goes, as it was before.
      if (changed) { if (r.created && !list.length) storage.removeItem(r.key); else storage.setItem(r.key, JSON.stringify(list)); }
    }
    return {ok: true, restored, kept};
  }
  function normalizer() {
    const parts=[],starts=[],ends=[];let space=false,base=0;
    return {
      append(text) {
        let result='';
        for(let i=0;i<text.length;i++) {
          let ch=text[i];
          if(ch==='\u00ad')continue;
          if(/\s/u.test(ch)) {
            if(space){ends[ends.length-1]=base+i+1;continue;}
            ch=' ';space=true;
          } else {space=false;if(ch==='“'||ch==='”')ch='"';else if(ch==='‘'||ch==='’')ch="'";}
          starts.push(base+i);ends.push(base+i+1);result+=ch;
        }
        base+=text.length;parts.push(result);
      },
      finish(){return {text:parts.join(''),starts,ends};}
    };
  }
  function normalize(text) {const n=normalizer();n.append(text);return n.finish();}
  function matches(text, quote) {
    return findMatches(normalize(text),normalize(quote).text.trim());
  }
  function findMatches(hay,needle,limit=1000) {
    if(!needle) return [];
    const found=[];
    for(let at=hay.text.indexOf(needle);at>=0;at=hay.text.indexOf(needle,at+1)) {
      found.push({start:hay.starts[at],end:hay.ends[at+needle.length-1]});
      if(found.length>=limit) break;
    }
    return found;
  }
  // A note's tags: no leading #, single spaces, no commas (a comma separates
  // tags as you type), at most 40 characters; at most 12, one per spelling.
  function tagName(raw) { return String(raw ?? '').replace(/,/g, ' ').replace(/^[#\s]+/, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim(); }
  function tagList(list) {
    const tags = [], seen = new Set();
    for (const raw of list) {
      const name = tagName(raw), key = name.toLocaleLowerCase();
      if (name && !seen.has(key) && tags.length < 12) { seen.add(key); tags.push(name); }
    }
    return tags;
  }
  // A quote card's design (quote-card.js): names the reader's set may not
  // know yet are kept, and the reader falls back to its own choice.
  const CARD_NAMES=['mood','palette','ornament','layout','type'];
  const CARD_EXTRAS=['quiet','accent'];   // a quiet card's kind; the word in the accent colour
  function validCard(c) {
    return isRecord(c) && c.v===1 && CARD_NAMES.every(k=>typeof c[k]==='string' && c[k].length>0 && c[k].length<=40) &&
      Number.isSafeInteger(c.seed) && c.seed>=0 && c.seed<4294967296 &&
      (c.why===undefined || (Array.isArray(c.why) && c.why.length<=5 && c.why.every(w=>typeof w==='string' && w.length<=40))) &&
      CARD_EXTRAS.every(k=>c[k]===undefined || (typeof c[k]==='string' && c[k].length>0 && c[k].length<=40));
  }
  function cardOf(c) { return {v:1,...Object.fromEntries(CARD_NAMES.map(k=>[k,c[k]])),seed:c.seed,...(c.why?{why:[...c.why]}:{}),
    ...Object.fromEntries(CARD_EXTRAS.filter(k=>c[k]!==undefined).map(k=>[k,c[k]]))}; }
  function validate(data) {
    if(!data || data.format!=='pensieve.annotations' || data.version!==1 || !data.book || typeof data.book.title!=='string' || !Array.isArray(data.annotations) || data.annotations.length>10000) throw Error('Unsupported annotation file');
    const annotations=data.annotations.map((a,i)=>{
      if(typeof a.text!=='string' || !a.text.trim() || a.text.length>200000 || (a.note!==undefined && (typeof a.note!=='string' || a.note.length>200000)) || !hex(a.color?.hex) || (a.color.name!==undefined&&(typeof a.color.name!=='string'||a.color.name.length>80)) || !['highlight','underline'].includes(a.style||'highlight')) throw Error(`Invalid annotation ${i+1}`);
      const loc=a.location;
      if(loc && (!Number.isSafeInteger(loc.start) || !Number.isSafeInteger(loc.end) || loc.start<0 || loc.end<=loc.start || typeof loc.href!=='string' || typeof loc.pid!=='string')) throw Error(`Invalid location for annotation ${i+1}`);
      if(a.tags!==undefined && (!Array.isArray(a.tags) || a.tags.length>100 || !a.tags.every(t=>typeof t==='string'))) throw Error(`Invalid tags for annotation ${i+1}`);
      const x=a.x??null;
      if(x!==null && (!isRecord(x) || (x.chapter!=null && !(Number.isSafeInteger(x.chapter)&&x.chapter>0)) || (x.tag!==undefined && (typeof x.tag!=='string'||x.tag.length>64)) || (x.card!==undefined && !validCard(x.card)))) throw Error(`Invalid X details for annotation ${i+1}`);
      const tags=a.tags?tagList(a.tags):[];
      return {id:typeof a.id==='string'?a.id.slice(0,200):'',sourceId:typeof a.sourceId==='string'?a.sourceId.slice(0,200):'',text:a.text,note:a.note||'',style:a.style||'highlight',color:{id:a.color.id||'',name:a.color.name||'',hex:hex(a.color.hex)},location:loc?{...loc}:null,chapter:a.chapter||loc?.chapter||'',source:a.source||'',
        // Tags show in every format; the Post to X details travel in the file's own data.
        ...(tags.length?{tags}:{}),...(x?{x:{chapter:x.chapter??null,tag:x.tag||'',...(x.card?{card:cardOf(x.card)}:{})}}:{})};
    });
    return {format:data.format,version:1,book:{title:data.book.title,author:data.book.author||'',identifier:data.book.identifier||''},annotations};
  }
  const escapeHTML = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const escapeMD = text => String(text).replace(/([\\`*_{}\[\]<>#!|])/g,'\\$1');
  const encode = text => {
    if(typeof Buffer!=='undefined')return Buffer.from(text,'utf8').toString('base64');
    const bytes=new TextEncoder().encode(text);let binary='';
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return btoa(binary);
  };
  const decode = text => typeof Buffer!=='undefined' ? Buffer.from(text,'base64').toString('utf8') : new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(text),c=>c.charCodeAt(0)));
  function exportFile(data, format) {
    data=validate(data);
    const json=JSON.stringify(data,null,2);
    if(format==='json') return {content:json+'\n',extension:'json',mime:'application/json'};
    if(format==='html') {
      const body=data.annotations.map(a=>`<article class="annotation" data-annotation-id="${escapeHTML(a.id)}"><h2>${escapeHTML(a.chapter||'Unplaced')}</h2><p class="colour">${escapeHTML(a.color.name||a.color.hex)} · ${a.color.hex} · ${a.style}</p><blockquote style="${a.style==='underline'?`text-decoration:underline;text-decoration-color:${a.color.hex};text-decoration-thickness:2px`:`background-color:${a.color.hex}4d`}">${escapeHTML(a.text).replace(/\n/g,'<br>')}</blockquote>${a.note?`<p class="note">${escapeHTML(a.note).replace(/\n/g,'<br>')}</p>`:''}${a.tags?`<p class="tags">${a.tags.map(t=>`<span class="tag">${escapeHTML(t)}</span>`).join(' ')}</p>`:''}</article>`).join('\n');
      return {content:`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(data.book.title)} — annotations</title><style>body{max-width:48rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui;color:#202522;background:white}blockquote{margin:1rem 0;padding:1rem;border-radius:.5rem;white-space:pre-wrap}.colour{font-size:.85rem;color:#555}.annotation{margin:2rem 0;border-bottom:1px solid #ddd}.note{white-space:pre-wrap}.tag{display:inline-block;margin:0 .3rem .3rem 0;padding:.1rem .55rem;border-radius:1rem;background:#eef0ee;font-size:.85rem}</style><h1>${escapeHTML(data.book.title)}</h1><p>${escapeHTML(data.book.author)}</p>${body}<script id="pensieve-annotations" type="application/json">${json.replace(/</g,'\\u003c')}</script></html>`,extension:'html',mime:'text/html'};
    }
    if(!['markdown','obsidian'].includes(format)) throw Error('Unknown export format');
    let content=`# ${escapeMD(data.book.title)}\n\n${escapeMD(data.book.author)}\n\n`;
    for(const a of data.annotations) {
      content+=`<!-- pensieve-annotation:${encode(JSON.stringify({id:a.id}))} -->\n`;
      content+=`## ${escapeMD(a.chapter||'Unplaced')}\n\n`;
      if(format==='obsidian') content+=`> [!pensieve-${a.color.hex.slice(1)}] ${escapeMD(a.color.name||'Highlight')}\n`;
      content+=a.text.split(/\r?\n/).map(line=>'> '+escapeMD(line)).join('\n')+'\n\n';
      content+=`**Colour:** ${escapeMD(a.color.name||'Custom')} (${a.color.hex}) · **Style:** ${a.style}\n\n`;
      if(a.tags) content+=`**Tags:** ${a.tags.map(escapeMD).join(', ')}\n\n`;
      if(a.note) content+=`**Note:**\n\n${a.note.split(/\r?\n/).map(escapeMD).join('\n')}\n\n`;
    }
    content+=`<!-- pensieve-annotations-v1:${encode(json)} -->\n`;
    return {content,extension:'md',mime:'text/markdown'};
  }
  function obsidianCSS(data) {
    const colors=[...new Set(data.annotations.map(a=>a.color.hex))];
    return colors.map(c=>`.callout[data-callout="pensieve-${c.slice(1)}"] { --callout-color: ${[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).join(', ')}; --callout-icon: lucide-highlighter; }`).join('\n')+'\n';
  }
  function visibleAnnotations(data, entries) {
    // The document selects entries; the backup only supplies identity/location.
    const ids=new Map();let quotes=null;
    for(const a of data.annotations) {
      if(a.id)ids.set(a.id,ids.has(a.id)?null:a);
    }
    let missing=0;
    const annotations=entries.map(entry=>{
      let saved=entry.id&&ids.get(entry.id);
      if(!saved) {
        missing++;
        if(!quotes) {quotes=new Map();for(const a of data.annotations){const key=normalize(a.text).text.trim();quotes.set(key,quotes.has(key)?null:a);}}
        saved=quotes.get(normalize(entry.text).text.trim());
      }
      return {...(saved||{id:'',sourceId:'',location:null,source:'Pensieve recovered import'}),
        text:entry.text,note:entry.note,tags:entry.tags||[],chapter:entry.chapter==='Unplaced'&&saved&&!saved.chapter?'':entry.chapter||saved?.chapter||'',
        color:entry.color?{...saved?.color,...entry.color}:saved?.color||{hex:'#f7ed7c',name:'Yellow'},
        style:entry.style||saved?.style||'highlight'};
    });
    const result=validate({...data,annotations});
    if(missing) {
      const error=Error(`${missing} visible annotation${missing===1?'':'s'} lost restoration identifiers.`);
      error.code='ANNOTATION_RECOVERY_REQUIRED';error.count=missing;error.recovery=result;
      throw error;
    }
    return result;
  }
  function parseFile(text, Parser=host.DOMParser) {
    if(typeof text!=='string' || text.length>8*1024*1024) throw Error('Annotation file exceeds 8 MB');
    text=text.replace(/^\ufeff/,'');
    if(text.trimStart().startsWith('{')) return validate(JSON.parse(text));
    const envelope=text.match(/<!--\s*pensieve-annotations-v1:([A-Za-z0-9+/=]+)\s*-->/);
    const headings=[...text.matchAll(/^## (.+)\r?$/gm)];
    if(envelope || (headings.length&&/\*\*Colour:\*\* .*? \(#[0-9a-f]{6}\) · \*\*Style:\*\* (highlight|underline)/i.test(text))) {
      const data=envelope?validate(JSON.parse(decode(envelope[1]))):{format:'pensieve.annotations',version:1,book:{title:''},annotations:[]};
      const unescape = s => s.replace(/\\([\\`*_{}\[\]<>#!|])/g,'$1');
      if(!envelope)data.book.title=unescape(text.match(/^# (.+)\r?$/m)?.[1]||'');
      const entries=[],markers=new Map();
      for(const marker of text.matchAll(/<!--\s*pensieve-annotation:([A-Za-z0-9+/=]+)\s*-->\s*/g))markers.set(marker.index+marker[0].length,marker[1]);
      for(let i=0;i<headings.length;i++) {
        const heading=headings[i];if(envelope&&heading.index>=envelope.index)break;
        const marker=markers.get(heading.index),id=marker?JSON.parse(decode(marker)).id:'';
        const section=text.slice(heading.index+heading[0].length,Math.min(headings[i+1]?.index??text.length,envelope?.index??text.length)).replace(/<!--\s*pensieve-annotation:[\s\S]*?-->\s*$/,'');
        const quote=section.split('**Colour:**')[0].split('\n').filter(line=>/^> ?/.test(line)&&!/^> \[!/.test(line)).map(line=>unescape(line.replace(/^> ?/,''))).join('\n');
        if(!quote.trim())continue;
        const note=section.match(/\*\*Note:\*\*\r?\n\r?\n([\s\S]*)/);
        const tagLine=section.split('**Note:**')[0].match(/^\*\*Tags:\*\* (.*?)\r?$/m);
        const colour=section.match(/\*\*Colour:\*\* (.*?) \((#[0-9a-f]{6})\) · \*\*Style:\*\* (highlight|underline)/i);
        entries.push({id,text:quote.replace(/\r$/gm,''),note:note?unescape(note[1].replace(envelope?/\r?\n\r?\n$/:/\s+$/,'').replace(/\r\n/g,'\n')):'',chapter:unescape(heading[1].replace(/\r$/,'')),
          tags:tagLine?unescape(tagLine[1]).split(','):[],
          ...(colour?{color:{name:unescape(colour[1]),hex:hex(colour[2])},style:colour[3].toLowerCase()}:{})});
      }
      return visibleAnnotations(data,entries);
    }
    if(!Parser) throw Error('HTML parsing is unavailable');
    const inert=text.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'').replace(/<(?:img|iframe|link|video|audio|source|object|embed)\b[^>]*>/gi,'');
    const doc=new Parser().parseFromString(inert,'text/html');
    const own=doc.getElementById('pensieve-annotations');
    if(own || doc.querySelector('article.annotation blockquote')) {
      const data=own?validate(JSON.parse(own.textContent)):{format:'pensieve.annotations',version:1,book:{title:doc.querySelector('h1')?.textContent||''},annotations:[]};
      const plain = element => {if(!element)return '';const clone=element.cloneNode(true);for(const br of clone.querySelectorAll('br'))br.replaceWith(doc.createTextNode('\n'));return clone.textContent;};
      const entries=[];
      for(const item of doc.querySelectorAll('article')) {
        const quote=plain(item.querySelector('blockquote'));if(!quote.trim())continue;
        const colour=item.querySelector('.colour')?.textContent.match(/^(.*?) · (#[0-9a-f]{6}) · (highlight|underline)/i);
        entries.push({id:item.getAttribute('data-annotation-id')||'',text:quote,note:plain(item.querySelector('.note')),chapter:plain(item.querySelector('h2')),
          tags:[...item.querySelectorAll('.tags .tag')].map(t=>t.textContent),
          ...(colour?{color:{name:colour[1],hex:hex(colour[2])},style:colour[3].toLowerCase()}:{})});
      }
      return visibleAnnotations(data,entries);
    }
    const annotations=[];
    for(const el of doc.querySelectorAll('div.annotation')) {
      const quote=el.querySelector('div.highlight'),title=el.querySelector('div.title'),swatch=el.querySelector('div.color');
      if(!quote || !title || !swatch) continue;
      const raw=(swatch.getAttribute('style')||'').match(/background-color\s*:\s*#([0-9a-f]{1,6})\b/i)?.[1];
      let sibling=el.nextElementSibling,note='';
      while(sibling && !sibling.classList.contains('annotation') && sibling.tagName!=='H2' && sibling.tagName!=='UL') {
        if(sibling.classList.contains('note')) note=sibling.textContent;
        sibling=sibling.nextElementSibling;
      }
      const key=(doc.querySelector('h1')?.textContent||'')+'|'+annotations.length+'|'+quote.textContent;
      let hash=2166136261;for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
      annotations.push({id:'lithium-'+(hash>>>0).toString(16),text:quote.textContent,note,chapter:title.textContent,style:'highlight',color:{hex:raw&&raw!=='0'?'#'+raw.padStart(6,'0').toLowerCase():'#f7ed7c'},location:null,source:'Lithium HTML'});
    }
    if(!annotations.length) throw Error('No supported annotations found. Use a Pensieve export or Lithium HTML.');
    return validate({format:'pensieve.annotations',version:1,book:{title:doc.querySelector('h1')?.textContent||''},annotations});
  }
  const api={defaults,palette,migrate,migrateStorage,purgeRemovedBooks,exportBookData,importPlan,findOnce,applyImport,undoImport,normalizer,normalize,matches,findMatches,validate,exportFile,obsidianCSS,parseFile,hex,tagName};
  host.AnnotationTools=api;
  if(typeof module!=='undefined') module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
