#!/usr/bin/env node
// Link destinations (review of 28 Nov 2026): a link lands where it points in a
// right-to-left chapter, a legacy named anchor (<a name>) moves the page, and a
// malformed fragment (#%E0%A4) never leaves navigation stuck: the next swipe works.
// SOL_READER_REF=<git ref> serves that ref's reader and layout instead.
const fs = require('fs');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_LINKS_OUT || 'verification/sol-validation/link-landing/browser');
fs.mkdirSync(out, {recursive: true});
const REF = process.env.SOL_READER_REF;
const PRIOR = new Set(['reader.js', 'reading-layout.js']);
const prose = (i, n) => Array.from({length: n}, (_, p) => `<p>Chapter ${i}, paragraph ${p}. ${'Ordinary prose between the links. '.repeat(8)}</p>`).join('\n');
const arabic = n => Array.from({length: n}, (_, p) => `<p>فقرة ${p}. ${'نص تجريبي طويل يساعد على إنشاء أكثر من صفحة في وضع الصفحات. '.repeat(6)}</p>`).join('\n');
const page = (title, body, dir = '') => `<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"${dir ? ` dir="${dir}" lang="ar"` : ''}><head><title>${title}</title></head><body>${body}</body></html>`;
const chapters = [
  page('Links', `<h1>Links</h1>
<p><a id="to-legacy" href="#legacy">To the legacy anchor</a></p>
<p><a id="to-bad" href="chapter1.xhtml#%E0%A4">A malformed link</a></p>
${prose(0, 30)}
<p><a name="legacy"></a><span id="legacy-text">The legacy anchor's paragraph.</span></p>
${prose(0, 10)}`),
  page('After', `<h1>After</h1>${prose(1, 30)}`),
  page('RTL', `<h1>اختبار</h1><p><a id="to-far" href="#far">إلى الفقرة البعيدة</a></p>${arabic(14)}<p id="far">الفقرة البعيدة هنا.</p>${arabic(14)}`, 'rtl'),
  page('End', `<h1>End</h1>${prose(3, 10)}`),
];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/__links/book/')) {
    const name = u.pathname.slice('/__links/book/'.length);
    res.setHeader('Content-Type', name.endsWith('xhtml') ? 'application/xhtml+xml' : 'application/xml');
    if (name === 'META-INF/container.xml') return res.end('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf"/></rootfiles></container>');
    if (name === 'package.opf') return res.end(`<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Links fixture</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${chapters.map((_, i) => `<item id="ch${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="ch${i}"/>`).join('')}</spine></package>`);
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
const idle = p => p.waitForFunction(() => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && !transitioning, null, {timeout: 4000}).then(() => true, () => false);
async function ready(p, i) { await p.waitForFunction(i => typeof curFrame === 'function' && curFrame()?._readerReady && !activeNavigation && (i == null || current === i), i); await p.evaluate(() => ReadingLayout.ready(curFrame().contentDocument)); await p.waitForTimeout(120); }
// Is the element on screen (inside the frame's viewport)?
const visible = (p, sel) => p.evaluate(sel => { const d = curFrame().contentDocument, w = d.defaultView, el = d.querySelector(sel); if (!el) return {found: false}; const r = el.getBoundingClientRect(); return {found: true, left: Math.round(r.left), top: Math.round(r.top), on: r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight, page: isPaged() ? pageOf(w) : null, y: Math.round(w.scrollY)}; }, sel);
const click = (p, sel) => p.evaluate(sel => curFrame().contentDocument.querySelector(sel).click(), sel);
async function swipeForward(p) {
  await p.evaluate(() => {
    const doc = curFrame().contentDocument, target = doc.body;
    const t = x => new Touch({identifier: 1, target, clientX: x, clientY: 300, screenX: x, screenY: 300, pageX: x, pageY: 300});
    const fire = (type, x, list) => doc.dispatchEvent(new TouchEvent(type, {touches: list ? [t(x)] : [], targetTouches: list ? [t(x)] : [], changedTouches: [t(x)], cancelable: true, bubbles: true}));
    fire('touchstart', 360, true); fire('touchmove', 250, true); fire('touchmove', 120, true); fire('touchmove', 40, true); fire('touchend', 40, false);
  });
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    for (const shell of ['HP-Library', 'original-theme']) for (const flow of ['scroll', 'paged']) {
      const prefix = `${shell}/${flow}`, errors = [];
      const ctx = await browser.newContext({viewport: {width: 412, height: 732}, hasTouch: true});
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.addInitScript(flow => localStorage.setItem('hp:book:flow', flow), flow);
      await p.goto(`http://127.0.0.1:${server.address().port}/${shell}/reader.html?book=book&root=/__links/`);
      await ready(p, 0);

      // A legacy named anchor moves the page, and Back returns.
      const stack0 = await p.evaluate(() => window.__getNavStack().length);
      check(!(await visible(p, '#legacy-text')).on, `${prefix}: the legacy anchor starts off screen`, await visible(p, '#legacy-text'));
      await click(p, '#to-legacy'); await p.waitForTimeout(300);
      const legacy = await visible(p, '#legacy-text');
      check(legacy.on, `${prefix}: a link to <a name> lands on it`, legacy);
      check(await p.evaluate(() => window.__getNavStack().length) === stack0 + 1, `${prefix}: one Back entry`, await p.evaluate(() => window.__getNavStack().length));
      await p.evaluate(() => window.__popNavStack()); await p.waitForTimeout(300);
      check((await visible(p, '#to-legacy')).on, `${prefix}: Back returns to the link`, await visible(p, '#to-legacy'));

      // A right-to-left chapter: the link lands on the page its target is on.
      await p.evaluate(() => loadChapter(2, 'start')); await ready(p, 2);
      check(!(await visible(p, '#far')).on, `${prefix}: the right-to-left target starts off screen`, await visible(p, '#far'));
      await click(p, '#to-far'); await p.waitForTimeout(400);
      const far = await visible(p, '#far');
      check(far.on, `${prefix}: a right-to-left link lands on its target's page`, far);

      // A malformed fragment to another chapter: it opens, navigation finishes, the next swipe works.
      await p.evaluate(() => loadChapter(0, 'start')); await ready(p, 0);
      await click(p, '#to-bad');
      const done = await idle(p);
      const after = await p.evaluate(() => ({ch: current, nav: !!activeNavigation, loading: !!document.querySelector('.nav-loading:not([hidden]), #nav-loading:not([hidden])')}));
      check(done && after.ch === 1, `${prefix}: a malformed link opens its chapter and navigation finishes`, {done, ...after});
      const before = await p.evaluate(() => ({ch: current, page: isPaged() ? pageOf(curFrame().contentWindow) : null}));
      await swipeForward(p);
      const settled = await idle(p);
      const moved = await p.evaluate(() => ({ch: current, page: isPaged() ? pageOf(curFrame().contentWindow) : null}));
      check(settled && (moved.ch !== before.ch || moved.page !== before.page), `${prefix}: the next swipe after the bad link works`, {settled, before, moved});
      check(errors.length === 0, `${prefix}: no page errors`, errors);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const passed = results.filter(r => r.passed).length, failed = results.length - passed;
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ref: REF || 'working tree', passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
