/* Quote cards: the picture that goes with the first post of a reaction on X.
 * A card shows the passage, then the book's title and chapter, in one of
 * Pensieve's own designs: a palette, an ornament, a layout and a type.
 * Which ones is a "brief", a small object with a fixed format:
 *   {v: 1, mood, palette, ornament, layout, type, seed, why: [words],
 *    quiet?: "emotional" | "prose", accent?: word}
 * The brief comes from rules: the passage's words and punctuation, the
 * reader's note (its words count double), the passage's length and the
 * offline dictionary (a word's base form and its meanings). A passage needs
 * two words of one mood for a scene of its own; otherwise, or when the note
 * only praises the passage ("beautiful", "chills", "the prose"), the card is
 * a quiet one, where the words carry it. `accent` is the one word drawn in
 * the accent colour: a word the note quotes from the passage, else the one
 * passage word that carries the mood. In the reader every card of a book
 * has the book's own colours (`palette: "book"`): paper, ink and paints
 * taken from its cover (coverColours), or, for a book without one, from the
 * typeset cover Home draws for its title (typesetColours). Shuffle never
 * changes them. The caption ends with Pensieve's swirl, in the caption's
 * colour. Everything is drawn here on a canvas, with the reader's own fonts
 * (fonts/): no network, no pictures but the swirl, no state. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.QuoteCard = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- the set ---------- */
  const PALETTES = {
    parchment: {bg: "#f6efe0", bg2: "#ecdfc2", ink: "#2f2618", muted: "#7a6a50", accent: "#a8763e", accent2: "#c99a5b"},
    midnight: {bg: "#1b2140", bg2: "#2e2b5c", ink: "#f4ead2", muted: "#b9b3d6", accent: "#e8c26a", accent2: "#9fb0ff"},
    fern: {bg: "#edf3e4", bg2: "#d5e5c4", ink: "#22341d", muted: "#5d7350", accent: "#5f8f4e", accent2: "#a9bf5e"},
    tide: {bg: "#e4f2f3", bg2: "#c6e2e6", ink: "#10323a", muted: "#4f7379", accent: "#2f8796", accent2: "#7fbfc9"},
    ember: {bg: "#fcebd8", bg2: "#f6cca3", ink: "#48200f", muted: "#8a5236", accent: "#d75a26", accent2: "#eea13c"},
    rose: {bg: "#fcebee", bg2: "#f5cbd4", ink: "#4a1c2a", muted: "#8d5466", accent: "#cf5c78", accent2: "#ee9db0"},
    amethyst: {bg: "#261a3b", bg2: "#40295e", ink: "#f3e9ff", muted: "#c3b2de", accent: "#d4b0ff", accent2: "#ffd98a"},
    ash: {bg: "#17171a", bg2: "#2a252c", ink: "#ece6da", muted: "#a59f95", accent: "#b8433f", accent2: "#77716b"},
    sunny: {bg: "#fff6cc", bg2: "#ffe08a", ink: "#3b2d00", muted: "#806a2a", accent: "#ef8f0a", accent2: "#e8507a"},
    dusk: {bg: "#e8e8f1", bg2: "#cfd0e4", ink: "#2a2a42", muted: "#66668a", accent: "#6f70a6", accent2: "#a3a4cf"},
    inkblue: {bg: "#eef1f9", bg2: "#d6ddf0", ink: "#1c2340", muted: "#59618a", accent: "#4a5fb8", accent2: "#e0a84a"},
  };
  const TYPES = {
    storybook: {text: ["QC PT Serif", "italic", 400, "Georgia, serif"], caption: ["QC Lato", "normal", 700, "sans-serif"], caps: true},
    classic: {text: ["QC Domine", "normal", 400, "Georgia, serif"], caption: ["QC PT Serif", "italic", 400, "Georgia, serif"], caps: false},
    slab: {text: ["QC Arbutus", "normal", 400, "Georgia, serif"], caption: ["QC Lato", "normal", 700, "sans-serif"], caps: true},
  };
  const FONTS = [["QC PT Serif", "PT_Serif-Italic.ttf", {style: "italic"}], ["QC PT Serif", "PT_Serif-Regular.ttf", {}],
    ["QC Domine", "Domine-Regular.ttf", {}], ["QC Arbutus", "ArbutusSlab-Regular.ttf", {}], ["QC Lato", "Lato-Bold.ttf", {weight: "700"}]];
  const LAYOUTS = ["centered", "framed", "scatter", "band"];
  // Each mood: its palettes, ornaments, layouts and type, best first, and
  // the words that call for it (base forms; "spiders" finds "spider").
  const MOODS = {
    classic: {name: "Classic", palettes: ["parchment", "dusk"], ornaments: ["flourish", "constellation"], layouts: ["framed", "centered"], types: ["classic", "storybook"],
      words: "book read reader word page story letter write wrote written ink library tale pen quill paper poem poetry verse scroll author"},
    night: {name: "Night", palettes: ["midnight", "amethyst"], ornaments: ["moon", "sparkles", "constellation"], layouts: ["scatter", "centered"], types: ["storybook", "classic"],
      words: "night moon star dark darkness sky dream sleep asleep owl midnight shadow evening dusk twilight lantern nocturnal moonlight starlight bedtime"},
    forest: {name: "Green", palettes: ["fern", "parchment"], ornaments: ["leaves", "flowers"], layouts: ["band", "framed"], types: ["storybook", "slab"],
      words: "tree leaf forest wood woods garden flower grass spring moss root branch bloom petal meadow earth green oak willow vine fern blossom bud orchard hedge seed"},
    sea: {name: "Sea", palettes: ["tide", "dusk"], ornaments: ["waves", "raindrops"], layouts: ["band", "centered"], types: ["classic", "storybook"],
      words: "sea water rain river wave ocean lake storm shore tide sail ship boat island swim salt drown flood stream current harbour harbor beach pool"},
    fire: {name: "Warm", palettes: ["ember", "sunny"], ornaments: ["sun", "embers"], layouts: ["scatter", "framed"], types: ["slab", "storybook"],
      words: "fire flame burn sun sunlight heat candle gold golden warm blaze ember smoke spark torch glow hearth summer hot"},
    love: {name: "Love", palettes: ["rose", "parchment"], ornaments: ["hearts", "flowers"], layouts: ["scatter", "framed"], types: ["storybook", "classic"],
      words: "love heart kiss dear darling beloved tender sweet sweetheart embrace adore romance romantic marry wedding lover desire passion fond hug soul"},
    magic: {name: "Magic", palettes: ["amethyst", "midnight"], ornaments: ["sparkles", "constellation", "moon"], layouts: ["scatter", "centered"], types: ["storybook", "slab"],
      words: "magic magical spell wand wizard witch potion charm enchant enchanted fairy curse cauldron sorcerer broomstick dragon unicorn wizardry witchcraft hex prophecy whimsical"},
    fear: {name: "Dread", palettes: ["ash", "midnight"], ornaments: ["cobweb", "raindrops"], layouts: ["framed", "band"], types: ["slab", "classic"],
      words: "fear afraid scream blood dead death die spider terror horror creep creepy monster shiver tremble dread ghost grave kill murder poison panic nightmare scared terrified petrified horrible evil arachnid fang scary spooky eerie haunting haunted sinister ominous chilling terrifying frightening"},
    joy: {name: "Joy", palettes: ["sunny", "rose"], ornaments: ["confetti", "sparkles", "flowers"], layouts: ["scatter", "centered"], types: ["slab", "storybook"],
      words: "laugh laughter smile joy happy delight giggle grin fun glad cheer hooray merry celebrate party dance sing play wonderful brilliant joke funny hilarious lol haha lmao"},
    sorrow: {name: "Blue", palettes: ["dusk", "tide"], ornaments: ["raindrops", "leaves"], layouts: ["centered", "band"], types: ["classic", "storybook"],
      words: "sad sadness grief cry tear sorrow lonely alone lost miss mourn weep sob broken ache regret goodbye farewell funeral empty gone tragic melancholy bittersweet"},
    wonder: {name: "Wonder", palettes: ["inkblue", "parchment"], ornaments: ["constellation", "flourish", "sparkles"], layouts: ["centered", "framed"], types: ["classic", "storybook"],
      words: "think thought wonder why perhaps mind idea question truth mystery secret curious strange imagine puzzle riddle clue know understand meaning believe suppose maybe mysterious"},
  };
  const MOOD_ORDER = Object.keys(MOODS);
  // A tie goes to the stronger feeling: "glow… wand… spiders" reads as Dread.
  const PRIORITY = ["fear", "magic", "love", "sorrow", "joy", "night", "sea", "forest", "fire", "wonder", "classic"];
  const LEXICON = new Map();
  for (const mood of MOOD_ORDER) for (const w of MOODS[mood].words.split(" ")) if (!LEXICON.has(w)) LEXICON.set(w, mood);
  const ORNAMENT_NAMES = ["sparkles", "moon", "leaves", "flowers", "hearts", "waves", "raindrops", "sun", "embers", "cobweb", "confetti", "flourish", "constellation", "bloom"];
  // Quiet cards: "just beautiful", for the feeling or for the words.
  const QUIET = {
    emotional: {palettes: ["parchment", "rose", "dusk"], types: ["storybook", "classic"]},
    prose: {palettes: ["parchment", "inkblue", "dusk"], types: ["classic", "storybook"]},
  };
  const QUIET_LAYOUTS = ["centered", "scatter"];
  const FEELINGS = ["love", "sorrow", "joy", "fear"];
  // Words a note uses about the passage rather than for a mood.
  const PRAISE = new Set(("beautiful beautifully beauty gorgeous lovely stunning exquisite sublime perfect perfection magnificent breathtaking " +
    "divine wow woah whoa amazing incredible brilliant wonderful favourite favorite gem masterpiece yes omg").split(" "));
  const PROSE = new Set(("prose line sentence writing wording phrasing phrase word wordplay imagery description metaphor simile poetic lyrical " +
    "craft style rhythm cadence writer chapter passage paragraph").split(" "));
  const FEEL = new Set(("chills goosebumps tears teary cry cried crying sob sobbing weep weeping heart heartbreaking heartbroken ache aching " +
    "hurts hurt oof moving moved touching emotional feel feels felt gutted devastating devastated wrecked").split(" "));
  const FEEL_EMOJI = /[\u2764\u2665\u{1F494}\u{1F62D}\u{1F979}\u{1F972}\u{1F622}\u{1F97A}\u{1FAF6}]/u;
  const LOVE_THIS = /\b(?:love|loved|loving|adore|adored)\s+(?:this|it|that|these|how|the)\b/gi;
  const QUOTED = /(^|[\s(\[\u2014\u2013-])[\u201c"\u2018'\u00ab]([A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f'\u2019]{0,39})[\u201d"\u2019'\u00bb](?=$|[\s.,;:!?)\]\u2014\u2013-])/g;

  /* ---------- small helpers ---------- */
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function random(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (list, rnd) => list[Math.floor(rnd() * list.length) % list.length];
  // The passage as the card shows it: single spaces, paragraphs kept apart,
  // no soft hyphens (a word the book hyphenates is one word).
  function tidy(text) {
    return String(text || "").replace(/\u00ad/g, "").replace(/\r\n?/g, "\n").split(/\n\s*\n|\n/).map(p => p.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  }

  /* ---------- the rules brain ---------- */
  const STOP = new Set(("about above after again against along also among another around because been before being below between both could " +
    "didn't does doing down during each every from further had hadn't have having here herself himself however into itself just " +
    "might more most much must myself never nothing once only other ought over quite rather really said says same seemed should since " +
    "some something still such than that their them themselves then there these they thing things this those though through together " +
    "too toward towards under until upon very wasn't were what whatever when where whether which while whom whose will with within without " +
    "would your yours yourself").split(" "));
  const bare = w => w.replace(/'s$/, "").replace(/'/g, "");
  function words(text) {
    return (String(text || "").toLowerCase().replace(/\u00ad/g, "").replace(/[’‘]/g, "'").match(/[a-zß-ɏ]+(?:'[a-z]+)?/g) || []).map(bare);
  }
  const inSet = (w, set) => forms(w).some(f => set.has(f));
  // Base forms to try: "spiders" spider, "trembling" tremble, "darker" dark.
  function forms(w) {
    const out = [w], add = x => { if (x.length >= 3 && !out.includes(x)) out.push(x); };
    const undouble = x => { if (/([b-df-hj-np-tv-z])\1$/.test(x)) add(x.slice(0, -1)); };
    if (/ies$|ied$/.test(w)) add(w.slice(0, -3) + "y");
    if (/[sxz]es$|ches$|shes$/.test(w)) add(w.slice(0, -2));
    if (/[^s]s$/.test(w)) add(w.slice(0, -1));
    if (/ed$/.test(w)) { add(w.slice(0, -2)); add(w.slice(0, -1)); undouble(w.slice(0, -2)); }
    if (/ing$/.test(w)) { add(w.slice(0, -3)); add(w.slice(0, -3) + "e"); undouble(w.slice(0, -3)); }
    if (/ly$/.test(w)) add(w.slice(0, -2));
    if (/est$/.test(w)) { add(w.slice(0, -3)); undouble(w.slice(0, -3)); }
    if (/er$/.test(w)) { add(w.slice(0, -2)); undouble(w.slice(0, -2)); }
    return out;
  }
  const moodOf = w => { for (const f of forms(w)) if (LEXICON.has(f)) return LEXICON.get(f); return null; };
  /* Scores each mood for a passage: a listed word counts 1 (twice at most),
   * the dictionary's base form of a word counts 1, a listed word in its
   * meanings counts ½; "!" leans to Joy, "?" to Wonder, "…" to Blue and
   * Wonder. `define` is the offline dictionary (BookshelfNative.define,
   * parsed), or nothing. At most 6 words are looked up, the longest first
   * (`opts.limit`, and `opts.budget`, shared with the note). */
  function score(text, define, opts = {}) {
    const scores = Object.fromEntries(MOOD_ORDER.map(m => [m, 0])), why = Object.fromEntries(MOOD_ORDER.map(m => [m, []]));
    const seen = new Map(), unknown = [];
    const credit = (mood, amount, word) => { scores[mood] += amount; if (!why[mood].includes(word)) why[mood].push(word); };
    for (const w of words(text)) {
      const mood = moodOf(w);
      if (mood) { const n = (seen.get(w) || 0) + 1; seen.set(w, n); if (n <= 2) credit(mood, 1, w); }
      else if (w.length >= 5 && !STOP.has(w) && !unknown.includes(w)) unknown.push(w);
    }
    if (typeof define === "function") {
      const budget = opts.budget || {left: 6}, limit = Math.max(0, Math.min(opts.limit ?? 6, budget.left));
      const asked = unknown.sort((a, b) => b.length - a.length).slice(0, limit);
      budget.left -= asked.length;
      for (const w of asked) {
        let found = null; try { found = define(w); } catch (_) { found = null; }
        if (!found || !Array.isArray(found.entries)) continue;
        const groups = [found, ...(Array.isArray(found.forms) ? found.forms : [])];
        const base = groups.slice(1).map(g => moodOf(String(g.entries?.[0]?.w || g.word || "").toLowerCase())).find(Boolean);
        if (base) { credit(base, 1, w); continue; }
        const meant = new Set();
        for (const g of groups) for (const e of (g.entries || []).slice(0, 2)) for (const s of (e.s || []).slice(0, 2))
          for (const m of words(s)) { const mood = moodOf(m); if (mood) meant.add(mood); }
        for (const mood of meant) credit(mood, 0.5, w);
      }
    }
    if (opts.punctuation !== false) {
      const count = re => (String(text || "").match(re) || []).length;
      scores.joy += Math.min(1.5, count(/!/g) * 0.5);
      scores.wonder += Math.min(1.5, count(/\?/g) * 0.75);
      const trailing = count(/…|\.\.\./g);
      scores.sorrow += Math.min(0.5, trailing * 0.25); scores.wonder += Math.min(0.5, trailing * 0.25);
    }
    let best = "classic";
    for (const m of PRIORITY) if (scores[m] > scores[best] || (scores[m] === scores[best] && best === "classic")) best = m;
    if (scores[best] < 1 || !why[best].length) best = "classic";   // punctuation alone doesn't set the mood
    return {mood: best, scores, why: why[best].slice(0, 3), whys: why};
  }
  /* The reader's note: what it says about the passage. Words of praise
   * ("beautiful", "love this"), of feeling ("chills", "cried", 😭) and about
   * the writing ("the prose", "this line", "the author") are signals of their
   * own; the rest is scored for moods, without punctuation, with up to 3
   * dictionary lookups. A word the note quotes is the passage's, not the
   * note's: it may become the accent. */
  function readNote(note, define, budget) {
    const text = tidy(note);
    const quoted = [], said = {praise: false, feel: FEEL_EMOJI.test(text), prose: false};
    let body = text.replace(QUOTED, (all, lead, word) => { quoted.push(bare(word.toLowerCase().replace(/[’‘]/g, "'"))); return lead + " "; });
    body = body.replace(LOVE_THIS, () => { said.praise = true; return " "; });
    const kept = [];
    for (const w of words(body)) {
      if (inSet(w, PROSE) || moodOf(w) === "classic") said.prose = true;   // "the book", "the author": about the writing
      else if (inSet(w, FEEL)) said.feel = true;
      else if (inSet(w, PRAISE)) said.praise = true;
      else kept.push(w);
    }
    const s = kept.length ? score(kept.join(" "), define, {budget, limit: 3, punctuation: false})
      : {scores: Object.fromEntries(MOOD_ORDER.map(m => [m, 0])), whys: Object.fromEntries(MOOD_ORDER.map(m => [m, []]))};
    return {...said, quoted, scores: s.scores, whys: s.whys, empty: !text};
  }
  /* What the card is about: a scene (one mood) or a quiet card. The note
   * comes first: if it names a mood, the card follows it (with two, the
   * passage helps choose; the note's words count double). If it talks about the writing, the card is quiet, for the
   * words. Otherwise the passage needs two words of one mood for a scene;
   * one stray word ("glow") isn't enough, and the card is quiet: for the
   * feeling if the note shows one or the passage leans to love, sorrow, joy
   * or fear, else for the words. */
  function reading(passage, note, define) {
    const budget = {left: 6};
    const n = readNote(note, define, budget), p = score(passage, define, {budget});
    const total = Object.fromEntries(MOOD_ORDER.map(m => [m, p.scores[m] + 2 * n.scores[m]]));
    const whys = Object.fromEntries(MOOD_ORDER.map(m => [m, [...new Set([...n.whys[m], ...p.whys[m]])]]));
    const lean = FEELINGS.filter(m => p.whys[m].length).sort((a, b) => p.scores[b] - p.scores[a] || PRIORITY.indexOf(a) - PRIORITY.indexOf(b))[0] || null;
    const flavour = n.prose ? "prose" : n.feel || lean ? "emotional" : "prose";
    const base = {p, n, total, whys, lean, flavour, quoted: n.quoted};
    let noteMood = null;
    for (const m of PRIORITY) if (m !== "classic" && n.whys[m].length && n.scores[m] >= 0.5 && (!noteMood || n.scores[m] > n.scores[noteMood])) noteMood = m;
    if (noteMood) {
      let best = noteMood;
      for (const m of PRIORITY) if (m !== "classic" && n.whys[m].length && n.scores[m] >= 0.5 && total[m] > total[best]) best = m;
      return {...base, scene: best, why: whys[best].slice(0, 3)};
    }
    if (n.prose) return {...base, quiet: "prose"};
    if (p.scores[p.mood] >= 2 && p.why.length) return {...base, scene: p.mood, why: p.why};
    return {...base, quiet: flavour};
  }
  /* The one word in the accent colour: a word the note quotes from the
   * passage; else, in a passage of up to 40 words, the one passage word that
   * carries the card's mood (none if two or more do). A quiet card for the
   * words takes only a quoted word. */
  function keyWord(passage, r, mood, quiet) {
    const pw = words(passage);
    for (const q of r.quoted) if (pw.includes(q)) return q;
    if (pw.length > 40 || !mood || quiet === "prose") return null;
    const carriers = [...new Set(pw.filter(w => moodOf(w) === mood))];
    return carriers.length === 1 && carriers[0].length <= 40 ? carriers[0] : null;
  }
  /* The brief for a passage and the reader's note (`opts.note`). `shuffle`
   * 0 is the rules' own choice; each higher number is another design for the
   * same passage and note, the same every time, and never the same design
   * twice in a row. With `opts.book` every card has the book's colours. */
  function brief(text, opts = {}) {
    const passage = tidy(text), r = {...reading(passage, opts.note || "", opts.define), book: !!opts.book}, k = Math.max(0, Math.floor(opts.shuffle || 0));
    // A long passage has no room for ornaments scattered round it.
    const fit = (layout, quiet) => (passage.length > 320 && layout === "scatter" ? (quiet ? "centered" : "framed") : layout);
    const seed = hash(passage);
    const first = r.quiet ? quietCard(passage, r, r.quiet, 0, 0, QUIET_LAYOUTS[0], seed, fit)
      : sceneCard(passage, r, r.scene, MOODS[r.scene].palettes[0], MOODS[r.scene].ornaments[0], fit(MOODS[r.scene].layouts[0]), MOODS[r.scene].types[0], seed, r.why);
    if (!k) return first;
    let previous = first;
    for (let i = 1; i <= k; i++) previous = another(passage, r, previous, i, fit);
    return previous;
  }
  function sceneCard(passage, r, mood, palette, ornament, layout, type, seed, why) {
    const accent = keyWord(passage, r, mood, null);
    return {v: 1, mood, palette: r.book ? "book" : palette, ornament, layout, type, seed, why, ...(accent ? {accent} : {})};
  }
  function quietCard(passage, r, quiet, palette, type, layout, seed, fit) {
    const q = QUIET[quiet], mood = r.lean || "classic", accent = keyWord(passage, r, r.lean, quiet);
    const palettes = quiet === "emotional" && (r.lean === "love" || r.lean === "joy") ? ["rose", "parchment", "dusk"] : q.palettes;
    return {v: 1, mood, palette: r.book ? "book" : typeof palette === "number" ? palettes[palette] : palette, ornament: "bloom", layout: fit(layout, true),
      type: typeof type === "number" ? q.types[type] : type, seed, why: [], quiet, ...(accent ? {accent} : {})};
  }
  function another(passage, r, previous, i, fit) {
    const rnd = random(hash(passage) ^ Math.imul(i, 0x9e3779b9));
    const own = r.scene || null;
    const ranked = MOOD_ORDER.filter(m => m !== own && r.total[m] >= 1 && r.whys[m].length);
    for (let tries = 0; tries < 12; tries++) {
      const x = rnd();
      let next;
      if (own ? x >= 0.55 && x < 0.65 : x < 0.35) {
        const q = QUIET[r.flavour];
        next = quietCard(passage, r, r.flavour, pick(q.palettes, rnd), pick(q.types, rnd), pick(QUIET_LAYOUTS, rnd), Math.floor(rnd() * 4294967296), fit);
      } else {
        const moodName = own && x < 0.55 ? own : ranked.length && x < (own ? 0.9 : 0.8) ? pick(ranked, rnd) : pick(MOOD_ORDER, rnd);
        const mood = MOODS[moodName];
        next = sceneCard(passage, r, moodName, pick(mood.palettes, rnd), pick(mood.ornaments, rnd), fit(pick(LAYOUTS, rnd)), pick(mood.types, rnd),
          Math.floor(rnd() * 4294967296), moodName === own ? r.why : []);
      }
      // The book's colours stay; then the type is the third thing that can change.
      const changed = (r.book ? ["ornament", "layout", "type"] : ["palette", "ornament", "layout"]).filter(f => next[f] !== previous[f]).length;
      if (changed >= 2 || (changed === 1 && tries > 8)) return next;
    }
    return {...previous, seed: (previous.seed + 1) >>> 0};
  }
  // A brief of the fixed format, from the rules or (later) an LLM.
  function valid(b) {
    return !!b && typeof b === "object" && !Array.isArray(b) && b.v === 1 && Object.hasOwn(MOODS, b.mood) &&
      (Object.hasOwn(PALETTES, b.palette) || b.palette === "book") && ORNAMENT_NAMES.includes(b.ornament) && LAYOUTS.includes(b.layout) && Object.hasOwn(TYPES, b.type) &&
      Number.isSafeInteger(b.seed) && b.seed >= 0 && b.seed < 4294967296 &&
      (b.why === undefined || (Array.isArray(b.why) && b.why.length <= 5 && b.why.every(w => typeof w === "string" && w.length <= 40))) &&
      (b.quiet === undefined || Object.hasOwn(QUIET, b.quiet)) && (b.accent === undefined || (typeof b.accent === "string" && /^[a-zß-ɏ]{1,40}$/.test(b.accent)));
  }
  // What the editor says under the card: "From “moon”, “stars” · Night",
  // "Just beautiful · the feeling".
  function label(b, shuffled) {
    const name = b.quiet ? "Just beautiful" : MOODS[b.mood]?.name || "";
    if (shuffled) return `Shuffled · ${name}`;
    if (b.quiet) return `Just beautiful · ${b.quiet === "prose" ? "the words" : "the feeling"}`;
    return b.why?.length ? `From ${b.why.map(w => `“${w}”`).join(", ")} · ${name}` : name;
  }
  // The picture's description on X (at most 1000 characters): the passage.
  function alt(text) {
    const t = tidy(text).replace(/\n/g, " ");
    if (t.length <= 1000) return t;
    const cut = t.slice(0, 999), space = cut.lastIndexOf(" ");
    return (space > 800 ? cut.slice(0, space) : cut).trimEnd() + "…";
  }

  /* ---------- fonts ---------- */
  let fontsLoading = null;
  function ready(base = "fonts/") {
    if (fontsLoading) return fontsLoading;
    if (typeof FontFace === "undefined" || typeof document === "undefined" || !document.fonts) return (fontsLoading = Promise.resolve(false));
    fontsLoading = Promise.all(FONTS.map(([family, file, desc]) => {
      try {
        const face = new FontFace(family, `url("${base}${file}")`, desc);
        return face.load().then(f => { document.fonts.add(f); return true; }, () => false);
      } catch (_) { return Promise.resolve(false); }
    })).then(all => all.every(Boolean));
    return fontsLoading;
  }
  const font = (spec, size) => `${spec[1]} ${spec[2]} ${Math.round(size)}px "${spec[0]}", ${spec[3]}`;

  /* ---------- layout: the card's shape and where the words go ---------- */
  const SHAPES = [{name: "wide", w: 1200, h: 675, max: 80}, {name: "square", w: 1080, h: 1080, max: 72}, {name: "tall", w: 1080, h: 1350, max: 68}];
  const MIN_SIZE = 30;
  function frameOf(layout, W, H) {
    const side = Math.round(W * (layout === "framed" ? 0.13 : layout === "scatter" ? 0.12 : 0.1));
    const top = Math.round(H * (layout === "band" ? 0.19 : layout === "centered" ? 0.2 : 0.14));
    const bottom = Math.round(H * (layout === "band" ? 0.19 : 0.13));
    return {x: side, y: top, w: W - 2 * side, h: H - top - bottom};
  }
  function wrap(ctx, text, width) {
    const lines = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (let word of para.split(" ").filter(Boolean)) {
        const tryLine = line ? line + " " + word : word;
        if (ctx.measureText(tryLine).width <= width) { line = tryLine; continue; }
        if (line) lines.push(line);
        while (word.length > 1 && ctx.measureText(word).width > width) {   // a word longer than the line is cut where the room ends
          let n = word.length - 1;
          while (n > 1 && ctx.measureText(word.slice(0, n)).width > width) n--;
          lines.push(word.slice(0, n)); word = word.slice(n);
        }
        line = word;
      }
      if (line) lines.push(line);
    }
    return lines;
  }
  function captionText(card) {
    const title = String(card.title || "").replace(/\s+/g, " ").trim();
    const chapter = Number.isSafeInteger(card.chapter) && card.chapter > 0 ? `Chapter ${card.chapter}` : "";
    return {title, chapter};
  }
  function setCaption(ctx, type, size) {
    ctx.font = font(type.caption, size);
    if ("letterSpacing" in ctx) ctx.letterSpacing = type.caps ? `${(size * 0.14).toFixed(1)}px` : "0px";
  }
  // The caption on one line: "Title · Chapter 4", the title cut short if it must be.
  function fitCaption(ctx, type, card, width, size) {
    const {title, chapter} = captionText(card);
    const caps = s => (type.caps ? s.toLocaleUpperCase() : s);
    const join = t => caps([t, chapter].filter(Boolean).join(" · "));
    for (let s = size; s >= 18; s -= 2) {
      setCaption(ctx, type, s);
      if (ctx.measureText(join(title)).width <= width) return {text: join(title), size: s};
    }
    setCaption(ctx, type, 18);
    const parts = title.split(" ");
    while (parts.length > 1 && ctx.measureText(join(parts.join(" ") + "…")).width > width) parts.pop();
    let cut = parts.join(" ");
    while (cut.length > 1 && ctx.measureText(join(cut + "…")).width > width) cut = cut.slice(0, -1);
    return {text: title ? join(cut + (cut === title ? "" : "…")) : join(""), size: 18};
  }
  function layout(ctx, b, card) {
    const type = TYPES[b.type], passage = tidy(card.text);
    const attempt = (shape, size) => {
      const box = frameOf(b.layout, shape.w, shape.h);
      ctx.font = font(type.text, size);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      const lines = wrap(ctx, passage, box.w), lh = Math.round(size * 1.38);
      const capSize = Math.max(20, Math.min(28, Math.round(size * 0.44)));
      const caption = fitCaption(ctx, type, card, box.w - markOf(capSize).room, capSize);   // the swirl follows the caption
      const gap = Math.round(size * 0.95) + 4, capH = Math.round(caption.size * 1.4);   // room for the swirl, which stands a little below the letters
      const quote = b.layout === "centered" ? Math.round(size * 1.1) : 0;
      return {shape, box, size, lines, lh, caption, gap, capH, quote, height: quote + lines.length * lh + gap + capH};
    };
    for (const shape of SHAPES)
      for (let size = shape.max; size >= MIN_SIZE; size -= 2) { const a = attempt(shape, size); if (a.height <= a.box.h) return place(ctx, b, a, false); }
    // Too long for any card: the tall card at the smallest size, the passage cut short with "…".
    const a = attempt(SHAPES[2], MIN_SIZE);
    ctx.font = font(type.text, MIN_SIZE);
    const room = Math.max(1, Math.floor((a.box.h - a.quote - a.gap - a.capH) / a.lh));
    if (a.lines.length > room) {
      const lines = a.lines.slice(0, room);
      let last = lines[room - 1];
      while (last.length > 1 && ctx.measureText(last + "…").width > a.box.w) last = last.replace(/\s*\S+$/, "") || last.slice(0, -1);
      lines[room - 1] = last.replace(/[\s,;:.—-]+$/, "") + "…";
      a.lines = lines; a.height = a.quote + lines.length * a.lh + a.gap + a.capH;
    }
    return place(ctx, b, a, true);
  }
  // The swirl after the caption: nearly twice as tall as its letters, a little apart.
  function markOf(capSize) {
    const size = Math.round(capSize * 1.8), gap = Math.round(capSize * 0.55);
    return {size, gap, room: size + gap};
  }
  // Where each line goes: the words and caption centred as a block in the frame.
  function place(ctx, b, a, truncated) {
    const type = TYPES[b.type], left = b.layout === "scatter";
    ctx.font = font(type.text, a.size);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    const top = Math.round(a.box.y + (a.box.h - a.height) / 2) + a.quote;
    const widths = a.lines.map(l => ctx.measureText(l).width);
    const textW = Math.max(0, ...widths);
    const lines = a.lines.map((text, i) => ({text, w: widths[i], x: left ? a.box.x : a.box.x + (a.box.w - widths[i]) / 2, y: top + i * a.lh}));
    setCaption(ctx, type, a.caption.size);
    const capW = ctx.measureText(a.caption.text).width, mk = markOf(a.caption.size), rowW = capW + mk.room;
    const capY = top + a.lines.length * a.lh + a.gap, capX = left ? a.box.x : a.box.x + (a.box.w - rowW) / 2;
    const caption = {text: a.caption.text, size: a.caption.size, w: capW, x: capX, y: capY};
    const mark = {x: capX + capW + mk.gap, y: capY + a.caption.size * 0.5 - mk.size / 2, size: mk.size};
    const blockX = left ? a.box.x : a.box.x + (a.box.w - Math.max(textW, rowW)) / 2;
    return {width: a.shape.w, height: a.shape.h, shape: a.shape.name, size: a.size, lineHeight: a.lh, lines, caption, mark, truncated, box: a.box,
      text: {x: left ? a.box.x : a.box.x + (a.box.w - textW) / 2, y: top, w: textW, h: a.lines.length * a.lh},
      block: {x: blockX, y: top - a.quote, w: Math.max(textW, rowW), h: a.height}, quote: a.quote};
  }

  /* ---------- motifs: each drawn round the origin, about `s` across ---------- */
  function sparkle(ctx, s) {
    const r = s / 2, k = r * 0.17;
    ctx.beginPath(); ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(k, -k, r, 0); ctx.quadraticCurveTo(k, k, 0, r); ctx.quadraticCurveTo(-k, k, -r, 0); ctx.quadraticCurveTo(-k, -k, 0, -r);
    ctx.fill();
  }
  function dot(ctx, s) { ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); }
  function crescent(ctx, s) {
    const R = s / 2, d = R * 0.55, r = R * 0.86;
    const x = (d * d + R * R - r * r) / (2 * d), y = Math.sqrt(Math.max(0, R * R - x * x));
    const to = Math.atan2(y, x), ti = Math.atan2(y, x - d);
    ctx.beginPath(); ctx.arc(0, 0, R, to, Math.PI * 2 - to, false); ctx.arc(d, 0, r, -ti, ti, true); ctx.closePath(); ctx.fill();
  }
  function leaf(ctx, s, P) {
    const l = s, w = s * 0.36;
    ctx.beginPath(); ctx.moveTo(0, -l / 2); ctx.quadraticCurveTo(w, 0, 0, l / 2); ctx.quadraticCurveTo(-w, 0, 0, -l / 2); ctx.fill();
    ctx.save(); ctx.globalAlpha *= 0.45; ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.beginPath(); ctx.moveTo(0, -l / 2 + 2); ctx.lineTo(0, l / 2 - 2); ctx.stroke(); ctx.restore();
  }
  function flower(ctx, s, P) {
    const r = s / 2;
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.beginPath(); ctx.ellipse(0, -r * 0.5, r * 0.3, r * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.save(); ctx.fillStyle = P.accent2 === ctx.fillStyle ? P.accent : P.accent2;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function heart(ctx, s) {
    ctx.beginPath(); ctx.moveTo(0, s * 0.36);
    ctx.bezierCurveTo(-s * 0.58, -s * 0.04, -s * 0.3, -s * 0.56, 0, -s * 0.2);
    ctx.bezierCurveTo(s * 0.3, -s * 0.56, s * 0.58, -s * 0.04, 0, s * 0.36);
    ctx.fill();
  }
  function drop(ctx, s) {
    const r = s * 0.34;
    ctx.beginPath(); ctx.moveTo(0, -s / 2);
    ctx.bezierCurveTo(s * 0.08, -s * 0.28, r, -s * 0.02, r, s * 0.16);
    ctx.arc(0, s * 0.16, r, 0, Math.PI, false);
    ctx.bezierCurveTo(-r, -s * 0.02, -s * 0.08, -s * 0.28, 0, -s / 2);
    ctx.fill();
  }
  function sunburst(ctx, s, P) {
    const r = s * 0.3;
    ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineCap = "round"; ctx.lineWidth = Math.max(2, s * 0.035);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16, long = i % 2 ? 0.43 : 0.5;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25); ctx.lineTo(Math.cos(a) * s * long, Math.sin(a) * s * long); ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.fillStyle = P.accent2; ctx.globalAlpha *= 0.55; ctx.beginPath(); ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function ember(ctx, s, P) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    g.addColorStop(0, P.accent2); g.addColorStop(0.35, P.accent); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save(); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function confettiBit(ctx, s, P, rnd) {
    if (rnd() < 0.5) { ctx.fillRect(-s * 0.18, -s / 2, s * 0.36, s); return; }
    ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(2, s * 0.14); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-s / 2, 0); ctx.bezierCurveTo(-s / 6, -s / 2, s / 6, s / 2, s / 2, 0); ctx.stroke(); ctx.restore();
  }
  function waveGlyph(ctx, s) {
    ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(2, s * 0.09); ctx.lineCap = "round";
    for (const dy of [-s * 0.16, s * 0.16]) {
      ctx.beginPath(); ctx.moveTo(-s / 2, dy);
      for (let i = 0; i < 3; i++) { const x0 = -s / 2 + (i * s) / 3; ctx.quadraticCurveTo(x0 + s / 12, dy - s * 0.14, x0 + s / 6, dy); ctx.quadraticCurveTo(x0 + s / 4, dy + s * 0.14, x0 + s / 3, dy); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function spider(ctx, s, P, hang) {
    ctx.save(); ctx.strokeStyle = P.muted; ctx.globalAlpha *= 0.7; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -hang); ctx.lineTo(0, -s * 0.3); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.fillStyle = P.ink; ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1.5, s * 0.05); ctx.lineCap = "round";
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const y = -s * 0.08 + i * s * 0.08, out = s * (0.42 - Math.abs(i - 1.5) * 0.05);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(side * out * 0.6, y - s * 0.22, side * out, y + s * (i - 1) * 0.1); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, s * 0.06, s * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -s * 0.15, s * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // A web spun into the corner at the origin, reaching `L` along both edges.
  function web(ctx, L, P) {
    ctx.save(); ctx.strokeStyle = P.muted; ctx.globalAlpha *= 0.55; ctx.lineWidth = 1.6;
    const rays = 6, angles = Array.from({length: rays}, (_, i) => (i * Math.PI) / 2 / (rays - 1));
    for (const a of angles) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * L, Math.sin(a) * L); ctx.stroke(); }
    for (const f of [0.28, 0.48, 0.68, 0.88]) {
      ctx.beginPath();
      angles.forEach((a, i) => {
        const x = Math.cos(a) * L * f, y = Math.sin(a) * L * f;
        if (!i) { ctx.moveTo(x, y); return; }
        const m = (a + angles[i - 1]) / 2, sag = L * f * 0.82;
        ctx.quadraticCurveTo(Math.cos(m) * sag, Math.sin(m) * sag, x, y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }
  function starPoint(ctx, s) { sparkle(ctx, s); }
  function flame(ctx, s, P) {
    ctx.save(); ctx.fillStyle = P.accent; drop(ctx, s);
    ctx.fillStyle = P.accent2; ctx.translate(0, s * 0.14); drop(ctx, s * 0.56); ctx.restore();
  }

  /* ---------- ornaments: motifs, how many of each, and how they gather ---------- */
  const piece = (draw, weight, min, max, opts = {}) => ({draw, weight, min, max, ...opts});
  const ORNAMENTS = {
    sparkles: {pieces: [piece(sparkle, 5, 0.03, 0.075), piece(dot, 3, 0.008, 0.016)]},
    moon: {once: piece(crescent, 1, 0.16, 0.16, {spot: [0.83, 0.2]}), pieces: [piece(sparkle, 4, 0.025, 0.06), piece(dot, 3, 0.008, 0.014)]},
    leaves: {pieces: [piece(leaf, 6, 0.04, 0.075), piece(flower, 1, 0.035, 0.05)], band: "vine"},
    flowers: {pieces: [piece(flower, 4, 0.04, 0.075), piece(leaf, 2, 0.035, 0.06), piece(dot, 2, 0.01, 0.016)]},
    hearts: {pieces: [piece(heart, 5, 0.035, 0.075), piece(dot, 2, 0.009, 0.015), piece(sparkle, 1, 0.025, 0.04)]},
    waves: {pieces: [piece(waveGlyph, 3, 0.06, 0.09, {upright: true}), piece(drop, 2, 0.03, 0.05, {upright: true}), piece(dot, 1, 0.008, 0.014)], band: "waves"},
    raindrops: {pieces: [piece(drop, 6, 0.025, 0.055, {upright: true}), piece(dot, 1, 0.007, 0.012)]},
    sun: {once: piece(sunburst, 1, 0.36, 0.36, {spot: [0.94, 0.08]}), pieces: [piece(sparkle, 3, 0.02, 0.045), piece(ember, 2, 0.025, 0.045), piece(dot, 1, 0.008, 0.014)]},
    embers: {pieces: [piece(flame, 5, 0.04, 0.08, {upright: true}), piece(ember, 3, 0.02, 0.04), piece(sparkle, 1, 0.02, 0.035)]},
    cobweb: {webs: true, pieces: [piece(dot, 1, 0.006, 0.01)]},
    confetti: {pieces: [piece(confettiBit, 6, 0.03, 0.06), piece(dot, 3, 0.012, 0.022)]},
    flourish: {formal: true, pieces: [piece(sparkle, 1, 0.02, 0.03)], band: "flourish"},
    constellation: {stars: true, pieces: [piece(dot, 2, 0.006, 0.01)]},
    bloom: {bloom: true, pieces: []},
  };

  /* ---------- drawing ---------- */
  function overlaps(c, rects) { return rects.some(r => c.x + c.r > r.x && c.x - c.r < r.x + r.w && c.y + c.r > r.y && c.y - c.r < r.y + r.h); }
  function rectsMeet(a, rects) { return rects.some(r => a.x < r.x + r.w && a.x + a.w > r.x && a.y < r.y + r.h && a.y + a.h > r.y); }
  // A line from p to q clear of the words: checked every few pixels along it.
  function lineClear(p, q, keep) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 6));
    for (let i = 0; i <= n; i++) if (overlaps({x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n, r: 3}, keep)) return false;
    return true;
  }
  function drawPiece(ctx, p, x, y, s, rot, P, rnd, colour) {
    ctx.save(); ctx.translate(x, y); if (!p.upright) ctx.rotate(rot);
    ctx.fillStyle = colour; p.draw(ctx, s, P, rnd); ctx.restore();
  }
  function weighted(pieces, rnd) {
    const total = pieces.reduce((n, p) => n + p.weight, 0);
    let r = rnd() * total;
    for (const p of pieces) { r -= p.weight; if (r < 0) return p; }
    return pieces[0];
  }
  /* The one big motif (the moon, the sun) in its corner, made smaller
   * until it clears the words; none if it can't. */
  function placeOnce(ctx, W, H, keep, o, P, rnd) {
    const m = Math.min(W, H), [fx, fy] = o.spot, tight = [fx > 0.5 ? 0.93 : 0.07, fy > 0.5 ? 0.92 : 0.08];
    const spots = [[fx, fy], [1 - fx, fy], [fx, 1 - fy], [1 - fx, 1 - fy], tight, [1 - tight[0], tight[1]], [tight[0], 1 - tight[1]], [1 - tight[0], 1 - tight[1]]];
    for (let f = 1; f >= 0.4; f -= 0.1) for (const [x, y] of spots) {
      const s = o.min * m * f, c = {x: x * W, y: y * H, r: s * 0.5};
      if (overlaps(c, keep)) continue;
      drawPiece(ctx, o, c.x, c.y, s, -0.5 + rnd() * 0.3, P, rnd, P.accent);
      return c;
    }
    return null;
  }
  // Ornaments spread round the words, never on them.
  function scatter(ctx, W, H, keep, orn, P, rnd, count) {
    const m = Math.min(W, H), placed = [], margin = m * 0.04;
    if (orn.once) { const c = placeOnce(ctx, W, H, keep, orn.once, P, rnd); if (c) placed.push(c); }
    for (let tries = 0; placed.length < count && tries < count * 40; tries++) {
      const p = weighted(orn.pieces, rnd), s = (p.min + rnd() * (p.max - p.min)) * m;
      const c = {x: margin + rnd() * (W - 2 * margin), y: margin + rnd() * (H - 2 * margin), r: s / 2 + m * 0.012};
      if (overlaps(c, keep) || placed.some(q => Math.hypot(q.x - c.x, q.y - c.y) < q.r + c.r + m * 0.01)) continue;
      placed.push(c);
      drawPiece(ctx, p, c.x, c.y, s, rnd() * Math.PI * 2, P, rnd, rnd() < 0.62 ? P.accent : P.accent2);
    }
    return placed.length;
  }
  // Little clusters in the card's corners.
  function corners(ctx, W, H, keep, orn, P, rnd, all) {
    const m = Math.min(W, H);
    let spots = all ? [[0, 0], [1, 0], [0, 1], [1, 1]] : rnd() < 0.5 ? [[0, 0], [1, 1]] : [[1, 0], [0, 1]];
    let n = 0;
    if (orn.once) {
      const c = placeOnce(ctx, W, H, keep, orn.once, P, rnd);
      if (c) { n++; keep = [...keep, {x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r}]; }
    }
    for (const [cx, cy] of spots) {
      for (let i = 0, tries = 0; i < 5 && tries < 60; tries++) {
        const p = i === 0 ? orn.pieces[0] : weighted(orn.pieces, rnd);
        const s = (i === 0 ? p.max : p.min + rnd() * (p.max - p.min)) * m * (i === 0 ? 1.15 : 1);
        const reach = m * (0.06 + rnd() * 0.16);
        const ang = rnd() * Math.PI / 2;
        const x = cx ? W - m * 0.06 - Math.cos(ang) * reach : m * 0.06 + Math.cos(ang) * reach;
        const y = cy ? H - m * 0.06 - Math.sin(ang) * reach : m * 0.06 + Math.sin(ang) * reach;
        const c = {x, y, r: s / 2 + 4};
        if (overlaps(c, keep)) continue;
        drawPiece(ctx, p, x, y, s, rnd() * Math.PI * 2, P, rnd, i % 2 ? P.accent2 : P.accent); i++; n++;
      }
    }
    return n;
  }
  function vine(ctx, W, yc, h, P, rnd, flip) {
    const amp = h * 0.16, phase = rnd() * Math.PI * 2, waves = 2.5, f = x => yc + Math.sin((x / W) * Math.PI * 2 * waves + phase) * amp * (flip ? -1 : 1);
    ctx.save(); ctx.strokeStyle = P.accent; ctx.lineWidth = Math.max(2.5, h * 0.035); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-10, f(-10)); for (let x = 0; x <= W + 10; x += 8) ctx.lineTo(x, f(x)); ctx.stroke(); ctx.restore();
    const step = W / 15;
    for (let i = 0, x = step * (0.4 + rnd() * 0.3); x < W; i++, x += step * (0.8 + rnd() * 0.4)) {
      const slope = Math.atan2(f(x + 1) - f(x - 1), 2), side = i % 2 ? 1 : -1;
      const s = h * (0.42 + rnd() * 0.2), a = slope + side * (Math.PI / 2 - 0.65);
      ctx.save(); ctx.translate(x + Math.cos(a) * s * 0.42, f(x) + Math.sin(a) * s * 0.42); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = rnd() < 0.7 ? P.accent : P.accent2; leaf(ctx, s, P); ctx.restore();
      if (rnd() < 0.18) { ctx.save(); ctx.translate(x, f(x) - side * h * 0.05); ctx.fillStyle = P.accent2; flower(ctx, h * 0.3, P); ctx.restore(); }
    }
  }
  function waveLines(ctx, W, yc, h, P, rnd) {
    for (let i = 0; i < 3; i++) {
      const y0 = yc + (i - 1) * h * 0.22, amp = h * 0.075, len = W / (5 + i), phase = rnd() * len;
      ctx.save(); ctx.strokeStyle = i === 1 ? P.accent2 : P.accent; ctx.globalAlpha = 0.95 - i * 0.2; ctx.lineWidth = Math.max(2, 4 - i); ctx.lineCap = "round";
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 6) { const y = y0 + Math.sin(((x + phase) / len) * Math.PI * 2) * amp; if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke(); ctx.restore();
    }
  }
  function flourishBand(ctx, W, yc, h, P) {
    const c = W / 2, d = h * 0.13, span = W * 0.3;
    ctx.save(); ctx.strokeStyle = P.accent; ctx.fillStyle = P.accent; ctx.lineWidth = 2; ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(c + dir * d * 2.2, yc); ctx.lineTo(c + dir * span, yc); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c + dir * d * 2.2, yc);
      ctx.bezierCurveTo(c + dir * d * 3.5, yc - d * 2, c + dir * d * 6, yc - d * 1.6, c + dir * d * 5, yc - d * 0.4);
      ctx.bezierCurveTo(c + dir * d * 4.4, yc + d * 0.5, c + dir * d * 3.6, yc - d * 0.2, c + dir * d * 4.2, yc - d * 0.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(c + dir * span, yc, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(c, yc - d); ctx.lineTo(c + d * 0.8, yc); ctx.lineTo(c, yc + d); ctx.lineTo(c - d * 0.8, yc); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function cornerCurls(ctx, W, H, P, keep) {
    const m = Math.min(W, H), inset = m * 0.06;
    let n = 0;
    ctx.save(); ctx.strokeStyle = P.accent; ctx.fillStyle = P.accent; ctx.lineWidth = 2.2; ctx.lineCap = "round";
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x0 = sx > 0 ? inset : W - inset, y0 = sy > 0 ? inset : H - inset;
      const area = L => ({x: sx > 0 ? x0 - 4 : x0 - L - 18, y: sy > 0 ? y0 - 4 : y0 - L - 18, w: L + 22, h: L + 22});
      let L = m * 0.16;
      while (L >= m * 0.06 && rectsMeet(area(L), keep)) L *= 0.85;   // a curl never reaches the words
      if (L < m * 0.06) continue;
      n++;
      ctx.beginPath(); ctx.moveTo(x0 + sx * L, y0); ctx.lineTo(x0, y0); ctx.lineTo(x0, y0 + sy * L); ctx.stroke();
      for (const [ex, ey, ax] of [[x0 + sx * L, y0, true], [x0, y0 + sy * L, false]]) {
        ctx.beginPath();
        if (ax) ctx.arc(ex, ey + sy * 7, 7, -sy * Math.PI / 2, -sy * Math.PI / 2 + sx * sy * Math.PI * 1.5, sx * sy < 0);
        else ctx.arc(ex + sx * 7, ey, 7, Math.PI + (sx > 0 ? 0 : Math.PI), Math.PI + (sx > 0 ? 0 : Math.PI) + sx * sy * Math.PI * 1.5, sx * sy < 0);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x0 + sx * 14, y0 + sy * 6); ctx.lineTo(x0 + sx * 20, y0 + sy * 14); ctx.lineTo(x0 + sx * 14, y0 + sy * 22); ctx.lineTo(x0 + sx * 8, y0 + sy * 14); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    return n;
  }
  function constellations(ctx, W, H, keep, P, rnd, groups) {
    const m = Math.min(W, H);
    let drawn = 0;
    for (let g = 0, tries = 0; g < groups && tries < 80; tries++) {
      const cx = m * 0.08 + rnd() * (W - m * 0.16), cy = m * 0.08 + rnd() * (H - m * 0.16), n = 4 + Math.floor(rnd() * 3), pts = [];
      for (let i = 0; i < n; i++) pts.push({x: cx + (rnd() - 0.5) * m * 0.3, y: cy + (rnd() - 0.5) * m * 0.22, r: m * 0.02});
      if (pts.some(p => p.x < 10 || p.y < 10 || p.x > W - 10 || p.y > H - 10 || overlaps(p, keep))) continue;
      if (pts.slice(1).some((p, i) => !lineClear(pts[i], p, keep))) continue;
      ctx.save(); ctx.strokeStyle = P.accent2; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.8;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.restore();
      pts.forEach((p, i) => { ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle = i % 2 ? P.accent2 : P.accent; starPoint(ctx, m * (i === 0 ? 0.04 : 0.022 + rnd() * 0.012)); ctx.restore(); });
      g++; drawn += n;
    }
    return drawn;
  }
  const tint = (hex, a) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
  // A soft wash that fades to nothing at its edge.
  function wash(ctx, c, colour, alpha) {
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
    g.addColorStop(0, tint(colour, alpha)); g.addColorStop(0.55, tint(colour, alpha * 0.75)); g.addColorStop(1, tint(colour, 0));
    ctx.save(); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  /* The quiet card's ornament: two colours bleeding into each other in one
   * corner, a smaller wash in the opposite one, a few drops; each made
   * smaller until it clears the words. */
  function blooms(ctx, W, H, keep, P, rnd) {
    const m = Math.min(W, H), low = rnd() < 0.7, spots = low ? [[1, 1], [0, 0]] : [[0, 1], [1, 0]];
    let n = 0;
    spots.forEach(([fx, fy], i) => {
      const cx = fx ? W - m * 0.04 : m * 0.04, cy = fy ? H - m * 0.04 : m * 0.04, sx = fx ? -1 : 1, sy = fy ? -1 : 1;
      for (let R = m * (i ? 0.24 : 0.42); R >= m * 0.1; R *= 0.88) {
        const parts = [{x: cx, y: cy, r: R}, {x: cx + sx * R * 0.6, y: cy + sy * R * 0.3, r: R * 0.62}, {x: cx + sx * R * 0.2, y: cy + sy * R * 0.62, r: R * 0.5}];
        if (parts.some(c => overlaps(c, keep))) continue;
        parts.forEach((c, k) => wash(ctx, c, k === 1 ? P.accent2 : P.accent, (i ? 0.2 : 0.3) * (k ? 0.85 : 1)));
        for (let d = 0; d < 9; d++) {
          const a = rnd() * Math.PI * 2, dist = R * (0.95 + rnd() * 0.45), s = {x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, r: m * (0.003 + rnd() * rnd() * 0.012)};
          if (s.x < s.r || s.y < s.r || s.x > W - s.r || s.y > H - s.r || overlaps({...s, r: s.r + 3}, keep)) continue;
          ctx.save(); ctx.globalAlpha = 0.35 + rnd() * 0.35; ctx.fillStyle = rnd() < 0.5 ? P.accent : P.accent2; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        n++; break;
      }
    });
    return n;
  }
  // The accent word's colour: the palette's accent, darkened toward the ink
  // until it reads as well as the words round it (4.5 : 1 on both backgrounds).
  function luminance(hex) {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mixHex = (a, b, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
  function accentInk(P) {
    let c = P.accent;
    for (let t = 0.05; t < 1 && Math.min(contrast(c, P.bg), contrast(c, P.bg2)) < 4.5; t += 0.05) c = mixHex(P.accent, P.ink, t);
    return c;
  }

  /* ---------- the book's colours ---------- */
  // Colours as the eye sees them (CIE Lab, and LCh: lightness, chroma, hue).
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgbHex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  function rgbLab(r, g, b) {
    const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const R = f(r), G = f(g), B = f(b), q = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = q((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), Y = q(R * 0.2126 + G * 0.7152 + B * 0.0722), Z = q((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  }
  function labHex([L, a, b]) {
    const Y = (L + 16) / 116, f = t => (t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787);
    const X = f(a / 500 + Y) * 0.95047, Yl = f(Y), Z = f(Y - b / 200) * 1.08883;
    const g = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055) * 255;
    return rgbHex([g(X * 3.2406 - Yl * 1.5372 - Z * 0.4986), g(-X * 0.9689 + Yl * 1.8758 + Z * 0.0415), g(X * 0.0557 - Yl * 0.204 + Z * 1.057)]);
  }
  const lchHex = (L, C, h) => labHex([L, C * Math.cos(h), C * Math.sin(h)]);
  const hexLab = h => rgbLab(...hexRgb(h));
  const mixLab = (a, b, t) => { const A = hexLab(a), B = hexLab(b); return labHex(A.map((v, i) => v + (B[i] - v) * t)); };
  const COLOUR_KEYS = ["bg", "bg2", "ink", "muted", "accent", "accent2"];
  const validColours = c => !!c && typeof c === "object" && COLOUR_KEYS.every(k => typeof c[k] === "string" && /^#[0-9a-f]{6}$/i.test(c[k]));
  /* A card palette from a cover's main colours (`clusters`: [{lab, share}]).
   * The paper is warm, leaning a little to the cover's leading colour; the ink
   * is its darkest colour made dark enough to read (7 : 1); the paints are
   * its most colourful ones, kept apart; the caption reads at 4.5 : 1. A cover
   * without colour gets toned greys, not invented colours. */
  function bookPalette(clusters) {
    const cl = clusters.map(c => ({...c, C: Math.hypot(c.lab[1], c.lab[2]), h: Math.atan2(c.lab[2], c.lab[1])}))
      .filter(c => c.share > 0.008).sort((a, b) => b.share - a.share);
    const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const pigments = [];
    for (const c of cl.filter(c => c.C > 14 && c.lab[0] > 18 && c.lab[0] < 88).sort((a, b) => b.C * Math.sqrt(b.share) - a.C * Math.sqrt(a.share)))
      if (pigments.every(p => gap(p.lab, c.lab) > 18)) pigments.push(c);
    const lead = pigments[0] || cl[0], darkest = cl.reduce((a, c) => (c.lab[0] < a.lab[0] ? c : a));
    const bg = mixLab("#f8f3ea", lchHex(95, Math.min(lead.C, 30), lead.h), 0.18);
    const bg2 = mixLab(bg, lchHex(87, Math.min(lead.C, 18), lead.h), 0.42);
    const inkHue = darkest.C > 6 ? darkest.h : lead.h, inkC = Math.min(Math.max(darkest.C, 6), 14);
    const readable = (L, C, need) => { let c = lchHex(L, C, inkHue); while (L > 0 && Math.min(contrast(c, bg), contrast(c, bg2)) < need) c = lchHex(L -= 2, C, inkHue); return c; };
    const ink = readable(Math.min(darkest.lab[0], 20), inkC, 7), muted = readable(46, Math.min(inkC, 12), 4.5);
    const tone = (c, lo, hi, most) => lchHex(Math.max(lo, Math.min(hi, c.lab[0])), Math.min(c.C, most), c.h);
    let accent, accent2;
    if (pigments.length) {
      accent = tone(pigments[0], 36, 58, 70);
      // One colourful colour: the second paint is a lighter, softer wash of it.
      accent2 = pigments[1] ? tone(pigments[1], 48, 74, 60) : lchHex(Math.min(74, Math.max(36, Math.min(58, pigments[0].lab[0])) + 18), Math.min(pigments[0].C, 70) * 0.7, pigments[0].h);
    } else {
      accent = lchHex(44, Math.min(lead.C, 10), inkHue);
      accent2 = lchHex(66, Math.min(lead.C, 8), inkHue);
    }
    return {bg, bg2, ink, muted, accent, accent2};
  }
  /* The book's colours from its cover's pixels (RGBA, as getImageData gives
   * them; a small copy is enough): seven main colours found by k-means in
   * Lab, from a fixed start, so the same cover always gives the same colours.
   * Null if there is too little to go on. */
  function coverColours(data, width, height) {
    const px = [], n = Math.min(data?.length || 0, width * height * 4);
    for (let i = 0; i + 3 < n; i += 4) if (data[i + 3] >= 128) px.push(rgbLab(data[i], data[i + 1], data[i + 2]));
    if (px.length < 16) return null;
    const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2, rnd = random(7);
    const cs = [px[Math.floor(rnd() * px.length)]], near = px.map(p => d2(p, cs[0]));
    while (cs.length < 7) {
      let total = 0; for (const v of near) total += v;
      if (!total) break;   // fewer colours than that
      let s = total * rnd(), i = 0;
      for (; i < near.length - 1; i++) { s -= near[i]; if (s <= 0) break; }
      cs.push(px[i]); for (let j = 0; j < px.length; j++) near[j] = Math.min(near[j], d2(px[j], px[i]));
    }
    const own = new Int32Array(px.length);
    for (let round = 0; round < 16; round++) {
      px.forEach((p, i) => { let best = 0, bd = Infinity; cs.forEach((q, j) => { const d = d2(p, q); if (d < bd) { bd = d; best = j; } }); own[i] = best; });
      const sum = cs.map(() => [0, 0, 0, 0]);
      px.forEach((p, i) => { const s = sum[own[i]]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
      sum.forEach((s, j) => { if (s[3]) cs[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
    const counts = cs.map(() => 0); own.forEach(j => counts[j]++);
    return bookPalette(cs.map((lab, j) => ({lab, share: counts[j] / px.length})));
  }
  // Home's cover for a book without one (TypesetCover.kt): a ground and the
  // type set on it, picked from the title the same way.
  const TONES = [["#33405a", "#f3ead8"], ["#7a2128", "#f4dcaa"], ["#c9b597", "#2a241e"], ["#221d1a", "#e5b64c"], ["#2f4a3f", "#eee5cf"]];
  function typesetTone(title) {
    let h = 0;
    const t = String(title ?? "").trim().toLowerCase();
    for (let i = 0; i < t.length; i++) h = (Math.imul(31, h) + t.charCodeAt(i)) | 0;
    return ((h % TONES.length) + TONES.length) % TONES.length;
  }
  function typesetColours(title) {
    const [ground, type] = TONES[typesetTone(title)];
    return bookPalette([{lab: hexLab(ground), share: 0.85}, {lab: hexLab(type), share: 0.15}]);
  }
  // The palette a brief is drawn in. "book" needs the book's colours; without
  // them it falls back to the mood's (or the quiet card's) own first palette.
  function paletteOf(b, colours) {
    if (b.palette !== "book") return PALETTES[b.palette];
    if (validColours(colours)) return colours;
    return PALETTES[b.quiet ? QUIET[b.quiet].palettes[0] : MOODS[b.mood].palettes[0]];
  }

  /* ---------- the mark: Pensieve's swirl, from the app's icon ---------- */
  // 64 x 64 coverage values (0 to 255), base64; tinted when drawn.
  const MARK_SIZE = 64;
  const MARK = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAndsbAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQ/70AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCT/0gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADsAP9pAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAS0EA311u/6kAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADe/TAAAAP+0AP8A8QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQ/8WAAAAAAD/rwD/LfFMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAW/8AAAAAAADm/0N4/xEA/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEn//8IAAACD//8A//+3AP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJX///////8A/////wD/ZwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD///+F/////7gA/4sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD///////////8AAP9OAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQVBHB//////+6////ACb/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAvdQUALX///////T/////AAD//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/7oAAMj/////////////UgAb/zUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//bAAA/////////////42r//oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABa7//////////////////////84FAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////////////////+z/ACv///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////////////////////x0AAEX//5gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/////68dAGDa////////////9xkAAGT/6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALktc9AAAAAACu/////////5L/////////rJ3/7wgAAOv/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADf/wAAAAAAAAAACGypXQBM//////////////9QAP//2AAAZKQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADz/0UAAAAAADn//zUAAPj//////////////yn//6wAUP//bgBuIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//83AAAAAP//JAAk/////////////////1D////0//9d////AJ0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///wAAAP//AADL/////////////////zX/////m8r////N//8iAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAb///YAAD/zgD0///////////////eCPP///////f/AP////+6/0MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKT///8A/9QA////////////yAUU//////////////8A2P///8HQoQAAAAAAAAAAAAAAAAAAAAAAAAAAABsAAAAAl/////f/C/////////8pK////////////////////wA1/////8S/AAAAAAAAAAAAAAAAAAAAAAAAAAAA/w4AAAA1/////////////zvz/////////////////9z////6AAD/////4YoAAAAAAAAAAAAAAAAAAAAAAAAAAKP/1yIAAACh/////////////////////////9f///8L/////1AAAKv////9AAAAAAAAAAAAAAAAAAAAAAAAAAAA/////8URAAA7/////////////////7KI////////AP/97///OQAAVv///4MAAAAAAAAAAAAAAAAAAAAAAAAAACT////////////wyP/////9+v//////////////AN746////wAUAABF///YAAAAAAAAAAAAAAAAAAAAAAAAAAAAeP//////////////////////////////////ANDz6P////8A+gAAAOb/ygAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg///////////////////////////////jTvjs4v//////AP8AAAAA/1IAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEWb//////////////////////////81//vw////////SwD/AAAAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//cAB26f///9X/////////feH/////////////+gCp/wAAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABUYP/////ahVv//////////////////////////wAd/zkAAOIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJhkAf///////////////////////////////iwAR/+UAK0UAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2AAAAMf//////////////////////////AABL/80AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHf8AAAAA/8v6/////////////////5oAAB3//xYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACH/wAAAP//AAD///////////9SO8Lc2/+TCwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJD/pgD/sQBk///////6////5bh1IAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAc////5AA//////7//4UAAAAAAACS/3sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////Of////////8AAAAAAAAAAAD/+wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4//////////////AAAAAAC6//8QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKn/////////////////UgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/YP//////////////////QwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACK/wDE/////////////////1cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//MATv///////////////y0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP87AP//////Xv////+vAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/AAD/+P//////NWv///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/wAA/wv/kv////+XAB3/NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMh4AP8AAP/////vEQAW/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAz/wD/ABT///8AFv//mwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8A/wBs//8r//cAAFL//4MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA5rvsAnf/wAABe//sIAABH/zkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8gg3D/VwAAAAAz//8AAACKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/54i/0sAAAAAAAAA/2wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADzXf+3AAAAAAAAAAAFUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIoA/wAAAAAAAAAAABkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKVerAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOXMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAaQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";
  let markAlpha = null;
  const markTiles = new Map();
  function markTile(colour) {
    if (typeof document === "undefined" || typeof atob !== "function") return null;
    if (markTiles.has(colour)) return markTiles.get(colour);
    if (!markAlpha) { const s = atob(MARK); markAlpha = new Uint8ClampedArray(s.length); for (let i = 0; i < s.length; i++) markAlpha[i] = s.charCodeAt(i); }
    const t = document.createElement("canvas"); t.width = t.height = MARK_SIZE;
    const x = t.getContext("2d"), img = x.createImageData(MARK_SIZE, MARK_SIZE), [r, g, b] = hexRgb(colour);
    for (let i = 0; i < markAlpha.length; i++) { img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = markAlpha[i]; }
    x.putImageData(img, 0, 0);
    markTiles.set(colour, t);
    return t;
  }
  function background(ctx, W, H, P, rnd) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, P.bg); g.addColorStop(1, P.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.3, H * 0.25, 0, W * 0.3, H * 0.25, Math.max(W, H) * 0.7);
    glow.addColorStop(0, "rgba(255,255,255,0.10)"); glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.fillStyle = P.ink; ctx.globalAlpha = 0.035;   // a little grain, like paper
    for (let i = 0; i < 1400; i++) ctx.fillRect(rnd() * W, rnd() * H, 1.6, 1.6);
    ctx.restore();
  }
  /* Draws the card for `card` ({text, title, chapter, colours}) on `canvas`,
   * sizing the canvas to the card; `colours` are the book's, for a "book"
   * brief. Returns where everything went. For checking, `opts.words`,
   * `opts.ornaments` or `opts.mark` false leaves those out. */
  function draw(canvas, b, card, opts = {}) {
    if (!valid(b)) b = brief(card.text);
    const ctx = canvas.getContext("2d"), P = paletteOf(b, card.colours), type = TYPES[b.type], orn = ORNAMENTS[b.ornament];
    const geo = layout(ctx, b, card);
    canvas.width = geo.width; canvas.height = geo.height;
    const W = geo.width, H = geo.height, m = Math.min(W, H), rnd = random(b.seed);
    background(ctx, W, H, P, rnd);
    const pad = m * 0.035;
    const keep = [{x: geo.block.x - pad, y: geo.block.y - pad, w: geo.block.w + 2 * pad, h: geo.block.h + 2 * pad}];
    let ornaments = 0;
    if (opts.ornaments !== false) ornaments = decorate(ctx, W, H, b, P, orn, keep, rnd, m);
    let accented = 0, marked = false;
    if (opts.words !== false) accented = lettering(ctx, W, b, P, type, geo);
    if (opts.words !== false && opts.mark !== false) {
      const tile = markTile(P.muted);
      if (tile) {
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
        ctx.drawImage(tile, geo.mark.x, geo.mark.y, geo.mark.size, geo.mark.size); ctx.restore(); marked = true;
      }
    }
    return {...geo, ornaments, accented, marked, colours: {...P}, brief: b, keep};
  }
  function decorate(ctx, W, H, b, P, orn, keep, rnd, m) {
    let ornaments = 0;
    if (b.layout === "framed") {
      const i1 = m * 0.035, i2 = m * 0.05;
      ctx.save(); ctx.strokeStyle = P.accent; ctx.lineWidth = 3; ctx.strokeRect(i1, i1, W - 2 * i1, H - 2 * i1);
      ctx.globalAlpha = 0.6; ctx.lineWidth = 1.2; ctx.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2); ctx.restore();
    }
    if (b.layout === "band" && !orn.bloom) {
      const bh = H * 0.13;
      for (const [yc, flip] of [[H * 0.085, false], [H - H * 0.085, true]]) {
        if (orn.band === "vine") vine(ctx, W, yc, bh, P, rnd, flip);
        else if (orn.band === "waves") waveLines(ctx, W, yc, bh, P, rnd);
        else if (orn.band === "flourish") flourishBand(ctx, W, yc, bh, P);
        else if (orn.webs) { /* webs hang from the top corners below */ }
        else {
          const n = Math.max(5, Math.round(W / (bh * 1.25)));
          for (let i = 0; i < n; i++) {
            const p = orn.stars ? piece(sparkle, 1, 0.03, 0.03) : orn.once && i === Math.floor(n / 2) ? orn.once : orn.pieces[i % orn.pieces.length];
            const s = p === orn.once ? bh * 0.9 : bh * (i % 2 ? 0.32 : 0.5);
            drawPiece(ctx, p, ((i + 0.5) * W) / n, yc, s, rnd() * Math.PI * 2, P, rnd, i % 2 ? P.accent2 : P.accent);
          }
        }
        ornaments++;
      }
    }
    if (orn.bloom) {
      ornaments += blooms(ctx, W, H, keep, P, rnd);
    } else if (orn.webs) {
      // Webs in the top corners (and one below, scattered), each made
      // smaller until it clears the words; then a spider on its thread.
      const corners = [[0, 0, 1, 1], [W, 0, -1, 1], ...(b.layout === "scatter" ? [[0, H, 1, -1]] : [])];
      corners.forEach(([x, y, sx, sy], i) => {
        let L = m * (b.layout === "scatter" ? 0.34 : 0.26) * (i === 2 ? 0.7 : 1);
        while (L >= m * 0.1 && rectsMeet({x: sx > 0 ? x : x - L, y: sy > 0 ? y : y - L, w: L, h: L}, keep)) L *= 0.85;
        if (L < m * 0.1) return;
        ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); web(ctx, L, P); ctx.restore(); ornaments++;
      });
      const sx = W * (0.72 + rnd() * 0.12), hang = H * 0.16 + rnd() * H * 0.06, size = m * 0.07;
      if (!rectsMeet({x: sx - size * 0.5, y: 0, w: size, h: hang + size * 0.5}, keep)) { ctx.save(); ctx.translate(sx, hang); spider(ctx, size, P, hang); ctx.restore(); ornaments++; }
    } else if (orn.formal) {
      if (b.layout !== "band") ornaments += cornerCurls(ctx, W, H, P, keep);
    } else if (orn.stars) {
      ornaments += constellations(ctx, W, H, keep, P, rnd, b.layout === "scatter" ? 4 : b.layout === "band" ? 0 : 2);
      ornaments += scatter(ctx, W, H, keep, {pieces: [piece(dot, 1, 0.006, 0.011)]}, P, rnd, b.layout === "scatter" ? 26 : 12);
    } else if (b.layout === "scatter") {
      ornaments += scatter(ctx, W, H, keep, orn, P, rnd, Math.round((W * H) / 30000));
    } else if (b.layout === "centered" || b.layout === "framed") {
      ornaments += corners(ctx, W, H, keep, orn, P, rnd, b.layout === "framed");
    }
    return ornaments;
  }
  function lettering(ctx, W, b, P, type, geo) {
    // A big opening quote mark over the words.
    if (geo.quote) {
      ctx.save(); ctx.fillStyle = P.accent2; ctx.globalAlpha = 0.9; ctx.font = font(TYPES.storybook.text.map((v, i) => (i === 1 ? "normal" : v)), geo.size * 2.6);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
      ctx.fillText("“", W / 2, geo.text.y - geo.quote * 0.05 + geo.size * 0.35); ctx.restore();
    }
    ctx.save(); ctx.fillStyle = P.ink; ctx.textBaseline = "top"; ctx.textAlign = "left"; ctx.font = font(type.text, geo.size);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    // The accent word, wherever it falls, in the accent colour.
    const key = b.accent, colour = key ? accentInk(P) : null;
    let accented = 0;
    for (const l of geo.lines) {
      const y = l.y + (geo.lineHeight - geo.size) / 2;
      if (!key) { ctx.fillText(l.text, l.x, y); continue; }
      let x = l.x, last = 0;
      for (const m of l.text.matchAll(/[A-Za-z\u00c0-\u024f]+(?:['\u2019][A-Za-z]+)?/g)) {
        if (bare(m[0].toLowerCase().replace(/\u2019/g, "'")) !== key) continue;
        const before = l.text.slice(last, m.index);
        ctx.fillStyle = P.ink; ctx.fillText(before, x, y); x += ctx.measureText(before).width;
        ctx.fillStyle = colour; ctx.fillText(m[0], x, y); x += ctx.measureText(m[0]).width;
        last = m.index + m[0].length; accented++;
      }
      ctx.fillStyle = P.ink; ctx.fillText(l.text.slice(last), x, y);
    }
    ctx.restore();
    const c = geo.caption;
    ctx.save(); ctx.strokeStyle = P.accent; ctx.lineWidth = 2.5; ctx.lineCap = "round";
    const ruleW = Math.min(64, c.w * 0.5), ruleX = b.layout === "scatter" ? c.x : W / 2 - ruleW / 2, ruleY = c.y - geo.size * 0.45;
    ctx.beginPath(); ctx.moveTo(ruleX, ruleY); ctx.lineTo(ruleX + ruleW, ruleY); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.fillStyle = P.muted; ctx.textBaseline = "top"; ctx.textAlign = "left"; setCaption(ctx, type, c.size);
    ctx.fillText(c.text, c.x, c.y); ctx.restore();
    return accented;
  }

  return {brief, score, valid, label, alt, ready, layout, draw, tidy, forms, coverColours, typesetColours, typesetTone, validColours,
    accentInk: p => accentInk(typeof p === "string" ? PALETTES[p] : p), palette: name => ({...PALETTES[name]}), QUIET: Object.keys(QUIET),
    PALETTES: Object.keys(PALETTES), ORNAMENTS: ORNAMENT_NAMES.slice(), LAYOUTS: LAYOUTS.slice(), TYPES: Object.keys(TYPES), MOODS: MOOD_ORDER.slice(),
    moodName: m => MOODS[m]?.name || ""};
});
