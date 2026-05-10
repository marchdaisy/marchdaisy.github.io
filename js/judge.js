/* Go rules engine + judge.
   Board conventions used throughout:
     - rows and cols are 1-indexed (matching the raw answer data)
     - board is a 19x19 2D array: 0=empty, 1=black, 2=white
*/
(() => {
  const N = 19;

  function makeEmpty() {
    const b = new Array(N);
    for (let i = 0; i < N; i++) b[i] = new Array(N).fill(0);
    return b;
  }

  function cloneBoard(b) {
    const c = new Array(N);
    for (let i = 0; i < N; i++) c[i] = b[i].slice();
    return c;
  }

  function makeFromProblem(prob) {
    const b = makeEmpty();
    for (const [r, c] of (prob.black || [])) b[r - 1][c - 1] = 1;
    for (const [r, c] of (prob.white || [])) b[r - 1][c - 1] = 2;
    return b;
  }

  function neighbors(r, c) {
    const out = [];
    if (r > 0) out.push([r - 1, c]);
    if (r < N - 1) out.push([r + 1, c]);
    if (c > 0) out.push([r, c - 1]);
    if (c < N - 1) out.push([r, c + 1]);
    return out;
  }

  // Flood-fill a connected group starting at (r,c). Returns {stones, liberties}.
  function groupOf(board, r, c) {
    const color = board[r][c];
    if (color === 0) return null;
    const visited = new Set();
    const libs = new Set();
    const stones = [];
    const stack = [[r, c]];
    while (stack.length) {
      const [cr, cc] = stack.pop();
      const k = cr * N + cc;
      if (visited.has(k)) continue;
      visited.add(k);
      stones.push([cr, cc]);
      for (const [nr, nc] of neighbors(cr, cc)) {
        const nv = board[nr][nc];
        if (nv === 0) libs.add(nr * N + nc);
        else if (nv === color && !visited.has(nr * N + nc)) stack.push([nr, nc]);
      }
    }
    return { stones, liberties: libs };
  }

  function boardHash(board) {
    // simple string hash for ko detection (fast enough for 19x19)
    let s = '';
    for (let r = 0; r < N; r++) s += board[r].join('');
    return s;
  }

  /**
   * Try to play a move. Returns:
   *   { ok: true,  board, captured, newHash }  on success
   *   { ok: false, reason }                   on rejection
   *
   * @param board         board array (not mutated)
   * @param r, c          1-indexed row/col
   * @param color         1=black, 2=white
   * @param prevHashes    array of previous position hashes (for superko)
   */
  function tryPlay(board, r1, c1, color, prevHashes) {
    const r = r1 - 1, c = c1 - 1;
    if (r < 0 || r >= N || c < 0 || c >= N) return { ok: false, reason: 'out' };
    if (board[r][c] !== 0) return { ok: false, reason: 'occupied' };
    const nb = cloneBoard(board);
    nb[r][c] = color;
    const opp = color === 1 ? 2 : 1;
    const captured = [];
    for (const [nr, nc] of neighbors(r, c)) {
      if (nb[nr][nc] === opp) {
        const g = groupOf(nb, nr, nc);
        if (g && g.liberties.size === 0) {
          for (const [sr, sc] of g.stones) {
            nb[sr][sc] = 0;
            captured.push([sr, sc]);
          }
        }
      }
    }
    // suicide check
    const self = groupOf(nb, r, c);
    if (self.liberties.size === 0) return { ok: false, reason: 'suicide' };
    const newHash = boardHash(nb);
    if (prevHashes && prevHashes.includes(newHash)) {
      return { ok: false, reason: 'ko' };
    }
    return { ok: true, board: nb, captured, newHash };
  }

  /** Return true if a coordinate pair is the out-of-bounds variation separator (20,20). */
  function isTerminator(r, c) { return r === 20 && c === 20; }

  /**
   * Judge a user Black move at a given step in the answer sequence.
   *
   * The original binary data uses (20,20) as a variation-branch separator.
   * Everything after the first (20,20) is an alternative line for a different
   * white response – we treat (20,20) as "primary sequence complete".
   *
   * @param problem     the problem object (with .answer array of [r,c] pairs)
   * @param answerStep  index in problem.answer[] of the expected Black move (0, 2, 4, ...)
   * @param r, c        1-indexed position the user played
   *
   * Returns { correct: bool, done: bool }
   *   correct – whether the move matches the expected Black move at answerStep
   *   done    – whether the primary sequence is now fully completed
   */
  function judgeMove(problem, answerStep, r, c) {
    const ans = problem.answer || [];
    if (answerStep >= ans.length) return { correct: false, done: false };
    const [er, ec] = ans[answerStep];
    if (!isTerminator(er, ec) && (er !== r || ec !== c)) return { correct: false, done: false };
    // Correct – check if the white response (or sequence end) terminates the primary line
    const whiteIdx = answerStep + 1;
    const nextBlackIdx = answerStep + 2;
    const whiteIsTerminator = whiteIdx >= ans.length ||
      isTerminator(ans[whiteIdx][0], ans[whiteIdx][1]);
    const done = nextBlackIdx >= ans.length || whiteIsTerminator;
    return { correct: true, done };
  }

  /** Legacy single-move judge kept for backward compatibility. */
  function judgeFirstMove(problem, r, c) {
    const v = judgeMove(problem, 0, r, c);
    return { correct: v.correct, moveType: v.correct ? 'answer' : 'wrong' };
  }

  window.GTJudge = {
    N,
    makeEmpty,
    cloneBoard,
    makeFromProblem,
    tryPlay,
    boardHash,
    judgeMove,
    judgeFirstMove,
  };
})();
