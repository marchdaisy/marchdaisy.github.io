/* Data + progress storage */
(() => {
  const STORAGE_KEY = 'gotrainer.v1';
  const state = {
    index: null,         // levels index
    levels: {},          // levelKey -> level data
    progress: load(),
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      const parsed = JSON.parse(raw);
      const merged = Object.assign(defaults(), parsed);
      migrate(merged);
      return merged;
    } catch (e) {
      return defaults();
    }
  }

  function defaults() {
    return {
      name: '',
      sound: true,
      theme: 'light',
      problems: {},        // "ASH1:1" -> {tries, solved, firstSolvedAt, wrongCount, demoUsed}
      wrongbook: [],       // ["ASH1:3", ...]  (unique, insertion order)
      lastPlay: null,      // {level, id}
      exams: {},           // levelKey -> bestScoreOutOf20
      certs: {},           // levelKey -> {name, dateIso, tier}
      _schemaVer: 2,
    };
  }

  /**
   * One-time data migration: run on every load, idempotent.
   * v1 → v2: add tier to old certs; remove obsolete magnifier field.
   */
  function migrate(p) {
    // Remove old magnifier setting (no longer used)
    delete p.magnifier;

    // Assign tier to old-format certs that have no tier field.
    // Old certs were issued at ≥80% → treat as tier 3 (优秀勋章, 85% threshold).
    // If solve count later reaches 100% they can naturally upgrade to tier 4.
    let dirty = false;
    for (const k of Object.keys(p.certs || {})) {
      const c = p.certs[k];
      if (c && c.tier === undefined) {
        c.tier = 3;
        dirty = true;
      }
    }
    // Ensure wrongbook has no duplicates (defensive)
    if (Array.isArray(p.wrongbook)) {
      p.wrongbook = [...new Set(p.wrongbook)];
    }
    if (p._schemaVer !== 2) { p._schemaVer = 2; dirty = true; }
    if (dirty) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch (e) {}
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress)); } catch (e) {}
  }

  async function loadIndex() {
    if (state.index) return state.index;
    const res = await fetch('data/index.json', { cache: 'no-cache' });
    state.index = await res.json();
    return state.index;
  }

  async function loadLevel(levelKey) {
    if (state.levels[levelKey]) return state.levels[levelKey];
    const idx = await loadIndex();
    const meta = idx.levels.find((l) => l.key === levelKey);
    if (!meta) throw new Error('Unknown level: ' + levelKey);
    const res = await fetch('data/' + meta.file, { cache: 'no-cache' });
    const data = await res.json();
    state.levels[levelKey] = data;
    return data;
  }

  function key(levelKey, id) { return levelKey + ':' + id; }

  function recordAttempt(levelKey, id, correct, demoUsed) {
    const k = key(levelKey, id);
    const p = state.progress.problems[k] || { tries: 0, solved: false, wrongCount: 0 };
    p.tries += 1;
    if (correct) {
      if (!p.solved) p.firstSolvedAt = Date.now();
      p.solved = true;
      // Remove from wrongbook ONLY if the problem was never gotten wrong AND demo was not used.
      // If they ever made a mistake (wrongCount > 0) or used demo, keep in wrongbook for review.
      if (!demoUsed && p.wrongCount === 0) {
        const idx = state.progress.wrongbook.indexOf(k);
        if (idx >= 0) state.progress.wrongbook.splice(idx, 1);
      }
    } else {
      p.wrongCount += 1;
      if (!state.progress.wrongbook.includes(k)) {
        state.progress.wrongbook.push(k);
      }
    }
    state.progress.problems[k] = p;
    save();
  }

  /** Mark that the user viewed the answer demo – immediately adds to wrongbook. */
  function markDemoUsed(levelKey, id) {
    const k = key(levelKey, id);
    const p = state.progress.problems[k] || { tries: 0, solved: false, wrongCount: 0 };
    p.demoUsed = true;
    if (!state.progress.wrongbook.includes(k)) {
      state.progress.wrongbook.push(k);
    }
    state.progress.problems[k] = p;
    save();
  }

  function setLastPlay(levelKey, id) {
    state.progress.lastPlay = { level: levelKey, id };
    save();
  }

  function problemStatus(levelKey, id) {
    return state.progress.problems[key(levelKey, id)] || null;
  }

  function levelStats(levelKey, total) {
    let solved = 0, wrong = 0, tried = 0;
    for (let i = 1; i <= total; i++) {
      const s = problemStatus(levelKey, i);
      if (!s) continue;
      tried++;
      if (s.solved) solved++;
      else if (s.wrongCount > 0) wrong++;
    }
    return { solved, wrong, tried, total };
  }

  function clearAll() {
    state.progress = defaults();
    save();
  }

  function setSetting(k, v) {
    state.progress[k] = v;
    save();
  }

  /** Issue or upgrade a tier certificate. tier = 1..4. Never downgrades. */
  function issueCertificate(levelKey, name, tier) {
    const existing = state.progress.certs[levelKey];
    if (existing && existing.tier >= tier) return existing; // no downgrade
    state.progress.certs[levelKey] = { name, dateIso: new Date().toISOString(), tier };
    save();
    return state.progress.certs[levelKey];
  }

  /** Return current cert tier (0 if none) for a level. */
  function certTier(levelKey) {
    const c = state.progress.certs[levelKey];
    return c ? (c.tier || 3) : 0; // old certs without tier treated as tier 3
  }

  window.GTData = {
    state,
    loadIndex,
    loadLevel,
    recordAttempt,
    setLastPlay,
    certTier,
    markDemoUsed,
    problemStatus,
    levelStats,
    clearAll,
    setSetting,
    issueCertificate,
    save,
  };
})();
