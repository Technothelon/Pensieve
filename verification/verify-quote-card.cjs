#!/usr/bin/env node
// Live reactions, step 2 (29 Nov 2026): the quote card for a reaction's first
// post on X. The rules brain picks a design from the passage's words,
// punctuation and length, with the offline dictionary for words it doesn't
// know; the brief has a fixed format; Shuffle gives other designs; the card
// is drawn on a canvas with the reader's own fonts, the words never covered.
// 30 Nov: the reader's note counts (double), a passage needs two words of a
// mood for a scene, "just beautiful" gets a quiet card, and one key word can
// be drawn in the accent colour.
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
const TEXTS = {
  spiders: 'By the glow of Harry’s wand, they followed the steady trickle of spiders moving along the path.',
  night: 'The moon hung low over the castle, and the stars came out one by one.',
  sea: 'The sea was a great grey shining thing, rolling in under the rain.',
  joy: 'They laughed and laughed until they cried with delight!',
  plain: 'It was a bright cold day in April, and the clocks were striking thirteen.',
  shout: 'What? No! Never!',
  wonder: 'Why does it matter? Perhaps it never did…',
};
const moods = Object.fromEntries(Object.entries(TEXTS).map(([k, t]) => [k, Q.score(t)]));
const briefs = Object.fromEntries(Object.entries(TEXTS).map(([k, t]) => [k, Q.brief(t)]));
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
const all = Object.values(briefs);
check(all.every(Q.valid) && same(Object.keys(briefs.night), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why']) &&
  same(Object.keys(Q.brief('Follow the spiders.')), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why', 'quiet', 'accent']),
  'every brief has the fixed format: v, mood, palette, ornament, layout, type, seed and why, then quiet and accent when it has them', [briefs.night, Q.brief('Follow the spiders.')]);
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
const nb = briefs.night;
const bad = [{...nb, v: 2}, {...nb, palette: 'neon'}, {...nb, seed: -1}, {...nb, seed: 1.5},
  {...nb, why: ['x'.repeat(41)]}, {...nb, why: 'moon'}, {...nb, quiet: 'loud'}, {...nb, accent: 'Moon'}, {...nb, accent: 'two words'}, {...nb, accent: 'x'.repeat(41)}, null, [], 'night'];
check(bad.every(b => !Q.valid(b)) && Q.valid({...nb, why: undefined}) && Q.valid({...nb, quiet: 'prose', accent: 'moon'}),
  'a brief from elsewhere (later, an LLM) is checked: an unknown name, version, seed, why, quiet kind or accent word is refused', bad.map(Q.valid));
check(Q.label(nb) === 'From “moon”, “stars” · Night' && Q.label(briefs.plain) === 'Just beautiful · the words' && Q.label(Q.brief('Follow the spiders.')) === 'Just beautiful · the feeling' &&
  Q.label(nb, true) === 'Shuffled · Night' && Q.label(briefs.plain, true) === 'Shuffled · Just beautiful',
  'the editor says why: From “moon”, “stars” · Night; Just beautiful · the words (or the feeling); Shuffled · …', [Q.label(nb), Q.label(briefs.plain), Q.label(nb, true)]);

/* ---------- the reader's note, quiet cards and the key word ---------- */
const B = (t, note, more = {}) => Q.brief(t, {note, ...more});
const garden = 'The garden was green and full of flowers and old oak trees.';
const creepy = B(garden, 'so creepy, a nightmare'), creepy1 = B(garden, 'creepy');
check(creepy.mood === 'fear' && !creepy.quiet && same(creepy.why, ['creepy', 'nightmare']) && creepy1.mood === 'fear' && Q.brief(garden).mood === 'forest',
  'the note counts: a mood it names decides the card, however green the passage ("creepy" makes a garden Dread)', [creepy, creepy1.mood]);
const spell = 'The wand flicked and the spell took hold.';
check(B(spell, 'eerie and magical').mood === 'magic' && B(TEXTS.night, 'eerie and magical').mood === 'fear',
  'with two moods in the note, the passage helps choose (its words count once, the note\'s twice)', [B(spell, 'eerie and magical'), B(TEXTS.night, 'eerie and magical').mood]);
check(nb.mood === 'night' && !nb.quiet && B(TEXTS.night, 'beautiful').mood === 'night' && !B(TEXTS.night, 'beautiful').quiet && !B(TEXTS.night, '').quiet,
  'a passage with two words of one mood gets its scene, with an empty note or one that only praises it', [nb, B(TEXTS.night, 'beautiful')]);
const glow = Q.brief('By the glow of the lamp they read on.'), spiders = Q.brief('Follow the spiders.');
check(glow.quiet === 'prose' && spiders.quiet === 'emotional' && briefs.spiders.quiet === 'emotional' && Q.score('By the glow of the lamp they read on.').mood === 'fire',
  'one stray word isn\'t enough for a scene ("glow" alone): the card is quiet, for the feeling if the passage leans to love, sorrow, joy or fear', [glow, spiders, briefs.spiders]);
check(['the prose!', 'this line', 'the author nailed it', 'what a sentence'].every(n => B(TEXTS.night, n).quiet === 'prose'),
  'a note about the writing ("the prose", "this line", "the author") makes a quiet card for the words, even on a scene passage', ['the prose!', 'this line'].map(n => B(TEXTS.night, n)));
const april = 'It was a bright cold day in April.';
const cried = B(april, 'this made me cry 😭'), sob = B(april, '😭'), love = B(april, 'I love this'), plain = B(april, 'beautiful');
check(cried.quiet === 'emotional' && cried.mood === 'classic' && sob.quiet === 'emotional' && love.quiet === 'prose' && love.mood === 'classic' && plain.quiet === 'prose',
  'feelings in the note ("cry", 😭) make it quiet for the feeling, not Blue; "I love this" and "beautiful" are praise, not Love', [cried, sob, love, plain]);
const thirteen = B(TEXTS.plain, 'that word “thirteen”'), straight = B(TEXTS.plain, "it's 'thirteen' for me"), missing = B(TEXTS.plain, 'the word “fourteen”');
check(thirteen.accent === 'thirteen' && straight.accent === 'thirteen' && missing.accent === undefined && thirteen.quiet === 'prose',
  'a word the note quotes from the passage becomes the accent (curly or straight quotes); a quoted word not in the passage doesn\'t', [thirteen, straight, missing]);
const longSpider = 'Follow the spiders. ' + 'They walked on and on through the long grass under the trees for a while. '.repeat(3);
check(spiders.accent === 'spiders' && nb.accent === undefined && Q.brief(longSpider, {note: 'creepy'}).accent === undefined && glow.accent === undefined &&
  Q.brief('Laugh, laugh! Laugh!').accent === 'laugh' && B(garden, 'creepy').accent === undefined,
  'otherwise the key word is the one passage word carrying the mood, in up to 40 words: none when two do, in a long passage, on a card for the words, or when the passage has none',
  [spiders.accent, nb.accent, Q.brief('Laugh, laugh! Laugh!').accent]);
looked.length = 0;
const asked = {note: [], passage: []}, counting = w => { (/^note/.test(w) ? asked.note : asked.passage).push(w); return null; };
Q.brief('passageaaaa passagebbbb passagecccc passagedddd passageeeee passagefffff', {note: 'noteaaaa notebbbb notecccc notedddd noteeeee', define: counting});
check(asked.note.length === 3 && asked.passage.length === 3,
  'the note is looked up first, 3 words at most; the passage gets the rest of the 6', asked);
const quietShuffles = Array.from({length: 25}, (_, k) => B(TEXTS.plain, 'that word “thirteen”', {shuffle: k}));
check(quietShuffles.every(Q.valid) && quietShuffles.some(b => !b.quiet) && quietShuffles.some((b, k) => k && b.quiet) && quietShuffles.every(b => b.accent === 'thirteen') &&
  same(B(TEXTS.plain, 'that word “thirteen”', {shuffle: 5}), quietShuffles[5]),
  'Shuffle from a quiet card offers scenes and other quiet cards, keeps a quoted accent, and is the same every time', quietShuffles.map(b => `${b.quiet || b.mood}:${b.accent || ''}`));
const contrast = (a, b) => { const l = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const x = l(a), y = l(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const accents = Q.PALETTES.map(n => { const P = Q.palette(n), c = Q.accentInk(n); return {n, c, bg: contrast(c, P.bg), bg2: contrast(c, P.bg2), ink: contrast(c, P.ink)}; });
check(accents.every(a => a.bg >= 4.5 && a.bg2 >= 4.5 && a.ink >= 1.4),
  'the accent word reads as well as the words round it (4.5 : 1 on every palette) and still stands apart from the ink', accents);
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
    check(grid.n === 56 && grid.bad.length === 0, 'all 14 ornaments (the quiet card\'s bloom too) draw in all 4 layouts (every palette and type in turn), the words whole and inside their frame', grid);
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
    check(clear.length === 0, 'no ornament, frame, web, thread or bloom is drawn on or close round the words (168 cards: every ornament, layout and length)', clear.slice(0, 8));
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
      return {same: sig(b0) === sig(b0), differs: sig(b0) !== sig(b1), ms, contrast: max - min, fallback: g.brief};
    });
    check(pixels.same && pixels.differs && pixels.contrast > 200, 'the same brief draws the same picture; another brief, another picture; the words stand out', pixels);
    check(pixels.ms < 250 && same(pixels.fallback, Q.brief('The moon hung low over the castle.')), 'a card draws quickly (under 250 ms); a brief that isn\'t valid falls back to the rules\' own', pixels);
    const accent = await page.evaluate(() => {
      const text = 'Follow the spiders, Harry said, and the spiders went on.', card = {text, title: 'A Book', chapter: 3};
      const b = {v: 1, mood: 'fear', palette: 'parchment', ornament: 'bloom', layout: 'centered', type: 'storybook', seed: 5, why: [], quiet: 'emotional', accent: 'spiders'};
      const draw = brief => { const c = document.createElement('canvas'), g = QuoteCard.draw(c, brief, card); return {g, url: c.toDataURL(), c}; };
      const on = draw(b), off = draw({...b, accent: undefined}), absent = draw({...b, accent: 'moon'});
      const col = QuoteCard.accentInk('parchment'), rgb = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
      const near = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) + Math.abs(d[i + 1] - rgb[1]) + Math.abs(d[i + 2] - rgb[2]) < 12) n++; return n; };
      return {on: on.g.accented, off: off.g.accented, absent: absent.g.accented, differs: on.url !== off.url, same: off.url === absent.url, pixOn: near(on.c), pixOff: near(off.c), linesSame: JSON.stringify(on.g.lines) === JSON.stringify(off.g.lines)};
    });
    check(accent.on === 2 && accent.off === 0 && accent.absent === 0 && accent.differs && accent.same && accent.pixOn > 200 && accent.pixOn > accent.pixOff * 5 && accent.linesSame,
      'the accent word is drawn in the accent colour wherever it falls, nothing else moves; a word not in the passage changes nothing', accent);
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
