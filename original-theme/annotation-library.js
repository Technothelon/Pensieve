"use strict";
/* No reader frames, media, layout, progress writes or book-recency updates. */
window.AnnotationLibrary = (()=>{
  const query=new URLSearchParams(location.search),native=window.BookshelfNative||null;
  try{AnnotationTools.purgeRemovedBooks(localStorage,native);}catch(_){} // removed books' data, before any read
  const bookId=query.get('book')||'',root=new URL((query.get('root')||'../books/')+encodeURIComponent(bookId)+'/',location.href).href;
  const key=`hp:${bookId}:highlights`,model={book:{title:'',author:'',identifier:''},spine:[],titles:{},types:{},palette:null,highlights:[],enhanced:false};
  let transfer=null,visible=true;
  const load=async href=>{const response=await fetch(root+href);if(!response.ok)throw Error('Could not read book resource');return response.text();};
  const rel=(base,href)=>{const parts=((href.startsWith('/')?'':base)+href.split('#')[0].replace(/^\//,'')).split('/'),out=[];for(const s of parts){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s);}return out.join('/');};
  async function init() {
    try {
      if(!bookId)throw Error('Choose a book from the library.');
      const container=new DOMParser().parseFromString(await load('META-INF/container.xml'),'application/xml');
      const opfPath=container.querySelector('rootfile')?.getAttribute('full-path');if(!opfPath)throw Error('Book package not found');
      const opf=new DOMParser().parseFromString(await load(opfPath),'application/xml'),base=opfPath.replace(/[^/]*$/,'');
      model.book={title:opf.querySelector('metadata > title, title')?.textContent.trim()||bookId,author:opf.querySelector('metadata > creator, creator')?.textContent.trim()||'',identifier:opf.querySelector('metadata > identifier, identifier')?.textContent.trim()||''};
      const items={},hrefs=[];let nav=null,ncx=null;
      for(const item of opf.querySelectorAll('manifest > item')) {
        const href=item.getAttribute('href')||'',resolved=rel(base,href);hrefs.push(href);items[item.getAttribute('id')]=resolved;model.types[resolved]=item.getAttribute('media-type')||'';
        if((item.getAttribute('properties')||'').split(/\s+/).includes('nav'))nav=resolved;
        if(item.getAttribute('media-type')==='application/x-dtbncx+xml')ncx=resolved;
      }
      for(const ref of opf.querySelectorAll('spine > itemref'))if(ref.getAttribute('linear')!=='no'&&items[ref.getAttribute('idref')])model.spine.push(items[ref.getAttribute('idref')]);
      if(!model.spine.length)throw Error('Book contains no readable sections');
      const label=(href,text)=>{if(model.spine.includes(href)&&!model.titles[href])model.titles[href]=text.trim();};
      if(nav) {
        const doc=BookContent.parseDocument(await load(nav),model.types[nav]),toc=[...doc.querySelectorAll('nav')].find(n=>n.getAttribute('epub:type')==='toc'||n.getAttribute('type')==='toc')||doc.querySelector('nav');
        for(const a of toc?.querySelectorAll('a[href]')||[])label(rel(nav.replace(/[^/]*$/,''),a.getAttribute('href')),a.textContent);
      } else if(ncx) {
        const doc=new DOMParser().parseFromString(await load(ncx),'application/xml');
        for(const point of doc.querySelectorAll('navPoint')){const src=point.querySelector('content')?.getAttribute('src');if(src)label(rel(ncx.replace(/[^/]*$/,''),src),point.querySelector('navLabel > text')?.textContent||'');}
      }
      model.enhanced=BookContent.isEnhancedEdition(hrefs);
      model.palette=AnnotationTools.palette(native?.getAnnotationPalette?.()||localStorage.getItem('reader:annotation-palette'));
      AnnotationTools.migrateStorage(localStorage,model.palette);
      model.highlights=AnnotationTools.migrate(JSON.parse(localStorage.getItem(key)||'[]'),model.palette);
      if(!Array.isArray(model.highlights))throw Error('Saved annotations could not be read');
      transfer=AnnotationTransferUI.create({
        get book(){return model.book;},get spine(){return model.spine;},get titles(){return model.titles;},
        get highlights(){return model.highlights;},set highlights(value){model.highlights=value;},
        get palette(){return model.palette;},set palette(value){model.palette=value;},native,storageKey:key,
        get visible(){return visible;},chapterURL:href=>root+href,
        parseChapter:(text,href)=>{const doc=BookContent.parseDocument(text,model.types[href]);if(model.enhanced&&BookContent.isFrontMatter(model.titles[href]))BookContent.tidyFrontMatter(doc);return doc;},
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
