#!/usr/bin/env node
// Live reactions, step 2 (29 Nov 2026): the quote card for a reaction's first
// post on X. The rules brain picks a design from the passage's words,
// punctuation and length, with the offline dictionary for words it doesn't
// know; the brief has a fixed format; Shuffle gives other designs; the card
// is drawn on a canvas with the reader's own fonts, the words never covered.
// 30 Nov: the reader's note counts (double), a passage needs two words of a
// mood for a scene, "just beautiful" gets a quiet card, and one key word can
// be drawn in the accent colour.
// 30 Nov, step b: in the reader every card has its book's colours, from the
// cover (or Home's typeset cover for its title), and the caption ends with
// Pensieve's swirl.
// 1 Dec, redesign step 1: words first. A painted card places its words, then
// paints what is left: beside them (panel), across the top (band), or behind
// them on a pale veil (veil); the 360-character ornament fallback is gone.
// 1 Dec, redesign step 2: the reading. The design's 65 moods and 108 tropes
// are data; the reader scores a passage family first, then its mood, tropes,
// setting and time. Today's scenes still draw it, chosen from the mood. Only
// a praise-only note gets a quiet card; a passage with no mood is painted.
// 1 Dec, after step 2: the lists grown with general words (1,700+ for the
// moods, 2,300+ for the tropes), and a contraction is its first word.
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

/* ---------- the reading: moods and tropes (redesign step 2, 1 Dec) ---------- */
const TEXTS = {
  spiders: 'By the glow of Harry’s wand, they followed the steady trickle of spiders moving along the path.',
  night: 'The moon hung low over the castle, and the stars came out one by one.',
  sea: 'The sea rolled in, wave after wave, against the shore where the little boat lay.',
  joy: 'They laughed and laughed until they cried with delight!',
  plain: 'It was a bright cold day in April, and the clocks were striking thirteen.',
  shout: 'What? No! Never!',
  reaper: 'The dread monster rises in the belly of me. Laughter spews from between my teeth. I would die for the truth that all men are created equal. ' +
    'But in the kingdom of death, amidst ramparts of bodies and wind all of screams, there is a king, and his name is not Lune. It is Reaper.',
};
const R = (t, opts) => Q.reading(t, opts);
const briefs = Object.fromEntries(Object.entries(TEXTS).map(([k, t]) => [k, Q.brief(t)]));
// The lists, as the design has them.
const moodIds = Q.FAMILIES.flatMap(f => f.moods), tropeIds = Q.TROPE_GROUPS.flatMap(g => g.tropes);
const allLists = [...moodIds.map(Q.mood), ...tropeIds.map(Q.trope)];
check(Q.FAMILIES.length === 8 && moodIds.length === 65 && Q.TROPE_GROUPS.length === 12 && tropeIds.length === 108 &&
  tropeIds.filter(id => Q.trope(id).place).length === 61 && new Set([...moodIds, ...tropeIds]).size === 173 &&
  allLists.every(x => x.words.length >= 10 && new Set(x.words).size === x.words.length) &&
  same(Q.mood('awe').words.slice(0, 10), ['vast', 'immense', 'endless', 'towering', 'majestic', 'glory', 'heavens', 'infinite', 'behold', 'horizon']) &&
  same(Q.trope('death').words.slice(0, 10), ['death', 'die', 'dead', 'reaper', 'corpse', 'skull', 'mortal', 'scythe', 'perish', 'slain']) &&
  Q.mood('dread').words.includes('creepy') && Q.mood('devotion').words.includes('love'),
  'all 65 moods (8 families) and 108 tropes (12 groups, 61 places) are there, each with the design\'s ten words first; today\'s words the ten lack follow ("creepy", "love")',
  {families: Q.FAMILIES.length, moods: moodIds.length, groups: Q.TROPE_GROUPS.length, tropes: tropeIds.length});
// The lists grown with general words (1 Dec, after step 2): every list well past its ten.
const listSizes = {moods: moodIds.map(id => Q.mood(id).words.length), tropes: tropeIds.map(id => Q.trope(id).words.length)};
check(Math.min(...listSizes.moods) >= 18 && Math.min(...listSizes.tropes) >= 15 && listSizes.moods.reduce((a, b) => a + b) > 1700 &&
  listSizes.tropes.reduce((a, b) => a + b) > 2300 && R('He was furious and angry.').mood === 'rage' && R('She was nervous, so worried.').mood === 'foreboding' &&
  R('A cozy armchair by the fire.').mood === 'contentment' && R('They cheered and clapped.').mood === 'joy' && same(R('Your heart\u2019s desire.').whys.trope.wish, ['heart desire']) &&
  R('I can\u2019t wait, I can\u2019t wait!').mood === 'anticipation',
  'the lists are grown with everyday feeling and scene words: every mood has 18 or more, every trope 15 or more ("furious", "nervous", "cozy", "cheered"; phrases with apostrophes too)',
  {moods: [Math.min(...listSizes.moods), listSizes.moods.reduce((a, b) => a + b)], tropes: [Math.min(...listSizes.tropes), listSizes.tropes.reduce((a, b) => a + b)]});
check(moodIds.every(id => Q.MOODS.includes(Q.mood(id).look) && Q.mood(id).look !== 'classic' && Q.TIMES.includes(Q.mood(id).time)) &&
  tropeIds.every(id => ['', 'sea', 'forest', 'night', 'magic'].includes(Q.trope(id).lean)),
  'every mood has its own time of day and one of today\'s painted looks to draw it; a trope\'s place may lean to sea, forest, night or magic', null);
// The design's worked example.
const reaper = R(TEXTS.reaper), reaperBrief = briefs.reaper;
const passage = TEXTS.spiders;
check(TEXTS.reaper.length === 276 && reaper.mood === 'defiance' && reaper.second === 'dread' && same(reaper.tropes, ['throne', 'death']) && reaper.setting === 'throne' &&
  reaper.time === 'dusk' && same(reaper.why, ['rises', 'die for', 'truth']) && reaper.scores.mood.defiance === 3 && reaper.scores.mood.dread === 2 &&
  reaper.scores.mood.hope + reaper.scores.mood.defiance + reaper.scores.mood.ambition === 5 && reaper.scores.trope.war === 1 && reaper.scores.trope.monster === 1,
  'the Reaper passage reads as the design worked it out: Strength and fire leads (5), Defiance (3) with a Dread tint (67%), Throne and crown and Death; War and Monster miss with 1',
  {mood: reaper.mood, second: reaper.second, tropes: reaper.tropes, setting: reaper.setting, time: reaper.time, why: reaper.why, scores: reaper.scores});
check(reaperBrief.mood === 'fear' && reaperBrief.ornament === 'scene-dread' && reaperBrief.layout === 'painted' && reaperBrief.type === 'slab' && same(reaperBrief.read, {mood: 'defiance', second: 'dread', tropes: ['throne', 'death'], setting: 'throne', time: 'dusk'}),
  'until pictures are built from parts it is painted with today\'s storm, in Slab, and the brief keeps the whole reading', reaperBrief);
// Words and phrases.
const dieFor = R('I would die for her.');
check(dieFor.scores.mood.defiance === 1 && dieFor.scores.trope.sacrifice === 1 && dieFor.scores.trope.death === undefined &&
  R('Of course, the dinner.').scores.trope.dinner === 1 && R('Of course.').scores.mood.wry === 1 && R('Of course.').scores.trope.dinner === undefined &&
  R('All topsy-turvy.').scores.mood.bewilderment === 1 && R('All topsy-turvy.').scores.mood.whimsy === 1,
  'a phrase counts once, for every list it is on ("die for": Defiance and Sacrifice), and its words don\'t count again ("die" isn\'t Death, "course" isn\'t a dinner)',
  {dieFor: dieFor.scores, ofCourse: R('Of course.').scores});
const common = R('He would never forget, she will still wait, and nothing more.'), everyday = R('Her face at the long table; the rest of them stood away.');
check(Object.keys(common.scores.mood).length === 0 && Object.keys(everyday.scores.mood).length === 0 && Object.keys(everyday.scores.trope).length === 0 &&
  R('I will never forgive him.').scores.mood.bitterness === 1 && R('At last, years later.').scores.trope['second-chance'] === 1 && R('At last.').scores.mood.relief === 1,
  'very common words (never, will, still) and everyday ones (face, long, table, rest) count only inside a phrase ("never forgive", "years later", "at last")', {common: common.scores, everyday: everyday.scores});
check(R('The spiders!').whys.mood.dread[0] === 'spiders' && R('He died.').scores.trope.death === 1 && R('He was dying.').scores.trope.death === 1 &&
  R('The wolves.').scores.trope['wild-animals'] === 1 && R('Autumn leaves.').scores.mood.heartbreak === undefined && R('Laughter.').scores.mood.joy === 1 &&
  R('Scream, scream, scream, scream.').scores.mood.dread === 2,
  'base forms are found (spiders, died, dying, wolves, laughter); "leaves" are leaves, not leaving; a word counts twice at most', null);
check(Object.keys(R('He\u2019ll go, she\u2019ll see, I\u2019ll come, we\u2019d stay.').scores.trope).length === 0 && Object.keys(R('I\u2019ll come.').scores.mood).length === 0 &&
  R('Harry\u2019s owl.').scores.trope['wild-animals'] === 1 && R('They\u2019re terrified, aren\u2019t they?').whys.mood.dread[0] === 'terrified' &&
  Q.forms('angrily').includes('angry') && Q.forms('terribly').includes('terrible') && Q.forms('happiest').includes('happy') && Q.forms('happier').includes('happy'),
  'a contraction is its first word: "he\u2019ll" isn\u2019t "hell", "she\u2019ll" isn\u2019t "shell", "I\u2019ll" isn\u2019t "ill", "we\u2019d" isn\u2019t "wed"; "angrily" is "angry", "terribly" "terrible"',
  [R('He\u2019ll go, she\u2019ll see, I\u2019ll come, we\u2019d stay.').scores, Q.forms('angrily')]);
check(Q.tidy('the spi­ders  moved\n\nalong') === 'the spiders moved\nalong' && same(R('Spi­ders!').whys.mood.dread, ['spiders']) &&
  same(Q.forms('spiders').slice(0, 2), ['spiders', 'spider']) && Q.forms('trembling').includes('tremble') && Q.forms('running').includes('run'),
  'a soft hyphen from the book is dropped, not made a space (spi-ders is "spiders"); base forms are tried in order', [Q.tidy('the spi­ders  moved\n\nalong'), Q.forms('spiders')]);
// The mood: the family first, then its strongest mood with 2 points.
const families = R('Fear and terror and horror, yet brave and bold, they would fight to be free.');
check(families.mood === 'defiance' && families.second === 'dread' && families.scores.mood.dread === 3 && families.scores.mood.courage === 2,
  'the family with the most points wins, even over a stronger single mood elsewhere (Strength 5 beats Dread\'s 3); a tie inside it goes to the design\'s order', families);
check(R('A ghost.').weak && R('A ghost.').mood === 'serenity' && R(TEXTS.shout).weak && R('Why? Why does it matter?').mood === 'curiosity' &&
  R('They laughed and smiled!').mood === 'joy' && R('Rage and fury!').scores.mood.rage === 2.5 && R('Rage and fury!').scores.mood.joy === undefined,
  'a mood needs 2 points: one word isn\'t enough, nor punctuation alone; "?" leans to Curiosity, "!" to Joy, or to Rage when Rage leads', [R('A ghost.').mood, R(TEXTS.shout).mood, R('Rage and fury!').scores]);
check(R(TEXTS.plain, {earlier: ['grief', 'joy', 'grief']}).mood === 'grief' && R(TEXTS.plain, {earlier: ['joy', 'grief']}).mood === 'joy' &&
  R(TEXTS.plain, {earlier: ['nonsense', 42]}).mood === 'serenity' && R(TEXTS.plain, {earlier: ['grief']}).weak && R(TEXTS.reaper, {earlier: ['joy']}).mood === 'defiance',
  'with no mood at 2 points the card takes the mood that leads the book\'s other cards (the first on a tie), else Serenity; a clear mood is never overruled', null);
// Tropes, the setting and the time.
check(same(R(TEXTS.night).tropes, ['night-sky']) && R(TEXTS.night).setting === 'night-sky' && R('Death came for the dead.').setting === 'hills' &&
  R('Into the forest they went.').setting === 'forest' && R('Down by the river.').setting === 'river' && R('Nothing at all.').setting === 'hills' &&
  R('The king and queen, at war: the army, the siege, the battle.').setting === 'war' && same(R('The king and queen, at war: the army, the siege, the battle.').tropes, ['war', 'throne']),
  'up to two tropes with 2 points each, the strongest first; a place trope sets the setting, else a theme trope\'s own, else place words, else open hills (Death has no place of its own)', null);
check(R(TEXTS.night).time === 'night' && R('At dawn, a ghost and a scream.').time === 'dawn' && R('A ghost and a scream.').time === 'dusk' &&
  R('He wondered at the mystery.').time === 'dawn' && R('At noon, at midnight, at midnight.').time === 'night',
  'night, moon, dawn, dusk or noon words set the time (the most frequent); without them the mood\'s own time (Dread dusk, Curiosity dawn)', null);
// Looks: today's scenes draw the new moods.
const look = (t, opts) => R(t, opts).look;
check(look(TEXTS.reaper) === 'fear' && look('She cried with grief and sorrow.') === 'sorrow' && look('Pride and honour, the noble.') === 'fire' &&
  look(TEXTS.sea) === 'sea' && look('The garden, its flowers and roses.') === 'forest' && look(TEXTS.night) === 'night' && look('The wizard raised his wand: magic.') === 'magic' &&
  look('Pride and honour, the noble, under the moon.') === 'night' && look('A ghost gave a scream at midnight, terror at midnight.') === 'fear',
  'each mood is drawn by one of today\'s scenes; a calm one gives way to a sea or forest setting, a trope\'s magic or the night, a strong feeling keeps its own', null);
// The offline dictionary.
const looked = [];
const dictionary = {
  beheld: {word: 'beheld', entries: [{w: 'beheld', p: 'verb', s: ['simple past and past participle of behold']}], forms: [{word: 'behold', entries: [{w: 'behold', p: 'verb', s: ['To see.']}]}]},
  luminous: {word: 'luminous', entries: [{w: 'luminous', p: 'adj', s: ['Emitting light; shining, like the moon at night.']}]},
};
const define = w => { looked.push(w); if (w === 'exploding') throw Error('broken'); return dictionary[w] || null; };
const viaBase = R('She beheld it', {define}), viaMeaning = R('A luminous thing', {define});
check(viaBase.scores.mood.awe === 1 && same(viaBase.whys.mood.awe, ['beheld']) && viaMeaning.scores.trope['night-sky'] === 0.5 && Object.keys(viaMeaning.scores.mood).length === 0,
  'a word no list knows is looked up: its dictionary base form counts as that word ("beheld" is "behold"), else each list its meanings are on gets half', [viaBase.scores, viaMeaning.scores]);
looked.length = 0;
R('Extraordinary unbelievable perpendicular exploding preposterous incomprehensible indefatigable circumference spider', {define});
check(looked.length === 6 && looked[0] === 'incomprehensible' && !looked.includes('spider'),
  'at most 6 words are looked up, longest first; listed words and failed lookups are skipped', looked);
const asked = {note: [], passage: []}, counting = w => { (/^note/.test(w) ? asked.note : asked.passage).push(w); return null; };
Q.brief('passageaaaa passagebbbb passagecccc passagedddd passageeeee passagefffff', {note: 'noteaaaa notebbbb notecccc notedddd noteeeee', define: counting});
check(asked.note.length === 3 && asked.passage.length === 3, 'the note is looked up first, 3 words at most; the passage gets the rest of the 6', asked);
check(!R('She beheld it').scores.mood.awe && R('A ghost and a scream').mood === 'dread', 'without the dictionary (the browser, or a test build) the rules still work', null);

/* ---------- the brief ---------- */
const all = Object.values(briefs);
const spidersNote = Q.brief('Follow the spiders.', {note: 'creepy'});
check(all.every(Q.valid) && same(Object.keys(briefs.reaper), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why', 'read']) &&
  same(Object.keys(spidersNote), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why', 'read', 'accent']) &&
  same(Object.keys(Q.brief(TEXTS.plain, {note: 'beautiful'})), ['v', 'mood', 'palette', 'ornament', 'layout', 'type', 'seed', 'why', 'read', 'quiet']),
  'every brief has the fixed format: v, mood, palette, ornament, layout, type, seed, why and the reading, then quiet and accent when it has them', [briefs.reaper, spidersNote]);
check(same(Q.brief('The moon hung low'), Q.brief('The moon  hung\nlow'.replace('\n', ' '))) && same(Q.brief(TEXTS.reaper), Q.brief(TEXTS.reaper)),
  'the same passage always gets the same card', null);
const nb = briefs.night;
const goodRead = nb.read;
const badReads = [{...goodRead, mood: 'night'}, {...goodRead, second: goodRead.mood}, {...goodRead, tropes: ['war', 'war']}, {...goodRead, tropes: ['war', 'death', 'duel']},
  {...goodRead, tropes: ['dragons']}, {...goodRead, setting: 'moon'}, {...goodRead, time: 'teatime'}, {...goodRead, weak: false}, [], 'serenity'];
const bad = [{...nb, v: 2}, {...nb, palette: 'neon'}, {...nb, seed: -1}, {...nb, seed: 1.5}, {...nb, why: ['x'.repeat(41)]}, {...nb, why: 'moon'}, {...nb, quiet: 'loud'},
  {...nb, accent: 'Moon'}, {...nb, accent: 'two words'}, {...nb, accent: 'x'.repeat(41)}, ...badReads.map(read => ({...nb, read})), null, [], 'night'];
const oldBrief = {v: 1, mood: 'night', palette: 'dusk', ornament: 'scene-night', layout: 'painted', type: 'storybook', seed: 7, why: ['moon', 'stars']};
check(bad.every(b => !Q.valid(b)) && Q.valid({...nb, why: undefined}) && Q.valid({...nb, quiet: 'prose', accent: 'moon'}) && Q.valid({...nb, palette: 'book'}) &&
  Q.valid(oldBrief) && Q.valid({...reaperBrief, read: {...reaperBrief.read, setting: 'river', tropes: []}}),
  'a brief from elsewhere is checked, its reading too (known mood and tropes, two at most, a setting, a time); a card saved before the reading existed is still valid', bad.map(Q.valid));
check(Q.label(reaperBrief) === 'Defiance · from “rises”, “die for”, “truth”' && Q.label(nb) === 'Serenity' && Q.label(Q.brief(TEXTS.plain, {note: 'beautiful'})) === 'Just beautiful · the words' &&
  Q.label(Q.brief(TEXTS.plain, {note: 'this made me cry 😭'})) === 'Just beautiful · the feeling' && Q.label(reaperBrief, true) === 'Shuffled · Defiance' &&
  Q.label(Q.brief(TEXTS.plain, {note: 'beautiful'}), true) === 'Shuffled · Just beautiful' && Q.label(oldBrief) === 'Night · from “moon”, “stars”',
  'the editor says why, the mood first: Defiance · from “rises”, …; Serenity; Just beautiful · the words (or the feeling); Shuffled · …', [Q.label(reaperBrief), Q.label(nb), Q.label(oldBrief)]);
const shuffles = Array.from({length: 25}, (_, k) => Q.brief(TEXTS.reaper, {shuffle: k}));
const changes = shuffles.slice(1).map((b, i) => ['palette', 'ornament', 'layout'].filter(f => b[f] !== shuffles[i][f]).length);
check(shuffles.every(Q.valid) && changes.every(n => n >= 1) && changes.filter(n => n >= 2).length >= 20 && same(Q.brief(TEXTS.reaper, {shuffle: 7}), shuffles[7]),
  'Shuffle gives a new design each time, changing at least one of palette, ornament and layout (nearly always two), the same every time', changes);
const shuffledMoods = shuffles.slice(1).map(b => b.read.mood);
check(shuffledMoods.filter(m => m === 'defiance').length >= 8 && shuffledMoods.some(m => ['dread', 'hope', 'ambition'].includes(m)) &&
  shuffles.slice(1).every(b => !b.quiet && b.read.tropes.join() === 'throne,death' && (b.read.mood === 'defiance' ? b.read.second === 'dread' && same(b.why, reaperBrief.why) : !b.read.second && same(b.why, []))),
  'Shuffle mostly keeps the passage\'s own mood, sometimes another its words point to (Dread, Hope, Ambition), now and then any; the tropes stay', shuffledMoods);
const longText = 'The hall was full of candles and portraits and whispering students. '.repeat(8);
check(Array.from({length: 30}, (_, k) => Q.brief(longText, {shuffle: k})).every(b => b.layout !== 'scatter'), 'a long passage never gets ornaments scattered round it', null);

/* ---------- the reader's note, quiet cards and the key word ---------- */
const B = (t, note, more = {}) => Q.brief(t, {note, ...more});
const garden = 'The garden was green and full of flowers and old oak trees.';
const creepy = B(garden, 'so creepy, a nightmare'), creepy1 = B(garden, 'creepy');
check(creepy.read.mood === 'dread' && creepy.mood === 'fear' && !creepy.quiet && same(creepy.why, ['creepy', 'nightmare']) && creepy1.read.mood === 'dread' && Q.brief(garden).mood === 'forest',
  'the note\'s words count double: one mood word in it is enough ("creepy" makes a garden Dread)', [creepy, creepy1.read]);
check(B(TEXTS.night, 'beautiful').quiet === 'prose' && B(TEXTS.reaper, 'beautiful').quiet === 'emotional' && B(TEXTS.reaper, 'this made me cry 😭').quiet === 'emotional' && B(TEXTS.night, 'the prose!').quiet === 'prose' &&
  ['this line', 'the author nailed it', 'what a sentence', 'I love this'].every(n => B(TEXTS.night, n).quiet === 'prose') && !B(TEXTS.reaper, 'beautiful and creepy').quiet &&
  !B(TEXTS.night, 'Oh no, Dobby.').quiet && !Q.brief(TEXTS.plain).quiet && !briefs.spiders.quiet,
  'only a note that just praises the passage ("beautiful", "cry 😭", "the prose", "I love this") gets a quiet card, on any passage; a weak passage is painted, not quiet', null);
const cried = B(TEXTS.plain, 'this made me cry 😭'), dreadCry = B('A ghost and a scream.', 'chills');
check(cried.quiet === 'emotional' && cried.mood === 'classic' && dreadCry.quiet === 'emotional' && dreadCry.mood === 'fear' && cried.ornament === 'bloom' && dreadCry.layout !== 'painted',
  'a quiet card is for the feeling when the note shows one or the passage leans to love, sorrow, joy or fear (its colours lean that way), and is never painted', [cried, dreadCry]);
const thirteen = B(TEXTS.plain, 'that word “thirteen”'), straight = B(TEXTS.plain, "it's 'thirteen' for me"), missing = B(TEXTS.plain, 'the word “fourteen”');
check(thirteen.accent === 'thirteen' && straight.accent === 'thirteen' && missing.accent === undefined && thirteen.quiet === 'prose',
  'a word the note quotes from the passage becomes the accent (curly or straight quotes); a quoted word not in the passage doesn\'t', [thirteen, straight, missing]);
const longSpider = 'Follow the spiders. ' + 'They walked on and on through the long grass under the trees for a while. '.repeat(3);
check(spidersNote.accent === 'spiders' && nb.accent === undefined && Q.brief(longSpider, {note: 'creepy'}).accent === undefined && reaperBrief.accent === undefined &&
  Q.brief('Laugh, laugh! Laugh!').accent === 'laugh' && creepy1.accent === undefined,
  'otherwise the key word is the one passage word carrying the mood, in up to 40 words: none when two do, in a long passage, or when the passage has none', [spidersNote.accent, reaperBrief.accent]);
const quietShuffles = Array.from({length: 25}, (_, k) => B(TEXTS.plain, 'that word “thirteen”', {shuffle: k}));
check(quietShuffles.every(Q.valid) && quietShuffles.slice(1).every(b => !b.quiet && b.accent === 'thirteen') && same(B(TEXTS.plain, 'that word “thirteen”', {shuffle: 5}), quietShuffles[5]),
  'Shuffle from a quiet card offers painted and ornament cards, never another quiet one, keeps a quoted accent, and is the same every time', quietShuffles.map(b => `${b.quiet || b.mood}:${b.accent || ''}`));
// Every long paragraph of the test book.
const bookDir = path.join(root, 'HP-Library/books/harry-potter-and-the-sorcerer-s-stone/OPS');
const paragraphs = fs.readdirSync(bookDir).filter(f => /content\d+\.xhtml$/.test(f)).flatMap(f => [...fs.readFileSync(path.join(bookDir, f), 'utf8').matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
  .map(m => m[1].replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (a, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())
  .filter(t => t.length >= 120));
const t0 = Date.now(), bookBriefs = paragraphs.map(t => Q.brief(t, {book: true})), bookMs = (Date.now() - t0) / paragraphs.length;
const found = bookBriefs.filter(b => !b.read.weak).length, bare = bookBriefs.filter(b => b.read.weak && !b.read.tropes.length && b.read.setting === 'hills' && b.read.time === 'dawn').length;
check(paragraphs.length > 1000 && bookBriefs.every(b => Q.valid(b) && b.layout === 'painted') && found >= paragraphs.length * 0.17 && bare <= paragraphs.length * 0.5 && new Set(bookBriefs.map(b => b.read.mood)).size >= 25 &&
  new Set(bookBriefs.map(b => b.mood)).size >= 9 && bookMs < 5,
  `every long paragraph of the test book gets a valid painted card; ${found} of ${paragraphs.length} find a mood of their own, the rest take the fallback; ${bare} have no mood, trope, place or time at all (${bookMs.toFixed(2)} ms a passage)`,
  {paragraphs: paragraphs.length, found, bare, moods: new Set(bookBriefs.map(b => b.read.mood)).size, looks: [...new Set(bookBriefs.map(b => b.mood))], ms: bookMs});
const contrast = (a, b) => { const l = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const x = l(a), y = l(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const accents = Q.PALETTES.map(n => { const P = Q.palette(n), c = Q.accentInk(n); return {n, c, bg: contrast(c, P.bg), bg2: contrast(c, P.bg2), ink: contrast(c, P.ink)}; });
check(accents.every(a => a.bg >= 4.5 && a.bg2 >= 4.5 && a.ink >= 1.4),
  'the accent word reads as well as the words round it (4.5 : 1 on every palette) and still stands apart from the ink', accents);

/* ---------- the book's colours (step b, 30 Nov) ---------- */
const bookNight = Q.brief(TEXTS.night, {book: true}), bookQuiet = Q.brief(TEXTS.plain, {note: 'that word “thirteen”', book: true});
check(same(bookNight, {...briefs.night, palette: 'book'}) && same(bookQuiet, {...B(TEXTS.plain, 'that word “thirteen”'), palette: 'book'}) && Q.valid(bookNight) && Q.valid(bookQuiet),
  'in the reader the card is the same design with the book\'s colours: the brief says palette "book" (scenes and quiet cards alike)', [bookNight, bookQuiet]);
const bookShuffles = Array.from({length: 25}, (_, k) => Q.brief(passage, {shuffle: k, book: true}));
const bookChanges = bookShuffles.slice(1).map((b, i) => ['ornament', 'layout', 'type'].filter(f => b[f] !== bookShuffles[i][f]).length);
check(bookShuffles.every(b => b.palette === 'book' && Q.valid(b)) && bookChanges.every(n => n >= 1) && bookChanges.filter(n => n >= 2).length >= 20 &&
  same(Q.brief(passage, {shuffle: 9, book: true}), bookShuffles[9]),
  'Shuffle never changes the book\'s colours: it changes the ornament, layout or type instead (nearly always two of them)', bookChanges);
/* ---------- painted scenes (step c, 30 Nov; step d, 1 Dec) ---------- */
// Each mood's scene and its light papers; Classic alone has none.
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const SCENE_OF = {night: 'scene-night', forest: 'scene-forest', sea: 'scene-sea', fire: 'scene-warm', love: 'scene-love', magic: 'scene-magic', fear: 'scene-dread', joy: 'scene-joy', sorrow: 'scene-rain', wonder: 'scene-wonder'};
const SCENE_PAPER = {night: 'dusk', forest: 'fern', sea: 'tide', fire: 'ember', love: 'rose', magic: 'inkblue', fear: 'dusk', joy: 'sunny', sorrow: 'dusk', wonder: 'inkblue'};
const SCENE_TEXTS = {night: TEXTS.night, forest: garden, sea: TEXTS.sea, fire: 'The fire burned golden and warm in the hearth, all summer long.',
  love: 'She loved him, her dearest heart, with a tender and patient love.', magic: 'The wizard raised his wand, and the spell shimmered with magic.',
  fear: 'The ghost gave a dreadful scream, and terror crept over them all.', joy: 'They laughed with joy, happy and merry, and danced at the party.',
  sorrow: 'She cried with grief and sorrow, lonely and lost in the rain.', wonder: 'He wondered at the mystery, a strange and curious secret.'};
const scenes = Object.fromEntries(Object.entries(SCENE_TEXTS).map(([m, t]) => [m, B(t, '')]));
check(Object.entries(scenes).every(([m, b]) => b.mood === m && b.layout === 'painted' && b.ornament === SCENE_OF[m] && b.palette === SCENE_PAPER[m] && Q.valid(b)) &&
  Object.values(SCENE_PAPER).every(n => lum(Q.palette(n).bg) > 0.6) && Q.brief(TEXTS.night, {book: true}).palette === 'book' &&
  same(Q.SCENES.slice().sort(), Object.values(SCENE_OF).sort()),
  'every mood but Classic is painted first: layout "painted" with its own scene, on a light paper of its own (or the book\'s colours)', Object.fromEntries(Object.entries(scenes).map(([m, b]) => [m, `${b.ornament}/${b.palette}`])));
const classic = B(TEXTS.plain, 'beautiful');
check(classic.mood === 'classic' && classic.layout !== 'painted' && Q.brief(TEXTS.plain).layout === 'painted' && moodIds.every(id => Q.mood(id).look !== 'classic') &&
  Array.from({length: 40}, (_, k) => B(TEXTS.plain, 'beautiful', {shuffle: k})).filter(b => b.mood === 'classic').every(b => b.layout !== 'painted'),
  'Classic keeps its ornaments: only a quiet card has it, and it is never painted; a passage with no mood of its own is painted now', classic);
// Words-first layout (redesign step 1, 1 Dec): no length limit on a painting any more.
const longNight = 'The moon hung low over the castle, and the stars came out one by one above the dark lake. '.repeat(5);
const longShuffles = Array.from({length: 30}, (_, k) => Q.brief(longNight, {shuffle: k}));
check(longNight.length > 360 && Q.brief(longNight).mood === 'night' && Q.brief(longNight).layout === 'painted' && Q.brief(longNight).ornament === 'scene-night' &&
  longShuffles.filter(b => b.layout === 'painted').length >= 6 && longShuffles.some(b => b.layout !== 'painted') && Q.PAINT_MAX === undefined && same(Q.PAINTINGS, ['panel', 'band', 'veil']),
  'a passage longer than 360 characters is painted too (the old ornament fallback is gone), and Shuffle still reaches both kinds of card', {length: longNight.length, first: Q.brief(longNight), painted: longShuffles.filter(b => b.layout === 'painted').length});
const nightShuffles = Array.from({length: 40}, (_, k) => Q.brief(TEXTS.night, {shuffle: k, book: true}));
const paintedShuffles = nightShuffles.filter(b => b.layout === 'painted');
check(paintedShuffles.length >= 8 && nightShuffles.filter(b => b.layout !== 'painted').length >= 8 && nightShuffles.some(b => b.mood === 'night' && b.layout !== 'painted') &&
  paintedShuffles.every(b => b.ornament === SCENE_OF[b.mood] && b.palette === 'book') && new Set(paintedShuffles.map(b => b.mood)).size >= 4 &&
  nightShuffles.filter(b => b.layout !== 'painted').every(b => !Q.SCENES.includes(b.ornament)),
  'Shuffle reaches both painted and ornament cards, painted ones always with their own mood\'s scene', nightShuffles.map(b => `${b.mood}/${b.layout}`));
const ornNight = {...nb, ornament: 'moon', layout: 'scatter'};
const sceneBad = [{...ornNight, layout: 'painted'}, {...ornNight, ornament: 'scene-night'}, {...scenes.sea, layout: 'centered'}, {...scenes.sea, ornament: 'moon'}, {...scenes.sea, ornament: 'scene-desert'}];
check(sceneBad.every(b => !Q.valid(b)) && Q.valid(ornNight) && Q.valid({...scenes.sea, mood: 'fear'}) && Q.valid({...scenes.night, ornament: 'scene-sea'}),
  'a painted card needs a scene and a scene needs the painted layout; any mood may have any scene (for a brief written elsewhere)', sceneBad.map(Q.valid));
// Home's generated cover picks its tone from the title (TypesetCover.toneFor: Java's string hash, trimmed and in small letters).
// Expected tones worked out separately, with a Python port of that hash.
const tones = {'Middlemarch': 0, 'Emma': 1, 'Ulysses': 2, 'Moby-Dick': 3, 'Persuasion': 4, 'Les Misérables': 4, '  THE Hobbit ': 3, '': 0};
check(Object.entries(tones).every(([t, n]) => Q.typesetTone(t) === n), 'a book without a cover gets the tone Home\'s typeset cover has for its title',
  Object.fromEntries(Object.keys(tones).map(t => [t, Q.typesetTone(t)])));
const readable = P => ({ink: Math.min(contrast(P.ink, P.bg), contrast(P.ink, P.bg2)), muted: Math.min(contrast(P.muted, P.bg), contrast(P.muted, P.bg2)),
  word: Math.min(contrast(Q.accentInk(P), P.bg), contrast(Q.accentInk(P), P.bg2)), paint: contrast(P.accent, P.bg)});
const isReadable = r => r.ink >= 7 && r.muted >= 4.5 && r.word >= 4.5 && r.paint >= 2;
const typeset = ['Middlemarch', 'Emma', 'Ulysses', 'Moby-Dick', 'Persuasion'].map(t => ({t, P: Q.typesetColours(t), r: readable(Q.typesetColours(t))}));
check(typeset.every(x => Q.validColours(x.P) && isReadable(x.r)) && new Set(typeset.map(x => x.P.accent)).size === 5,
  'each of the five typeset tones gives readable colours (words 7 : 1, caption and key word 4.5 : 1, paint visible on the paper), each its own', typeset);
// Covers made up pixel by pixel: two colours, greys, almost nothing.
const fill = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x, y), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255; } return d; };
const redBlue = fill(48, 72, (x, y) => (y < 40 ? [180, 30, 40] : y < 64 ? [30, 60, 170] : [20, 18, 24]));
const greys = fill(48, 72, (x, y) => { const v = 30 + ((x * 5 + y * 3) % 200); return [v, v, v]; });
const rb = Q.coverColours(redBlue, 48, 72), grey = Q.coverColours(greys, 48, 72), hue = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return {r, g, b, spread: Math.max(r, g, b) - Math.min(r, g, b)}; };
check(Q.validColours(rb) && same(rb, Q.coverColours(redBlue, 48, 72)) && hue(rb.accent).r > hue(rb.accent).b + 40 && hue(rb.accent2).b > hue(rb.accent2).r + 40 && isReadable(readable(rb)),
  'a cover\'s colours: its most colourful one is the first paint, the next one the second, and the same cover always gives the same colours', rb);
check(Q.validColours(grey) && ['bg', 'ink', 'accent', 'accent2'].every(k => hue(grey[k]).spread <= 24) && isReadable(readable(grey)) &&
  Q.coverColours(fill(48, 72, () => [255, 255, 255, 0]), 48, 72) === null && Q.coverColours(fill(2, 2, () => [200, 0, 0]), 2, 2) === null,
  'a cover without colour gives toned greys, not made-up colours; a see-through or tiny image gives none', {grey, hues: ['bg', 'ink', 'accent', 'accent2'].map(k => hue(grey[k]).spread)});
check(!Q.validColours({...rb, ink: 'red'}) && !Q.validColours({bg: '#ffffff'}) && !Q.validColours(null),
  'colours from elsewhere are checked: six #rrggbb colours or none', null);

const alt = Q.alt('word '.repeat(300)), altShort = Q.alt('  Two\n\nparagraphs  here ');
check(alt.length <= 1000 && alt.endsWith('…') && !alt.includes('wor…') && altShort === 'Two paragraphs here',
  'the picture\'s description on X is the passage, at most 1000 characters, cut at a word', {length: alt.length, end: alt.slice(-8), altShort});

/* ---------- drawing, in a browser with the reader's fonts ---------- */
// Real covers: Harry Potter (deep blue), Frankenstein (pale, olive), Maleficent (dark, fiery), Abundance (white, green and blue).
const COVERS = {hp: 'HP-Library/books/harry-potter-and-the-sorcerer-s-stone/cover.jpg', frankenstein: 'verification/books/frankenstein/OEBPS/4498721087330391043_cover.jpg',
  maleficent: 'verification/books/maleficent/cover.jpeg', abundance: 'verification/books/abundance/e9781668023501/images/9781668023501.jpg'};
const server = http.createServer((req, res) => {
  if (req.url === '/card.html') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><meta charset="utf-8"><body><script src="quote-card.js"></script></body>'); }
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (name.startsWith('/covers/') && COVERS[name.slice(8)]) { res.setHeader('Content-Type', 'image/jpeg'); return fs.createReadStream(path.join(root, COVERS[name.slice(8)])).pipe(res); }
  const f = path.resolve(root, 'HP-Library', '.' + name);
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
          inside(g.text) && g.caption.y + g.caption.size * 1.3 <= g.box.y + g.box.h + 0.5 && g.text.y >= g.box.y - 0.5 &&
          g.marked && g.mark.x >= g.caption.x + g.caption.w && g.mark.x + g.mark.size <= g.box.x + g.box.w + 0.5 &&
          g.mark.y >= g.block.y - 0.5 && g.mark.y + g.mark.size <= g.block.y + g.block.h + 0.5;
        if (!words || g.ornaments < 1 || g.lines.map(l => l.text).join(' ') !== text || c.width !== g.width) bad.push({ornament, layout, g: {lines: g.lines.length, orn: g.ornaments, box: g.box, text: g.text}});
      }));
      return {n, bad, shapes: [...shapes]};
    });
    check(grid.n === 56 && grid.bad.length === 0, 'all 14 ornaments (the quiet card\'s bloom too) draw in all 4 layouts (every palette and type in turn), the words whole and inside their frame, the swirl after the caption and inside it too', grid);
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
        // A quiet card: the words have the whole card (painted cards are checked below).
        const c = document.createElement('canvas'), g = QuoteCard.draw(c, QuoteCard.brief(text, {note: 'beautiful'}), {text, title, chapter});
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
    check(/chapter 15$/i.test(shapes.short.caption) && /… · chapter 23$/i.test(shapes.title.caption) &&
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
    // The book's colours, from real covers, as the reader takes them: a 48-pixel-wide copy.
    const books = await page.evaluate(async names => {
      const out = {};
      for (const n of names) {
        const img = new Image(); img.src = '/covers/' + n; await img.decode();
        const w = 48, h = Math.max(1, Math.min(96, Math.round(48 * img.naturalHeight / img.naturalWidth)));
        const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(img, 0, 0, w, h);
        const t0 = performance.now(), colours = QuoteCard.coverColours(x.getImageData(0, 0, w, h).data, w, h), ms = performance.now() - t0;
        out[n] = {colours, ms, again: JSON.stringify(QuoteCard.coverColours(x.getImageData(0, 0, w, h).data, w, h)) === JSON.stringify(colours)};
      }
      return out;
    }, Object.keys(COVERS));
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const coverReport = Object.fromEntries(Object.entries(books).map(([n, b]) => [n, {...b.colours, ms: Math.round(b.ms), ...readable(b.colours)}]));
    check(Object.values(books).every(b => Q.validColours(b.colours) && isReadable(readable(b.colours)) && b.again && b.ms < 150),
      'each real cover gives readable colours (words 7 : 1, caption and key word 4.5 : 1, paint visible), the same each time, in well under a second', coverReport);
    const [hpA, malA, frA] = [books.hp, books.maleficent, books.frankenstein].map(b => rgb(b.colours.accent));
    check(hpA[2] > hpA[0] + 60 && malA[0] > malA[2] + 60 && frA[1] > frA[2] && new Set(Object.values(books).map(b => b.colours.accent)).size === 4,
      'the paints come from the cover: blue for Harry Potter, warm for Maleficent, olive for Frankenstein', {hp: books.hp.colours.accent, maleficent: books.maleficent.colours.accent, frankenstein: books.frankenstein.colours.accent});
    const drawn = await page.evaluate(colours => {
      const text = 'The moon hung low over the castle, and the stars came out one by one.', card = {text, title: 'Harry Potter and the Sorcerer’s Stone', chapter: 3};
      const b = {...QuoteCard.brief(text), palette: 'book'};
      const paint = (brief, more = {}, opts = {}) => { const c = document.createElement('canvas'), g = QuoteCard.draw(c, brief, {...card, ...more}, opts); return {c, g, url: c.toDataURL()}; };
      const withBook = paint(b, {colours}), without = paint(b), own = paint({...b, palette: 'midnight'});   // Night's own first palette
      const quiet = {...QuoteCard.brief('It was a bright cold day in April.', {note: 'beautiful'}), palette: 'book'}, quietOwn = paint({...quiet, palette: 'parchment'}), quietWithout = paint(quiet);
      const px = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3);
      // The swirl: the card with and without it differ only inside its square, where it is in the caption's colour.
      const noMark = paint(b, {colours}, {mark: false}), m = withBook.g.mark, mu = [1, 3, 5].map(i => parseInt(colours.muted.slice(i, i + 2), 16));
      const A = withBook.c.getContext('2d').getImageData(0, 0, withBook.c.width, withBook.c.height).data, Z = noMark.c.getContext('2d').getImageData(0, 0, noMark.c.width, noMark.c.height).data;
      let outside = 0, inside = 0, tinted = 0;
      for (let y = 0; y < withBook.c.height; y++) for (let x = 0; x < withBook.c.width; x++) {
        const i = (y * withBook.c.width + x) * 4, d = Math.abs(A[i] - Z[i]) + Math.abs(A[i + 1] - Z[i + 1]) + Math.abs(A[i + 2] - Z[i + 2]);
        const ins = x >= m.x - 1 && x <= m.x + m.size + 1 && y >= m.y - 1 && y <= m.y + m.size + 1;
        if (!d) continue;
        if (ins) { inside++; if (Math.abs(A[i] - mu[0]) + Math.abs(A[i + 1] - mu[1]) + Math.abs(A[i + 2] - mu[2]) < 40) tinted++; } else outside++;
      }
      return {mood: b.mood, quietKind: quiet.quiet, corner: px(withBook.c, 3, 3), colours: withBook.g.colours, fallback: without.url === own.url, quietFallback: quietWithout.url === quietOwn.url, differs: withBook.url !== without.url,
        mark: {...m, marked: withBook.g.marked, unmarked: noMark.g.marked, inside, outside, tinted, caption: withBook.g.caption}};
    }, books.hp.colours);
    const near = (a, b, d) => a.every((v, i) => Math.abs(v - b[i]) <= d);
    check(near(drawn.corner, rgb(books.hp.colours.bg), 12) && same(drawn.colours, books.hp.colours) && drawn.differs,
      'a "book" card is drawn in the book\'s colours: its paper is the cover\'s paper', {corner: drawn.corner, bg: books.hp.colours.bg});
    check(drawn.mood === 'night' && drawn.quietKind === 'prose' && drawn.fallback && drawn.quietFallback, 'without the book\'s colours a "book" card is drawn in the mood\'s own palette (or the quiet card\'s), never not at all', drawn);
    check(drawn.mark.marked && !drawn.mark.unmarked && drawn.mark.outside === 0 && drawn.mark.inside > 150 && drawn.mark.tinted > 60 &&
      drawn.mark.size === Math.round(drawn.mark.caption.size * 1.8) && drawn.mark.size >= 32 && drawn.mark.x > drawn.mark.caption.x + drawn.mark.caption.w,
      'Pensieve\'s swirl follows the caption, small, in the caption\'s colour, and nothing else on the card moves for it', drawn.mark);
    // Painted scenes (steps c and d), words first (redesign step 1, 1 Dec): every scene at every
    // length, so every shape of card and every way of sharing it: the painting beside the words
    // (panel), across the top (band) or behind them on a veil (veil).
    const moodOf = Object.fromEntries(Object.entries(SCENE_OF).map(([m, s]) => [s, m]));
    const painted = await page.evaluate(([colours, moodOf]) => {
      const sentence = 'The moon hung low over the castle and the stars came out above the dark lake, ';
      const texts = [sentence.slice(0, 60).trim() + '.', (sentence + sentence).slice(0, 190).trim() + '.', (sentence.repeat(4)).slice(0, 280).trim() + '.', (sentence.repeat(5)).slice(0, 355).trim() + '.',
        Array(12).fill('The stars came out.').join('\n'),   // twelve short paragraphs
        (sentence.repeat(7)).slice(0, 520).trim() + '.', (sentence.repeat(12)).slice(0, 900).trim() + '.'];
      const meets = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const lumOf = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const hexLum = h => lumOf(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
      const cards = [], shapes = new Set(), kinds = new Set(), times = [];
      for (const scene of QuoteCard.SCENES) for (const text of texts) {
        const b = {v: 1, mood: moodOf[scene], palette: 'book', ornament: scene, layout: 'painted', type: 'storybook', seed: text.length * 7 + scene.length}, card = {text, title: 'Harry Potter and the Sorcerer’s Stone', chapter: 9, colours};
        const a = document.createElement('canvas'), z = document.createElement('canvas'), full = document.createElement('canvas');
        const t0 = performance.now(), g = QuoteCard.draw(full, b, card); full.getContext('2d').getImageData(0, 0, 1, 1); times.push(Math.round(performance.now() - t0));
        const ga = QuoteCard.draw(a, b, card, {words: false}); QuoteCard.draw(z, b, card, {words: false, ornaments: false});
        // The same card without its veil: the painting as it is under the words.
        const nv = document.createElement('canvas'); QuoteCard.draw(nv, b, card, {words: false, veil: false});
        shapes.add(g.shape); kinds.add(g.paint);
        const P = g.panel, R = {x: P.x0 - 30, y: P.y0 - 30, w: P.w + 60, h: P.h + 60}, k = g.keep[0], V = ga.veil;
        const da = a.getContext('2d').getImageData(0, 0, g.width, g.height).data, dz = z.getContext('2d').getImageData(0, 0, g.width, g.height).data, dn = nv.getContext('2d').getImageData(0, 0, g.width, g.height).data;
        let inKeep = 0, outside = 0, inPanel = 0, panelPx = 0, keepPx = 0, keepD = 0, keepBare = 0; const sum = [0, 0, 0], keepLum = [];
        for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
          const i = (y * g.width + x) * 4, d = Math.abs(da[i] - dz[i]) + Math.abs(da[i + 1] - dz[i + 1]) + Math.abs(da[i + 2] - dz[i + 2]);
          const dv = Math.abs(dn[i] - dz[i]) + Math.abs(dn[i + 1] - dz[i + 1]) + Math.abs(dn[i + 2] - dz[i + 2]);
          const inR = x >= R.x && x < R.x + R.w && y >= R.y && y < R.y + R.h, inP = x >= P.x0 && x < P.x1 && y >= P.y0 && y < P.y1;
          const inK = x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h;
          if (inK) { keepPx++; keepD += d; keepBare += dv; if ((x + y) % 3 === 0) keepLum.push(lumOf(da[i], da[i + 1], da[i + 2])); }
          if (d > 6 && inK) inKeep++;
          if (d > 6 && !inR) outside++;
          // How much of its area the painting covers, and in what colours: the painting itself, without a veil.
          if (inP) { panelPx++; if (dv > 24) { inPanel++; sum[0] += dn[i]; sum[1] += dn[i + 1]; sum[2] += dn[i + 2]; } }
        }
        // Over a veil: the darkest of the paper behind the words still gives the ink 4.5 : 1, and the painting shows there at a fraction of its strength.
        keepLum.sort((p, q) => p - q);
        const dark = keepLum[Math.floor(keepLum.length * 0.05)] ?? 1, ink = hexLum(g.colours.ink), contrast = (Math.max(dark, ink) + 0.05) / (Math.min(dark, ink) + 0.05);
        const words = g.lines.every(l => l.x >= g.box.x - 0.5 && l.x + l.w <= g.box.x + g.box.w + 0.5) && g.text.y >= g.box.y - 0.5 &&
          g.caption.y + g.caption.size * 1.3 <= g.box.y + g.box.h + 0.5 && g.marked && g.mark.x >= g.caption.x + g.caption.w && g.lines.map(l => l.text).join(' ') === text.replace(/\n/g, ' ') && !g.truncated;
        const where = g.paint === 'panel' ? g.shape === 'wide' && P.x0 >= g.box.x + g.box.w && g.size >= 44
          : g.paint === 'band' ? P.y1 < g.box.y && P.x0 < g.box.x && P.x1 > g.box.x + g.box.w && g.size >= 40
          : g.paint === 'veil' && !!V && V.x0 <= k.x && V.y0 <= k.y && V.x1 >= k.x + k.w && V.y1 >= k.y + k.h && V.y0 >= g.height * 0.2 && P.w >= g.width * 0.88 && P.h >= g.height * 0.88;
        const faint = keepD / Math.max(1, keepBare), clear = g.paint === 'veil' ? contrast >= 4.5 && faint <= 0.3 : !meets(R, k) && inKeep === 0;
        cards.push({scene, len: text.length, paint: g.paint, shape: g.shape, size: g.size, painted: g.painted && g.textured && g.ornaments === 1, words, where, clear, outside,
          contrast: +contrast.toFixed(1), faint: +faint.toFixed(2),
          cover: +(inPanel / panelPx).toFixed(2), mean: sum.map(v => Math.round(v / Math.max(1, inPanel)))});
      }
      // The same brief paints the same picture; another seed, another picture.
      const b = {v: 1, mood: 'sea', palette: 'book', ornament: 'scene-sea', layout: 'painted', type: 'classic', seed: 42}, card = {text: texts[0], title: 'A Book', chapter: 1, colours};
      const url = (brief, c2 = card) => { const c = document.createElement('canvas'); QuoteCard.draw(c, brief, c2); return c.toDataURL(); };
      const veilCard = {...card, text: texts[5]};
      // A dark palette gives way to the scene's own light paper; ornament cards stay untextured.
      const dark = document.createElement('canvas'), gd = QuoteCard.draw(dark, {...b, mood: 'night', ornament: 'scene-night', palette: 'midnight'}, {...card, colours: undefined});
      const corner = [...dark.getContext('2d').getImageData(4, 4, 1, 1).data].slice(0, 3);
      const plain = QuoteCard.draw(document.createElement('canvas'), {...b, ornament: 'moon', layout: 'scatter'}, card);
      return {cards, shapes: [...shapes], kinds: [...kinds], times, same: url(b) === url(b) && url(b, veilCard) === url(b, veilCard), differs: url(b) !== url({...b, seed: 43}) && url(b, veilCard) !== url({...b, seed: 43}, veilCard),
        darkColours: gd.colours, corner, plainTextured: plain.textured, plainPainted: plain.painted};
    }, [books.hp.colours, moodOf]);
    const paintedReport = painted.cards.map(c => `${c.scene} ${c.len} ${c.paint} ${c.shape} ${c.size}px cover ${c.cover} out ${c.outside}${c.paint === 'veil' ? ` contrast ${c.contrast} faint ${c.faint}` : ''}${c.clear ? '' : ' NOT CLEAR'}${c.words ? '' : ' WORDS'}${c.where ? '' : ' WHERE'}`);
    check(painted.cards.every(c => c.painted && c.words) && same(painted.shapes.sort(), ['square', 'tall', 'wide']) && same(painted.kinds.sort(), ['band', 'panel', 'veil']),
      'every scene paints at every length up to 900 characters, never cut short, in all three shapes of card and all three ways of sharing it, the words whole in their frame, the swirl after the caption', paintedReport);
    check(painted.cards.every(c => c.where),
      'the painting goes beside the words on the wide card (words at 44 px or more), across the top above them (40 px or more), or across the whole card behind a veil that covers the words but leaves the top fifth of the painting clear', paintedReport);
    check(painted.cards.every(c => c.clear && c.outside === 0),
      'the painting stays in its area (its ragged edge included); beside or above the words it never comes near them, and behind the words a veil leaves it at under a third of its strength, the ink still 4.5 : 1 on the darkest paper there', paintedReport);
    check(painted.cards.every(c => c.cover >= 0.5),
      'the painting\'s area is painted: at least half of it carries paint', paintedReport);
    const meanOf = s => painted.cards.filter(c => c.scene === s && c.shape === 'wide').map(c => c.mean)[0];
    check(painted.cards.filter(c => c.scene !== 'scene-forest').every(c => c.mean[2] >= c.mean[0] + 10),
      'the paintings are in the book\'s paints: all of Harry Potter\'s but the forest are blue-green, whatever their scene\'s own paints', Object.fromEntries(Q.SCENES.map(s => [s, meanOf(s)])));
    check(painted.same && painted.differs && same(painted.darkColours, Q.palette('dusk')) && painted.corner.every(v => v > 180) && !painted.plainTextured && !painted.plainPainted,
      'a brief always paints the same picture (veils too); on a dark palette the scene gets its own light paper; ornament cards are not painted or textured', {corner: painted.corner, dark: painted.darkColours.bg});
    const sorted = painted.times.slice().sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)];
    check(median < 300 && sorted.at(-1) < 600, `a painted card takes ${median} ms on this computer (median of ${sorted.length}; slowest ${sorted.at(-1)} ms); the phone is timed separately`, painted.times);
    // Which way a passage is painted, as it grows: the words come first, the painting takes what is left.
    const ladder = await page.evaluate(() => {
      const sentence = 'Harry had never even imagined such a strange and splendid place, lit by floating candles. ';
      const b = {v: 1, mood: 'night', palette: 'dusk', ornament: 'scene-night', layout: 'painted', type: 'storybook', seed: 9}, ctx = document.createElement('canvas').getContext('2d');
      const at = n => { const text = sentence.repeat(40).slice(0, n).trim(), g = QuoteCard.layout(ctx, b, {text, title: 'Harry Potter and the Sorcerer’s Stone', chapter: 7}); return {n: text.length, paint: g.paint, shape: g.shape, size: g.size, truncated: g.truncated, last: g.lines.at(-1).text.slice(-6)}; };
      const steps = []; for (let n = 40; n <= 1200; n += 40) steps.push(at(n));
      return {steps, huge: at(3200)};
    });
    const order = ['panel', 'band', 'veil'], ranks = ladder.steps.map(s => order.indexOf(s.paint));
    const firstOf = kind => ladder.steps.find(s => s.paint === kind)?.n;
    check(ranks.every((r, i) => r >= 0 && (!i || r >= ranks[i - 1])) && firstOf('band') > 120 && firstOf('band') <= 240 && firstOf('veil') > 360 && firstOf('veil') <= 640 &&
      ladder.steps.every(s => !s.truncated && (s.paint === 'panel' ? s.size >= 44 : s.paint === 'band' ? s.size >= 40 : s.size >= 30)) &&
      ladder.steps.filter(s => s.n <= 600).every(s => s.size >= 40) && ladder.steps.every((s, i) => !i || s.size <= ladder.steps[i - 1].size || s.paint !== ladder.steps[i - 1].paint || s.shape !== ladder.steps[i - 1].shape),
      `as a passage grows it goes panel → band → veil, never back (the band from ${firstOf('band')} characters, the veil from ${firstOf('veil')}); nothing up to 1200 characters is cut short, up to 600 the words stay at 40 px or more, and a longer passage never gets larger words on the same card painted the same way`, ladder.steps.map(s => `${s.n} ${s.paint} ${s.shape} ${s.size}`));
    check(ladder.huge.paint === 'veil' && ladder.huge.shape === 'tall' && ladder.huge.size === 30 && ladder.huge.truncated && ladder.huge.last.endsWith('…'),
      'a painted passage too long for any card goes on the tall card behind a veil, cut short with “…”', ladder.huge);
    // A sheet of cards in their books' colours, for the record.
    const bookSheet = await page.evaluate(books => {
      const samples = [['The moon hung low over the castle, and the stars came out one by one.', ''], ['The garden was green and full of flowers and old oak trees.', ''],
        ['Whatever our souls are made of, his and mine are the same.', 'chills'], ['Follow the spiders.', 'so creepy'], ['It was a bright cold day in April, and the clocks were striking thirteen.', 'that word “thirteen”']];
      const rows = [...Object.entries(books).map(([n, b]) => [n, b.colours]), ...['Emma', 'Moby-Dick', 'Persuasion'].map(t => ['typeset: ' + t, QuoteCard.typesetColours(t)])];
      const cw = 600, ch = 338, gap = 10, S = document.createElement('canvas'); S.width = 150 + samples.length * (cw + gap); S.height = rows.length * (ch + gap) + gap;
      const s = S.getContext('2d'); s.fillStyle = '#2b2b2b'; s.fillRect(0, 0, S.width, S.height);
      rows.forEach(([n, colours], i) => {
        const y = gap + i * (ch + gap); s.fillStyle = '#ddd'; s.font = '15px sans-serif'; s.fillText(n, 8, y + 18);
        Object.values(colours).forEach((hex, k) => { s.fillStyle = hex; s.fillRect(8 + (k % 2) * 66, y + 32 + Math.floor(k / 2) * 34, 60, 28); });
        samples.forEach(([text, note], k) => { const c = document.createElement('canvas'); QuoteCard.draw(c, QuoteCard.brief(text, {note, book: true}), {text, title: n.replace('typeset: ', ''), chapter: 3, colours}); s.drawImage(c, 150 + k * (cw + gap), y, cw, cw * c.height / c.width); });
      });
      return S.toDataURL('image/png');
    }, books);
    fs.writeFileSync(path.join(out, 'book-colours.png'), Buffer.from(bookSheet.split(',')[1], 'base64'));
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
