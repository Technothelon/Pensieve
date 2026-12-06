#!/usr/bin/env node
// Two annotations made in the same millisecond get different ids (October review,
// "millisecond highlight ids"), so deleting one leaves the other. The id still starts
// with the time it was made, the only record of it. SOL_READER_REF=<git ref> serves
// that ref's reader instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_IDS_OUT || 'verification/sol-validation/highlight-ids/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Ids</title></head><body><p>${'Ordinary prose for the id checks, with words to mark. '.repeat(20)}</p></body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__ids/book/')) {
    const name = u.pathname.slice('/__ids/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Ids fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ch0" href="chapter0.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch0"/></spine></package>');
    if (name === 'nav.xhtml') return res.end('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="chapter0.xhtml">Chapter 0</a></nav></body></html>');
    if (name === 'chapter0.xhtml') return res.end(chapter);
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
async function ready(p) { await p.waitForFunction(() => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation); await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(150); }
const AT = 1767225600000;
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) {
      const errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__ids/`);
      await ready(p);
      // Three annotations in the same millisecond: two highlights, then one made by adding a note.
      const made = await p.evaluate(AT => {
        const d = curFrame().contentDocument, text = d.body.textContent;
        const sel = (start, end) => ({ch: current, pid: 'document', start, end, text: text.slice(start, end)});
        const realNow = Date.now;
        Date.now = () => AT;
        try {
          pendingSel = sel(10, 20); commitPendingSelection(d);
          pendingSel = sel(30, 40); commitPendingSelection(d);
          pendingSel = sel(50, 60); selBar.querySelector('[data-selact="note"]').click();
        } finally { Date.now = realNow; }
        try { closeNoteSheet?.(); } catch (_) {}
        const saved = JSON.parse(localStorage.getItem('hp:book:highlights') || '[]');
        return {ids: highlights.map(h => h.id), saved: saved.map(h => h.id),
          painted: highlights.map(h => d.querySelectorAll(`[data-hn-id="${CSS.escape(h.id)}"]`).length)};
      }, AT);
      check(made.ids.length === 3 && new Set(made.ids).size === 3, `${shell}: three annotations made in one millisecond have three ids`, made);
      check(made.ids.every(id => id.startsWith('hn' + AT.toString(36))), `${shell}: each id starts with the time it was made`, made.ids);
      check(made.saved.length === 3 && new Set(made.saved).size === 3, `${shell}: all three are saved`, made.saved);
      check(made.painted.every(n => n > 0), `${shell}: all three are painted`, made.painted);
      const left = await p.evaluate(id => {
        activeHlId = id; selBar.querySelector('[data-selact="del"]').click();
        return {ids: highlights.map(h => h.id), saved: JSON.parse(localStorage.getItem('hp:book:highlights') || '[]').map(h => h.id)};
      }, made.ids[0]);
      check(left.ids.length === 2 && !left.ids.includes(made.ids[0]) && left.saved.length === 2, `${shell}: deleting one leaves the other two`, left);
      check(errors.length === 0, `${shell}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
