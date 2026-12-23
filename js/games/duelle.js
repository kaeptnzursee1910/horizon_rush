// E3 Bremsduell, E5 Boxenstopp, E8 Tauziehen
'use strict';

(function () {
  const TAU = Math.PI * 2;
  const circle = (g, x, y, r, fill, stroke, lw) => { g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 4; g.stroke(); } };
  const box = (g, x, y, w, h, r, fill, stroke, lw) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 4; g.stroke(); } };
  const total = (S, unit) => S.p.filter(p => !p.gone).map(p => ({ id: p.id, s: p.sc, txt: p.sc + ' ' + unit })).sort((a, b) => b.s - a.s);

  // ---------- E3 Bremsduell ----------
  HR.AR.define({
    code: 'E3', name: 'Bremsduell', short: 'Bremse so spät wie möglich!',
    desc: 'Alle Autos rasen nebeneinander auf eine Klippe zu und werden immer schneller. Du hast nur eine Taste: BREMSE. Einmal gedrückt, bremst dein Auto bis zum Stillstand. Auf nasser oder vereister Bahn ist der Bremsweg länger.',
    goal: 'Wer näher an der Kante stehen bleibt, bekommt mehr Punkte. Wer hinunterfällt, bekommt nichts. 5 Durchgänge.',
    touch: 'rechts BREMSE', keys: 'Leertaste oder ↓ bremsen',
    btns: [['act', 'BREMSE']],
    duration: 0, ROUNDS: 5, EDGE: 1420, X0: 140, ROADS: [['Trockene Bahn', 900, '#6f6f75'], ['Nasse Bahn', 640, '#56606e'], ['Eis', 430, '#9fc4dc']], bgTop: '#8fd0ff', bgBot: '#4a90d0',
    init(players, rnd) {
      const S = { seed: rnd.randint(1, 1e9), rd: 0, ph: 0, tm: 0, road: 0, p: players.map(pl => ({ id: pl.id, c: pl.c, x: 140, v: 0, br: 0, fall: 0, sc: 0, got: 0 })) };
      this.next(S);
      return S;
    },
    next(S) {
      S.rd++; S.ph = 0; S.tm = 1.6;
      const rnd = U.rng((S.seed + S.rd * 613) >>> 0);
      S.road = S.rd === 1 ? 0 : rnd.randint(0, 2); S.v0 = rnd.uniform(150, 260); S.acc = rnd.uniform(110, 210);
      for (const p of S.p) Object.assign(p, { x: this.X0, v: S.v0, br: 0, fall: 0, got: 0 });
    },
    step(S, inp, dt, G) {
      if (S.ph === 0) { S.tm -= dt; if (S.tm <= 0) { S.ph = 1; G.sfx('go'); } return; }
      if (S.ph === 2) { S.tm -= dt; for (const p of S.p) if (p.fall) p.fall += dt; if (S.tm <= 0) { if (S.rd >= this.ROUNDS) S.ph = 3; else this.next(S); } return; }
      if (S.ph !== 1) return;
      const dec = this.ROADS[S.road][1];
      let moving = 0;
      for (const p of S.p) {
        if (p.gone) continue;
        const i = inp[p.id], lag = G.lag(p.id);
        if (!p.br && (i.pa || i.pd) && (!p.fall || p.fall < lag)) {
          p.br = 1; G.sfx('blip', p.id);
          const x = p.x - p.v * lag + 0.5 * S.acc * lag * lag;
          if (x <= this.EDGE) { p.x = x; p.v = Math.max(0, p.v - S.acc * lag); p.fall = 0; }
        }
        if (p.fall) { p.fall += dt; p.x += p.v * dt * 0.5; if (p.fall < lag) moving++; continue; }
        if (p.br) p.v = Math.max(0, p.v - dec * dt); else p.v += S.acc * dt;
        p.x += p.v * dt;
        if (p.x > this.EDGE) { p.fall = 0.001; G.sfx('crash'); }
        else if (p.v > 0) moving++;
      }
      if (!moving) {
        S.ph = 2; S.tm = 2.6;
        const ok = S.p.filter(p => !p.gone && !p.fall).sort((a, b) => b.x - a.x), n = S.p.filter(p => !p.gone).length;
        ok.forEach((p, i) => { const q = ok[i - 1]; p.got = q && Math.round(q.x / 10) === Math.round(p.x / 10) ? q.got : Math.max(1, n - i); p.sc += p.got; });
        if (ok.length) G.sfx('lap');
      }
    },
    over: S => S.ph === 3,
    rank: S => total(S, 'Punkte'),
    status: (S, p) => String(p.sc),
    pack(S) { return { t: +S.time.toFixed(3), rd: S.rd, ph: S.ph, road: S.road, p: S.p.map(p => ({ x: Math.round(p.x), br: p.br, fall: +p.fall.toFixed(2), sc: p.sc, got: p.got, g: p.gone ? 1 : 0 })) }; },
    unpack(S, d) { S.time = d.t; S.rd = d.rd; S.ph = d.ph; S.road = d.road; d.p.forEach((q, i) => Object.assign(S.p[i], { x: q.x, br: q.br, fall: q.fall, sc: q.sc, got: q.got, gone: q.g })); },
    draw(g, S, G) {
      G.world(g);
      const E = this.EDGE, road = this.ROADS[S.road], list = S.p, n = list.length, h = Math.min(105, 760 / n), top = 510 - n * h / 2;
      const neon = HR.THEME === 'neon';
      g.fillStyle = neon ? '#04203a' : '#2a78b8'; g.fillRect(E, 60, 190, 900);
      g.strokeStyle = neon ? '#18e7ff' : 'rgba(255,255,255,.35)'; g.lineWidth = 4; for (let y = 110; y < 940; y += 90) { g.beginPath(); g.moveTo(E + 40 + Math.sin(S.time * 2 + y) * 12, y); g.lineTo(E + 130 + Math.sin(S.time * 2 + y) * 12, y); g.stroke(); }
      g.fillStyle = neon ? '#141130' : road[2]; g.fillRect(30, top - 20, E - 30, n * h + 40);
      if (neon) { g.strokeStyle = '#9b5cff'; g.lineWidth = 5; g.strokeRect(30, top - 20, E - 30, n * h + 40); }
      for (let y = top - 20, k = 0; y < top + n * h + 20; y += 30, k++) { g.fillStyle = neon ? (k % 2 ? '#ffffff' : '#ff2bd6') : k % 2 ? '#f0f0f0' : '#cd2d2d'; g.fillRect(E - 14, y, 14, Math.min(30, top + n * h + 20 - y)); }
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.setLineDash([30, 24]); for (let i = 1; i < n; i++) { g.beginPath(); g.moveTo(40, top + i * h); g.lineTo(E - 30, top + i * h); g.stroke(); } g.setLineDash([]);
      list.forEach((p, i) => {
        if (p.gone) return;
        const y = top + h * (i + 0.5), L = Math.min(96, h * 1.25);
        g.save();
        if (p.fall) { const f = Math.min(1, p.fall); g.translate(p.x, y); g.scale(1 - f * 0.7, 1 - f * 0.7); g.rotate(f * 5); g.globalAlpha = 1 - f * 0.8; g.translate(-p.x, -y); }
        HR.Cars.draw(g, G, p, p.x - L / 2, y, 0, L);
        g.restore();
        if (p.br && !p.fall && S.ph === 1) { g.fillStyle = 'rgba(30,30,30,.45)'; g.fillRect(p.x - L - 46, y - L * 0.2, 46, 6); g.fillRect(p.x - L - 46, y + L * 0.2 - 6, 46, 6); }
        if (S.ph === 2) HR.ST.text(g, p.fall ? 'PLATSCH!' : Math.round((E - p.x) / 10) + ' m  +' + p.got, Math.max(160, p.x - L - 110), y, 32, p.fall ? '#ff6a5a' : '#fff');
      });
      HR.ST.text(g, `Durchgang ${S.rd}/${this.ROUNDS} · ${road[0]}`, 720, 70, 40, '#ffd23c');
    },
  });

  // ---------- E5 Boxenstopp ----------
  const KEYS = ['l', 'u', 'r', 'd', 'a'], ICON = { l: '◀', u: '▲', r: '▶', d: '▼', a: 'A' };
  HR.AR.define({
    code: 'E5', name: 'Boxenstopp', short: 'Drück die Folge nach!',
    desc: 'Reifenwechsel an der Box: Eine Folge aus Pfeilen und der Taste A erscheint. Drück sie der Reihe nach, so schnell du kannst. Ein falscher Druck kostet dich eine kurze Zwangspause.',
    goal: 'Wer in einem Durchgang früher fertig ist, bekommt mehr Punkte. 4 Durchgänge.',
    touch: 'Steuerkreuz ◀ ▲ ▶ ▼ und rechts A', keys: 'Pfeiltasten und Leertaste',
    btns: [['act', 'A']],
    duration: 0, ROUNDS: 4, TIME: 14, PEN: 0.7, bgTop: '#4a5468', bgBot: '#22283a',
    init(players, rnd) {
      const S = { seed: rnd.randint(1, 1e9), rd: 0, ph: 0, tm: 0, seq: '', done: 0, p: players.map(pl => ({ id: pl.id, c: pl.c, at: 0, pen: 0, fin: 0, sc: 0, got: 0 })) };
      this.next(S);
      return S;
    },
    next(S) {
      S.rd++; S.ph = 0; S.tm = 1.5; S.done = 0;
      const rnd = U.rng((S.seed + S.rd * 613) >>> 0), len = 4 + S.rd * 2;
      let s = ''; while (s.length < len) { const k = KEYS[rnd.randint(0, 4)]; if (s.length < 1 || s[s.length - 1] !== k || rnd.random() < 0.3) s += k; }
      S.seq = s;
      for (const p of S.p) Object.assign(p, { at: 0, pen: 0, fin: 0, got: 0 });
    },
    step(S, inp, dt, G) {
      if (S.ph === 0) { S.tm -= dt; if (S.tm <= 0) { S.ph = 1; S.tm = this.TIME; G.sfx('go'); } return; }
      if (S.ph === 2) { S.tm -= dt; if (S.tm <= 0) { if (S.rd >= this.ROUNDS) S.ph = 3; else this.next(S); } return; }
      if (S.ph !== 1) return;
      S.tm -= dt;
      const n = S.p.filter(p => !p.gone).length;
      for (const p of S.p) {
        if (p.gone || p.fin) continue;
        if (p.pen > 0) { p.pen -= dt; continue; }
        const i = inp[p.id], hit = KEYS.filter(k => i['p' + k]);
        if (!hit.length) continue;
        if (hit.includes(S.seq[p.at])) {
          p.at++; G.sfx('blip', p.id);
          if (p.at >= S.seq.length) { p.fin = ++S.done; p.ft = S.time - G.lag(p.id); p.got = Math.max(1, n - p.fin + 1); G.sfx('lap', p.id); }
        } else { p.pen = this.PEN; G.sfx('bump', p.id); }
      }
      if (S.tm <= 0 || S.p.every(p => p.gone || p.fin)) {
        S.ph = 2; S.tm = 2.2;
        S.p.filter(p => p.fin).sort((a, b) => a.ft - b.ft).forEach((p, i) => { p.fin = i + 1; p.got = Math.max(1, n - i); p.sc += p.got; });
      }
    },
    over: S => S.ph === 3,
    rank: S => total(S, 'Punkte'),
    status: (S, p) => String(p.sc),
    pack(S) { return { t: +S.time.toFixed(3), rd: S.rd, ph: S.ph, tm: +S.tm.toFixed(1), seq: S.seq, p: S.p.map(p => ({ at: p.at, pen: p.pen > 0 ? 1 : 0, fin: p.fin, sc: p.sc, got: p.got, g: p.gone ? 1 : 0 })) }; },
    unpack(S, d) { S.time = d.t; S.rd = d.rd; S.ph = d.ph; S.tm = d.tm; S.seq = d.seq; d.p.forEach((q, i) => Object.assign(S.p[i], { at: q.at, pen: q.pen, fin: q.fin, sc: q.sc, got: q.got, gone: q.g })); },
    draw(g, S, G) {
      G.world(g);
      const me = S.p.find(p => p.id === G.me) || S.p[0], len = S.seq.length, w = Math.min(100, 1400 / len);
      box(g, 60, 70, 1480, 280, 24, 'rgba(10,12,30,.6)');
      HR.ST.text(g, S.ph === 0 ? `Durchgang ${S.rd}/${this.ROUNDS} – gleich geht’s los` : me.fin ? 'Fertig! Platz ' + me.fin : me.pen > 0 ? 'Falsch! Kurz warten …' : 'Drück der Reihe nach:', 800, 120, 40, me.pen > 0 ? '#ff6a5a' : '#ffd23c');
      if (S.ph > 0) for (let k = 0; k < len; k++) {
        const x = 800 - len * w / 2 + k * w, cur = k === me.at && !me.fin;
        box(g, x + 4, 170 + (cur ? -12 : 0), w - 8, w - 8 + (cur ? 24 : 0), 14, k < me.at ? '#3fae52' : cur ? (me.pen > 0 ? '#c8403a' : '#ffd23c') : '#dfe3ec', '#1c1c22', 4);
        HR.ST.text(g, ICON[S.seq[k]], x + w / 2, 170 + (w - 8) / 2, w * 0.5, cur ? '#1c1c22' : '#3a4258');
      }
      const n = S.p.length, h = Math.min(90, 560 / n);
      S.p.forEach((p, i) => {
        if (p.gone) return;
        const y = 410 + i * h, f = len ? p.at / len : 0;
        box(g, 430, y - h * 0.18, 1010, h * 0.36, 10, 'rgba(255,255,255,.14)');
        box(g, 430, y - h * 0.18, 1010 * f, h * 0.36, 10, G.rgb(p, 0.85));
        HR.Cars.draw(g, G, p, 430 + 1010 * f, y, 0, Math.min(84, h * 1.05));
        HR.ST.text(g, G.name(p.id).slice(0, 12), 300, y, 28, '#fff');
        if (p.fin) HR.ST.text(g, p.fin + '. +' + p.got, 1480, y, 30, '#ffd23c');
      });
    },
  });

  // ---------- E8 Tauziehen ----------
  HR.AR.define({
    code: 'E8', name: 'Tauziehen', short: 'Zieh im richtigen Takt!',
    desc: 'Je zwei Autos hängen an einem Abschleppseil. Jeder Druck auf ZIEHEN zieht ein Stück. Drückst du, während der Zeiger im grünen Bereich ist, ziehst du viel kräftiger. Wildes Hämmern bringt wenig. Die Gegner wechseln in jedem Durchgang.',
    goal: 'Zieh den Gegner über die Linie. Jeder gewonnene Durchgang zählt, 4 Durchgänge.',
    touch: 'rechts ZIEHEN', keys: 'Leertaste ziehen',
    btns: [['act', 'ZIEHEN']],
    duration: 0, ROUNDS: 4, TIME: 10, bgTop: '#c8a070', bgBot: '#7a5838',
    init(players, rnd) {
      const S = { seed: rnd.randint(1, 1e9), rd: 0, ph: 0, tm: 0, m: 0, duels: [], p: players.map(pl => ({ id: pl.id, c: pl.c, sc: 0, pull: 0, hit: 0, last: -9 })) };
      this.next(S);
      return S;
    },
    // Zeiger läuft hin und her, grün ist die Mitte
    meter: t => Math.sin(t * 3.4),
    next(S) {
      S.rd++; S.ph = 0; S.tm = 1.6;
      const rnd = U.rng((S.seed + S.rd * 613) >>> 0), list = S.p.map((p, i) => i).filter(i => !S.p[i].gone);
      for (let i = list.length - 1; i > 0; i--) { const j = rnd.randint(0, i); [list[i], list[j]] = [list[j], list[i]]; }
      S.duels = [];
      for (let k = 0; k < list.length; k += 2) S.duels.push({ i: k, a: list[k], b: k + 1 < list.length ? list[k + 1] : -1, x: 0, w: -2, mt: 0 });
    },
    step(S, inp, dt, G) {
      if (S.ph === 0) { S.tm -= dt; if (S.tm <= 0) { S.ph = 1; S.tm = this.TIME; S.m = 0; G.sfx('go'); } return; }
      if (S.ph === 2) { S.tm -= dt; if (S.tm <= 0) { if (S.rd >= this.ROUNDS) S.ph = 3; else this.next(S); } return; }
      if (S.ph !== 1) return;
      S.tm -= dt; S.m += dt;
      const win = (d, side) => { d.w = side; const i = side === 0 ? d.a : side === 1 ? d.b : -1; if (i >= 0) { S.p[i].sc++; G.sfx('lap', S.p[i].id); } };
      for (const d of S.duels) {
        if (d.w !== -2) continue;
        [d.a, d.b].forEach((i, side) => {
          const dir = side ? 1 : -1;
          if (i < 0 || S.p[i].gone) { d.x += dir * 0.3 * dt; return; }   // ohne Gegner zieht ein Schrottkran
          const p = S.p[i];
          if (p.hit > 0) p.hit -= dt;
          if (inp[p.id].pa && S.time - p.last > 0.14) {
            const good = Math.abs(this.meter(S.m - G.lag(p.id))) < 0.35;
            d.x += dir * (good ? 0.085 : 0.025); p.last = S.time; p.hit = good ? 0.25 : 0.1; p.pull = good ? 1 : 0; G.sfx('blip', p.id);
          }
        });
        if (d.x <= -1) win(d, 0); else if (d.x >= 1) win(d, 1);
      }
      if (S.tm <= 0 || S.duels.every(d => d.w !== -2)) {
        for (const d of S.duels) if (d.w === -2) win(d, d.x < -0.02 ? 0 : d.x > 0.02 ? 1 : -1);
        S.ph = 2; S.tm = 2;
      }
    },
    over: S => S.ph === 3,
    rank: S => total(S, 'Siege'),
    status: (S, p) => String(p.sc),
    pack(S) { return { t: +S.time.toFixed(3), rd: S.rd, ph: S.ph, m: +S.m.toFixed(3), d: S.duels.map(d => ({ i: d.i, a: d.a, b: d.b, x: +d.x.toFixed(3), w: d.w })), p: S.p.map(p => ({ sc: p.sc, hit: p.hit > 0 ? 1 : 0, pull: p.pull, g: p.gone ? 1 : 0 })) }; },
    unpack(S, d) { S.time = d.t; S.rd = d.rd; S.ph = d.ph; S.m = d.m; S.duels = d.d.map(q => Object.assign({}, q)); d.p.forEach((q, i) => Object.assign(S.p[i], { sc: q.sc, hit: q.hit, pull: q.pull, gone: q.g })); },
    draw(g, S, G) {
      G.world(g);
      const neon = HR.THEME === 'neon';
      g.fillStyle = neon ? '#0d0a1c' : '#b58a5a'; g.fillRect(40, 40, 1520, 920);
      if (neon) HR.ST.frame(g, 40, 40, 1520, 920, '#ff9d2e', 5, 100);
      const n = S.duels.length, h = Math.min(190, 700 / n), top = 130;
      S.duels.forEach((d, k) => {
        const y = top + h * (k + 0.5), off = d.x * 190;
        g.strokeStyle = '#fff'; g.lineWidth = 6; g.setLineDash([14, 10]); for (const x of [800 - 190, 800 + 190]) { g.beginPath(); g.moveTo(x, y - h * 0.42); g.lineTo(x, y + h * 0.42); g.stroke(); } g.setLineDash([]);
        g.strokeStyle = neon ? '#ffe23d' : '#5a3a1a'; g.lineWidth = 9; g.beginPath(); g.moveTo(800 - 300 + off, y); g.lineTo(800 + 300 + off, y); g.stroke();
        box(g, 800 + off - 10, y - 24, 20, 48, 5, '#d8323c', '#1c1c22', 3);
        [d.a, d.b].forEach((i, side) => {
          const x = 800 + (side ? 360 : -360) + off, L = Math.min(120, h * 0.75);
          if (i < 0) { box(g, x - 55, y - 40, 110, 80, 10, '#6a6a72', '#1c1c22', 5); HR.ST.text(g, 'KRAN', x, y, 30, '#ffd23c'); return; }
          const p = S.p[i]; if (p.gone) return;
          HR.Cars.draw(g, G, p, x, y, side ? Math.PI : 0, L);
          if (p.hit) { g.fillStyle = p.pull ? '#7dff7a' : 'rgba(255,255,255,.5)'; for (let j = 0; j < 3; j++) circle(g, x + (side ? 1 : -1) * (L * 0.62 + j * 16), y + (j - 1) * 14, 8, g.fillStyle); }
          HR.ST.text(g, G.name(p.id).slice(0, 12), x + (side ? 1 : -1) * 90, y - h * 0.34, 28, G.rgb(p));
        });
        if (d.w !== -2) HR.ST.text(g, d.w < 0 ? 'Unentschieden' : 'Sieg ' + (d.w ? '▶' : '◀'), 800, y - h * 0.3, 34, '#ffd23c');
      });
      // Taktanzeige
      box(g, 500, 860, 600, 56, 16, '#2b2b33', '#fff', 4);
      box(g, 800 - 300 * 0.35, 866, 600 * 0.35, 44, 8, '#3fae52');
      if (S.ph === 1) box(g, 800 + this.meter(S.m) * 285 - 9, 852, 18, 72, 6, '#ffd23c', '#1c1c22', 3);
      HR.ST.text(g, `Durchgang ${S.rd}/${this.ROUNDS}`, 800, 85, 40, '#fff');
    },
  });
})();
