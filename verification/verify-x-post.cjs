#!/usr/bin/env node
// Reactions on X: X's way of counting, and splitting a long reaction into
// "(1/3)" posts that each fit, break at natural places and lose nothing.
const fs = require('fs');
const path = require('path');
const X = require('../HP-Library/x-post.js');
const root = path.resolve(__dirname, '..');
const out = path.resolve(root, process.env.SOL_XPOST_OUT || 'verification/sol-validation/live-reactions-composer-2026-11-28');
fs.mkdirSync(out, { recursive: true });
let passed = 0, failed = 0;
const results = [];
function check(condition, label, evidence) {
  results.push({label, passed: !!condition, evidence});
  if (condition) { passed++; console.log(`[PASS] ${label}`); }
  else { failed++; console.error(`[FAIL] ${label}: ${JSON.stringify(evidence)}`); }
}
const LABEL = /\s\((\d+)\/(\d+)\)$/;
const strip = (parts, header) => parts.map((p, i) => {
  let t = p.replace(LABEL, '');
  if (i === 0 && header) t = t.slice(header.length + 1);
  return t;
});
const words = s => s.split(/\s+/).filter(Boolean).join(' ');
function sound(parts, text, header, label, joined) {
  const sizes = parts.map(X.weight);
  check(parts.length > 1 && sizes.every(n => n <= 280), `${label}: every part fits in 280`, sizes);
  const labels = parts.map(p => p.match(LABEL)?.slice(1).map(Number));
  check(labels.every((l, i) => l && l[0] === i + 1 && l[1] === parts.length), `${label}: parts are labelled (1/${parts.length}) to (${parts.length}/${parts.length})`, labels);
  check(joined ? strip(parts, header).join('') === text : words(strip(parts, header).join(' ')) === words(text.normalize('NFC')), `${label}: nothing is lost, repeated or reordered`, {parts});
  if (header) check(parts[0].startsWith(header + '\n') && parts.slice(1).every(p => !p.includes(header)), `${label}: the chapter and hashtag head part 1 only`, parts.map(p => p.slice(0, 40)));
}

// X's counting (twitter-text, config v3).
check(X.weight('hello world') === 11, 'plain letters count 1 each', X.weight('hello world'));
check(X.weight('“Hi” — ‘ok’') === 11, 'curly quotes and dashes count 1', X.weight('“Hi” — ‘ok’'));
check(X.weight('…') === 2, 'an ellipsis character counts 2, as on X', X.weight('…'));
check(X.weight('日本語') === 6, 'Chinese, Japanese and Korean characters count 2', X.weight('日本語'));
check(X.weight('😀') === 2 && X.weight('👨‍👩‍👧') === 2 && X.weight('🇬🇧') === 2 && X.weight('1️⃣') === 2 && X.weight('👍🏽') === 2,
  'an emoji counts 2 however many code points make it', ['😀', '👨‍👩‍👧', '🇬🇧', '1️⃣', '👍🏽'].map(X.weight));
check(X.weight('é') === 1, 'text is counted after joining accents (NFC), as X does', X.weight('é'));
check(X.weight('see https://example.com/a/very/long/path/that/goes/on ok') === 4 + 23 + 3, 'a link counts 23 whatever its length', X.weight('see https://example.com/a/very/long/path/that/goes/on ok'));
check(X.weight('pensieve.app') === 23 && X.weight('www.x.com') === 23, 'a bare web address counts as a link too', [X.weight('pensieve.app'), X.weight('www.x.com')]);
check(X.weight('3.14 and e.g. and U.S.A') === 23, 'numbers and abbreviations are not taken for links', X.weight('3.14 and e.g. and U.S.A'));

// One post.
const header = X.header(2, '#ChamberOfSecrets');
check(header === 'Ch 2 · #ChamberOfSecrets' && X.header(null, '#Tag') === '#Tag' && X.header(4, '') === 'Ch 4' && X.header(null, '') === '',
  'the header reads "Ch 2 · #Hashtag", or whichever half there is', [header, X.header(null, '#Tag'), X.header(4, ''), X.header(null, '')]);
const short = X.split('Oh no, Dobby.', header);
check(short.length === 1 && short[0] === 'Ch 2 · #ChamberOfSecrets\nOh no, Dobby.', 'a short reaction is one post with no label, the header on its own line', short);
check(X.split('   \n\n ', header).length === 0 && X.split('', '').length === 0, 'an empty reaction makes no posts', X.split('   ', header));
const exact = 'a'.repeat(280 - X.weight(header) - 1);
check(X.split(exact, header).length === 1 && X.weight(X.split(exact, header)[0]) === 280, 'exactly 280 is still one post', X.weight(header + '\n' + exact));
check(X.split(exact + 'b', header).length === 2, 'one character more makes two', X.split(exact + 'b', header).length);
check(X.split('One.\r\n\r\n\r\n\r\nTwo.  \nThree.', '')[0] === 'One.\n\nTwo.\nThree.', 'line endings and runs of blank lines are tidied', X.split('One.\r\n\r\n\r\n\r\nTwo.  \nThree.', ''));

// Splitting.
const prose = ('Harry managed not to shout out, but it was a close thing. The little creature on the bed had large, bat-like ears and bulging green eyes the size of tennis balls. ').repeat(5);
const p1 = X.split(prose, header);
sound(p1, prose, header, 'ordinary prose');
check(p1.slice(0, -1).every(p => /[.!?]$/.test(p.replace(LABEL, ''))), 'prose splits at the ends of sentences', p1.map(p => p.replace(LABEL, '').slice(-20)));

const paragraphs = 'First thought about the scene, written as a longer paragraph that keeps going for a while so it takes up a good share of the post. It has two sentences here.\n\nSecond paragraph starts here and carries on with its own idea. It also runs long enough to need another post, with more words and more words and more words to fill it up properly.';
const p2 = X.split(paragraphs, '');
sound(p2, paragraphs, '', 'two paragraphs');
check(p2[0].replace(LABEL, '').endsWith('It has two sentences here.'), 'a paragraph break is preferred over a later sentence end', p2);

const clauses = ('this goes on and on without a full stop, and it keeps adding clauses, one after another, ' + 'so that the only places to break are commas and spaces ').repeat(4);
const p3 = X.split(clauses, '');
sound(p3, clauses, '', 'no full stops');
check(p3.slice(0, -1).every(p => /,$/.test(p.replace(LABEL, ''))), 'without sentence ends it breaks after a comma', p3.map(p => p.replace(LABEL, '').slice(-15)));

const spaces = 'word '.repeat(150);
const p4 = X.split(spaces, '');
sound(p4, spaces, '', 'only spaces');
check(p4.every(p => !/\S$/.test(p.replace(LABEL, '').slice(0, -1)) || /word$/.test(p.replace(LABEL, ''))), 'without punctuation it breaks between words, never inside one', p4.map(p => p.replace(LABEL, '').slice(-8)));

check(X._breakRank('He said Mr. Dursley was late.', 11) < X._breakRank('He said Mr. Dursley was late. Then', 29) &&
  X._breakRank('Then J. K. arrived.', 7) < 4 && X._breakRank('It was late. Then', 12) === 4,
  'a full stop after "Mr." or an initial does not count as a sentence end', [X._breakRank('He said Mr. Dursley', 11), X._breakRank('Then J. K. arrived.', 7)]);
check(X._breakRank('“Stop!” he said', 7) === 4 && X._breakRank('So—then', 3) === 2,
  'a sentence ends after its closing quote; a dash is a clause break', [X._breakRank('“Stop!” he said', 7), X._breakRank('So—then', 3)]);

const many = ('Short sentence number one goes here. ').repeat(90);
const p5 = X.split(many, header);
sound(p5, many, header, 'a long reaction');
check(p5.length >= 10 && p5.every(p => X.weight(p) <= 280) && p5[0].endsWith(`(1/${p5.length})`) && /\(\d+\/\d\d\)$/.test(p5[0]),
  'with ten or more parts the labels gain a digit and every part still fits', {n: p5.length, sizes: p5.map(X.weight)});

const unbroken = 'a'.repeat(700);
const p6 = X.split(unbroken, '');
sound(p6, unbroken, '', 'one enormous word', true);
check(p6.map(p => p.replace(LABEL, '')).join('') === unbroken, 'a word longer than a post is cut where the room ends', p6.map(p => p.length));

const linked = 'x '.repeat(124) + 'see https://example.com/a/link/that/is/long/' + ' and more text after it'.repeat(6);
const p7 = X.split(linked, '');
sound(p7, linked, '', 'a link near the cut');
check(p7.filter(p => p.includes('https://example.com/a/link/that/is/long/')).length === 1, 'a link is never cut in two', p7);

const emoji = 'so good 😭👨‍👩‍👧 '.repeat(40);
const p8 = X.split(emoji, '');
sound(p8, emoji, '', 'emoji');
check(p8.every(p => !/‍$/.test(p.replace(LABEL, '')) && !/^‍/.test(p)), 'an emoji is never cut in two', p8.map(p => p.slice(-6)));

const cjk = '日本語の文章です。'.repeat(40);
const p9 = X.split(cjk, '');
sound(p9, cjk, '', 'Japanese', true);
check(p9.slice(0, -1).every(p => p.replace(LABEL, '').endsWith('。')), 'Japanese breaks after its full stop, with no spaces needed', p9.map(p => p.replace(LABEL, '').slice(-3)));

// Hashtags and chapters.
const tags = [X.suggestTag('Harry Potter and the Chamber of Secrets'), X.suggestTag('The Hobbit'), X.suggestTag('Sapiens: A Brief History of Humankind'), X.suggestTag('The Lion, the Witch and the Wardrobe'), X.suggestTag('')];
check(tags[0] === '#ChamberOfSecrets' && tags[1] === '#TheHobbit' && tags[2] === '#Sapiens' && tags[3] === '#TheLionTheWitchAndTheWardrobe' && tags[4] === '',
  'a hashtag is suggested from the title: the main title before a subtitle, the book after a series name', tags);
const cleaned = [X.cleanTag(' chamber of secrets '), X.cleanTag('#Dobby_Lives!'), X.cleanTag('2026'), X.cleanTag('###'), X.cleanTag('Poudlard')];
check(cleaned[0] === '#ChamberOfSecrets' && cleaned[1] === '#Dobby_Lives' && cleaned[2] === '' && cleaned[3] === '' && cleaned[4] === '#Poudlard',
  'a typed hashtag is made into one X accepts: words joined, punctuation dropped, not digits alone', cleaned);
const chapters = [X.chapterNumber('Chapter 1 The Worst Birthday Not for the first time'), X.chapterNumber('CHAPTER FOUR At Flourish'),
  X.chapterNumber('Chapter Twenty-One'), X.chapterNumber('Chapter IV: Rain'), X.chapterNumber('1914 was a hard year'),
  X.chapterNumber('4. The Burrow', true), X.chapterNumber('The Burrow', true)];
check(JSON.stringify(chapters) === JSON.stringify([1, 4, 21, 4, null, 4, null]),
  'the chapter number comes from "Chapter 1", "CHAPTER FOUR", "Twenty-One" or "IV"; a year opening a chapter is not one', chapters);

fs.writeFileSync(path.join(out, 'x-post-results.json'), JSON.stringify({passed, failed, results}, null, 2));
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
