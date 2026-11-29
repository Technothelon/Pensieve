/* Reactions on X: counting the way X counts, and splitting a long reaction
 * into "(1/3)" posts. No network, no state: the reader's composer previews
 * with it, and posting later sends exactly the parts it returns. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.XPost = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LIMIT = 280;
  const LINK_WEIGHT = 23;
  // X's counting (twitter-text, config v3): code points in these ranges
  // count 1, every other one 2; an emoji, however many code points make it,
  // counts 2; a link counts 23 whatever its length.
  const LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
  const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
  // Generous on purpose: anything X might take for a link is counted as one.
  // Counting a word like "Mr.Dursley" as 23 only splits a little early;
  // counting a real link short would make X refuse the post.
  const LINK = /(?:https?:\/\/|www\.)\S+|\b[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)*\.\p{L}{2,24}\b(?:\/\S*)?/gu;
  const segmenter = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, {granularity: "grapheme"}) : null;
  const graphemes = s => segmenter ? Array.from(segmenter.segment(s), g => g.segment) : Array.from(s);
  const light = cp => LIGHT.some(([a, b]) => cp >= a && cp <= b);
  function graphemeWeight(g) {
    if (EMOJI.test(g)) return 2;
    let n = 0;
    for (const ch of g) n += light(ch.codePointAt(0)) ? 1 : 2;
    return n;
  }

  const tidy = s => String(s || "").normalize("NFC").replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  /* The text as units that are never cut: each grapheme, and each link whole.
   * {from, to} are string offsets; w is the unit's weight. */
  function units(s) {
    const out = [];
    let at = 0;
    const plain = (from, to) => {
      let i = from;
      for (const g of graphemes(s.slice(from, to))) { out.push({from: i, to: i + g.length, w: graphemeWeight(g)}); i += g.length; }
    };
    for (const m of s.matchAll(LINK)) {
      plain(at, m.index);
      out.push({from: m.index, to: m.index + m[0].length, w: LINK_WEIGHT, link: true});
      at = m.index + m[0].length;
    }
    plain(at, s.length);
    return out;
  }
  function weight(text) {
    return units(String(text || "").normalize("NFC")).reduce((n, u) => n + u.w, 0);
  }

  /* Where a part may end, best first: a paragraph, a sentence (not after
   * "Mr." or an initial), a line, a clause, then any space. Only nearby
   * text is looked at, so a long reaction previews quickly. */
  const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "dr", "st", "prof", "mt", "jr", "sr", "vs", "e.g", "i.e"]);
  function breakRank(s, at) {
    const before = s.slice(Math.max(0, at - 24), at), after = s.slice(at, at + 24);
    const dash = /[—–]$/.test(before);
    if (/[。！？]["”’」』)\]]*$/.test(before)) return 4;   // no spaces in Chinese or Japanese
    if (/[、，；：]$/.test(before)) return 2;
    if (!/^\s/.test(after) && !dash) return 0;
    if (/\n\s*\n/.test((before.match(/\s*$/)[0]) + after.match(/^\s*/)[0])) return 5;
    if (/[.!?…]["”’»)\]]*$/.test(before)) {
      const word = before.replace(/["”’»)\]]+$/, "").match(/([\p{L}.]+)\.$/u)?.[1] || "";
      if (!ABBREVIATIONS.has(word.toLowerCase()) && !/^\p{Lu}$/u.test(word)) return 4;
    }
    if (/^[ \t]*\n/.test(after)) return 3;
    if (/[,;:]["”’»)\]]*$/.test(before) || dash) return 2;
    return /^\s/.test(after) ? 1 : 0;
  }

  /* Parts of `body` (tidied) with `head` above the first one, each fitting
   * LIMIT once `reserve` (the widest label) is added. */
  function cut(body, head, reserve) {
    const all = units(body);
    const parts = [];
    let start = 0, first = true;
    while (start < all.length) {
      const room = LIMIT - reserve - (first ? weight(head) : 0);
      let end = start, used = 0;
      while (end < all.length && used + all[end].w <= room) used += all[end++].w;
      if (end >= all.length) { parts.push(body.slice(all[start].from).trim()); break; }
      // Best break in the room, as long as it fills at least half of it.
      let best = -1, bestRank = 0, filled = 0;
      for (let i = start; i < end; i++) {
        filled += all[i].w;
        const rank = breakRank(body, all[i].to);
        if (!rank) continue;
        const r = filled * 2 >= used ? rank + 10 : rank;
        if (r >= bestRank) { bestRank = r; best = i + 1; }
      }
      const stop = best > start ? best : end;            // no space at all: cut where the room ends
      parts.push(body.slice(all[start].from, all[stop - 1].to).trim());
      start = stop;
      while (start < all.length && /^\s+$/.test(body.slice(all[start].from, all[start].to))) start++;
      first = false;
    }
    return parts.filter(Boolean);
  }

  /* A reaction as X posts. `header` (chapter and hashtag) heads the first
   * one. One post needs no label; longer ones end " (1/3)", " (2/3)"… */
  function split(text, header) {
    const body = tidy(text);
    if (!body) return [];
    const head = header ? String(header).trim() + "\n" : "";
    if (weight(head + body) <= LIMIT) return [head + body];
    let digits = 1, parts = [];
    for (let round = 0; round < 6; round++) {
      const widest = "9".repeat(digits);
      parts = cut(body, head, weight(` (${widest}/${widest})`));
      if (String(parts.length).length <= digits) break;
      digits = String(parts.length).length;
    }
    return parts.map((p, i) => (i === 0 ? head : "") + p + ` (${i + 1}/${parts.length})`);
  }

  /* "Ch 4 · #ChamberOfSecrets", or whichever half there is. */
  function header(chapter, tag) {
    return [chapter ? `Ch ${chapter}` : "", tag || ""].filter(Boolean).join(" · ");
  }

  /* What X takes as a hashtag: letters, digits and "_", not digits alone. */
  const camel = s => s.split(/\s+/).map(w => w.replace(/[^\p{L}\p{M}\p{N}_]/gu, "")).filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1)).join("");
  /* Typed with spaces ("chamber of secrets"), it is joined the way
   * hashtags are written: #ChamberOfSecrets. */
  function cleanTag(input) {
    const raw = String(input || "").normalize("NFC").replace(/^[#＃\s]+/, "").trim();
    const tag = (/\s/.test(raw) ? camel(raw) : raw.replace(/[^\p{L}\p{M}\p{N}_]/gu, "")).slice(0, 60);
    return tag && !/^\d+$/.test(tag) ? "#" + tag : "";
  }
  /* A first suggestion from the title; the reader edits it once per book.
   * "Harry Potter and the Chamber of Secrets" gives #ChamberOfSecrets. */
  function suggestTag(title) {
    const t = String(title || "").normalize("NFC").trim();
    if (!t) return "";
    const whole = camel(t);
    if (whole.length <= 24) return cleanTag(whole);
    // "Sapiens: A Brief History…" is #Sapiens; a series title "Harry Potter
    // and the Chamber of Secrets" is #ChamberOfSecrets.
    const parts = [t.match(/^(.+?)\s*(?::|\s[-–—]\s)/)?.[1], t.match(/\s+and\s+the\s+(\S+\s+\S.*)$/i)?.[1]];
    for (const part of parts.map(p => p && camel(p))) if (part && part.length >= 4 && part.length <= 24) return cleanTag(part);
    return cleanTag(whole);
  }

  const WORDS = {zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
  function roman(s) {
    const v = {i: 1, v: 5, x: 10, l: 50, c: 100};
    let n = 0;
    for (let i = 0; i < s.length; i++) { const a = v[s[i]], b = v[s[i + 1]] || 0; n += a < b ? -a : a; }
    return n;
  }
  /* The chapter number a chapter's opening words give: "Chapter 4",
   * "CHAPTER FOUR", "Chapter Twenty-One", "Chapter IV". A contents title
   * (isTitle) may also lead with it: "4. The Burrow". */
  function chapterNumber(text, isTitle) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    let m = s.match(/\bchapter\s+(\d{1,4})\b/i);
    if (m) return Number(m[1]);
    m = s.match(/\bchapter\s+([a-z]+)(?:[\s-]+([a-z]+))?/i);
    if (m) {
      const a = WORDS[m[1].toLowerCase()], b = m[2] && WORDS[m[2].toLowerCase()];
      if (a !== undefined) return a >= 20 && b !== undefined && b > 0 && b < 10 ? a + b : a || null;
      if (/^[ivxlc]+$/i.test(m[1])) return roman(m[1].toLowerCase()) || null;
    }
    m = isTitle && s.match(/^(\d{1,4})(?:[.:)]|\s)/);
    return m ? Number(m[1]) : null;
  }

  return {LIMIT, weight, split, header, cleanTag, suggestTag, chapterNumber, _breakRank: breakRank};
});
