/* Main app: screens, routing, per-problem play flow, wrongbook, certificate */
(() => {
  const { GTData, GTJudge, GTBoard } = window;
  const { tryPlay, makeFromProblem } = GTJudge;

  // ----- Sounds (Web Audio synthesized) -----
  function initSounds() {
    if (window.GTSfx) window.GTSfx.setMuted(!GTData.state.progress.sound);
  }
  function playSound(kind) {
    if (!GTData.state.progress.sound || !window.GTSfx) return;
    switch (kind) {
      case 'PlayGo': return window.GTSfx.playStone();
      case 'Win':    return window.GTSfx.playCorrect();
      case 'Lose':   return window.GTSfx.playWrong();
      case 'Hint':   return window.GTSfx.playHint();
    }
  }

  // ----- Views -----
  const views = {
    home: document.getElementById('view-home'),
    list: document.getElementById('view-list'),
    play: document.getElementById('view-play'),
  };
  function showView(name) {
    for (const k of Object.keys(views)) views[k].classList.toggle('hidden', k !== name);
    window.scrollTo(0, 0);
  }

  // ----- Toast -----
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function toast(msg, kind = '', ms = 1500) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + kind;
    toastTimer = setTimeout(() => { toastEl.classList.remove('show'); }, ms);
  }

  // ----- HOME -----
  async function renderHome() {
    const idx = await GTData.loadIndex();
    const grid = document.getElementById('level-grid');
    grid.innerHTML = '';
    for (const lv of idx.levels) {
      const stats = GTData.levelStats(lv.key, lv.count);
      const pct = lv.count ? Math.round((stats.solved / lv.count) * 100) : 0;
      const card = document.createElement('div');
      card.className = 'level-card';
      card.innerHTML = `
        <div class="lc-name">${escapeHtml(lv.name)}</div>
        <div class="lc-kyu">共 ${lv.count} 题</div>
        <div class="lc-stats"><span>已通过 ${stats.solved}</span><span>${pct}%</span></div>
        <div class="lc-bar"><span style="width:${pct}%"></span></div>
      `;
      card.addEventListener('click', () => openList(lv.key));
      grid.appendChild(card);
    }

    // wrongbook count
    const wbCount = GTData.state.progress.wrongbook.length;
    document.getElementById('wrongbook-count').textContent = wbCount + ' 题';
    const wbBtn = document.getElementById('btn-wrongbook');
    wbBtn.disabled = wbCount === 0;

    // resume
    const last = GTData.state.progress.lastPlay;
    const rbtn = document.getElementById('btn-resume');
    const rinfo = document.getElementById('resume-info');
    if (last) {
      rbtn.disabled = false;
      const name = (idx.levels.find((l) => l.key === last.level) || {}).name || last.level;
      rinfo.textContent = `${name} · 第 ${last.id} 题`;
      rbtn.onclick = () => openPlay(last.level, last.id);
    } else {
      rbtn.disabled = true;
      rinfo.textContent = '—';
    }

    // cert banner: show highest tier across all levels
    const certs = GTData.state.progress.certs;
    const banner = document.getElementById('cert-banner');
    const ckeys = Object.keys(certs);
    if (ckeys.length) {
      banner.classList.remove('hidden');
      // find the most recently issued cert
      const latest = ckeys[ckeys.length - 1];
      const lvName = (idx.levels.find((l) => l.key === latest) || {}).name || latest;
      const t = GTData.certTier(latest);
      const tierInfo = CERT_TIERS.find((x) => x.tier === t) || CERT_TIERS[0];
      document.getElementById('cert-banner-icon').textContent = tierInfo.icon;
      document.getElementById('cert-text').textContent =
        `已获得「${lvName.split(' ')[0]}」${tierInfo.label}！`;
    } else {
      banner.classList.add('hidden');
    }
  }

  // ----- LIST -----
  // listState.levelKey = null means "aggregate across all levels" (used for wrongbook all view)
  let listState = { levelKey: null, mode: 'level' /* | 'wrong' */ };
  async function openList(levelKey, mode = 'level') {
    listState = { levelKey, mode };
    showView('list');
    const idx = await GTData.loadIndex();
    const lv = levelKey ? idx.levels.find((l) => l.key === levelKey) : null;
    let title;
    if (mode === 'wrong' && !levelKey) title = '错题本 · 全部级别';
    else if (mode === 'wrong') title = '错题本 · ' + (lv ? lv.name : levelKey);
    else title = lv ? lv.name : levelKey;
    document.getElementById('list-title').textContent = title;
    renderList();
  }

  function renderList() {
    const filter = document.getElementById('list-filter').value;
    const wrap = document.getElementById('problem-list');
    wrap.innerHTML = '';
    wrap.classList.toggle('aggregated', listState.mode === 'wrong' && !listState.levelKey);
    const idx = GTData.state.index;
    const allLevels = (idx && idx.levels) || [];

    const renderProbCell = (levelKey, id) => {
      const s = GTData.problemStatus(levelKey, id);
      let cls = 'prob-cell';
      if (s && s.solved) cls += ' ok';
      else if (s && s.wrongCount > 0) cls += ' wrong';
      if (filter === 'solved' && !(s && s.solved)) return null;
      if (filter === 'unsolved' && (s && s.solved)) return null;
      if (filter === 'wrong' && !(s && s.wrongCount > 0 && !s.solved)) return null;
      const el = document.createElement('div');
      el.className = cls;
      el.innerHTML = `${id}${s && s.solved ? '<span class="badge">✓</span>'
                          : s && s.wrongCount > 0 ? '<span class="badge">✗</span>' : ''}`;
      el.addEventListener('click', () => openPlay(levelKey, id));
      return el;
    };

    // Aggregate wrongbook view: group by level with section headers
    if (listState.mode === 'wrong' && !listState.levelKey) {
      const byLevel = {};
      for (const k of GTData.state.progress.wrongbook) {
        const [lk, idStr] = k.split(':');
        (byLevel[lk] = byLevel[lk] || []).push(parseInt(idStr, 10));
      }
      let any = false;
      for (const lv of allLevels) {
        const ids = byLevel[lv.key];
        if (!ids || !ids.length) continue;
        const cells = ids.map((id) => renderProbCell(lv.key, id)).filter(Boolean);
        if (!cells.length) continue;
        any = true;
        const header = document.createElement('h3');
        header.className = 'wb-section';
        header.textContent = `${lv.name}（${cells.length} 题）`;
        wrap.appendChild(header);
        const grid = document.createElement('div');
        grid.className = 'wb-grid';
        for (const c of cells) grid.appendChild(c);
        wrap.appendChild(grid);
      }
      if (!any) wrap.innerHTML = '<div class="skeleton">（错题本是空的）</div>';
      return;
    }

    // Single-level view (regular browse OR per-level wrongbook)
    const levelKey = listState.levelKey;
    const total = (allLevels.find((l) => l.key === levelKey) || {}).count || 0;
    let ids = [];
    if (listState.mode === 'wrong') {
      ids = GTData.state.progress.wrongbook
        .filter((k) => k.startsWith(levelKey + ':'))
        .map((k) => parseInt(k.split(':')[1], 10));
    } else {
      for (let i = 1; i <= total; i++) ids.push(i);
    }
    for (const id of ids) {
      const cell = renderProbCell(levelKey, id);
      if (cell) wrap.appendChild(cell);
    }
    if (!wrap.children.length) {
      wrap.innerHTML = '<div class="skeleton">（没有匹配的题目）</div>';
    }
  }
  document.getElementById('list-filter').addEventListener('change', renderList);
  document.getElementById('btn-list-back').addEventListener('click', () => showView('home'));

  // ----- PLAY -----
  const boardEl = document.getElementById('board');
  let boardView = null;
  // play state:
  //   answerStep      – index in answer[] of the next expected Black move (0, 2, 4, …)
  //   checkpointBoard – board snapshot to restore on wrong move (after last white response)
  //   checkpointHashes
  //   usedDemo        – true if user triggered showAnswerDemo for this problem
  let play = null;
  let hintState = 0;  // 0: none, 1: region, 2: exact

  function setAssistButtonsEnabled(enabled) {
    const hintBtn = document.getElementById('btn-hint');
    const ansBtn  = document.getElementById('btn-show-answer');
    hintBtn.disabled = !enabled;
    ansBtn.disabled  = !enabled;
    hintBtn.title = enabled ? '提示' : '先尝试一次后再使用';
    ansBtn.title  = enabled ? '正解演示' : '先尝试一次后再使用';
  }
  let timerInterval = null;
  let playStartMs = 0;

  async function openPlay(levelKey, id) {
    const level = await GTData.loadLevel(levelKey);
    const problem = level.problems.find((p) => p.id === id);
    if (!problem) { toast('题目不存在', 'err'); return; }

    showView('play');
    if (!boardView) {
      boardView = new GTBoard.BoardView(boardEl, {
        onPlay: (r, c) => onUserPlay(r, c),
      });
    }

    const startBoard = makeFromProblem(problem);
    const startHash  = GTJudge.boardHash(startBoard);
    play = {
      levelKey, id, problem,
      startBoard,
      curBoard: GTJudge.cloneBoard(startBoard),
      hashes: [startHash],
      answerStep: 0,          // index in answer[] for next expected black move
      checkpointBoard: GTJudge.cloneBoard(startBoard),
      checkpointHashes: [startHash],
      locked: false,
      attempted: false,
      usedDemo: false,
    };
    hintState = 0;

    document.getElementById('play-title').textContent = problem.title || '（题目）';
    document.getElementById('play-sub').textContent =
      `${level.name} · 第 ${id} / ${level.count} 题`;
    document.getElementById('status-left').textContent = '请黑先行棋';
    document.getElementById('status-right').textContent = '';
    boardView.setBoard(play.curBoard);
    boardView.enableInput(true);
    setAssistButtonsEnabled(false);
    updateNavButtons();
    resetTimer();
    startTimer();
    GTData.setLastPlay(levelKey, id);
  }

  function onUserPlay(r, c) {
    if (!play || play.locked) return;
    const move = tryPlay(play.curBoard, r, c, 1, play.hashes);
    if (!move.ok) {
      flashErr(move.reason === 'occupied' ? '此处已有子' :
               move.reason === 'suicide'  ? '此处不入气' :
               move.reason === 'ko'       ? '打劫禁手' : '不可落子');
      return;
    }

    // First attempt at the current step → unlock hint/demo
    if (!play.attempted) {
      play.attempted = true;
      setAssistButtonsEnabled(true);
    }

    const verdict = GTJudge.judgeMove(play.problem, play.answerStep, r, c);

    // Apply stone visually regardless of correct/wrong
    play.curBoard = move.board;
    play.hashes.push(move.newHash);
    boardView.setBoard(play.curBoard);
    boardView.setLastMove(r, c);
    playSound('PlayGo');

    if (!verdict.correct) {
      // Record wrong attempt at any step (wrongCount tracks total mistakes)
      GTData.recordAttempt(play.levelKey, play.id, false);
      flashErr('再想想 ✗');
      playSound('Lose');
      document.getElementById('status-left').textContent = '落错啦，从此处重试';
      // Restore checkpoint after a short pause
      setTimeout(() => {
        if (!play) return;
        play.curBoard   = GTJudge.cloneBoard(play.checkpointBoard);
        play.hashes     = play.checkpointHashes.slice();
        boardView.setBoard(play.curBoard);
        boardView.clearHint();
        document.getElementById('status-left').textContent =
          play.answerStep === 0 ? '请黑先行棋' : `继续！第 ${play.answerStep / 2 + 1} 手`;
      }, 900);
      return;
    }

    // ---- Correct move ----
    hintState = 0;
    boardView.clearHint();

    if (verdict.done) {
      // All black moves done – problem solved
      GTData.recordAttempt(play.levelKey, play.id, true, play.usedDemo);
      flashOk('全对！做完啦 ✓');
      playSound('Win');
      const totalBlack = Math.ceil((play.problem.answer || []).length / 2);
      const label = totalBlack > 1 ? `正确 ✓ （共 ${totalBlack} 手）` : '正确 ✓';
      document.getElementById('status-left').textContent = label;
      document.getElementById('status-right').textContent = getTimerText();
      stopTimer();
      play.locked = true;
      maybeIssueCertificate(play.levelKey);
    } else {
      // More moves to go – show intermediate success and auto-play white
      const blackNum = play.answerStep / 2 + 1;
      flashOk(`第 ${blackNum} 手正确！`);
      play.locked = true;
      setTimeout(() => playWhiteResponse(), 500);
    }
  }

  /** Auto-play the white response at answerStep+1, then unlock for user's next black. */
  function playWhiteResponse() {
    if (!play) return;
    const ans = play.problem.answer || [];
    const whiteIdx = play.answerStep + 1;
    // (20,20) or beyond = primary sequence already done; judgeMove handles this case
    if (whiteIdx >= ans.length) return;
    const [wr, wc] = ans[whiteIdx];
    // (20,20) is a variation separator – skip it, sequence is complete
    if (wr === 20 && wc === 20) return;
    const m = tryPlay(play.curBoard, wr, wc, 2, play.hashes);
    if (m.ok) {
      play.curBoard = m.board;
      play.hashes.push(m.newHash);
      boardView.setBoard(play.curBoard);
      boardView.setLastMove(wr, wc);
      playSound('PlayGo');
    }
    // Save checkpoint after white responds
    play.checkpointBoard   = GTJudge.cloneBoard(play.curBoard);
    play.checkpointHashes  = play.hashes.slice();
    play.answerStep        += 2;
    play.locked             = false;
    const nextBlackNum = play.answerStep / 2 + 1;
    document.getElementById('status-left').textContent = `继续！请落第 ${nextBlackNum} 手`;
  }

  /** Full answer demo from the beginning (for showAnswerDemo / hint).
   *  Plays the primary answer sequence only (stops at the (20,20) variation separator). */
  function playAnswerSequence(forceFromStart) {
    if (!play) return;
    const ans = play.problem.answer || [];
    if (ans.length === 0) return;
    let board   = GTJudge.cloneBoard(play.startBoard);
    let hashes  = [GTJudge.boardHash(board)];
    boardView.setBoard(board);
    boardView.enableInput(false);
    play.locked = true;
    let i = 0;
    const step = () => {
      if (i >= ans.length) {
        document.getElementById('status-right').textContent = '（演示结束）';
        return;
      }
      const [r, c] = ans[i];
      // (20,20) marks end of primary variation – stop demo here
      if (r === 20 && c === 20) {
        document.getElementById('status-right').textContent = '（演示结束）';
        return;
      }
      if (r < 1 || r > 19 || c < 1 || c > 19) { i++; return step(); }
      const color = (i % 2 === 0) ? 1 : 2;
      const m = tryPlay(board, r, c, color, hashes);
      if (!m.ok) { i++; return step(); }
      board = m.board;
      hashes.push(m.newHash);
      boardView.setBoard(board);
      boardView.setLastMove(r, c);
      playSound('PlayGo');
      i++;
      setTimeout(step, 550);
    };
    setTimeout(step, 200);
  }

  function flashOk(msg) {
    toast(msg, 'ok');
    boardEl.parentElement.classList.remove('flash-ok'); void boardEl.offsetWidth;
    boardEl.parentElement.classList.add('flash-ok');
  }
  function flashErr(msg) {
    toast(msg, 'err');
    boardEl.parentElement.classList.remove('flash-err'); void boardEl.offsetWidth;
    boardEl.parentElement.classList.add('flash-err');
  }

  function updateNavButtons() {
    if (!play) return;
    const total = (GTData.state.index.levels.find((l) => l.key === play.levelKey) || {}).count || 0;
    document.getElementById('btn-prev').disabled = (play.id <= 1);
    document.getElementById('btn-next').disabled = (play.id >= total);
  }

  function resetBoard() {
    if (!play) return;
    const startHash = GTJudge.boardHash(play.startBoard);
    play.curBoard          = GTJudge.cloneBoard(play.startBoard);
    play.hashes            = [startHash];
    play.answerStep        = 0;
    play.checkpointBoard   = GTJudge.cloneBoard(play.startBoard);
    play.checkpointHashes  = [startHash];
    play.locked            = false;
    hintState = 0;
    boardView.setBoard(play.curBoard);
    boardView.clearHint();
    boardView.enableInput(true);
    document.getElementById('status-left').textContent = '请黑先行棋';
    document.getElementById('status-right').textContent = '';
    resetTimer(); startTimer();
  }

  function giveHint() {
    if (!play) return;
    if (!play.attempted) { toast('先尝试一次再使用提示', 'hint'); return; }
    const ans = play.problem.answer || [];
    if (ans.length === 0) { toast('本题没有记录正解', 'hint'); return; }
    // Hint for the CURRENT expected black move
    const step = play.answerStep;
    if (step >= ans.length) { toast('已完成全部正解', 'hint'); return; }
    const [r, c] = ans[step];
    if (r === 20 && c === 20) { toast('已完成全部正解', 'hint'); return; }
    playSound('Hint');
    if (hintState === 0) {
      const rmin = Math.max(0, r - 3), rmax = Math.min(18, r + 1);
      const cmin = Math.max(0, c - 3), cmax = Math.min(18, c + 1);
      boardView.setHintRegion(rmin, rmax, cmin, cmax);
      const label = step === 0 ? '正解在高亮区域内' : `第 ${step / 2 + 1} 手在高亮区域内`;
      toast(label, 'hint');
      hintState = 1;
    } else {
      boardView.clearHint();
      boardView.setMarker(r, c, 'yellow', 'circle');
      const label = step === 0 ? '正解位置' : `第 ${step / 2 + 1} 手位置`;
      toast(label, 'hint');
      hintState = 2;
    }
  }

  function showAnswerDemo() {
    if (!play) return;
    if (!play.attempted) { toast('先尝试一次再看正解', 'hint'); return; }
    // Mark demo used: add to wrongbook immediately, even if later solved
    if (!play.usedDemo) {
      play.usedDemo = true;
      GTData.markDemoUsed(play.levelKey, play.id);
    }
    const wasAttempted = play.attempted;
    resetBoard();
    play.attempted = wasAttempted;
    play.usedDemo  = true;              // preserve after reset
    setAssistButtonsEnabled(true);
    playAnswerSequence(true);
    document.getElementById('status-left').textContent = '正解演示中...';
  }

  function gotoDelta(delta) {
    if (!play) return;
    const total = (GTData.state.index.levels.find((l) => l.key === play.levelKey) || {}).count || 0;
    const next = play.id + delta;
    if (next < 1 || next > total) return;
    openPlay(play.levelKey, next);
  }

  // ----- timer -----
  function resetTimer() { playStartMs = 0; document.getElementById('timer').textContent = '00:00'; }
  function startTimer() {
    stopTimer();
    playStartMs = Date.now();
    timerInterval = setInterval(() => {
      document.getElementById('timer').textContent = getTimerText();
    }, 500);
  }
  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }
  function getTimerText() {
    if (!playStartMs) return '00:00';
    const s = Math.floor((Date.now() - playStartMs) / 1000);
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  // ----- Certificate -----
  // ----- Certificate tiers -----
  const CERT_TIERS = [
    { tier: 1, pct: 0.30, label: '入门勋章', icon: '🌟',
      msg: (name) => `${name}，您已踏上围棋之路！坚持就是胜利。`,
      title: '初阶达成' },
    { tier: 2, pct: 0.60, label: '进步勋章', icon: '🥈',
      msg: (name) => `${name}，您的坚持令人钦佩！过半题目已拿下。`,
      title: '进步达成' },
    { tier: 3, pct: 0.85, label: '优秀勋章', icon: '🥇',
      msg: (name) => `${name}，实力出众！85% 的题目已顺利完成。`,
      title: '优秀达成' },
    { tier: 4, pct: 1.00, label: '满分勋章', icon: '👑',
      msg: (name) => `${name}，恭喜全部完成！棋艺臻于完美，实至名归！`,
      title: '满分完美' },
  ];

  function maybeIssueCertificate(levelKey) {
    const lv = GTData.state.index.levels.find((l) => l.key === levelKey);
    if (!lv) return;
    const stats = GTData.levelStats(levelKey, lv.count);
    const pct = stats.solved / lv.count;
    const currentTier = GTData.certTier(levelKey);
    // Find the highest newly-unlocked tier
    let toAward = null;
    for (const t of CERT_TIERS) {
      if (pct >= t.pct && t.tier > currentTier) toAward = t;
    }
    if (!toAward) return;
    const name = GTData.state.progress.name || '棋友';
    GTData.issueCertificate(levelKey, name, toAward.tier);
    showCertificate(levelKey, name, toAward, stats, lv);
  }

  function showCertificate(levelKey, name, tierInfo, stats, lv) {
    if (!tierInfo) {
      // Called from btn-cert: find current tier
      lv = lv || GTData.state.index.levels.find((l) => l.key === levelKey);
      if (!lv) return;
      stats = stats || GTData.levelStats(levelKey, lv.count);
      const t = GTData.certTier(levelKey);
      tierInfo = CERT_TIERS.find((x) => x.tier === t) || CERT_TIERS[0];
    }
    const lvName = lv ? lv.name : levelKey;
    const kyu   = (lvName.match(/\(([^)]+)\)/) || [, '—'])[1];
    const nextT  = CERT_TIERS.find((x) => x.tier === tierInfo.tier + 1);
    const card   = document.querySelector('.cert-card');
    card.setAttribute('data-tier', tierInfo.tier);

    document.getElementById('cert-ring').textContent        = tierInfo.icon;
    document.getElementById('cert-title').textContent       = tierInfo.title;
    document.getElementById('cert-name').textContent        = name || '棋友';
    document.getElementById('cert-level-name').textContent  = lvName.split(' ')[0];
    document.getElementById('cert-kyu').textContent         = kyu;
    document.getElementById('cert-medal-label').textContent = tierInfo.label;
    document.getElementById('cert-msg').textContent         = tierInfo.msg(name || '棋友');

    // Progress bar & next milestone hint
    const pct     = Math.round((stats.solved / stats.total) * 100);
    document.getElementById('cert-progress-text').textContent =
      `已完成 ${stats.solved} / ${stats.total} 题（${pct}%）`;
    const nextEl = document.getElementById('cert-next');
    if (nextT) {
      const need = Math.ceil(stats.total * nextT.pct) - stats.solved;
      nextEl.textContent = `再完成 ${need} 题可获得 ${nextT.icon} ${nextT.label}`;
      nextEl.style.display = '';
    } else {
      nextEl.style.display = 'none';
    }
    const d = new Date();
    document.getElementById('cert-date').textContent =
      `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
    document.getElementById('cert-modal').classList.remove('hidden');
  }

  // ----- Settings -----
  function openSettings() {
    const p = GTData.state.progress;
    document.getElementById('setting-name').value = p.name || '';
    document.getElementById('setting-sound').checked = !!p.sound;
    document.getElementById('setting-dark').checked = p.theme === 'dark';
    document.getElementById('settings-modal').classList.remove('hidden');
  }
  function closeSettings() {
    const p = GTData.state.progress;
    p.name = document.getElementById('setting-name').value.trim();
    p.sound = document.getElementById('setting-sound').checked;
    if (window.GTSfx) window.GTSfx.setMuted(!p.sound);
    p.theme = document.getElementById('setting-dark').checked ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', p.theme);
    GTData.save();
    document.getElementById('settings-modal').classList.add('hidden');
    renderHome();
  }

  // ----- Misc -----
  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  }

  // ----- Wire up buttons -----
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('setting-close').addEventListener('click', closeSettings);
  document.getElementById('setting-reset').addEventListener('click', () => {
    if (confirm('确认清空所有进度、设置与错题本？')) {
      GTData.clearAll();
      document.getElementById('settings-modal').classList.add('hidden');
      renderHome();
    }
  });
  document.getElementById('cert-share').addEventListener('click', () =>
    document.getElementById('cert-modal').classList.add('hidden'));
  document.getElementById('btn-play-back').addEventListener('click', () => {
    stopTimer();
    if (play && play.locked) maybeIssueCertificate(play.levelKey);
    showView('home');
    renderHome();
  });
  document.getElementById('btn-prev').addEventListener('click', () => gotoDelta(-1));
  document.getElementById('btn-next').addEventListener('click', () => {
    if (play && play.locked) maybeIssueCertificate(play.levelKey);
    gotoDelta(1);
  });
  document.getElementById('btn-retry').addEventListener('click', resetBoard);
  document.getElementById('btn-hint').addEventListener('click', giveHint);
  document.getElementById('btn-show-answer').addEventListener('click', showAnswerDemo);
  document.getElementById('btn-wrongbook').addEventListener('click', async () => {
    const wb = GTData.state.progress.wrongbook;
    if (!wb.length) return;
    openList(null, 'wrong');   // null = aggregate across all levels
  });
  document.getElementById('btn-sound').addEventListener('click', () => {
    GTData.state.progress.sound = !GTData.state.progress.sound;
    GTData.save();
    if (window.GTSfx) window.GTSfx.setMuted(!GTData.state.progress.sound);
    document.getElementById('btn-sound').textContent = GTData.state.progress.sound ? '🔊' : '🔇';
    if (GTData.state.progress.sound && window.GTSfx) window.GTSfx.playHint(); // quick feedback
  });

  // ----- Init -----
  async function init() {
    document.documentElement.setAttribute('data-theme', GTData.state.progress.theme || 'light');
    document.getElementById('btn-sound').textContent = GTData.state.progress.sound ? '🔊' : '🔇';
    initSounds();
    await renderHome();
  }
  init().catch((e) => {
    document.getElementById('level-grid').innerHTML =
      `<div class="skeleton" style="color:#b00">加载失败：${escapeHtml(e.message || e)}<br/>请检查 data/index.json 是否存在。</div>`;
    console.error(e);
  });
})();
