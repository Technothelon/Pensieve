#!/usr/bin/env node
// A book script that sets its chapter's location (location.href = …) no longer
// blanks the chapter (October review, gap left by the external-links change): a
// chapter of the book is opened as a link would open it; anything else (another
// site, a file that isn't a chapter) puts the chapter back at its place, and the
// saved place isn't overwritten from the foreign page. SOL_READER_REF=<git ref>
// serves that ref's reader instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_SCRIPTNAV_OUT || 'verification/sol-validation/script-navigation/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const para = (i, p) => `Chapter ${i}, paragraph ${p}. ${'Ordinary prose for the script navigation checks. '.repeat(6)}`;
const chapter = i => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>${Array.from({length: 40}, (_, p) => `<p id="c${i}p${p}">${para(i, p)}</p>`).join('\n')}</body></html>`;
const chapters = [chapter(0), chapter(1), chapter(2)];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__nav/book/')) {
    const name = u.pathname.slice('/__nav/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : name.endsWith('.txt') ? 'text/plain' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Script navigation fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="notes" href="notes.txt" media-type="text/plain"/>${chapters.map((_, i) => `<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if (name === 'nav.xhtml') return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${chapters.map((_, i) => `<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    if (name === 'notes.txt') return res.end('A file of the book that is not a chapter.');
    const m = name.match(/^chapter(\d)\.xhtml$/); if (m && chapters[+m[1]]) return res.end(chapters[+m[1]]);
    res.writeHead(404); return res.end();
  }
  const file = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}[path.extname(file)] || 'application/octet-stream');
  if (REF && path.basename(file) === 'reader.js') return res.end(execFileSync('git', ['show', `${REF}:HP-Library/reader.js`], {cwd: root}));
  fs.createReadStream(file).pipe(res);
});
const results = [];
function check(value, label, evidence) { results.push({passed: !!value, label, evidence}); console.log(`[${value ? 'PASS' : 'FAIL'}] ${label}${value ? '' : ': ' + JSON.stringify(evidence)}`); }
// The chapter's own script sets its location, so a relative link resolves against
// the chapter, as it does in a book (set from the reader page, it would resolve
// against the reader).
async function bookScript(p, target) {
  await p.evaluate(t => {
    const d = curFrame().contentDocument;
    if (!d?.body) return;   // still on the other site: nothing of the book to run a script in
    const s = d.createElement('script');
    s.textContent = `location.href = ${JSON.stringify(t)};`;
    d.body.appendChild(s);
  }, target);
}
// Each case starts from chapter 1 part-way through. A reader that lost the chapter
// to the previous case gets it back first (a fixed reader never needs this).
async function reopenIfLost(p) {
  if ((await state(p)).own) return;
  await p.evaluate(() => loadChapter(1, {offset: 3000, length: 10})); await ready(p, 1);
}
async function ready(p, i, timeout = 8000) {
  try {
    await p.waitForFunction(i => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && curFrame().contentDocument === curFrame()._loadDoc && (i == null || current === i), i, {timeout});
    await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(250);
    return true;
  } catch (_) { return false; }
}
// What the reader shows: its chapter, whether the live frame holds the reader's own document, and the place.
const state = p => p.evaluate(() => {
  const f = curFrame(), d = f.contentDocument, w = f.contentWindow;
  let first = null;
  if (d && d === f._loadDoc) {
    const r = ReadingLayout.capture(d, w);
    first = r && r.offset;
  }
  return {ch: current, own: !!d && d === f._loadDoc, ready: !!f._readerReady, text: d?.body ? d.body.textContent.slice(0, 30) : null, at: first,
    pos: localStorage.getItem('hp:book:pos-chapter1.xhtml'), anchor: localStorage.getItem('hp:book:anchor-chapter1.xhtml')};
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) for (const flow of ['scroll', 'paged']) {
      const prefix = `${shell}/${flow}`, errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      // Another site: the reader is local-only, so this stands in for a page that won't load.
      await ctx.route('https://elsewhere.invalid/**', r => r.fulfill({status: 200, contentType: 'text/plain', body: ''}));
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(flow => localStorage.setItem('hp:book:flow', flow), flow);
      await p.goto(`http://127.0.0.1:${port}/${shell}/reader.html?book=book&root=/__nav/`);
      await ready(p, 0);
      // Chapter 1, part-way through: the place a script's navigation must not lose.
      await p.evaluate(() => loadChapter(1, {offset: 3000, length: 10})); await ready(p, 1);
      await p.evaluate(() => saveReadingPosition()); await p.waitForTimeout(300);
      const before = await state(p);
      check(before.ch === 1 && before.at > 2000, `${prefix}: chapter 1 is open part-way through`, before);

      // The chapter before, laid out beside it, is taken away by its own script: it is
      // prepared again, and the open chapter is untouched.
      const hadPrev = await p.waitForFunction(() => !!frameForChapter(0), null, {timeout: 8000}).then(() => true, () => false);
      await p.evaluate(() => {
        const d = frameForChapter(0)?.contentDocument; if (!d?.body) return;
        window.__prevDoc = d;
        const s = d.createElement('script'); s.textContent = 'location.href = "https://elsewhere.invalid/beside";'; d.body.appendChild(s);
      });
      const prevBack = await p.waitForFunction(() => { const f = frameForChapter(0); return !!f && f.contentDocument !== window.__prevDoc && f.contentDocument.body.textContent.startsWith('Chapter 0'); }, null, {timeout: 8000}).then(() => true, () => false);
      const live = await state(p);
      check(hadPrev && prevBack, `${prefix}: the chapter beside it, taken away by a script, is prepared again`, {hadPrev, prevBack});
      check(live.own && live.ch === 1 && live.at != null && Math.abs(live.at - before.at) < 400, `${prefix}: …and the open chapter is untouched`, live);

      for (const [label, target] of [['another site', 'https://elsewhere.invalid/page'], ['a book file that is not a chapter', 'notes.txt']]) {
        await reopenIfLost(p);
        await bookScript(p, target);
        const back = await ready(p, 1);
        const s = await state(p);
        check(back && s.own && s.text?.startsWith('Chapter 1'), `${prefix}: after a script goes to ${label}, chapter 1 is back`, s);
        check(s.at != null && Math.abs(s.at - before.at) < 400, `${prefix}: …at the place it was`, {before: before.at, after: s.at});
      }
      await reopenIfLost(p);
      await bookScript(p, 'chapter2.xhtml#c2p20');
      const went = await ready(p, 2);
      const s2 = await state(p);
      const on = await p.evaluate(() => { const d = curFrame().contentDocument, w = d?.defaultView, r = d?.getElementById('c2p20')?.getBoundingClientRect(); return !!r && r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight; });
      check(went && s2.own && s2.text?.startsWith('Chapter 2'), `${prefix}: a script that goes to another chapter opens it in the reader`, s2);
      check(on, `${prefix}: …at the place its link names`, null);
      await p.evaluate(() => loadChapter(1)); await ready(p, 1);
      const s1 = await state(p);
      check(s1.at != null && Math.abs(s1.at - before.at) < 400, `${prefix}: chapter 1's saved place survived`, {before: before.at, after: s1.at});

      // A chapter that keeps leaving is put back three times in ten seconds, then
      // left alone with a hint rather than reloaded over and over.
      await p.evaluate(() => loadChapter(2, 'start')); await ready(p, 2);
      let putBack = 0;
      for (let k = 0; k < 3; k++) { await bookScript(p, 'https://elsewhere.invalid/again'); if (await ready(p, 2) && (await state(p)).own) putBack++; }
      check(putBack === 3, `${prefix}: a chapter that leaves three times is put back each time`, putBack);
      await p.evaluate(() => { window.__loads = 0; curFrame().addEventListener('load', () => window.__loads++); });
      await bookScript(p, 'https://elsewhere.invalid/again');
      await p.waitForTimeout(1200);
      const alone = await p.evaluate(() => ({loads: window.__loads, own: curFrame().contentDocument === curFrame()._loadDoc && !!curFrame()._loadDoc, hint: document.getElementById('pull-hint')?.textContent}));
      check(alone.loads === 1 && !alone.own && /keeps leaving/.test(alone.hint || ''), `${prefix}: the fourth time it is left alone, with a hint`, alone);
      await p.evaluate(() => loadChapter(2, 'start'));
      const again = await ready(p, 2), s3 = await state(p);
      check(again && s3.own && s3.text?.startsWith('Chapter 2'), `${prefix}: opening it again brings the chapter back`, s3);
      check(errors.length === 0, `${prefix}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
