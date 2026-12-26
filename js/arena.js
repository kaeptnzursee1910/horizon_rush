// Horizon Rush – Grundgerüst der 2D-Party-Spiele (Arena)
// Der Gastgeber rechnet das Spiel, die anderen schicken nur ihre Tasten und bekommen
// 20-mal pro Sekunde den Spielstand, den sie weich zwischen zwei Ständen anzeigen.
// Unveränderliche Teile (Labyrinth, Strecke, Wolken, Hindernisse) erzeugt jedes Gerät
// selbst aus demselben Startwert.
'use strict';

HR.ArenaGame = class {
  constructor(def, ctx) {
    this.def = def; this.ctx = ctx; this.host = ctx.host; this.me = ctx.me;
    this.W = def.W || 1600; this.H = def.H || 1000;
    this.S = def.init(ctx.players.map(p => ({ id: p.id, name: p.name, c: p.color })), U.rng(ctx.seed), this);
    this.S.time = 0;
    this.names = {}; this.looks = {}; for (const p of ctx.players) { this.names[p.id] = p.name; this.looks[p.id] = p; }
    this.phase = 'count'; this.count = 3.5; this.goT = 0; this.acc = 0; this.snapT = 0; this.sendT = 0; this.endT = 0;
    this.inputs = {}; this.edges = {}; this.prevIn = {}; this.myPrev = 0; this.lastSent = -1; this.pendEdge = 0;
    this.snaps = []; this.fx = []; this.fxSeq = 0; this.fxSeen = 0; this.ended = false;
    this.lerpKeys = new Set(['x', 'y', 'a', 't', 'u', 'h', 'z', 'R', 'cb'].concat(def.lerpKeys || []));
    this.view = { sc: 1, ox: 0, oy: 0 };
    this.ai = ctx.players.filter(p => p.ai).map(p => p.id);   // Computer-Spieler
    // Geister: wer ausgeschieden ist, tippt auf den Sieger und wirft in manchen Spielen Hindernisse
    this.tips = {}; this.ghostCd = {}; this.outAt = {}; this.watchOf = {}; this.ghostNext = 0; this.ghostPad = false;
    this.bots = {};
    for (const p of ctx.players) if (p.ai) this.bots[p.id] = HR.ArenaGame.botMind(p, ctx.seed);
  }

  start() {
    HR.Party.arena = this;
    HR.Replay.begin(this);
    HR.Input.actKeys = true;
    HR.Audio.stopEngines();
    this.layout();
    this._rl = () => setTimeout(() => this.layout(), 50);
    window.addEventListener('resize', this._rl);
    if (this.def.start) this.def.start(this.S, this);
  }

  layout() { HR.Input.layoutPad(this.ghostPad ? HR.Ghost.buttons(this.def) : this.def.btns || [], Game.W, Game.H); }

  // darf dieser Spieler als Geist mitmischen? (nicht in Spielen mit mehreren Durchgängen, dort ist er gleich wieder dabei)
  ghostable(p) { const d = this.def; return !!p && !p.gone && !this.show && !!d.isOut && !d.ROUNDS && d.isOut(this.S, p); }

  // beim Gastgeber: Tastendrücke der Ausgeschiedenen auswerten
  ghosts(inp) {
    const S = this.S, d = this.def;
    for (const p of S.p) {
      if (this.ai.includes(p.id) || !this.ghostable(p)) continue;
      if (this.outAt[p.id] == null) this.outAt[p.id] = S.time;
      if (S.time - this.outAt[p.id] < 1.2) continue;   // wer im Moment des Ausscheidens noch drückt, tippt nicht aus Versehen
      const alive = S.p.filter(q => !q.gone && !d.isOut(S, q)), want = p.id === this.me ? this.watchId : this.watchOf[p.id];
      const target = alive.find(q => q.id === want) || alive[0];
      if (!target) continue;
      if (inp[p.id].pa && this.tips[p.id] == null && alive.length >= 2) { this.tips[p.id] = target.id; this.sfx('select', p.id); }
      if (inp[p.id].pb && d.ghost && !(this.ghostCd[p.id] > S.time) && S.time >= this.ghostNext && d.ghost(S, target) !== false) {
        this.ghostCd[p.id] = S.time + HR.Ghost.COOL; this.ghostNext = S.time + HR.Ghost.GAP; this.sfx('beep', p.id); this.sfx('blip', target.id);
      }
    }
  }

  stop() {
    HR.Replay.finish(this);
    if (HR.Party.arena === this) HR.Party.arena = null;
    window.removeEventListener('resize', this._rl);
    HR.Input.buttons = [];
  }

  name(id) { return this.names[id] || '?'; }
  color(p) { return HR.PARTY_COLORS[p.c || 0]; }
  rgb(p, a) { const c = this.color(p); return a == null ? U.rgb(c) : `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

  // Verzögerung eines Gasts in Sekunden (Hin- und Rückweg plus Glättung), damit Reaktionsspiele fair bleiben
  lag(id) {
    if (!this.host || this.show || id === this.me || this.ai.includes(id)) return 0;
    const ms = HR.NetLog && HR.NetLog.pingOf(id);
    return ms == null ? 0 : Math.min(0.4, ms / 1000 + 0.055);
  }

  // Geräusche: der Gastgeber spielt sie und schickt sie mit dem nächsten Spielstand an alle
  sfx(name, onlyFor) {
    if (!this.host || this.show || this.ff) return;
    if (onlyFor == null || onlyFor === this.me) HR.Audio.play(name);
    this.fx.push([++this.fxSeq, name, onlyFor == null ? -1 : onlyFor, this.S.time]);
    if (this.fx.length > 20) this.fx.shift();
  }

  // Ist ein Spieler schon fertig (ausgeschieden, im Ziel oder weg)?
  done(p) { const d = this.def, S = this.S; return !!p.gone || !!(d.isOut && d.isOut(S, p)) || !!(d.done && d.done(S, p)); }
  // Leben nur noch Computer-Spieler? Dann muss kein Mensch mehr zuschauen, wie sie es unter sich ausmachen.
  onlyBots() {
    if (this.show || !this.ai.length) return false;
    let bot = false;
    for (const p of this.S.p) {
      if (this.done(p)) continue;
      if (!this.bots[p.id]) return false;   // ein Mensch spielt noch
      bot = true;
    }
    return bot;
  }

  readInput() {
    const c = HR.Input.control(0);
    return (c.left ? 1 : 0) | (c.right ? 2 : 0) | (c.gas ? 4 : 0) | (c.brake ? 8 : 0) | (c.act ? 16 : 0) | (c.act2 ? 32 : 0);
  }

  frame(dt) {
    const bits = this.readInput();
    const edge = bits & ~this.myPrev; this.myPrev = bits;
    const ghost = this.phase === 'play' && this.ghostable(this.S.p.find(p => p.id === this.me));
    if (ghost !== this.ghostPad) { this.ghostPad = ghost; this.layout(); }
    if (edge & 3 && this.watching()) this.cycleWatch(edge & 1 ? -1 : 1);
    if (this.host) { this.inputs[this.me] = bits; this.edges[this.me] = (this.edges[this.me] | 0) | edge; }
    else {
      this.pendEdge |= edge;
      this.sendT -= dt;
      if (bits !== this.lastSent || this.pendEdge || this.sendT <= 0) {
        HR.Net.send({ t: 'in', k: bits, e: this.pendEdge, w: this.watchId });
        this.lastSent = bits; this.pendEdge = 0; this.sendT = 0.25;
      }
    }
    if (this.host) {
      this.acc += dt;
      // nur noch Computer im Spiel: den Rest im Zeitraffer zu Ende rechnen, damit jeder Computer den Platz bekommt,
      // den er auch so bekommen hätte (höchstens 30 ms pro Bild, damit nichts ruckelt)
      if (this.phase === 'play' && this.onlyBots()) {
        const t0 = performance.now();
        this.ff = true;
        try { while (this.phase === 'play' && this.onlyBots() && performance.now() - t0 < 30) this.step(HR.STEP); } finally { this.ff = false; }
        this.ffT = 0.4; this.acc = 0;
      }
      if (this.ffT > 0) this.ffT -= dt;
      let n = 0;
      while (this.acc >= HR.STEP && n++ < 4) { this.step(HR.STEP); this.acc -= HR.STEP; }
      if (n >= 4) this.acc = 0;
      this.snapT -= dt;
      if (this.snapT <= 0) {
        this.snapT = 0.05;
        const cd = {}; for (const id in this.ghostCd) cd[id] = Math.ceil(Math.max(0, this.ghostCd[id] - this.S.time));
        HR.Net.broadcast({ t: 'as', gh: { t: this.tips, c: cd }, s: this.def.pack(this.S, this), ph: this.phase, c: +this.count.toFixed(2), fx: this.fx.filter(f => this.S.time - f[3] < 1.5).map(f => [f[0], f[1], f[2]]) });
      }
    } else this.interp();
    if (this.goT > 0) this.goT -= dt;
    if (this.def.local) this.def.local(this.S, dt, this);
    HR.Replay.record(this, dt);
  }

  step(dt) {
    const S = this.S;
    if (this.phase === 'count') {
      const b = Math.ceil(this.count); this.count -= dt; const a = Math.ceil(this.count);
      if (a !== b) HR.Audio.play(a > 0 ? 'beep' : 'go');
      if (this.count <= 0) { this.phase = 'play'; this.goT = 1; }
      return;
    }
    if (this.phase !== 'play') {
      this.endT += dt;
      if (this.endT > 2.5 && !this.ended) { this.ended = true; this.onEnd(this.def.rank(S, this)); }
      return;
    }
    for (const id of this.ai) { const p = S.p.find(q => q.id === id); if (p) this.inputs[id] = HR.ArenaGame.botPress(this.bots[id], this.def, S, p, dt); }
    const inp = {};
    for (const p of S.p) {
      const k = this.inputs[p.id] | 0, pk = this.prevIn[p.id] | 0, e = (this.edges[p.id] | 0) | (k & ~pk);
      inp[p.id] = { l: !!(k & 1), r: !!(k & 2), u: !!(k & 4), d: !!(k & 8), a: !!(k & 16), b: !!(k & 32),
        pl: !!(e & 1), pr: !!(e & 2), pu: !!(e & 4), pd: !!(e & 8), pa: !!(e & 16), pb: !!(e & 32) };
      this.prevIn[p.id] = k; this.edges[p.id] = 0;
    }
    S.time += dt;
    this.ghosts(inp);
    this.def.step(S, inp, dt, this);
    if (this.def.over(S, this) || (this.def.duration && S.time >= this.def.duration)) {
      this.phase = 'end'; this.endT = 0;
      this.sfx('finish');
    }
  }

  msg(m, from) {
    if (this.host) {
      if (m.t === 'in') { this.inputs[from] = m.k | 0; this.edges[from] = (this.edges[from] | 0) | (m.e | 0); this.watchOf[from] = m.w; }
    } else if (m.t === 'as') {
      const now = performance.now();
      if (m.gh) { this.tips = m.gh.t; this.cdLeft = m.gh.c; }
      this.snaps.push({ t: now, s: m.s });
      if (this.snaps.length > 4) this.snaps.shift();
      if (this.phase === 'count' && m.ph === 'count') {
        const b = Math.ceil(this.count), a = Math.ceil(m.c);
        if (a !== b) HR.Audio.play(a > 0 ? 'beep' : 'go');
      }
      if (this.phase === 'count' && m.ph === 'play') { HR.Audio.play('go'); this.goT = 1; }
      this.phase = m.ph; this.count = m.c;
      for (const f of m.fx || []) {
        if (f[0] <= this.fxSeen) continue;
        this.fxSeen = f[0]; (this.heard || (this.heard = [])).push(f[1]);
        if (f[2] === -1 || f[2] === this.me) HR.Audio.play(f[1]);
      }
    }
  }

  // Spielstand weich zwischen den letzten beiden Ständen anzeigen (50 ms Verzögerung)
  interp() {
    const sn = this.snaps; if (!sn.length) return;
    const t = performance.now() - 55;
    let a = sn[0], b = sn[sn.length - 1];
    for (let i = sn.length - 1; i > 0; i--) { if (sn[i - 1].t <= t) { a = sn[i - 1]; b = sn[i]; break; } }
    const f = b.t === a.t ? 1 : U.clamp((t - a.t) / (b.t - a.t), 0, 1);
    this.def.unpack(this.S, this.lerp(a.s, b.s, f), this);
  }

  lerp(a, b, f) {
    if (Array.isArray(b)) {
      if (!Array.isArray(a) || a.length !== b.length) return b;
      return b.map((v, i) => this.lerp(a[i], v, f));
    }
    if (b && typeof b === 'object') {
      if (!a || typeof a !== 'object' || (b.i !== undefined && a.i !== b.i)) return b;
      const o = {}, wrap = this.def.wrap || {};
      for (const k in b) {
        const av = a[k], bv = b[k];
        if (typeof bv === 'number' && typeof av === 'number' && this.lerpKeys.has(k)) {
          o[k] = wrap[k] && Math.abs(bv - av) > wrap[k] / 2 ? bv : Math.abs(bv - av) > 400 && k !== 't' && k !== 'z' && k !== 'cb' ? bv : av + (bv - av) * f;
        } else if (bv && typeof bv === 'object') o[k] = this.lerp(av, bv, f);
        else o[k] = bv;
      }
      return o;
    }
    return b;
  }

  // Zuschauen nach dem Ausscheiden: mit ◀ ▶ zwischen den verbliebenen Spielern wechseln
  watchList() { const d = this.def; return this.S.p.filter(p => !p.gone && !d.isOut(this.S, p)); }
  watching() {
    const d = this.def, S = this.S;
    if (this.show || !d.isOut) return null;
    const me = S.p.find(p => p.id === this.me);
    if (!me || !d.isOut(S, me)) return null;
    const list = this.watchList();
    if (!list.length) return null;
    const w = list.find(p => p.id === this.watchId) || list[0];
    this.watchId = w.id;
    return w;
  }
  cycleWatch(dir) {
    const list = this.watchList(), n = list.length;
    if (n < 2) return;
    const i = Math.max(0, list.findIndex(p => p.id === this.watchId));
    this.watchId = list[(i + dir + n) % n].id;
    HR.Audio.play('select');
  }

  drop(id) {
    const p = this.S.p.find(x => x.id === id);
    if (p) { p.gone = 1; if (this.def.kill) this.def.kill(this.S, p, this); }
  }

  // Verbindung eines Mitspielers weg: ein Computer spielt seine Figur weiter (nur beim Gastgeber)
  takeover(id, pl) {
    if (!this.host || this.bots[id]) return;
    this.ai.push(id);
    this.bots[id] = HR.ArenaGame.botMind({ id, skill: pl && pl.skill }, this.ctx.seed);
    this.inputs[id] = 0;
  }

  // ---------- Zeichnen ----------
  // Spielerliste als schmale Kärtchen oben links, bis zur Pause-Taste. Über dem Spielfeld wird dafür Platz gelassen.
  chipLayout(W, H) {
    const sc = U.clamp(Math.min(W / 1000, H / 640), 0.62, 1.3), rows = this.S.p.filter(p => !p.gone);
    const fs = Math.round(13 * sc), lh = fs * 1.75, area = W / 2 - 36;
    const cols = U.clamp(Math.floor(area / (104 * sc)), 2, 4), cw = Math.min(170 * sc, area / cols);
    return { sc, rows, fs, lh, cols, cw, bottom: 8 + Math.ceil(rows.length / cols) * lh };
  }

  chips(g, W, H, draw) {
    const L = this.chipLayout(W, H), S = this.S;
    L.rows.forEach((p, i) => {
      const out = this.def.isOut ? this.def.isOut(S, p) : false, lk = this.looks[p.id] || {};
      const name = (lk.team != null ? HR.Extras.TEAMS[lk.team] + ' · ' : '') + this.name(p.id);
      g.save(); g.globalAlpha = out ? 0.45 : 1;
      draw({ x: 8 + (i % L.cols) * L.cw, y: 8 + Math.floor(i / L.cols) * L.lh, w: L.cw - 4, h: L.lh - 4, fs: L.fs },
        { p, out, name: (HR.Extras.emoteOf(p.id) || '') + name, st: String(this.def.status ? this.def.status(S, p, this) : ''), mine: p.id === this.me });
      g.restore();
    });
  }

  // Text kürzen, bis er in die Breite passt
  fit(g, txt, w) {
    if (g.measureText(txt).width <= w) return txt;
    let t = txt;
    while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1);
    return t + '…';
  }

  // Maßstab und Lage des Spielfelds: oben bleibt die Spielerliste, unten die Touch-Tasten frei
  place(W, H) {
    const band = HR.Input.touchMode && !this.show ? Math.min(H * 0.24, 150 * U.clamp(Math.min(W / 900, H / 560), 0.6, 1.15)) : 0;
    const top = this.show ? 0 : this.chipLayout(W, H).bottom + 2, avH = H - band;
    const sc = Math.min(W / this.W, (avH - top) / this.H);
    this.view = { sc, ox: (W - this.W * sc) / 2, oy: Math.max(top, (avH - this.H * sc) / 2), W, H };
  }

  render(g, W, H, dpr) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    HR.ST.backdrop(g, W, H, this.def.bgTop, this.def.bgBot);
    this.place(W, H);
    g.save();
    this.def.draw(g, this.S, this, W, H);
    g.restore();
    const w = this.watching();
    if (w && this.def.spot && this.phase === 'play') {
      const s = this.def.spot(this.S, w);
      if (s) { g.save(); this.world(g); this.meMark(g, s[0], s[1], 46, this.S.time); this.label(g, this.name(w.id), s[0], s[1] - 50, 26, 'rgb(255,210,40)'); g.restore(); }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.show) return;
    this.hud(g, W, H);
    HR.Render.touch(g);
  }

  // Welt-Koordinaten auf den Bildschirm
  world(g) { const v = this.view; g.translate(v.ox, v.oy); g.scale(v.sc, v.sc); }

  meMark(g, x, y, r, t) {
    g.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * Math.sin((t || 0) * 8)})`; g.lineWidth = Math.max(2, r * 0.12);
    g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  }

  // Party-Figur eines Spielers mit "DU"-Pfeil
  fig(g, p, x, y, r, o) {
    o = Object.assign({ t: this.S.time }, o || {});
    const lk = this.looks[p.id] || {};
    if (lk.team != null && !o.dead) HR.Extras.ring(g, lk.team, x, y, r);
    HR.ST.char(g, x, y, r, this.color(p), o);
    if (!o.dead && !o.noMark) HR.Extras.wear(g, x, y, r, o.hat ? 0 : lk.hat | 0, lk.glasses | 0);
    const em = !this.show && HR.Extras.emoteOf(p.id);
    if (em) HR.Extras.bubble(g, em, x + r * 1.3, y - r * 1.9, Math.max(16, r * 0.8));
    if (p.id === this.me && !o.dead && !o.noMark) HR.ST.you(g, x, y - r * (o.hat ? 1.9 : 1.25), this.S.time, r > 22 ? 'DU' : '');
  }

  label(g, txt, x, y, size, color) { HR.ST.text(g, txt, x, y, size, color || '#fff', 'center', 'bottom'); }

  hud(g, W, H) {
    const R = HR.Render, S = this.S, sc = U.clamp(Math.min(W / 1000, H / 640), 0.62, 1.3);
    const Y = 'rgb(255,210,40)';
    this.chips(g, W, H, (chip, d) => {
      const { x, y, w, h, fs } = chip, cy = y + h / 2;
      g.fillStyle = 'rgba(15,20,45,.82)'; g.beginPath(); g.roundRect(x, y, w, h, 6 * sc); g.fill();
      g.strokeStyle = d.mine ? Y : 'rgba(255,255,255,.22)'; g.lineWidth = d.mine ? 2 : 1; g.stroke();
      g.fillStyle = this.rgb(d.p); g.beginPath(); g.arc(x + fs * 0.75, cy, fs * 0.45, 0, 7); g.fill();
      if (HR.Extras.patterns()) HR.Extras.drawSymbol(g, this.color(d.p), x + fs * 0.75, cy, fs * 0.8);
      g.font = `bold ${fs}px ${HR.FONT}`; g.textBaseline = 'middle'; g.textAlign = 'right';
      g.fillStyle = d.out ? 'rgb(255,120,110)' : '#fff';
      const val = d.out ? 'raus' : d.st, vw = g.measureText(val).width;
      g.fillText(val, x + w - 5, cy + 1);
      g.font = `${d.mine ? 'bold ' : ''}${fs}px ${HR.FONT}`; g.textAlign = 'left'; g.fillStyle = d.mine ? Y : '#fff';
      g.fillText(this.fit(g, d.name, w - fs * 1.5 - vw - 11), x + fs * 1.45, cy + 1);
    });
    // Titel und Zeit oben rechts
    const T = HR.ST.text;
    T(g, this.def.name.toUpperCase(), W - 12, 18 * sc, 15 * sc, Y, 'right');
    if (this.def.duration && this.phase !== 'count') T(g, U.fmtTime(Math.max(0, this.def.duration - S.time)).replace(/\.\d+$/, ''), W - 12, 18 * sc + 26 * sc, 28 * sc, '#fff', 'right');
    if (this.def.hud) this.def.hud(g, S, this, W, H, sc);
    // Countdown, LOS, Ende
    if (this.phase === 'count') {
      const c = Math.ceil(this.count);
      if (c > 0 && c <= 3) T(g, String(c), W / 2, H * 0.42, 120 * sc, Y);
      T(g, this.def.short || '', W / 2, H * 0.42 + 85 * sc, 24 * sc, '#fff');
    } else if (this.goT > 0) T(g, 'LOS!', W / 2, H * 0.42, 110 * sc, 'rgb(90,235,110)');
    if (this.phase === 'end') T(g, 'ENDE!', W / 2, H * 0.42, 90 * sc, Y);
    if (this.ffT > 0 && this.phase === 'play') T(g, 'Nur noch Computer im Spiel – Runde wird ausgewertet …', W / 2, H * 0.5, 22 * sc, '#fff');
    else if (this.phase === 'play' && this.def.isOut && this.def.isOut(S, S.p.find(p => p.id === this.me) || {})) {
      T(g, 'AUSGESCHIEDEN', W / 2, H * 0.12 + 20 * sc, 30 * sc, 'rgb(255,110,100)');
      const w = this.watching();
      T(g, w ? 'Du schaust ' + this.name(w.id) + ' zu  ·  ◀ ▶ wechseln' : 'Du schaust den anderen zu', W / 2, H * 0.12 + 52 * sc, 17 * sc, '#fff');
      if (w && this.ghostable(S.p.find(p => p.id === this.me))) {
        const tip = this.tips[this.me], left = this.host ? Math.ceil(Math.max(0, (this.ghostCd[this.me] || 0) - S.time)) : (this.cdLeft || {})[this.me] || 0;
        HR.Ghost.hud(g, W / 2, H * 0.12 + 78 * sc, sc, tip == null ? null : this.name(tip), this.def.ghost ? this.def.ghostName : null, left);
      }
    }
  }
};

// ---------- Geister: Mitspielen nach dem Ausscheiden ----------
HR.Ghost = {
  COOL: 7,   // Sekunden zwischen zwei Würfen eines Geists
  GAP: 2.5,  // Sekunden zwischen zwei Würfen überhaupt, damit viele Geister niemanden zuschütten
  buttons: def => [['act', 'TIPP']].concat(def.ghost ? [['act2', 'WURF']] : []),
  hud(g, x, y, sc, tip, thing, left) {
    const T = HR.ST.text, touch = HR.Input.touchMode;
    T(g, tip ? 'Dein Tipp: ' + tip + ' (+1 Punkt, wenn richtig)' : (touch ? 'TIPP' : 'Leertaste') + ': auf den Sieger tippen (+1 Punkt)', x, y, 17 * sc, 'rgb(255,210,40)');
    if (thing) T(g, left ? 'Nächster Wurf in ' + left + ' s' : (touch ? 'WURF' : 'Shift') + ': ' + thing, x, y + 24 * sc, 17 * sc, left ? 'rgba(255,255,255,.6)' : '#fff');
  },
};

// ---------- Computer-Spieler wie Menschen ----------
// Jeder Computer-Spieler bekommt eine eigene Spielweise: Reaktionszeit, kurze Unaufmerksamkeiten, Mindestdauer
// eines Tastendrucks und Wagemut. Seine Tasten kommen um die Reaktionszeit verzögert an (wie bei einem Menschen,
// der erst sehen und dann drücken muss). Die Spiel-Bots in showcase.js planen dafür um HR.Showcase.lead Sekunden voraus.
HR.ArenaGame.botMind = function (pl, seed) {
  const rnd = U.rng(((seed | 0) ^ Math.imul((pl.id | 0) + 7, 2654435761)) >>> 0);
  const d = U.clamp(Game.diff == null ? 1 : Game.diff, 0, 2);
  const sk = pl.skill == null ? 0.5 : U.clamp((pl.skill - 0.8) / 0.2, 0, 1);   // innerhalb der Stufe: 0 schwächer … 1 stärker
  const r = (a, b) => a + (b - a) * rnd.random();
  return {
    rd: [0.32, 0.23, 0.165][d] * r(0.85, 1.2) * (1.12 - sk * 0.24),       // Reaktionszeit in s
    lapse: [0.16, 0.08, 0.03][d] * r(0.6, 1.5),                          // Aussetzer pro Sekunde
    hold: r(0.06, 0.1),                                                   // so kurz kann er minimal drücken
    err: [0.35, 0.2, 0.08][d] * r(0.7, 1.3),                             // Ungenauigkeit (für die Spiel-Bots)
    bold: r(0, 1),                                                        // Wagemut (für die Spiel-Bots)
    q: [], out: 0, chg: -1, lap: 0, t: 0,
  };
};

HR.ArenaGame.botPress = function (B, def, S, p, dt) {
  const SC = HR.Showcase;
  B.t += dt;
  // in Spielen, in denen man den Weg vor sich sieht und vorausplant (Jump and Run), reagiert man schneller als auf Überraschungen
  const rd = B.rd * (def.botReact || 1);
  // er entscheidet nach der Stelle, an der er sein wird, wenn sein Tastendruck ankommt (Bewegung der letzten Bilder fortgesetzt)
  const keys = ['x', 'y', 'a', 'h'], save = {};
  for (const k of keys) {
    if (typeof p[k] !== 'number') continue;
    const prev = B.pv && B.pv[k];
    let v = prev == null || !(dt > 0) ? 0 : (p[k] - prev) / dt;
    if (Math.abs(v) > (k === 'a' ? 12 : 1500)) v = 0;        // Sprung (Teleport, Umbruch am Rand): nicht fortsetzen
    B.v = B.v || {}; B.v[k] = B.v[k] == null ? v : B.v[k] * 0.6 + v * 0.4;
    save[k] = p[k];
  }
  B.pv = Object.assign({}, save);
  if (def.botPredict !== false && p.al !== 0) for (const k in save) p[k] = save[k] + B.v[k] * rd * 0.9;
  // wie lange jede Taste in den noch nicht angekommenen Entscheidungen gedrückt ist (in s), für Bots, die genau rechnen
  const pend = { l: 0, r: 0, u: 0, d: 0, a: 0, b: 0 }, nm = ['l', 'r', 'u', 'd', 'a', 'b'];
  for (let i = 0; i < B.q.length; i++) {
    const t0 = Math.max(B.q[i][0], B.t - rd), t1 = i + 1 < B.q.length ? B.q[i + 1][0] : B.t;
    if (t1 > t0) for (let k = 0; k < 6; k++) if (B.q[i][1] & (1 << k)) pend[nm[k]] += t1 - t0;
  }
  SC.lead = rd; SC.mind = B; SC.now = save; SC.pend = pend;
  let raw;
  try { raw = SC.botBits(def, S, p, 0); } finally { SC.lead = 0; SC.mind = null; SC.now = null; SC.pend = null; Object.assign(p, save); }
  // festgelaufen (z. B. an einer Wand): wie ein Mensch kurz seitlich ausweichen
  if (typeof save.x === 'number' && typeof save.y === 'number') {
    const moved = B.sx == null ? 99 : Math.hypot(save.x - B.sx, save.y - B.sy);
    B.sx = save.x; B.sy = save.y;
    if (B.esc > 0) { B.esc -= dt; raw = (raw & ~15) | B.escB; }
    else if ((B.out & 15) && moved < 0.5 * dt * 60) { B.stk = (B.stk || 0) + dt; if (B.stk > 0.45) { B.stk = 0; B.esc = 0.35 + Math.random() * 0.4; B.escB = [1, 2, 4, 8, 5, 6, 9, 10][Math.floor(Math.random() * 8)]; } }
    else B.stk = 0;
  }
  B.q.push([B.t, raw]);
  // was er vor der Reaktionszeit entschieden hat, kommt jetzt an
  while (B.q.length > 1 && B.q[1][0] <= B.t - rd) B.q.shift();
  const want = B.q[0][0] <= B.t - rd ? B.q[0][1] : 0;
  // kurze Unaufmerksamkeit: lässt die Tasten los und reagiert einen Moment nicht
  // (in Spielen mit def.botLapse === 'hold' hält er dabei die Tasten einfach weiter, z. B. beim Rennen und Springen)
  const hold = def.botLapse === 'hold';
  if (B.lap > 0) { B.lap -= dt; if (!hold) B.out = 0; return B.out; }
  if (Math.random() < B.lapse * dt) { B.lap = 0.15 + Math.random() * 0.35; if (!hold) B.out = 0; return B.out; }
  if (want !== B.out && B.t - B.chg >= B.hold) { B.out = want; B.chg = B.t; }
  return B.out;
};

// ---------- Helfer für die Spiele ----------
const AR = HR.AR = {
  // das Spiel selbst wird eingetragen (keine Kopie), damit der Neon-Stil seine Zeichenfunktionen nachträglich einsetzen kann
  define(def) {
    if (!def.kind) def.kind = 'arena';
    if (!def.create) def.create = ctx => new HR.ArenaGame(def, ctx);
    HR.addGame(def);
  },
  need: S => (S.p.length > 1 ? 1 : 0),
  aliveCount: S => S.p.filter(p => p.al && !p.gone).length,
  // Rangliste für "Wer zuletzt übrig ist, gewinnt": Überlebende vorn, dann nach Ausscheidezeit
  survival(S, extra) {
    return S.p.filter(p => !p.gone).map(p => p.al
      ? { id: p.id, s: 1e7 + (extra ? extra(p) : 0), txt: 'überlebt' }
      : { id: p.id, s: Math.round(p.dt * 100), txt: 'raus nach ' + Math.floor(p.dt) + ' s' }).sort((a, b) => b.s - a.s);
  },
  angDiff(a, b) { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; },
  rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); },
};
