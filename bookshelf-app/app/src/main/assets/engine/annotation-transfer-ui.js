"use strict";
/* Shared transfer workflows; book storage and rendering belong to the host. */
window.AnnotationTransferUI = {create(host) {
  let modal=null,controller=null,generation=0,focusBefore=null;
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  function close(notify=true) {
    if(!modal) return false;
    generation++;controller?.abort();controller=null;
    modal.remove();modal=null;focusBefore?.focus?.();if(notify)host.onClose?.();return true;
  }
  function dialog(title) {
    close(false);host.beforeDialog?.();focusBefore=document.activeElement;
    modal=el('div',undefined,'annotation-overlay');
    const card=el('section',undefined,'annotation-dialog');card.role='dialog';card.setAttribute('aria-modal','true');card.setAttribute('aria-label',title);
    card.append(el('h2',title));modal.append(card);document.body.append(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)close();});
    modal.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();close();}
      if(e.key==='Tab') {const all=[...card.querySelectorAll('button,select,input')].filter(n=>!n.disabled);if(!all.length)return;const first=all[0],last=all.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    });
    const buttons=el('div',undefined,'annotation-buttons');card.append(buttons);
    addButton(buttons,'Cancel',()=>close());setTimeout(()=>buttons.firstChild?.focus(),0);
    return {card,buttons};
  }
  function addButton(parent,text,action) {const b=el('button',text);b.type='button';b.addEventListener('click',action);parent.append(b);return b;}
  function message(card,text) {const p=el('p',text);card.insertBefore(p,card.lastChild);return p;}
  function backup() {
    return AnnotationTools.validate({format:'pensieve.annotations',version:1,
      book:{title:host.book.title,author:host.book.author,identifier:host.book.identifier},
      annotations:host.highlights.map(h=>({id:h.id,sourceId:h.sourceId||'',text:h.text,note:h.note||'',style:h.style||'highlight',
        color:{id:h.color,name:host.palette.colors.find(c=>c.id===h.color)?.name||'Custom',hex:host.hex(h)},
        chapter:h.unplaced?(h.chapterLabel||'Unplaced'):(host.titles[host.spine[h.ch]]||`Section ${h.ch+1}`),
        location:h.unplaced?null:{href:host.spine[h.ch],pid:h.pid||'document',start:h.start,end:h.end,chapter:host.titles[host.spine[h.ch]]||''},source:h.source||'',
        tags:Array.isArray(h.tags)?h.tags.filter(t=>typeof t==='string'):undefined,x:h.x||undefined}))});
  }
  function saveFile(file,suffix='annotations') {
    if(new TextEncoder().encode(file.content).length>8*1024*1024)throw Error('This export exceeds 8 MB. Try Pensieve JSON for a more compact backup.');
    const filename=(host.book.title||'Book').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)+' — '+suffix+'.'+file.extension;
    if(host.native?.exportAnnotations) {host.native.exportAnnotations(filename,file.mime,file.content);return;}
    const url=URL.createObjectURL(new Blob([file.content],{type:file.mime})),a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function exportMenu() {
    host.beforeTransfer?.();const {card,buttons}=dialog('Export annotations');
    message(card,`${host.highlights.length} annotation${host.highlights.length===1?'':'s'} · ${host.book.title}`);
    for(const [type,label] of [['markdown','Standard Markdown'],['obsidian','Obsidian Markdown'],['html','HTML'],['json','Pensieve JSON']]) {
      addButton(buttons,label,()=>{try{saveFile(AnnotationTools.exportFile(backup(),type));close(false);}catch(e){message(card,e.message);}});
    }
    addButton(buttons,'Obsidian colour stylesheet (.css)',()=>{saveFile({content:AnnotationTools.obsidianCSS(backup()),extension:'css',mime:'text/css'},'annotation-colours');close(false);});
    message(card,'Markdown and HTML include restoration metadata. Pensieve JSON is the complete annotation backup. For coloured Obsidian callouts, also save and enable the colour stylesheet in your vault.');
  }
  function pickImport() {
    if(host.native?.importAnnotations) {host.native.importAnnotations();return;}
    const input=el('input');input.type='file';input.accept='.json,.html,.htm,.md,.markdown';
    input.addEventListener('change',async()=>{const f=input.files[0];if(!f)return;if(f.size>8*1024*1024){host.notify?.('Annotation file exceeds 8 MB');return;}await receiveImport(await f.text());});input.click();
  }
  const tagsKey = tags => (Array.isArray(tags)?tags:[]).map(t=>AnnotationTools.tagName(t).toLocaleLowerCase()).filter(Boolean).sort().join('\n');
  const identity = a => JSON.stringify([AnnotationTools.normalize(a.text).text.trim(),a.note||'',a.style||'highlight',host.hex(a),tagsKey(a.tags)]);
  const importedIdentity = a => JSON.stringify([AnnotationTools.normalize(a.text).text.trim(),a.note||'',a.style,a.color.hex,tagsKey(a.tags)]);
  async function waitActive(run) {
    while(!host.visible || document.hidden) {
      if(run!==generation)return false;
      await new Promise(r=>setTimeout(r,200));
    }
    return run===generation;
  }
  async function receiveImport(text) {
    const {card,buttons}=dialog('Import annotations');const progress=message(card,'Reading annotations…');
    const run=++generation;controller=new AbortController();const signal=controller.signal;
    let data;
    try {data=AnnotationTools.parseFile(text);} catch(e) {
      if(e.code==='ANNOTATION_RECOVERY_REQUIRED') {
        progress.textContent=e.message+' Recover only the passages still in this file? A unique quotation can recover its identity and location from the hidden metadata. Other passages are reviewed as new annotations. Existing annotations in this book are kept.';
        const recover=addButton(buttons,'Review recovered entries',()=>{
          if(run!==generation)return;
          recover.remove();void reviewImport(e.recovery,card,buttons,progress,run,signal);
        });
      } else progress.textContent=e.message;
      return;
    }
    await reviewImport(data,card,buttons,progress,run,signal);
  }
  async function reviewImport(data,card,buttons,progress,run,signal) {
    try {
      if(!data.annotations.length) {
        progress.textContent='This file contains no visible annotations. Nothing will be imported; existing annotations in this book are unchanged.';
        buttons.firstChild.textContent='Close';return;
      }
      for(let waits=0;!host.spine.length&&waits<100;waits++){await new Promise(r=>setTimeout(r,50));if(run!==generation)return;}
      if(!host.spine.length)throw Error('Open a book before importing annotations.');
      const rows=data.annotations.map(a=>({a,needle:AnnotationTools.normalize(a.text).text.trim(),candidates:[],existing:null,status:'unplaced',action:'unplaced',truncated:false}));
      let candidateCount=0;
      progress.textContent=`Matching ${rows.length} annotations from ${data.book.title||'the selected file'} in ${host.book.title}…`;
      for(let ch=0;ch<host.spine.length;ch++) {
        if(!await waitActive(run))return;
        const live=host.document?.(host.spine[ch]);
        let doc=live;
        if(!doc) {
          const response=await fetch(host.chapterURL(host.spine[ch]),{signal});if(!response.ok)throw Error(`Could not read section ${ch+1}`);
          doc=host.parseChapter(await response.text(),host.spine[ch]);
        }
        const chapterText=ReadingLayout.textNodes(doc).map(n=>n.textContent).join('');
        const normalized=AnnotationTools.normalize(chapterText);let yielded=performance.now();
        for(const row of rows) {
          const loc=row.a.location;
          if(loc && data.book.title===host.book.title && data.book.identifier===host.book.identifier && loc.href===host.spine[ch]) {
            let start=loc.start,end=loc.end;
            if(/^p\d+$/.test(loc.pid)) {
              const paragraph=doc.body.querySelectorAll('p')[Number(loc.pid.slice(1))];let base=0,found=false;
              for(const n of ReadingLayout.textNodes(doc)) {if(paragraph?.contains(n)){found=true;break;}base+=n.length;}
              if(found){start+=base;end+=base;}else start=-1;
            }
            if(start>=0 && AnnotationTools.normalize(chapterText.slice(start,end)).text.trim()===row.needle)
              row.savedLocation={ch,pid:'document',start,end,label:host.titles[host.spine[ch]]||`Section ${ch+1}`};
          }
          if(row.candidates.length>=50||candidateCount>=20000)row.truncated=true;
          else for(const match of AnnotationTools.findMatches(normalized,row.needle,51)) {
            if(row.candidates.length>=50||candidateCount>=20000){row.truncated=true;break;}
            row.candidates.push({ch,pid:'document',...match,label:(host.titles[host.spine[ch]]||`Section ${ch+1}`)+' · '+chapterText.slice(Math.max(0,match.start-35),Math.min(match.end+35,match.start+180)).replace(/\s+/g,' ')});candidateCount++;
          }
          if(performance.now()-yielded>12) {await new Promise(r=>setTimeout(r,0));if(!await waitActive(run))return;yielded=performance.now();}
        }
        progress.textContent=`Matching passages… ${ch+1} / ${host.spine.length} sections`;
        await new Promise(r=>setTimeout(r,0));
      }
      if(run!==generation)return;
      for(const row of rows) {
        const a=row.a;
        if(row.savedLocation) {
          const saved=row.candidates.find(c=>c.ch===row.savedLocation.ch&&c.start===row.savedLocation.start&&c.end===row.savedLocation.end);
          if(saved)row.savedLocation=saved;else row.candidates.push(row.savedLocation);
        }
        row.existing=host.highlights.find(h=>
          (a.id && (h.id===a.id||h.sourceId===a.id)) || (a.sourceId&&h.sourceId===a.sourceId) ||
          (identity(h)===importedIdentity(a) && row.candidates.length===1 && !h.unplaced && h.ch===row.candidates[0].ch && h.start===row.candidates[0].start && h.end===row.candidates[0].end));
        if(row.existing)row.status=identity(row.existing)===importedIdentity(a)?'duplicate':'conflict';
        else row.status=row.savedLocation||(row.candidates.length===1&&!row.truncated)?'matched':row.candidates.length?'ambiguous':'unplaced';
        row.action=row.status==='duplicate'||row.status==='conflict'?'skip':row.status==='matched'?String(row.savedLocation?row.candidates.indexOf(row.savedLocation):0):'unplaced';
      }
      progress.textContent=`${rows.filter(r=>r.status==='matched').length} matched · ${rows.filter(r=>r.status==='duplicate').length} already present · ${rows.filter(r=>['unplaced','ambiguous'].includes(r.status)).length} need placement · ${rows.filter(r=>r.status==='conflict').length} conflicts\nDestination: ${host.book.title}`;
      const review=el('div');card.insertBefore(review,buttons);let reviewPage=0;
      function renderPage() {
        review.replaceChildren();
        if(rows.length>25)review.append(el('p',`Showing ${reviewPage*25+1}–${Math.min(rows.length,(reviewPage+1)*25)} of ${rows.length}`));
        for(const row of rows.slice(reviewPage*25,(reviewPage+1)*25)) {
        const item=el('div',undefined,'annotation-review-row');
        item.append(el('p',(row.a.chapter||'Unknown section')+' · '+row.status),el('blockquote',row.a.text));
        item.append(el('p',`${row.a.color.name||'Colour'} ${row.a.color.hex} · ${row.a.style}`));
        if(row.a.note)item.append(el('p',row.a.note));
        if(row.a.tags)item.append(el('p','Tags: '+row.a.tags.join(', ')));
        const choices=el('select');choices.setAttribute('aria-label','Import action for '+row.a.text.slice(0,60));
        if(row.status==='duplicate')choices.append(new Option('Already present — skip','skip'));
        else if(row.status==='conflict') {choices.append(new Option('Keep existing annotation','skip'),new Option('Use imported annotation','replace'),new Option('Keep both','both'));}
        else if(row.status==='matched') {
          row.candidates.forEach((c,i)=>choices.append(new Option(row.candidates.length===1?(host.titles[host.spine[c.ch]]||`Section ${c.ch+1}`)+' · Matched passage':c.label,String(i))));
          choices.append(new Option('Keep unplaced','unplaced'),new Option('Skip','skip'));
        }
        else {choices.append(new Option('Keep unplaced','unplaced'));row.candidates.forEach((c,i)=>choices.append(new Option(c.label,String(i))));choices.append(new Option('Skip','skip'));}
        choices.value=row.action;choices.addEventListener('change',()=>{row.action=choices.value;});
        item.append(choices);review.append(item);
        }
        if(rows.length>25) {
          const paging=el('div',undefined,'annotation-buttons');review.append(paging);
          addButton(paging,'Previous',()=>{reviewPage--;renderPage();}).disabled=reviewPage===0;
          addButton(paging,'Next',()=>{reviewPage++;renderPage();}).disabled=(reviewPage+1)*25>=rows.length;
        }
      }
      renderPage();
      addButton(buttons,'Import',()=>{
        try {
          const config=AnnotationTools.palette(host.native?.getAnnotationPalette?.()||host.palette),merged=AnnotationTools.migrate([...host.highlights],config);let added=0;
          for(const row of rows) {
            const action=row.action;if(action==='skip')continue;
            const a=row.a;
            let colour=config.colors.find(c=>c.hex===a.color.hex);
            if(!colour) {
              if(config.colors.length>=64)throw Error('The import needs more colours than the 64-colour limit.');
              colour={id:'hl-'+crypto.randomUUID(),name:a.color.name||'Imported '+a.color.hex,hex:a.color.hex};config.colors.push(colour);
            }
            const existingLocation=row.existing&&!row.existing.unplaced?row.candidates.find(c=>c.ch===row.existing.ch&&c.start===row.existing.start&&c.end===row.existing.end):null;
            const location=action==='replace'||action==='both'?(existingLocation||(row.candidates.length===1?row.candidates[0]:null)):row.candidates[Number(action)];
            const record={id:action==='replace'?row.existing.id:'hn-'+crypto.randomUUID(),text:a.text,note:a.note||undefined,color:colour.id,colorHex:colour.hex,style:a.style,
              source:a.source||'Pensieve import',sourceId:a.sourceId||a.id,chapterLabel:a.chapter,anchorQuote:a.text,
              ...(a.tags?{tags:[...a.tags]}:{}),...(a.x?{x:{...a.x}}:{}),
              ...(location?{ch:location.ch,pid:'document',start:location.start,end:location.end}:{ch:-1,pid:'document',start:0,end:0,unplaced:true})};
            const replaceIndex=action==='replace'?merged.findIndex(h=>h.id===row.existing.id):-1;
            if(replaceIndex>=0)merged[replaceIndex]=record;else merged.push(record);added++;
          }
          // Serialize and persist before adopting any in-memory changes.
          const serialized=JSON.stringify(merged),paletteJSON=JSON.stringify(config);
          const beforePalette=JSON.stringify(host.palette);
          if(host.native?.setAnnotationPalette) {if(!host.native.setAnnotationPalette(paletteJSON))throw Error('Could not save imported colours');}
          else localStorage.setItem('reader:annotation-palette',paletteJSON);
          try {localStorage.setItem(host.storageKey,serialized);} catch(e) {
            if(host.native?.setAnnotationPalette)host.native.setAnnotationPalette(beforePalette);else localStorage.setItem('reader:annotation-palette',beforePalette);
            throw e;
          }
          host.highlights=merged;host.palette=config;host.repaint?.();close();host.notify?.(`${added} annotation${added===1?'':'s'} imported`);
        } catch(e) {message(card,e.message);}
      });
    } catch(e) {if(run===generation&&e.name!=='AbortError')progress.textContent=e.message;}
  }
  return {close,backup,exportMenu,pickImport,receiveImport};
}};
