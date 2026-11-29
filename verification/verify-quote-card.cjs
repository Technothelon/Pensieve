#!/usr/bin/env node
// Live reactions, step 2 (29 Nov 2026): the quote card for a reaction's first
// post on X. The rules brain picks a design from the passage's words,
// punctuation and length, with the offline dictionary for words it doesn't
// know; the brief has a fixed format; Shuffle gives other designs; the card
// is drawn on a canvas with the reader's own fonts, the words never covered.
const fs = require('fs');
const path = require('path');
const http = require('http');
const Q = require('../HP-Library/quote-card.js');
const {chromium} = require('/home/technothelon/.cache/ms-playwright-go/1.57.0/package');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_CARD_OUT || 'verification/sol-validation/quote-card-2026-11-29');
fs.mkdirSync(out, {recursive: true});
let passed = 0, failed = 0;
const results = [];
function check(condition, label, evidence) {
  results.push({label, passed: !!condition, evidence});
  if (condition) { passed++; console.log(`[PASS] ${label}`); }
  else { failed++; console.error(`[FAIL] ${label}: ${JSON.stringify(evidence)}`); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- the rules brain ---------- */
const moods = {
  spiders: Q.brief('By the glow of Harry’s wand, they followed the steady trickle of spiders moving along the path.'),
  night: Q.brief('The moon hung low over the castle, and the stars came out one by one.'),
  sea: Q.brief('The sea was a great grey shining thing, rolling in under the rain.'),
  joy: Q.brief('They laughed and laughed until they cried with delight!'),
  plain: Q.brief('It was a bright cold day in April, and the clocks were striking thirteen.'),
  shout: Q.brief('What? No! Never!'),
  wonder: Q.brief('Why does it matter? Perhaps it never did…'),
};
check(moods.spiders.mood === 'fear' && same(moods.spiders.why, ['spiders']), 'a listed word sets the mood, in any form: "spiders" is Dread', moods.spiders);
check(moods.night.mood === 'night' && same(moods.night.why, ['moon', 'stars']) && moods.sea.mood === 'sea' && moods.joy.mood === 'joy',
  'moon and stars make Night, sea and rain Sea, laughing and delight Joy', [moods.night, moods.sea.mood, moods.joy.mood]);
check(Q.score('By the glow of the wand they found the spider').mood === 'fear',
  'a tie goes to the stronger feeling (Dread over Magic over Warm)', Q.score('By the glow of the wand they found the spider'));
check(moods.plain.mood === 'classic' && same(moods.plain.why, []) && moods.shout.mood === 'classic',
  'with no listed word the card is Classic; punctuation alone doesn\'t set a mood', [moods.plain, moods.shout]);
check(moods.wonder.mood === 'wonder' && Q.score('Laugh, laugh! Laugh!').scores.joy === 3, 'punctuation adds to a mood ("?" to Wonder, "!" to Joy); a word counts twice at most', [moods.wonder, Q.score('Laugh, laugh! Laugh!').scores.joy]);
check(Q.tidy('the spi\u00adders  moved\n\nalong') === 'the spiders moved\nalong' && same(Q.score('Spi\u00adders!').why, ['spiders']),
  'a soft hyphen from the book is dropped, not made a space (spi-ders is "spiders")', [Q.tidy('the spi\u00adders  moved\n\nalong'), Q.score('Spi\u00adders!')]);
check(same(Q.forms('spiders').slice(0, 2), ['spiders', 'spider']) && Q.forms('trembling').includes('tremble') && Q.forms('darker').includes('dark') && Q.forms('running').includes('run'),
  'base forms are tried: spiders spider, trembling tremble, darker dark, running run', [Q.forms('spiders'), Q.forms('trembling'), Q.forms('running')]);
// The offline dictionary: a word's base form, else its meanings.
const looked = [];
const dictionary = {
  dreamt: {word: 'dreamt', entries: [{w: 'dreamt', p: 'verb', s: ['simple past and past participle of dream']}], forms: [{word: 'dream', entries: [{w: 'dream', p: 'verb', s: ['To see imaginary events in one\'s mind while sleeping.']}]}]},
  luminous: {word: 'luminous', entries: [{w: 'luminous', p: 'adj', s: ['Emitting light; shining, like the moon at night.']}]},
};
const define = w => { looked.push(w); if (w === 'exploding') throw Error('broken'); return dictionary[w] || null; };
const viaBase = Q.score('She dreamt of it', define), viaMeaning = Q.score('A luminous thing', define);
check(viaBase.mood === 'night' && same(viaBase.why, ['dreamt']) && viaBase.scores.night === 1,
  'the dictionary\'s base form of an unlisted word counts as that word ("dreamt" is "dream")', viaBase);
check(viaMeaning.mood === 'classic' && viaMeaning.scores.night === 0.5 && Q.score('A luminous, luminous moon', define).mood === 'night',
  'a listed word in an unlisted word\'s meanings counts half, so meanings alone don\'t set the mood', viaMeaning.scores);
looked.length = 0;
const many = Q.score('Extraordinary unbelievable magnificent exploding preposterous incomprehensible tremendously astonishing spider', define);
check(looked.length === 6 && looked[0] === 'incomprehensible' && !looked.includes('spider') && many.mood === 'fear',
  'at most 6 words are looked up, longest first; listed words and failed lookups are skipped', {looked, mood: many.mood});
check(Q.score('She dreamt of it').mood === 'classic' && Q.score('She dreamt of spiders').mood === 'fear', 'without the dictionary (the browser, or a test build) the rules still work', Q.score('She dreamt of it'));

/* ---------- the brief ---------- */
const all = Object.values(moods);
check(all.every(Q.valid) && same(Object.keys(moods.night), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why']),
  'every brief has the fixed format: v, mood, palette, ornament, layout, type, seed and why', moods.night);
check(same(Q.brief('The moon hung low'), Q.brief('The moon  hung\nlow'.replace('\n', ' '))) && same(Q.brief('A passage'), Q.brief('A passage')),
  'the same passage always gets the same card', null);
const passage = 'By the glow of Harry’s wand, they followed the steady trickle of spiders moving along the path.';
const shuffles = Array.from({length: 25}, (_, k) => Q.brief(passage, {shuffle: k}));
const changes = shuffles.slice(1).map((b, i) => ['palette', 'ornament', 'layout'].filter(f => b[f] !== shuffles[i][f]).length);
check(shuffles.every(Q.valid) && changes.every(n => n >= 1) && changes.filter(n => n >= 2).length >= 20,
  'Shuffle gives a new design each time, changing at least one of palette, ornament and layout (nearly always two)', changes);
check(new Set(shuffles.map(b => b.mood)).size >= 3 && shuffles.filter(b => ['fear', 'magic', 'fire'].includes(b.mood)).length >= 15 &&
  same(Q.brief(passage, {shuffle: 7}), shuffles[7]),
  'Shuffle mostly keeps to the passage\'s own moods (here Dread, Magic, Warm), with an occasional surprise, and is the same every time', shuffles.map(b => b.mood));
const longText = 'The hall was full of candles and portraits and whispering students. '.repeat(8);
check(Array.from({length: 30}, (_, k) => Q.brief(longText, {shuffle: k})).every(b => b.layout !== 'scatter'),
  'a long passage never gets ornaments scattered round it', null);
const bad = [{...moods.night, v: 2}, {...moods.night, palette: 'neon'}, {...moods.night, seed: -1}, {...moods.night, seed: 1.5},
  {...moods.night, why: ['x'.repeat(41)]}, {...moods.night, why: 'moon'}, null, [], 'night'];
check(bad.every(b => !Q.valid(b)) && Q.valid({...moods.night, why: undefined}),
  'a brief from elsewhere (later, an LLM) is checked: an unknown name, version, seed or why is refused', bad.map(Q.valid));
check(Q.label(moods.night) === 'From “moon”, “stars” · Night' && Q.label(moods.plain) === 'Classic' && Q.label(moods.night, true) === 'Shuffled · Night',
  'the editor says why: From “moon”, “stars” · Night; Classic; Shuffled · Night', [Q.label(moods.night), Q.label(moods.plain), Q.label(moods.night, true)]);
const alt = Q.alt('word '.repeat(300)), altShort = Q.alt('  Two\n\nparagraphs  here ');
check(alt.length <= 1000 && alt.endsWith('…') && !alt.includes('wor…') && altShort === 'Two paragraphs here',
  'the picture\'s description on X is the passage, at most 1000 characters, cut at a word', {length: alt.length, end: alt.slice(-8), altShort});

/* ---------- drawing, in a browser with the reader's fonts ---------- */
const server = http.createServer((req, res) => {
  if (req.url === '/card.html') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><meta charset="utf-8"><body><script src="quote-card.js"></script></body>'); }
  const f = path.resolve(root, 'HP-Library', '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(path.join(root, 'HP-Library') + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.ttf') ? 'font/ttf' : 'text/html');
  fs.createReadStream(f).pipe(res);
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({executablePath: '/home/technothelon/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base + 'card.html');
    const fonts = await page.evaluate(async b => {
      const ok = await QuoteCard.ready(b + 'fonts/');
      return {ok, faces: [...document.fonts].map(f => ({family: f.family.replace(/"/g, ''), style: f.style, status: f.status})).filter(f => f.family.startsWith('QC ')).map(f => `${f.family} ${f.style} ${f.status}`)};
    }, base);
    check(fonts.ok && fonts.faces.length === 5 && fonts.faces.every(f => f.endsWith('loaded')), 'the card\'s five fonts load from the reader\'s own fonts/', fonts);
    // Every ornament in every layout, with every palette and type in turn.
    const grid = await page.evaluate(() => {
      const text = 'The moon hung low over the castle, and the stars came out one by one.', bad = [], shapes = new Set();
      let n = 0;
      QuoteCard.ORNAMENTS.forEach((ornament, i) => QuoteCard.LAYOUTS.forEach((layout, j) => {
        const b = {v: 1, mood: 'classic', palette: QuoteCard.PALETTES[(i * 4 + j) % QuoteCard.PALETTES.length], ornament, layout, type: QuoteCard.TYPES[(i + j) % 3], seed: i * 31 + j};
        const c = document.createElement('canvas'), g = QuoteCard.draw(c, b, {text, title: 'A Book', chapter: 3});
        n++; shapes.add(g.shape);
        const inside = r => r.x >= 0 && r.y >= 0 && r.x + r.w <= g.width + 0.5 && r.y + r.h <= g.height + 0.5;
        const words = g.lines.every(l => l.x >= g.box.x - 0.5 && l.x + l.w <= g.box.x + g.box.w + 0.5) && g.caption.w <= g.box.w + 0.5 &&
          inside(g.text) && g.caption.y + g.caption.size * 1.3 <= g.box.y + g.box.h + 0.5 && g.text.y >= g.box.y - 0.5;
        if (!words || g.ornaments < 1 || g.lines.map(l => l.text).join(' ') !== text || c.width !== g.width) bad.push({ornament, layout, g: {lines: g.lines.length, orn: g.ornaments, box: g.box, text: g.text}});
      }));
      return {n, bad, shapes: [...shapes]};
    });
    check(grid.n === 52 && grid.bad.length === 0, 'all 13 ornaments draw in all 4 layouts (every palette and type in turn), the words whole and inside their frame', grid);
    // The words are never covered: inside the area kept clear round them, a card
    // drawn without its words is pixel for pixel its bare background.
    const clear = await page.evaluate(() => {
      const found = [];
      const texts = ['Follow the spiders.', 'The moon hung low over the castle, and the stars came out one by one above the dark lake.',
        'The hall was full of candles and portraits and whispering students. '.repeat(6)];
      QuoteCard.ORNAMENTS.forEach((ornament, i) => QuoteCard.LAYOUTS.forEach((layout, j) => texts.forEach((text, t) => {
        const b = {v: 1, mood: 'classic', palette: QuoteCard.PALETTES[(i + j + t) % QuoteCard.PALETTES.length], ornament, layout, type: QuoteCard.TYPES[(i + t) % 3], seed: 1000 + i * 7 + j * 3 + t};
        const card = {text, title: 'Harry Potter and the Chamber of Secrets', chapter: 15};
        const a = document.createElement('canvas'), z = document.createElement('canvas');
        const g = QuoteCard.draw(a, b, card, {words: false}); QuoteCard.draw(z, b, card, {words: false, ornaments: false});
        const k = g.keep[0], x = Math.max(0, Math.floor(k.x)), y = Math.max(0, Math.floor(k.y));
        const w = Math.min(g.width, Math.ceil(k.x + k.w)) - x, h = Math.min(g.height, Math.ceil(k.y + k.h)) - y;
        const da = a.getContext('2d').getImageData(x, y, w, h).data, dz = z.getContext('2d').getImageData(x, y, w, h).data;
        let diff = 0; for (let p = 0; p < da.length; p++) if (Math.abs(da[p] - dz[p]) > 2) diff++;
        if (diff) found.push({ornament, layout, text: t, diff});
      })));
      return found;
    });
    check(clear.length === 0, 'no ornament, frame, web or thread is drawn on or close round the words (156 cards: every ornament, layout and length)', clear.slice(0, 8));
    const shapes = await page.evaluate(() => {
      const go = (text, title = 'Harry Potter and the Chamber of Secrets', chapter = 15) => {
        const c = document.createElement('canvas'), g = QuoteCard.draw(c, QuoteCard.brief(text), {text, title, chapter});
        return {shape: g.shape, w: c.width, h: c.height, size: g.size, truncated: g.truncated, lines: g.lines.map(l => l.text), caption: g.caption.text};
      };
      return {short: go('Follow the spiders.'), medium: go('The hall was full of candles and portraits and whispering students. '.repeat(3)),
        long: go('The hall was full of candles and portraits and whispering students. '.repeat(30)),
        title: go('Follow the spiders.', 'A Very Long Title That Will Certainly Not Fit On One Caption Line Whatever Happens At All', 23),
        noChapter: go('Follow the spiders.', 'Short Title', null), paragraphs: go('First paragraph.\n\nSecond paragraph.')};
    });
    check(shapes.short.shape === 'wide' && shapes.short.w === 1200 && shapes.short.h === 675 && shapes.short.size === 80,
      'a short passage gets a wide 1200 x 675 card in large type', shapes.short);
    check(shapes.medium.shape !== 'wide' || shapes.medium.size < 80, 'a longer passage gets smaller type or a squarer card', shapes.medium);
    check(shapes.long.shape === 'tall' && shapes.long.truncated && shapes.long.size === 30 && shapes.long.lines.at(-1).endsWith('…'),
      'a passage too long for any card goes on the tall card, cut short with “…”', {...shapes.long, lines: shapes.long.lines.length});
    check(/CHAPTER 15$/.test(shapes.short.caption) && /… · CHAPTER 23$|… · Chapter 23$/.test(shapes.title.caption) &&
      /^short title$/i.test(shapes.noChapter.caption) && same(shapes.paragraphs.lines, ['First paragraph.', 'Second paragraph.']),
      'the caption is the title and chapter (a long title cut short, the chapter kept; no chapter, title only); paragraphs keep their own lines',
      [shapes.short.caption, shapes.title.caption, shapes.noChapter.caption, shapes.paragraphs.lines]);
    const pixels = await page.evaluate(() => {
      const text = 'The moon hung low over the castle.', card = {text, title: 'A Book', chapter: 3};
      const sig = b => { const c = document.createElement('canvas'); QuoteCard.draw(c, b, card); return c.toDataURL(); };
      const b0 = QuoteCard.brief(text), b1 = QuoteCard.brief(text, {shuffle: 1});
      const t0 = performance.now(); for (let i = 0; i < 10; i++) sig(QuoteCard.brief(text, {shuffle: i})); const ms = (performance.now() - t0) / 10;
      const c = document.createElement('canvas'); QuoteCard.draw(c, b0, card);
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let min = 255, max = 0;
      for (let i = 0; i < d.length; i += 4 * 97) { const l = d[i] + d[i + 1] + d[i + 2]; min = Math.min(min, l); max = Math.max(max, l); }
      const fallback = document.createElement('canvas'), g = QuoteCard.draw(fallback, {v: 9}, card);
      return {same: sig(b0) === sig(b0), differs: sig(b0) !== sig(b1), ms, contrast: max - min, fallback: g.brief.mood};
    });
    check(pixels.same && pixels.differs && pixels.contrast > 200, 'the same brief draws the same picture; another brief, another picture; the words stand out', pixels);
    check(pixels.ms < 250 && pixels.fallback === 'night', 'a card draws quickly (under 250 ms); a brief that isn\'t valid falls back to the rules\' own', pixels);
    // A sheet of cards, for the record.
    const sheet = await page.evaluate(() => {
      const samples = [['Follow the spiders.', 'Harry Potter and the Chamber of Secrets', 15], ['The moon hung low over the castle, and the stars came out one by one above the dark lake.', 'A Night Book', 3],
        ['Whatever our souls are made of, his and mine are the same.', 'Wuthering Heights', 9], ['Fred and George laughed so hard they had to hold each other up! It was brilliant.', 'Chamber of Secrets', 4],
        ['The sea was a great grey shining thing, rolling in under the rain toward the shore.', 'The Grey Shore', 1], ['He walked out into the garden where the old oak tree stood, its leaves turning gold.', 'Gardens', 2]];
      const S = document.createElement('canvas'); S.width = 1200; S.height = 3 * 340; const s = S.getContext('2d');
      samples.forEach(([text, title, chapter], i) => { const c = document.createElement('canvas'); QuoteCard.draw(c, QuoteCard.brief(text), {text, title, chapter}); const sc = 590 / c.width; s.drawImage(c, (i % 2) * 605, Math.floor(i / 2) * 340, c.width * sc, c.height * sc); });
      return S.toDataURL('image/png');
    });
    fs.writeFileSync(path.join(out, 'quote-cards.png'), Buffer.from(sheet.split(',')[1], 'base64'));
    check(errors.length === 0, 'no page errors', errors);
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(path.join(out, 'quote-card-results.json'), JSON.stringify({passed, failed, results}, null, 2));
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
