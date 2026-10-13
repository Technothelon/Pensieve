#!/usr/bin/env node
const assert=require('node:assert/strict');
const A=require('../HP-Library/annotation-tools.js');
let passed=0;
function test(name,fn){fn();passed++;console.log('[PASS] '+name);}
test('whitespace, smart quotes and soft hyphens map back to exact source offsets',()=>{
 const text='prefix “a\u00adb\n   cd” suffix';const m=A.matches(text,'"ab cd"');
 assert.equal(m.length,1);assert.equal(text.slice(m[0].start,m[0].end),'“a\u00adb\n   cd”');
});
test('incremental normalization preserves raw offsets across whitespace, soft hyphens and surrogate boundaries',()=>{
 const text='a'.repeat(4095)+' \r\n \u00ad“🟩” marker';const n=A.normalizer();
 for(let i=0;i<text.length;i+=4096)n.append(text.slice(i,i+4096));
 assert.deepEqual(A.findMatches(n.finish(),'"🟩" marker'),[{start:4100,end:4111}]);
});
test('repeated matches include overlapping occurrences',()=>assert.deepEqual(A.matches('aaaa','aa'),[{start:0,end:2},{start:1,end:3},{start:2,end:4}]));
test('Unicode offsets retain JavaScript UTF-16 indexing',()=>assert.deepEqual(A.matches('a🟩b🟩c','🟩b'),[{start:1,end:4}]));
test('a quotation with no match has no guessed location',()=>assert.deepEqual(A.matches('A changed edition.','A missing quotation.'),[]));
test('explicit removal deletes attached notes and replaces only the requested entry',()=>{
 const records=[{id:'p',color:'hl-p',note:'Delete me'},{id:'g',color:'hl-g',note:'Keep me'},{id:'b',color:'hl-b',note:'Move me'}];
 assert.deepEqual(A.migrate(records,{rules:{'hl-p':null,'hl-b':'hl-t'}}),[{id:'g',color:'hl-g',note:'Keep me'},{id:'b',color:'hl-t',note:'Move me'}]);
 assert.equal(records.length,3);
});
test('storage failures preserve the failed book and migration retries are idempotent',()=>{
 const data=new Map([['hp:one:highlights','[{"color":"hl-p","note":"one"}]'],['hp:two:highlights','[{"color":"hl-p","note":"two"}]'],['other','untouched']]);
 let fail=true;const store={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k),setItem:(k,v)=>{if(k==='hp:two:highlights'&&fail)throw Error('Disk full');data.set(k,v)}};
 const config={rules:{'hl-p':'hl-t'}};
 assert.throws(()=>A.migrateStorage(store,config));assert.equal(JSON.parse(data.get('hp:two:highlights'))[0].color,'hl-p');
 fail=false;assert.equal(A.migrateStorage(store,config),1);assert.equal(A.migrateStorage(store,config),0);assert.equal(data.get('other'),'untouched');
});
test('invalid colours, duplicate entries and replacement cycles are rejected',()=>{
 const p=A.palette();p.colors[0].hex='url(http://example.com)';assert.throws(()=>A.palette(p));
 const duplicate=A.palette();duplicate.colors.push({...duplicate.colors[0]});assert.throws(()=>A.palette(duplicate));
 const cycle=A.palette();cycle.rules['hl-p']='hl-y';assert.throws(()=>A.palette(cycle));
});
const data={format:'pensieve.annotations',version:1,book:{title:'A <book>',author:'Author'},annotations:[{id:'one',text:'Quoted **literal** text\nwith an emoji 🟩',note:'A note\n> with literal symbols',style:'underline',color:{id:'hl-t',name:'Turquoise',hex:'#44ffc7'},location:{href:'chapter.xhtml',pid:'document',start:10,end:70}}]};
for(const format of ['markdown','obsidian','json'])test(format+' round-trip preserves all exported fields',()=>{
 const file=A.exportFile(data,format),decoded=A.parseFile(file.content);
 assert.deepEqual(decoded,A.validate(data));
});
test('owned Markdown notes can be edited without changing the hidden location',()=>{
 const file=A.exportFile(data,'markdown').content.replace('A note','An edited note');const decoded=A.parseFile(file);
 assert.ok(decoded.annotations[0].note.startsWith('An edited note'));assert.equal(decoded.annotations[0].location.start,10);
});
const two={...data,annotations:[{...data.annotations[0],chapter:'First'}, {...data.annotations[0],id:'two',text:'Another surviving passage.',note:'Keep this note',chapter:'Second',location:{href:'second.xhtml',pid:'document',start:5,end:31}}]};
function keepMarkdown(text, ids) {
 return text.replace(/<!-- pensieve-annotation:([A-Za-z0-9+/=]+) -->[\s\S]*?(?=<!-- pensieve-annotation:|<!-- pensieve-annotations-v1:)/g,(entry,code)=>ids.includes(JSON.parse(Buffer.from(code,'base64').toString()).id)?entry:'');
}
for(const format of ['markdown','obsidian']) {
 for(const ids of [['one'],['two'],[]])test(`${format}: only surviving complete entries import (${ids.join(',')||'none'})`,()=>{
  const parsed=A.parseFile(keepMarkdown(A.exportFile(two,format).content,ids));
  assert.deepEqual(parsed.annotations,A.validate(two).annotations.filter(a=>ids.includes(a.id)));
 });
 test(`${format}: stripped identifiers require explicit recovery of surviving entries only`,()=>{
  const file=keepMarkdown(A.exportFile(two,format).content,['two']).replace(/<!-- pensieve-annotation:[\s\S]*?-->/g,'');
  assert.throws(()=>A.parseFile(file),e=>e.code==='ANNOTATION_RECOVERY_REQUIRED'&&e.count===1&&e.recovery.annotations.length===1&&e.recovery.annotations[0].id==='two'&&e.recovery.annotations[0].location.href==='second.xhtml');
 });
 test(`${format}: stripping all metadata offers visible-only recovery with no guessed identity`,()=>{
  const file=keepMarkdown(A.exportFile(two,format).content,['two']).replace(/<!--[\s\S]*?-->/g,'');
  assert.throws(()=>A.parseFile(file),e=>e.code==='ANNOTATION_RECOVERY_REQUIRED'&&e.recovery.annotations.length===1&&!e.recovery.annotations[0].id&&e.recovery.annotations[0].location===null&&e.recovery.annotations[0].note==='Keep this note');
 });
}
test('recovery never guesses between identical quotations in hidden metadata',()=>{
 const repeated={...two,annotations:two.annotations.map(a=>({...a,text:'Repeated quotation.'}))};
 const file=keepMarkdown(A.exportFile(repeated,'markdown').content,['two']).replace(/<!-- pensieve-annotation:[\s\S]*?-->/g,'');
 assert.throws(()=>A.parseFile(file),e=>e.code==='ANNOTATION_RECOVERY_REQUIRED'&&e.recovery.annotations.length===1&&!e.recovery.annotations[0].id&&e.recovery.annotations[0].location===null);
});
test('unknown versions and invalid offsets are rejected before import',()=>{
 assert.throws(()=>A.parseFile(JSON.stringify({...data,version:2})));
 const bad=structuredClone(data);bad.annotations[0].location.start=-1;assert.throws(()=>A.validate(bad));
});
test('oversized input and malformed restore metadata are rejected',()=>{
 assert.throws(()=>A.parseFile('x'.repeat(8*1024*1024+1)));
 assert.throws(()=>A.parseFile('<!-- pensieve-annotations-v1:bm90anNvbg== -->'));
});
test('a malformed book does not prevent other books from migrating',()=>{
 const data=new Map([['hp:bad:highlights','broken'],['hp:good:highlights','[{"color":"hl-p","note":"Keep"}]']]);
 const storage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 assert.throws(()=>A.migrateStorage(storage,{rules:{'hl-p':'hl-t'}}));
 assert.equal(data.get('hp:bad:highlights'),'broken');assert.equal(JSON.parse(data.get('hp:good:highlights'))[0].color,'hl-t');
});
console.log(`${passed} passed, 0 failed`);
