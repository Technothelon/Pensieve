#!/usr/bin/env node
// Underlined words take the reading colour's own ink (or link colour), with the
// annotation colour on the line, so they stay readable in Night and Sepia
// (review of 28 Nov 2026). Highlights keep their dark ink on the light wash.
// SOL_READER_REF=<git ref> serves that ref's reader instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_UNDERLINE_OUT || 'verification/sol-validation/underline-theme/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const p0 = 'An ordinary word and a linked word sit in this paragraph.';
const chapter = `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Underlines</title><style>span{color:#000}</style></head><body><p id="p0">An <span>ordinary</span> word and a <a href="#p1">linked</a> word sit in this paragraph.</p><p id="p1">A highlighted word is here. ${'Ordinary prose. '.repeat(20)}</p></body></html>`;
// Document underlines by text offset (the body starts with p0, so offsets match p0's text).
const notes = [
  {id: 'ul-plain', ch: 0, pid: 'document', start: p0.indexOf('ordinary'), end: p0.indexOf('ordinary') + 8, text: 'ordinary', color: 'hl-b', style: 'underline'},
  {id: 'ul-link', ch: 0, pid: 'document', start: p0.indexOf('linked'), end: p0.indexOf('linked') + 6, text: 'linked', color: 'hl-p', style: 'underline'},
  {id: 'hl-word', ch: 0, pid: 'document', start: p0.length + 2, end: p0.length + 13, text: 'highlighted', color: 'hl-y'},
];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__ul/book/')) {
    const name = u.pathname.slice('/__ul/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Underline fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ch0" href="chapter0.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch0"/></spine></package>');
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
async function ready(p, i) { await p.waitForFunction(i => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && (i == null || current === i), i); await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(150); }
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255})`; };
// WCAG contrast of two "rgb(r, g, b)" colours.
function contrast(a, b) {
  const lum = c => { const [r, g, bl] = c.match(/\d+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05);
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) {
      const errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(notes => { if (!localStorage.getItem('hp:book:highlights')) localStorage.setItem('hp:book:highlights', JSON.stringify(notes)); }, notes);
      await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__ul/`);
      await ready(p, 0);
      for (const theme of ['day', 'sepia', 'night']) {
        const prefix = `${shell}/${theme}`;
        const s = await p.evaluate(theme => {
          setTheme(theme);
          const d = curFrame().contentDocument, w = d.defaultView, cs = el => w.getComputedStyle(el);
          const one = id => d.querySelector(`[data-hn-id="${id}"]`);
          const look = el => el && {color: cs(el).color, fill: cs(el).webkitTextFillColor, line: cs(el).textDecorationColor, deco: cs(el).textDecorationLine};
          return {colors: THEME_COLORS[theme], bg: cs(d.body).backgroundColor, para: cs(d.getElementById('p0')).color,
            plain: look(one('ul-plain')), linked: look(one('ul-link')), hl: look(one('hl-word')),
            lineWant: {plain: annotationHex(highlights.find(h => h.id === 'ul-plain')), link: annotationHex(highlights.find(h => h.id === 'ul-link'))}};
        }, theme);
        check(s.plain && s.linked && s.hl, `${prefix}: the annotations are painted`, s);
        if (!s.plain || !s.linked || !s.hl) continue;
        const ink = theme === 'day' ? s.para : rgb(s.colors.ink);
        check(s.plain.color === ink && s.plain.fill === ink, `${prefix}: an underlined word has the page's ink`, {got: s.plain, want: ink});
        check(s.linked.color === rgb(s.colors.link) && s.linked.fill === rgb(s.colors.link), `${prefix}: an underlined link has the link colour`, {got: s.linked, want: rgb(s.colors.link)});
        check(s.plain.deco.includes('underline') && s.plain.line === rgb(s.lineWant.plain), `${prefix}: the line has the annotation colour`, {got: s.plain, want: rgb(s.lineWant.plain)});
        check(s.linked.deco.includes('underline') && s.linked.line === rgb(s.lineWant.link), `${prefix}: the link's line has the annotation colour`, {got: s.linked, want: rgb(s.lineWant.link)});
        check(contrast(s.plain.fill, s.bg) >= 4.5, `${prefix}: an underlined word is readable on the page (4.5:1 or more)`, {fill: s.plain.fill, bg: s.bg, ratio: contrast(s.plain.fill, s.bg).toFixed(2)});
        check(s.hl.color === 'rgb(32, 37, 34)', `${prefix}: a highlight keeps its dark ink on the wash`, s.hl);
      }
      check(errors.length === 0, `${shell}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
