"use strict";
/* Text preparation shared by the reader, library annotation matching and
 * Settings' Import data. */
window.BookContent = {
  parseDocument(text, mediaType='application/xhtml+xml') {
    if(!mediaType || mediaType.includes('xml') || mediaType.includes('xhtml')) {
      try {const d=new DOMParser().parseFromString(text,'application/xhtml+xml');if(!d.querySelector('parsererror'))return d;}catch(_){}
    }
    return new DOMParser().parseFromString(text,'text/html');
  },
  isEnhancedEdition(hrefs) {
    let font=false,moment=false;
    for(let href of hrefs) {
      href=href.split(/[?#]/)[0];try{href=decodeURIComponent(href);}catch(_){}
      font ||= /(?:^|\/)HarryPotterFawkes\.(?:otf|ttf|woff2?)$/i.test(href);
      moment ||= /(?:^|\/)B[1-7]C\d+M\d+(?:\.[^/]*)?\.wdgt\//i.test(href);
    }
    return font&&moment;
  },
  isFrontMatter(title) {return /title page|dedication|copyright|foreword|preface|about the author/.test((title||'').toLowerCase());},
  // The book's package: identity, readable spine, section titles and media
  // types. `load(href)` reads a file by its path inside the EPUB.
  async structure(load) {
    const rel=(base,href)=>{const parts=((href.startsWith('/')?'':base)+href.split('#')[0].replace(/^\//,'')).split('/'),out=[];for(const s of parts){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s);}return out.join('/');};
    const model={book:{title:'',author:'',identifier:''},spine:[],titles:{},types:{},enhanced:false};
    const container=new DOMParser().parseFromString(await load('META-INF/container.xml'),'application/xml');
    const opfPath=container.querySelector('rootfile')?.getAttribute('full-path');if(!opfPath)throw Error('Book package not found');
    const opf=new DOMParser().parseFromString(await load(opfPath),'application/xml'),base=opfPath.replace(/[^/]*$/,'');
    model.book={title:opf.querySelector('metadata > title, title')?.textContent.trim()||'',author:opf.querySelector('metadata > creator, creator')?.textContent.trim()||'',identifier:opf.querySelector('metadata > identifier, identifier')?.textContent.trim()||''};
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
    return model;
  },
  // A section prepared as annotation matching sees it (the reader's own text).
  parseChapter(model,text,href) {
    const doc=BookContent.parseDocument(text,model.types[href]);
    if(model.enhanced&&BookContent.isFrontMatter(model.titles[href]))BookContent.tidyFrontMatter(doc);
    return doc;
  },
  // Every readable section's text, offsets as the reader counts them.
  async chapterTexts(load) {
    const model=await BookContent.structure(load),texts=[];
    for(const href of model.spine)texts.push(ReadingLayout.textNodes(BookContent.parseChapter(model,await load(href),href)).map(n=>n.textContent).join(''));
    return texts;
  },
  // Settings' Import data: the sections of this phone's editions, read once
  // per import and kept in this page for planning. Safe to call again: books
  // already read (or being read) are not read twice.
  editions:{},
  readEditions(ids,root) {
    for(const id of ids) {
      if(BookContent.editions[id])continue;
      const entry=BookContent.editions[id]={pending:true},base=new URL(root+encodeURIComponent(id)+'/',location.href).href;
      BookContent.chapterTexts(async href=>{const r=await fetch(base+href);if(!r.ok)throw Error('Could not read book resource');return r.text();})
        .then(texts=>{if(BookContent.editions[id]===entry)BookContent.editions[id]={texts};},
          e=>{if(BookContent.editions[id]===entry)BookContent.editions[id]={error:String(e&&e.message||e)};});
    }
    return {ok:true,books:ids.map(id=>{const e=BookContent.editions[id];return {id,state:e.pending?'reading':e.texts?'ready':'failed',error:e.error||''};})};
  },
  forgetEditions() {BookContent.editions={};return {ok:true};},

  tidyFrontMatter(doc) {
    let sawText=false;
    for(const p of [...doc.body.children]) {
      if(p.nodeName.toLowerCase()!=='p')continue;
      if(!p.textContent.trim()&&!p.querySelector('img')){p.remove();continue;}
      if(!sawText){sawText=true;p.classList.add('hp-title');}
    }
  }
};
