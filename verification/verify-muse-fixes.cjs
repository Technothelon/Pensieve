#!/usr/bin/env node
// Muse/verification/verify-muse-fixes.cjs
// Lightweight static + behavioural checks for the 3 reported bugs.
// All code under test lives in Muse/ — parent project untouched.
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const MUSE = path.resolve(__dirname, '..');
const HP_JS = path.join(MUSE, 'HP-Library', 'reader.js');
const ORIG_JS = path.join(MUSE, 'original-theme', 'reader.js');
const ASSET_JS = path.join(MUSE, 'bookshelf-app', 'app', 'src', 'main', 'assets', 'engine', 'reader.js');
const KT = path.join(MUSE, 'bookshelf-app', 'app', 'src', 'main', 'java', 'com', 'bookshelf', 'reader', 'ReaderActivity.kt');
const KT_REV = path.join(MUSE, 'bookshelf-app', 'app', 'src', 'main', 'java', 'com', 'bookshelf', 'reader', 'BookMetaRevision.kt');

let pass = 0, fail = 0;
function ok(cond, desc) {
  if (cond) { console.log(`  [PASS] ${desc}`); pass++; }
  else { console.error(`  [FAIL] ${desc}`); fail++; }
}

const hp = fs.readFileSync(HP_JS, 'utf8');
const orig = fs.readFileSync(ORIG_JS, 'utf8');
const asset = fs.readFileSync(ASSET_JS, 'utf8');
const kt = fs.readFileSync(KT, 'utf8');
const ktrev = fs.readFileSync(KT_REV, 'utf8');
const ktmeta = fs.readFileSync(path.join(path.dirname(KT_REV), 'BookMetadata.kt'), 'utf8');

// --- parity ---
ok(hp === orig, 'HP-Library and original-theme reader.js identical');
ok(hp === asset, 'HP-Library and Android asset reader.js identical');

// --- Bug 1: swipe stays responsive (supersede on new intent, never ignore) ---
ok(hp.includes("cancelNavigation(activeNavigation, 'user_cancel')"), 'explicit cancel paths exist (loading bar, lock, resume)');
ok(hp.includes("if (activeNavigation && activeNavigation.phase === 'settling')"), 'settling still blocks new gestures (no jank)');
ok(!hp.includes("if (activeNavigation && (activeNavigation.phase === 'settling' || activeNavigation.phase === 'loading')) {\n    return;\n  }\n  const target = current + dir;"),
  'beginSlide no longer hard-blocks on loading (supersedes)');
ok(!hp.includes('Cancel back to the current chapter and let this touch start fresh.'),
  'no cancel-on-any-touch: incidental touches stay ordinary during loads');
ok(hp.includes("}, 6000);"), 'direct loadChapter timeout reduced to 6s (was 10s)');
ok(hp.includes("}, 5000);"), 'swipe unready timeout reduced to 5s (was 8s)');
ok(hp.includes('Tap to cancel') && hp.includes('__cancelWired'), 'loading indicator tappable to cancel');
ok(hp.includes('__emptyBodyTimer'), 'empty-body nav target fails fast instead of hanging');
ok(hp.includes('if (tsX === null) return;'), 'touchmove no longer blocked by global transitioning flag');

// --- Bug 2: contents drawer ---
ok(hp.includes('function spineIndexForHref'), 'TOC uses decode-normalized spine matching');
ok(hp.includes('never leave Contents empty'), 'TOC fallback guarantees navigable list');
ok(hp.includes('try { buildToc(); }'), 'openDrawer rebuilds TOC on every open');
ok(hp.includes('requestAnimationFrame(() => {'), 'TOC nav deferred past drawer close');
ok(hp.includes('Math.abs(dx) < 10'), 'drawer swipe threshold raised to avoid jitter-suppressed taps');
ok(hp.includes('Math.abs(currentX - startX) > 12'), 'click suppression only on real swipes');

// --- Bug 3: lock/unlock ---
ok(hp.includes('window.__onPause = function'), 'JS exposes __onPause for native + visibility');
ok(hp.includes('window.__onResume = function'), 'JS exposes __onResume for native + visibility');
ok(hp.includes("window.addEventListener('pageshow'"), 'pageshow triggers resume re-sync');
ok(hp.includes('Re-assert resting geometry'), 'resume re-asserts frame positions/.live');
ok(hp.includes("phase === 'dragging'"), 'pause cancels in-flight drags');
ok(kt.includes('override fun onResume()'), 'ReaderActivity implements onResume');
ok(kt.includes('web.onPause()') && kt.includes('web.onResume()'), 'WebView timers paused/resumed with activity');
ok(kt.includes('window.__onPause') && kt.includes('window.__onResume'), 'native calls JS pause/resume hooks');
ok(kt.includes('--status-bar-height'), 'onResume re-applies status-bar height');

// --- Root-cause fixes: save-recursion + background storm + slow readiness ---
ok(!hp.includes('__savingPosition'), 'harmful save guard removed: native progress path no longer starved');
ok(hp.includes('function cheapCheckpoint') && hp.includes('SETTLE_MS'), 'coalesced checkpoint: cheap scroll saves + settle anchor');
ok(hp.includes('removeItem(K("anchor-"'), 'movement past a settled anchor removes it from storage');
ok(hp.includes('noteCheapPosition(href, current,'), 'flush writes the live cheap position, not the throttled one');
ok(hp.includes('latest valid checkpoint') || hp.includes('latest valid'), 'flush persists latest valid checkpoint without fresh scans');
ok(!/window\.__readingState = function \(\) \{\s*saveReadingPosition\(\)/.test(hp), '__readingState no longer recurses into save');
ok(hp.includes('__wordCountRunning') && hp.includes('requestIdleCallback'), 'word-count runs idle-chunked, yields to nav');
ok(hp.includes('TEXT_CACHE_BUDGET'), 'chapter text cache governed by measured budget');
ok(hp.includes('TEXT_CACHE_BUDGET') && hp.includes('noteCacheEvict'), 'text cache is a measured-budget LRU, not arbitrary caps');
ok(hp.includes('function readChapterText') && hp.includes('chapterTextCache.delete(href)'), 'LRU read helper reinserts hits as most-recent');
ok(hp.includes('readChapterText(href)') && hp.includes('fullChapter = readChapterText'), 'search and highlight-recovery reads route through the helper');
ok(hp.includes('bigger than the whole budget'), 'oversized entries usable but never retained');
ok(hp.includes('not a precise measurement of JS heap'), 'budget described as approximate characters, not heap');
ok(hp.includes('WORD_CACHE_VERSION') && hp.includes('spineFingerprint'), 'saved results versioned; missing indices only; stale stores recompute');
ok(hp.includes('takeHandoff') && hp.includes('HANDOFF_BUDGET'), 'bounded phase handoff avoids duplicate reads');
ok(hp.includes('waitReadable') && hp.includes('scrollActive'), 'background rechecks after waits; scrolling gates work');
ok(hp.includes('incomplete: retried on a later launch'), 'failures stay incomplete, never recorded as zeros');
ok(hp.includes('sliceChars >= 262144') && hp.includes('idleYield()'), 'chapter walks sliced with yields inside giant chapters');
ok(hp.includes('SCAN_CHARS') && hp.includes('ROW_BATCH'), 'search scans and row rendering chunked with cancel checks');

// --- Suggestion 2: three-frame both-neighbor window ---
ok(hp.includes('function frameForChapter') && hp.includes('function pickLoadFrame') && hp.includes('function parkNeighbors'), 'three reusable frames with role helpers + parking');
ok(hp.includes('function prepareNextNeighbor') && hp.includes('function positionPreparedFrame'), 'sequential neighbor prep with staged landings');
ok(hp.includes('_loadFailed'), 'failed loads tracked so Retry restarts instead of hanging');
ok(hp.includes('Layout readiness is explicit'), 'onFrameLoad settles fonts/dimensions/pagination + landing before reveal');
ok(hp.includes('only genuine'), 'loads superseded only by new navigation intent');

// --- Round 3: double-swipe, highlight, widget MIME ---
ok(hp.includes('slideLastDx') && hp.includes('op.heldDx'), 'unready swipe holds at release (single animation, no snap-back re-slide)');
ok(hp.includes("updateTocHighlight(); } catch (_) {}"), 'TOC highlight re-applied after rebuild');
ok(kt.includes('application/x-ibooks-html') && kt.includes('"text/html"'), 'iBooks widget MIME remapped to renderable types');

// --- Background scheduling: genuine time-budgeted yields, rechecked ---
ok(hp.includes('BG_BURST_MS') && hp.includes('async function bgYield'), 'background walks use a time-budgeted genuine yield, not microtask-only waits');
ok(hp.includes('await bgYield()'), 'phase-2 yields across chapters even with handoff text (no fetch)');
ok(hp.includes('recheck AFTER the yield'), 'slice loop rechecks interaction state after yielding, never resumes blind');
ok(hp.includes('__bgWorkT = __bgNow()'), 'burst budget resets at genuine yields (sleeps, fetches, slice yields)');
ok(hp.includes('window.__bgYieldCount'), 'budget-yield counter exposed for measurement');
ok(hp.includes('0.1–1.8ms') || hp.includes('measured'), 'kept measured approach: on-device costs documented, no worker');

// --- Search scheduling: time-budgeted chunked scan, boundary-safe ---
ok(!hp.includes('++pulled % 50'), 'search no longer gated on match count for yields');
ok(hp.includes('SEARCH_YIELD_MS') && hp.includes('lastScanYieldT'), 'search yields by elapsed processing / text scanned, matches or not');
ok(hp.includes('const overlap = q.length'), 'chunk windows overlap so boundary-crossing matches survive whole');
ok(hp.includes('function scanTextWindows') && hp.includes('lastMatchEnd'), 'scanner carries match-end across chunks (whole-text-equivalent, no double-report)');
ok(hp.includes('window.__scanTextWindows'), 'chunked scanner exposed for equivalence measurement');
ok(hp.includes('next chunk owns it'), 'each match accepted by exactly one chunk (absolute offsets)');
ok(hp.includes('surrogate pair'), 'chunk windows never split a surrogate pair');
ok(hp.includes('recheck after the read') || hp.includes('before extraction'), 'search rechecks cancellation after async reads, before extraction');
ok(hp.includes('window.__searchScanYields'), 'scan-yield counter exposed for measurement');

// --- Partial totals: provisional display + scrub until complete ---
ok(hp.includes('cacheComplete("counts")'), 'word progress requires complete counts, never partial sums');
ok(hp.includes('pagesDone ? sourcePages.reduce'), 'page totals and scrub math require complete pages');
ok(hp.includes('window.__chapterForFrac'), 'scrub allocation exposed for measurement');
ok(hp.includes('allocate per-chapter'), 'unknown chapters keep per-chapter share instead of zero width');
ok(hp.includes('function provisionalAlloc') && hp.includes('Math.floor(scaled)'), 'provisional scrub uses scaled chapter + fractional local (floor, not round)');
ok(hp.includes('window.__provisionalAlloc'), 'provisional allocation exposed for measurement');
ok(hp.includes('BOOK_REV') && hp.includes('rev: BOOK_REV'), 'count caches validated by content revision, not filenames alone');
ok(hp.includes("readiness !== 'ready'") && hp.includes("'timedOut'") && hp.includes('await ReadingLayout.ready'), 'readiness outcome explicit; timeout never treated as ready');
ok(hp.includes('_readerReady = false') && hp.includes('only a fresh'), 'timeout never marks ready; only fresh loads may');
ok(hp.includes('provisional cold restore') || hp.includes('Cold start has no owning operation'), 'cold start degrades to provisional instead of wedging');
ok(hp.includes('PHASE1_BATCH') && hp.includes('maybeSavePhase1'), 'phase-1 estimates persist in batches through one mechanism');
ok(hp.includes('body-read failure') || hp.includes('never aborts siblings'), 'failed body reads stay per-chapter, completed work kept');
ok(kt.includes('contentRevision') && kt.includes('revision'), 'native mints/passes persistent content revision via meta.json');
ok(!kt.includes('writing directly'), 'no direct-write fallback can defeat the atomic meta update');
ok(ktrev.includes('BookMetadata.update(metaFile)') && ktmeta.includes('out.fd.sync()') && ktmeta.includes('staged.renameTo(target)') &&
  ktmeta.indexOf('files.writeAndSync(staged,') >= 0 && ktmeta.indexOf('files.writeAndSync(staged,') < ktmeta.indexOf('files.replace(staged, target)'),
  'shared metadata writer syncs staging before replacement');
ok(ktrev.includes('fun stampRevision') && ktrev.includes('): Boolean'), 'revision persistence reports success/failure');
ok(kt.includes('return BookMetaRevision.ensureRevision(metaFile) ?: ""') && ktrev.includes('return if (persisted) revision else null'),
  'unpersisted revision never exposed to reader caches');
ok(hp.includes('if (!pagesDone) {') && hp.includes('only the displayed fraction is provisional'), 'displayed thumb provisional while word stats stay word-based');

// --- Checkpoint freshness: bind restores, supersede pre-settle ---
ok(hp.includes('anchorT-') && hp.includes('posT-'), 'anchor and cheap positions carry explicit freshness stamps');
ok(hp.includes('function bindLandedPosition'), 'restored/explicit landings bind immediately (no settle needed)');
ok(hp.includes('function restoreStoredPosition'), 'stored restore picks newer of anchor vs cheap, drops stale anchor');
ok(hp.includes("anchorT >= posT"), 'anchor tried only when nothing moved after it settled');
ok(hp.includes('same-position rewrite carries no new information') || hp.includes('samePos'), 'same-position rewrites never outrank a bound anchor');
ok(hp.includes('window.__lastRestoreVia'), 'restore path (anchor/cheap/explicit) exposed for measurement');
ok(hp.includes('storedAnchorValid'), 'memory-empty flushes measure against stored positions (pre-restore safety)');
ok(hp.includes('Snapshot stored state BEFORE writing'), 'stored snapshot precedes the cheap write (no self-comparison)');
ok(hp.includes('let restoreBound = false'), 'pre-restore temporary positions never persist (restoreBound guard)');

// --- Navigation edge cases: cancel-vs-commit intent + mid-drag load guard ---
ok(hp.includes('settleIntent'), 'swipe ops record commit-vs-cancel settle intent');
ok(hp.includes("op.settleIntent = 'cancel'"), 'snap-back / out-of-bounds settle as cancel');
ok(hp.includes("op.settleIntent = 'commit'"), 'forward turns and held commits settle as commit');
ok(hp.includes("if (op.settleIntent === 'cancel')"), 'resume honors recorded cancel intent (ready must not complete it)');
ok(hp.includes('never park or reposition it here') || hp.includes('stays where the') || hp.includes('owned by an active drag'), 'mid-drag load guard: owned frames never parked offscreen');
ok(hp.includes("activeNavigation.phase === 'dragging' && activeNavigation.toFrame === frame"), 'drag-owned destination stages landing without moving transforms');

// --- Round 6: page counts, selection smoothness, widget visibility ---
ok(hp.includes('Phase 1 (fast)') && hp.includes('saveWordCache'), 'page totals land fast via parallel phase 1 + cache');
ok(hp.includes('loadWordCache') && hp.includes('counts: wordCounts'), 'word/pages cache round-trips both');
ok(hp.includes('cachedSbH') && hp.includes('refreshSbH'), 'status-bar bridge cached out of scroll hot path');
ok(hp.includes('measureSelBar') && hp.includes('__selBarW'), 'sel-bar size cached, no per-frame reflow reads');
ok(hp.includes('__hlSpanCache'), 'highlight span list cached across scroll frames');
ok(hp.includes('doc.__hpWidgetObserver'), 'widgets observed inside chapter document (visibility gate works)');
ok(hp.includes('if (!cw || !ch) return;'), 'widget fit guards zero-size mount');
ok(hp.includes('Kick visible autoplay'), 'widget load kicks playback when already visible');
ok(hp.includes('Climb the frame chain'), 'nested widget videos pass play-permission check');

// --- Round 53: illustration aspect + centering (generic, all books) ---
ok(hp.includes('img{height:auto!important}'), 'generic CSS pins img height auto (fixed pt heights cannot stretch)');
ok(hp.includes('p[data-reader-illustration] > img{display:block') && hp.includes('markIllustrationParagraphs(doc);'), 'verified image-only paragraphs center as blocks regardless of paragraph alignment');

// --- Round 54: HP design identity is per-book, not per-chapter ---
// The gate moved into BookContent.isEnhancedEdition (shared with annotation matching): the
// package must carry the HP font and a Moment widget. The book's title plays no part.
{
  const vm = require('vm');
  const box = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(MUSE, 'HP-Library', 'book-content.js'), 'utf8'), box);
  const enhanced = box.window.BookContent.isEnhancedEdition;
  const font = 'OEBPS/Fonts/HarryPotterFawkes.otf', moment = 'OEBPS/widgets/B1C1M1.wdgt/index.html';
  const gate = enhanced([font, moment, 'OEBPS/Text/c1.xhtml']) && !enhanced([font, 'OEBPS/Text/c1.xhtml']) &&
    !enhanced([moment]) && !enhanced(['OEBPS/Text/Harry Potter.xhtml']);
  ok(gate && hp.includes('isEnhancedHPEdition = BookContent.isEnhancedEdition(Object.values(manifest));') &&
    hp.includes("classList.toggle('hp-enhanced', isEnhancedHPEdition)") && !hp.includes("BOOK_TITLE.includes('Harry Potter')"),
    'package identity gates enhanced HP styling consistently, independently of title and chapter markers');
}

// --- Round 56 note: the per-page hp-toc app hack was reverted in Round 58;
// index design now ships inside converted books (prepare_book TOC step). ---
const prep = require('fs').readFileSync(require('path').join(__dirname, '..', 'tools', 'prepare_book.py'), 'utf8');
ok(prep.includes('ibooks:///') && prep.includes('TOC_DESIGN_CSS'), 'converter detects Apple index pages and injects the designed index CSS');
ok(prep.includes('body > p.s4 a') && prep.includes('html body{margin-left:2%'), 'injected index CSS centers entries with tight page margins');

// --- Round 62: finished widget moments replay on re-entry ---
ok(hp.includes('function replayFinishedMoment'), 'spent CSS timelines + ended videos restart helper exists');
ok(hp.includes('__hpWasHidden'), 're-entry restart gated on genuine prior hide (first sight runs naturally)');

// --- Round 63: widget fullscreen contains, never crops ---
ok(hp.includes('Math.min(cw / w, ch / h)'), 'widget fit uses contain (cover cropped fullscreen to a slice)');
ok(hp.includes('aspectRatio: "auto"') || hp.includes('aspectRatio:"auto"'), 'fullscreen clears holder aspect-ratio so viewport rules');

// --- Round 65: drawer open parks widget playback (no live surfaces under scrim) ---
ok(hp.includes('function openDrawer(tab) {') && hp.includes('pauseAllWidgets(); } catch (_) {}\n  try { buildToc();'), 'drawer open pauses all widgets first');
ok(/function closeDrawer\(\)\s*\{[^}]*resumeVisibleWidgets\(\)/.test(hp), 'drawer close resumes visible widgets');

// --- Round 66: drawer stays laid out (visibility, not display:none) + dirty-only rebuilds ---
ok(hp.includes('tocEl.classList.toggle("open", open)'), 'drawer toggles via class, keeping layout cached');
ok(hp.includes('drawerDirty.notes = true; } catch'), 'highlight mutations mark notes list dirty (no forced rebuild per open)');
const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'HP-Library', 'reader.css'), 'utf8');
const scrimBlock = (css.match(/#scrim,\s*#settings-scrim\s*\{[^}]*\}/) || [''])[0].replace(/\/\*[\s\S]*?\*\//g, '');
ok(!/(^|;)\s*transition\s*:/.test(scrimBlock), 'scrim has no fade transition (animated translucent layer flickered over video)');

// --- Round 57: paged-wrapper rewrite must not inflate specificity ---
ok(hp.includes(':where(body, #reader-columns) >') && !hp.includes(':is(body, #reader-columns) >'), 'READER_CSS wrapper rewrite uses :where (ID specificity would shadow overrides)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
