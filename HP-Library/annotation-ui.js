"use strict";
/* Classic script: deliberately shares the reader's private book/annotation state. */
window.PensieveAnnotations = (() => {
  let modal=null,controller=null,generation=0,focusBefore=null,attachId=null,attachBanner=null;
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  function close() {
    if(!modal) return false;
    generation++;controller?.abort();controller=null;
    modal.remove();modal=null;focusBefore?.focus?.();return true;
  }
  function dialog(title) {
    close();cancelAttach();focusBefore=document.activeElement;
    modal=el('div',undefined,'annotation-overlay');
    const card=el('section',undefined,'annotation-dialog');card.role='dialog';card.setAttribute('aria-modal','true');card.setAttribute('aria-label',title);
    card.append(el('h2',title));modal.append(card);document.body.append(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)close();});
    modal.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();close();}
      if(e.key==='Tab') {const all=[...card.querySelectorAll('button,select,input')].filter(n=>!n.disabled);if(!all.length)return;const first=all[0],last=all.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    });
    const buttons=el('div',undefined,'annotation-buttons');card.append(buttons);
    addButton(buttons,'Cancel',close);setTimeout(()=>buttons.firstChild?.focus(),0);
    return {card,buttons};
  }
  function addButton(parent,text,action) {const b=el('button',text);b.type='button';b.addEventListener('click',action);parent.append(b);return b;}
  function message(card,text) {const p=el('p',text);card.insertBefore(p,card.lastChild);return p;}
  function repaint() {
    for(const frame of frames) {
      const doc=frame.contentDocument;if(!doc?.body)continue;
      for(const span of [...doc.querySelectorAll('.hp-hl')]) {const parent=span.parentNode;span.replaceWith(...span.childNodes);parent.normalize();}
      renderHighlights(doc);
    }
    __hlSpanCache={doc:null,id:null,n:-1,spans:null};renderNotesList();
  }
  function colours() {
    const strip=document.createElement('div');strip.className='selection-colours';strip.setAttribute('aria-label','Annotation colours');
    for(const old of selBar.querySelectorAll('[data-selact^="hl-"]'))old.remove();
    selBar.querySelector('.selection-colours')?.remove();
    for(const c of annotationPalette.colors) {
      const b=el('button',undefined,'selection-action selection-color');b.type='button';b.dataset.selact=c.id;b.setAttribute('aria-label',c.name+' annotation');b.setAttribute('aria-pressed','false');
      const swatch=el('span',undefined,'swatch');swatch.style.background=c.hex;swatch.setAttribute('aria-hidden','true');b.append(swatch);strip.append(b);
    }
    selBar.prepend(strip);__selBarW=0;__selBarH=0;
  }
  function refreshPalette() {
    try {
      const next=AnnotationTools.palette(NATIVE?.getAnnotationPalette?.()||localStorage.getItem('reader:annotation-palette'));
      if(JSON.stringify(next)===JSON.stringify(annotationPalette))return;
      finalizeSelection('discard');
      try {AnnotationTools.migrateStorage(localStorage,next);} catch(_) {hint('Some saved annotations could not be updated');}
      annotationPalette=next;updateAnnotationColours();
      highlights=AnnotationTools.migrate(JSON.parse(localStorage.getItem(HN)||'[]'),next);
      if(!HL_COLORS[lastHighlightColor])lastHighlightColor=annotationPalette.colors[0].id;
      colours();repaint();
      for(const f of frames)if(f.contentDocument?.body)applySelectionColor(f.contentDocument,lastHighlightColor);
      if(!selBar.hidden) {refreshHighlightUi();positionSelBar(getSelBarAnchor(curFrame()?.contentDocument),barMode);}
    } catch(e) {hint('Could not update annotation colours');}
  }
  function backup() {
    return AnnotationTools.validate({format:'pensieve.annotations',version:1,
      book:{title:BOOK_TITLE,author:BOOK_AUTHOR,identifier:BOOK_IDENTIFIER},
      annotations:highlights.map(h=>({id:h.id,sourceId:h.sourceId||'',text:h.text,note:h.note||'',style:h.style||'highlight',
        color:{id:h.color,name:annotationPalette.colors.find(c=>c.id===h.color)?.name||'Custom',hex:annotationHex(h)},
        chapter:h.unplaced?(h.chapterLabel||'Unplaced'):(tocTitles[spine[h.ch]]||`Section ${h.ch+1}`),
        location:h.unplaced?null:{href:spine[h.ch],pid:h.pid||'document',start:h.start,end:h.end,chapter:tocTitles[spine[h.ch]]||''},source:h.source||''}))});
  }
  function saveFile(file,suffix='annotations') {
    if(new TextEncoder().encode(file.content).length>8*1024*1024)throw Error('This export exceeds 8 MB. Try Pensieve JSON for a more compact backup.');
    const filename=(BOOK_TITLE||'Book').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)+' — '+suffix+'.'+file.extension;
    if(NATIVE?.exportAnnotations) {NATIVE.exportAnnotations(filename,file.mime,file.content);return;}
    const url=URL.createObjectURL(new Blob([file.content],{type:file.mime})),a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function exportMenu() {
    finalizeSelection('commit');const {card,buttons}=dialog('Export annotations');
    message(card,`${highlights.length} annotation${highlights.length===1?'':'s'} · ${BOOK_TITLE}`);
    for(const [type,label] of [['markdown','Standard Markdown'],['obsidian','Obsidian Markdown'],['html','HTML'],['json','Pensieve JSON']]) {
      addButton(buttons,label,()=>{try{saveFile(AnnotationTools.exportFile(backup(),type));close();}catch(e){message(card,e.message);}});
    }
    addButton(buttons,'Obsidian colour stylesheet (.css)',()=>{saveFile({content:AnnotationTools.obsidianCSS(backup()),extension:'css',mime:'text/css'},'annotation-colours');close();});
    message(card,'Markdown and HTML include restoration metadata. Pensieve JSON is the complete annotation backup. For coloured Obsidian callouts, also save and enable the colour stylesheet in your vault.');
  }
  function pickImport() {
    if(NATIVE?.importAnnotations) {NATIVE.importAnnotations();return;}
    const input=el('input');input.type='file';input.accept='.json,.html,.htm,.md,.markdown';
    input.addEventListener('change',async()=>{const f=input.files[0];if(!f)return;if(f.size>8*1024*1024){hint('Annotation file exceeds 8 MB');return;}await receiveImport(await f.text());});input.click();
  }
  const identity = a => JSON.stringify([AnnotationTools.normalize(a.text).text.trim(),a.note||'',a.style||'highlight',annotationHex(a)]);
  async function waitActive(run) {
    while(!appPlaybackVisible || document.hidden) {
      if(run!==generation)return false;
      await new Promise(r=>setTimeout(r,200));
    }
    return run===generation;
  }
  async function receiveImport(text) {
    const {card,buttons}=dialog('Import annotations');const progress=message(card,'Reading annotations…');
    const run=++generation;controller=new AbortController();const signal=controller.signal;
    try {
      const data=AnnotationTools.parseFile(text);
      for(let waits=0;!spine.length&&waits<100;waits++){await new Promise(r=>setTimeout(r,50));if(run!==generation)return;}
      if(!spine.length)throw Error('Open a book before importing annotations.');
      const rows=data.annotations.map(a=>({a,needle:AnnotationTools.normalize(a.text).text.trim(),candidates:[],existing:null,status:'unplaced',action:'unplaced',truncated:false}));
      let candidateCount=0;
      progress.textContent=`Matching ${rows.length} annotations from ${data.book.title||'the selected file'} in ${BOOK_TITLE}…`;
      for(let ch=0;ch<spine.length;ch++) {
        if(!await waitActive(run))return;
        const live=frames.find(f=>f.dataset.href===spine[ch]&&f._readerReady)?.contentDocument;
        let doc=live;
        if(!doc) {
          const response=await fetch(ROOT+spine[ch],{signal});if(!response.ok)throw Error(`Could not read section ${ch+1}`);
          doc=parseDocument(await response.text(),getManifestMediaType(spine[ch]));
          if(isEnhancedHPEdition&&isFrontMatter(spine[ch]))tidyFrontMatter(doc);
        }
        const chapterText=ReadingLayout.textNodes(doc).map(n=>n.textContent).join('');
        const normalized=AnnotationTools.normalize(chapterText);let yielded=performance.now();
        for(const row of rows) {
          const loc=row.a.location;
          if(loc && data.book.title===BOOK_TITLE && data.book.identifier===BOOK_IDENTIFIER && loc.href===spine[ch]) {
            let start=loc.start,end=loc.end;
            if(/^p\d+$/.test(loc.pid)) {
              const paragraph=doc.body.querySelectorAll('p')[Number(loc.pid.slice(1))];let base=0,found=false;
              for(const n of ReadingLayout.textNodes(doc)) {if(paragraph?.contains(n)){found=true;break;}base+=n.length;}
              if(found){start+=base;end+=base;}else start=-1;
            }
            if(start>=0 && AnnotationTools.normalize(chapterText.slice(start,end)).text.trim()===row.needle)
              row.savedLocation={ch,pid:'document',start,end,label:tocTitles[spine[ch]]||`Section ${ch+1}`};
          }
          if(row.candidates.length>=50||candidateCount>=20000)row.truncated=true;
          else for(const match of AnnotationTools.findMatches(normalized,row.needle,51)) {
            if(row.candidates.length>=50||candidateCount>=20000){row.truncated=true;break;}
            row.candidates.push({ch,pid:'document',...match,label:(tocTitles[spine[ch]]||`Section ${ch+1}`)+' · '+chapterText.slice(Math.max(0,match.start-35),Math.min(match.end+35,match.start+180)).replace(/\s+/g,' ')});candidateCount++;
          }
          if(performance.now()-yielded>12) {await new Promise(r=>setTimeout(r,0));if(!await waitActive(run))return;yielded=performance.now();}
        }
        progress.textContent=`Matching passages… ${ch+1} / ${spine.length} sections`;
        await new Promise(r=>setTimeout(r,0));
      }
      if(run!==generation)return;
      for(const row of rows) {
        const a=row.a;
        if(row.savedLocation) {
          const saved=row.candidates.find(c=>c.ch===row.savedLocation.ch&&c.start===row.savedLocation.start&&c.end===row.savedLocation.end);
          if(saved)row.savedLocation=saved;else row.candidates.push(row.savedLocation);
        }
        const importedIdentity=JSON.stringify([AnnotationTools.normalize(a.text).text.trim(),a.note||'',a.style,a.color.hex]);
        row.existing=highlights.find(h=>
          (a.id && (h.id===a.id||h.sourceId===a.id)) || (a.sourceId&&h.sourceId===a.sourceId) ||
          (identity(h)===importedIdentity && row.candidates.length===1 && !h.unplaced && h.ch===row.candidates[0].ch && h.start===row.candidates[0].start && h.end===row.candidates[0].end));
        if(row.existing)row.status=identity(row.existing)===JSON.stringify([AnnotationTools.normalize(a.text).text.trim(),a.note||'',a.style,a.color.hex])?'duplicate':'conflict';
        else row.status=row.savedLocation||(row.candidates.length===1&&!row.truncated)?'matched':row.candidates.length?'ambiguous':'unplaced';
        row.action=row.status==='duplicate'||row.status==='conflict'?'skip':row.status==='matched'?String(row.savedLocation?row.candidates.indexOf(row.savedLocation):0):'unplaced';
      }
      progress.textContent=`${rows.filter(r=>r.status==='matched').length} matched · ${rows.filter(r=>r.status==='duplicate').length} already present · ${rows.filter(r=>['unplaced','ambiguous'].includes(r.status)).length} need placement · ${rows.filter(r=>r.status==='conflict').length} conflicts\nDestination: ${BOOK_TITLE}`;
      const review=el('div');card.insertBefore(review,buttons);let reviewPage=0;
      function renderPage() {
        review.replaceChildren();
        if(rows.length>25)review.append(el('p',`Showing ${reviewPage*25+1}–${Math.min(rows.length,(reviewPage+1)*25)} of ${rows.length}`));
        for(const row of rows.slice(reviewPage*25,(reviewPage+1)*25)) {
        const item=el('div',undefined,'annotation-review-row');
        item.append(el('p',(row.a.chapter||'Unknown section')+' · '+row.status),el('blockquote',row.a.text));
        item.append(el('p',`${row.a.color.name||'Colour'} ${row.a.color.hex} · ${row.a.style}`));
        if(row.a.note)item.append(el('p',row.a.note));
        const choices=el('select');choices.setAttribute('aria-label','Import action for '+row.a.text.slice(0,60));
        if(row.status==='duplicate')choices.append(new Option('Already present — skip','skip'));
        else if(row.status==='conflict') {choices.append(new Option('Keep existing annotation','skip'),new Option('Use imported annotation','replace'),new Option('Keep both','both'));}
        else if(row.status==='matched') {
          row.candidates.forEach((c,i)=>choices.append(new Option(row.candidates.length===1?(tocTitles[spine[c.ch]]||`Section ${c.ch+1}`)+' · Matched passage':c.label,String(i))));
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
          const config=AnnotationTools.palette(NATIVE?.getAnnotationPalette?.()||annotationPalette),merged=AnnotationTools.migrate([...highlights],config);let added=0;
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
              ...(location?{ch:location.ch,pid:'document',start:location.start,end:location.end}:{ch:-1,pid:'document',start:0,end:0,unplaced:true})};
            const replaceIndex=action==='replace'?merged.findIndex(h=>h.id===row.existing.id):-1;
            if(replaceIndex>=0)merged[replaceIndex]=record;else merged.push(record);added++;
          }
          // Serialize and persist before adopting any in-memory changes.
          const serialized=JSON.stringify(merged),paletteJSON=JSON.stringify(config);
          const beforePalette=JSON.stringify(annotationPalette);
          if(NATIVE?.setAnnotationPalette) {if(!NATIVE.setAnnotationPalette(paletteJSON))throw Error('Could not save imported colours');}
          else localStorage.setItem('reader:annotation-palette',paletteJSON);
          try {localStorage.setItem(HN,serialized);} catch(e) {
            if(NATIVE?.setAnnotationPalette)NATIVE.setAnnotationPalette(beforePalette);else localStorage.setItem('reader:annotation-palette',beforePalette);
            throw e;
          }
          highlights=merged;annotationPalette=config;updateAnnotationColours();colours();repaint();close();hint(`${added} annotation${added===1?'':'s'} imported`);
        } catch(e) {message(card,e.message);}
      });
    } catch(e) {if(run===generation&&e.name!=='AbortError')progress.textContent=e.message;}
  }
  function showUnplaced(h) {
    const {card,buttons}=dialog('Unplaced annotation');message(card,h.text);if(h.note)message(card,h.note);
    addButton(buttons,'Attach to text I select',()=>{
      attachId=h.id;close();closeDrawer();
      attachBanner=el('div',undefined,'annotation-attach-banner');attachBanner.append(el('span','Select the passage to attach this annotation'));
      addButton(attachBanner,'Cancel',cancelAttach);document.body.append(attachBanner);
    });
    addButton(buttons,'Delete',()=>{if(confirm('Delete this unplaced annotation and its note?')){highlights=highlights.filter(a=>a.id!==h.id);saveHighlights();renderNotesList();close();}});
  }
  function attachSelection(s) {
    if(!attachId)return false;
    const h=highlights.find(a=>a.id===attachId);cancelAttach();if(!h)return false;
    Object.assign(h,{ch:s.ch,pid:s.pid,start:s.start,end:s.end,text:s.text,anchorQuote:s.text});delete h.unplaced;
    saveHighlights();repaint();activeHlId=h.id;selectedHlId=h.id;barMode='hl';pendingSel=null;
    restoreToolbarSelection(curFrame().contentDocument);showSelBar(getHighlightVisibleRect(curFrame().contentDocument,h.id),'hl');return true;
  }
  function cancelAttach() {const active=!!attachId;attachId=null;attachBanner?.remove();attachBanner=null;return active;}
  document.getElementById('annotations-export').addEventListener('click',exportMenu);
  document.getElementById('annotations-import').addEventListener('click',pickImport);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPalette();});
  colours();
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&attachId){e.stopImmediatePropagation();e.preventDefault();cancelAttach();}},true);
  return {close,cancelAttach,receiveImport,exportMenu,backup,refreshPalette,showUnplaced,attachSelection};
})();
