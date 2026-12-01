/* Quote cards: the picture that goes with the first post of a reaction on X.
 * A card shows the passage, then the book's title and chapter, in one of
 * Pensieve's own designs: a palette, an ornament, a layout and a type.
 * Which ones is a "brief", a small object with a fixed format:
 *   {v: 1, mood, palette, ornament, layout, type, seed, why: [words],
 *    read?: {mood, second?, tropes: [ids], setting, time, weak?},
 *    quiet?: "emotional" | "prose", accent?: word}
 * The brief comes from a reading of the passage and the reader's note (its
 * words count double): one of 65 moods and up to two of 108 tropes, scored
 * from their words and phrases, with the offline dictionary for words no
 * list knows (a word's base form and its meanings), and the time of day
 * (`read`). A mood needs 2 points; with less, the card takes the mood that
 * leads the book's other cards, or Serenity. Until pictures are built from
 * parts, each mood is drawn by one of today's looks (the brief's `mood`).
 * A note that only praises the passage ("beautiful", "chills", "the prose")
 * gets a quiet card, where the words carry it. `accent` is the one word
 * drawn in the accent colour: a word the note quotes from the passage, else
 * the one passage word that carries the mood. In the reader every card of a book
 * has the book's own colours (`palette: "book"`): paper, ink and paints
 * taken from its cover (coverColours), or, for a book without one, from the
 * typeset cover Home draws for its title (typesetColours). Shuffle never
 * changes them. Every mood but Classic has a watercolour scene (layout
 * "painted", ornament "scene-…"): night, forest, sea, a summer sun (Warm),
 * roses (Love), the northern lights (Magic), a storm (Dread), balloons
 * (Joy), rain (Blue) and a path into the hills (Wonder). A painted card
 * places its words first and paints what room is left: beside the words
 * while they fit there at a good size (the panel), else across the top
 * (the band), else over the whole card with a pale veil behind the words
 * (the veil). Quiet cards get two colours bleeding into each other (see
 * "the painter").
 * The caption ends with Pensieve's swirl, in the caption's colour.
 * Everything is drawn here on a canvas, with the reader's own fonts
 * (fonts/): no network, no pictures but the swirl, no state beyond the
 * paper's texture, made once for each card size. */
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
  // The looks: today's designs, one for each value of the brief's `mood`, with
  // their palettes, ornaments, layouts and type, best first. A look with a
  // `scene` is painted first (layout "painted"), on a light paper of its own
  // when the book's colours aren't there. Which look a card gets comes from
  // the passage's mood (see "the reading" below).
  const MOODS = {
    classic: {name: "Classic", palettes: ["parchment", "dusk"], ornaments: ["flourish", "constellation"], layouts: ["framed", "centered"], types: ["classic", "storybook"]},
    night: {name: "Night", palettes: ["midnight", "amethyst"], ornaments: ["moon", "sparkles", "constellation"], layouts: ["scatter", "centered"], types: ["storybook", "classic"],
      scene: {ornament: "scene-night", palettes: ["dusk", "inkblue"]}},
    forest: {name: "Green", palettes: ["fern", "parchment"], ornaments: ["leaves", "flowers"], layouts: ["band", "framed"], types: ["storybook", "slab"],
      scene: {ornament: "scene-forest", palettes: ["fern", "parchment"]}},
    sea: {name: "Sea", palettes: ["tide", "dusk"], ornaments: ["waves", "raindrops"], layouts: ["band", "centered"], types: ["classic", "storybook"],
      scene: {ornament: "scene-sea", palettes: ["tide", "dusk"]}},
    fire: {name: "Warm", palettes: ["ember", "sunny"], ornaments: ["sun", "embers"], layouts: ["scatter", "framed"], types: ["slab", "storybook"],
      scene: {ornament: "scene-warm", palettes: ["ember", "sunny"]}},
    love: {name: "Love", palettes: ["rose", "parchment"], ornaments: ["hearts", "flowers"], layouts: ["scatter", "framed"], types: ["storybook", "classic"],
      scene: {ornament: "scene-love", palettes: ["rose", "parchment"]}},
    magic: {name: "Magic", palettes: ["amethyst", "midnight"], ornaments: ["sparkles", "constellation", "moon"], layouts: ["scatter", "centered"], types: ["storybook", "slab"],
      scene: {ornament: "scene-magic", palettes: ["inkblue", "dusk"]}},
    fear: {name: "Dread", palettes: ["ash", "midnight"], ornaments: ["cobweb", "raindrops"], layouts: ["framed", "band"], types: ["slab", "classic"],
      scene: {ornament: "scene-dread", palettes: ["dusk", "parchment"]}},
    joy: {name: "Joy", palettes: ["sunny", "rose"], ornaments: ["confetti", "sparkles", "flowers"], layouts: ["scatter", "centered"], types: ["slab", "storybook"],
      scene: {ornament: "scene-joy", palettes: ["sunny", "rose"]}},
    sorrow: {name: "Blue", palettes: ["dusk", "tide"], ornaments: ["raindrops", "leaves"], layouts: ["centered", "band"], types: ["classic", "storybook"],
      scene: {ornament: "scene-rain", palettes: ["dusk", "tide"]}},
    wonder: {name: "Wonder", palettes: ["inkblue", "parchment"], ornaments: ["constellation", "flourish", "sparkles"], layouts: ["centered", "framed"], types: ["classic", "storybook"],
      scene: {ornament: "scene-wonder", palettes: ["inkblue", "parchment"]}},
  };
  const MOOD_ORDER = Object.keys(MOODS);
  /* The reading's lists, from the design "Quote cards: moods, tropes and
   * styles" (1 Dec 2026): 65 moods in eight families (how the passage feels;
   * later they set the sky, light and colour) and 108 tropes in twelve
   * groups (what is happening or where; later they set the place and the
   * details). A mood's row: id, name, its own time of day, the look that
   * draws it until the pictures are built from parts, and its words. A
   * trope's row: id, name, place or theme, the look its place leans to (sea,
   * forest, night, magic or none), and its words. Words are base forms; one
   * with a space or hyphen is a phrase. The design's ten words come first;
   * after them come words today's lists knew that none of the ten covered
   * ("creepy", "love", "funny"). */
  const FAMILIES = [
    {id: "wonder", name: "Wonder and thought", moods: [
      ["awe", "Awe", "day", "wonder", "vast, immense, endless, towering, majestic, glory, heavens, infinite, behold, horizon, grand, grandeur, splendid, splendour, magnificent, colossal, mighty, sublime, breathtaking, stupendous, tremendous, gigantic, soaring, cathedral, marvel, marvellous, marvelous, amaze, astound, spectacular, wondrous, awestruck, awe, overwhelming, boundless"],
      ["curiosity", "Curiosity", "dawn", "wonder", "wonder, why, perhaps, secret, mystery, riddle, clue, question, strange, imagine, curious, mysterious, puzzle, inquisitive, intrigue, nosy, peer, investigate, puzzling, enigma, unexplained, speculate, inquire, fascinate, interesting, snoop, pry, examine, inspect, wondering, curiosity, mystified, what if, how come, i wonder"],
      ["reverence", "Reverence", "dawn", "wonder", "holy, sacred, pray, worship, grace, blessed, hymn, divine, kneel, altar, sanctuary, saint, reverent, revere, prayer, solemn, hallowed, consecrated, pilgrim, pilgrimage, incense, venerate, humble, psalm, amen, heavenly, angel, angelic, choir, bowed his head, bowed her head"],
      ["contemplation", "Contemplation", "golden", "wonder", "ponder, consider, reflect, meaning, mind, thought, exist, self, notion, perhaps, muse, meditate, introspection, philosophy, philosopher, existence, consciousness, pensive, thoughtful, brood, mull, contemplate, ruminate, lost in thought, deep in thought, wondered whether, the meaning of"],
      ["enchantment", "Enchantment", "dusk", "magic", "enchanted, glimmer, shimmer, sparkle, glow, spellbound, dazzle, fairy, glitter, wonderland, twinkle, gleam, glint, iridescent, gossamer, ethereal, silvery, radiant, fairyland, fairy tale, moonbeam, stardust, unicorn, mystical, otherworldly, bewitching, magical light, enchanting, glittering"],
      ["bewilderment", "Bewilderment", "day", "wonder", "confused, baffled, dizzy, maze, spin, unreal, blur, puzzled, muddle, topsy-turvy, bewildered, perplexed, befuddle, flummox, disorient, daze, stun, mystify, bemused, confusion, gibberish, jumble, surprise, astonish, startle, gape, gawp, goggle, no idea, made no sense, what on earth"],
      ["discovery", "Discovery", "dawn", "wonder", "discover, explore, reveal, uncover, unknown, uncharted, chart, unearth, glimpse, eureka, decode, decipher, solve, breakthrough, invent, invention, experiment, explorer, expedition, excavate, unveil, stumble upon, found out, find out, figure out, figured out, came across"],
    ]},
    {id: "joy", name: "Joy and play", moods: [
      ["joy", "Joy", "day", "joy", "laugh, joy, happy, delight, smile, dance, sing, cheer, celebrate, grin, fun, glad, hooray, merry, funny, hilarious, lol, haha, lmao, cheerful, joyful, jolly, chuckle, rejoice, happiness, gleeful, glee, sunny, lighthearted, whoop, applause, applaud, clap, playful, amuse, enjoy, pleasure, pleased, wonderful, fantastic, laughing, burst out laughing, roared with laughter, beaming, beamed"],
      ["whimsy", "Whimsy", "day", "joy", "silly, odd, peculiar, giggle, nonsense, mischief, tickle, absurd, quirky, topsy-turvy, whimsical, zany, wacky, daft, loony, kooky, goofy, eccentric, bizarre, comical, outlandish, madcap, bonkers, barmy, dotty, nutty, fanciful, frivolous, jest, jester, prance, hiccup, wiggle, bounce, polka-dot, tutu, bonnet"],
      ["euphoria", "Euphoria", "day", "joy", "ecstatic, elated, thrill, soar, fly, rush, alive, giddy, exhilarate, wild, bliss, blissful, rapture, rapturous, overjoyed, jubilant, exultant, ecstasy, euphoric, buzz, heady, intoxicate, whirl, leap, exhilaration, on top of the world, cloud nine, over the moon, couldnt stop grinning"],
      ["contentment", "Contentment", "dusk", "fire", "content, cosy, snug, comfort, enough, tea, hearth, warm, blanket, home, satisfied, cozy, comfy, homely, pleasant, fireplace, armchair, cocoa, kettle, quilt, cushion, purr, toasty, crackle, soup, chocolate, well-fed, full and warm, by the fire"],
      ["mischief", "Mischief", "golden", "joy", "trick, prank, sneak, wink, scheme, cheeky, rascal, tease, plot, naughty, mischievous, impish, imp, sly, snigger, snicker, hoax, trickster, prankster, scamp, sneaky, devilish, troublemaker, misbehave, cunning plan, break the rules, against the rules, up to no good, sneaked out"],
      ["gratitude", "Gratitude", "dawn", "fire", "thank, grateful, gift, kind, kindness, generous, mercy, fortune, blessing, owe, thanks, thankful, appreciate, appreciative, indebted, gracious, generosity, charity, favour, favor, thank you, owe you, so grateful, cant thank"],
      ["relief", "Relief", "day", "joy", "relief, safe, finally, breathe, exhale, rescue, saved, at last, phew, unharmed, relieve, reassure, respite, reprieve, soothe, unscathed, intact, safe and sound, thank goodness, thank heavens, close call, narrow escape, sigh of relief, sighed with relief, weight off"],
      ["wry", "Wry humour", "day", "joy", "ironic, naturally, typical, sarcastic, deadpan, wry, of course, joke, quip, droll, irony, sardonic, sarcasm, witty, wit, snort, tongue-in-cheek, eyebrow, as usual, of all people, what a surprise, how convenient, how typical, fancy that"],
    ]},
    {id: "love", name: "Love and longing", moods: [
      ["tenderness", "Tenderness", "dawn", "love", "gentle, soft, tender, hold, hand, embrace, dear, care, sweet, cradle, heart, hug, fond, caress, nuzzle, cuddle, snuggle, nestle, gently, warmth, affection, affectionate, loving, lovingly, nurture, protective, held her close, held him close, kissed her forehead"],
      ["desire", "Desire", "dusk", "love", "want, desire, hunger, passion, touch, lips, crave, fever, skin, kiss, lust, sultry, sensual, seductive, seduce, tempt, temptation, flushed, intoxicating, longing gaze, want her, want him"],
      ["longing", "Longing", "dusk", "wonder", "yearn, long, miss, wish, far, distant, someday, away, return, homesick, longing, longed, hanker, homesickness, ache for, long for, longed for, far away, miss you, missed her, missed him, wished he could, wished she could, if only he could"],
      ["nostalgia", "Nostalgia", "golden", "fire", "remember, memory, childhood, once, used to, old, faded, photograph, years ago, summer, reminisce, recollect, recall, souvenir, keepsake, heirloom, scrapbook, album, yesteryear, bygone, olden, sepia, vintage, memories, good old days, back then, in those days, long ago, when i was young, when he was young, when she was little"],
      ["infatuation", "Infatuation", "dawn", "love", "blush, flutter, crush, gaze, glance, butterflies, shy, swoon, smitten, giddy, romance, romantic, besotted, enamoured, enamored, lovestruck, starry-eyed, admirer, admire, fall for, fell for, head over heels, fell in love, falling in love, couldnt stop thinking"],
      ["devotion", "Devotion", "night", "love", "devoted, faithful, forever, unwavering, loyal, cherish, adore, steadfast, constancy, till death, love, beloved, darling, sweetheart, loyalty, devote, dedication, adoration, true love, my love, with all my heart, by your side, never leave you, always love"],
      ["flirtation", "Flirtation", "golden", "love", "flirt, banter, wink, coy, tease, charm, grin, smirk, dare, dimple, flirty, coquettish, compliment, saucy, eyelash, lashes, beguile, alluring, allure, batted her eyelashes, sly smile"],
      ["heartbreak", "Heartbreak", "night", "sorrow", "heartbreak, shatter, leave, goodbye, betray, jilt, abandon, broken, cold, unloved, heartbroken, heartache, devastated, rejection, reject, dumped, breakup, broke up, break up, broken heart, left me, it over, never loved, broke her heart, broke his heart"],
      ["jealousy", "Jealousy", "dusk", "love", "jealous, envy, covet, rival, resent, possessive, spite, begrudge, green-eyed, green, envious, resentful, jealousy, sulk, pout, glower, unfair, not fair, green with envy, should have been me, why him, why her"],
      ["belonging", "Belonging", "dusk", "fire", "belong, together, kin, welcome, ours, family, tribe, embrace, home, accepted, community, clan, friendship, companionship, comrade, brotherhood, sisterhood, unity, fit in, one of us, felt at home, part of the family"],
    ]},
    {id: "sorrow", name: "Sorrow", moods: [
      ["grief", "Grief", "day", "sorrow", "grief, mourn, weep, tear, loss, gone, bury, sob, widow, farewell, cry, sorrow, tragic, grieve, bereaved, bereavement, lament, sorrowful, tearful, mournful, condolence, wept, inconsolable, passed away, never see her again, never see him again, burst into tears"],
      ["despair", "Despair", "day", "fear", "hopeless, despair, ruin, nothing, empty, void, abyss, futile, damned, end, desperate, desperation, misery, miserable, wretched, helpless, defeated, defeat, forsaken, give up, gave up, no hope, no way out, all is lost, what the point"],
      ["melancholy", "Melancholy", "golden", "sorrow", "sad, wistful, fade, autumn, sigh, grey, bittersweet, ache, dusk, rain, sadness, melancholy, gloom, gloomy, glum, sombre, somber, downcast, dejected, forlorn, morose, dreary, unhappy, drizzle, overcast, mope, heavy heart, heavy-hearted"],
      ["loneliness", "Loneliness", "dusk", "sorrow", "alone, lonely, solitary, nobody, isolated, apart, stranger, lone, empty, silence, lonesome, isolation, friendless, unwanted, ignored, unnoticed, deserted, all alone, by himself, by herself, on his own, on her own, no friends, left out, no one to talk to"],
      ["regret", "Regret", "dusk", "sorrow", "regret, if only, should have, mistake, sorry, undo, too late, remorse, blame, forgive, regretful, remorseful, apologise, apologize, apology, rue, repent, hindsight, shouldnt have, should never have, wish i had, wished he had, wished she had, take it back"],
      ["guilt", "Guilt and shame", "golden", "sorrow", "guilt, shame, ashamed, sin, fault, confess, stain, unworthy, disgrace, hide, guilty, shameful, embarrassed, embarrassment, humiliate, humiliation, mortified, sheepish, conscience, atone, culprit, wrongdoing, punish, punishment, my fault, his fault, her fault, your fault, in trouble, into trouble"],
      ["weariness", "Weariness", "day", "sorrow", "tired, weary, dull, bored, routine, exhausted, drag, tedium, monotony, numb, sleepy, drowsy, yawn, fatigue, fatigued, drained, listless, sluggish, slump, tiresome, boring, boredom, lethargy, worn out, fed up, sick of, tired of"],
      ["bittersweet", "Bittersweet", "dusk", "sorrow", "bittersweet, fleeting, poignant, wistful, sweet, farewell, ending, cherish, smile, tear, parting, half-smile, sad smile, smiled sadly, last time, one last, never again, end of an era, graduation, mixed feelings, tears of joy, sweet sorrow"],
      ["anguish", "Anguish", "dusk", "fear", "anguish, agony, torment, wail, howl, writhe, pain, suffer, unbearable, scream, anguished, excruciating, shriek, screech, moan, groan, whimper, hurt, injure, injury, wound, painful, torture, cried out, in pain"],
      ["bitterness", "Bitterness", "day", "sorrow", "bitter, resent, grudge, sour, spite, sneer, scorn, never forgive, cold, contempt, resentment, embittered, rancour, rancor, scowl, sullen, surly, snide, venom, venomous, spiteful, hostile, hostility, disdain, disdainful, contemptuous"],
    ]},
    {id: "fear", name: "Fear", moods: [
      ["dread", "Dread", "dusk", "fear", "dread, fear, afraid, terror, horror, tremble, shiver, nightmare, scream, ghost, scared, terrified, petrified, scary, spooky, eerie, creepy, creep, chilling, terrifying, frightening, frighten, horrible, spider, arachnid, haunting, dreadful, fearful, fright, alarm, horrify, terrify, shudder, quake, cower, quiver, chill, goosebumps, bloodcurdling, phantom, spectre, specter, wraith, skeleton, blood ran cold, hair stood on end, frozen with fear, spine-chilling"],
      ["menace", "Menace", "night", "fear", "evil, threat, cruel, sinister, lurk, hunt, prey, fang, claw, stalk, menacing, threaten, dangerous, danger, deadly, lethal, vicious, predator, snarl, growl, loom, malevolent, malice, wicked, villain, beware"],
      ["suspense", "Suspense", "dusk", "fear", "wait, still, silence, breath, listen, footstep, creak, sudden, hush, almost, tense, tension, silent, hesitate, tiptoe, motionless, on edge, not a sound, hold his breath, hold her breath, hold their breath, hold my breath, heart pounding, heart hammering"],
      ["revulsion", "Revulsion", "day", "fear", "rot, stench, flesh, maggot, vomit, decay, slime, gore, putrid, bile, disgust, disgusting, revolting, repulsive, repulse, nauseous, nausea, sickening, filthy, grimy, slimy, stink, reek, gross, yuck, grotesque, vile, rancid, mould, mold, fungus, pus, sewer, ooze, wart, felt sick"],
      ["paranoia", "Paranoia", "night", "fear", "watch, follow, suspect, spy, whisper, conspiracy, eyes, they know, trust, listen, suspicious, suspicion, distrust, mistrust, eavesdrop, furtive, shifty, being watched, being followed, over his shoulder, over her shoulder, behind his back, up to something, cant trust, dont trust"],
      ["panic", "Panic", "night", "fear", "panic, gasp, scramble, trapped, hurry, faster, pound, frantic, flee, adrenaline, frenzy, frenzied, hysteria, hysterical, stampede, run for it, ran for it, run for their lives, ran for their lives, heart racing, out of breath, flail"],
      ["uncanny", "The uncanny", "day", "fear", "uncanny, wrong, doll, mirror, double, mannequin, familiar, empty, smile, almost, weird, unnatural, doppelganger, reflection, puppet, waxwork, automaton, clockwork, porcelain, glassy, vacant, unblinking, lifelike, not right, something wrong"],
      ["foreboding", "Foreboding", "dusk", "fear", "omen, warning, ill, storm coming, thunder, soon, uneasy, forewarn, portent, sense, ominous, nervous, anxious, anxiety, worried, worry, apprehensive, apprehension, fret, unease, misgiving, premonition, foreshadow, harbinger, bad feeling, something terrible, dark clouds, storm clouds, raven, crow"],
      ["claustrophobia", "Claustrophobia", "night", "fear", "trapped, narrow, tight, buried, airless, crushing, tunnel, cramped, walls, suffocate, confined, enclosed, stifling, stuffy, smother, squash, wedged, dungeon, underground, closet, closing in, pressing in, locked in, no air, couldnt breathe"],
    ]},
    {id: "strength", name: "Strength and fire", moods: [
      ["hope", "Hope", "dawn", "fire", "hope, dawn, morning, rise, new, begin, spring, faith, promise, someday, hopeful, optimism, optimistic, encourage, encouragement, renewed, renewal, rebirth, fresh start, new beginning, start again, light at the end"],
      ["resolve", "Resolve", "dawn", "wonder", "must, will, swear, vow, duty, stand, endure, steady, oath, face, resolve, determined, determination, resolute, firm, grim, insist, persist, persistence, conviction, no matter what, whatever it takes, set his jaw"],
      ["defiance", "Defiance", "dusk", "fear", "never, refuse, defy, rise, fight, kneel, chain, free, truth, die for, defiant, rebel, resist, stubborn, obstinate, disobey, disobedience, insolent, insolence, how dare, stand up to, talk back, lifted his chin, unbowed, unbroken"],
      ["rage", "Rage", "dusk", "fear", "rage, fury, wrath, anger, hate, roar, blood, smash, curse, seethe, angry, furious, fuming, livid, enraged, irate, incensed, temper, tantrum, outrage, indignant, indignation, infuriate, slam, clench, fist, punch, hatred, hateful, lost his temper, lose his temper, red in the face, stormed off"],
      ["triumph", "Triumph", "day", "fire", "victory, win, triumph, glory, conquer, hail, prevail, banner, cheer, crown, triumphant, victorious, winner, trophy, medal, prize, success, succeed, successful, accomplish, achievement, we did it, punched the air"],
      ["courage", "Courage", "day", "wonder", "brave, courage, bold, fearless, charge, valiant, daring, step, forward, nerve, bravery, heroic, hero, heroine, gallant, intrepid, dauntless, plucky, mettle, guts, chivalry, chivalrous, risk, step forward, stood his ground, stand his ground, without fear"],
      ["pride", "Pride", "day", "fire", "proud, pride, honour, worthy, glory, noble, heritage, stand tall, dignity, ancestor, honor, dignified, respect, esteem, prestige, renowned, boast, brag, swagger, strut, smug, arrogant, arrogance, haughty, vain, vanity, conceited, show off, showing off, puffed out"],
      ["ambition", "Ambition", "dawn", "fire", "ambition, rise, climb, power, seize, aspire, conquer, empire, ruthless, throne, ambitious, aspiration, strive, greatness, powerful, fame, cunning, make a name"],
      ["endurance", "Endurance", "day", "sorrow", "endure, survive, march, bleed, hold, keep going, mud, carry, trudge, persevere, tough, resilient, resilience, grit, stamina, struggle, strain, toil, labour, labor, ordeal, press on, pressed on, carry on, carried on, one foot in front of the other, no matter how"],
      ["freedom", "Freedom", "day", "wonder", "free, freedom, unchained, unbound, wild, escape, horizon, fly, liberty, emancipate, liberate, liberation, independence, independent, unfettered, unleash, break free, set free, free at last, open sky, open road"],
    ]},
    {id: "calm", name: "Calm and drift", moods: [
      ["serenity", "Serenity", "dawn", "wonder", "calm, peace, still, quiet, rest, breeze, ease, tranquil, settle, sleep, asleep, peaceful, serene, placid, stillness, harmony, tranquility, tranquillity, relax, relaxed, unhurried, lull, meadow, pond, ripple, leisurely, idle, at peace, deep breath"],
      ["solitude", "Solitude", "dawn", "wonder", "solitude, alone, quiet, retreat, secluded, cabin, walk, still, hermit, peace, seclusion, recluse, privacy, hideaway, refuge, remote, isolated, to himself, to herself, peace and quiet"],
      ["dreaminess", "Dreaminess", "dusk", "night", "dream, drift, float, haze, doze, soft, cloud, wander, reverie, daydream, dreamy, trance, faraway, misty, mist, hazy, fog, foggy, absently, fantasy, languid, slumber, half asleep, lost in a dream"],
      ["anticipation", "Anticipation", "dawn", "wonder", "soon, tomorrow, eager, expect, await, ready, any moment, count, edge, almost, excited, excitement, exciting, impatient, restless, countdown, prepare, preparation, cant wait, couldnt wait, look forward, looking forward, any minute, first day, big day"],
      ["wanderlust", "Wanderlust", "golden", "wonder", "travel, wander, journey, roam, map, abroad, horizon, road, voyage, far, trek, hike, vagabond, wayfarer, drifter, backpack, destination, exotic, sightseeing, itinerary, set off, set out, see the world, distant lands, far-off lands"],
      ["innocence", "Innocence", "dawn", "joy", "child, innocent, naive, play, toy, pure, lullaby, lamb, giggle, wide-eyed, childlike, childish, kid, youngster, purity, trusting, cherub, playground, hopscotch, puppy, kitten, teddy, nursery, once upon a time, make-believe"],
    ]},
    {id: "cold", name: "Cold and hard", moods: [
      ["cynicism", "Cynicism", "night", "night", "liar, money, cheap, rotten, pretend, deal, game, sucker, whatever, racket, cynical, sceptical, skeptical, scoff, jaded, disillusioned, hypocrite, hypocrisy, fake, phony, swindle, crook, corrupt, corruption, bribe, greed, greedy, yeah right, who cares"],
      ["cruelty", "Cruelty", "day", "fear", "cruel, mock, torment, beg, whip, sneer, relish, savage, merciless, sadist, nasty, brutal, brutality, bully, taunt, jeer, ridicule, heartless, callous, pitiless, sadistic, inflict, gloat, laughed at, made fun of, make fun of, picked on, pick on"],
      ["decadence", "Decadence", "night", "night", "champagne, silk, velvet, jewel, excess, glitter, feast, wine, lavish, indulge, opulent, opulence, luxury, luxurious, extravagant, sumptuous, decadent, indulgence, gluttony, caviar, perfume, satin, lace, gilded, gilt, chandelier, goblet, ruby, emerald, sapphire, golden plate"],
      ["desolation", "Desolation", "day", "fear", "waste, ash, barren, dust, bone, bleak, wasteland, silence, nothing, grey, desolate, derelict, lifeless, wreckage, rubble, withered, wither, ashen, emptiness, nothing left, no one left, ghost town"],
      ["alienation", "Alienation", "night", "night", "outsider, stranger, hollow, numb, faceless, glass, crowd, apart, machine, detached, estranged, misfit, disconnected, detachment, indifferent, indifference, apathy, anonymous, robotic, cog, didnt belong, dont belong, out of place, nobody noticed, no one noticed, nobody cared"],
    ]},
  ];
  const TROPE_GROUPS = [
    {id: "epic", name: "Epic fantasy and myth", tropes: [
      ["throne", "Throne and crown", "place", "", "king, queen, throne, crown, reign, kingdom, empire, emperor, royal, tyrant, castle, turret, battlement, moat, drawbridge, prince, princess, royalty, monarch, majesty, sceptre, scepter, coronation, realm, duke, duchess, knight"],
      ["court", "The court", "place", "", "court, ball, gown, lady, lord, palace, gossip, intrigue, salon, curtsy, courtier, noble, nobleman, countess, baron, marquis, etiquette, masquerade, minuet, wig, scandal"],
      ["quest", "Quest", "place", "", "quest, journey, road, map, path, seek, travel, adventure, pass, wander, mission, companion, perilous, peril, artifact, artefact, amulet, talisman, grail, on a quest"],
      ["dragon", "Dragon", "place", "", "dragon, wyrm, scale, hoard, wing, flame, lair, beast, smoke, gold, talon, serpent, wyvern, drake, dragon egg, hatch, scaly, breathe fire"],
      ["ruins", "Ruins", "place", "", "ruin, fallen, ancient, crumble, temple, forgotten, dust, column, empire, relic, overgrown, ivy, archway, pillar, statue, monument, archaeologist, lost city"],
      ["fair-folk", "The fair folk", "place", "forest", "fae, elf, faerie, glamour, bargain, iron, changeling, revel, hollow, enchant, pixie, sprite, goblin, gnome, leprechaun, toadstool, fairy ring, hobgoblin, dryad, nymph, elfin"],
      ["gods", "Gods and temples", "place", "", "god, goddess, temple, offering, immortal, olympus, shrine, priest, oracle, divine, deity, pantheon, zeus, apollo, athena, odin, thor, myth, mythology, celestial, titan, demigod, nectar, ambrosia, thunderbolt"],
      ["underworld", "The underworld", "place", "", "underworld, hades, shade, styx, ferryman, descend, hell, below, souls, river, purgatory, limbo, cerberus, afterlife, netherworld, land of the dead"],
      ["magic", "Magic", "theme", "magic", "magic, spell, wand, wizard, witch, potion, enchant, charm, curse, rune, magical, sorcerer, sorcery, wizardry, witchcraft, broomstick, spellbook, incantation, jinx, conjure, summon, transfigure, transfiguration, sorceress, mage, warlock, wizarding, crystal ball, cast a spell, invisibility"],
      ["prophecy", "Prophecy", "theme", "night", "prophecy, foretell, fate, destiny, chosen, omen, oracle, seer, vision, star, prophesy, foresee, destined, fated, fortune teller, tarot, chosen one, soothsayer, divination"],
      ["dark-lord", "Dark lord", "theme", "", "tyrant, overlord, dominion, shadow, servant, minion, darkness, tower, master, obey, dark lord, dark magic, dark arts, dark forces, necromancer, fortress, citadel, tyranny"],
      ["curse", "Curse", "theme", "", "curse, hex, doom, spindle, thorn, bewitch, spell, bound, break, sleep, malediction, under a spell, spinning wheel, true love kiss, break the curse, broke the curse, pricked her finger"],
    ]},
    {id: "war", name: "War, history and power", tropes: [
      ["war", "War and siege", "place", "", "war, battle, siege, army, soldier, rampart, wall, spear, legion, march, warrior, troops, cavalry, infantry, regiment, shield, armour, armor, cannon, combat, skirmish, warfare, battlefield, catapult"],
      ["rebellion", "Rebellion", "place", "", "rebel, revolution, uprising, overthrow, resist, mob, barricade, riot, liberty, cause, revolt, insurrection, resistance, guerrilla, fight back, sedition, down with"],
      ["trenches", "The trenches", "place", "", "trench, shell, rifle, wire, gas, front, bayonet, sergeant, mud, artillery, no man land, sandbag, dugout, helmet, shellshock, shell-shocked, machine gun, grenade, barbed wire, over the top, poppy, armistice, battalion"],
      ["plague", "Plague", "place", "", "plague, fever, quarantine, pox, pestilence, sickness, cough, cure, cart, contagion, disease, epidemic, pandemic, outbreak, sick, sickly, illness, infection, physician, black death"],
      ["pirates", "Pirates", "place", "sea", "pirate, captain, plunder, cutlass, galleon, mutiny, rum, buccaneer, parrot, booty, jolly roger, skull and crossbones, plank, walk the plank, ahoy, matey, privateer, eyepatch, peg leg, crow nest, seadog"],
      ["empire", "Empire and conquest", "theme", "", "empire, conquer, colony, legion, tribute, province, conquest, emperor, invade, standard, imperial, empress, vassal, territory, frontier, governor, senate, caesar, centurion, annex, subjugate, roman"],
      ["duel", "Duel", "theme", "", "duel, sword, blade, challenge, steel, parry, opponent, pistol, second, honour, swordsman, rapier, pistols at dawn, ten paces, en garde, gauntlet, challenger, draw your"],
      ["sacrifice", "Sacrifice", "theme", "", "sacrifice, die for, price, offer, save, instead, altar, give, last, blood, martyr, martyrdom, selfless, gave his life, gave her life, give my life, lay down his life, in his place, in her place, take my place, instead of me"],
      ["spies", "Spies", "theme", "", "spy, agent, cipher, code, defect, handler, dossier, embassy, safehouse, double agent, espionage, undercover, informant, codename, secret agent, infiltrate, double-cross, disguise, decoy, top secret, binoculars"],
    ]},
    {id: "romance", name: "Romance", tropes: [
      ["wedding", "Wedding", "place", "", "wedding, bride, groom, vow, ring, altar, veil, aisle, toast, bouquet, marry, bridesmaid, best man, matrimony, marriage, newlyweds, honeymoon, engagement, fiance, fiancee, husband and wife"],
      ["summer-romance", "Summer romance", "place", "sea", "summer, beach, holiday, sand, swim, island, sunburn, boardwalk, waves, kiss, seaside, sundress, ice cream, fling, summer love, sunglasses, lifeguard, sunbathe, cove"],
      ["forbidden", "Forbidden love", "theme", "night", "forbidden, secret, lover, betrothed, star-crossed, elope, balcony, must not, heir, rival, illicit, taboo, clandestine, tryst, feud, not allowed, nobody must know, in secret"],
      ["enemies", "Enemies to lovers", "theme", "", "enemy, rival, insufferable, despise, argue, glare, loathe, infuriating, spar, truce, nemesis, foe, adversary, bicker, quarrel, squabble, irritate, annoying, annoy, cant stand, couldnt stand"],
      ["second-chance", "Second chance", "theme", "", "reunite, years later, old flame, return, never stopped, second chance, missed, rekindle, ex, reunion, after all these years, all these years, see you again, meet again, reconcile, reconciliation, start over, try again, redemption, redeem"],
      ["unrequited", "Unrequited love", "theme", "night", "unrequited, afar, pine, never know, hopeless, silent, unseen, watch, secret, ache, from afar, never told, in vain, just friends, only friends, never noticed"],
      ["courtship", "Courtship", "theme", "", "suitor, call, propose, bonnet, carriage, dance, chaperone, letter, ball, court, woo, courting, beau, dowry, matchmaker, eligible, promenade, this dance, calling on"],
    ]},
    {id: "mystery", name: "Mystery and crime", tropes: [
      ["city", "City streets", "place", "night", "city, street, alley, lamp, rain, taxi, neon, crowd, rooftop, bridge, avenue, boulevard, traffic, skyscraper, subway, pavement, sidewalk, streetlamp, lamppost, downtown, metropolis, tenement, apartment, bus, cab, london, paris, new york"],
      ["escape", "Escape", "place", "night", "escape, run, flee, chase, hide, cell, prison, bar, break, free, breakout, fugitive, runaway, break out, on the run, pursue, pursuit, pursuer, jail, jailer, slipped away, got away, evade, elude"],
      ["detective", "Detective", "place", "", "detective, inspector, clue, case, deduce, evidence, witness, interrogate, sleuth, magnifying, investigate, investigation, footprint, fingerprint, private eye, case closed, inquiry, deduction, magnifying glass"],
      ["courtroom", "Courtroom", "place", "", "trial, judge, jury, verdict, testify, guilty, innocent, defence, sentence, prosecutor, lawyer, attorney, barrister, solicitor, objection, your honour, your honor, gavel, acquit, acquittal, convict, lawsuit, accused, plea, not guilty, on trial"],
      ["small-town", "Small-town secrets", "place", "", "town, neighbour, gossip, porch, sheriff, diner, church, rumour, whisper, secret, suburb, suburban, lawn, cul-de-sac, townsfolk, villager, busybody, main street, the neighbours, the neighbors, everyone knew, parish"],
      ["murder", "Murder", "theme", "", "murder, killer, victim, weapon, alibi, suspect, motive, poison, stab, strangle, kill, murderer, homicide, assassin, assassinate, dead body, bloodstain, crime scene, foul play, who killed, manslaughter"],
      ["heist", "Heist", "theme", "night", "heist, vault, safe, crew, steal, diamond, alarm, getaway, loot, rob, thief, thieves, burglar, burglary, robbery, robber, pickpocket, break in, broke in, broken into, lockpick, stolen, stole"],
      ["missing", "Missing person", "theme", "forest", "missing, vanish, disappear, search, last seen, ransom, taken, abduct, poster, lost, nowhere to be found, no sign of, search party, manhunt, whereabouts, last saw, kidnap, kidnapper, disappearance, didnt come home"],
    ]},
    {id: "horror", name: "Horror and gothic", tropes: [
      ["haunted", "Haunted house", "place", "", "haunted, ghost, attic, corridor, portrait, whisper, manor, cellar, creak, candle, haunt, ghostly, apparition, spectre, specter, poltergeist, cobweb, gargoyle, tapestry, suit of armour, suit of armor, secret passage, hidden passage"],
      ["graveyard", "Graveyard", "place", "", "grave, tomb, cemetery, churchyard, headstone, crypt, coffin, epitaph, yew, buried, gravestone, gravedigger, mausoleum, sepulchre, catacomb, rest in peace, here lies, wreath, urn, ghoul"],
      ["asylum", "Asylum", "place", "", "asylum, ward, patient, straitjacket, sanatorium, orderly, padded, corridor, restraint, doctor, madhouse, lunatic, padded cell, electroshock, lobotomy, sedate, sedative, inmate, institution"],
      ["folk-horror", "Folk horror", "place", "", "harvest, wicker, maypole, pagan, ritual, field, mask, village, effigy, solstice, scarecrow, cornfield, druid, antler, standing stones, stone circle, the old ways, rite"],
      ["monster", "Monster", "theme", "forest", "monster, beast, creature, fang, claw, lurk, howl, wolf, troll, devour, ogre, behemoth, leviathan, hydra, kraken, hulking, three-headed, abomination, brute, fiend, yeti, cyclops, basilisk"],
      ["vampire", "Vampire", "theme", "night", "vampire, undead, bite, coffin, garlic, crypt, bat, nosferatu, stake, immortal, bloodsucker, dracula, cape, drink blood, fanged, transylvania"],
      ["werewolf", "Werewolf", "theme", "forest", "werewolf, wolf, howl, fur, transform, silver, full moon, beast, pack, change, lycanthrope, wolfish, snout, silver bullet, moonrise"],
      ["possession", "Possession", "theme", "", "demon, possess, exorcism, devil, ritual, pentagram, priest, hell, voice, levitate, demonic, satan, unclean spirit, holy water, crucifix, exorcist, the devil, speaking in tongues"],
      ["cult", "Cult", "theme", "", "cult, chant, robe, follower, ritual, worship, initiate, prophet, circle, offering, cultist, sect, zealot, fanatic, fanatical, brainwash, devotee, commune, acolyte, hooded"],
      ["cosmic", "Cosmic horror", "theme", "", "eldritch, abyss, ancient, madness, tentacle, beyond, unspeakable, void, cyclopean, stars, unknowable, nameless, gibbering, elder god, old ones, beyond the stars"],
    ]},
    {id: "scifi", name: "Science fiction", tropes: [
      ["space", "Space voyage", "place", "", "spaceship, starship, orbit, planet, hull, warp, airlock, crew, galaxy, launch, astronaut, cosmonaut, rocket, spacecraft, zero gravity, weightless, mission control, asteroid, nebula, deep space, light years, thruster, cockpit, satellite"],
      ["alien", "Alien world", "place", "", "alien, planet, moons, colony, terraform, crater, xeno, atmosphere, creature, biome, extraterrestrial, martian, ufo, flying saucer, two suns, red planet, strange world, spore"],
      ["dystopia", "Dystopia", "place", "", "regime, surveillance, citizen, curfew, ration, ministry, propaganda, district, state, control, totalitarian, authoritarian, oppressive, oppression, secret police, big brother, conformity, thought police, checkpoint, identity card, censor, censorship"],
      ["after-end", "After the end", "place", "", "wasteland, fallout, survivor, bunker, scavenge, infected, horde, apocalypse, collapse, ruin, post-apocalyptic, radiation, zombie, end of the world, end times, scavenger, gas mask, nuclear, contaminated"],
      ["cyberpunk", "Cyberpunk city", "place", "", "neon, hacker, chrome, implant, megacity, corporation, augment, net, data, synth, hologram, holographic, cyborg, virtual reality, cyberspace, neon sign, black market, megacorp, glitch, drone"],
      ["robots", "Robots and AI", "theme", "", "robot, android, machine, program, artificial, circuit, synthetic, algorithm, code, metal, robotic, mechanical, gears, artificial intelligence, servo, droid, circuitry, whirr, whir"],
      ["time-travel", "Time travel", "theme", "", "past, future, paradox, century, timeline, time machine, era, anachronism, chrono, epoch, back in time, through time, in the future, from the future, time loop, chronology, changed history, alter the past, time traveller, time traveler, hourglass"],
      ["first-contact", "First contact", "theme", "", "contact, signal, message, arrival, visitor, transmission, mothership, landing, beacon, language, first contact, we come in peace, take me to your leader, the visitors, radio telescope, not alone, ambassador, emissary"],
    ]},
    {id: "adventure", name: "Adventure and travel", tropes: [
      ["storm-sea", "Storm at sea", "place", "sea", "storm, ship, sail, gale, wreck, mast, sailor, tempest, deck, wave, hurricane, typhoon, squall, billow, capsize, overboard, rigging, rough seas, high seas, batten down, seasick"],
      ["exile", "Exile", "place", "", "exile, banish, outcast, wander, stranger, foreign, desert, far, alone, cast, deported, deport, banishment, cast out, driven out, sent away, never return, homeless, displaced, wanderer, outlaw, far from home"],
      ["castaway", "Castaway", "place", "sea", "castaway, stranded, raft, wreck, island, shore, palm, signal, coconut, marooned, desert island, shipwreck, shipwrecked, message in a bottle, lagoon, washed ashore, washed up, crusoe"],
      ["climb", "Mountain climb", "place", "", "summit, climb, peak, rope, cliff, ascent, altitude, crevasse, ridge, avalanche, mountaineer, climber, ice axe, crampon, base camp, sherpa, ledge, precipice, foothold, handhold, sheer drop, rockface, rock face"],
      ["desert", "Desert crossing", "place", "", "desert, dune, sand, camel, oasis, caravan, mirage, parched, scorch, nomad, cactus, scorpion, arid, bedouin, sandstorm, burning sand, thirst, sahara"],
      ["jungle", "Jungle", "place", "forest", "jungle, vine, canopy, machete, swamp, humid, parrot, temple, rainforest, mosquito, tropical, liana, monkey, jaguar, panther, undergrowth, thicket, orchid, toucan, piranha, steamy"],
      ["road-trip", "Road trip", "place", "", "highway, car, motel, drive, mile, gas, radio, diner, truck, freeway, road trip, windshield, back seat, hitchhike, hitchhiker, roadside, gas station, petrol station, interstate, convertible, pulled over, rest stop, van"],
      ["train", "Train journey", "place", "", "train, station, carriage, rail, platform, compartment, ticket, steam, locomotive, conductor, railway, railroad, dining car, the tracks, steam engine, train window, porter, luggage"],
      ["treasure", "Treasure hunt", "theme", "", "treasure, chest, gold, dig, buried, map, cave, clue, doubloon, x marks, riches, gem, ingot, bullion, pot of gold, pieces of eight, buried treasure, treasure chest"],
      ["hunt", "The hunt", "theme", "forest", "hunt, track, prey, bow, arrow, stag, trail, hound, quarry, trap, hunter, huntsman, crossbow, snare, scent, tracker, on the trail, on the scent, poacher"],
    ]},
    {id: "fairy", name: "Fairy tale and folklore", tropes: [
      ["woods", "Into the woods", "place", "forest", "woods, path, cottage, grandmother, basket, breadcrumb, wolf, lost, woodcutter, hood, forest, glade, bramble, briar, bough, twig, mossy, the trees, forest floor, dark forest, deep in the forest, between the trees, undergrowth"],
      ["witch", "Witch's cottage", "place", "forest", "witch, cauldron, gingerbread, broom, herb, crone, hag, brew, familiar, cat, cackle, black cat, pointed hat, eye of newt, gingerbread house, broomstick"],
      ["animals", "Talking animals", "place", "forest", "rabbit, fox, toad, mole, badger, burrow, riverbank, hedgehog, squirrel, mouse, otter, weasel, beaver, frog, robin, wren, vole, shrew, talking animals"],
      ["ball", "Midnight ball", "theme", "night", "midnight, slipper, pumpkin, godmother, gown, ball, stroke, transform, stepmother, carriage, masquerade, waltz, ballroom, glass slipper, the prince, tiara"],
      ["wish", "Wish and bargain", "theme", "night", "wish, bargain, price, genie, lamp, deal, wishes, grant, crossroads, devil, djinn, make a wish, three wishes, wishing well, shooting star, in exchange, at a price, deal with the devil, heart desire"],
      ["sea-folk", "Sea folk", "theme", "sea", "mermaid, siren, selkie, tail, pearl, deep, sing, lure, coral, drown, merman, mer, under the sea, kelp, seaweed, trident, the depths, fin, sea king, atlantis, nereid, sea witch"],
    ]},
    {id: "home", name: "Home, family and growing up", tropes: [
      ["school", "School", "place", "", "school, class, lesson, teacher, pupil, dormitory, exam, homework, term, headmaster, classroom, student, professor, lecture, detention, timetable, uniform, prefect, desk, blackboard, chalk, textbook, grade, tutor, schoolboy, schoolgirl, classmate, first year, first years, headmistress, common room, examination, staff room, school year"],
      ["road-home", "The road home", "place", "", "home, return, homecoming, hearth, welcome, threshold, village, gate, door, kin, homeward, way home, going home, back home, coming home, came home, home at last, long way home, on the way back"],
      ["family-home", "Family home", "place", "", "mother, father, kitchen, house, dinner, sister, brother, grandmother, parent, table, mum, mom, dad, daddy, aunt, uncle, cousin, nephew, niece, son, daughter, grandfather, granny, grandpa, grandma, living room, sitting room, front door, hallway, breakfast, dinner table, sofa, couch, bedroom"],
      ["summer-change", "Summer of change", "place", "", "summer, lake, bike, camp, friends, last summer, dock, firefly, swim, treehouse, that summer, summer holidays, summer vacation, end of summer, campfire, canoe, rope swing, growing up, grew up, teenager, adolescence, first kiss"],
      ["found-family", "Found family", "theme", "", "together, friend, family, brother, sister, belong, crew, fellowship, ours, kin, best friend, best friends, found family, like a brother, like a sister, like family, chosen family, misfits, stick together, stuck together, look out for each other"],
      ["orphan", "Orphan", "theme", "", "orphan, orphanage, adopt, foster, workhouse, parents, cupboard, aunt, uncle, guardian, foundling, no parents, lost his parents, lost her parents, parents died, never knew his, never knew her"],
      ["rivalry", "Rivalry and sport", "theme", "", "rival, compete, match, team, race, game, score, champion, coach, win, tournament, contest, competition, league, referee, umpire, stadium, the match, spectators, the stands, teammate, home team"],
      ["growing-old", "Growing old", "theme", "", "old, age, wrinkle, grandchild, years, frail, retire, cane, memory, elderly, aged, aging, ageing, old age, old man, old woman, grey-haired, white-haired, silver hair, pension, nursing home, grandparent, long life, grown old, growing old"],
      ["new-life", "New life", "theme", "", "baby, birth, born, newborn, cradle, pregnant, midwife, tiny, crib, infant, pregnancy, give birth, gave birth, nursery, lullaby, diaper, nappy, bassinet, christening, new baby, baby brother, baby sister, toddler, first steps"],
    ]},
    {id: "everyday", name: "Everyday and literary", tropes: [
      ["books", "Books and letters", "place", "", "book, page, letter, ink, library, write, read, story, quill, scroll, tale, pen, paper, author, reader, verse, poetry, novel, chapter, librarian, bookshelf, bookshop, bookstore, manuscript, parchment, diary, journal, notebook, newspaper, envelope, postcard, poet, writer, typewriter, mail, read aloud"],
      ["cafe", "Café", "place", "", "café, coffee, cup, waiter, espresso, croissant, terrace, table, latte, bistro, cafe, barista, cappuccino, coffee shop, pastry, bakery, muffin, mug, pub, inn, tavern"],
      ["office", "Office and work", "place", "", "office, desk, boss, meeting, deadline, job, cubicle, email, shift, colleague, workplace, manager, employee, paperwork, typist, nine to five, commute, promotion, salary, memo, photocopier, printer, coworker, conference room, briefcase"],
      ["hospital", "Hospital", "place", "", "hospital, doctor, nurse, ward, diagnosis, bed, surgery, pill, monitor, patient, infirmary, hospital wing, clinic, ambulance, stretcher, bandage, injection, medicine, medical, healer, sickbed, get well, matron"],
      ["faith", "Faith and doubt", "place", "", "faith, church, doubt, sin, soul, heaven, confess, pray, chapel, sermon, believer, belief, vicar, bible, scripture, gospel, congregation, mosque, synagogue, monk, nun, abbey, monastery, convent, lost his faith, atheist, agnostic"],
      ["new-country", "New country", "theme", "", "immigrant, border, passport, visa, accent, arrive, homeland, refugee, harbour, suitcase, emigrate, immigrate, migrant, emigrant, new world, new country, new land, foreign tongue, learn the language, citizenship"],
      ["hardship", "Hardship", "theme", "", "poor, hungry, rent, coin, debt, rags, factory, bread, starve, wage, poverty, penniless, beggar, famine, ragged, threadbare, slum, shabby, scrimp, make ends meet, poorhouse, eviction, evict, soup kitchen, patched, secondhand, second-hand"],
      ["wealth", "Wealth and class", "theme", "", "rich, fortune, estate, servant, inheritance, society, heir, butler, mansion, class, wealthy, millionaire, billionaire, aristocrat, aristocracy, upper class, posh, snob, snobbish, gentry, old money, heiress, the rich, yacht"],
      ["art", "Art and music", "theme", "", "paint, canvas, music, song, piano, violin, stage, poem, sculpt, melody, painter, painting, artist, sketch, gallery, museum, symphony, orchestra, concert, opera, ballet, dancer, guitar, flute, harp, sheet music, easel, sculpture, chord, tune, singer"],
      ["mind", "The mind", "theme", "", "mad, madness, insane, voices, mirror, fracture, delusion, therapist, breakdown, sanity, losing his mind, losing my mind, going mad, hallucinate, hallucination, psychiatrist, psychologist, therapy, in his head, inside her head, schizophrenia, amnesia, trauma, obsess, obsession, obsessive"],
    ]},
    {id: "nature", name: "Nature and seasons", tropes: [
      ["winter", "Endless winter", "place", "", "winter, snow, ice, frost, cold, freeze, blizzard, frozen, sleet, thaw, snowflake, snowfall, snowy, icy, frosty, icicle, sledge, sled, snowman, mitten, scarf, december, january, february, hibernate, snowball"],
      ["spring", "Spring", "place", "forest", "spring, blossom, thaw, bud, lamb, green, bloom, april, shoot, nest, springtime, daffodil, tulip, crocus, primrose, sprout, seedling, songbird, easter, new leaves"],
      ["summer-heat", "Summer heat", "place", "", "heat, sweltering, harvest, cicada, haze, dust, wheat, drought, scorching, noon, hot, sun, sunlight, sweat, sweaty, heatwave, heat wave, blazing sun, beating sun, sunshine, july, august, lemonade"],
      ["autumn", "Autumn", "place", "forest", "autumn, fallen leaves, apple, amber, harvest, bonfire, october, conker, maple, harvest moon, leaf, russet, acorn, chestnut, crisp, september, november, halloween, falling leaves, golden leaves, the leaves"],
      ["flood", "Flood", "place", "sea", "flood, deluge, levee, overflow, swollen, torrent, drown, submerge, inundate, water, dam, dyke, dike, burst its banks, waterlogged, soaked, sodden, high water, downpour, monsoon, the water rose"],
      ["wildfire", "Wildfire", "place", "", "wildfire, blaze, smoke, ash, ember, inferno, scorch, char, burn, firefighter, fire, flame, on fire, firestorm, smoulder, smolder, singe, burnt, went up in flames, burned down, burnt down"],
      ["garden", "Garden", "place", "forest", "garden, rose, bench, hedge, gardener, soil, path, greenhouse, trellis, bloom, flower, petal, flowerbed, flower bed, shrub, vegetable, vegetable patch, orchard, weeds, rake, watering can, gazebo, fountain, rose bush"],
      ["shore", "Calm shore", "place", "sea", "shore, tide, beach, shell, gull, lighthouse, pebble, surf, dune, bay, boat, seashore, coast, coastline, harbour, harbor, seagull, sandcastle, rock pool, driftwood, lapping"],
      ["wild-animals", "Wild animals", "theme", "forest", "wolf, fox, horse, deer, bear, owl, eagle, hare, stag, hawk, snake, boar, lion, tiger, elephant, lynx, falcon, moose, elk, bison, herd, flock, wildlife, boa, cobra, viper, gorilla, zoo"],
      ["night-sky", "Night sky", "theme", "night", "star, constellation, comet, galaxy, meteor, milky, telescope, sky, planet, moon, night, moonlight, starlight, starry, starlit, moonlit, astronomy, astronomer, cosmos, night sky, orion, aurora, eclipse, the stars"],
    ]},
    {id: "rites", name: "Rites and universal themes", tropes: [
      ["festival", "Festival", "place", "night", "festival, feast, fair, lantern, music, carnival, market, firework, parade, garland, christmas, halloween, celebration, festivity, festivities, decorations, tinsel, christmas tree, carol, bunting, birthday, presents, birthday cake, new year, midsummer"],
      ["funeral", "Funeral", "place", "", "funeral, mourner, burial, pyre, veil, wake, procession, bell, lily, coffin, casket, hearse, eulogy, in memory, memorial, black veil, dressed in black, interment, wreath, last respects, paid their respects, the deceased"],
      ["dinner", "Dinner party", "place", "", "dinner, guest, host, toast, wine, course, candle, seat, napkin, banquet, supper, meal, plate, roast, pudding, gravy, dessert, platter, carve, dine, dining, menu, cutlery, food, eat, ate, feast"],
      ["tea-party", "Tea party", "place", "", "tea, cake, teapot, saucer, hat, guest, scone, cup, biscuit, party, teacup, cup of tea, sandwich, crumpet, jam, afternoon tea, tablecloth, high tea, cucumber, teatime, tea time"],
      ["death", "Death", "theme", "", "death, die, dead, reaper, corpse, skull, mortal, scythe, perish, slain, mortality, fatal, deathly, deathbed, last breath, passed away, lay dead, killed, was killed, were killed"],
      ["betrayal", "Betrayal", "theme", "", "betray, traitor, lie, deceive, trust, false, knife, turn, sell, oath, traitorous, treachery, treacherous, backstab, stabbed in the back, double-cross, deceit, deception, two-faced, turncoat, broken promise, lied to, unfaithful, infidelity"],
      ["revenge", "Revenge", "theme", "", "revenge, vengeance, avenge, debt, repay, hunt, settle, owe, blood, grudge, vengeful, retribution, retaliate, retaliation, pay back, payback, get even, an eye for an eye, make them pay, make him pay, vendetta, settle the score, reckoning"],
      ["dawn-after", "Dawn after the dark", "theme", "", "dawn, sunrise, at last, over, survive, morning, light, end, breathe, clear, first light, after the storm, the storm passed, it was over, rebuild, aftermath, a new day, new dawn, the sun rose, sun came up, healing, heal, recovery"],
      ["chaos", "Chaos and farce", "theme", "", "chaos, mix-up, disaster, oops, ridiculous, mess, blunder, pandemonium, mayhem, slapstick, havoc, commotion, uproar, ruckus, rumpus, kerfuffle, all hell broke loose, shambles, fiasco, bedlam, helter-skelter, mishap, knocked over, crashed into, tumble, fell over, crash"],
    ]},
  ];
  const ORNAMENT_NAMES = ["sparkles", "moon", "leaves", "flowers", "hearts", "waves", "raindrops", "sun", "embers", "cobweb", "confetti", "flourish", "constellation", "bloom"];
  // The painted scenes, each only with the "painted" layout (and it only with them).
  const SCENE_NAMES = MOOD_ORDER.filter(m => MOODS[m].scene).map(m => MOODS[m].scene.ornament);
  const PAINTED = "painted";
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
  // List words far more often meant in their everyday sense ("long tables",
  // "her face", "the rest of them"): like the very common words above, they
  // count only inside a phrase ("at last", "years later"). Each comes up 1.5
  // times or more in 10,000 words of the test book, mostly not in its
  // list's sense.
  const EVERYDAY = new Set(("want face door hand turn give stand last long walk away call old watch second hold table end front course follow " +
    "enough new almost wait past thought voice bed gone years pass glass step light break run clear forward drive leave taken expect carry seat " +
    "safe match deep far lie touch change game arrive field age wrong soon instead edge ready rest kind sense care mind begin morning").split(" "));
  // "Harry's" Harry, "he'll" he, "we'd" we (not "hell", "wed"); "can't" cant.
  const bare = w => w.replace(/'(?:s|ll|d|re|ve|m)$/, "").replace(/'/g, "");
  function words(text) {
    return (String(text || "").toLowerCase().replace(/­/g, "").replace(/[’‘]/g, "'").match(/[a-zß-ɏ]+(?:'[a-z]+)?/g) || []).map(bare);
  }
  const inSet = (w, set) => forms(w).some(f => set.has(f));
  // Forms the rules below can't find: "dying" die, "fought" fight, "wolves"
  // wolf. "leaves" is the trees' (autumn), not leaving (heartbreak).
  const IRREGULAR = {dying: "die", lying: "lie", tying: "tie", laughter: "laugh", wrote: "write", written: "write", flew: "fly", fought: "fight",
    swore: "swear", sworn: "swear", bled: "bleed", wept: "weep", fled: "flee", knelt: "kneel", sang: "sing", sung: "sing", stole: "steal",
    stolen: "steal", hid: "hide", hidden: "hide", began: "begin", begun: "begin", drove: "drive", driven: "drive", won: "win", gave: "give",
    given: "give", broke: "break", sought: "seek", held: "hold", stood: "stand", spun: "spin", dug: "dig", froze: "freeze", dreamt: "dream",
    burnt: "burn", bitten: "bite", risen: "rise", forgave: "forgive", forgiven: "forgive", wolves: "wolf", knives: "knife", elves: "elf",
    mice: "mouse", children: "child", leaves: "leaf"};
  // Base forms to try: "spiders" spider, "trembling" tremble, "darker" dark,
  // "angrily" angry, "terribly" terrible.
  function forms(w) {
    if (Object.hasOwn(IRREGULAR, w)) return [w, IRREGULAR[w]];
    const out = [w], add = x => { if (x.length >= 3 && !out.includes(x)) out.push(x); };
    const undouble = x => { if (/([b-df-hj-np-tv-z])\1$/.test(x)) add(x.slice(0, -1)); };
    if (/ies$|ied$/.test(w)) add(w.slice(0, -3) + "y");
    if (/[sxz]es$|ches$|shes$/.test(w)) add(w.slice(0, -2));
    if (/[^s]s$/.test(w)) add(w.slice(0, -1));
    if (/ed$/.test(w)) { add(w.slice(0, -2)); add(w.slice(0, -1)); undouble(w.slice(0, -2)); }
    if (/ing$/.test(w)) { add(w.slice(0, -3)); add(w.slice(0, -3) + "e"); undouble(w.slice(0, -3)); }
    if (/ly$/.test(w)) add(w.slice(0, -2));
    if (/ily$|ier$/.test(w)) add(w.slice(0, -3) + "y");
    if (/iest$/.test(w)) add(w.slice(0, -4) + "y");
    if (/bly$/.test(w)) add(w.slice(0, -1) + "e");
    if (/est$/.test(w)) { add(w.slice(0, -3)); undouble(w.slice(0, -3)); }
    if (/er$/.test(w)) { add(w.slice(0, -2)); undouble(w.slice(0, -2)); }
    return out;
  }
  // Words a note uses about the writing: "the book", "the author".
  const WRITING = new Set("book read reader word page story letter write wrote written ink library tale pen quill paper poem poetry verse scroll author".split(" "));

  /* ---------- the reading: one mood, up to two tropes ---------- */
  const PASSAGE_MOODS = {}, TROPES = {};
  for (const f of FAMILIES) for (const [id, name, time, look, list] of f.moods)
    PASSAGE_MOODS[id] = {id, name, family: f.id, time, look, words: list.split(", "), trope: false};
  for (const g of TROPE_GROUPS) for (const [id, name, kind, lean, list] of g.tropes)
    TROPES[id] = {id, name, group: g.id, place: kind === "place", lean, words: list.split(", "), trope: true};
  const MOOD_IDS = Object.keys(PASSAGE_MOODS), TROPE_IDS = Object.keys(TROPES);
  const FAMILY_MOODS = Object.fromEntries(FAMILIES.map(f => [f.id, f.moods.map(m => m[0])]));
  // A tie between families goes to the stronger feeling.
  const FAMILY_ORDER = ["fear", "strength", "love", "sorrow", "cold", "joy", "wonder", "calm"];
  const TIMES = ["dawn", "day", "golden", "dusk", "night"];
  // Words that set the time of day; without them the mood's own time is used.
  const TIME_WORDS = new Map();
  for (const [time, list] of [["night", "night midnight nightfall moon moonlight moonlit star starlight starlit darkness"],
    ["dawn", "dawn sunrise daybreak morning"], ["dusk", "dusk twilight sunset evening"], ["day", "noon midday afternoon daylight"]]) for (const w of list.split(" ")) TIME_WORDS.set(w, time);
  // Plain places, for a passage no place trope sets; else open hills.
  const PLACE_WORDS = new Map();
  for (const [place, list] of [["forest", "forest woods wood woodland tree oak pine willow fern moss grove"], ["sea", "sea ocean lake"],
    ["river", "river stream brook"], ["mountain", "mountain peak"]]) for (const w of list.split(" ")) PLACE_WORDS.set(w, place);
  const PLACES = ["forest", "sea", "river", "mountain", "hills"];
  const PLACE_LEAN = {forest: "forest", sea: "sea", river: "sea"};
  // Death has no place of its own: "death on the ramparts" takes War's.
  const NO_SETTING = new Set(["death"]);
  // Every word and phrase, with the lists it is on. A very common word
  // (never, will) or an everyday one (long, face) counts only inside a
  // phrase ("never forgive").
  const WORD_LISTS = new Map(), PHRASES = new Map();
  for (const list of [...Object.values(PASSAGE_MOODS), ...Object.values(TROPES)]) for (const entry of list.words) {
    const parts = entry.split(/[\s-]+/);
    if (parts.length > 1) {
      const text = parts.join(" ");
      if (!PHRASES.has(parts[0])) PHRASES.set(parts[0], []);
      const at = PHRASES.get(parts[0]);
      let p = at.find(x => x.text === text);
      if (!p) { p = {text, words: parts, lists: []}; at.push(p); at.sort((a, b) => b.words.length - a.words.length); }
      if (!p.lists.includes(list)) p.lists.push(list);
    } else if (!STOP.has(entry) && !EVERYDAY.has(entry)) {
      if (!WORD_LISTS.has(entry)) WORD_LISTS.set(entry, []);
      if (!WORD_LISTS.get(entry).includes(list)) WORD_LISTS.get(entry).push(list);
    }
  }
  // The lists a word is on, through its first listed form: "spiders" spider.
  /* The lists a word is on: as written and as its first base form, both
   * ("stars" is on Cosmic, "star" on Night sky). `form` is the one it is
   * counted under, so "star" and "stars" share their two counts. */
  function listsOf(w) {
    const found = forms(w).filter(f => WORD_LISTS.has(f));
    if (!found.length) return null;
    const take = found[0] === w ? found.slice(0, 2) : found.slice(0, 1);
    return {form: take[take.length - 1], lists: [...new Set(take.flatMap(f => WORD_LISTS.get(f)))]};
  }
  const counts = () => ({mood: {}, trope: {}, why: {mood: {}, trope: {}}, time: [], place: []});
  function credit(c, list, amount, word) {
    const k = list.trope ? "trope" : "mood";
    c[k][list.id] = (c[k][list.id] || 0) + amount;
    const why = c.why[k][list.id] || (c.why[k][list.id] = []);
    if (!why.includes(word)) why.push(word);
  }
  const pointsIn = c => [...Object.values(c.mood), ...Object.values(c.trope)].reduce((s, v) => s + v, 0);
  /* Counts a text's words against every list, `weight` points a hit (the
   * note's words count double). A phrase ("die for") counts once, and its
   * words don't count again on their own; a word or phrase counts twice at
   * most. Notes the time-of-day and place words too. Returns the words no
   * list knows, for the dictionary. */
  function tally(text, weight, c) {
    const ws = words(text), seen = new Map(), unknown = [];
    const follows = (i, x) => ws[i] !== undefined && forms(ws[i]).includes(x);
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      const phrase = forms(w).flatMap(f => PHRASES.get(f) || []).find(p => p.words.slice(1).every((x, j) => follows(i + 1 + j, x)));
      const found = phrase ? null : listsOf(w);
      const key = phrase ? phrase.text : found?.form;
      if (key) {
        const n = (seen.get(key) || 0) + 1; seen.set(key, n);
        if (n <= 2) for (const list of (phrase || found).lists) credit(c, list, weight, phrase ? phrase.text : w);
        if (phrase) i += phrase.words.length - 1;
      } else if (w.length >= 5 && !STOP.has(w) && !inSet(w, EVERYDAY) && !unknown.includes(w)) unknown.push(w);
    }
    for (const w of ws) {
      const t = forms(w).find(f => TIME_WORDS.has(f)), p = forms(w).find(f => PLACE_WORDS.has(f));
      for (let k = 0; k < weight; k++) { if (t) c.time.push(TIME_WORDS.get(t)); if (p) c.place.push(PLACE_WORDS.get(p)); }
    }
    return unknown;
  }
  /* The offline dictionary (BookshelfNative.define, parsed) for words no
   * list knows, the longest first, `limit` at most and from a `budget`
   * shared by the note and the passage: the word's base form counts as that
   * word; else each list one of its meanings is on gets half. */
  function lookUp(c, unknown, define, budget, limit, weight) {
    if (typeof define !== "function") return;
    const asked = unknown.slice().sort((a, b) => b.length - a.length).slice(0, Math.max(0, Math.min(limit, budget.left)));
    budget.left -= asked.length;
    for (const w of asked) {
      let found = null; try { found = define(w); } catch (_) { found = null; }
      if (!found || !Array.isArray(found.entries)) continue;
      const groups = [found, ...(Array.isArray(found.forms) ? found.forms : [])];
      const base = groups.slice(1).map(g => listsOf(String(g.entries?.[0]?.w || g.word || "").toLowerCase())).find(Boolean);
      if (base) { for (const list of base.lists) credit(c, list, weight, w); continue; }
      const meant = new Set();
      for (const g of groups) for (const e of (g.entries || []).slice(0, 2)) for (const s of (e.s || []).slice(0, 2))
        for (const m of words(s)) listsOf(m)?.lists.forEach(list => meant.add(list));
      for (const list of meant) credit(c, list, weight / 2, w);
    }
  }
  // The most frequent of a list, the first on a tie.
  function mostOf(list) {
    let best = null, most = 0;
    for (const x of list) { const k = list.filter(y => y === x).length; if (k > most) { best = x; most = k; } }
    return best;
  }
  /* The reader's note: what it says about the passage. Words of praise
   * ("beautiful", "love this"), of feeling ("chills", "cried", 😭) and about
   * the writing ("the prose", "this line", "the author") are signals of their
   * own; the rest is counted (double) into `c`, with up to 3 dictionary
   * lookups. A word the note quotes is the passage's, not the note's: it
   * may become the accent. */
  function readNote(note, define, budget, c) {
    const text = tidy(note);
    const quoted = [], said = {praise: false, feel: FEEL_EMOJI.test(text), prose: false};
    let body = text.replace(QUOTED, (all, lead, word) => { quoted.push(bare(word.toLowerCase().replace(/[’‘]/g, "'"))); return lead + " "; });
    body = body.replace(LOVE_THIS, () => { said.praise = true; return " "; });
    const kept = [];
    for (const w of words(body)) {
      if (inSet(w, PROSE) || inSet(w, WRITING)) said.prose = true;
      else if (inSet(w, FEEL)) said.feel = true;
      else if (inSet(w, PRAISE)) said.praise = true;
      else kept.push(w);
    }
    const before = pointsIn(c);
    if (kept.length) lookUp(c, tally(kept.join(" "), 2, c), define, budget, 3, 2);
    return {...said, quoted, empty: !text, counted: pointsIn(c) > before};
  }
  // The mood that leads a book's other cards (`earlier`: their moods, in
  // book order): the most frequent, the first on a tie.
  function bookMood(earlier) {
    return mostOf(Array.isArray(earlier) ? earlier.filter(m => typeof m === "string" && Object.hasOwn(PASSAGE_MOODS, m)) : []);
  }
  // The look that draws a reading until pictures are built from parts: the
  // mood's own, except that a calm or thoughtful one (Wonder's path, Warm's
  // sun) gives way to a sea or forest setting, a trope's magic, or the night.
  const GIVES_WAY = new Set(["wonder", "fire"]);
  function lookOf(read) {
    const own = PASSAGE_MOODS[read.mood].look;
    if (!GIVES_WAY.has(own)) return own;
    const lean = [read.setting, ...read.tropes].map(s => TROPES[s]?.lean || PLACE_LEAN[s] || "").find(Boolean);
    return lean || (read.time === "night" ? "night" : own);
  }
  /* What the card is about. The note's words count double. The mood family
   * with the most points wins, then its strongest mood if that has 2 points
   * (else the next family's); another mood with 60% of its points tints the
   * sky (`second`). Up to two tropes with 2 points each; the strongest place
   * trope sets the setting, else a theme trope's, else place words, else
   * open hills. Time words set the time, else the mood's own. "?" leans to
   * Curiosity, "!" to Joy, or to Rage when Rage already leads. With no mood
   * at 2 points the card takes the mood that leads the book's other cards,
   * or Serenity (`weak`). A note that only praises the passage makes a quiet
   * card: for the words, or for the feeling if the note shows one or the
   * passage leans to love, sorrow, joy or fear. */
  function readPassage(passage, note, define, earlier) {
    const budget = {left: 6}, c = counts();
    const n = readNote(note, define, budget, c);
    lookUp(c, tally(passage, 1, c), define, budget, 6, 1);
    const pts = id => c.mood[id] || 0, said = id => (c.why.mood[id] || []).length;
    const order = (a, b) => pts(b) - pts(a) || said(b) - said(a) || MOOD_IDS.indexOf(a) - MOOD_IDS.indexOf(b);
    const count = re => (passage.match(re) || []).length;
    const bang = Math.min(1.5, count(/!/g) * 0.5), asks = Math.min(1.5, count(/\?/g) * 0.75);
    if (bang) { const lead = MOOD_IDS.filter(said).sort(order)[0] === "rage" ? "rage" : "joy"; c.mood[lead] = pts(lead) + bang; }
    if (asks) c.mood.curiosity = pts("curiosity") + asks;
    let mood = null;
    const families = FAMILY_ORDER.map(f => [f, FAMILY_MOODS[f].reduce((s, id) => s + pts(id), 0)]).sort((a, b) => b[1] - a[1]);
    for (const [f, total] of families) {
      const top = total ? FAMILY_MOODS[f].filter(said).sort(order)[0] : null;
      if (top && pts(top) >= 2) { mood = top; break; }
    }
    const weak = !mood;
    if (weak) mood = bookMood(earlier) || "serenity";
    const second = weak ? null : MOOD_IDS.filter(id => id !== mood && said(id) && pts(id) >= 0.6 * pts(mood)).sort(order)[0] || null;
    const tp = id => c.trope[id] || 0, tsaid = id => (c.why.trope[id] || []).length;
    const tropes = TROPE_IDS.filter(id => tp(id) >= 2 && tsaid(id))
      .sort((a, b) => tp(b) - tp(a) || tsaid(b) - tsaid(a) || TROPES[b].place - TROPES[a].place || TROPE_IDS.indexOf(a) - TROPE_IDS.indexOf(b)).slice(0, 2);
    const setting = tropes.find(id => TROPES[id].place) || tropes.find(id => !NO_SETTING.has(id)) || mostOf(c.place) || "hills";
    const timeWord = mostOf(c.time);
    const read = {mood, ...(second ? {second} : {}), tropes, setting, time: timeWord || PASSAGE_MOODS[mood].time, ...(weak ? {weak: true} : {})};
    const look = lookOf(read), lean = !weak && FEELINGS.includes(look) ? look : null;
    const praiseOnly = !n.empty && !n.counted && (n.praise || n.feel || n.prose);
    return {read, look, lean, why: weak ? [] : (c.why.mood[mood] || []).slice(0, 3), timeWord, quoted: n.quoted,
      quiet: praiseOnly ? (n.prose ? "prose" : n.feel || lean ? "emotional" : "prose") : null,
      ranked: MOOD_IDS.filter(id => said(id) && pts(id) >= 1).sort(order), scores: {mood: c.mood, trope: c.trope}, whys: c.why};
  }
  // The reading for another mood of the same passage (for Shuffle).
  function readFor(r, mood) {
    return mood === r.read.mood ? r.read : {mood, tropes: r.read.tropes, setting: r.read.setting, time: r.timeWord || PASSAGE_MOODS[mood].time};
  }
  /* The one word in the accent colour: a word the note quotes from the
   * passage; else, in a passage of up to 40 words, the one passage word that
   * carries the card's mood (none if two or more do). A quiet card for the
   * words takes only a quoted word. */
  function keyWord(passage, r, mood, quiet) {
    const pw = words(passage);
    for (const q of r.quoted) if (pw.includes(q)) return q;
    if (pw.length > 40 || !mood || quiet === "prose") return null;
    const carriers = [...new Set(pw.filter(w => listsOf(w)?.lists.includes(PASSAGE_MOODS[mood])))];
    return carriers.length === 1 && carriers[0].length <= 40 ? carriers[0] : null;
  }
  /* The brief for a passage and the reader's note (`opts.note`). `shuffle`
   * 0 is the rules' own choice; each higher number is another design for the
   * same passage and note, the same every time, and never the same design
   * twice in a row. With `opts.book` every card has the book's colours;
   * `opts.earlier` is the moods of the book's other cards. */
  function brief(text, opts = {}) {
    const passage = tidy(text), r = {...readPassage(passage, opts.note || "", opts.define, opts.earlier), book: !!opts.book};
    const k = Math.max(0, Math.floor(opts.shuffle || 0));
    // A long passage has no room for ornaments scattered round it.
    const fit = (layout, quiet) => (passage.length > 320 && layout === "scatter" ? (quiet ? "centered" : "framed") : layout);
    const seed = hash(passage), look = MOODS[r.look];
    const first = r.quiet ? quietCard(passage, r, seed, fit)
      : look.scene ? sceneCard(passage, r, r.read, r.look, look.scene.palettes[0], look.scene.ornament, PAINTED, look.types[0], seed, r.why)
      : sceneCard(passage, r, r.read, r.look, look.palettes[0], look.ornaments[0], fit(look.layouts[0]), look.types[0], seed, r.why);
    if (!k) return first;
    let previous = first;
    for (let i = 1; i <= k; i++) previous = another(passage, r, previous, i, fit);
    return previous;
  }
  function sceneCard(passage, r, read, look, palette, ornament, layout, type, seed, why) {
    const accent = keyWord(passage, r, read.weak ? null : read.mood, null);
    return {v: 1, mood: look, palette: r.book ? "book" : palette, ornament, layout, type, seed, why, read, ...(accent ? {accent} : {})};
  }
  function quietCard(passage, r, seed, fit) {
    const q = QUIET[r.quiet], accent = keyWord(passage, r, r.lean ? r.read.mood : null, r.quiet);
    const palettes = r.quiet === "emotional" && (r.lean === "love" || r.lean === "joy") ? ["rose", "parchment", "dusk"] : q.palettes;
    return {v: 1, mood: r.lean || "classic", palette: r.book ? "book" : palettes[0], ornament: "bloom", layout: fit(QUIET_LAYOUTS[0], true),
      type: q.types[0], seed, why: [], read: r.read, quiet: r.quiet, ...(accent ? {accent} : {})};
  }
  // Shuffle: mostly the passage's own mood in another design, else another
  // mood its words point to, now and then any mood. Never a quiet card.
  function another(passage, r, previous, i, fit) {
    const rnd = random(hash(passage) ^ Math.imul(i, 0x9e3779b9));
    const own = r.read.mood, ranked = r.ranked.filter(m => m !== own);
    for (let tries = 0; tries < 12; tries++) {
      const x = rnd();
      const mood = x < 0.55 ? own : ranked.length && x < 0.9 ? pick(ranked, rnd) : pick(MOOD_IDS, rnd);
      const read = readFor(r, mood), lookName = lookOf(read), look = MOODS[lookName], why = mood === own ? r.why : [];
      // A look with a scene is painted about half the time.
      const next = look.scene && rnd() < 0.5
        ? sceneCard(passage, r, read, lookName, pick(look.scene.palettes, rnd), look.scene.ornament, PAINTED, pick(look.types, rnd), Math.floor(rnd() * 4294967296), why)
        : sceneCard(passage, r, read, lookName, pick(look.palettes, rnd), pick(look.ornaments, rnd), fit(pick(LAYOUTS, rnd)), pick(look.types, rnd),
          Math.floor(rnd() * 4294967296), why);
      // The book's colours stay; then the type is the third thing that can change.
      const changed = (r.book ? ["ornament", "layout", "type"] : ["palette", "ornament", "layout"]).filter(f => next[f] !== previous[f]).length;
      if (changed >= 2 || (changed === 1 && tries > 8)) return next;
    }
    return {...previous, seed: (previous.seed + 1) >>> 0};
  }
  // The reading in a brief: known mood and tropes, a setting and a time.
  function validRead(x) {
    return !!x && typeof x === "object" && !Array.isArray(x) && Object.hasOwn(PASSAGE_MOODS, x.mood) &&
      (x.second === undefined || (Object.hasOwn(PASSAGE_MOODS, x.second) && x.second !== x.mood)) &&
      Array.isArray(x.tropes) && x.tropes.length <= 2 && x.tropes.every(t => typeof t === "string" && Object.hasOwn(TROPES, t)) && new Set(x.tropes).size === x.tropes.length &&
      (Object.hasOwn(TROPES, x.setting) || PLACES.includes(x.setting)) && TIMES.includes(x.time) && (x.weak === undefined || x.weak === true);
  }
  // A brief of the fixed format, from the rules or (later) an LLM.
  function valid(b) {
    return !!b && typeof b === "object" && !Array.isArray(b) && b.v === 1 && Object.hasOwn(MOODS, b.mood) &&
      (Object.hasOwn(PALETTES, b.palette) || b.palette === "book") && Object.hasOwn(TYPES, b.type) &&
      ((ORNAMENT_NAMES.includes(b.ornament) && LAYOUTS.includes(b.layout)) || (SCENE_NAMES.includes(b.ornament) && b.layout === PAINTED)) &&
      Number.isSafeInteger(b.seed) && b.seed >= 0 && b.seed < 4294967296 &&
      (b.why === undefined || (Array.isArray(b.why) && b.why.length <= 5 && b.why.every(w => typeof w === "string" && w.length <= 40))) &&
      (b.read === undefined || validRead(b.read)) &&
      (b.quiet === undefined || Object.hasOwn(QUIET, b.quiet)) && (b.accent === undefined || (typeof b.accent === "string" && /^[a-zß-ɏ]{1,40}$/.test(b.accent)));
  }
  // What the editor says under the card, the mood first so a narrow screen
  // keeps it: "Defiance · from “rise”, “truth”, “die for”",
  // "Just beautiful · the feeling", "Shuffled · Night".
  function label(b, shuffled) {
    const name = b.quiet ? "Just beautiful" : PASSAGE_MOODS[b.read?.mood]?.name || MOODS[b.mood]?.name || "";
    if (shuffled) return `Shuffled · ${name}`;
    if (b.quiet) return `Just beautiful · ${b.quiet === "prose" ? "the words" : "the feeling"}`;
    return b.why?.length ? `${name} · from ${b.why.map(w => `“${w}”`).join(", ")}` : name;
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
  function frameOf(layout, W, H, ornament) {
    const side = Math.round(W * (layout === "framed" ? 0.13 : layout === "scatter" ? 0.12 : 0.1));
    const top = Math.round(H * (layout === "band" ? 0.19 : layout === "centered" ? 0.2 : 0.14));
    const bottom = Math.round(H * (layout === "band" ? 0.19 : 0.13));
    // A bloom needs the right-hand quarter of the card: the words keep left of it.
    if (ornament === "bloom") return {x: Math.round(W * 0.1), y: top, w: Math.round(W * 0.64), h: H - top - bottom};
    return {x: side, y: top, w: W - 2 * side, h: H - top - bottom};
  }
  /* A painted card: where the painting goes (`panel`, {x0, y0, x1, y1, w, h})
   * and where the words go (`box`), for each way of sharing the card.
   *   panel: the painting right of the words (the wide card only);
   *   band:  the painting across the top, the words across the full width below;
   *   veil:  the painting fills the card, the words over a pale veil. */
  const PAINTINGS = ["panel", "band", "veil"];
  const PANEL_LEAST = 44, BAND_LEAST = 40;   // the smallest type for the words beside or under a painting
  function paintFrame(kind, W, H, roomy) {
    const m = Math.round(Math.min(W, H) * 0.05), wide = W > H, square = W === H;
    const area = (x0, y0, x1, y1) => ({x0, y0, x1, y1, w: x1 - x0, h: y1 - y0});
    const box = (x, y, w, h) => ({x: Math.round(W * x), y: Math.round(H * y), w: Math.round(W * w), h: Math.round(H * h)});
    if (kind === "panel") return {panel: area(Math.round(W * 0.545), m, W - m, H - m), box: box(0.085, 0.1, 0.4, 0.8)};
    if (kind === "band") return {panel: area(m, m, W - m, Math.round(H * (square ? 0.46 : 0.42))),
      box: wide ? box(0.085, 0.51, 0.83, 0.43) : square ? box(0.1, 0.52, 0.8, 0.41) : box(0.1, 0.48, 0.8, 0.45)};
    // The veil's words keep to the lower part and the middle, so the top of the
    // painting shows whole and the rest round them; only a passage that fits
    // nowhere else takes nearly all of the card (`roomy`).
    const frame = roomy ? (wide ? box(0.1, 0.12, 0.8, 0.76) : box(0.12, 0.1, 0.76, 0.8)) : wide ? box(0.12, 0.3, 0.76, 0.6) : square ? box(0.13, 0.3, 0.74, 0.6) : box(0.13, 0.28, 0.74, 0.64);
    return {panel: area(m, m, W - m, H - m), box: frame};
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
    const attempt = (shape, size, paint, roomy) => {
      const pf = paint ? paintFrame(paint, shape.w, shape.h, roomy) : null, box = pf ? pf.box : frameOf(b.layout, shape.w, shape.h, b.ornament);
      ctx.font = font(type.text, size);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      const lines = wrap(ctx, passage, box.w), lh = Math.round(size * 1.38);
      const capSize = Math.max(20, Math.min(28, Math.round(size * 0.44)));
      const caption = fitCaption(ctx, type, card, box.w - markOf(capSize).room, capSize);   // the swirl follows the caption
      const gap = Math.round(size * 0.95) + 4, capH = Math.round(caption.size * 1.4);   // room for the swirl, which stands a little below the letters
      const quote = b.layout === "centered" ? Math.round(size * 1.1) : 0;
      return {shape, box, size, lines, lh, caption, gap, capH, quote, height: quote + lines.length * lh + gap + capH, paint: paint || null, panel: pf ? pf.panel : null};
    };
    const fits = a => a.height <= a.box.h;
    // Too long for any card: the tall card at the smallest size, the passage cut short with "…".
    const cut = a => {
      ctx.font = font(type.text, MIN_SIZE);
      const room = Math.max(1, Math.floor((a.box.h - a.quote - a.gap - a.capH) / a.lh));
      if (a.lines.length > room) {
        const lines = a.lines.slice(0, room);
        let last = lines[room - 1];
        while (last.length > 1 && ctx.measureText(last + "…").width > a.box.w) last = last.replace(/\s*\S+$/, "") || last.slice(0, -1);
        lines[room - 1] = last.replace(/[\s,;:.—-]+$/, "") + "…";
        a.lines = lines; a.height = a.quote + lines.length * a.lh + a.gap + a.capH;
      }
      return a;
    };
    if (b.layout === PAINTED) {
      // The words come first. Near a painting they are set a little smaller,
      // so the picture leads, but never below a good size: beside the
      // painting on the wide card, else under a band of it on any card.
      const most = shape => Math.round(shape.max * 0.375) * 2;
      for (const [paint, least, shapes] of [["panel", PANEL_LEAST, SHAPES.slice(0, 1)], ["band", BAND_LEAST, SHAPES]])
        for (const shape of shapes)
          for (let size = most(shape); size >= least; size -= 2) { const a = attempt(shape, size, paint); if (fits(a)) return place(ctx, b, a, false); }
      // A long passage: the painting fills the card behind a veil, the words
      // as large as any shape of card allows.
      for (const roomy of [false, true])   // the roomy veil only once the words are at their smallest
        for (let size = roomy ? MIN_SIZE : Math.max(...SHAPES.map(most)); size >= MIN_SIZE; size -= 2)
          for (const shape of SHAPES) if (size <= most(shape)) { const a = attempt(shape, size, "veil", roomy); if (fits(a)) return place(ctx, b, a, false); }
      return place(ctx, b, cut(attempt(SHAPES[2], MIN_SIZE, "veil", true)), true);
    }
    // Rather than very small type a passage moves to a squarer card.
    for (const shape of SHAPES)
      for (let size = shape.max; size >= MIN_SIZE; size -= 2) { const a = attempt(shape, size); if (fits(a)) return place(ctx, b, a, false); }
    return place(ctx, b, cut(attempt(SHAPES[2], MIN_SIZE)), true);
  }
  // The swirl after the caption: nearly twice as tall as its letters, a little apart.
  function markOf(capSize) {
    const size = Math.round(capSize * 1.8), gap = Math.round(capSize * 0.55);
    return {size, gap, room: size + gap};
  }
  // Where each line goes: the words and caption centred as a block in the frame.
  function place(ctx, b, a, truncated) {
    const type = TYPES[b.type], left = b.layout === "scatter" || b.layout === PAINTED;
    ctx.font = font(type.text, a.size);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    const top = Math.round(a.box.y + (a.box.h - a.height) / 2) + a.quote;
    const widths = a.lines.map(l => ctx.measureText(l).width);
    const textW = Math.max(0, ...widths);
    setCaption(ctx, type, a.caption.size);
    const capW = ctx.measureText(a.caption.text).width, mk = markOf(a.caption.size), rowW = capW + mk.room, blockW = Math.max(textW, rowW);
    // Flush-left words start at the frame's edge; over a veil the block of them sits in the middle.
    const x0 = a.paint === "veil" ? Math.round(a.box.x + (a.box.w - blockW) / 2) : a.box.x;
    const lines = a.lines.map((text, i) => ({text, w: widths[i], x: left ? x0 : a.box.x + (a.box.w - widths[i]) / 2, y: top + i * a.lh}));
    const capY = top + a.lines.length * a.lh + a.gap, capX = left ? x0 : a.box.x + (a.box.w - rowW) / 2;
    const caption = {text: a.caption.text, size: a.caption.size, w: capW, x: capX, y: capY};
    const mark = {x: capX + capW + mk.gap, y: capY + a.caption.size * 0.5 - mk.size / 2, size: mk.size};
    const blockX = left ? x0 : a.box.x + (a.box.w - blockW) / 2;
    return {width: a.shape.w, height: a.shape.h, shape: a.shape.name, size: a.size, lineHeight: a.lh, lines, caption, mark, truncated, box: a.box,
      text: {x: left ? x0 : a.box.x + (a.box.w - textW) / 2, y: top, w: textW, h: a.lines.length * a.lh},
      block: {x: blockX, y: top - a.quote, w: blockW, h: a.height}, quote: a.quote, paint: a.paint, panel: a.panel};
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
  /* The quiet card's ornament, in watercolour: two colours bleeding into
   * each other in one corner, a smaller wash in the opposite one, drops
   * round the first; each made smaller until it clears the words. */
  function blooms(ctx, W, H, keep, P, rnd) {
    // The main bloom on the right (the words keep left of it), low or high; a smaller wash opposite.
    const m = Math.min(W, H), low = rnd() < 0.7, spots = low ? [[1, 1], [0, 0]] : [[1, 0], [0, 1]];
    const L = layerOver({x: 0, y: 0, w: W, h: H}, WASH), c1 = toneOf(P.accent, 68, 0.9, 55), c2 = toneOf(P.accent2, 74, 0.8, 45);
    const blob = (c, n) => Array.from({length: n}, (_, i) => { const a = (i / n) * Math.PI * 2; return [c.x + Math.cos(a) * c.r * (0.8 + rnd() * 0.4), c.y + Math.sin(a) * c.r * (0.8 + rnd() * 0.4), 0.7]; });
    let n = 0, main = null;
    spots.forEach(([fx, fy], i) => {
      const cx = fx ? W - m * 0.1 : m * 0.06, cy = fy ? H - m * 0.1 : m * 0.08, sx = fx ? -1 : 1, sy = fy ? -1 : 1;
      for (let R = m * (i ? 0.18 : 0.4); R >= m * 0.08; R *= 0.88) {
        const parts = i ? [{x: cx, y: cy, r: R}] : [{x: cx, y: cy, r: R}, {x: cx + sx * R * 0.55, y: cy + sy * R * 0.35, r: R * 0.6}];
        if (parts.some(c => overlaps(c, keep))) continue;
        parts.forEach((c, k) => wetWash(L.x, blob(c, i ? 7 : 9), i || k ? c2 : c1, {rnd, layers: i ? 24 : k ? 30 : 36, alpha: i ? 0.025 : 0.035, edge: i ? 0.8 : 0.9}));
        if (!i) main = {x: cx + sx * R * 0.3, y: cy + sy * R * 0.2, R};
        n++; break;
      }
    });
    if (!n) return 0;
    // A wash wanders past its shape; wherever it strays toward the words it
    // is lifted off again: wholly on the area kept clear (and the 3 pixels
    // that the half-size layer blurs into it), then softly over 15 more.
    L.x.save(); L.x.globalCompositeOperation = "destination-out";
    for (const r of keep) {
      L.x.globalAlpha = 1; L.x.fillRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
      L.x.globalAlpha = 0.5;
      for (const e of [6, 10, 14, 18]) L.x.fillRect(r.x - e, r.y - e, r.w + 2 * e, r.h + 2 * e);
    }
    L.x.restore();
    granulate(L, 0.3);
    ctx.save(); ctx.globalCompositeOperation = "multiply"; ctx.drawImage(L.c, 0, 0, W, H); ctx.restore();
    for (let d = 0; main && d < 26; d++) {
      const a = rnd() * Math.PI * 2, dist = main.R * (0.9 + rnd() * 0.8), s = {x: main.x + Math.cos(a) * dist, y: main.y + Math.sin(a) * dist * 0.7, r: 0.8 + rnd() * rnd() * 5};
      if (s.x < s.r || s.y < s.r || s.x > W - s.r || s.y > H - s.r || overlaps({...s, r: s.r + 3}, keep)) continue;
      ctx.save(); ctx.globalAlpha = 0.25 + rnd() * 0.35; ctx.fillStyle = rnd() < 0.5 ? c1 : c2; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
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
  /* ---------- the painter: watercolour ----------
   * After Tyler Hobbs' layered polygons: a wash is many faint copies of one
   * shape, each deformed again, so the paint pools at its edges and stays
   * soft inside. Washes are painted at half size (they are soft anyway) on
   * layers that cover only the painting, then laid on with "multiply", as
   * glazes are; branches, waves and the sail are drawn at full size. Lights
   * (the moon, stars, mist, the glitter on the sea) are lifted out, as a
   * brush lifts wet paint. The paper's texture and the pigment's grain are
   * made once (for each card size) from fixed seeds; everything else comes
   * from the brief's seed, so a brief always paints the same picture. */
  const WASH = 0.5;
  const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  function gauss(rnd) { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function noise1(seed) {
    const r = random(seed), n = 512, t = new Float32Array(n);
    for (let i = 0; i < n; i++) t[i] = r();
    return x => { const i = Math.floor(x), f = x - i, a = t[((i % n) + n) % n], b = t[(((i + 1) % n) + n) % n]; return a + (b - a) * f * f * (3 - 2 * f); };
  }
  function fbm1(seed) {
    const ns = [0, 1, 2, 3, 4].map(k => noise1(seed + k * 101));
    return x => { let s = 0, a = 0.5, f = 1, total = 0; for (const n of ns) { s += a * n(x * f); total += a; a *= 0.5; f *= 2.13; } return s / total; };
  }
  // A colour at another lightness, its chroma scaled and capped (LCh).
  function toneOf(hex, L, cMul = 1, cMax = 90) { const [, a, b] = hexLab(hex); return lchHex(L, Math.min(cMax, Math.hypot(a, b) * cMul), Math.atan2(b, a)); }
  // Of the two paints, the one nearer a hue (radians in LCh): blue for the sky and sea, green for pines.
  function paintFor(P, hue) {
    const gap = c => { const [, a, b] = hexLab(c), d = Math.abs(Math.atan2(b, a) - hue) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
    return gap(P.accent) <= gap(P.accent2) ? P.accent : P.accent2;
  }
  function deform(pts, depth, rnd) {
    let p = pts;
    for (let d = 0; d < depth; d++) {
      const out = [];
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b.x - a.x, b.y - a.y), v = (a.v + b.v) / 2;
        out.push(a, {x: (a.x + b.x) / 2 + gauss(rnd) * len * v * 0.45, y: (a.y + b.y) / 2 + gauss(rnd) * len * v * 0.45, v: v * (0.55 + rnd() * 0.4)});
      }
      p = out;
    }
    return p;
  }
  function polygon(ctx, s) { ctx.beginPath(); s.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); }
  // One wash of `colour` over `pts` ([x, y, how far that corner wanders]).
  function wetWash(ctx, pts, colour, o) {
    const rnd = o.rnd, layers = o.layers || 32, alpha = o.alpha || 0.045, d2 = o.d2 ?? 3;
    const base = deform(pts.map(q => ({x: q[0], y: q[1], v: q[2] ?? 0.6})), o.d1 ?? 3, rnd);
    let mid = base;
    ctx.save(); ctx.fillStyle = colour; ctx.strokeStyle = colour; ctx.lineWidth = 1.4; ctx.lineJoin = "round";
    for (let i = 0; i < layers; i++) {
      if (i % 10 === 0) mid = deform(base, 1, rnd);
      polygon(ctx, deform(mid, d2, rnd)); ctx.globalAlpha = alpha; ctx.fill();
      if (o.edge && i % 2 === 0) { ctx.globalAlpha = alpha * o.edge; ctx.stroke(); }
    }
    ctx.restore();
  }
  // A layer over the region R ({x, y, w, h}) of the card at scale k, drawn on in the card's coordinates.
  function layerOver(R, k) {
    const c = canvasOf(R.w * k, R.h * k), x = c.getContext("2d");
    x.setTransform(k, 0, 0, k, -R.x * k, -R.y * k);
    return {c, x, R, k};
  }
  // Layer L laid on `dst`, a layer over the same region (any scale).
  function glaze(dst, L, op = "multiply") {
    const d = dst.x;
    d.save(); d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = op; d.imageSmoothingEnabled = true; d.imageSmoothingQuality = "high";
    d.drawImage(L.c, 0, 0, dst.c.width, dst.c.height); d.restore();
  }
  let grainTile = null;
  // Pigment settling in the paper's grain, only where the layer has paint.
  function granulate(L, a) {
    if (!grainTile) {
      const c = canvasOf(256, 256), x = c.getContext("2d"), img = x.createImageData(256, 256), r = random(0x5eed);
      for (let i = 0; i < img.data.length; i += 4) if (r() < 0.16) { img.data[i] = 30; img.data[i + 1] = 25; img.data[i + 2] = 20; img.data[i + 3] = 40 + r() * 150; }
      x.putImageData(img, 0, 0); grainTile = c;
    }
    const x = L.x;
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-atop"; x.globalAlpha = a;
    x.fillStyle = x.createPattern(grainTile, "repeat"); x.fillRect(0, 0, L.c.width, L.c.height); x.restore();
  }
  const papers = new Map();
  // The paper: soft blotches, fine grain and fibres, at half size, once for each card size.
  function paperFor(W, H) {
    const key = `${W}x${H}`;
    if (papers.has(key)) return papers.get(key);
    const w = Math.ceil(W / 2), h = Math.ceil(H / 2), c = canvasOf(w, h), x = c.getContext("2d", {willReadFrequently: true}), r = random(0x9a9e7);
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    for (const [sw, a] of [[18, 0.1], [70, 0.08], [260, 0.06]]) {
      const sh = Math.max(2, Math.round((sw * h) / w)), s = canvasOf(sw, sh), sx = s.getContext("2d"), id = sx.createImageData(sw, sh);
      for (let i = 0; i < id.data.length; i += 4) { const v = Math.round(255 * (0.7 + 0.3 * r())); id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
      sx.putImageData(id, 0, 0); x.globalAlpha = a; x.globalCompositeOperation = "multiply"; x.drawImage(s, 0, 0, w, h);
    }
    x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
    const id = x.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const g = (r() - 0.5) * 10; d[i] += g; d[i + 1] += g; d[i + 2] += g; }
    x.putImageData(id, 0, 0);
    x.globalCompositeOperation = "multiply"; x.strokeStyle = "rgba(60,50,40,0.05)"; x.lineWidth = 0.5;
    for (let i = 0; i < 260; i++) {
      const px = r() * w, py = r() * h, a = r() * 7, l = 3 + r() * 8;
      x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + gauss(r) * 1.5, py + Math.sin(a) * l * 0.5 + gauss(r) * 1.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    papers.set(key, c);
    return c;
  }
  function liftDisc(ctx, x, y, rad, a, soft = 0.9) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(soft, `rgba(0,0,0,${a})`); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  // A row of soft ellipses lifted out: mist lying along a valley.
  function liftMist(ctx, y, h, x0, x1, a, rnd) {
    ctx.save(); ctx.globalCompositeOperation = "destination-out";
    for (let i = 0, n = 9; i < n; i++) {
      const x = x0 + ((x1 - x0) * (i + rnd())) / n, rx = ((x1 - x0) / n) * (1.2 + rnd()), ry = h * (0.6 + rnd() * 0.8), yy = y + gauss(rnd) * h * 0.3;
      ctx.save(); ctx.translate(x, yy); ctx.scale(rx / ry, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      g.addColorStop(0, `rgba(0,0,0,${a * (0.6 + rnd() * 0.4)})`); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ry, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  // A bare tree: a leader and side branches, each thinner, leaning up. The
  // strokes are gathered by width and drawn together (a few strokes, not thousands).
  function bareTree(ctx, x, y, h, ink, rnd) {
    const strokes = new Map(), up = -Math.PI / 2;
    const add = (w, alpha, seg) => { const key = `${Math.max(0.6, Math.round(w * 2) / 2)}|${alpha}`; if (!strokes.has(key)) strokes.set(key, []); strokes.get(key).push(seg); };
    const branch = (x, y, len, ang, w, depth) => {
      if (depth <= 0 || len < 2.5) return;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len, cx = (x + x2) / 2 + gauss(rnd) * len * 0.1, cy = (y + y2) / 2 + gauss(rnd) * len * 0.1;
      add(w, 1, [x, y, cx, cy, x2, y2]);
      if (w > 2.5) add(w * 0.4, 0.35, [x + w * 0.4, y, cx + w * 0.5, cy, x2 + w * 0.3, y2]);   // the lit side of a thick limb
      const lead = ang + gauss(rnd) * 0.14;
      branch(x2, y2, len * (0.74 + rnd() * 0.1), lead + (up - lead) * 0.08, w * 0.7, depth - 1);
      const sides = depth > 3 && rnd() < 0.35 ? 2 : 1;
      for (let i = 0; i < sides; i++) {
        const sgn = (i === 0) === (rnd() < 0.5) ? 1 : -1, a = ang + sgn * (0.45 + rnd() * 0.45);
        branch(x2, y2, len * (0.55 + rnd() * 0.15), a + (up - a) * 0.1, w * 0.55, depth - 1 - (rnd() < 0.3 ? 1 : 0));
      }
    };
    branch(x, y, h * 0.34, up + gauss(rnd) * 0.05, h * 0.035, 9);
    ctx.save(); ctx.strokeStyle = ink; ctx.lineCap = "round";
    for (const [key, segs] of strokes) {
      const [w, alpha] = key.split("|").map(Number);
      ctx.lineWidth = w; ctx.globalAlpha = 0.88 * alpha; ctx.beginPath();
      for (const s of segs) { ctx.moveTo(s[0], s[1]); ctx.quadraticCurveTo(s[2], s[3], s[4], s[5]); }
      ctx.stroke();
    }
    ctx.restore();
  }
  // A pine's outline, tier on tier, wider below.
  function pine(x, base, h, w, rnd) {
    const tiers = 6 + Math.floor(rnd() * 4), L = [], R = [];
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers, y = base - h + h * t * 0.92, half = w * 0.5 * t * (0.75 + rnd() * 0.35);
      L.push([x - half, y, 0.18], [x - half * 0.38, y - (h / tiers) * 0.28, 0.12]);
      R.push([x + half * 0.38, y - (h / tiers) * 0.28, 0.12], [x + half, y, 0.18]);
    }
    return [[x, base - h, 0.05], ...R, [x + w * 0.04, base, 0.05], [x - w * 0.04, base, 0.05], ...L.reverse()];
  }
  // A line of hills across the painting, from noise.
  function ridge(B, y0, amp, seed, freq) {
    const f = fbm1(seed), pts = [[B.x0 - 30, B.y1 + 40, 0.1]];
    for (let i = 0, n = 26; i <= n; i++) pts.push([B.x0 - 30 + ((B.w + 60) * i) / n, y0 - amp * (f(((i * freq) / n) * 4) - 0.35) * 2, 0.22]);
    pts.push([B.x1 + 30, B.y1 + 40, 0.1]);
    return pts;
  }
  /* The scenes. Each paints the panel B ({x0, y0, x1, y1, w, h}) on S, a
   * full-size layer over it, in the card's paints. */
  function nightScene(S, B, P, rnd) {
    const base = paintFor(P, 4.6), glow = P.accent, sky = layerOver(S.R, WASH), size = Math.sqrt(B.w * B.h);
    wetWash(sky.x, [[B.x0 - 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 + B.h * 0.5, 0.7], [B.x0 - 60, B.y0 + B.h * 0.58, 0.7]], toneOf(base, 30, 1.1, 50), {rnd, layers: 34, alpha: 0.055});
    wetWash(sky.x, [[B.x0 - 60, B.y0 + B.h * 0.25, 0.5], [B.x1 + 60, B.y0 + B.h * 0.2, 0.5], [B.x1 + 60, B.y0 + B.h * 0.72, 0.6], [B.x0 - 60, B.y0 + B.h * 0.75, 0.6]], toneOf(mixLab(base, glow, 0.45), 55, 1, 45), {rnd, layers: 26, alpha: 0.04});
    granulate(sky, 0.35); glaze(S, sky);
    // The moon and stars lifted out of the sky, at full size so their edges stay crisp.
    const mx = B.x0 + B.w * (0.55 + rnd() * 0.25), my = B.y0 + B.h * (0.2 + rnd() * 0.08), mr = size * 0.07;
    liftDisc(S.x, mx, my, mr * 3.2, 0.35, 0.1); liftDisc(S.x, mx, my, mr, 1, 0.86);
    for (let i = 0, n = Math.round((70 * B.w * B.h) / 310000); i < n; i++) {
      const sx = B.x0 + rnd() * B.w, sy = B.y0 + rnd() * B.h * 0.5;
      if (Math.hypot(sx - mx, sy - my) < mr * 2) continue;
      liftDisc(S.x, sx, sy, 0.8 + rnd() * rnd() * 2.6, 0.9, 0.5);
    }
    S.x.save(); S.x.globalAlpha = 0.18; S.x.fillStyle = toneOf(glow, 80, 0.8, 40); S.x.beginPath(); S.x.arc(mx, my, mr * 0.98, 0, Math.PI * 2); S.x.fill(); S.x.restore();
    [[0.6, 0.06, 56, 0.55, 0.04], [0.7, 0.07, 41, 0.7, 0.05], [0.82, 0.06, 24, 0.6, 0.06]].forEach(([yy, amp, Lv, cm, al], k) => {
      const L = layerOver(S.R, WASH);
      wetWash(L.x, ridge(B, B.y0 + B.h * yy, B.h * amp, 31 + k * 7 + Math.floor(rnd() * 99), 1.2 + k * 0.4), toneOf(k === 2 ? mixLab(base, P.ink, 0.5) : base, Lv, cm, 40), {rnd, layers: 26, alpha: al, d1: 2, d2: 2, edge: 0.7});
      granulate(L, 0.3); glaze(S, L);
      if (k < 2) liftMist(S.x, B.y0 + B.h * (yy + 0.07), B.h * 0.05, B.x0 - 40, B.x1 + 40, 0.5, rnd);
    });
    const ty = B.y0 + B.h * 0.84, n = 2 + Math.floor(rnd() * 2) + (B.w > B.h * 1.4 ? 1 : 0);
    for (let i = 0; i < n; i++) bareTree(S.x, B.x0 + B.w * (0.12 + (0.76 * (i + rnd() * 0.6)) / n), ty + rnd() * B.h * 0.05, B.h * (0.5 + rnd() * 0.25), P.ink, rnd);
  }
  function forestScene(S, B, P, rnd) {
    const green = paintFor(P, 2.4), skyPaint = paintFor(P, 4.2), L0 = layerOver(S.R, WASH), wide = Math.max(0.85, B.w / B.h);
    wetWash(L0.x, [[B.x0 - 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 + B.h * 0.55, 0.6], [B.x0 - 60, B.y0 + B.h * 0.6, 0.6]], toneOf(skyPaint, 82, 0.45, 30), {rnd, layers: 26, alpha: 0.05});
    wetWash(L0.x, [[B.x0 + B.w * 0.2, B.y0 + B.h * 0.2, 0.6], [B.x1, B.y0 + B.h * 0.15, 0.6], [B.x1, B.y0 + B.h * 0.5, 0.6], [B.x0 + B.w * 0.3, B.y0 + B.h * 0.55, 0.6]], toneOf(P.accent, 82, 0.7, 45), {rnd, layers: 18, alpha: 0.04});
    granulate(L0, 0.25); glaze(S, L0);
    // Rows of pines, paler and smaller further off, mist between them.
    [[0.5, 74, 0.45, 0.3], [0.62, 60, 0.6, 0.42], [0.76, 46, 0.75, 0.55], [0.92, 30, 0.8, 0.7]].forEach(([yy, Lv, cm, hh], k) => {
      const L = layerOver(S.R, WASH), col = toneOf(k === 3 ? mixLab(green, P.ink, 0.35) : green, Lv, cm, 45), baseY = B.y0 + B.h * yy, count = Math.round((7 + k * 2) * wide);
      wetWash(L.x, [[B.x0 - 40, baseY - B.h * 0.03, 0.15], [B.x1 + 40, baseY - B.h * 0.04, 0.15], [B.x1 + 40, B.y1 + 50, 0.1], [B.x0 - 40, B.y1 + 50, 0.1]], col, {rnd, layers: 14, alpha: 0.06, d1: 2, d2: 2});
      for (let i = 0; i < count; i++) {
        const x = B.x0 - 20 + ((B.w + 40) * (i + rnd() * 0.8)) / count, h = B.h * hh * (0.55 + rnd() * 0.5), w = h * (0.32 + rnd() * 0.1);
        wetWash(L.x, pine(x, baseY + rnd() * B.h * 0.03, h, w, rnd), col, {rnd, layers: 8, alpha: 0.12, d1: 1, d2: 2, edge: 0.6});
      }
      granulate(L, 0.3); glaze(S, L);
      if (k < 3) liftMist(S.x, baseY + B.h * 0.02, B.h * 0.045, B.x0 - 40, B.x1 + 40, 0.45, rnd);
    });
    // Light falling through the trees.
    S.x.save(); S.x.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 3; i++) {
      const x = B.x0 + B.w * (0.3 + rnd() * 0.5), w0 = B.w * 0.03, w1 = B.w * 0.1, g = S.x.createLinearGradient(0, B.y0, 0, B.y1);
      g.addColorStop(0, "rgba(0,0,0,0.25)"); g.addColorStop(1, "rgba(0,0,0,0)");
      S.x.fillStyle = g; S.x.beginPath(); S.x.moveTo(x - w0, B.y0); S.x.lineTo(x + w0, B.y0); S.x.lineTo(x + w1 - B.w * 0.12, B.y1); S.x.lineTo(x - w1 - B.w * 0.12, B.y1); S.x.fill();
    }
    S.x.restore();
  }
  function seaScene(S, B, P, rnd) {
    const blue = paintFor(P, 4.5), hz = B.y0 + B.h * (0.5 + rnd() * 0.08), L0 = layerOver(S.R, WASH), size = Math.sqrt(B.w * B.h);
    wetWash(L0.x, [[B.x0 - 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 - 60, 0.2], [B.x1 + 60, hz - B.h * 0.12, 0.5], [B.x0 - 60, hz - B.h * 0.1, 0.5]], toneOf(blue, 72, 0.5, 35), {rnd, layers: 28, alpha: 0.045});
    wetWash(L0.x, [[B.x0 - 60, hz - B.h * 0.2, 0.5], [B.x1 + 60, hz - B.h * 0.24, 0.5], [B.x1 + 60, hz + 4, 0.05], [B.x0 - 60, hz + 4, 0.05]], toneOf(P.accent, 76, 0.8, 50), {rnd, layers: 22, alpha: 0.045, d1: 2});
    granulate(L0, 0.25);
    // Clouds lifted out of the wet sky.
    for (let i = 0; i < 5; i++) {
      const cx = B.x0 + rnd() * B.w, cy = B.y0 + B.h * (0.1 + rnd() * 0.25);
      for (let j = 0; j < 4; j++) liftDisc(L0.x, cx + gauss(rnd) * B.w * 0.05, cy + gauss(rnd) * B.h * 0.015, B.h * (0.04 + rnd() * 0.04), 0.35, 0.2);
    }
    glaze(S, L0);
    const sx = B.x0 + B.w * (0.3 + rnd() * 0.4), sr = size * 0.065, sy = hz - sr * 0.9;
    liftDisc(S.x, sx, sy, sr * 2.8, 0.3, 0.1); liftDisc(S.x, sx, sy, sr, 1, 0.85);
    S.x.save(); S.x.globalAlpha = 0.22; S.x.fillStyle = toneOf(P.accent, 78, 0.9, 50); S.x.beginPath(); S.x.arc(sx, sy, sr * 0.98, 0, Math.PI * 2); S.x.fill(); S.x.restore();
    const L1 = layerOver(S.R, WASH);
    wetWash(L1.x, [[B.x0 - 60, hz, 0.02], [B.x1 + 60, hz, 0.02], [B.x1 + 60, B.y1 + 60, 0.3], [B.x0 - 60, B.y1 + 60, 0.3]], toneOf(blue, 50, 0.9, 50), {rnd, layers: 26, alpha: 0.05, d1: 2, d2: 2});
    wetWash(L1.x, [[B.x0 - 60, hz + B.h * 0.18, 0.4], [B.x1 + 60, hz + B.h * 0.14, 0.4], [B.x1 + 60, B.y1 + 60, 0.3], [B.x0 - 60, B.y1 + 60, 0.3]], toneOf(blue, 36, 0.9, 50), {rnd, layers: 22, alpha: 0.05, d1: 2, d2: 2});
    granulate(L1, 0.3); glaze(S, L1);
    // Glitter on the water below the sun.
    S.x.save(); S.x.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 90; i++) {
      const t = rnd(), y = hz + 3 + t * t * (B.y1 - hz), w = (4 + t * 30) * (0.5 + rnd()), x = sx + gauss(rnd) * (sr * 0.6 + t * B.w * 0.08);
      S.x.globalAlpha = 0.5 + rnd() * 0.4; S.x.fillRect(x - w / 2, y, w, 1 + t * 2.5);
    }
    S.x.restore();
    // Dry-brush strokes for the waves, nearer ones bolder.
    const nz = noise1(Math.floor(rnd() * 1e6));
    S.x.save(); S.x.strokeStyle = toneOf(blue, 26, 0.9, 40); S.x.lineCap = "round";
    for (let i = 0; i < 70; i++) {
      const t = rnd(), y = hz + 6 + t * t * (B.y1 - hz - 6), x = B.x0 + rnd() * B.w, len = 8 + t * 70 * (0.4 + rnd());
      S.x.globalAlpha = 0.25 + 0.35 * t; S.x.lineWidth = 0.8 + t * 2.4; S.x.beginPath();
      for (let k = 0; k <= 8; k++) {
        const xx = x + (len * k) / 8, yy = y + Math.sin((k / 8) * Math.PI) * -1.5 * (1 + t);
        if (nz(xx * 0.08 + y) < 0.35 || !k) S.x.moveTo(xx, yy); else S.x.lineTo(xx, yy);
      }
      S.x.stroke();
    }
    // A distant sail and two birds.
    const bx = B.x0 + B.w * (rnd() < 0.5 ? 0.18 + rnd() * 0.12 : 0.68 + rnd() * 0.12), bs = size * 0.065;
    S.x.globalAlpha = 0.85; S.x.fillStyle = P.ink;
    S.x.beginPath(); S.x.moveTo(bx, hz - 2); S.x.lineTo(bx, hz - bs); S.x.lineTo(bx + bs * 0.55, hz - 3); S.x.closePath(); S.x.fill();
    S.x.beginPath(); S.x.moveTo(bx - bs * 0.35, hz - 1); S.x.lineTo(bx + bs * 0.65, hz - 1); S.x.lineTo(bx + bs * 0.5, hz + bs * 0.12); S.x.lineTo(bx - bs * 0.2, hz + bs * 0.12); S.x.closePath(); S.x.fill();
    S.x.lineWidth = 1.6; S.x.strokeStyle = P.ink; S.x.globalAlpha = 0.7;
    for (let i = 0; i < 2; i++) {
      const x = B.x0 + B.w * (0.5 + rnd() * 0.35), y = B.y0 + B.h * (0.12 + rnd() * 0.15), s = 7 + rnd() * 5;
      S.x.beginPath(); S.x.moveTo(x - s, y - s * 0.3); S.x.quadraticCurveTo(x - s * 0.4, y - s * 0.6, x, y); S.x.quadraticCurveTo(x + s * 0.4, y - s * 0.6, x + s, y - s * 0.3); S.x.stroke();
    }
    S.x.restore();
  }
  /* Helpers for the scenes below. */
  // An ellipse's outline for a wash, its corners free to wander by v.
  function blobPts(cx, cy, rx, ry, v = 0.3, n = 8) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, v]); }
    return pts;
  }
  // The height of a ridge's top edge at x.
  function surfaceAt(pts, x) {
    for (let i = 1; i < pts.length - 2; i++) {
      const a = pts[i], b = pts[i + 1];
      if (x >= a[0] && x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
    }
    return pts[1][1];
  }
  const rgbaOf = (hex, a) => `rgba(${hexRgb(hex).join(",")},${a})`;
  // A sky from above the panel down to y. Its top and sides lie well outside
  // the panel and barely wander, so they never bite into it; only the foot is loose.
  function skyWash(L, B, y, colour, rnd, o = {}) {
    wetWash(L.x, [[B.x0 - 100, B.y0 - 80, 0.04], [B.x1 + 100, B.y0 - 80, 0.04], [B.x1 + 100, y, 0.3], [B.x0 - 100, y, 0.3]], colour, {rnd, layers: 28, alpha: 0.05, ...o});
  }
  // A band of ground from y down past the panel's foot.
  function bandWash(L, B, y, colour, rnd, o = {}) {
    wetWash(L.x, [[B.x0 - 60, y, 0.08], [B.x1 + 60, y, 0.08], [B.x1 + 60, B.y1 + 60, 0.3], [B.x0 - 60, B.y1 + 60, 0.3]], colour, {rnd, layers: 24, alpha: 0.05, d1: 2, d2: 2, ...o});
  }
  // Birds far off: a flick of the brush each.
  function birds(ctx, B, n, ink, rnd, o = {}) {
    ctx.save(); ctx.strokeStyle = ink; ctx.lineCap = "round"; ctx.globalAlpha = o.alpha ?? 0.7; ctx.lineWidth = o.width ?? 1.5;
    for (let i = 0; i < n; i++) {
      const x = B.x0 + B.w * ((o.x0 ?? 0.15) + rnd() * (o.xw ?? 0.7)), y = B.y0 + B.h * ((o.y0 ?? 0.1) + rnd() * (o.yh ?? 0.2)), s = (o.size ?? 6) * (0.7 + rnd() * 0.7);
      ctx.beginPath(); ctx.moveTo(x - s, y - s * 0.3); ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.6, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.6, x + s, y - s * 0.3); ctx.stroke();
    }
    ctx.restore();
  }
  // A tree in leaf: its trunk drawn on S now, its crown washed on L (glazed later, over the trunk).
  function leafyTree(S, L, x, y, h, colour, ink, rnd) {
    const w = h * (0.72 + rnd() * 0.14), cy = y - h * 0.6, top = cy + h * 0.14;
    S.x.save(); S.x.strokeStyle = ink; S.x.lineCap = "round"; S.x.globalAlpha = 0.65;
    S.x.lineWidth = Math.max(1.2, h * 0.026); S.x.beginPath(); S.x.moveTo(x, y); S.x.quadraticCurveTo(x + gauss(rnd) * h * 0.03, (y + top) / 2, x + gauss(rnd) * h * 0.02, top); S.x.stroke();
    // Two short limbs into the crown, faint, as if seen through the leaves.
    S.x.globalAlpha = 0.35; S.x.lineWidth = Math.max(0.8, h * 0.014);
    for (const sgn of [-1, 1]) { S.x.beginPath(); S.x.moveTo(x, top + h * 0.04); S.x.quadraticCurveTo(x + sgn * w * 0.06, top - h * 0.04, x + sgn * w * (0.12 + rnd() * 0.06), top - h * (0.1 + rnd() * 0.05)); S.x.stroke(); }
    S.x.restore();
    // The crown: overlapping washes spread evenly round its middle, darker below.
    for (let i = 0, n = 9; i < n; i++) {
      const a = ((i + rnd() * 0.6) / n) * Math.PI * 2, d = i ? w * (0.16 + rnd() * 0.12) : 0, r = w * (0.22 + rnd() * 0.12);
      wetWash(L.x, blobPts(x + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7, r, r * 0.85, 0.35), colour, {rnd, layers: 8, alpha: 0.08, d1: 2, d2: 2, edge: 0.7});
    }
    wetWash(L.x, blobPts(x, cy + h * 0.12, w * 0.36, h * 0.1, 0.3), colour, {rnd, layers: 8, alpha: 0.08, d1: 2, d2: 2});   // the shaded underside
  }
  // Warm: a low summer sun over fields, a tree on the far hill, furrows below.
  function warmScene(S, B, P, rnd) {
    const gold = paintFor(P, 1.3), red = gold === P.accent ? P.accent2 : P.accent, size = Math.sqrt(B.w * B.h), hz = B.y0 + B.h * (0.5 + rnd() * 0.06), L0 = layerOver(S.R, WASH);
    skyWash(L0, B, hz + B.h * 0.06, toneOf(gold, 86, 0.7, 45), rnd, {layers: 26});
    wetWash(L0.x, [[B.x0 - 60, hz - B.h * 0.3, 0.5], [B.x1 + 60, hz - B.h * 0.26, 0.5], [B.x1 + 60, hz + 10, 0.05], [B.x0 - 60, hz + 10, 0.05]], toneOf(red, 76, 0.8, 50), {rnd, layers: 22, alpha: 0.05, d1: 2});
    granulate(L0, 0.2); glaze(S, L0);
    const sx = B.x0 + B.w * (0.3 + rnd() * 0.4), sr = size * 0.08, sy = hz - sr * 1.5;
    liftDisc(S.x, sx, sy, sr * 3.4, 0.45, 0.05); liftDisc(S.x, sx, sy, sr, 1, 0.85);
    S.x.save(); S.x.globalAlpha = 0.3; S.x.fillStyle = toneOf(gold, 86, 1, 60); S.x.beginPath(); S.x.arc(sx, sy, sr * 0.98, 0, Math.PI * 2); S.x.fill(); S.x.restore();
    const tx = B.x0 + B.w * (rnd() < 0.5 ? 0.2 + rnd() * 0.12 : 0.68 + rnd() * 0.12);
    let near = null;
    [[0.02, 0.05, 74, 0.6], [0.14, 0.07, 60, 0.75], [0.3, 0.08, 46, 0.85]].forEach(([dy, amp, Lv, cm], k) => {
      const L = layerOver(S.R, WASH), pts = ridge(B, hz + B.h * dy, B.h * amp, 17 + k * 13 + Math.floor(rnd() * 99), 0.7 + k * 0.3);
      wetWash(L.x, pts, toneOf(k === 2 ? mixLab(gold, P.ink, 0.3) : mixLab(gold, red, 0.35 * k), Lv, cm, 50), {rnd, layers: 22, alpha: 0.055, d1: 2, d2: 2, edge: 0.6});
      if (k === 1) leafyTree(S, L, tx, surfaceAt(pts, tx) + 4, B.h * 0.3, toneOf(mixLab(gold, P.ink, 0.55), 40, 0.6, 40), P.ink, rnd);
      granulate(L, 0.3); glaze(S, L);
      if (k < 2) liftMist(S.x, hz + B.h * (dy + 0.03), B.h * 0.03, B.x0 - 40, B.x1 + 40, 0.3, rnd);
      if (k === 2) near = pts;
    });
    // Furrows on the near field, running off towards the sun.
    S.x.save(); S.x.strokeStyle = toneOf(mixLab(gold, P.ink, 0.5), 34, 0.7, 40); S.x.lineCap = "round";
    for (let i = 0; i < 22; i++) {
      const t = (i + rnd() * 0.6) / 22, xb = B.x0 - B.w * 0.3 + t * B.w * 1.6, xt = sx + (xb - sx) * 0.25, yt = surfaceAt(near, xt) + B.h * 0.03;
      if (yt > B.y1) continue;
      S.x.globalAlpha = 0.24 + rnd() * 0.16; S.x.lineWidth = 0.8 + rnd() * 1.6;
      S.x.beginPath(); S.x.moveTo(xt, yt); S.x.quadraticCurveTo((xt + xb) / 2 + gauss(rnd) * 8, (yt + B.y1) / 2, xb, B.y1 + 20); S.x.stroke();
    }
    S.x.restore();
  }
  // Love: a loose bunch of roses, stems gathered low, a few splashes.
  function loveScene(S, B, P, rnd) {
    const rose = paintFor(P, 0.25), soft = rose === P.accent ? P.accent2 : P.accent, leaf = mixLab(P.ink, paintFor(P, 2.3), 0.4), size = Math.sqrt(B.w * B.h), m = Math.min(B.w, B.h);
    const L0 = layerOver(S.R, WASH), cx = B.x0 + B.w * 0.5, cy = B.y0 + B.h * 0.4;
    wetWash(L0.x, blobPts(cx, cy + B.h * 0.06, B.w * 0.5, B.h * 0.44, 0.45, 10), toneOf(soft, 88, 0.6, 35), {rnd, layers: 24, alpha: 0.045});
    granulate(L0, 0.2); glaze(S, L0);
    const n = 4 + Math.floor(rnd() * 3), r0 = m * 0.15, heads = [{x: cx, y: cy, r: r0 * 1.15}];
    for (let i = 1; i < n; i++) {
      const a = -Math.PI / 2 + ((i - 0.5) / (n - 1) - 0.5) * 3.6 + gauss(rnd) * 0.15, d = r0 * (1.55 + rnd() * 0.3);
      heads.push({x: cx + Math.cos(a) * d * (B.w > B.h ? 1.3 : 1), y: cy + Math.sin(a) * d * 0.75, r: r0 * (0.75 + rnd() * 0.3)});
    }
    // Stems gathered not far below the heads, their cut ends a little further down.
    const gx = cx + gauss(rnd) * B.w * 0.02, gy = cy + Math.min(B.h * 0.36, m * 0.55);
    S.x.save(); S.x.strokeStyle = toneOf(leaf, 40, 0.8, 40); S.x.lineCap = "round"; S.x.globalAlpha = 0.7; S.x.lineWidth = Math.max(1.4, size * 0.007);
    for (const h of heads) {
      S.x.beginPath(); S.x.moveTo(h.x, h.y); S.x.quadraticCurveTo((h.x + gx) / 2 + gauss(rnd) * 6, (h.y + gy) / 2, gx + (h.x - cx) * 0.06, gy);
      S.x.lineTo(gx + (gx - h.x) * 0.1, gy + m * 0.16); S.x.stroke();
    }
    S.x.restore();
    const L1 = layerOver(S.R, WASH), lc = toneOf(leaf, 52, 0.8, 40);
    for (let i = 0; i < n + 5; i++) {
      const h = heads[i % n], t = 0.3 + rnd() * 0.45, bx = h.x + (gx - h.x) * t, by = h.y + (gy - h.y) * t, side = rnd() < 0.5 ? -1 : 1, len = m * (0.15 + rnd() * 0.07);
      const a = Math.atan2(gy - h.y, gx - h.x) + Math.PI + side * (0.6 + rnd() * 0.5), tx = bx + Math.cos(a) * len, ty = by + Math.sin(a) * len;
      const nx = -Math.sin(a) * len * 0.22, ny = Math.cos(a) * len * 0.22, mx = (bx + tx) / 2, my = (by + ty) / 2;
      wetWash(L1.x, [[bx, by, 0.05], [mx + nx, my + ny, 0.15], [tx, ty, 0.05], [mx - nx, my - ny, 0.15]], lc, {rnd, layers: 9, alpha: 0.1, d1: 2, d2: 2, edge: 0.8});
    }
    granulate(L1, 0.25); glaze(S, L1);
    const L2 = layerOver(S.R, WASH);
    for (const h of heads) {
      wetWash(L2.x, blobPts(h.x, h.y, h.r, h.r * 0.9, 0.3, 9), toneOf(rose, 68, 1, 60), {rnd, layers: 12, alpha: 0.09, d1: 2, d2: 2, edge: 0.9});
      wetWash(L2.x, blobPts(h.x + h.r * 0.05, h.y - h.r * 0.05, h.r * 0.6, h.r * 0.52, 0.3), toneOf(rose, 54, 1.1, 60), {rnd, layers: 10, alpha: 0.09, d1: 2, d2: 2, edge: 0.8});
      wetWash(L2.x, blobPts(h.x + h.r * 0.08, h.y - h.r * 0.1, h.r * 0.26, h.r * 0.22, 0.25, 6), toneOf(mixLab(rose, P.ink, 0.25), 40, 1, 55), {rnd, layers: 8, alpha: 0.12, d1: 1, d2: 2});
    }
    granulate(L2, 0.25); glaze(S, L2);
    // Petal edges, and light lifted off each head.
    S.x.save(); S.x.strokeStyle = toneOf(mixLab(rose, P.ink, 0.2), 42, 1, 55); S.x.lineCap = "round"; S.x.globalAlpha = 0.3;
    for (const h of heads) {
      for (let j = 0; j < 5; j++) {
        const rr = h.r * (0.3 + j * 0.13), a0 = rnd() * Math.PI * 2;
        S.x.lineWidth = 1 + rnd(); S.x.beginPath(); S.x.ellipse(h.x + h.r * 0.05, h.y - h.r * 0.05, rr, rr * 0.85, 0, a0, a0 + 1.2 + rnd() * 1.4); S.x.stroke();
      }
      liftDisc(S.x, h.x - h.r * 0.4, h.y - h.r * 0.4, h.r * 0.35, 0.35, 0.3);
    }
    S.x.fillStyle = toneOf(rose, 60, 1, 60);
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2, d = m * (0.3 + rnd() * 0.25);
      S.x.globalAlpha = 0.25 + rnd() * 0.35; S.x.beginPath(); S.x.arc(cx + Math.cos(a) * d * (B.w / m) * 0.9, cy + Math.sin(a) * d * 0.9, 0.8 + rnd() * rnd() * 4, 0, Math.PI * 2); S.x.fill();
    }
    S.x.restore();
  }
  // Magic: curtains of light over dark peaks, stars, a line of small pines.
  function magicScene(S, B, P, rnd) {
    const blue = paintFor(P, 4.6), glow = blue === P.accent ? P.accent2 : P.accent, hz = B.y0 + B.h * (0.68 + rnd() * 0.06), sky = layerOver(S.R, WASH);
    skyWash(sky, B, B.y1 + 40, toneOf(blue, 28, 1.1, 50), rnd, {layers: 34, alpha: 0.06});
    granulate(sky, 0.35); glaze(S, sky);
    // Curtains of light: soft rays rising from a wavering foot, brightest at
    // the foot. They are painted at half size, softened, lifted out of the
    // dark sky, then laid back on tinted.
    for (let c = 0; c < 2; c++) {
      const f = fbm1(Math.floor(rnd() * 1e6)), foot = B.y0 + B.h * (0.36 + c * 0.12 + rnd() * 0.05), amp = B.h * 0.08, len = B.h * (0.3 - c * 0.08);
      const A = layerOver(S.R, WASH), g = A.x.createLinearGradient(0, 0, 0, 1);
      g.addColorStop(0, "rgba(0,0,0,0.9)"); g.addColorStop(0.08, "rgba(0,0,0,0.6)"); g.addColorStop(0.5, "rgba(0,0,0,0.22)"); g.addColorStop(1, "rgba(0,0,0,0)");
      A.x.fillStyle = g;
      for (let i = 0, n = Math.round(B.w / 6); i < n; i++) {
        const t = i / n, x = B.x0 - 10 + t * (B.w + 20), y = foot + (f(t * 2.2 + c * 7) - 0.5) * amp * 2, l = len * (0.35 + f(t * 9 + 5) * 1.1);
        A.x.save(); A.x.translate(x, y); A.x.scale(6 + rnd() * 8, -l); A.x.globalAlpha = 0.25 + 0.5 * f(t * 17 + 2); A.x.fillRect(-0.5, 0, 1, 1); A.x.restore();
      }
      const soft = layerOver(S.R, WASH);
      soft.x.save(); soft.x.setTransform(1, 0, 0, 1, 0, 0); soft.x.filter = "blur(2px)"; soft.x.drawImage(A.c, 0, 0); soft.x.restore();
      glaze(S, soft, "destination-out");
      soft.x.save(); soft.x.setTransform(1, 0, 0, 1, 0, 0); soft.x.globalCompositeOperation = "source-in";
      soft.x.fillStyle = toneOf(c ? glow : mixLab(glow, blue, 0.35), 82, 1.1, 60); soft.x.fillRect(0, 0, soft.c.width, soft.c.height); soft.x.restore();
      S.x.save(); S.x.globalAlpha = 0.55; glaze(S, soft, "source-over"); S.x.restore();
    }
    for (let i = 0, n = Math.round((60 * B.w * B.h) / 310000); i < n; i++) liftDisc(S.x, B.x0 + rnd() * B.w, B.y0 + rnd() * (hz - B.y0) * 0.9, 0.8 + rnd() * rnd() * 2.4, 0.9, 0.5);
    // The peaks, with snow lifted off their tops.
    const L = layerOver(S.R, WASH), peaks = [], np = 2 + Math.floor(rnd() * 2) + (B.w > B.h * 1.3 ? 1 : 0), nz = fbm1(Math.floor(rnd() * 1e6));
    for (let i = 0; i < np; i++) peaks.push({x: B.x0 + B.w * ((i + 0.2 + rnd() * 0.6) / np), h: B.h * (0.16 + rnd() * 0.14), w: B.w * (0.22 + rnd() * 0.12)});
    const heightAt = x => Math.max(B.h * 0.02, ...peaks.map(p => p.h * (1 - Math.abs(x - p.x) / p.w))) + (nz(x * 0.03) - 0.5) * B.h * 0.03, pts = [[B.x0 - 40, B.y1 + 40, 0.1]];
    for (let i = 0, n = 40; i <= n; i++) { const x = B.x0 - 40 + ((B.w + 80) * i) / n; pts.push([x, hz - heightAt(x), 0.14]); }
    pts.push([B.x1 + 40, B.y1 + 40, 0.1]);
    wetWash(L.x, pts, toneOf(mixLab(blue, P.ink, 0.5), 22, 0.6, 30), {rnd, layers: 24, alpha: 0.07, d1: 2, d2: 2, edge: 0.6});
    granulate(L, 0.3); glaze(S, L);
    S.x.save(); S.x.globalCompositeOperation = "destination-out";
    for (const p of peaks) {
      const ty = hz - heightAt(p.x);
      wetWash(S.x, [[p.x, ty + 3, 0.03], [p.x + p.w * 0.3, ty + p.h * 0.3, 0.15], [p.x + p.w * 0.1, ty + p.h * 0.22, 0.3], [p.x - p.w * 0.05, ty + p.h * 0.36, 0.3], [p.x - p.w * 0.34, ty + p.h * 0.34, 0.15]], "#000", {rnd, layers: 10, alpha: 0.09, d1: 2, d2: 2});
    }
    S.x.restore();
    const L2 = layerOver(S.R, WASH), dark = toneOf(mixLab(blue, P.ink, 0.6), 16, 0.5, 25);
    bandWash(L2, B, hz + B.h * 0.12, dark, rnd, {layers: 14, alpha: 0.08});
    for (let i = 0, n = Math.round(B.w / 22); i < n; i++) {
      const x = B.x0 - 10 + ((B.w + 20) * (i + rnd())) / n, h = B.h * (0.06 + rnd() * 0.08);
      wetWash(L2.x, pine(x, hz + B.h * 0.14, h, h * 0.35, rnd), dark, {rnd, layers: 6, alpha: 0.15, d1: 1, d2: 1});
    }
    glaze(S, L2);
  }
  // Dread: a storm over a bare hill, one dead tree, crows, sometimes lightning.
  function dreadScene(S, B, P, rnd) {
    const grey = mixLab(P.ink, paintFor(P, 4.4), 0.35), size = Math.sqrt(B.w * B.h), hz = B.y0 + B.h * (0.6 + rnd() * 0.06), sky = layerOver(S.R, WASH);
    skyWash(sky, B, hz + B.h * 0.22, toneOf(grey, 64, 0.5, 25), rnd, {layers: 28});
    for (let i = 0; i < 6; i++) {
      const x = B.x0 + rnd() * B.w, y = B.y0 + B.h * (0.05 + rnd() * 0.3), rx = B.w * (0.18 + rnd() * 0.15);
      wetWash(sky.x, blobPts(x, y, rx, rx * 0.35, 0.45, 9), toneOf(grey, 42, 0.5, 25), {rnd, layers: 12, alpha: 0.06, d1: 2, d2: 2, edge: 0.5});
    }
    granulate(sky, 0.4); glaze(S, sky);
    liftMist(S.x, hz - B.h * 0.06, B.h * 0.04, B.x0 - 40, B.x1 + 40, 0.5, rnd);   // a pale rift under the cloud
    if (rnd() < 0.6) {
      let x = B.x0 + B.w * (0.2 + rnd() * 0.6), y = B.y0 + B.h * 0.2;
      const bolt = [[x, y]];
      while (y < hz - B.h * 0.02) { x += gauss(rnd) * B.w * 0.04; y += B.h * (0.04 + rnd() * 0.04); bolt.push([x, y]); }
      S.x.save(); S.x.globalCompositeOperation = "destination-out"; S.x.lineJoin = "round"; S.x.lineCap = "round";
      for (const [w, a] of [[9, 0.15], [2.4, 0.95]]) { S.x.lineWidth = w; S.x.globalAlpha = a; S.x.beginPath(); bolt.forEach(([px, py], j) => (j ? S.x.lineTo(px, py) : S.x.moveTo(px, py))); S.x.stroke(); }
      S.x.restore();
    }
    const L = layerOver(S.R, WASH), f = fbm1(Math.floor(rnd() * 1e6)), left = rnd() < 0.5, pts = [[B.x0 - 40, B.y1 + 40, 0.1]];
    for (let i = 0, n = 26; i <= n; i++) {
      const t = i / n, s = left ? 1 - t : t;
      pts.push([B.x0 - 40 + (B.w + 80) * t, hz + B.h * 0.1 - B.h * 0.14 * Math.pow(s, 1.5) + (f(t * 4) - 0.5) * B.h * 0.1 + (f(t * 13 + 9) - 0.5) * B.h * 0.03, 0.16]);
    }
    pts.push([B.x1 + 40, B.y1 + 40, 0.1]);
    wetWash(L.x, pts, toneOf(grey, 30, 0.4, 20), {rnd, layers: 24, alpha: 0.07, d1: 2, d2: 2, edge: 0.6});
    granulate(L, 0.35); glaze(S, L);
    const tx = B.x0 + B.w * (left ? 0.25 + rnd() * 0.1 : 0.65 + rnd() * 0.1);
    bareTree(S.x, tx, surfaceAt(pts, tx) + 3, B.h * (0.48 + rnd() * 0.12), P.ink, rnd);
    liftMist(S.x, B.y1 - B.h * 0.08, B.h * 0.05, B.x0 - 40, B.x1 + 40, 0.45, rnd);
    birds(S.x, B, 5 + Math.floor(rnd() * 4), P.ink, rnd, {size: size * 0.018, width: 2, alpha: 0.85, y0: 0.12, yh: 0.3});
  }
  // Joy: balloons drifting over green hills under a bright sky.
  function joyScene(S, B, P, rnd) {
    const skyPaint = paintFor(P, 4.4), warm = paintFor(P, 0.9), other = warm === P.accent ? P.accent2 : P.accent, green = paintFor(P, 2.4), size = Math.sqrt(B.w * B.h), L0 = layerOver(S.R, WASH);
    skyWash(L0, B, B.y0 + B.h * 0.8, toneOf(skyPaint, 84, 0.6, 35), rnd, {layers: 26});
    granulate(L0, 0.2);
    for (let i = 0; i < 4; i++) {
      const cx = B.x0 + rnd() * B.w, cy = B.y0 + B.h * (0.1 + rnd() * 0.45);
      for (let j = 0; j < 5; j++) liftDisc(L0.x, cx + gauss(rnd) * B.w * 0.06, cy + gauss(rnd) * B.h * 0.02, B.h * (0.04 + rnd() * 0.05), 0.45, 0.25);
    }
    glaze(S, L0);
    [[0.74, 0.05, 72, 0.6], [0.86, 0.06, 56, 0.75]].forEach(([yy, amp, Lv, cm], k) => {
      const L = layerOver(S.R, WASH);
      wetWash(L.x, ridge(B, B.y0 + B.h * yy, B.h * amp, 41 + k * 9 + Math.floor(rnd() * 99), 0.8 + k * 0.4), toneOf(k ? mixLab(green, P.ink, 0.2) : green, Lv, cm, 45), {rnd, layers: 22, alpha: 0.055, d1: 2, d2: 2, edge: 0.6});
      granulate(L, 0.3); glaze(S, L);
      if (!k) liftMist(S.x, B.y0 + B.h * (yy + 0.06), B.h * 0.03, B.x0 - 40, B.x1 + 40, 0.3, rnd);
    });
    const n = 2 + Math.floor(rnd() * 2) + (B.w > B.h * 1.3 ? 1 : 0), cols = [warm, other, mixLab(warm, other, 0.5)], balloons = [];
    for (let i = 0; i < n; i++) balloons.push({x: B.x0 + B.w * ((i + 0.25 + rnd() * 0.5) / n), y: B.y0 + B.h * (0.18 + rnd() * 0.32), r: size * (0.05 + rnd() * 0.05), c: cols[(i + Math.floor(rnd() * 3)) % 3]});
    balloons.sort((a, b) => a.r - b.r);
    const L = layerOver(S.R, WASH);
    for (const b of balloons) {
      const pts = [];
      for (let k = 0; k <= 12; k++) { const a = Math.PI * (0.8 + (1.4 * k) / 12); pts.push([b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, 0.05]); }
      pts.push([b.x + b.r * 0.22, b.y + b.r * 1.3, 0.03], [b.x - b.r * 0.22, b.y + b.r * 1.3, 0.03]);
      wetWash(L.x, pts, toneOf(b.c, 64, 1, 60), {rnd, layers: 12, alpha: 0.11, d1: 2, d2: 2, edge: 0.9});
    }
    granulate(L, 0.25); glaze(S, L);
    S.x.save(); S.x.lineCap = "round";
    for (const b of balloons) {
      S.x.strokeStyle = toneOf(b.c, 42, 1, 55); S.x.globalAlpha = 0.4; S.x.lineWidth = Math.max(1, b.r * 0.04);
      for (const s of [-1, 0, 1]) { S.x.beginPath(); S.x.moveTo(b.x, b.y - b.r); S.x.quadraticCurveTo(b.x + s * b.r * 0.62, b.y + b.r * 0.1, b.x + s * b.r * 0.14, b.y + b.r * 1.28); S.x.stroke(); }
      const by = b.y + b.r * 1.62, bw = b.r * 0.26;
      S.x.strokeStyle = P.ink; S.x.fillStyle = P.ink; S.x.globalAlpha = 0.8; S.x.lineWidth = 0.9;
      S.x.beginPath(); S.x.moveTo(b.x - b.r * 0.2, b.y + b.r * 1.3); S.x.lineTo(b.x - bw / 2, by); S.x.moveTo(b.x + b.r * 0.2, b.y + b.r * 1.3); S.x.lineTo(b.x + bw / 2, by); S.x.stroke();
      S.x.fillRect(b.x - bw / 2, by, bw, b.r * 0.2);
      liftDisc(S.x, b.x - b.r * 0.38, b.y - b.r * 0.35, b.r * 0.32, 0.4, 0.3);
    }
    S.x.restore();
    birds(S.x, B, 2, P.ink, rnd, {size: size * 0.014});
  }
  // Blue: rain over a field and one tree, a puddle in front.
  function rainScene(S, B, P, rnd) {
    const blue = paintFor(P, 4.5), grey = mixLab(blue, P.ink, 0.3), hz = B.y0 + B.h * (0.6 + rnd() * 0.06), sky = layerOver(S.R, WASH);
    skyWash(sky, B, hz + B.h * 0.08, toneOf(grey, 66, 0.5, 30), rnd, {layers: 26});
    wetWash(sky.x, [[B.x0 - 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 - 60, 0.2], [B.x1 + 60, B.y0 + B.h * 0.25, 0.7], [B.x0 - 60, B.y0 + B.h * 0.3, 0.7]], toneOf(grey, 50, 0.5, 30), {rnd, layers: 22, alpha: 0.05});
    granulate(sky, 0.35);
    liftMist(sky.x, B.y0 + B.h * 0.32, B.h * 0.05, B.x0 - 40, B.x1 + 40, 0.25, rnd);   // a paler band where the rain thins
    glaze(S, sky);
    const L = layerOver(S.R, WASH), green = mixLab(grey, paintFor(P, 2.4), 0.4);
    wetWash(L.x, ridge(B, hz, B.h * 0.025, 7 + Math.floor(rnd() * 99), 2), toneOf(grey, 52, 0.5, 30), {rnd, layers: 18, alpha: 0.05, d1: 2, d2: 2});
    bandWash(L, B, hz + B.h * 0.05, toneOf(green, 62, 0.5, 30), rnd, {layers: 20});
    granulate(L, 0.3); glaze(S, L);
    liftMist(S.x, hz + B.h * 0.02, B.h * 0.03, B.x0 - 40, B.x1 + 40, 0.35, rnd);
    const L2 = layerOver(S.R, WASH), tx = B.x0 + B.w * (rnd() < 0.5 ? 0.3 + rnd() * 0.1 : 0.6 + rnd() * 0.1);
    leafyTree(S, L2, tx, hz + B.h * 0.1, B.h * 0.42, toneOf(grey, 42, 0.6, 30), P.ink, rnd);
    granulate(L2, 0.3); glaze(S, L2);
    const px = B.x0 + B.w * (0.35 + rnd() * 0.3), py = B.y0 + B.h * 0.88, pw = B.w * 0.22, ph = B.h * 0.025;
    S.x.save(); S.x.translate(px, py); S.x.scale(pw / ph, 1);
    const g = S.x.createRadialGradient(0, 0, 0, 0, 0, ph);
    g.addColorStop(0, "rgba(0,0,0,0.5)"); g.addColorStop(0.7, "rgba(0,0,0,0.4)"); g.addColorStop(1, "rgba(0,0,0,0)");
    S.x.globalCompositeOperation = "destination-out"; S.x.fillStyle = g; S.x.beginPath(); S.x.arc(0, 0, ph, 0, Math.PI * 2); S.x.fill(); S.x.restore();
    S.x.save(); S.x.strokeStyle = toneOf(grey, 40, 0.5, 30); S.x.globalAlpha = 0.35; S.x.lineWidth = 1;
    for (let i = 0; i < 4; i++) { const rr = 3 + rnd() * 8; S.x.beginPath(); S.x.ellipse(px + gauss(rnd) * pw * 0.3, py + gauss(rnd) * ph * 0.3, rr * 2, rr * 0.5, 0, 0, Math.PI * 2); S.x.stroke(); }
    S.x.restore();
    // The rain: some streaks lifted, some painted.
    const slant = 0.18 + rnd() * 0.1;
    for (const pass of [0, 1]) {
      S.x.save(); S.x.lineCap = "round"; S.x.globalCompositeOperation = pass ? "source-over" : "destination-out";
      S.x.strokeStyle = pass ? toneOf(grey, 36, 0.5, 30) : "#000"; S.x.lineWidth = pass ? 0.9 : 1.2; S.x.globalAlpha = pass ? 0.22 : 0.35; S.x.beginPath();
      for (let i = 0, n = Math.round((B.w * B.h) / 2600); i < n; i++) { const x = B.x0 - 20 + rnd() * (B.w + 40), y = B.y0 + rnd() * B.h, l = B.h * (0.03 + rnd() * 0.06); S.x.moveTo(x, y); S.x.lineTo(x - l * slant, y + l); }
      S.x.stroke(); S.x.restore();
    }
  }
  // Wonder: a path winding off into misty hills, a far tower at the end of it.
  function wonderScene(S, B, P, rnd) {
    const blue = paintFor(P, 4.4), warm = blue === P.accent ? P.accent2 : P.accent, green = paintFor(P, 2.4), size = Math.sqrt(B.w * B.h), hz = B.y0 + B.h * (0.44 + rnd() * 0.05), sky = layerOver(S.R, WASH);
    skyWash(sky, B, hz + B.h * 0.06, toneOf(blue, 80, 0.6, 35), rnd, {layers: 26});
    wetWash(sky.x, [[B.x0 - 60, hz - B.h * 0.18, 0.5], [B.x1 + 60, hz - B.h * 0.22, 0.5], [B.x1 + 60, hz + 10, 0.05], [B.x0 - 60, hz + 10, 0.05]], toneOf(warm, 84, 0.6, 40), {rnd, layers: 20, alpha: 0.045, d1: 2});
    granulate(sky, 0.2);
    for (const yy of [0.12, 0.26]) liftMist(sky.x, B.y0 + B.h * yy, B.h * 0.02, B.x0 + B.w * rnd() * 0.3, B.x1 - B.w * rnd() * 0.3, 0.45, rnd);
    glaze(S, sky);
    const twx = B.x0 + B.w * (0.3 + rnd() * 0.4);
    let mid = null, near = null;
    [[0.0, 0.06, 74, 0.5], [0.1, 0.07, 62, 0.65], [0.24, 0.08, 48, 0.8]].forEach(([dy, amp, Lv, cm], k) => {
      const L = layerOver(S.R, WASH), pts = ridge(B, hz + B.h * dy, B.h * amp, 23 + k * 11 + Math.floor(rnd() * 99), 0.9 + k * 0.3);
      wetWash(L.x, pts, toneOf(k ? mixLab(green, blue, 0.6 - k * 0.25) : blue, Lv, cm, 40), {rnd, layers: 22, alpha: 0.055, d1: 2, d2: 2, edge: 0.6});
      granulate(L, 0.3); glaze(S, L);
      if (!k) {   // the tower, small and far
        const ty = surfaceAt(pts, twx) + 2, th = B.h * 0.09, tw = B.h * 0.016;
        S.x.save(); S.x.globalAlpha = 0.7; S.x.fillStyle = toneOf(mixLab(blue, P.ink, 0.4), 50, 0.5, 30);
        S.x.beginPath(); S.x.moveTo(twx - tw, ty); S.x.lineTo(twx - tw * 0.8, ty - th); S.x.lineTo(twx, ty - th - tw * 2.2); S.x.lineTo(twx + tw * 0.8, ty - th); S.x.lineTo(twx + tw, ty); S.x.closePath(); S.x.fill(); S.x.restore();
      }
      if (k < 2) liftMist(S.x, hz + B.h * (dy + 0.04), B.h * 0.035, B.x0 - 40, B.x1 + 40, 0.4, rnd);
      if (k === 1) mid = pts; else if (k === 2) near = pts;
    });
    // The path, lifted out of the hills, narrowing as it goes.
    const vx = B.x0 + B.w * (0.4 + rnd() * 0.2), vy = surfaceAt(mid, vx) + 3, xb = B.x0 + B.w * (0.45 + rnd() * 0.1), yb = B.y1 + 20, W0 = B.w * 0.2, ph = rnd() * Math.PI * 2;
    const at = t => [vx + (xb - vx) * (1 - t) + Math.sin(t * Math.PI * 2 + ph) * B.w * 0.12 * Math.pow(1 - t, 0.8), vy + (yb - vy) * (1 - t) * (1 - t), W0 * Math.pow(1 - t, 1.2) + 1.5];
    const left = [], right = [];
    for (let i = 0; i <= 20; i++) { const [x, y, w] = at(i / 20); left.push([x - w / 2, y, 0.02]); right.push([x + w / 2, y, 0.02]); }
    const path = [...left, ...right.reverse()];
    S.x.save(); S.x.globalCompositeOperation = "destination-out"; wetWash(S.x, path, "#000", {rnd, layers: 6, alpha: 0.2, d1: 2, d2: 1}); S.x.restore();
    S.x.save(); S.x.globalAlpha = 0.25; S.x.fillStyle = toneOf(warm, 86, 0.5, 40); polygon(S.x, path.map(([x, y]) => ({x, y}))); S.x.fill();
    S.x.strokeStyle = toneOf(mixLab(green, P.ink, 0.4), 36, 0.7, 40); S.x.lineCap = "round"; S.x.lineWidth = 1.2; S.x.globalAlpha = 0.35; S.x.beginPath();
    for (let i = 0; i < 60; i++) { const t = rnd() * 0.6, [x, y, w] = at(t), s = rnd() < 0.5 ? -1 : 1, gx = x + s * (w / 2 + rnd() * 6), l = 3 + (1 - t) * 10 * rnd(); S.x.moveTo(gx, y); S.x.lineTo(gx + gauss(rnd) * 2, y - l); }
    S.x.stroke(); S.x.restore();
    const L3 = layerOver(S.R, WASH), tc = toneOf(mixLab(green, P.ink, 0.3), 44, 0.6, 40);
    for (const fx of [0.12 + rnd() * 0.08, 0.8 + rnd() * 0.08]) { const x = B.x0 + B.w * fx; leafyTree(S, L3, x, surfaceAt(near, x) + B.h * 0.06, B.h * (0.18 + rnd() * 0.08), tc, P.ink, rnd); }
    granulate(L3, 0.3); glaze(S, L3);
    birds(S.x, B, 3, P.ink, rnd, {size: size * 0.01, width: 1.2, alpha: 0.6, y0: 0.15, yh: 0.15});
  }
  const SCENE_PAINTERS = {"scene-night": nightScene, "scene-forest": forestScene, "scene-sea": seaScene, "scene-warm": warmScene, "scene-love": loveScene,
    "scene-magic": magicScene, "scene-dread": dreadScene, "scene-joy": joyScene, "scene-rain": rainScene, "scene-wonder": wonderScene};
  // The scene, its edges left ragged as a wash leaves them, glazed onto the card.
  function paintScene(ctx, b, P, B, rnd) {
    const pad = 30, R = {x: B.x0 - pad, y: B.y0 - pad, w: B.w + 2 * pad, h: B.h + 2 * pad};
    R.w += R.w % 2; R.h += R.h % 2;   // even, so the half-size layers line up
    const S = layerOver(R, 1);
    SCENE_PAINTERS[b.ornament](S, B, P, rnd);
    const M = layerOver(R, WASH);
    wetWash(M.x, [[B.x0, B.y0, 0.07], [B.x0 + B.w / 2, B.y0, 0.05], [B.x1, B.y0, 0.05], [B.x1, B.y0 + B.h / 2, 0.05], [B.x1, B.y1, 0.05], [B.x0 + B.w / 2, B.y1, 0.05], [B.x0, B.y1, 0.07], [B.x0, B.y0 + B.h / 2, 0.08]],
      "#000", {rnd, layers: 26, alpha: 0.12, d1: 2, d2: 3});
    glaze(S, M, "destination-in");
    ctx.save(); ctx.globalCompositeOperation = "multiply"; ctx.drawImage(S.c, R.x, R.y); ctx.restore();
    return R;
  }
  /* Over a painting that fills the card, a wash of the paper itself behind
   * the words: about four fifths opaque, so the painting shows through faintly,
   * its edge soft and a little ragged, well clear of the words. */
  const VEIL = 0.84;
  function paperVeil(ctx, block, B, W, H, P, rnd) {
    const p = Math.round(Math.min(W, H) * 0.07);   // and never past the painting's own edge
    const V = {x0: Math.max(B.x0, block.x - p), y0: Math.max(B.y0, block.y - p), x1: Math.min(B.x1, block.x + block.w + p), y1: Math.min(B.y1, block.y + block.h + p)};
    const R = {x: V.x0 - 24, y: V.y0 - 24, w: V.x1 - V.x0 + 48, h: V.y1 - V.y0 + 48};
    R.w += R.w % 2; R.h += R.h % 2;
    const L = layerOver(R, WASH), cx = (V.x0 + V.x1) / 2, cy = (V.y0 + V.y1) / 2;
    wetWash(L.x, [[V.x0, V.y0, 0.04], [cx, V.y0, 0.03], [V.x1, V.y0, 0.04], [V.x1, cy, 0.03], [V.x1, V.y1, 0.04], [cx, V.y1, 0.03], [V.x0, V.y1, 0.04], [V.x0, cy, 0.03]],
      "#000", {rnd, layers: 24, alpha: 0.14, d1: 2, d2: 3});
    // The paper's own colours, as the background lays them (bg into bg2), where the wash went.
    const g = L.x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, P.bg); g.addColorStop(1, P.bg2);
    L.x.save(); L.x.globalCompositeOperation = "source-in"; L.x.fillStyle = g; L.x.fillRect(R.x, R.y, R.w, R.h); L.x.restore();
    ctx.save(); ctx.globalAlpha = VEIL; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(L.c, R.x, R.y, R.w, R.h); ctx.restore();
    return {...V, w: V.x1 - V.x0, h: V.y1 - V.y0};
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
   * `opts.ornaments`, `opts.mark` or `opts.veil` false leaves those out. */
  function draw(canvas, b, card, opts = {}) {
    if (!valid(b)) b = brief(card.text);
    const ctx = canvas.getContext("2d"), painted = b.layout === PAINTED, type = TYPES[b.type], orn = ORNAMENTS[b.ornament];
    let P = paletteOf(b, card.colours);
    // Watercolour needs light paper: a dark palette gives way to the scene's own.
    if (painted && luminance(P.bg) < 0.4) P = PALETTES[MOODS[b.mood]?.scene?.palettes[0] || "parchment"];
    const geo = layout(ctx, b, card);
    canvas.width = geo.width; canvas.height = geo.height;
    const W = geo.width, H = geo.height, m = Math.min(W, H), rnd = random(b.seed);
    background(ctx, W, H, P, rnd);
    const pad = m * 0.035;
    const keep = [{x: geo.block.x - pad, y: geo.block.y - pad, w: geo.block.w + 2 * pad, h: geo.block.h + 2 * pad}];
    let ornaments = 0, panel = null, veil = null;
    if (opts.ornaments !== false) {
      if (painted) {
        panel = geo.panel; paintScene(ctx, b, P, panel, rnd); ornaments = 1;
        if (geo.paint === "veil" && opts.veil !== false) veil = paperVeil(ctx, geo.block, panel, W, H, P, rnd);
      } else ornaments = decorate(ctx, W, H, b, P, orn, keep, rnd, m);
    }
    let accented = 0, marked = false;
    if (opts.words !== false) accented = lettering(ctx, W, b, P, type, geo);
    if (opts.words !== false && opts.mark !== false) {
      const tile = markTile(P.muted);
      if (tile) {
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
        ctx.drawImage(tile, geo.mark.x, geo.mark.y, geo.mark.size, geo.mark.size); ctx.restore(); marked = true;
      }
    }
    // A watercolour card is on textured paper, words and all.
    const textured = painted || !!orn?.bloom;
    if (textured) { ctx.save(); ctx.globalCompositeOperation = "multiply"; ctx.drawImage(paperFor(W, H), 0, 0, W, H); ctx.restore(); }
    return {...geo, ornaments, accented, marked, colours: {...P}, brief: b, keep, painted, panel, veil, textured};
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
      ctx.fillText("“", geo.box.x + geo.box.w / 2, geo.text.y - geo.quote * 0.05 + geo.size * 0.35); ctx.restore();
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
    const ruleW = Math.min(64, c.w * 0.5), ruleX = b.layout === "scatter" || b.layout === PAINTED ? c.x : geo.box.x + geo.box.w / 2 - ruleW / 2, ruleY = c.y - geo.size * 0.45;
    ctx.beginPath(); ctx.moveTo(ruleX, ruleY); ctx.lineTo(ruleX + ruleW, ruleY); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.fillStyle = P.muted; ctx.textBaseline = "top"; ctx.textAlign = "left"; setCaption(ctx, type, c.size);
    ctx.fillText(c.text, c.x, c.y); ctx.restore();
    return accented;
  }

  // The reading alone, for checking and (later) the Advanced pickers.
  function reading(text, opts = {}) {
    const r = readPassage(tidy(text), opts.note || "", opts.define, opts.earlier);
    return {...r.read, why: r.why, look: r.look, quiet: r.quiet, scores: r.scores, whys: r.whys};
  }
  const listCopy = x => (x ? {...x, words: x.words.slice()} : null);

  return {brief, reading, valid, label, alt, ready, layout, draw, tidy, forms, coverColours, typesetColours, typesetTone, validColours,
    accentInk: p => accentInk(typeof p === "string" ? PALETTES[p] : p), palette: name => ({...PALETTES[name]}), QUIET: Object.keys(QUIET),
    PALETTES: Object.keys(PALETTES), ORNAMENTS: ORNAMENT_NAMES.slice(), LAYOUTS: LAYOUTS.slice(), TYPES: Object.keys(TYPES), MOODS: MOOD_ORDER.slice(),
    SCENES: SCENE_NAMES.slice(), PAINTED, PAINTINGS: PAINTINGS.slice(), TIMES: TIMES.slice(), PLACES: PLACES.slice(),
    FAMILIES: FAMILIES.map(f => ({id: f.id, name: f.name, moods: f.moods.map(m => m[0])})),
    TROPE_GROUPS: TROPE_GROUPS.map(g => ({id: g.id, name: g.name, tropes: g.tropes.map(t => t[0])})),
    mood: id => listCopy(Object.hasOwn(PASSAGE_MOODS, id) ? PASSAGE_MOODS[id] : null),
    trope: id => listCopy(Object.hasOwn(TROPES, id) ? TROPES[id] : null),
    moodName: m => MOODS[m]?.name || ""};
});
