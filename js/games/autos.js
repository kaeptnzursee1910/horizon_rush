// E1 Farbkleckse, E2 Kegel-Crash, E4 Autoball, E6 Magnetfeld, E7 Bergkönig: Fahrspiele von oben mit kleinen Sportwagen
'use strict';

(function () {
  const TAU = Math.PI * 2;
  // gemeinsames Fahren: Steuerkreuz gibt die Richtung, die Aktionstaste einen kurzen Schub
  const Cars = HR.Cars = {
    R: 30,
    make(players, place) {
      return players.map((pl, i) => { const [x, y] = place(i, players.length); return { id: pl.id, c: pl.c, x, y, vx: 0, vy: 0, a: Math.atan2(500 - y, 800 - x), sc: 0, cd: 0, ds: 0, st: 0 }; });
    },
    ring: (rx, ry) => (i, n) => [800 + Math.cos(i / n * TAU) * rx, 510 + Math.sin(i / n * TAU) * ry],
    drive(p, i, dt, G, speed) {
      if (p.cd > 0) p.cd -= dt;
      if (p.st > 0) { p.st -= dt; p.vx *= Math.pow(0.05, dt); p.vy *= Math.pow(0.05, dt); }
      else {
        const [dx, dy] = HR.ST.dir(i);
        if (p.ds > 0) p.ds -= dt;
        else { const k = Math.min(1, dt * 7); p.vx += (dx * speed - p.vx) * k; p.vy += (dy * speed - p.vy) * k; }
        if (i.pa && p.cd <= 0) { const lx = dx || dy ? dx : Math.cos(p.a), ly = dx || dy ? dy : Math.sin(p.a); p.vx = lx * 760; p.vy = ly * 760; p.ds = 0.22; p.cd = 1.6; G.sfx('go', p.id); }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (Math.hypot(p.vx, p.vy) > 30) p.a = Math.atan2(p.vy, p.vx);
    },
    box(p, x0, y0, x1, y1) { p.x = U.clamp(p.x, x0 + this.R, x1 - this.R); p.y = U.clamp(p.y, y0 + this.R, y1 - this.R); },
    // Rempeln: auseinanderschieben, wer mit Schub trifft, stößt kräftiger
    bump(list, G) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        if (d >= this.R * 1.8) continue;
        const nx = dx / d, ny = dy / d, o = (this.R * 1.8 - d) / 2;
        a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
        if (a.ds > 0 && b.ds <= 0) { b.vx = nx * 650; b.vy = ny * 650; b.ds = 0.15; G.sfx('bump'); }
        else if (b.ds > 0 && a.ds <= 0) { a.vx = -nx * 650; a.vy = -ny * 650; a.ds = 0.15; G.sfx('bump'); }
      }
    },
    pack: p => ({ x: Math.round(p.x), y: Math.round(p.y), a: +p.a.toFixed(2), sc: Math.round(p.sc), cd: p.cd > 0 ? 1 : 0, st: p.st > 0 ? 1 : 0, g: p.gone ? 1 : 0 }),
    unpack(S, d) { d.forEach((q, i) => { const p = S.p[i]; p.x = q.x; p.y = q.y; p.a = q.a; p.sc = q.sc; p.cd = q.cd; p.st = q.st; p.gone = q.g; }); },
    // Auto eines Spielers zeichnen (im Neon-Stil dessen Spielfigur)
    draw(g, G, p, x, y, a, L) {
      x = x == null ? p.x : x; y = y == null ? p.y : y; a = a == null ? p.a : a; L = L || 74;
      const lk = G.looks[p.id] || {};
      if (lk.team != null) HR.Extras.ring(g, lk.team, x, y - L * 0.3, L * 0.5);
      if (HR.ST.car) {
        HR.ST.car(g, x, y, a, G.color(p), L);
        if (p.id === G.me) HR.ST.you(g, x, y - L * 0.6, G.S.time, 'DU');
        const em = !G.show && HR.Extras.emoteOf(p.id); if (em) HR.Extras.bubble(g, em, x + L * 0.6, y - L * 0.8, 24);
      } else G.fig(g, p, x, y, L * 0.38, { look: [Math.cos(a), Math.sin(a)] });
      if (p.st > 0) { g.strokeStyle = '#ffe14d'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, L * 0.55, G.S.time * 8, G.S.time * 8 + 4); g.stroke(); }
    },
    ground(g, col) {
      HR.ST.floor(g, 60, 80, 1480, 860, col, col, 100);
      if (HR.THEME === 'neon') HR.ST.frame(g, 60, 80, 1480, 860, HR.ST.CYAN, 5, 100);
    },
    rank: (S, unit) => S.p.filter(p => !p.gone).map(p => ({ id: p.id, s: Math.round(p.sc), txt: Math.round(p.sc) + ' ' + unit })).sort((a, b) => b.s - a.s),
  };
  const circle = (g, x, y, r, fill, stroke, lw) => { g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 4; g.stroke(); } };
  const base = {
    status: (S, p) => String(Math.round(p.sc)),
    spot: (S, p) => [p.x, p.y],
    touch: 'Steuerkreuz fahren, rechts SCHUB', keys: 'Pfeiltasten fahren, Leertaste Schub',
    btns: [['act', 'SCHUB']], bgTop: '#6ebe50', bgBot: '#3c7a30',
  };

  // ---------- E1 Farbkleckse ----------
  HR.AR.define(Object.assign({}, base, {
    code: 'E1', name: 'Farbkleckse', short: 'Mal die Fläche an!',
    desc: 'Jedes Auto zieht eine Farbspur in seiner Farbe hinter sich her. Fremde Farbe kannst du einfach übermalen. Mit SCHUB machst du einen kurzen Satz nach vorn, malst dabei besonders breit und schubst andere weg.',
    goal: 'Nach 60 Sekunden gewinnt, wem die größte Fläche gehört.',
    duration: 60, CW: 36, CH: 21, S0: 40, X0: 80, Y0: 90,
    init(players) { return { grid: new Array(36 * 21).fill(0), p: Cars.make(players, Cars.ring(560, 320)) }; },
    step(S, inp, dt, G) {
      for (const p of S.p) if (!p.gone) { Cars.drive(p, inp[p.id], dt, G, 330); Cars.box(p, 80, 90, 1520, 930); }
      Cars.bump(S.p.filter(p => !p.gone), G);
      S.p.forEach((p, i) => {
        if (p.gone || p.st > 0) return;
        const r = p.ds > 0 ? 70 : 42, S0 = this.S0;
        for (let cy = Math.max(0, Math.floor((p.y - r - this.Y0) / S0)); cy <= Math.min(this.CH - 1, Math.floor((p.y + r - this.Y0) / S0)); cy++)
          for (let cx = Math.max(0, Math.floor((p.x - r - this.X0) / S0)); cx <= Math.min(this.CW - 1, Math.floor((p.x + r - this.X0) / S0)); cx++)
            if (Math.hypot(this.X0 + cx * S0 + S0 / 2 - p.x, this.Y0 + cy * S0 + S0 / 2 - p.y) < r) S.grid[cy * this.CW + cx] = i + 1;
      });
      const n = new Array(S.p.length + 1).fill(0);
      for (const v of S.grid) n[v]++;
      S.p.forEach((p, i) => { p.sc = n[i + 1]; });
    },
    over: () => false,
    rank: S => Cars.rank(S, 'Felder'),
    pack(S) { return { t: +S.time.toFixed(3), g: S.grid.join(''), p: S.p.map(Cars.pack) }; },
    unpack(S, d) { S.time = d.t; for (let i = 0; i < d.g.length; i++) S.grid[i] = +d.g[i]; Cars.unpack(S, d.p); },
    draw(g, S, G) {
      G.world(g);
      Cars.ground(g, '#8a8a92');
      for (let cy = 0; cy < this.CH; cy++) for (let cx = 0; cx < this.CW; cx++) {
        const v = S.grid[cy * this.CW + cx]; if (!v) continue;
        const x = this.X0 + cx * this.S0, y = this.Y0 + cy * this.S0;
        g.fillStyle = G.rgb(S.p[v - 1], 0.88); g.fillRect(x, y, this.S0 + 0.6, this.S0 + 0.6);
        if (HR.Extras.patterns() && (cx + cy * 2) % 5 === 0) HR.Extras.drawSymbol(g, G.color(S.p[v - 1]), x + 20, y + 20, 22);
      }
      for (const p of S.p) if (!p.gone) Cars.draw(g, G, p);
    },
  }));

  // ---------- E2 Kegel-Crash ----------
  HR.AR.define(Object.assign({}, base, {
    code: 'E2', name: 'Kegel-Crash', short: 'Räum die Kegel ab!',
    desc: 'Auf der Bahn stehen Kegelgruppen. Fahr hinein und wirf möglichst viele um, bevor es die anderen tun. Goldene Kegel zählen 3. Neue Gruppen werden laufend aufgestellt. Mit SCHUB rammst du andere aus dem Weg.',
    goal: 'Nach 60 Sekunden gewinnt, wer die meisten Kegelpunkte hat.',
    duration: 60, bgTop: '#c8904a', bgBot: '#7a5020',
    init(players, rnd) {
      const S = { pins: [], pid: 1, seed: rnd.randint(1, 1e9), k: 0, nx: 0, p: Cars.make(players, Cars.ring(620, 360)) };
      for (let k = 0; k < 5; k++) this.group(S);
      return S;
    },
    group(S) {
      const rnd = U.rng((S.seed + (++S.k) * 613) >>> 0);
      let x = 800, y = 500;
      for (let t = 0; t < 20; t++) {
        x = rnd.uniform(260, 1340); y = rnd.uniform(230, 790);
        if (S.pins.every(q => q.h || Math.hypot(q.x - x, q.y - y) > 170) && S.p.every(p => Math.hypot(p.x - x, p.y - y) > 170)) break;
      }
      const gold = rnd.random() < 0.25, a = rnd.uniform(0, TAU);
      [[0, 0], [1, -0.6], [1, 0.6], [2, -1.2], [2, 0], [2, 1.2]].forEach(([u, v], j) => S.pins.push({ i: S.pid++, x: x + Math.cos(a) * u * 34 - Math.sin(a) * v * 30, y: y + Math.sin(a) * u * 34 + Math.cos(a) * v * 30, vx: 0, vy: 0, h: 0, g: gold && j === 0 ? 1 : 0, by: -1 }));
    },
    step(S, inp, dt, G) {
      for (const p of S.p) if (!p.gone) { Cars.drive(p, inp[p.id], dt, G, 340); Cars.box(p, 80, 90, 1520, 930); }
      Cars.bump(S.p.filter(p => !p.gone), G);
      const hit = (q, id, vx, vy) => { q.h = 0.001; q.vx = vx; q.vy = vy; q.by = id; const o = S.p.find(p => p.id === id); if (o) o.sc += q.g ? 3 : 1; G.sfx('blip', id); };
      for (const q of S.pins) {
        if (!q.h) { for (const p of S.p) if (!p.gone && Math.hypot(p.x - q.x, p.y - q.y) < 42) { hit(q, p.id, p.vx * 1.3 + (q.x - p.x) * 6, p.vy * 1.3 + (q.y - p.y) * 6); break; } }
        else {
          q.h += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(0.1, dt); q.vy *= Math.pow(0.1, dt);
          // fliegende Kegel reißen andere mit
          if (q.h < 0.4 && Math.hypot(q.vx, q.vy) > 120) for (const o of S.pins) if (!o.h && Math.hypot(o.x - q.x, o.y - q.y) < 30) hit(o, q.by, q.vx * 0.7, q.vy * 0.7);
        }
      }
      S.pins = S.pins.filter(q => q.h < 0.9);
      S.nx -= dt;
      if (S.nx <= 0 && S.pins.filter(q => !q.h).length < 24) { this.group(S); S.nx = 0.8; }
    },
    over: () => false,
    rank: S => Cars.rank(S, 'Kegel'),
    pack(S) { return { t: +S.time.toFixed(3), q: S.pins.map(q => ({ i: q.i, x: Math.round(q.x), y: Math.round(q.y), h: +q.h.toFixed(2), g: q.g })), p: S.p.map(Cars.pack) }; },
    unpack(S, d) { S.time = d.t; S.pins = d.q.map(q => Object.assign({}, q)); Cars.unpack(S, d.p); },
    draw(g, S, G) {
      G.world(g);
      const neon = HR.THEME === 'neon';   // Kegelbahn: Holz, im Neon-Stil dunkel mit Leuchtlinien
      g.fillStyle = neon ? '#0d0a1c' : '#d9a866'; g.fillRect(80, 90, 1440, 840);
      g.strokeStyle = neon ? 'rgba(255,157,46,.22)' : 'rgba(120,70,20,.35)'; g.lineWidth = 2; g.beginPath(); for (let x = 80; x <= 1520; x += 48) { g.moveTo(x, 90); g.lineTo(x, 930); } g.stroke();
      if (neon) HR.ST.frame(g, 80, 90, 1440, 840, '#ff9d2e', 5);
      else { g.strokeStyle = '#4a2c10'; g.lineWidth = 14; g.strokeRect(73, 83, 1454, 854); }
      for (const q of S.pins) {
        g.save(); g.translate(q.x, q.y); g.globalAlpha = q.h > 0.5 ? Math.max(0, (0.9 - q.h) / 0.4) : 1; if (q.h) g.rotate(q.h * 14);
        const col = q.g ? '#ffd23c' : '#fafafa';
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(4, 8, 15, 10, 0, 0, TAU); g.fill();
        if (q.h) { g.fillStyle = col; g.strokeStyle = '#1c1c22'; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, 22, 10, 0, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#d8323c'; g.fillRect(2, -9, 6, 18); }
        else { circle(g, 0, 0, 14, col, '#1c1c22', 3); circle(g, 0, 0, 7, null, '#d8323c', 4); }
        g.restore();
      }
      for (const p of S.p) if (!p.gone) Cars.draw(g, G, p);
    },
  }));

  // ---------- E4 Autoball ----------
  HR.AR.define(Object.assign({}, base, {
    code: 'E4', name: 'Autoball', short: 'Triff die fremden Tore!',
    desc: 'Rund um den Platz hat jeder sein eigenes Tor in seiner Farbe. Schieb den Ball in ein fremdes Tor und halte deines sauber. Mit SCHUB schießt du den Ball besonders hart.',
    goal: 'Ein Treffer gibt 3 Punkte, ein Gegentor kostet 1. Nach 75 Sekunden gewinnt, wer die meisten Punkte hat.',
    duration: 75, RAD: 430, BR: 34,
    goalAngle(i, n) { return i / n * TAU - Math.PI / 2; },
    goalHalf(n) { return Math.min(0.42, TAU / n * 0.3); },
    init(players, rnd) {
      const n = players.length, S = { balls: [], p: Cars.make(players, () => [800, 510]) };
      S.p.forEach((p, i) => { const a = this.goalAngle(i, n); p.x = 800 + Math.cos(a) * 310; p.y = 510 + Math.sin(a) * 310; p.a = a + Math.PI; p.sc = 0; });
      for (let k = 0; k < (n > 4 ? 2 : 1); k++) S.balls.push(this.kickoff(rnd.uniform(0, TAU), k));
      return S;
    },
    kickoff(a, i) { return { i, x: 800 + Math.cos(a) * 30 * (i + 1), y: 510 + Math.sin(a) * 30 * (i + 1), vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, last: -1, w: 0.8, fl: 0, to: -1 }; },
    step(S, inp, dt, G) {
      const R = this.RAD, BR = this.BR, n = S.p.length;
      for (const p of S.p) {
        if (p.gone) continue;
        Cars.drive(p, inp[p.id], dt, G, 320);
        const dx = p.x - 800, dy = p.y - 510, d = Math.hypot(dx, dy);
        if (d > R - Cars.R) { p.x = 800 + dx / d * (R - Cars.R); p.y = 510 + dy / d * (R - Cars.R); }
      }
      Cars.bump(S.p.filter(p => !p.gone), G);
      for (const b of S.balls) {
        if (b.fl > 0) { b.fl -= dt; if (b.fl <= 0) Object.assign(b, this.kickoff(S.time * 7.3 + b.i, b.i)); continue; }
        if (b.w > 0) { b.w -= dt; continue; }
        b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.pow(0.75, dt); b.vy *= Math.pow(0.75, dt);
        const sp = Math.hypot(b.vx, b.vy); if (sp < 90) { b.vx *= 1 + dt * 2 + (sp < 1 ? 1 : 0); b.vy = b.vy * (1 + dt * 2) + (sp < 1 ? 60 : 0); }
        for (const p of S.p) {
          if (p.gone) continue;
          const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d >= BR + Cars.R) continue;
          const nx = dx / d, ny = dy / d, power = Math.max(240, (p.vx * nx + p.vy * ny) * (p.ds > 0 ? 1.35 : 1.15));
          b.x = p.x + nx * (BR + Cars.R); b.y = p.y + ny * (BR + Cars.R); b.vx = nx * power + p.vx * 0.25; b.vy = ny * power + p.vy * 0.25; b.last = p.id; G.sfx('bump');
        }
        const dx = b.x - 800, dy = b.y - 510, d = Math.hypot(dx, dy);
        if (d > R - BR) {
          const a = Math.atan2(dy, dx), half = this.goalHalf(n);
          const k = S.p.findIndex((p, i) => !p.gone && Math.abs(HR.AR.angDiff(a, this.goalAngle(i, n))) < half);
          if (k >= 0) {
            const own = S.p[k], shooter = S.p.find(p => p.id === b.last);
            own.sc -= 1; if (shooter && shooter !== own) shooter.sc += 3;
            b.fl = 1.1; b.to = k; G.sfx('lap');
          } else {
            const nx = dx / d, ny = dy / d, v = b.vx * nx + b.vy * ny;
            if (v > 0) { b.vx -= 1.9 * v * nx; b.vy -= 1.9 * v * ny; }
            b.x = 800 + nx * (R - BR); b.y = 510 + ny * (R - BR);
          }
        }
      }
    },
    over: () => false,
    rank: S => Cars.rank(S, 'Punkte'),
    pack(S) { return { t: +S.time.toFixed(3), b: S.balls.map(b => ({ i: b.i, x: Math.round(b.x), y: Math.round(b.y), fl: b.fl > 0 ? 1 : 0, to: b.to })), p: S.p.map(Cars.pack) }; },
    unpack(S, d) { S.time = d.t; S.balls = d.b.map(b => Object.assign({}, b)); Cars.unpack(S, d.p); },
    draw(g, S, G) {
      G.world(g);
      const R = this.RAD, n = S.p.length, half = this.goalHalf(n);
      const neon = HR.THEME === 'neon';
      circle(g, 800, 510, R + 34, neon ? '#1b1740' : '#d8d8de'); circle(g, 800, 510, R, neon ? '#08130f' : '#4f9e3c');
      for (let r = R - 70; r > 0; r -= 140) circle(g, 800, 510, r, null, neon ? 'rgba(80,255,170,.07)' : 'rgba(255,255,255,.08)', 70);
      circle(g, 800, 510, 90, null, neon ? '#3dffb0' : 'rgba(255,255,255,.6)', 5);
      if (neon) circle(g, 800, 510, R, null, '#3dffb0', 5);
      S.p.forEach((p, i) => {
        if (p.gone) return;
        const a = this.goalAngle(i, n);
        g.strokeStyle = G.rgb(p); g.lineWidth = 34; g.beginPath(); g.arc(800, 510, R + 17, a - half, a + half); g.stroke();
        if (HR.Extras.patterns()) HR.Extras.drawSymbol(g, G.color(p), 800 + Math.cos(a) * (R + 17), 510 + Math.sin(a) * (R + 17), 30);
        if (S.balls.some(b => b.fl && b.to === i)) { g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.arc(800, 510, R + 44, a - half, a + half); g.stroke(); }
      });
      for (const b of S.balls) {
        if (b.fl) { HR.ST.text(g, 'TOR!', b.x, b.y, 56, '#ffd23c'); continue; }
        circle(g, b.x + 8, b.y + 10, this.BR, 'rgba(0,0,0,.25)'); circle(g, b.x, b.y, this.BR, '#f6f6f6', '#1c1c22', 4);
        for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + (b.x + b.y) / 60; circle(g, b.x + Math.cos(a) * 19, b.y + Math.sin(a) * 19, 6, '#2b2b33'); }
      }
      for (const p of S.p) if (!p.gone) Cars.draw(g, G, p);
    },
  }));

  // ---------- E6 Magnetfeld ----------
  HR.AR.define(Object.assign({}, base, {
    code: 'E6', name: 'Magnetfeld', short: 'Schrauben sammeln, Magnete meiden!',
    desc: 'In der Werkstatt liegen Schrauben. Große Magnete wandern umher und ziehen alle Autos an. Klebst du an einem Magneten, hängst du kurz fest und verlierst 2 Schrauben. Mit SCHUB reißt du dich los.',
    goal: 'Nach 60 Sekunden gewinnt, wer die meisten Schrauben hat.',
    duration: 60, bgTop: '#3a4658', bgBot: '#1c222e',
    init(players, rnd) {
      const S = { bolts: [], bid: 1, seed: rnd.randint(1, 1e9), k: 0, nx: 0, mag: [], p: Cars.make(players, Cars.ring(600, 340)) };
      for (let k = 0; k < 3; k++) S.mag.push({ i: k, x: 800, y: 510, ph: rnd.uniform(0, TAU), on: k < 2 ? 1 : 0 });
      this.move(S);
      return S;
    },
    move(S) { for (const m of S.mag) { const t = S.time || 0; m.x = 800 + Math.sin(t * (0.23 + m.i * 0.07) + m.ph) * 520; m.y = 510 + Math.sin(t * (0.37 - m.i * 0.05) + m.ph * 2) * 290; m.on = m.i < 2 || t > 30 ? 1 : 0; } },
    step(S, inp, dt, G) {
      this.move(S);
      S.nx -= dt;
      if (S.nx <= 0 && S.bolts.length < 9) {
        const rnd = U.rng((S.seed + (++S.k) * 613) >>> 0);
        S.bolts.push({ i: S.bid++, x: Math.round(rnd.uniform(130, 1470)), y: Math.round(rnd.uniform(140, 880)) }); S.nx = 0.45;
      }
      for (const p of S.p) {
        if (p.gone) continue;
        if (p.safe > 0) p.safe -= dt;
        Cars.drive(p, inp[p.id], dt, G, 330);
        for (const m of S.mag) {
          if (!m.on) continue;
          const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d < 270 && p.st <= 0) { const f = (1 - d / 270) * 420 * (p.ds > 0 ? 0.2 : 1); p.x += dx / d * f * dt; p.y += dy / d * f * dt; }
          if (d < 62 && p.st <= 0 && !(p.safe > 0) && p.ds <= 0) { p.st = 1; p.safe = 2.6; p.sc = Math.max(0, p.sc - 2); G.sfx('crash'); }
        }
        Cars.box(p, 80, 90, 1520, 930);
        for (let k = S.bolts.length - 1; k >= 0; k--) { const e = S.bolts[k]; if (p.st <= 0 && Math.hypot(p.x - e.x, p.y - e.y) < 48) { S.bolts.splice(k, 1); p.sc++; G.sfx('blip', p.id); } }
      }
      Cars.bump(S.p.filter(p => !p.gone), G);
    },
    over: () => false,
    rank: S => Cars.rank(S, 'Schrauben'),
    pack(S) { return { t: +S.time.toFixed(3), b: S.bolts.map(e => ({ i: e.i, x: e.x, y: e.y })), m: S.mag.map(m => ({ i: m.i, x: Math.round(m.x), y: Math.round(m.y), on: m.on })), p: S.p.map(Cars.pack) }; },
    unpack(S, d) { S.time = d.t; S.bolts = d.b; S.mag = d.m.map(m => Object.assign({}, m)); Cars.unpack(S, d.p); },
    draw(g, S, G) {
      G.world(g);
      Cars.ground(g, '#77777f');
      for (const e of S.bolts) {
        g.save(); g.translate(e.x, e.y); g.rotate(e.i);
        g.fillStyle = '#d5dae2'; g.strokeStyle = '#1c1c22'; g.lineWidth = 3; g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(Math.cos(k / 6 * TAU) * 18, Math.sin(k / 6 * TAU) * 18); g.closePath(); g.fill(); g.stroke();
        circle(g, 0, 0, 7, '#7b828e'); g.restore();
      }
      for (const m of S.mag) {
        if (!m.on) continue;
        for (let k = 0; k < 3; k++) { const f = 1 - ((S.time * 0.8 + k / 3) % 1); circle(g, m.x, m.y, 60 + f * 210, null, `rgba(90,180,255,${0.45 * (1 - f)})`, 5); }
        g.save(); g.translate(m.x, m.y);
        g.lineWidth = 36; g.strokeStyle = '#1c1c22'; g.beginPath(); g.arc(0, -6, 34, 0, Math.PI); g.stroke();
        g.lineWidth = 28; g.strokeStyle = '#d8323c'; g.beginPath(); g.arc(0, -6, 34, 0, Math.PI); g.stroke();
        for (const s of [-1, 1]) { g.fillStyle = '#e8e8ee'; g.fillRect(s * 34 - 14, -34, 28, 28); g.strokeStyle = '#1c1c22'; g.lineWidth = 3; g.strokeRect(s * 34 - 14, -34, 28, 28); }
        g.restore();
      }
      for (const p of S.p) if (!p.gone) Cars.draw(g, G, p);
    },
  }));

  // ---------- E7 Bergkönig ----------
  HR.AR.define(Object.assign({}, base, {
    code: 'E7', name: 'Bergkönig', short: 'Bleib König der Zone!',
    desc: 'Auf dem Platz leuchtet eine Zone. Wer zuerst darin ist, ist König und sammelt Zeit, solange er drin bleibt. Die anderen müssen ihn hinausschieben. Die Zone springt alle 10 Sekunden an eine neue Stelle. Mit SCHUB rammst du andere hinaus.',
    goal: 'Nach 60 Sekunden gewinnt, wer am längsten König war.',
    duration: 60, ZR: 140, EVERY: 10, bgTop: '#7a5a9a', bgBot: '#35244a',
    init(players, rnd) { const S = { seed: rnd.randint(1, 1e9), z: 0, zx: 800, zy: 510, own: -1, n: 0, p: Cars.make(players, Cars.ring(600, 340)) }; return S; },
    step(S, inp, dt, G) {
      const z = Math.floor(S.time / this.EVERY);
      if (z !== S.z) { S.z = z; const rnd = U.rng((S.seed + z * 613) >>> 0); const ox = S.zx, oy = S.zy; for (let t = 0; t < 10; t++) { S.zx = Math.round(rnd.uniform(280, 1320)); S.zy = Math.round(rnd.uniform(270, 750)); if (Math.hypot(S.zx - ox, S.zy - oy) > 420) break; } G.sfx('select'); }
      for (const p of S.p) if (!p.gone) { Cars.drive(p, inp[p.id], dt, G, 320); Cars.box(p, 80, 90, 1520, 930); }
      Cars.bump(S.p.filter(p => !p.gone), G);
      const inside = S.p.filter(p => !p.gone && Math.hypot(p.x - S.zx, p.y - S.zy) < this.ZR);
      // König ist, wer zuerst da war, und bleibt es, bis er die Zone verlässt: die anderen müssen ihn hinausschieben
      for (const p of S.p) p.since = inside.includes(p) ? (p.since == null ? S.time : p.since) : null;
      let king = inside.find(p => p.id === S.own);
      if (!king && inside.length) king = inside.reduce((a, b) => b.since < a.since ? b : a);
      S.n = inside.length; S.own = king ? king.id : -1;
      if (king) king.sc += dt * 10;
    },
    over: () => false,
    rank: S => S.p.filter(p => !p.gone).map(p => ({ id: p.id, s: Math.round(p.sc), txt: (p.sc / 10).toFixed(1).replace('.', ',') + ' s gehalten' })).sort((a, b) => b.s - a.s),
    status: (S, p) => Math.floor(p.sc / 10) + ' s',
    pack(S) { return { t: +S.time.toFixed(3), zx: S.zx, zy: S.zy, o: S.own, n: S.n, p: S.p.map(Cars.pack) }; },
    unpack(S, d) { S.time = d.t; S.zx = d.zx; S.zy = d.zy; S.own = d.o; S.n = d.n; Cars.unpack(S, d.p); },
    draw(g, S, G) {
      G.world(g);
      Cars.ground(g, '#77777f');
      const own = S.p.find(p => p.id === S.own), left = this.EVERY - (S.time % this.EVERY);
      circle(g, S.zx, S.zy, this.ZR, own ? G.rgb(own, 0.45) : 'rgba(255,230,120,.3)', own ? G.rgb(own) : '#ffd23c', 10);
      g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.arc(S.zx, S.zy, this.ZR + 16, -Math.PI / 2, -Math.PI / 2 + TAU * left / this.EVERY); g.stroke();
      HR.ST.text(g, '♛', S.zx, S.zy, 90, 'rgba(255,255,255,.8)');
      for (const p of S.p) if (!p.gone) Cars.draw(g, G, p);
    },
  }));
})();
