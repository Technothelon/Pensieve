#!/usr/bin/env node
// A widget in fullscreen keeps its ✕ uncovered: the reader's toolbar slides away when
// fullscreen opens and a tap doesn't bring it back until fullscreen closes (October
// review, "widget fullscreen ✕ under the toolbar"). SOL_READER_REF=<git ref> serves
// that ref's reader instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_FULLSCREEN_OUT || 'verification/sol-validation/widget-fullscreen/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Widget</title></head><body><p>${'Ordinary prose before the widget. '.repeat(12)}</p><div id="w" style="width:240px;height:140px;background:#346"></div><p>${'Ordinary prose after the widget. '.repeat(40)}</p></body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__fs/book/')) {
    const name = u.pathname.slice('/__fs/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Fullscreen fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ch0" href="chapter0.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch0"/></spine></package>');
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
// What a tap at the ✕'s centre would reach: the chapter frame (and in it the ✕), or reader chrome.
const atClose = p => p.evaluate(() => {
  const f = curFrame(), d = f.contentDocument, btn = d.getElementById('hp-fs-close');
  if (!btn) return {button: false, hidden: document.body.classList.contains('tb-hidden')};
  const fr = f.getBoundingClientRect(), br = btn.getBoundingClientRect();
  const x = fr.left + br.left + br.width / 2, y = fr.top + br.top + br.height / 2;
  const top = document.elementFromPoint(x, y);
  const inner = top === f ? d.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) : null;
  return {button: true, hidden: document.body.classList.contains('tb-hidden'), top: top && (top.id || top.tagName), reaches: !!inner && inner.id === 'hp-fs-close'};
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) for (const flow of ['scroll', 'paged']) {
      const prefix = `${shell}/${flow}`, errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(flow => localStorage.setItem('hp:book:flow', flow), flow);
      await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__fs/`);
      await ready(p);
      await p.evaluate(() => showToolbar()); await p.waitForTimeout(500);
      check(await p.evaluate(() => !document.body.classList.contains('tb-hidden')), `${prefix}: the toolbar is showing before fullscreen`, null);
      await p.evaluate(() => openWidgetFullscreen(curFrame().contentDocument.getElementById('w'))); await p.waitForTimeout(500);
      let s = await atClose(p);
      check(s.button && s.hidden && s.reaches, `${prefix}: in fullscreen a tap on ✕ reaches it, not the toolbar`, s);
      for (const tap of ['first', 'second']) {
        await p.evaluate(() => toggleChrome()); await p.waitForTimeout(500);
        s = await atClose(p);
        check(s.button && s.hidden && s.reaches, `${prefix}: a ${tap} tap in fullscreen doesn't bring the toolbar back over ✕`, s);
      }
      await p.evaluate(() => curFrame().contentDocument.getElementById('hp-fs-close').click()); await p.waitForTimeout(200);
      check(await p.evaluate(() => !document.body.classList.contains('fs-open') && !curFrame().contentDocument.getElementById('hp-fs-close')), `${prefix}: ✕ closes fullscreen`, null);
      await p.evaluate(() => toggleChrome()); await p.waitForTimeout(500);
      check(await p.evaluate(() => !document.body.classList.contains('tb-hidden')), `${prefix}: after fullscreen a tap shows the toolbar again`, null);
      check(errors.length === 0, `${prefix}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
