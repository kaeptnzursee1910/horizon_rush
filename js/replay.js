// Horizon Rush – Highlight der Runde: jedes Gerät merkt sich während eines Arena-Spiels die spannendsten Sekunden
// (dort, wo am meisten passiert: Treffer, Abstürze, Ausscheiden) und spielt sie auf dem Ergebnisbildschirm noch einmal ab.
'use strict';

HR.Replay = {
  STEP: 1 / 15, LEN: 75,   // 75 Bilder = 5 Sekunden
  clip: null, rec: null,
  WEIGHT: { crash: 3, bump: 2, lap: 2, finish: 1, go: 0.4, blip: 0.1 },

  begin(G) { this.clip = null; this.rec = { G, buf: [], score: 0, best: 0, t: 0, seq: 0, out: 0, after: -1 }; },

  // jedes Bild während des Spiels
  record(G, dt) {
    const R = this.rec; if (!R || R.G !== G || G.phase !== 'play') return;
    R.t += dt; if (R.t < this.STEP) return; R.t = 0;
    let w = 0;
    for (const f of G.fx) if (f[0] > R.seq) { R.seq = f[0]; w += this.WEIGHT[f[1]] || 0; }
    for (const f of G.heard || []) w += this.WEIGHT[f] || 0;
    G.heard = [];
    if (G.def.isOut) { const n = G.S.p.filter(p => G.def.isOut(G.S, p)).length; if (n > R.out) w += 5 * (n - R.out); R.out = n; }
    const snap = G.def.snap ? G.def.snap(G.S) : G.def.pack(G.S, G);
    R.buf.push({ s: JSON.stringify(snap), w }); R.score += w;
    if (R.buf.length > this.LEN) R.score -= R.buf.shift().w;
    // bester Ausschnitt: etwas vor dem Ereignis beginnen (spätere Szenen zählen ein wenig mehr)
    const val = R.score * (1 + Math.min(G.S.time, 120) / 400);
    if (val > R.best + 0.01) { R.best = val; R.after = 18; }
    if (R.after >= 0 && R.after-- === 0) R.hl = R.buf.slice();
  },

  // Spiel vorbei: Ausschnitt festhalten
  finish(G) {
    const R = this.rec; if (!R || R.G !== G) return;
    this.rec = null;
    let frames = R.after >= 0 || !R.hl ? R.buf : R.hl;
    if (R.hl && R.after >= 0 && R.buf.length < this.LEN / 2) frames = R.hl;
    if (frames.length > 20) this.clip = { def: G.def, ctx: { seed: G.ctx.seed, players: G.ctx.players, setup: G.ctx.setup }, frames: frames.map(f => f.s) };
  },

  drop() { this.clip = null; this.rec = null; },

  // Ergebnisbildschirm: Wiederholung in #preplay zeigen (in Schleife, leicht verlangsamt)
  mount() {
    const box = document.getElementById('preplay'), c = this.clip;
    if (!box || !c) return;
    box.innerHTML = '<h3>🎬 Highlight der Runde</h3><canvas class="preview" aria-label="Wiederholung"></canvas>';
    const cv = box.querySelector('canvas');
    let a;
    try {
      a = new HR.ArenaGame(c.def, { host: false, me: -1, players: c.ctx.players, seed: c.ctx.seed, setup: c.ctx.setup });
      a.show = true; a.phase = 'play';
      if (c.def.start) c.def.start(a.S, a);
    } catch (e) { console.warn('Wiederholung', e); box.innerHTML = ''; return; }
    const t0 = performance.now();
    let last = -1;
    const draw = now => {
      if (!cv.isConnected) return;
      const i = Math.floor((now - t0) / 1000 / (this.STEP * 1.3)) % (c.frames.length + 12);   // am Ende kurz stehen bleiben
      const k = Math.min(Math.max(i, 0), c.frames.length - 1);
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (w && h && (k !== last || cv.width !== w)) {
        last = k;
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        try { c.def.unpack(a.S, JSON.parse(c.frames[k]), a); if (c.def.local) c.def.local(a.S, this.STEP, a); a.render(cv.getContext('2d'), w / dpr, h / dpr, dpr); }
        catch (e) { console.warn('Wiederholung', e); return; }
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  },
};
