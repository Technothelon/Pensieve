"use strict";
/* Text preparation shared by the reader and library annotation matching. */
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
  tidyFrontMatter(doc) {
    let sawText=false;
    for(const p of [...doc.body.children]) {
      if(p.nodeName.toLowerCase()!=='p')continue;
      if(!p.textContent.trim()&&!p.querySelector('img')){p.remove();continue;}
      if(!sawText){sawText=true;p.classList.add('hp-title');}
    }
  }
};
