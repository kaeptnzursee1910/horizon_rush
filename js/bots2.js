// Horizon Rush – Computer-Spieler für die Spiele E1 bis E8
'use strict';

(function () {
  const SC = HR.Showcase;
  const mind = () => SC.mind || { err: 0.1, bold: 0.5, rd: 0.2 };
  const go = (p, tx, ty, a) => { const o = SC.toward(p.x, p.y, tx, ty, 14); if (a) o.a = 1; return o; };
  const nearest = (p, list, score) => { let best = null, bd = 1e12; for (const q of list) { const d = score ? score(q) : Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } } return best; };
  // Ziel kurz beibehalten, damit er nicht hin und her zappelt
  const keep = (S, p, pick) => { if (!p._g || S.time > p._gt) { p._g = pick(); p._gt = S.time + 0.35 + Math.random() * 0.4 + mind().err; } return p._g; };

  Object.assign(SC.bots, {
    // Farbkleckse: fährt dorthin, wo in der Nähe am meisten fremde oder freie Fläche ist
    E1(S, p, def) {
      const me = S.p.indexOf(p) + 1;
      const t = keep(S, p, () => {
        let best = null, bs = -1e9;
        for (let k = 0; k < 24; k++) {
          const x = 140 + Math.random() * 1320, y = 150 + Math.random() * 720;
          let free = 0;
          for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) { const cx = Math.floor((x - def.X0) / def.S0) + dx, cy = Math.floor((y - def.Y0) / def.S0) + dy; if (cx >= 0 && cy >= 0 && cx < def.CW && cy < def.CH && S.grid[cy * def.CW + cx] !== me) free++; }
          const s = free * 30 - Math.hypot(x - p.x, y - p.y) * (0.6 + mind().err);
          if (s > bs) { bs = s; best = { x, y }; }
        }
        return best;
      });
      return go(p, t.x, t.y, p.cd <= 0 && Math.random() < 0.02);
    },
    E2(S, p) {
      const pins = S.pins.filter(q => !q.h);
      const t = keep(S, p, () => { const q = nearest(p, pins, q => Math.hypot(q.x - p.x, q.y - p.y) - (q.g ? 200 : 0) + Math.random() * 400 * mind().err); return q && { x: q.x, y: q.y }; });
      if (!t) return go(p, 800, 500);
      if (!pins.some(q => Math.hypot(q.x - t.x, q.y - t.y) < 60)) p._g = null;
      return go(p, t.x, t.y, p.cd <= 0 && Math.hypot(t.x - p.x, t.y - p.y) < 180 && Math.random() < 0.05);
    },
    // Autoball: stellt sich hinter den Ball (vom fremden Tor aus gesehen) und stößt ihn; bedroht der Ball das eigene Tor, verteidigt er
    E4(S, p, def) {
      const n = S.p.length, i = S.p.indexOf(p), ga = def.goalAngle(i, n), own = [800 + Math.cos(ga) * 360, 510 + Math.sin(ga) * 360];
      const balls = S.balls.filter(b => !b.fl);
      if (!balls.length) return go(p, own[0], own[1]);
      const b = nearest(p, balls, b => Math.hypot(b.x - p.x, b.y - p.y) * 0.5 + Math.hypot(b.x - own[0], b.y - own[1]));
      const danger = Math.hypot(b.x - own[0], b.y - own[1]) < 230;
      // Ziel: das nächste fremde Tor in Richtung weg von uns
      const foes = S.p.map((q, k) => k).filter(k => k !== i && !S.p[k].gone);
      const k = keep(S, p, () => ({ k: foes[Math.floor(Math.random() * foes.length)] })).k;
      const fa = def.goalAngle(k == null ? (i + 1) % n : k, n), tx = 800 + Math.cos(fa) * 430, ty = 510 + Math.sin(fa) * 430;
      let dx = tx - b.x, dy = ty - b.y; if (danger) { dx = b.x - own[0]; dy = b.y - own[1]; }
      const d = Math.hypot(dx, dy) || 1, bx = b.x - dx / d * 70, by = b.y - dy / d * 70;
      const behind = ((b.x - p.x) * dx + (b.y - p.y) * dy) / d / (Math.hypot(b.x - p.x, b.y - p.y) || 1);
      if (behind > 0.75) return go(p, b.x, b.y, p.cd <= 0 && Math.hypot(b.x - p.x, b.y - p.y) < 130 && mind().bold > 0.2);
      return go(p, bx, by);
    },
    E6(S, p) {
      const near = nearest(p, S.mag.filter(m => m.on));
      if (near && Math.hypot(near.x - p.x, near.y - p.y) < 130 + 60 * (1 - mind().err)) return go(p, p.x * 2 - near.x, p.y * 2 - near.y, p.cd <= 0 && Math.random() < 0.2);
      const t = keep(S, p, () => { const e = nearest(p, S.bolts, e => Math.hypot(e.x - p.x, e.y - p.y) + (S.mag.some(m => m.on && Math.hypot(m.x - e.x, m.y - e.y) < 200) ? 600 : 0) + Math.random() * 500 * mind().err); return e && { x: e.x, y: e.y }; });
      if (!t) return go(p, 800, 500);
      if (!S.bolts.some(e => Math.hypot(e.x - t.x, e.y - t.y) < 40)) p._g = null;
      return go(p, t.x, t.y);
    },
    // Bergkönig: in die Zone und Fremde hinausrammen
    E7(S, p, def) {
      const foe = S.own === p.id ? null : S.p.find(q => q.id === S.own);
      if (foe && Math.hypot(foe.x - p.x, foe.y - p.y) < 260) return go(p, foe.x, foe.y, p.cd <= 0 && Math.random() < 0.3 * mind().bold + 0.05);
      const k = p.id * 2.4;
      return go(p, S.zx + Math.cos(k) * 40, S.zy + Math.sin(k) * 40);
    },
    // Bremsduell: schätzt seinen Bremsweg, mit persönlichem Sicherheitsabstand und Fehlern
    E3(S, p, def) {
      if (S.ph !== 1) { p._m = null; return {}; }
      if (p._m == null) p._m = 70 - 50 * mind().bold + (Math.random() - 0.5) * 340 * mind().err + Math.random() * 25;
      const v = p.v + (S.acc || 0) * (mind().rd || 0.2), dec = def.ROADS[S.road][1];
      return !p.br && p.x + p.v * (mind().rd || 0.2) + v * v / (2 * dec) + p._m >= def.EDGE ? { a: 1 } : {};
    },
    // Boxenstopp: tippt die Folge mit eigener Geschwindigkeit, vertippt sich manchmal
    E5(S, p) {
      if (S.ph !== 1 || p.fin || p.pen > 0) { p._k = null; p._n = S.time + 0.5; return {}; }
      if (S.time < (p._h || 0) && p._k) return { [p._k]: 1 };
      if (S.time < (p._n || 0)) return {};
      let k = S.seq[p.at];
      if (Math.random() < mind().err * 0.35) k = 'lurda'[Math.floor(Math.random() * 5)];
      p._k = k; p._h = S.time + 0.11; p._n = S.time + 0.32 + mind().err * 0.9 + Math.random() * 0.22;
      return { [k]: 1 };
    },
    // Tauziehen: drückt, wenn der Zeiger (nach seiner Schätzung) im grünen Bereich ist
    E8(S, p, def) {
      if (S.ph !== 1) return {};
      if (S.time < (p._h || 0)) return { a: 1 };
      if (S.time < (p._n || 0)) return {};
      const m = def.meter(S.m + (mind().rd || 0.2) + (Math.random() - 0.5) * mind().err);
      if (Math.abs(m) > 0.4) return {};
      p._h = S.time + 0.08; p._n = S.time + 0.22 + Math.random() * 0.2 + mind().err * 0.4;
      return { a: 1 };
    },
  });
})();
