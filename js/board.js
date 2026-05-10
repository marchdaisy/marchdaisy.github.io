/* Canvas 19x19 board renderer with iPad-friendly touch handling.
   The renderer auto-crops to the region that actually has stones
   (bounding box + margin), so corner problems show large stones. */
(() => {
  const N = 19;

  class BoardView {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.max(1, window.devicePixelRatio || 1);
      this.board = null;               // 19x19 array (0/1/2)
      this.cropped = null;             // {rmin, rmax, cmin, cmax}
      this.marker = null;              // {r, c, color: 'red'|'yellow', kind: 'circle'|'square'}
      this.lastMove = null;            // {r, c}
      this.onPlay = opts.onPlay || (() => {});
      this.allowInput = true;
      this.hintRegion = null;          // bounding box hint
      this._bindPointer();
      this._resize();
      window.addEventListener('resize', () => this._resize());
    }

    setBoard(board, options = {}) {
      this.board = board;
      this.cropped = computeCrop(board, options.extraMargin || 1);
      this.marker = null;
      this.lastMove = null;
      this.hintRegion = null;
      this.draw();
    }

    setMarker(r, c, color = 'red', kind = 'circle') {
      this.marker = { r, c, color, kind };
      this.draw();
    }

    setLastMove(r, c) { this.lastMove = { r, c }; this.draw(); }

    setHintRegion(rmin, rmax, cmin, cmax) {
      this.hintRegion = { rmin, rmax, cmin, cmax };
      this.draw();
    }
    clearHint() { this.hintRegion = null; this.draw(); }

    enableInput(v) { this.allowInput = !!v; }

    _resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(240, rect.width);
      const h = Math.max(240, rect.height);
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.draw();
    }

    _metrics() {
      if (!this.board || !this.cropped) return null;
      const { rmin, rmax, cmin, cmax } = this.cropped;
      const rows = rmax - rmin + 1;
      const cols = cmax - cmin + 1;
      const span = Math.max(rows, cols);
      const W = this.canvas.width, H = this.canvas.height;
      const size = Math.min(W, H);
      const cell = size / (span + 0.6);
      const gridW = (cols - 1) * cell;
      const gridH = (rows - 1) * cell;
      const offx = (W - gridW) / 2;
      const offy = (H - gridH) / 2;
      return { rmin, rmax, cmin, cmax, rows, cols, cell, offx, offy, W, H };
    }

    // pixel coords for 1-indexed (r, c)
    _pix(r1, c1, m = null) {
      const mm = m || this._metrics();
      const r = r1 - 1, c = c1 - 1;
      return [mm.offx + (c - mm.cmin) * mm.cell, mm.offy + (r - mm.rmin) * mm.cell];
    }

    // get 1-indexed (r, c) from canvas-local pixel x,y (with tolerance)
    _hit(x, y, m = null) {
      const mm = m || this._metrics();
      if (!mm) return null;
      const col = Math.round((x - mm.offx) / mm.cell) + mm.cmin;
      const row = Math.round((y - mm.offy) / mm.cell) + mm.rmin;
      if (row < 0 || row >= N || col < 0 || col >= N) return null;
      // distance from that intersection
      const [px, py] = this._pix(row + 1, col + 1, mm);
      const dx = x - px, dy = y - py;
      if (dx * dx + dy * dy > mm.cell * mm.cell * 0.36) return null;
      return { r: row + 1, c: col + 1 };
    }

    _bindPointer() {
      const c = this.canvas;
      const getXY = (ev) => {
        const rect = c.getBoundingClientRect();
        const clientX = ev.clientX !== undefined ? ev.clientX : (ev.touches && ev.touches[0].clientX);
        const clientY = ev.clientY !== undefined ? ev.clientY : (ev.touches && ev.touches[0].clientY);
        return [(clientX - rect.left) * this.dpr, (clientY - rect.top) * this.dpr];
      };
      let dragging = false;
      const onDown = (ev) => {
        if (!this.allowInput) return;
        ev.preventDefault();
        dragging = true;
        const [x, y] = getXY(ev);
        const hit = this._hit(x, y);
        if (hit && this.board[hit.r - 1][hit.c - 1] === 0) {
          this.marker = { r: hit.r, c: hit.c, color: 'preview', kind: 'preview' };
          this.draw();
        } else {
          this.marker = null;
          this.draw();
        }
      };
      const onMove = (ev) => {
        if (!dragging || !this.allowInput) return;
        ev.preventDefault();
        const [x, y] = getXY(ev);
        const hit = this._hit(x, y);
        if (hit && this.board[hit.r - 1][hit.c - 1] === 0) {
          this.marker = { r: hit.r, c: hit.c, color: 'preview', kind: 'preview' };
          this.draw();
        } else {
          this.marker = null;
          this.draw();
        }
      };
      const onUp = (ev) => {
        if (!dragging) return;
        dragging = false;
        if (!this.allowInput) { this.marker = null; this.draw(); return; }
        ev.preventDefault();
        let hit = null;
        if (this.marker && this.marker.kind === 'preview') hit = { r: this.marker.r, c: this.marker.c };
        this.marker = null;
        this.draw();
        if (hit) this.onPlay(hit.r, hit.c);
      };
      const onCancel = () => {
        dragging = false;
        if (this.marker && this.marker.kind === 'preview') this.marker = null;
        this.draw();
      };

      c.addEventListener('pointerdown', onDown, { passive: false });
      c.addEventListener('pointermove', onMove, { passive: false });
      c.addEventListener('pointerup', onUp, { passive: false });
      c.addEventListener('pointercancel', onCancel);
      c.addEventListener('pointerleave', onCancel);
      // iOS Safari may ignore some pointer events; add touch fallbacks
      c.addEventListener('touchstart', onDown, { passive: false });
      c.addEventListener('touchmove', onMove, { passive: false });
      c.addEventListener('touchend', onUp, { passive: false });
    }

    draw() {
      const ctx = this.ctx;
      const m = this._metrics();
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      if (!m) return;
      const dpr = this.dpr;
      const { rmin, rmax, cmin, cmax, rows, cols, cell, offx, offy, W, H } = m;

      // wood background
      ctx.fillStyle = '#e2b876';
      ctx.fillRect(0, 0, W, H);

      // subtle wood grain
      const grd = ctx.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.06)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);

      // hint region highlight (under grid)
      if (this.hintRegion) {
        const h = this.hintRegion;
        const [x1, y1] = this._pix(h.rmin + 1, h.cmin + 1, m);
        const [x2, y2] = this._pix(h.rmax + 1, h.cmax + 1, m);
        ctx.fillStyle = 'rgba(255, 213, 79, 0.45)';
        ctx.fillRect(x1 - cell * 0.5, y1 - cell * 0.5,
                     (x2 - x1) + cell, (y2 - y1) + cell);
      }

      // grid
      ctx.strokeStyle = '#2a1c0f';
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      for (let i = 0; i < rows; i++) {
        const y = offy + i * cell;
        ctx.moveTo(offx, y); ctx.lineTo(offx + (cols - 1) * cell, y);
      }
      for (let j = 0; j < cols; j++) {
        const x = offx + j * cell;
        ctx.moveTo(x, offy); ctx.lineTo(x, offy + (rows - 1) * cell);
      }
      ctx.stroke();

      // thicker edges if we are touching the real board edge
      ctx.lineWidth = 2.5 * dpr;
      ctx.beginPath();
      if (rmin === 0)       { ctx.moveTo(offx, offy);                 ctx.lineTo(offx + (cols - 1) * cell, offy); }
      if (rmax === N - 1)   { ctx.moveTo(offx, offy + (rows - 1)*cell); ctx.lineTo(offx + (cols - 1) * cell, offy + (rows - 1)*cell); }
      if (cmin === 0)       { ctx.moveTo(offx, offy);                 ctx.lineTo(offx, offy + (rows - 1)*cell); }
      if (cmax === N - 1)   { ctx.moveTo(offx + (cols - 1)*cell, offy); ctx.lineTo(offx + (cols - 1)*cell, offy + (rows - 1)*cell); }
      ctx.stroke();
      ctx.lineWidth = 1 * dpr;

      // star points
      const hoshi = [[3,3],[3,9],[3,15],[9,3],[9,9],[9,15],[15,3],[15,9],[15,15]];
      ctx.fillStyle = '#2a1c0f';
      for (const [r, c] of hoshi) {
        if (r >= rmin && r <= rmax && c >= cmin && c <= cmax) {
          const [x, y] = this._pix(r + 1, c + 1, m);
          ctx.beginPath(); ctx.arc(x, y, cell * 0.08, 0, Math.PI * 2); ctx.fill();
        }
      }

      // coord labels
      ctx.fillStyle = '#3b2b16';
      ctx.font = `${Math.max(10 * dpr, cell * 0.26)}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      for (let i = 0; i < rows; i++) {
        const y = offy + i * cell;
        ctx.fillText(String(rmin + i + 1), offx - 6 * dpr, y);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (let j = 0; j < cols; j++) {
        const x = offx + j * cell;
        ctx.fillText(String(cmin + j + 1), x, offy - 6 * dpr);
      }

      // stones
      const stoneR = cell * 0.47;
      for (let r = rmin; r <= rmax; r++) {
        for (let c = cmin; c <= cmax; c++) {
          const v = this.board[r][c];
          if (v === 0) continue;
          const [x, y] = this._pix(r + 1, c + 1, m);
          drawStone(ctx, x, y, stoneR, v === 1);
        }
      }

      // last-move marker
      if (this.lastMove) {
        const { r, c } = this.lastMove;
        const [x, y] = this._pix(r, c, m);
        const v = this.board[r - 1][c - 1];
        ctx.strokeStyle = v === 1 ? '#ffffff' : '#111';
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath(); ctx.arc(x, y, stoneR * 0.4, 0, Math.PI * 2); ctx.stroke();
      }

      // marker (answer/hint/preview)
      if (this.marker) {
        const { r, c, color, kind } = this.marker;
        const [x, y] = this._pix(r, c, m);
        if (kind === 'preview') {
          ctx.globalAlpha = 0.55;
          drawStone(ctx, x, y, stoneR, true); // assume black to play
          ctx.globalAlpha = 1;
        } else {
          ctx.strokeStyle = color === 'yellow' ? '#f9a825' : '#c62828';
          ctx.lineWidth = 3 * dpr;
          ctx.beginPath(); ctx.arc(x, y, stoneR * 0.85, 0, Math.PI * 2); ctx.stroke();
        }
      }

    }
  }

  function drawStone(ctx, x, y, r, black) {
    const grd = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    if (black) {
      grd.addColorStop(0, '#555');
      grd.addColorStop(1, '#000');
    } else {
      grd.addColorStop(0, '#fff');
      grd.addColorStop(1, '#c9c6c0');
    }
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = black ? '#000' : '#3a2a14';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function computeCrop(board, margin = 1) {
    let rmin = N, rmax = -1, cmin = N, cmax = -1;
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++)
        if (board[r][c] !== 0) {
          if (r < rmin) rmin = r;
          if (r > rmax) rmax = r;
          if (c < cmin) cmin = c;
          if (c > cmax) cmax = c;
        }
    if (rmax < 0) return { rmin: 0, rmax: 8, cmin: 0, cmax: 8 };
    rmin = Math.max(0, rmin - margin);
    cmin = Math.max(0, cmin - margin);
    rmax = Math.min(N - 1, rmax + margin);
    cmax = Math.min(N - 1, cmax + margin);
    // widen to at least 9 lines for comfort
    while ((rmax - rmin) < 8) {
      if (rmax < N - 1) rmax++;
      else if (rmin > 0) rmin--;
      else break;
    }
    while ((cmax - cmin) < 8) {
      if (cmax < N - 1) cmax++;
      else if (cmin > 0) cmin--;
      else break;
    }
    return { rmin, rmax, cmin, cmax };
  }

  window.GTBoard = { BoardView, computeCrop };
})();
