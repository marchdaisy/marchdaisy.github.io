/* Small sound effects synthesizer using the Web Audio API.
   Produces pleasant bell / chime / click sounds on the fly -- no audio
   files needed, works offline, tiny payload.

   The iOS / Safari audio policy requires the AudioContext to be
   started from a user gesture, so we lazily create it and also
   auto-resume on the first pointer/touch event.
*/
(() => {
  let ctx = null;
  let master = null;
  let muted = false;
  let volume = 0.5;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  // Unlock on first user gesture (required by iOS Safari).
  function unlockOnce() {
    ensure();
    window.removeEventListener('pointerdown', unlockOnce, true);
    window.removeEventListener('touchstart', unlockOnce, true);
    window.removeEventListener('keydown', unlockOnce, true);
  }
  window.addEventListener('pointerdown', unlockOnce, true);
  window.addEventListener('touchstart', unlockOnce, true);
  window.addEventListener('keydown', unlockOnce, true);

  /**
   * Play one tone.
   * @param freq     Hz
   * @param duration seconds
   * @param opts.type 'sine'|'triangle'|'square'|'sawtooth'
   * @param opts.delay seconds, relative to ctx.currentTime
   * @param opts.volume 0..1 (relative to master)
   * @param opts.attack seconds (default 0.006)
   */
  function tone(freq, duration, opts = {}) {
    const c = ensure();
    if (!c || muted) return;
    const type = opts.type || 'sine';
    const delay = opts.delay || 0;
    const vol = opts.volume == null ? 0.3 : opts.volume;
    const attack = opts.attack == null ? 0.006 : opts.attack;

    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;

    const t0 = c.currentTime + delay;
    const t1 = t0 + duration;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t1 + 0.04);
  }

  /** A pleasant bell: fundamental + octave + perfect-fifth partials with fast decay. */
  function bell(freq, duration = 0.45, vol = 0.28) {
    tone(freq,       duration,        { type: 'sine',     volume: vol * 1.0, attack: 0.003 });
    tone(freq * 2,   duration * 0.6,  { type: 'sine',     volume: vol * 0.45, attack: 0.003 });
    tone(freq * 3,   duration * 0.35, { type: 'sine',     volume: vol * 0.18, attack: 0.003 });
  }

  // ---------- Correct: ascending "ding!" (C5 E5 G5 C6) ----------
  function playCorrect() {
    // C major, short arpeggio + a final bell
    const v = 0.32;
    tone(523.25, 0.13, { type: 'triangle', volume: v, delay: 0.00 });  // C5
    tone(659.25, 0.13, { type: 'triangle', volume: v, delay: 0.08 });  // E5
    tone(783.99, 0.18, { type: 'triangle', volume: v, delay: 0.16 });  // G5
    bell(1046.50, 0.70, 0.25);                                          // C6 bell
    // a "sparkle" harmonic
    tone(1568.0, 0.20, { type: 'sine', volume: 0.10, delay: 0.28 });    // G6
  }

  // ---------- Wrong: soft "uh-oh" (not jarring, just a gentle minor 2nd down) ----------
  function playWrong() {
    const v = 0.25;
    tone(392.00, 0.18, { type: 'triangle', volume: v, delay: 0.00 });  // G4
    tone(349.23, 0.28, { type: 'triangle', volume: v, delay: 0.16 });  // F4
    // subtle low thud for body
    tone(174.61, 0.22, { type: 'sine',     volume: 0.14, delay: 0.00 }); // F3
  }

  // ---------- Stone-placement click (wooden "tock") ----------
  // Filtered noise burst + mid-freq thud gives a realistic wood click.
  function playStone() {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime;

    // noise burst
    const bufSize = Math.floor(c.sampleRate * 0.06);
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.25, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
    src.connect(bp).connect(g).connect(master);
    src.start(t0);
    src.stop(t0 + 0.08);

    // low thud
    tone(180, 0.08, { type: 'sine', volume: 0.28, attack: 0.002 });
  }

  // ---------- Hint: short pleasant "ping" ----------
  function playHint() {
    bell(880, 0.35, 0.22);  // A5
  }

  function setMuted(m) { muted = !!m; }
  function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = volume; }

  window.GTSfx = {
    playCorrect,
    playWrong,
    playStone,
    playHint,
    setMuted,
    setVolume,
  };
})();
