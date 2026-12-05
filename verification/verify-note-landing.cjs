#!/usr/bin/env node
// Tapping a note in the Highlights list shows the annotated words, also for an
// older paragraph-based annotation (pid "p25") and from another chapter
// (review of 28 Nov 2026). SOL_READER_REF=<git ref> serves that ref's reader and layout.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_NOTES_OUT || 'verification/sol-validation/note-landing/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const PRIOR = new Set(['reader.js', 'reading-layout.js']);
const para = (i, p) => `Chapter ${i}, paragraph ${p}. ${'Ordinary prose for the note landing checks. '.repeat(7)}`;
const chapter = i => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body>${Array.from({length: 50}, (_, p) => `<p>${para(i, p)}</p>`).join('\n')}</body></html>`;
const chapters = [chapter(0), chapter(1)];
const target = para(1, 25);
const start = target.indexOf('paragraph 25'), end = start + 'paragraph 25'.length;
const notes = [
  {id: 'hn-old', ch: 1, pid: 'p25', start, end, text: 'paragraph 25', color: 'hl-y', note: 'An older paragraph-based note', at: 1},
  // Offsets past its paragraph's end, so nothing can be painted: the landing falls back to paragraph 40.
  {id: 'hn-gone', ch: 1, pid: 'p40', start: 5000, end: 5010, text: 'missing', color: 'hl-y', note: 'Words that no longer fit', at: 2},
];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__notes/book/')) {
    const name = u.pathname.slice('/__notes/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Notes fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map((_, i) => `<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if (name === 'nav.xhtml') return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${chapters.map((_, i) => `<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    const m = name.match(/^chapter(\d)\.xhtml$/); if (m && chapters[+m[1]]) return res.end(chapters[+m[1]]);
    res.writeHead(404); return res.end();
  }
  const file = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}[path.extname(file)] || 'application/octet-stream');
  if (REF && PRIOR.has(path.basename(file))) return res.end(execFileSync('git', ['show', `${REF}:HP-Library/${path.basename(file)}`], {cwd: root}));
  fs.createReadStream(file).pipe(res);
});
const results = [];
function check(value, label, evidence) { results.push({passed: !!value, label, evidence}); console.log(`[${value ? 'PASS' : 'FAIL'}] ${label}${value ? '' : ': ' + JSON.stringify(evidence)}`); }
async function ready(p, i) { await p.waitForFunction(i => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && (i == null || current === i), i); await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(150); }
const shown = p => p.evaluate(() => { const d = curFrame().contentDocument, w = d.defaultView, el = d.querySelector('[data-hn-id="hn-old"]'); if (!el) return {painted: false, ch: current}; const r = el.getBoundingClientRect(); return {painted: true, ch: current, on: r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight, left: Math.round(r.left), top: Math.round(r.top)}; });
async function tapNote(p, id = 'hn-old') { await p.evaluate(id => { renderNotesList(); [...notesList.querySelectorAll('li')].find(li => li.dataset.hnId === id).click(); }, id); await ready(p, 1); }
const paragraphShown = (p, n) => p.evaluate(n => { const d = curFrame().contentDocument, w = d.defaultView, r = d.body.querySelectorAll('p')[n].getBoundingClientRect(); return {ch: current, on: r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight, top: Math.round(r.top), left: Math.round(r.left)}; }, n);
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) for (const flow of ['scroll', 'paged']) {
      const prefix = `${shell}/${flow}`, errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(([flow, notes]) => { localStorage.setItem('hp:book:flow', flow); if (!localStorage.getItem('hp:book:highlights')) localStorage.setItem('hp:book:highlights', JSON.stringify(notes)); }, [flow, notes]);
      await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__notes/`);
      await ready(p, 0);
      await tapNote(p);
      let s = await shown(p);
      check(s.painted && s.on, `${prefix}: from another chapter, the note's words are on screen`, s);
      await p.evaluate(() => loadChapter(1, 'start')); await ready(p, 1);
      s = await shown(p);
      check(s.painted && !s.on, `${prefix}: at the chapter's start they are off screen`, s);
      await tapNote(p);
      s = await shown(p);
      check(s.painted && s.on, `${prefix}: from the same chapter, the note's words are on screen`, s);
      await p.evaluate(() => loadChapter(0, 'start')); await ready(p, 0);
      await tapNote(p, 'hn-gone');
      const g = await paragraphShown(p, 40);
      check(g.ch === 1 && g.on, `${prefix}: a note whose words can't be painted shows its paragraph`, g);
      check(errors.length === 0, `${prefix}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
