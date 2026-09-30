(async () => {
  const snapshot = () => ({book: BOOK, chapter: current, href: curFrame().dataset.href,
    scrollX: curFrame().contentWindow.scrollX, scrollY: curFrame().contentWindow.scrollY,
    label: pageEl.textContent, navigation: activeNavigation?.phase || null,
    anchor: localStorage.getItem(K('anchor-' + spine[current])),
    position: localStorage.getItem(K('scroll-' + spine[current])),
    page: localStorage.getItem(K('page-' + spine[current]))});
  const before = snapshot();
  const clone = (fn, env) => new Function('env', 'with(env){return (' + fn.toString() + ')}')(env);
  const results = [];
  const record = (name, pass, details) => results.push({name, pass, details});
  for (const paged of [false, true]) {
    for (const scenario of ['same', 'move', 'before-restore']) {
      const old = paged ? 2 : 100, next = scenario === 'same' ? old : paged ? 9 : 900;
      const positionKey = (paged ? 'page-' : 'scroll-') + 'fixture';
      const data = new Map(Object.entries({[positionKey]: String(old),
        'anchor-fixture': '{"offset":100}', 'anchorT-fixture': '10', 'posT-fixture': '10'}));
      const initial = JSON.stringify([...data]);
      const env = {lastCheckpoint: null, restoreBound: scenario !== 'before-restore',
        K: x => x, Date: {now: () => 20}, localStorage: {
          getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,String(v)),
          removeItem: k => data.delete(k)}};
      for (const fn of [storedCheckpointTimes, stampPosT, dropStoredAnchor, noteCheapPosition])
        env[fn.name] = clone(fn, env);
      const start = performance.now();
      env.noteCheapPosition('fixture', 0, paged ? next : null, paged ? 0 : next, paged);
      const elapsedMs = performance.now() - start;
      const pass = scenario === 'before-restore' ? JSON.stringify([...data]) === initial
        : scenario === 'same' ? data.get('anchorT-fixture') === '10' && data.get('posT-fixture') === '10' && data.has('anchor-fixture')
        : !data.has('anchor-fixture') && data.get('posT-fixture') === '20' && data.get(positionKey) === String(next);
      record((paged ? 'paged' : 'scroll') + '-' + scenario, pass, {elapsedMs, stored: Object.fromEntries(data)});
    }
  }
  // Run the installed display function against fake DOM/state, not live book statistics.
  const line = {dataset: {}, setAttribute(k,v) {this[k] = v;}};
  const env = {curFrame: () => ({contentWindow: {document: {documentElement: {}, body: {}}}}),
    current: 0, spine: ['a','b'], wordCounts: [9000,1000], totalWords: 10000,
    sourcePages: [null,10], readingSpeed: {wpm: 200}, pageEl: {},
    rsTrack: n => {env.trackedWords = n;}, paintScrub: n => {env.thumb = n;},
    document: {getElementById: id => id === 'progress-line' ? line : null},
    updateBmActive: () => {}, tocTitles: {}};
  env.cacheComplete = clone(cacheComplete,env);
  clone(updateGlobalProgress,env)(0.5);
  record('partial-pages-complete-skewed-words', env.thumb === 0.25 && env.trackedWords === 4500 && env.pageEl.textContent === '…',
    {thumb: env.thumb, trackedWords: env.trackedWords, label: env.pageEl.textContent});
  for (const frac of [0, .1, .25, .5, .9, 1]) {
    const a = window.__provisionalAlloc(frac,10);
    record('allocation-' + frac, Math.abs((a.chapter + a.local)/10 - frac) < 1e-10, a);
  }
  const captureMs = [];
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 100));
    const doc = curFrame().contentDocument;
    const t = performance.now(); ReadingLayout.capture(doc); captureMs.push(performance.now()-t);
  }
  const after = snapshot();
  return {scope: 'Installed Android WebView functions; isolated checkpoint storage and display fixtures. Capture timing uses real visible chapter. No lifecycle/relaunch or physical gesture test.',
    userAgent: navigator.userAgent, before, after, results, captureMs,
    bookAndPositionUnchanged: before.book === after.book && before.chapter === after.chapter && before.scrollX === after.scrollX && before.scrollY === after.scrollY,
    storedPositionUnchanged: before.anchor === after.anchor && before.position === after.position && before.page === after.page};
})()
