#!/usr/bin/env node
// Real reader documents, text ranges, toolbar clicks and scroll geometry.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_SELECTION_OUT || 'verification/sol-validation/annotations-2026-10-13/browser');
fs.mkdirSync(out, { recursive: true });
const priorReader = process.env.SOL_READER_REF ? execFileSync('git', ['show', `${process.env.SOL_READER_REF}:HP-Library/reader.js`], {cwd:root}) : null;
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Toolbar fixture</title></head><body>
  ${Array.from({length: 24}, (_, i) => `<p id="p${i}">${('Selection toolbar behavior with ordinary readable prose and enough text to span several lines. ').repeat(8)}</p>`).join('\n')}
  </body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__selection/')) {
    const name = u.pathname.split('/').slice(3).join('/');
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Selection toolbar fixture</dc:title></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="chapter2" href="chapter2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/><itemref idref="chapter2"/></spine></package>');
    if (name === 'chapter.xhtml') return res.end(chapter.replace('</body>', '<p>A turquoise lantern illuminated the northern doorway.</p><p>The bell rang twice. The bell rang twice.</p></body>'));
    if (name === 'chapter2.xhtml') return res.end(chapter.replace('</body>', '<p>The bell rang twice.</p></body>'));
    res.writeHead(404); return res.end();
  }
  const f = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', {'.html':'text/html', '.js':'text/javascript', '.css':'text/css'}[path.extname(f)] || 'application/octet-stream');
  if (priorReader && path.basename(f) === 'reader.js') return res.end(priorReader);
  fs.createReadStream(f).pipe(res);
});
let passed = 0, failed = 0;
const results = [];
function check(condition, label, evidence) {
  results.push({label, passed:!!condition, evidence});
  if (condition) { passed++; console.log(`[PASS] ${label}`); }
  else { failed++; console.error(`[FAIL] ${label}: ${JSON.stringify(evidence)}`); }
}
async function inspect(page) {
  return page.evaluate(() => {
    const bar = document.getElementById('sel-bar'), r = bar.getBoundingClientRect();
    return {hidden:bar.hidden, visibility:bar.style.visibility, pending:!!pendingSel, active:activeHlId,
      mode:barMode, selected:curFrame().contentDocument.getSelection().toString(),
      color:pendingSel?.color || highlights.find(h=>h.id===activeHlId)?.color,
      pressed:[...bar.querySelectorAll('[aria-pressed="true"]')].map(b=>b.dataset.selact),
      highlights:JSON.parse(localStorage.getItem(HN) || '[]'), copied:window.__copied,
      noteOpen:!noteOverlay.hidden, left:r.left, top:r.top, width:r.width, height:r.height};
  });
}
async function select(page, length = 100, viewportTop = 0) {
  await page.evaluate(({length, viewportTop}) => {
    finalizeSelection('discard');
    for (const h of highlights) removeHlSpan(h.id);
    highlights=[]; saveHighlights();
    window.__copied=null;
    const doc=curFrame().contentDocument, w=doc.defaultView;
    w.scrollTo(0,0);
    const p=doc.getElementById('p2');
    p.scrollIntoView({block:'start'});
    w.scrollBy(0,-viewportTop);
    const node=[...ReadingLayout.textNodes(doc)].find(n=>p.contains(n)&&n.length>length);
    const range=doc.createRange();range.setStart(node,0);range.setEnd(node,length);
    const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
  }, {length, viewportTop});
  await page.waitForTimeout(180);
}
async function button(page, action) {
  const visible = await page.locator(`#sel-bar [data-selact="${action}"]`).isVisible();
  // Preserve failure evidence in old builds rather than hanging on a closed bar.
  if (visible) await page.locator(`#sel-bar [data-selact="${action}"]`).click();
  else await page.evaluate(action=>document.querySelector(`#sel-bar [data-selact="${action}"]`).click(), action);
  await page.waitForTimeout(160);
}
async function outside(page) {
  const xy=await page.evaluate(()=>{const r=curFrame().getBoundingClientRect();return {x:r.left+3,y:r.top+150}});
  await page.mouse.click(xy.x,xy.y);await page.waitForTimeout(160);
}

async function importReview(page,data) {
  await page.evaluate(text=>window.PensieveAnnotations.receiveImport(text),typeof data==='string'?data:JSON.stringify(data));
  await page.waitForFunction(()=>[...document.querySelectorAll('.annotation-dialog button')].some(b=>b.textContent==='Import'));
}
async function importCommit(page) {
  await page.locator('.annotation-dialog button').filter({hasText:/^Import$/}).click();
  await page.waitForTimeout(100);
}
function lithium(quote,note='A preserved note',hex='#44ffc7') {
 return `<html><h1>Same novel — another edition</h1><h2>Highlights</h1><div class='annotation'><div class='color' style='background-color: ${hex}'></div><div class='title'>Different chapter label</div><div class='highlight'>${quote}</div></div><div class='notelabel'>Note</div><div class='note'>${note}</div></html>`;
}
async function legacyStyleChecks(page,prefix) {
 const legacy=await page.evaluate(()=>{
  const d=curFrame().contentDocument,n=d.getElementById('p0').firstChild;let start=0;
  for(const node of ReadingLayout.textNodes(d)){if(node===n)break;start+=node.length;}
  const h={id:'legacy-style',ch:0,pid:'document',start,end:start+40,text:n.textContent.slice(0,40),color:'hl-y',colorHex:'#f7ed7c',note:'Preserve the legacy note'};
  localStorage.setItem(HN,JSON.stringify([h]));localStorage.setItem('reader:annotation-style','underline');return h;
 });
 await page.reload();await page.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
 await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
 const point=await page.evaluate(()=>{
  const f=curFrame(),d=f.contentDocument,n=d.querySelector('[data-hn-id="legacy-style"]'),r=[...n.getClientRects()].find(r=>r.width&&r.height&&r.left>=0&&r.top>=0),fr=f.getBoundingClientRect();
  return {x:fr.x+(r.x+Math.min(r.width/2,20))*fr.width/d.defaultView.innerWidth,y:fr.y+(r.y+r.height/2)*fr.height/d.defaultView.innerHeight};
 });
 await page.mouse.click(point.x,point.y);await page.waitForTimeout(160);
 let state=await styleState(page);
 check(state.active==='legacy-style'&&!state.pressed&&!Object.hasOwn(state.record,'style')&&state.remembered==='underline',`${prefix}: a reloaded legacy highlight displays underline off despite the remembered underline style`,state);
 await button(page,'underline');state=await styleState(page);
 const untouched=h=>h.id===legacy.id&&h.note===legacy.note&&h.color===legacy.color&&h.start===legacy.start&&h.end===legacy.end&&h.text===legacy.text;
 check(state.pressed&&state.record.style==='underline'&&state.spans.length>0&&state.spans.every(s=>s.decoration==='underline'&&s.background==='transparent')&&untouched(state.record),`${prefix}: one real toolbar click underlines the legacy annotation and preserves its note/range`,state);
 await button(page,'underline');state=await styleState(page);
 check(!state.pressed&&state.record.style==='highlight'&&state.spans.length>0&&state.spans.every(s=>s.decoration!== 'underline'&&s.background!=='transparent')&&untouched(state.record),`${prefix}: the second click returns the same legacy annotation to highlight`,state);
 // Isolate the new-selection cases from legacy failures in an old-reader run.
 await page.evaluate(()=>{lastAnnotationStyle='underline';localStorage.setItem('reader:annotation-style','underline')});
 await select(page);state=await styleState(page);
 check(state.pending==='underline'&&state.pressed&&state.remembered==='underline',`${prefix}: a new selection still inherits the last-used underline style`,state);
 await button(page,'underline');state=await styleState(page);
 check(!state.pressed&&state.record.style==='highlight'&&state.remembered==='highlight',`${prefix}: one click switches a new underlined selection to a saved highlight`,state);
 await page.evaluate(()=>{lastAnnotationStyle='underline';localStorage.setItem('reader:annotation-style','underline');refreshHighlightUi()});state=await styleState(page);
 check(!state.pressed&&state.record.style==='highlight',`${prefix}: an explicit saved highlight ignores the remembered underline style`,state);
 await button(page,'underline');
 await page.evaluate(()=>{lastAnnotationStyle='highlight';localStorage.setItem('reader:annotation-style','highlight');refreshHighlightUi()});state=await styleState(page);
 check(state.pressed&&state.record.style==='underline',`${prefix}: an explicit saved underline ignores the remembered highlight style`,state);
 await button(page,'underline');state=await styleState(page);
 check(!state.pressed&&state.record.style==='highlight',`${prefix}: the explicit saved underline also toggles correctly on the first click`,state);
}
async function styleState(page) {
 return page.evaluate(()=>({active:activeHlId,pending:pendingSel?.style,remembered:lastAnnotationStyle,
  pressed:document.querySelector('#sel-bar [data-selact="underline"]').getAttribute('aria-pressed')==='true',
  record:JSON.parse(localStorage.getItem(HN)||'[]').find(h=>h.id===activeHlId),
  spans:[...curFrame().contentDocument.querySelectorAll('[data-hn-id]')].filter(n=>n.dataset.hnId===activeHlId).map(n=>({decoration:n.style.textDecorationLine,background:n.style.background}))}));
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try {
  for(const shell of ['HP-Library','original-theme'])for(const flow of ['scroll','paged']) {
   const page=await browser.newPage({viewport:{width:412,height:732},acceptDownloads:true});
   const prefix=`${shell}/${flow}`;const errors=[];let nativeDialogs=0;page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',async d=>{nativeDialogs++;await d.dismiss();});
   await page.addInitScript(flow=>localStorage.setItem('hp:book:flow',flow),flow);
   await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__selection/`);
   await page.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
   check(await page.locator('#annotations-export,#annotations-import').count()===0,`${prefix}: reader drawer has no import/export actions`);
   await legacyStyleChecks(page,prefix);
   await page.evaluate(()=>{clearTimeout(tbTimer);hideToolbarNow()});await page.waitForTimeout(400);
   // select() takes 100 characters, ending inside "Selec|tion"; the reader widens it to the whole word (104).
  await select(page);await button(page,'underline');let s=await inspect(page);
   const underline=await page.evaluate(()=>({styles:[...curFrame().contentDocument.querySelectorAll('.hp-hl')].map(n=>({background:n.style.background,decoration:n.style.textDecorationLine,color:n.style.textDecorationColor})),h:highlights[0],range:curFrame().contentDocument.getSelection().toString()}));
   check(underline.h?.style==='underline'&&underline.styles.length&&underline.styles.every(n=>n.decoration==='underline'&&n.background==='transparent')&&underline.range.length===104,`${prefix}: real selected text becomes an underline without losing its range`,underline);
   await button(page,'hl-p');s=await inspect(page);
   check(s.highlights.length===1&&s.highlights[0].style==='underline'&&s.color==='hl-p'&&!s.hidden,`${prefix}: recolouring an underline retains the annotation and toolbar`,s);
   await page.evaluate(()=>{highlights[0].note='A literal <script> tag & emoji 🟩\nSecond line.';saveHighlights();restyleHl(highlights[0]);});
   const roundtrip=await page.evaluate(()=>{
    const data=PensieveAnnotations.backup();
    return ['markdown','obsidian','html','json'].map(format=>{const file=AnnotationTools.exportFile(data,format);return {format,data:AnnotationTools.parseFile(file.content),htmlSafe:format!=='html'||!file.content.includes('<script> tag')}});
   });
   for(const item of roundtrip)check(item.data.annotations[0].style==='underline'&&item.data.annotations[0].note.includes('🟩')&&item.data.annotations[0].note.includes('\nSecond line.')&&item.htmlSafe,`${prefix}: ${item.format} round-trips notes, style and colour safely`,item);
   const edited=await page.evaluate(()=>{
    const data=PensieveAnnotations.backup();
    const md=AnnotationTools.exportFile(data,'markdown').content.replace('A literal','An edited');
    const html=AnnotationTools.exportFile(data,'html').content.replace('A literal','An HTML edited');
    return {md:AnnotationTools.parseFile(md).annotations[0].note,html:AnnotationTools.parseFile(html).annotations[0].note};
   });
   check(edited.md.startsWith('An edited')&&edited.html.startsWith('An HTML edited'),`${prefix}: visible note edits in owned Markdown and HTML override restoration metadata`,edited);
   // Tags and the Post to X details travel in every format; the document's own tags win.
   const CARD={v:1,mood:'love',palette:'rose',ornament:'bloom',layout:'centered',type:'storybook',seed:42,why:[],quiet:'emotional',accent:'souls'};
   await page.evaluate(card=>{highlights[0].tags=['Reaction','plot twist'];highlights[0].x={chapter:4,tag:'#Fixture',card};saveHighlights();},CARD);
   const tagTrip=await page.evaluate(()=>{const data=PensieveAnnotations.backup();return ['markdown','obsidian','html','json'].map(format=>{
    const file=AnnotationTools.exportFile(data,format),a=AnnotationTools.parseFile(file.content).annotations[0];
    return {format,tags:a.tags,x:a.x,shown:format==='json'||file.content.split(/pensieve-annotations-v1|id="pensieve-annotations"/)[0].includes('plot twist')};});});
   for(const t of tagTrip)check(t.tags?.join()==='Reaction,plot twist'&&t.x?.chapter===4&&t.x?.tag==='#Fixture'&&JSON.stringify(t.x?.card)===JSON.stringify(CARD)&&t.shown,`${prefix}: ${t.format} carries the note's tags, shown in the document, and its Post to X details with the quote card's design`,t);
   const tagEdits=await page.evaluate(()=>{const data=PensieveAnnotations.backup(),md=AnnotationTools.exportFile(data,'markdown').content,html=AnnotationTools.exportFile(data,'html').content;
    const mentions=structuredClone(data);mentions.annotations[0].note='**Tags:** fake';delete mentions.annotations[0].tags;
    return {md:AnnotationTools.parseFile(md.replace('**Tags:** Reaction, plot twist','**Tags:** Reaction, Clue')).annotations[0].tags,
     mdGone:AnnotationTools.parseFile(md.replace('**Tags:** Reaction, plot twist\n\n','')).annotations[0].tags||[],
     html:AnnotationTools.parseFile(html.replace('<span class="tag">plot twist</span>','')).annotations[0].tags,
     mentions:AnnotationTools.parseFile(AnnotationTools.exportFile(mentions,'markdown').content).annotations[0].tags||[]};});
   check(tagEdits.md?.join()==='Reaction,Clue'&&tagEdits.mdGone.length===0&&tagEdits.html?.join()==='Reaction'&&tagEdits.mentions.length===0,
    `${prefix}: tags edited in the Markdown or HTML win, and a note that mentions "Tags:" is not read as tags`,tagEdits);
   const rules=await page.evaluate(()=>{const base={format:'pensieve.annotations',version:1,book:{title:'B'},annotations:[{text:'Words',color:{hex:'#f7ed7c'}}]};
    const one=a=>{try{return AnnotationTools.validate({...base,annotations:[{...base.annotations[0],...a}]}).annotations[0]}catch(e){return e.message}};
    const plain={...base};
    return {clean:one({tags:['#plot  twist','Clue','CLUE','a,b',' ','x'.repeat(60),...Array.from({length:20},(_,i)=>'t'+i)]}).tags,
     notList:one({tags:'Clue'}),notText:one({tags:[1]}),badX:one({x:{chapter:0}}),badTag:one({x:{tag:7}}),notRecord:one({x:false}),plain:one({}),
     badCard:one({x:{card:'night'}}),badSeed:one({x:{card:{v:1,mood:'night',palette:'midnight',ornament:'moon',layout:'scatter',type:'storybook',seed:-1}}}),
     newName:one({x:{card:{v:1,mood:'night',palette:'aurora',ornament:'moon',layout:'scatter',type:'storybook',seed:3,extra:'dropped'}}}).x?.card,
     badQuiet:one({x:{card:{v:1,mood:'love',palette:'rose',ornament:'bloom',layout:'centered',type:'storybook',seed:3,quiet:7}}}),
     badAccent:one({x:{card:{v:1,mood:'love',palette:'rose',ornament:'bloom',layout:'centered',type:'storybook',seed:3,accent:'x'.repeat(41)}}}),
     newQuiet:one({x:{card:{v:1,mood:'love',palette:'rose',ornament:'bloom',layout:'centered',type:'storybook',seed:3,quiet:'wistful',accent:'souls'}}}).x?.card,
     plainJSON:AnnotationTools.exportFile(plain,'json').content,plainMD:AnnotationTools.exportFile(plain,'markdown').content};});
   check(rules.clean?.[0]==='plot twist'&&rules.clean[1]==='Clue'&&rules.clean[2]==='a b'&&rules.clean[3]==='x'.repeat(40)&&rules.clean.length===12&&!rules.clean.includes('CLUE'),
    `${prefix}: tags are tidied (no #, single spaces, no commas, 40 characters), one per spelling, at most 12`,rules.clean);
   check(rules.notList==='Invalid tags for annotation 1'&&rules.notText==='Invalid tags for annotation 1'&&[rules.badX,rules.badTag,rules.notRecord,rules.badCard,rules.badSeed,rules.badQuiet,rules.badAccent].every(m=>m==='Invalid X details for annotation 1')&&
    rules.newQuiet?.quiet==='wistful'&&rules.newQuiet?.accent==='souls'&&
    JSON.stringify(rules.newName)==='{"v":1,"mood":"night","palette":"aurora","ornament":"moon","layout":"scatter","type":"storybook","seed":3}',
    `${prefix}: malformed tags or Post to X details (a card design, its quiet kind and accent word included) are refused; a design name this reader doesn't know is kept, other extras dropped`,rules);
   check(!('tags' in rules.plain)&&!('x' in rules.plain)&&!rules.plainJSON.includes('"tags"')&&!rules.plainMD.includes('**Tags:**'),`${prefix}: an annotation without tags exports exactly as before`,rules);
   const backup=await page.evaluate(()=>PensieveAnnotations.backup());
   await page.evaluate(()=>{finalizeSelection('discard');for(const h of highlights)removeHlSpan(h.id);highlights=[];saveHighlights();});
   await importReview(page,backup);
   const anchored=await page.locator('.annotation-review-row select').first().inputValue();
   check(anchored!=='unplaced',`${prefix}: a verified saved location disambiguates repeated quotations in a Pensieve backup`,anchored);
   await importCommit(page);s=await inspect(page);
   check(s.highlights.length===1&&s.highlights[0].style==='underline'&&s.highlights[0].start===backup.annotations[0].location.start&&s.highlights[0].end===backup.annotations[0].location.end,`${prefix}: JSON restoration recovers the exact saved range and underline`,s);
   check(s.highlights[0].tags?.join()==='Reaction,plot twist'&&s.highlights[0].x?.chapter===4&&s.highlights[0].x?.tag==='#Fixture'&&JSON.stringify(s.highlights[0].x?.card)===JSON.stringify(CARD),`${prefix}: restoring from the file brings back the note's tags and Post to X details, its card design too`,s.highlights[0]);
   await importReview(page,backup);await importCommit(page);s=await inspect(page);
   check(s.highlights.length===1,`${prefix}: repeating a Pensieve import creates no duplicate`,s);
   const retagged=structuredClone(backup);retagged.annotations[0].tags=['Clue','reaction'];
   await importReview(page,retagged);
   const retagRow=await page.locator('.annotation-review-row').first().textContent();
   check(await page.locator('.annotation-review-row select').first().inputValue()==='skip'&&retagRow.includes('Tags: Clue, reaction'),`${prefix}: an annotation that differs only in its tags needs conflict review, which shows the imported tags`,retagRow);
   await page.locator('.annotation-review-row select').first().selectOption('replace');await importCommit(page);s=await inspect(page);
   check(s.highlights.length===1&&s.highlights[0].tags?.join()==='Clue,reaction'&&s.highlights[0].x?.tag==='#Fixture',`${prefix}: accepting it changes the tags on the same annotation`,s);
   const reordered=structuredClone(retagged);reordered.annotations[0].tags=['REACTION','clue'];
   await importReview(page,reordered);
   check(await page.locator('.annotation-review-row select').first().inputValue()==='skip'&&/already present/i.test(await page.locator('.annotation-review-row').first().textContent()),`${prefix}: the same tags in another order or case are already present`);
   await importCommit(page);
   const revised=structuredClone(backup);revised.annotations[0].note='An imported note edit';
   await importReview(page,revised);
   check(await page.locator('.annotation-review-row select').first().inputValue()==='skip',`${prefix}: edits to an existing annotation require conflict review`);
   await importCommit(page);s=await inspect(page);
   check(s.highlights[0].note.includes('🟩'),`${prefix}: keeping an existing annotation preserves its note`);
   await importReview(page,revised);await page.locator('.annotation-review-row select').first().selectOption('replace');await importCommit(page);s=await inspect(page);
   check(s.highlights.length===1&&s.highlights[0].note==='An imported note edit',`${prefix}: explicitly accepting an imported edit updates the same annotation`,s);
   await page.evaluate(()=>{highlights[0].note+=' 🟩';saveHighlights();});
   await importReview(page,lithium('A turquoise lantern illuminated the northern doorway.'));
   const unique=await page.locator('.annotation-review-row select').first().inputValue();
   check(unique==='0',`${prefix}: a unique quotation matches despite different edition and chapter labels`,unique);
   await importCommit(page);s=await inspect(page);
   check(s.highlights.length===2&&s.highlights[1].style==='highlight'&&s.highlights[1].note==='A preserved note'&&!s.highlights[1].unplaced,`${prefix}: Lithium import creates a plain highlight with its note and exact colour`,s);
   await importReview(page,lithium('A turquoise lantern illuminated the northern doorway.'));await importCommit(page);s=await inspect(page);
   check(s.highlights.length===2,`${prefix}: repeating Lithium HTML import creates no duplicate`,s);
   await importReview(page,lithium('The bell rang twice.'));
   const ambiguous=await page.locator('.annotation-review-row select').first().inputValue();
   check(ambiguous==='unplaced'&&await page.locator('.annotation-review-row option').count()>=5,`${prefix}: repeated quotations require a placement choice`,ambiguous);
   await importCommit(page);
   await importReview(page,lithium('A quotation absent from this edition.','Never lose this note','#f28c59'));await importCommit(page);s=await inspect(page);
   check(s.highlights.filter(h=>h.unplaced).length===2&&s.highlights.some(h=>h.note==='Never lose this note'),`${prefix}: missing and ambiguous passages retain their notes as unplaced annotations`,s);
   const deletionBefore=await page.evaluate(()=>JSON.stringify(highlights));
   await page.evaluate(()=>PensieveAnnotations.showUnplaced(highlights.find(h=>h.note==='Never lose this note')));
   await page.getByRole('button',{name:'Delete',exact:true}).click();
   check(await page.getByRole('dialog',{name:'Delete annotation?',exact:true}).count()===1&&nativeDialogs===0&&deletionBefore===await page.evaluate(()=>JSON.stringify(highlights)),`${prefix}: deletion uses a themed confirmation and leaves the note intact until confirmed`);
   await page.getByRole('button',{name:'Cancel',exact:true}).click();
   check(await page.getByRole('dialog',{name:'Unplaced annotation',exact:true}).count()===1&&deletionBefore===await page.evaluate(()=>JSON.stringify(highlights)),`${prefix}: Cancel returns to the unplaced note without deleting it`);
   await page.getByRole('button',{name:'Delete',exact:true}).click();
   await page.keyboard.press('Escape');
   check(await page.locator('.annotation-overlay').count()===0&&deletionBefore===await page.evaluate(()=>JSON.stringify(highlights)),`${prefix}: Escape dismisses the deletion confirmation without deleting`);
   await page.evaluate(()=>PensieveAnnotations.showUnplaced(highlights.find(h=>h.note==='Never lose this note')));
   await page.getByRole('button',{name:'Delete',exact:true}).click();
   await page.evaluate(()=>window.__handleBack());
   check(await page.locator('.annotation-overlay').count()===0&&deletionBefore===await page.evaluate(()=>JSON.stringify(highlights)),`${prefix}: Back dismisses the deletion confirmation without deleting`);
   await page.evaluate(()=>PensieveAnnotations.showUnplaced(highlights.find(h=>h.note==='Never lose this note')));
   await page.getByRole('button',{name:'Delete',exact:true}).click();
   await page.waitForTimeout(40);await page.keyboard.press('Shift+Tab');
   check(await page.getByRole('button',{name:'Delete',exact:true}).evaluate(b=>b===document.activeElement),`${prefix}: confirmation traps keyboard focus inside its actions`);
   await page.getByRole('button',{name:'Delete',exact:true}).click();
   check(await page.locator('.annotation-overlay').count()===0&&!await page.evaluate(()=>JSON.parse(localStorage.getItem(HN)).some(h=>h.note==='Never lose this note')),`${prefix}: explicit confirmation deletes the selected annotation and note`);
   await page.evaluate(text=>{highlights=JSON.parse(text);saveHighlights();},deletionBefore);
   const attach=await page.evaluate(()=>{const h=highlights.find(h=>h.note==='Never lose this note');PensieveAnnotations.showUnplaced(h);return h.id;});
   await page.locator('.annotation-dialog button').filter({hasText:'Attach to text I select'}).click();
   check(await page.locator('.annotation-attach-banner').count()===1,`${prefix}: manual attachment displays a persistent cancel control`);
   await page.evaluate(()=>window.__handleBack());
   check(await page.locator('.annotation-attach-banner').count()===0,`${prefix}: Back cancels attachment before navigating`);
   await page.evaluate(id=>PensieveAnnotations.showUnplaced(highlights.find(h=>h.id===id)),attach);
   await page.locator('.annotation-dialog button').filter({hasText:'Attach to text I select'}).click();
   await page.evaluate(()=>{const d=curFrame().contentDocument,p=d.getElementById('p2'),n=ReadingLayout.textNodes(d).find(n=>p.contains(n)&&n.length>140),s=d.getSelection();s.setBaseAndExtent(n,0,n,70);});await page.waitForTimeout(240);s=await inspect(page);
   check(s.highlights.find(h=>h.id===attach)?.unplaced!==true&&s.highlights.find(h=>h.id===attach)?.note==='Never lose this note'&&s.highlights.length===4,`${prefix}: manual selection attaches an unplaced annotation without creating another one`,s);
   await page.evaluate(()=>{
    finalizeSelection('discard');localStorage.setItem('hp:second-book:highlights',JSON.stringify([{id:'second',ch:0,pid:'document',start:0,end:4,text:'Text',color:'hl-p',note:'Second book'}]));
    const config=AnnotationTools.palette(annotationPalette);config.colors.find(c=>c.id==='hl-p').hex='#54fcff';config.colors.find(c=>c.id==='hl-p').name='Turquoise';localStorage.setItem('reader:annotation-palette',JSON.stringify(config));PensieveAnnotations.refreshPalette();
   });
   const swapped=await page.evaluate(()=>({first:annotationHex(highlights.find(h=>h.color==='hl-p')),second:annotationHex(JSON.parse(localStorage.getItem('hp:second-book:highlights'))[0]),data:JSON.parse(localStorage.getItem(HN))}));
   check(swapped.first==='#54fcff'&&swapped.second==='#54fcff'&&swapped.data.some(h=>h.note.includes('🟩')),`${prefix}: swapping a colour updates both books while keeping notes and locations`,swapped);
   await page.evaluate(()=>{const p=AnnotationTools.palette(annotationPalette);p.colors=p.colors.filter(c=>c.id!=='hl-p');p.rules['hl-p']='hl-t';localStorage.setItem('reader:annotation-palette',JSON.stringify(p));PensieveAnnotations.refreshPalette();});
   const replaced=await page.evaluate(()=>({first:highlights.map(h=>h.color),second:JSON.parse(localStorage.getItem('hp:second-book:highlights'))[0]}));
   check(!replaced.first.includes('hl-p')&&replaced.second.color==='hl-t'&&replaced.second.note==='Second book',`${prefix}: removing with replacement migrates both books and retains notes`,replaced);
   await page.evaluate(()=>{const p=AnnotationTools.palette(annotationPalette);p.colors=p.colors.filter(c=>c.id!=='hl-t');p.rules['hl-t']=null;p.rules['hl-p']=null;localStorage.setItem('reader:annotation-palette',JSON.stringify(p));PensieveAnnotations.refreshPalette();});
   const deleted=await page.evaluate(()=>({first:highlights,second:JSON.parse(localStorage.getItem('hp:second-book:highlights'))}));
   check(deleted.second.length===0&&deleted.first.every(h=>h.color!=='hl-t'),`${prefix}: explicit colour deletion removes its annotations and notes across books`,deleted);
   await page.evaluate(()=>openDrawer('notes'));await page.evaluate(()=>PensieveAnnotations.exportMenu());
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.annotation-dialog button').filter({hasText:/^Pensieve JSON$/}).click()]);
   await download.saveAs(path.join(out,prefix.replace('/','-')+'.json'));
   const saved=JSON.parse(fs.readFileSync(path.join(out,prefix.replace('/','-')+'.json'),'utf8'));
   check(saved.format==='pensieve.annotations'&&saved.annotations.length===deleted.first.length,`${prefix}: an actual exported download contains the current annotations`,saved);
   const before=await page.evaluate(()=>localStorage.getItem(HN));
   await page.evaluate(text=>{window.__onPause();void PensieveAnnotations.receiveImport(text)},lithium('A turquoise lantern illuminated the northern doorway.'));
   await page.waitForTimeout(220);
   check(await page.locator('.annotation-dialog button').filter({hasText:/^Import$/}).count()===0,`${prefix}: matching pauses while the native app-visibility hook is paused`);
   await page.evaluate(()=>window.__onResume());await page.waitForFunction(()=>[...document.querySelectorAll('.annotation-dialog button')].some(b=>b.textContent==='Import'));
   await page.evaluate(()=>PensieveAnnotations.close());
   check(before===await page.evaluate(()=>localStorage.getItem(HN)),`${prefix}: foreground matching can be cancelled without writing annotations`);
   await page.evaluate(()=>PensieveAnnotations.receiveImport('{"format":"bad"}'));
   check(await page.locator('.annotation-dialog').textContent().then(t=>t.includes('Unsupported'))&&before===await page.evaluate(()=>localStorage.getItem(HN)),`${prefix}: invalid input leaves stored annotations untouched`);
   await page.evaluate(()=>PensieveAnnotations.close());await page.evaluate(()=>PensieveAnnotations.exportMenu());
   await page.evaluate(()=>window.__handleBack());
   check(await page.locator('.annotation-overlay').count()===0&&await page.evaluate(()=>isDrawerOpen()),`${prefix}: Back closes the transfer dialog before the drawer`);
   await page.screenshot({path:path.join(out,prefix.replace('/','-')+'-drawer.png')});
   await page.evaluate(()=>PensieveAnnotations.exportMenu());
   await page.screenshot({path:path.join(out,prefix.replace('/','-')+'-export.png')});
   await page.evaluate(()=>PensieveAnnotations.close());
   const uploaded=page.waitForEvent('filechooser');
   await page.evaluate(()=>PensieveAnnotations.pickImport());
   const picker=await uploaded;
   await picker.setFiles({name:'Lithium.html',mimeType:'text/html',buffer:Buffer.from(lithium('A turquoise lantern illuminated the northern doorway.','Uploaded through the browser picker'))});
   await page.waitForFunction(()=>[...document.querySelectorAll('.annotation-dialog button')].some(b=>b.textContent==='Import'));
   await page.screenshot({path:path.join(out,prefix.replace('/','-')+'-import.png')});
   await importCommit(page);s=await inspect(page);
   check(s.highlights.some(h=>h.note==='Uploaded through the browser picker'),`${prefix}: a real file chooser reads and imports a Lithium HTML file`);
   check(errors.length===0,`${prefix}: no reader errors`,errors);
   await page.close();
  }

  for(const shell of ['HP-Library','original-theme']) {
   const page=await browser.newPage({viewport:{width:412,height:732},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   const base=`http://127.0.0.1:${server.address().port}/${shell}/`;
   await page.goto(base+'reader.html?book=book&root=/__selection/');await page.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
   const record=await page.evaluate(()=>{const d=curFrame().contentDocument,text=ReadingLayout.textNodes(d).map(n=>n.textContent).join(''),quote='A turquoise lantern illuminated the northern doorway.',start=text.indexOf(quote);const h={id:'library-underline',ch:0,pid:'document',start,end:start+quote.length,text:quote,color:'hl-t',style:'underline',note:'Library note 🟩'};highlights=[h];saveHighlights();return h;});
   await page.goto(base+'annotation-library.html?book=book&root=/__selection/&action=export');await page.waitForFunction(()=>AnnotationLibrary.ready);
   const before=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
   check(await page.locator('iframe').count()===0&&await page.locator('.annotation-dialog').textContent().then(t=>t.includes('Selection toolbar fixture')),`${shell}/library: selected-book transfer loads without a reader frame`);
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.annotation-dialog button').filter({hasText:/^Pensieve JSON$/}).click()]);
   const file=path.join(out,shell+'-library.json');await download.saveAs(file);const backup=JSON.parse(fs.readFileSync(file,'utf8'));
   check(backup.annotations.length===1&&backup.annotations[0].style==='underline'&&backup.annotations[0].note===record.note&&backup.annotations[0].location.start===record.start,`${shell}/library: real download exports the selected book's exact annotation`);
   const missing=lithium('A passage absent from this book.','Unplaced library note');
   const uploaded=page.waitForEvent('filechooser');await page.evaluate(()=>AnnotationLibrary.pickImport());const picker=await uploaded;
   await picker.setFiles({name:'Lithium.html',mimeType:'text/html',buffer:Buffer.from(missing)});await page.waitForFunction(()=>[...document.querySelectorAll('.annotation-dialog button')].some(b=>b.textContent==='Import'));
   check(await page.locator('.annotation-review-row select').inputValue()==='unplaced',`${shell}/library: picker import reviews missing passages before saving`);
   await page.screenshot({path:path.join(out,shell+'-library-import.png')});await importCommit(page);
   const after=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
   const changes=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k]);
   check(changes.every(k=>k==='hp:book:highlights'||k==='reader:annotation-palette')&&JSON.parse(after['hp:book:highlights']).length===2,`${shell}/library: import changes annotations/palette while preserving every reading key`,changes);
   await page.goto(base+'reader.html?book=book&root=/__selection/');await page.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
   check(await page.evaluate(()=>highlights.length===2&&highlights.some(h=>h.style==='underline'&&h.note==='Library note 🟩')&&highlights.some(h=>h.unplaced&&h.note==='Unplaced library note'))&&errors.length===0,`${shell}/library: transferred records reopen intact in the reader without errors`,errors);
   await page.close();
  }

  const retryPage=await browser.newPage({viewport:{width:412,height:732}});
  await retryPage.addInitScript(()=>{
   window.__nativePalette=JSON.stringify({version:1,colors:[{id:'hl-y',name:'Yellow',hex:'#f7ed7c'}],rules:{}});
   window.BookshelfNative={getAnnotationPalette:()=>__nativePalette,setAnnotationPalette:raw=>{
    const old=JSON.parse(__nativePalette),incoming=JSON.parse(raw);
    if(old.colors.some(c=>!incoming.colors.some(n=>n.id===c.id&&n.hex===c.hex&&n.name===c.name)))return false;
    __nativePalette=raw;return true;
   }};
  });
  await retryPage.goto(`http://127.0.0.1:${server.address().port}/HP-Library/reader.html?book=book&root=/__selection/`);
  await retryPage.waitForFunction(()=>curFrame()?._readerReady&&!activeNavigation);
  await importReview(retryPage,lithium('A turquoise lantern illuminated the northern doorway.','Retry preserves this note','#123456'));
  await retryPage.evaluate(()=>{
   window.__failAnnotationWrite=true;const original=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){if(k==='hp:book:highlights'&&__failAnnotationWrite){__failAnnotationWrite=false;throw new DOMException('Simulated write failure','QuotaExceededError')}return original.call(this,k,v)};
  });
  await importCommit(retryPage);
  check(await retryPage.evaluate(()=>JSON.parse(localStorage.getItem(HN)||'[]').length===0), 'native bridge contract: a failed annotation write preserves the previous records');
  check(await retryPage.evaluate(()=>JSON.parse(__nativePalette).colors.length===2), 'native bridge contract: an unused imported colour may remain after a failed write');
  await importCommit(retryPage);
  const retried=await retryPage.evaluate(()=>({records:JSON.parse(localStorage.getItem(HN)),colours:JSON.parse(__nativePalette).colors}));
  check(retried.records.length===1&&retried.records[0].note==='Retry preserves this note'&&retried.colours.length===2, 'native bridge contract: retry reuses the persisted colour and saves the annotation once',retried);
  await retryPage.close();
 } finally {
  fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({passed,failed,results},null,2));
  await browser.close();await new Promise(r=>server.close(r));
 }
 console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
