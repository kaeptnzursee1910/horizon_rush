// Horizon Rush – Extras: Hüte und Brillen, Emotes, Muster bei Farbschwäche, Team-Markierungen
'use strict';

HR.Extras = {
  HATS: ['kein Hut', 'Kappe', 'Cowboyhut', 'Mütze', 'Krone', 'Partyhut', 'Zylinder', 'Hasenohren', 'Wikingerhelm', 'Heiligenschein', 'Propellermütze', 'Piratenhut'],
  DECOS: ['ohne Lackierung', 'Rennstreifen', 'Flammen', 'Schachbrett', 'Goldstreifen'],
  GLASSES: ['keine Brille', 'Sonnenbrille', 'runde Brille', 'Sternbrille', 'Augenklappe'],
  EMOTES: ['👍', '😂', '😮', '😡', '🎉', '👋'],
  SYMBOLS: ['●', '▲', '■', '◆', '★', '✚', '✖', '♥'],   // passend zu den 8 Spielerfarben
  TEAMS: ['A', 'B'],
  active: {},   // id -> {e, t}: gerade gezeigte Emotes

  symbol(col) { const i = HR.PARTY_COLORS.findIndex(c => c.join() === col.join()); return i < 0 ? '' : this.SYMBOLS[i]; },
  patterns() { return !!Game.settings.patterns && HR.THEME !== 'neon'; },   // der Neon-Stil hat immer Symbole
  drawSymbol(g, col, x, y, size) {
    const s = this.symbol(col); if (!s) return;
    g.save(); g.font = `bold ${size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = Math.max(2, size * 0.18); g.strokeStyle = '#000'; g.lineJoin = 'round'; g.strokeText(s, x, y); g.fillStyle = '#fff'; g.fillText(s, x, y); g.restore();
  },

  emoteOf(id) { const a = this.active[id]; return a && performance.now() - a.t < 2500 ? this.EMOTES[a.e] : ''; },
  bubble(g, e, x, y, r) {
    g.save(); g.fillStyle = '#fff'; g.strokeStyle = '#1c1c22'; g.lineWidth = Math.max(2, r * 0.08);
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - r * 0.5, y + r * 0.8); g.lineTo(x - r * 0.9, y + r * 1.4); g.lineTo(x, y + r * 0.98); g.fill();
    g.font = `${r * 1.25}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(e, x, y + r * 0.08);
    g.restore();
  },

  // Freischalten durch Siege auf diesem Gerät: [wofür, wie viele]; alles ohne Eintrag ist von Anfang an da
  UNLOCK: {
    hat: { 8: ['wins', 1], 9: ['wins', 3], 10: ['roundWins', 10], 11: ['parties', 5] },
    deco: { 1: ['roundWins', 1], 2: ['roundWins', 5], 3: ['wins', 2], 4: ['wins', 5] },
  },
  names(kind) { return kind === 'hat' ? this.HATS : kind === 'deco' ? this.DECOS : this.GLASSES; },
  unlocked(kind, i, me) { const u = (this.UNLOCK[kind] || {})[i]; return !u || (me || HR.Stats.me())[u[0]] >= u[1]; },
  need(kind, i) {
    const [k, n] = this.UNLOCK[kind][i];
    return n + ' ' + (k === 'wins' ? (n === 1 ? 'Party-Sieg' : 'Party-Siege') : k === 'roundWins' ? (n === 1 ? 'Rundensieg' : 'Rundensiege') : 'gespielte Partys');
  },
  allUnlocked(me) {
    const out = [];
    for (const kind in this.UNLOCK) for (const i in this.UNLOCK[kind]) if (this.unlocked(kind, i, me)) out.push(this.names(kind)[i]);
    return out;
  },

  // Lackierung auf einem Auto von oben (Fahrtrichtung = ang)
  deco(g, x, y, ang, L, kind) {
    const W = L * 0.52;
    g.save(); g.translate(x, y); g.rotate(ang);
    if (kind === 1) { g.fillStyle = '#fff'; for (const s of [-1, 1]) g.fillRect(-L * 0.48, s * W * 0.16 - W * 0.06, L * 0.96, W * 0.12); }
    else if (kind === 2) for (const s of [-1, 1]) this.flame(g, L * 0.46, s * W * 0.22, -L * 0.55, W * 0.2);
    else if (kind === 3) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(-L * 0.46 + i * L * 0.07, -W * 0.36 + j * W * 0.18, L * 0.07, W * 0.18); }
    else if (kind === 4) { g.fillStyle = '#ffd23c'; g.fillRect(-L * 0.48, -W * 0.1, L * 0.96, W * 0.2); for (const s of [-1, 1]) g.fillRect(-L * 0.42, s * W * 0.4 - W * 0.04, L * 0.84, W * 0.08); }
    g.restore();
  },
  // dieselbe Lackierung am Heck im Fahrspiel
  decoRear(g, box, kind) {
    const { x, y, w, h } = box, cx = x + w / 2;
    g.save();
    if (kind === 1) { g.fillStyle = '#fff'; for (const s of [-1, 1]) g.fillRect(cx + s * w * 0.08 - w * 0.025, y + h * 0.45, w * 0.05, h * 0.2); }
    else if (kind === 2) for (const s of [-1, 1]) this.flame(g, cx + s * w * 0.44, y + h * 0.66, -s * w * 0.26, h * 0.08);
    else if (kind === 3) for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(cx - w * 0.3 + i * w * 0.05, y + h * 0.69 + j * h * 0.05, w * 0.05, h * 0.05); }
    else if (kind === 4) { g.fillStyle = '#ffd23c'; g.fillRect(x + w * 0.08, y + h * 0.69, w * 0.84, h * 0.06); g.fillRect(cx - w * 0.04, y + h * 0.45, w * 0.08, h * 0.2); }
    g.restore();
  },
  flame(g, x, y, len, half) {
    for (const [f, k] of [['#ff7a1a', 1], ['#ffe23d', 0.55]]) {
      g.fillStyle = f; g.beginPath(); g.moveTo(x, y - half * k);
      g.lineTo(x + len * k, y - half * 0.6 * k); g.lineTo(x + len * 0.45 * k, y - half * 0.15 * k); g.lineTo(x + len * k * 1.15, y + half * 0.15 * k);
      g.lineTo(x + len * 0.4 * k, y + half * 0.4 * k); g.lineTo(x + len * 0.8 * k, y + half * 0.9 * k); g.lineTo(x, y + half * k); g.closePath(); g.fill();
    }
  },
  // Lackierung des Spielers mit dieser Farbe (Farben sind in einer Party eindeutig)
  decoOf(col) {
    const P = HR.Party.P; if (!P || !col) return 0;
    const p = P.players.find(q => q.deco && HR.Party.color(q).join() === col.join());
    return p ? p.deco : 0;
  },

  // Fahrspiele: wer einen Hut oder eine Brille trägt, schaut damit oben aus dem Auto
  raceHead(g, c, box) {
    const P = HR.Party.P; if (!P || !c.human || box.w < 30) return 0;
    const p = HR.Party.player(+String(c.id).slice(1));
    if (p && p.deco) this.decoRear(g, box, p.deco);
    if (!p || !(p.hat || p.glasses)) return 0;
    const r = box.w * 0.11, x = box.x + box.w / 2, y = box.y + box.h * 0.2 - r * 0.7;
    HR.ST.char(g, x, y, r, HR.Party.color(p), { still: true, look: [0, 0.2] });
    this.wear(g, x, y, r, p.hat | 0, p.glasses | 0);
    return Math.max(0, box.y - y) + r * 1.6;
  },

  // Hut und Brille über die Figur zeichnen (x, y, r wie bei HR.ST.char)
  wear(g, x, y, r, hat, gl) {
    g.save(); g.translate(x, y);
    const lw = Math.max(1.5, r * 0.08), fill = f => { g.fillStyle = f; g.fill(); g.lineWidth = lw; g.strokeStyle = '#1c1c22'; g.lineJoin = 'round'; g.stroke(); };
    const poly = (f, pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0] * r, p[1] * r) : g.moveTo(p[0] * r, p[1] * r)); g.closePath(); fill(f); };
    const rect = (f, a, b, w, h) => { g.beginPath(); g.roundRect(a * r, b * r, w * r, h * r, r * 0.1); fill(f); };
    const oval = (f, a, b, rx, ry) => { g.beginPath(); g.ellipse(a * r, b * r, rx * r, ry * r, 0, 0, 7); fill(f); };
    if (gl === 1) { oval('#111', -0.24, -0.05, 0.22, 0.16); oval('#111', 0.24, -0.05, 0.22, 0.16); rect('#111', -0.08, -0.12, 0.16, 0.06); }
    else if (gl === 2) { g.lineWidth = lw * 1.4; g.strokeStyle = '#f2c230'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.26, -r * 0.04, r * 0.2, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(-r * 0.06, -r * 0.04); g.lineTo(r * 0.06, -r * 0.04); g.stroke(); }
    else if (gl === 3) { for (const s of [-1, 1]) { const pts = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? 0.11 : 0.26; pts.push([s * 0.27 + Math.cos(a) * q, -0.04 + Math.sin(a) * q]); } poly('#ff4fa3', pts); } }
    else if (gl === 4) { g.lineWidth = lw; g.strokeStyle = '#111'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.38); g.lineTo(r * 0.7, r * 0.02); g.stroke(); oval('#111', 0.26, -0.04, 0.2, 0.18); }
    if (hat === 1) { g.beginPath(); g.arc(0, -r * 0.5, r * 0.56, Math.PI, 0); g.closePath(); fill('#2f62d8'); rect('#2f62d8', 0.1, -0.58, 0.8, 0.14); }
    else if (hat === 2) { oval('#8a5a2b', 0, -0.68, 0.92, 0.18); rect('#9c6a34', -0.42, -1.18, 0.84, 0.52); }
    else if (hat === 3) { g.beginPath(); g.arc(0, -r * 0.55, r * 0.62, Math.PI, 0); g.closePath(); fill('#e8435a'); oval('#fff', 0, -1.18, 0.17, 0.17); }
    else if (hat === 4) poly('#ffd23c', [[-0.5, -0.68], [-0.55, -1.25], [-0.25, -0.95], [0, -1.35], [0.25, -0.95], [0.55, -1.25], [0.5, -0.68]]);
    else if (hat === 5) { poly('#8e5be8', [[-0.4, -0.72], [0, -1.55], [0.4, -0.72]]); oval('#ffd23c', 0, -1.55, 0.13, 0.13); }
    else if (hat === 6) { rect('#26262c', -0.42, -1.45, 0.84, 0.75); oval('#26262c', 0, -0.7, 0.72, 0.13); rect('#d8323c', -0.42, -0.95, 0.84, 0.15); }
    else if (hat === 8) { for (const s of [-1, 1]) poly('#f4ead0', [[s * 0.42, -0.9], [s * 1.0, -1.4], [s * 0.82, -0.66], [s * 0.5, -0.62]]); g.beginPath(); g.arc(0, -r * 0.55, r * 0.6, Math.PI, 0); g.closePath(); fill('#9aa2ae'); rect('#8a5a2b', -0.62, -0.66, 1.24, 0.14); }
    else if (hat === 9) { g.lineWidth = lw * 2.4; g.strokeStyle = '#1c1c22'; g.beginPath(); g.ellipse(0, -r * 1.3, r * 0.55, r * 0.16, 0, 0, 7); g.stroke(); g.lineWidth = lw * 1.3; g.strokeStyle = '#ffe566'; g.stroke(); }
    else if (hat === 10) { g.beginPath(); g.arc(0, -r * 0.52, r * 0.55, Math.PI, 0); g.closePath(); fill('#2fae58'); rect('#e8435a', -0.14, -1.07, 0.28, 0.55); rect('#26262c', -0.04, -1.28, 0.08, 0.22); oval('#ffd23c', -0.3, -1.3, 0.3, 0.09); oval('#3a7ae8', 0.3, -1.3, 0.3, 0.09); }
    else if (hat === 11) { poly('#26262c', [[-0.95, -0.62], [-0.6, -1.15], [0, -1.35], [0.6, -1.15], [0.95, -0.62], [0, -0.78]]); oval('#fff', 0, -1.04, 0.15, 0.14); }
    else if (hat === 7) for (const s of [-1, 1]) { g.save(); g.translate(s * r * 0.3, -r * 0.75); g.rotate(s * 0.22); g.beginPath(); g.ellipse(0, -r * 0.45, r * 0.17, r * 0.52, 0, 0, 7); fill('#f4f4f4'); g.beginPath(); g.ellipse(0, -r * 0.45, r * 0.07, r * 0.36, 0, 0, 7); g.fillStyle = '#ffb0c4'; g.fill(); g.restore(); }
    g.restore();
  },

  // unter der Figur: Ring in der Teamfarbe (A weiß, B schwarz)
  ring(g, team, x, y, r) {
    g.save(); g.lineWidth = Math.max(3, r * 0.2); g.strokeStyle = team ? '#101014' : '#ffffff';
    g.beginPath(); g.ellipse(x, y + r * 0.92, r * 1.05, r * 0.4, 0, 0, 7); g.stroke(); g.restore();
  },

  // ---------- Emote-Leiste (in der Party, auch während der Spiele) ----------
  bar() {
    if (this.el) return this.el;
    const el = this.el = document.createElement('div');
    el.id = 'emotes'; el.hidden = true;
    el.innerHTML = `<button class="etoggle" aria-label="Emotes">😀</button><div class="erow" hidden>${this.EMOTES.map((e, i) => `<button data-e="${i}" aria-label="Emote ${e}">${e}</button>`).join('')}</div>`;
    document.body.appendChild(el);
    const row = el.querySelector('.erow');
    el.addEventListener('pointerdown', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      if (b.classList.contains('etoggle')) row.hidden = !row.hidden;
      else { row.hidden = true; HR.Party.sendEmote(+b.dataset.e); }
    });
    return el;
  },
  // jedes Bild: Leiste nur zeigen, wenn man in einer Party mit anderen ist
  update() {
    const P = HR.Party.P, on = !!P && !P.solo;
    if (!on && !this.el) return;
    const el = this.bar();
    if (el.hidden === on) el.hidden = !on;
  },
  key(e) {   // Tasten 1–6
    const P = HR.Party.P, m = /^(Digit|Numpad)([1-6])$/.exec(e.code || '');
    if (!P || P.solo || !m) return false;
    HR.Party.sendEmote(+m[2] - 1); return true;
  },
};

// Figuren und Autos bekommen bei Farbschwäche ihr Symbol
(function () {
  const ch = HR.ST.char, car = HR.ST.car;
  HR.ST.char = function (g, x, y, r, col, o) {
    ch.call(this, g, x, y, r, col, o);
    if (HR.Extras.patterns() && !(o && o.dead)) HR.Extras.drawSymbol(g, col, x, y + r * 0.55, r * 0.75);
  };
  if (car) HR.ST.car = function (g, x, y, ang, col, L, o) {
    car.call(this, g, x, y, ang, col, L, o);
    // die klassische Zeichnung zeigt nach oben bei ang + 90°, die Lackierung rechnet in Fahrtrichtung
    const d = !(o && o.dead) && HR.Extras.decoOf(col);
    if (d) HR.Extras.deco(g, x, y, ang, L, d);
    if (HR.Extras.patterns() && !(o && o.dead)) HR.Extras.drawSymbol(g, col, x, y, L * 0.4);
  };
})();
