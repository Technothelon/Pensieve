"use strict";
/* Per-pass indexes. Nothing survives text edits, wrapping, layout moves or reloads. */
window.AnnotationRenderer = (() => {
  const jobs=new WeakMap();
  const ignored='script,style,noscript,[data-reader-ignore]';
  const now=()=>performance.now();
  // Ordinary tasks also let timers/resource callbacks run. A chain of boosted
  // scheduler.yield continuations can starve those callbacks until the end.
  const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
  function walker(doc,root,filtered=true) {
    return doc.createTreeWalker(root,NodeFilter.SHOW_TEXT,filtered?{
      acceptNode:n=>n.parentElement?.closest(ignored)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
    }:null);
  }
  function relevant(doc,records) {
    return records.some(record=>{
      if(record.type==='attributes')return true;
      const parent=record.target.parentElement;
      if((record.target.nodeType===Node.ELEMENT_NODE?record.target:parent)?.closest(ignored))return false;
      if(record.type==='characterData')return true;
      return [...record.addedNodes,...record.removedNodes].some(node=>{
        if(node.nodeType===Node.TEXT_NODE)return !!node.length;
        if(node.nodeType!==Node.ELEMENT_NODE||node.matches(ignored))return false;
        return !!walker(doc,node).nextNode();
      });
    });
  }
  function lowerBound(entries,offset) {
    let lo=0,hi=entries.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(entries[mid].end<=offset)lo=mid+1;else hi=mid;}
    return lo;
  }
  function cancel(doc) {
    const job=jobs.get(doc);
    if(!job || job.finished || job.cancelled)return false;
    job.cancelled=true;job.observer.disconnect();return true;
  }
  const pending=doc=>{const j=jobs.get(doc);return !!j&&!j.finished&&!j.cancelled;};
  function makeSpan(doc,h,styleSpan) {
    const span=doc.createElementNS('http://www.w3.org/1999/xhtml','span');
    span.className='hp-hl'+(h.note?' hp-note':'');span.dataset.hnId=h.id;
    styleSpan(span,h);return span;
  }
  function* normalize(text) {
    const builder=AnnotationTools.normalizer();
    for(let at=0;at<text.length;at+=4096){builder.append(text.slice(at,at+4096));yield;}
    return builder.finish();
  }
  // Comparison form of a saved quote: selected text and the chapter's text
  // nodes can differ in whitespace, soft hyphens, quote marks and case.
  const ignorable=ch=>ch==='\u00ad'||/\s/u.test(ch);
  function* textKey(text) {
    let key='';const at=[];
    for(let i=0;i<text.length;i++) {
      let ch=text[i];
      if(ignorable(ch))continue;
      if(ch==='“'||ch==='”')ch='"';else if(ch==='‘'||ch==='’')ch="'";
      else{const lower=ch.toLowerCase();if(lower.length===1)ch=lower;}
      key+=ch;at.push(i);if(!(at.length&4095))yield;
    }
    return {key,at};
  }
  // Offsets saved while widget controls counted as text sit a few characters
  // late. Such a highlight moves whole, by the smallest shift that puts its
  // saved text back under it; a repeated quote like "the" is not ambiguous.
  // Its length never changes, so text saved cut short (older versions kept
  // 300 characters) can never shrink a highlight.
  const NEARBY=64;
  function* nearestShift(read,needle,start,end) {
    if(!needle)return null;
    const from=Math.max(0,start-NEARBY),near=read(from,end+NEARBY),hay=yield* textKey(near);
    const s=start-from,e=end-from;let best=null;
    for(let at=hay.key.indexOf(needle);at>=0;at=hay.key.indexOf(needle,at+1)) {
      const a=hay.at[at],b=hay.at[at+needle.length-1]+1;let lead=a,trail=b;
      while(lead>0&&ignorable(near[lead-1]))lead--;
      while(trail<near.length&&ignorable(near[trail]))trail++;
      // The shifted range must hold this copy plus nothing but whitespace.
      const lo=Math.max(lead-s,b-e),hi=Math.min(a-s,trail-e);
      if(lo>hi)continue;
      const shift=Math.max(lo,Math.min(hi,0));
      if(best===null||Math.abs(shift)<Math.abs(best))best=shift;
    }
    return best;
  }
  function selectionOffsets(doc,index) {
    const s=doc.getSelection?.();if(!s||s.isCollapsed)return null;
    const a=index.byNode.get(s.anchorNode),f=index.byNode.get(s.focusNode);
    return a&&f?{anchor:{entry:a,offset:s.anchorOffset},focus:{entry:f,offset:s.focusOffset}}:null;
  }
  function restoreSelection(doc,index,selection) {
    if(!selection)return;
    const locate=boundary=>{
      const entry=boundary.entry,offset=entry.start+boundary.offset;
      // Stay inside the original node at its end. Moving an endpoint to the
      // next paragraph at offset zero adds a line break to selected text.
      const parts=entry.parts||[entry];
      const part=parts[Math.min(lowerBound(parts,offset),parts.length-1)];
      return part?.node.isConnected?{node:part.node,offset:Math.max(0,Math.min(part.node.length,offset-part.start))}:null;
    };
    const a=locate(selection.anchor),f=locate(selection.focus);
    if(a&&f)doc.getSelection()?.setBaseAndExtent(a.node,a.offset,f.node,f.offset);
  }
  function* pass(job) {
    const {doc,options,stats}=job;
    const annotations=(options.annotations()||[]).map(source=>({source,h:{...source}}));
    const oldSpans=doc.querySelectorAll('.hp-hl[data-hn-id]');
    if(!annotations.length){
      for(const span of oldSpans){span.replaceWith(...span.childNodes);job.observer.takeRecords();yield;}
      return {corrections:[]};
    }
    const index={entries:[],byNode:new Map(),length:0},parts=[];
    stats.indexBuilds++;
    const walk=walker(doc,doc.body);let node;
    while((node=walk.nextNode())) {
      if(node.length){const entry={node,start:index.length,end:index.length+node.length,text:node.data};index.entries.push(entry);index.byNode.set(node,entry);index.length=entry.end;parts.push(node.data);}
      yield;
    }
    // Querying a frame's Selection can force layout. Initial chapter paint has
    // no selection to preserve; opt in only when an existing toolbar owns one.
    const selection=options.preserveSelection?selectionOffsets(doc,index):null;
    // Unwrap without normalizing: text node identities/lengths remain valid.
    // Splitting is done below once per text segment, rather than per annotation.
    for(const span of oldSpans){span.replaceWith(...span.childNodes);job.observer.takeRecords();yield;}
    let text=null,hay=null;const quotes=new Map(),keys=new Map(),paragraphs=new Map(),corrections=[],intervals=[];
    // Chapter text between two offsets, without joining the whole chapter.
    const read=(from,to)=>{
      if(text!==null)return text.slice(from,to);
      let out='';
      for(let i=lowerBound(index.entries,from);i<index.entries.length&&index.entries[i].start<to;i++){const e=index.entries[i];out+=e.text.slice(Math.max(0,from-e.start),to-e.start);}
      return out;
    };
    const allParagraphs=annotations.some(a=>a.h.pid!=='document')?doc.body.querySelectorAll('p'):null;
    for(let order=0;order<annotations.length;order++) {
      const {source,h}=annotations[order];
      if(h.unplaced)continue;
      if(!Number.isSafeInteger(h.start)||!Number.isSafeInteger(h.end)||h.start<0||h.end<=h.start)continue;
      let start=h.start,end=h.end;
      // Imported quotes may need the whole chapter; highlights made here keep
      // their selected text and are only ever moved to a nearby copy of it.
      const anchor=h.pid==='document'?h.anchorQuote||h.text:null;
      if(anchor) {
        if(h.anchorQuote&&text===null){text=parts.join('');stats.textBuilds++;yield;}
        const here=read(start,end);
        let key=keys.get(anchor);
        if(here!==anchor&&key===undefined){key=(yield* textKey(anchor)).key;keys.set(anchor,key);}
        if(here!==anchor&&(yield* textKey(here)).key!==key) {
          const shift=yield* nearestShift(read,key,start,end);
          if(shift) {
            start=h.start=start+shift;end=h.end=end+shift;
            corrections.push({source,changes:{start,end}});
          } else if(h.anchorQuote) {
            let quote=quotes.get(h.anchorQuote);
            if(quote===undefined){quote=(yield* normalize(h.anchorQuote)).text.trim();quotes.set(h.anchorQuote,quote);}
            if(!hay){hay=yield* normalize(text);stats.normalizedBuilds++;}
            const matches=AnnotationTools.findMatches(hay,quote,2);yield;
            if(matches.length!==1){corrections.push({source,changes:{unplaced:true}});continue;}
            start=h.start=matches[0].start;end=h.end=matches[0].end;
            corrections.push({source,changes:{start,end}});
          }
        }
      }
      if(h.pid!=='document') {
        const p=allParagraphs[parseInt(String(h.pid).slice(1),10)];if(!p)continue;
        let entries=paragraphs.get(p);
        if(!entries){
          entries=[];const pw=walker(doc,p,false);let pn,offset=0;
          while((pn=pw.nextNode())){if(pn.length)entries.push({node:pn,start:offset,end:offset+pn.length});offset+=pn.length;yield;}
          paragraphs.set(p,entries);
        }
        let first=null,last=null;
        for(let i=lowerBound(entries,start);i<entries.length&&entries[i].start<end;i++) {
          const local=entries[i],global=index.byNode.get(local.node);if(!global)continue;
          first??=global.start+Math.max(0,start-local.start);
          last=global.start+Math.min(local.node.length,end-local.start);yield;
        }
        if(first===null)continue;start=first;end=last;
      }
      start=Math.max(0,start);end=Math.min(index.length,end);
      if(end>start)intervals.push({h,start,end,order});yield;
    }
    const events=[];
    for(const item of intervals){events.push({at:item.start,item,add:true},{at:item.end,item,add:false});yield;}
    events.sort((a,b)=>a.at-b.at||Number(a.add)-Number(b.add)||a.item.order-b.item.order);
    let event=0,ordered=[],changed=true;const active=new Map();
    for(const entry of index.entries) {
      let cursor=entry.start,fragment=null,newParts=[];
      while(cursor<entry.end) {
        while(event<events.length&&events[event].at<=cursor){const e=events[event++];if(e.add)active.set(e.item.order,e.item);else active.delete(e.item.order);changed=true;}
        const end=Math.min(entry.end,events[event]?.at??entry.end);
        if(changed){ordered=[...active.values()].sort((a,b)=>a.order-b.order);changed=false;}
        if(!fragment && !ordered.length && end===entry.end && cursor===entry.start)break;
        fragment??=doc.createDocumentFragment();
        const tn=doc.createTextNode(entry.text.slice(cursor-entry.start,end-entry.start));
        let outer=tn;
        // Later annotations stay inside earlier ones, matching the previous
        // paint order; crossing and identical ranges retain every annotation id.
        for(let i=ordered.length-1;i>=0;i--){const span=makeSpan(doc,ordered[i].h,options.styleSpan);span.append(outer);outer=span;stats.spans++;yield;}
        fragment.append(outer);newParts.push({node:tn,start:cursor,end});cursor=end;yield;
      }
      if(fragment){entry.node.replaceWith(fragment);entry.parts=newParts;job.observer.takeRecords();stats.paintedNodes++;}
      yield;
    }
    restoreSelection(doc,index,selection);
    return {corrections};
  }
  function render(doc,options) {
    cancel(doc);
    if(!doc?.body)return Promise.resolve({status:'cancelled'});
    const stats={indexBuilds:0,textBuilds:0,normalizedBuilds:0,spans:0,paintedNodes:0,yields:0,restarts:0,maxSliceMs:0};
    const job={doc,options,stats,body:doc.body,cancelled:false,finished:false,dirty:false,revision:options.revision?.(),observer:null};
    job.observer=new MutationObserver(records=>{if(relevant(doc,records))job.dirty=true;});
    job.observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-reader-ignore']});
    jobs.set(doc,job);
    job.promise=(async()=>{
      let work=pass(job);const began=now();
      const valid=()=>!job.cancelled&&jobs.get(doc)===job&&doc.body===job.body&&(options.isCurrent?.()??true)&&!options.signal?.aborted;
      try {
        for(;;) {
          if(!valid()){work.return();return {status:'cancelled',stats};}
          if(relevant(doc,job.observer.takeRecords()))job.dirty=true;
          if(job.dirty||job.revision!==options.revision?.()) {
            work.return();stats.restarts++;
            if(stats.restarts>3)return {status:'cancelled',reason:'unstable-document',stats};
            job.dirty=false;job.revision=options.revision?.();work=pass(job);
          }
          const started=now();let result;
          do {result=work.next();}while(!result.done&&now()-started<(options.budgetMs??8));
          stats.maxSliceMs=Math.max(stats.maxSliceMs,now()-started);
          if(result.done) {
            if(!valid())return {status:'cancelled',stats};
            job.finished=true;job.observer.disconnect();
            if(result.value.corrections.length)options.onCorrections?.(result.value.corrections);
            stats.elapsedMs=now()-began;
            return {status:'done',stats,corrected:result.value.corrections.length};
          }
          stats.yields++;await yieldTask();
        }
      } finally {job.finished=true;job.observer.disconnect();work.return();}
    })();
    return job.promise;
  }
  async function ready(doc) {
    for(;;){const job=jobs.get(doc);if(!job)return {status:'done'};const result=await job.promise;if(jobs.get(doc)===job)return result;}
  }
  // Live selection is one annotation, not a chapter repaint. Collect once,
  // then visit only the indexed nodes intersecting its offsets.
  function paint(doc,h,styleSpan) {
    const entries=[];const walk=walker(doc,doc.body);let node,offset=0;
    while((node=walk.nextNode())){if(node.length)entries.push({node,start:offset,end:offset+node.length});offset+=node.length;}
    for(let i=lowerBound(entries,h.start);i<entries.length&&entries[i].start<h.end;i++) {
      const e=entries[i],range=doc.createRange();range.setStart(e.node,Math.max(0,h.start-e.start));range.setEnd(e.node,Math.min(e.node.length,h.end-e.start));
      range.surroundContents(makeSpan(doc,h,styleSpan));
    }
  }
  return {render,ready,cancel,pending,paint};
})();
