#!/usr/bin/env node
// Edited real exports, browser file chooser, library review and persistent merge.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process');
const {chromium}=require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root=path.resolve(__dirname,'..'),out=path.resolve(root,process.env.SOL_EDITED_OUT||'verification/sol-validation/edited-annotation-import-2026-10-13/browser');
fs.mkdirSync(out,{recursive:true});
const prior=process.env.SOL_ANNOTATIONS_REF?execFileSync('git',['show',`${process.env.SOL_ANNOTATIONS_REF}:HP-Library/annotation-tools.js`],{cwd:root}):null;
const chapter='<html><body><p>A turquoise lantern illuminated the northern doorway.</p><p>The bell rang twice.</p><p>The bell rang twice.</p></body></html>';
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/__edited/book/')) {
  res.setHeader('Content-Type','application/xml');
  const name=u.pathname.slice('/__edited/book/'.length);
  if(name==='META-INF/container.xml')return res.end('<container><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
  if(name==='package.opf')return res.end('<package><metadata><title>Edited export fixture</title><identifier>sol-edited</identifier></metadata><manifest><item id="one" href="chapter.xhtml" media-type="text/html"/></manifest><spine><itemref idref="one"/></spine></package>');
  if(name==='chapter.xhtml')return res.end(chapter);
  res.writeHead(404);return res.end();
 }
 const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
 if(prior&&path.basename(file)==='annotation-tools.js')return res.end(prior);
 fs.createReadStream(file).pipe(res);
});
let passed=0,failed=0;const results=[];
function check(ok,label,evidence){results.push({label,passed:!!ok,evidence});if(ok){passed++;console.log('[PASS] '+label);}else{failed++;console.error('[FAIL] '+label+' '+JSON.stringify(evidence));}}
async function stored(page){return page.evaluate(()=>JSON.parse(localStorage.getItem('hp:book:highlights')||'[]'));}
async function seed(page,all=false){return page.evaluate(all=>{
 const source=window.__export.annotations;
 const original={id:'destination-only',sourceId:'',ch:-1,pid:'document',start:0,end:0,unplaced:true,text:'An existing destination note.',note:'Never delete this',color:'hl-y',colorHex:'#f7ed7c',style:'highlight'};
 const records=all?[original,...source.map(a=>({id:a.id,sourceId:a.id,ch:0,pid:'document',start:a.location.start,end:a.location.end,text:a.text,note:a.note,color:a.color.id,colorHex:a.color.hex,style:a.style}))]:[original];
 AnnotationLibrary.model.highlights=records;localStorage.setItem('hp:book:highlights',JSON.stringify(records));window.__annotationWrites=0;
 return records;
},all);}
async function content(page,format,ids,strip=''){return page.evaluate(({format,ids,strip})=>{
 let text=AnnotationTools.exportFile(__export,format).content;
 if(format==='html') {
  const doc=new DOMParser().parseFromString(text,'text/html');
  for(const item of doc.querySelectorAll('article.annotation')) {
   if(!ids.includes(item.dataset.annotationId))item.remove();else if(strip)item.removeAttribute('data-annotation-id');
  }
  if(strip==='all')doc.getElementById('pensieve-annotations').remove();
  return '<!doctype html>'+doc.documentElement.outerHTML;
 }
 text=text.replace(/<!-- pensieve-annotation:([A-Za-z0-9+/=]+) -->[\s\S]*?(?=<!-- pensieve-annotation:|<!-- pensieve-annotations-v1:)/g,(entry,code)=>ids.includes(JSON.parse(atob(code)).id)?entry:'');
 if(strip)text=text.replace(/<!-- pensieve-annotation:[\s\S]*?-->/g,'');
 if(strip==='all')text=text.replace(/<!--[\s\S]*?-->/g,'');
 return text;
},{format,ids,strip});}
async function parse(page,text){return page.evaluate(text=>{
 try{return {data:AnnotationTools.parseFile(text)};}catch(e){return {code:e.code,error:e.message,count:e.count,recovery:e.recovery};}
},text);}
async function upload(page,text,format){
 const event=page.waitForEvent('filechooser');await page.evaluate(()=>AnnotationLibrary.pickImport());const picker=await event;
 await picker.setFiles({name:'Edited.'+(format==='html'?'html':'md'),mimeType:format==='html'?'text/html':'text/markdown',buffer:Buffer.from(text)});
 await page.waitForFunction(()=>[...document.querySelectorAll('.annotation-dialog button')].some(b=>b.textContent==='Import'||b.textContent==='Review recovered entries'||b.textContent==='Close'));
}
async function commit(page){await page.getByRole('button',{name:'Import',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.annotation-overlay'));}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:'/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
 try {
  for(const shell of ['HP-Library','original-theme']) {
   const page=await browser.newPage({viewport:{width:412,height:732}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto(`http://127.0.0.1:${server.address().port}/${shell}/annotation-library.html?book=book&root=/__edited/`);await page.waitForFunction(()=>AnnotationLibrary.ready);
   await page.evaluate(chapter=>{
    const doc=new DOMParser().parseFromString(chapter,'text/html'),text=ReadingLayout.textNodes(doc).map(n=>n.textContent).join('');
    window.__export={format:'pensieve.annotations',version:1,book:{title:AnnotationLibrary.book.title,identifier:AnnotationLibrary.book.identifier},annotations:[
     {id:'source-a',text:'A turquoise lantern illuminated the northern doorway.',note:'Keep note A 🟩',chapter:'Section 1',color:{id:'hl-t',name:'Turquoise',hex:'#44ffc7'},style:'underline',location:{href:'chapter.xhtml',pid:'document',start:0,end:52}},
     {id:'source-b',text:'The bell rang twice.',note:'Keep note B',chapter:'Section 1',color:{id:'hl-y',name:'Yellow',hex:'#f7ed7c'},style:'highlight',location:{href:'chapter.xhtml',pid:'document',start:text.lastIndexOf('The bell rang twice.'),end:text.length}}
    ]};
    const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='hp:book:highlights')window.__annotationWrites++;return set.call(this,k,v);};
   },chapter);
   for(const format of ['markdown','obsidian','html']) {
    const prefix=`${shell}/${format}`;
    for(const ids of [['source-a'],['source-b'],[]]) {
     const file=await content(page,format,ids),parsed=await parse(page,file);
     check(parsed.data?.annotations.map(a=>a.id).join(',')===ids.join(','),`${prefix}: deleting complete entries selects only survivors (${ids.join(',')||'none'})`,parsed);
     if(ids.length)check(parsed.data?.annotations[0].note.startsWith('Keep note')&&parsed.data.annotations[0].location!==null,`${prefix}: surviving note and exact saved location are retained`);
    }
    const before=await seed(page),one=await content(page,format,['source-b']);await upload(page,one,format);
    const review=await page.locator('.annotation-review-row').allTextContents();
    check(review.length===1&&review[0].includes('Keep note B')&&!review[0].includes('Keep note A'),`${prefix}: real file upload reviews only the surviving entry`,review);
    if(!prior)check(await page.locator('.annotation-review-row select').inputValue()!=='unplaced',`${prefix}: the saved range disambiguates the surviving repeated quote`);
    await commit(page);let after=await stored(page);
    check(after.length===2&&after[1].sourceId==='source-b'&&JSON.stringify(after[0])===JSON.stringify(before[0]),`${prefix}: importing an edited file preserves the destination and never resurrects removed entries`,after);
    await page.evaluate(text=>AnnotationLibrary.receiveImport(text),one);await commit(page);after=await stored(page);
    check(after.length===2,`${prefix}: a repeated edited import is idempotent`);
    const existing=await seed(page,true),empty=await content(page,format,[]);await page.evaluate(text=>AnnotationLibrary.receiveImport(text),empty);
    const noEntries=await page.locator('.annotation-dialog').textContent();
    check(noEntries.includes('no visible annotations')&&await page.getByRole('button',{name:'Import',exact:true}).count()===0,`${prefix}: removing every entry gives a no-op notice`,noEntries);
    check(JSON.stringify(await stored(page))===JSON.stringify(existing)&&await page.evaluate(()=>__annotationWrites)===0,`${prefix}: an empty edited export performs no writes and keeps all existing annotations`);
    await page.evaluate(()=>AnnotationLibrary.close());
    await page.evaluate(text=>AnnotationLibrary.receiveImport(text),one);await commit(page);
    check(JSON.stringify(await stored(page))===JSON.stringify(existing),`${prefix}: a removed export entry does not delete its existing destination annotation`);
    const stripped=await content(page,format,['source-b'],'ids'),recovery=await parse(page,stripped);
    check(recovery.code==='ANNOTATION_RECOVERY_REQUIRED'&&recovery.recovery?.annotations.length===1&&recovery.recovery.annotations[0].id==='source-b',`${prefix}: stripped identifiers require explicit visible-only recovery`,recovery);
    const unchanged=await seed(page);await upload(page,stripped,format);
    check(await page.getByRole('button',{name:'Review recovered entries',exact:true}).count()===1&&await page.locator('.annotation-review-row').count()===0&&await page.evaluate(()=>__annotationWrites)===0,`${prefix}: recovery requires a decision before review or writes`);
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    check(JSON.stringify(await stored(page))===JSON.stringify(unchanged),`${prefix}: cancelling recovery preserves destination annotations`);
    if(!prior) {
     await upload(page,stripped,format);await page.getByRole('button',{name:'Review recovered entries',exact:true}).click();await page.getByRole('button',{name:'Import',exact:true}).waitFor();
     check(await page.locator('.annotation-review-row').count()===1&&await page.locator('.annotation-review-row select').inputValue()!=='unplaced',`${prefix}: explicit recovery reviews only the surviving passage at its saved location`);
     await page.screenshot({path:path.join(out,shell+'-'+format+'-recovered-review.png')});await commit(page);after=await stored(page);
     check(after.length===2&&after[1].sourceId==='source-b'&&JSON.stringify(after[0])===JSON.stringify(unchanged[0]),`${prefix}: recovery imports the survivor and preserves existing notes`,after);
     const bare=await content(page,format,['source-b'],'all');const unanchored=await parse(page,bare);
     check(unanchored.code==='ANNOTATION_RECOVERY_REQUIRED'&&unanchored.recovery.annotations.length===1&&!unanchored.recovery.annotations[0].id&&unanchored.recovery.annotations[0].location===null,`${prefix}: fully stripped metadata never invents identity or location`);
     await seed(page);await upload(page,bare,format);await page.getByRole('button',{name:'Review recovered entries',exact:true}).click();await page.getByRole('button',{name:'Import',exact:true}).waitFor();
     check(await page.locator('.annotation-review-row select').inputValue()==='unplaced',`${prefix}: recovery without metadata leaves a repeated quote for explicit placement`);
     await commit(page);after=await stored(page);check(after.length===2&&after[1].unplaced&&after[1].note==='Keep note B',`${prefix}: recovery without metadata retains the surviving note unplaced`);
    }
   }
   const json=await page.evaluate(()=>AnnotationTools.parseFile(AnnotationTools.exportFile(__export,'json').content));
   check(json.annotations.length===2,`${shell}: Pensieve JSON remains a complete backup`);
   // Quote changes without identifiers cannot claim a former annotation's identity.
   const modified=(await content(page,'html',['source-a'],'ids')).replace('A turquoise lantern illuminated the northern doorway.','A visibly edited quotation.');
   const edited=await parse(page,modified);
   check(edited.recovery?.annotations.length===1&&!edited.recovery.annotations[0].id&&edited.recovery.annotations[0].location===null&&edited.recovery.annotations[0].text==='A visibly edited quotation.',`${shell}: an unidentified edited quote receives no guessed old identity`,edited);
   check(errors.length===0,`${shell}: no library script errors`,errors);await page.close();
  }
 } finally {fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed,failed,results},null,2));await browser.close();await new Promise(r=>server.close(r));}
 console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
