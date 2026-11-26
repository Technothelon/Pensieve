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
  function validate(data) {
    if(!data || data.format!=='pensieve.annotations' || data.version!==1 || !data.book || typeof data.book.title!=='string' || !Array.isArray(data.annotations) || data.annotations.length>10000) throw Error('Unsupported annotation file');
    const annotations=data.annotations.map((a,i)=>{
      if(typeof a.text!=='string' || !a.text.trim() || a.text.length>200000 || (a.note!==undefined && (typeof a.note!=='string' || a.note.length>200000)) || !hex(a.color?.hex) || (a.color.name!==undefined&&(typeof a.color.name!=='string'||a.color.name.length>80)) || !['highlight','underline'].includes(a.style||'highlight')) throw Error(`Invalid annotation ${i+1}`);
      const loc=a.location;
      if(loc && (!Number.isSafeInteger(loc.start) || !Number.isSafeInteger(loc.end) || loc.start<0 || loc.end<=loc.start || typeof loc.href!=='string' || typeof loc.pid!=='string')) throw Error(`Invalid location for annotation ${i+1}`);
      return {id:typeof a.id==='string'?a.id.slice(0,200):'',sourceId:typeof a.sourceId==='string'?a.sourceId.slice(0,200):'',text:a.text,note:a.note||'',style:a.style||'highlight',color:{id:a.color.id||'',name:a.color.name||'',hex:hex(a.color.hex)},location:loc?{...loc}:null,chapter:a.chapter||loc?.chapter||'',source:a.source||''};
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
      const body=data.annotations.map(a=>`<article class="annotation" data-annotation-id="${escapeHTML(a.id)}"><h2>${escapeHTML(a.chapter||'Unplaced')}</h2><p class="colour">${escapeHTML(a.color.name||a.color.hex)} · ${a.color.hex} · ${a.style}</p><blockquote style="${a.style==='underline'?`text-decoration:underline;text-decoration-color:${a.color.hex};text-decoration-thickness:2px`:`background-color:${a.color.hex}4d`}">${escapeHTML(a.text).replace(/\n/g,'<br>')}</blockquote>${a.note?`<p class="note">${escapeHTML(a.note).replace(/\n/g,'<br>')}</p>`:''}</article>`).join('\n');
      return {content:`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(data.book.title)} — annotations</title><style>body{max-width:48rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui;color:#202522;background:white}blockquote{margin:1rem 0;padding:1rem;border-radius:.5rem;white-space:pre-wrap}.colour{font-size:.85rem;color:#555}.annotation{margin:2rem 0;border-bottom:1px solid #ddd}.note{white-space:pre-wrap}</style><h1>${escapeHTML(data.book.title)}</h1><p>${escapeHTML(data.book.author)}</p>${body}<script id="pensieve-annotations" type="application/json">${json.replace(/</g,'\\u003c')}</script></html>`,extension:'html',mime:'text/html'};
    }
    if(!['markdown','obsidian'].includes(format)) throw Error('Unknown export format');
    let content=`# ${escapeMD(data.book.title)}\n\n${escapeMD(data.book.author)}\n\n`;
    for(const a of data.annotations) {
      content+=`<!-- pensieve-annotation:${encode(JSON.stringify({id:a.id}))} -->\n`;
      content+=`## ${escapeMD(a.chapter||'Unplaced')}\n\n`;
      if(format==='obsidian') content+=`> [!pensieve-${a.color.hex.slice(1)}] ${escapeMD(a.color.name||'Highlight')}\n`;
      content+=a.text.split(/\r?\n/).map(line=>'> '+escapeMD(line)).join('\n')+'\n\n';
      content+=`**Colour:** ${escapeMD(a.color.name||'Custom')} (${a.color.hex}) · **Style:** ${a.style}\n\n`;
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
        text:entry.text,note:entry.note,chapter:entry.chapter==='Unplaced'&&saved&&!saved.chapter?'':entry.chapter||saved?.chapter||'',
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
        const colour=section.match(/\*\*Colour:\*\* (.*?) \((#[0-9a-f]{6})\) · \*\*Style:\*\* (highlight|underline)/i);
        entries.push({id,text:quote.replace(/\r$/gm,''),note:note?unescape(note[1].replace(envelope?/\r?\n\r?\n$/:/\s+$/,'').replace(/\r\n/g,'\n')):'',chapter:unescape(heading[1].replace(/\r$/,'')),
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
  const api={defaults,palette,migrate,migrateStorage,purgeRemovedBooks,exportBookData,normalizer,normalize,matches,findMatches,validate,exportFile,obsidianCSS,parseFile,hex};
  host.AnnotationTools=api;
  if(typeof module!=='undefined') module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
