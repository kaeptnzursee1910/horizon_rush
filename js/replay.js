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

  drop() { this.clip = null; this.rec = null; this.race = null; },

  // --- Fahrspiele: statt des Spielzustands werden kleine Abbilder des Bildschirms gesammelt ---
  RSTEP: 0.1, RLEN: 50, RW: 420,   // 50 Bilder = 5 Sekunden

  raceRecord(game, now) {
    const race = game.race, rules = race.rules || {};
    if (race.state !== 'racing') return;
    let R = this.race;
    if (!R || R.of !== race) R = this.race = { of: race, buf: [], best: 0, score: 0, t: 0, after: -1, out: 0, who: null, shake: 0, hl: null };
    if (now - R.t < this.RSTEP * 1000) return;
    R.t = now;
    // wo ist etwas los? Ausscheiden, Bombe oder Polizei wechselt, Rempler
    let w = 0.05;
    const outs = (rules.outs || []).length, who = rules.bomb != null ? rules.bomb : rules.cop;
    if (outs > R.out) w += 6 * (outs - R.out);
    if (who !== R.who) { if (R.who != null) w += 3; R.who = who; }
    R.out = outs;
    const me = race.cars.find(c => c.pid === 0), shake = me ? me.shake || 0 : 0;
    if (shake > R.shake + 0.05) w += 2;
    R.shake = shake;
    // Bild verkleinert ablegen; ausgemusterte Bilder werden wiederverwendet
    let cv = null;
    if (R.buf.length >= this.RLEN) { const old = R.buf.shift(); R.score -= old.w; if (!R.hl || !R.hl.includes(old.cv)) cv = old.cv; }
    cv = cv || document.createElement('canvas');
    const src = game.canvas, h = Math.round(this.RW * src.height / src.width);
    if (cv.width !== this.RW || cv.height !== h) { cv.width = this.RW; cv.height = h; }
    cv.getContext('2d').drawImage(src, 0, 0, this.RW, h);
    R.buf.push({ cv, w }); R.score += w;
    if (R.score > R.best + 0.01) { R.best = R.score; R.after = 14; }
    if (R.after >= 0 && R.after-- === 0) R.hl = R.buf.map(f => f.cv);
  },

  raceFinish() {
    const R = this.race; if (!R) return;
    this.race = null;
    const images = R.after >= 0 || !R.hl ? R.buf.map(f => f.cv) : R.hl;
    if (images.length > 15) this.clip = { images };
  },

  // Ergebnisbildschirm: Wiederholung in #preplay zeigen (in Schleife, leicht verlangsamt)
  mount() {
    const box = document.getElementById('preplay'), c = this.clip;
    if (!box || !c) return;
    box.innerHTML = '<h3>🎬 Highlight der Runde</h3><canvas class="preview" aria-label="Wiederholung"></canvas>';
    const cv = box.querySelector('canvas');
    if (c.images) { this.mountImages(cv, c.images); return; }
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

  mountImages(cv, images) {
    const g = cv.getContext('2d'), t0 = performance.now();
    cv.width = images[0].width; cv.height = images[0].height; cv.style.aspectRatio = cv.width + ' / ' + cv.height;
    const draw = now => {
      if (!cv.isConnected) return;
      const i = Math.max(0, Math.floor((now - t0) / 1000 / (this.RSTEP * 1.3)) % (images.length + 12));
      g.drawImage(images[Math.min(i, images.length - 1)], 0, 0, cv.width, cv.height);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  },
};
