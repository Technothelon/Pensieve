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
  function dialog(title,cancel=close) {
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
    addButton(buttons,'Cancel',cancel);buttons.firstChild.focus();
    return {card,buttons};
  }
  function addButton(parent,text,action) {const b=el('button',text);b.type='button';b.addEventListener('click',action);parent.append(b);return b;}
  function message(card,text) {const p=el('p',text);card.insertBefore(p,card.lastChild);return p;}
  function repaint() {
    const jobs=[];
    for(const frame of frames) {
      const doc=frame.contentDocument;if(!doc?.body||!frame._readerReady||frame._loadDoc!==doc)continue;
      jobs.push(renderHighlights(doc));
    }
    __hlSpanCache={doc:null,id:null,n:-1,spans:null};renderNotesList();
    return Promise.all(jobs);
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
      highlights=AnnotationTools.migrate(JSON.parse(localStorage.getItem(HN)||'[]'),next);annotationRevision++;
      if(!HL_COLORS[lastHighlightColor])lastHighlightColor=annotationPalette.colors[0].id;
      colours();repaint();
      for(const f of frames)if(f.contentDocument?.body)applySelectionColor(f.contentDocument,lastHighlightColor);
      if(!selBar.hidden) {refreshHighlightUi();positionSelBar(getSelBarAnchor(curFrame()?.contentDocument),barMode);}
    } catch(e) {hint('Could not update annotation colours');}
  }
  function showUnplaced(h) {
    const {card,buttons}=dialog('Unplaced annotation');message(card,h.text);if(h.note)message(card,h.note);
    addButton(buttons,'Attach to text I select',()=>{
      attachId=h.id;close();closeDrawer();
      attachBanner=el('div',undefined,'annotation-attach-banner');attachBanner.append(el('span','Select the passage to attach this annotation'));
      addButton(attachBanner,'Cancel',cancelAttach);document.body.append(attachBanner);
    });
    addButton(buttons,'Delete',()=>{
      const {card,buttons}=dialog('Delete annotation?',()=>showUnplaced(h));
      message(card,'Delete this unplaced annotation and its note?');
      addButton(buttons,'Delete',()=>{highlights=highlights.filter(a=>a.id!==h.id);saveHighlights();renderNotesList();close();});
    });
  }
  function attachSelection(s) {
    if(!attachId)return false;
    const h=highlights.find(a=>a.id===attachId);cancelAttach();if(!h)return false;
    Object.assign(h,{ch:s.ch,pid:s.pid,start:s.start,end:s.end,text:s.text,anchorQuote:s.text});delete h.unplaced;
    saveHighlights();const doc=curFrame().contentDocument,painted=repaint();
    activeHlId=h.id;selectedHlId=h.id;barMode='hl';pendingSel=null;
    painted.then(()=>{if(curFrame()?.contentDocument!==doc||activeHlId!==h.id||selectedHlId!==h.id)return;
      restoreToolbarSelection(doc);showSelBar(getHighlightVisibleRect(doc,h.id),'hl');});return true;
  }
  function cancelAttach() {const active=!!attachId;attachId=null;attachBanner?.remove();attachBanner=null;return active;}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPalette();});
  const transfer=AnnotationTransferUI.create({
    get book(){return {title:BOOK_TITLE,author:BOOK_AUTHOR,identifier:BOOK_IDENTIFIER};},
    get highlights(){return highlights;},set highlights(value){highlights=value;annotationRevision++;},
    get palette(){return annotationPalette;},set palette(value){annotationPalette=value;updateAnnotationColours();},
    get spine(){return spine;},get titles(){return tocTitles;},get native(){return NATIVE;},
    get storageKey(){return HN;},get visible(){return appPlaybackVisible;},
    hex:annotationHex,document:href=>frames.find(f=>f.dataset.href===href&&f._readerReady)?.contentDocument,
    chapterURL:href=>ROOT+href,parseChapter:(text,href)=>{const d=parseDocument(text,getManifestMediaType(href));if(isEnhancedHPEdition&&isFrontMatter(href))tidyFrontMatter(d);return d;},
    beforeTransfer:()=>finalizeSelection('commit'),beforeDialog:cancelAttach,
    repaint:()=>{colours();repaint();},notify:hint
  });
  colours();
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&attachId){e.stopImmediatePropagation();e.preventDefault();cancelAttach();}},true);
  return {close:()=>transfer.close()||close(),cancelAttach,receiveImport:transfer.receiveImport,exportMenu:transfer.exportMenu,pickImport:transfer.pickImport,backup:transfer.backup,refreshPalette,showUnplaced,attachSelection};
})();
