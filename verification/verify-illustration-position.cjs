#!/usr/bin/env node
// A spot with no text on screen (a tall illustration, picture-only pages) keeps
// its own scroll or page: reopening returns there, and two such spots make two
// bookmarks that each land where they were made (review of 28 Nov 2026).
// SOL_READER_REF=<git ref> serves that ref's reader, layout and annotation tools instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_ILLUSTRATION_OUT || 'verification/sol-validation/illustration-position/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const prior = name => execFileSync('git', ['show', `${REF}:HP-Library/${name}`], {cwd: root});
const PRIOR = new Set(['reader.js', 'reading-layout.js', 'annotation-tools.js']);
const prose = (i, n) => Array.from({length: n}, (_, p) => `<p>Chapter ${i}, paragraph ${p}. ${'Ordinary prose around the pictures. '.repeat(8)}</p>`).join('\n');
// Chapter 1: a heading line, a 3000px picture with no text, then prose.
// In page-turning mode the picture is three full pages of plates.
const chapters = [
  `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter 0</title></head><body>${prose(0, 20)}</body></html>`,
  `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter 1</title>
<style>.tall{height:3000px;background:linear-gradient(#a33,#33a)} .plate{height:90vh;break-before:column;break-inside:avoid;background:#3a3}</style></head><body>
<h1>Plates</h1>
<div class="tall" role="img" aria-label="A tall picture"></div>
<div class="plate" role="img" aria-label="Plate one"></div>
<div class="plate" role="img" aria-label="Plate two"></div>
<div class="plate" role="img" aria-label="Plate three"></div>
${prose(1, 30)}
</body></html>`,
];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__plates/book/')) {
    const name = u.pathname.slice('/__plates/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Plates fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map((_, i) => `<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
    if (name === 'nav.xhtml') return res.end(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${chapters.map((_, i) => `<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
    const m = name.match(/^chapter(\d)\.xhtml$/); if (m && chapters[+m[1]]) return res.end(chapters[+m[1]]);
    res.writeHead(404); return res.end();
  }
  const file = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}[path.extname(file)] || 'application/octet-stream');
  if (REF && PRIOR.has(path.basename(file))) return res.end(prior(path.basename(file)));
  fs.createReadStream(file).pipe(res);
});
const results = [];
function check(value, label, evidence) { results.push({passed: !!value, label, evidence}); console.log(`[${value ? 'PASS' : 'FAIL'}] ${label}${value ? '' : ': ' + JSON.stringify(evidence)}`); }
async function ready(p, i) { await p.waitForFunction(i => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && (i == null || current === i), i); await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(120); }
const settle = p => p.waitForTimeout(1100); // SETTLE_MS is 700
const at = p => p.evaluate(() => { const w = curFrame().contentWindow; return {ch: current, y: Math.round(w.scrollY), page: isPaged() ? pageOf(w) : null, text: !!ReadingLayout.capture(curFrame().contentDocument)}; });
async function scrollTo(p, y) { await p.evaluate(y => curFrame().contentWindow.scrollTo(0, y), y); await settle(p); }
async function pageTo(p, n) { await p.evaluate(n => showPage(curFrame().contentWindow, n, true), n); await settle(p); }
async function label(p) { return p.evaluate(() => { const b = document.getElementById('btn-menu'); b.click(); const t = document.getElementById('bm-toggle-label').textContent; b.click(); return t; }); }
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) for (const flow of ['scroll', 'paged']) {
      const prefix = `${shell}/${flow}`, errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(flow => { if (!localStorage.getItem('hp:book:flow')) localStorage.setItem('hp:book:flow', flow); }, flow);
      const url = `http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__plates/`;
      await p.goto(url); await ready(p, 0);
      await p.evaluate(() => loadChapter(1, 'start')); await ready(p, 1);
      const A = flow === 'scroll' ? 950 : 2, B = flow === 'scroll' ? 1700 : 3;
      const go = n => flow === 'scroll' ? scrollTo(p, n) : pageTo(p, n);
      const where = s => flow === 'scroll' ? s.y : s.page;
      const near = (s, n) => flow === 'scroll' ? Math.abs(s.y - n) <= 3 : s.page === n;

      await go(A);
      let s = await at(p);
      check(near(s, A) && !s.text, `${prefix}: the first spot shows only the picture`, s);
      const stored = await p.evaluate(() => ({anchor: localStorage.getItem('hp:book:anchor-chapter1.xhtml'), scroll: localStorage.getItem('hp:book:scroll-chapter1.xhtml'), page: localStorage.getItem('hp:book:page-chapter1.xhtml')}));
      check(stored.anchor == null || stored.anchor === 'null', `${prefix}: no made-up text anchor is saved there`, stored);

      await p.reload(); await ready(p, 1);
      s = await at(p);
      check(near(s, A), `${prefix}: reopening returns to the picture spot`, {at: where(s), want: A, via: await p.evaluate(() => window.__lastRestoreVia?.())});

      await p.evaluate(() => toggleBookmark());
      check((await label(p)) === 'Remove bookmark', `${prefix}: the first spot shows as bookmarked`, await label(p));
      await go(B);
      s = await at(p);
      check(near(s, B) && !s.text, `${prefix}: the second spot also shows only the picture`, s);
      check((await label(p)) === 'Add bookmark', `${prefix}: the second spot is not bookmarked yet`, await label(p));
      await p.evaluate(() => toggleBookmark());
      const marks = await p.evaluate(() => bookmarks.filter(b => b.ch === 1).map(b => ({y: b.y, page: b.page, anchor: b.anchor})));
      check(marks.length === 2, `${prefix}: two picture spots make two bookmarks`, marks);
      check((await label(p)) === 'Remove bookmark', `${prefix}: the second spot shows as bookmarked`, await label(p));

      for (const [i, want] of [[0, A], [1, B]]) {
        await p.evaluate(() => loadChapter(0, 'start')); await ready(p, 0);
        await p.evaluate(i => gotoBookmark(bookmarks.filter(b => b.ch === 1).sort((a, b) => (a.page ?? a.y) - (b.page ?? b.y))[i]), i);
        await ready(p, 1);
        s = await at(p);
        check(near(s, want), `${prefix}: bookmark ${i + 1} from another chapter lands on its own spot`, {at: where(s), want});
      }
      await go(A);
      await p.evaluate(() => gotoBookmark(bookmarks.filter(b => b.ch === 1).sort((a, b) => (a.page ?? a.y) - (b.page ?? b.y))[1]));
      await p.waitForTimeout(150);
      s = await at(p);
      check(near(s, B), `${prefix}: bookmark 2 from the same chapter lands on its own spot`, {at: where(s), want: B});

      await go(A);
      await p.evaluate(() => toggleBookmark());
      const left = await p.evaluate(() => bookmarks.filter(b => b.ch === 1).length);
      check(left === 1, `${prefix}: removing the first leaves the second`, left);

      // Text spots still use text anchors.
      await p.evaluate(() => { const w = curFrame().contentWindow, el = w.document.querySelectorAll('p')[3]; el.scrollIntoView({block: 'start', inline: 'start'}); if (isPaged()) showPage(w, pageOf(w), true); });
      await settle(p);
      const textAnchor = await p.evaluate(() => JSON.parse(localStorage.getItem('hp:book:anchor-chapter1.xhtml') || 'null'));
      check(textAnchor && Number.isFinite(textAnchor.offset) && textAnchor.offset > 0, `${prefix}: a text spot still saves its text anchor`, textAnchor);
      check(errors.length === 0, `${prefix}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
