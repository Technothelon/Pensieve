"use strict";
/* No reader frames, media, layout, progress writes or book-recency updates. */
window.AnnotationLibrary = (()=>{
  const query=new URLSearchParams(location.search),native=window.BookshelfNative||null;
  try{AnnotationTools.purgeRemovedBooks(localStorage,native);}catch(_){} // removed books' data, before any read
  const bookId=query.get('book')||'',root=new URL((query.get('root')||'../books/')+encodeURIComponent(bookId)+'/',location.href).href;
  const key=`hp:${bookId}:highlights`,model={book:{title:'',author:'',identifier:''},spine:[],titles:{},types:{},palette:null,highlights:[],enhanced:false};
  let transfer=null,visible=true;
  const load=async href=>{const response=await fetch(root+href);if(!response.ok)throw Error('Could not read book resource');return response.text();};
  async function init() {
    try {
      if(!bookId)throw Error('Choose a book from the library.');
      Object.assign(model,await BookContent.structure(load));if(!model.book.title)model.book.title=bookId;
      model.palette=AnnotationTools.palette(native?.getAnnotationPalette?.()||localStorage.getItem('reader:annotation-palette'));
      AnnotationTools.migrateStorage(localStorage,model.palette);
      model.highlights=AnnotationTools.migrate(JSON.parse(localStorage.getItem(key)||'[]'),model.palette);
      if(!Array.isArray(model.highlights))throw Error('Saved annotations could not be read');
      transfer=AnnotationTransferUI.create({
        get book(){return model.book;},get spine(){return model.spine;},get titles(){return model.titles;},
        get highlights(){return model.highlights;},set highlights(value){model.highlights=value;},
        get palette(){return model.palette;},set palette(value){model.palette=value;},native,storageKey:key,
        get visible(){return visible;},chapterURL:href=>root+href,
        parseChapter:(text,href)=>BookContent.parseChapter(model,text,href),
        hex:h=>model.palette.colors.find(c=>c.id===h.color)?.hex||AnnotationTools.hex(h.colorHex)||model.palette.colors[0].hex,
        onClose:()=>native?.close?.(),notify:text=>native?.notify?.(text)
      });
      document.getElementById('loading').hidden=true;
      if(native?.ready)native.ready();
      else if(query.get('action')==='import')transfer.pickImport();else transfer.exportMenu();
    } catch(e) {
      const panel=document.getElementById('loading');panel.replaceChildren();const p=document.createElement('p');p.textContent=e.message;panel.append(p);
      const b=document.createElement('button');b.textContent='Close';b.onclick=()=>native?.close?.();panel.append(b);
    }
  }
  void init();
  return {get ready(){return !!transfer;},get book(){return model.book;},get model(){return model;},
    exportMenu:()=>transfer?.exportMenu(),pickImport:()=>transfer?.pickImport(),receiveImport:text=>transfer?.receiveImport(text),
    close:()=>{if(!transfer?.close())native?.close?.();},setVisible:value=>{visible=value;}};
})();
