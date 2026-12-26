// Horizon Rush – Auszeichnungen am Ende einer Party und Bestenliste über viele Partys
// Jedes Gerät führt seine eigene Bestenliste (im Speicher des Browsers). Gezählt werden Menschen, keine Computergegner.
'use strict';

HR.Stats = {
  STORE: 'hr_stats',

  load() {
    try { const d = JSON.parse(localStorage.getItem(this.STORE) || 'null'); if (d && d.players) return d; } catch (_) { }
    return { players: {}, parties: 0, seen: [] };
  },
  save(d) { try { localStorage.setItem(this.STORE, JSON.stringify(d)); } catch (_) { } },

  // eigener Fortschritt für die Freischaltungen (bleibt beim Leeren der Bestenliste erhalten)
  me() {
    const d = this.load();
    if (d.me) return d.me;
    const e = d.players[String(typeof Game !== 'undefined' && Game.settings.name || '').toLowerCase()];
    return e ? { parties: e.parties, wins: e.wins, roundWins: e.roundWins } : { parties: 0, wins: 0, roundWins: 0 };
  },
  newly: null,   // {pid, list}: in der letzten Party freigeschaltet

  // fertige Party eintragen (einmal pro Party, auch wenn die Siegerehrung neu gezeichnet wird)
  record(P) {
    if (!P || !P.pid || !P.hist || !P.hist.length) return;
    const d = this.load();
    if (d.seen.includes(P.pid)) return;
    const me = Object.assign({}, this.me()), before = HR.Extras.allUnlocked(me);
    d.seen.push(P.pid); if (d.seen.length > 50) d.seen.shift();
    d.parties++;
    const st = HR.Party.standings();
    let winners = null;
    if (P.teams) { const t = HR.Party.teamScores(); winners = t[0].pts === t[1].pts ? -1 : t[0].pts > t[1].pts ? 0 : 1; }
    st.forEach((p, i) => {
      if (p.ai && !p.away) return;
      const k = p.name.toLowerCase();
      const e = d.players[k] || (d.players[k] = { name: p.name, parties: 0, wins: 0, podium: 0, rounds: 0, roundWins: 0, points: 0, best: 0 });
      e.name = p.name;
      e.parties++;
      if (winners == null ? i === 0 : winners === (p.team | 0)) e.wins++;
      if (i < 3) e.podium++;
      const pts = P.scores[p.id] || 0;
      e.points += pts; e.best = Math.max(e.best, pts);
      for (const h of P.hist) { const r = h.rows.find(x => x.id === p.id); if (r) { e.rounds++; if (r.place === 1) e.roundWins++; } }
      e.last = Date.now();
      if (p.id === P.myId) {
        me.parties++;
        if (winners == null ? i === 0 : winners === (p.team | 0)) me.wins++;
        for (const h of P.hist) { const r = h.rows.find(x => x.id === p.id); if (r && r.place === 1) me.roundWins++; }
      }
    });
    d.me = me;
    this.newly = { pid: P.pid, list: HR.Extras.allUnlocked(me).filter(x => !before.includes(x)) };
    this.save(d);
  },

  // Auszeichnungen aus dem Verlauf der Party
  awards(P) {
    const H = P.hist || [];
    if (!H.length) return [];
    const st = HR.Party.standings(), name = id => { const p = HR.Party.player(id); return p ? p.name : '?'; };
    const ids = P.players.map(p => p.id);
    // Runden, in denen alle gleichauf waren, zählen nicht
    const count = f => { const c = {}; for (const id of ids) c[id] = 0; for (const h of H) if (h.rows.some(x => x.place > 1)) for (const r of h.rows) if (c[r.id] != null && f(r, h)) c[r.id]++; return c; };
    const top = (c, min) => { let best = null; for (const id of ids) if (c[id] >= (min || 1) && (best == null || c[id] > c[best])) best = id; return best; };
    const out = [];
    // meiste Rundensiege
    const wins = count(r => r.place === 1), w = top(wins, 2);
    if (w != null) out.push({ icon: '🏆', title: 'Seriensieger', who: name(w), txt: wins[w] + ' Runden gewonnen' });
    // nie schlechter als … (beste schlechteste Platzierung)
    if (H.length >= 3) {
      let best = null, bw = 99;
      for (const id of ids) { const pl = H.map(h => (h.rows.find(r => r.id === id) || {}).place).filter(x => x); if (pl.length < H.length) continue; const worst = Math.max(...pl); if (worst < bw) { bw = worst; best = id; } }
      if (best != null && best !== w && bw <= Math.ceil(ids.length / 2)) out.push({ icon: '🎯', title: 'Immer vorne dabei', who: name(best), txt: 'nie schlechter als Platz ' + bw });
    }
    // größte Aufholjagd: Platz nach der Hälfte der Runden gegen Platz am Ende
    if (H.length >= 4) {
      const half = {}; for (const id of ids) half[id] = 0;
      for (const h of H.slice(0, Math.floor(H.length / 2))) for (const r of h.rows) if (half[r.id] != null) half[r.id] += r.pts;
      const mid = ids.slice().sort((a, b) => half[b] - half[a]);
      let best = null, gain = 1;
      st.forEach((p, i) => { const g = mid.indexOf(p.id) - i; if (g > gain) { gain = g; best = p.id; } });
      if (best != null) out.push({ icon: '🚀', title: 'Aufholjagd', who: name(best), txt: gain + ' Plätze nach vorn in der zweiten Hälfte' });
    }
    // knapper Ausgang
    if (st.length > 1) {
      const d = (P.scores[st[0].id] || 0) - (P.scores[st[1].id] || 0);
      if (d === 0) out.push({ icon: '🤝', title: 'Gleichstand', who: st[0].name + ' und ' + st[1].name, txt: 'punktgleich an der Spitze' });
      else if (d <= 3) out.push({ icon: '😮', title: 'Knappe Kiste', who: st[0].name, txt: 'gewinnt mit nur ' + d + ' Punkt' + (d === 1 ? '' : 'en') + ' Vorsprung' });
    }
    // Bonusrunde entschieden
    const bonus = H.find(h => h.x2);
    if (bonus) { const r = bonus.rows.find(x => x.place === 1); if (r) out.push({ icon: '✨', title: 'Bonus-Held', who: name(r.id), txt: 'gewinnt die Bonusrunde (' + (HR.GAMES[bonus.code] ? HR.GAMES[bonus.code].name : '') + ')' }); }
    // Pechvogel: am häufigsten Letzter
    const lasts = count((r, h) => r.place === Math.max(...h.rows.map(x => x.place)) && h.rows.length > 2), l = top(lasts, 2);
    if (l != null && l !== st[0].id) out.push({ icon: '🍀', title: 'Pechvogel', who: name(l), txt: lasts[l] + '× Letzter, nächstes Mal klappt’s' });
    return out.slice(0, 5);
  },

  awardsHtml(P) {
    const a = this.awards(P), n = this.newly && this.newly.pid === P.pid ? this.newly.list : [];
    const unlocked = n.length ? `<p class="bonus">🔓 Neu freigeschaltet: ${n.map(x => UI.esc(x)).join(', ')}. Zu finden unter „Meine Figur“.</p>` : '';
    if (!a.length) return unlocked;
    return unlocked + `<h3>Auszeichnungen</h3><div class="awards">${a.map(x => `<div class="award"><span class="aicon">${x.icon}</span><b>${UI.esc(x.title)}</b><span class="awho">${UI.esc(x.who)}</span><small>${UI.esc(x.txt)}</small></div>`).join('')}</div>`;
  },

  rows() {
    const d = this.load();
    return Object.values(d.players).sort((a, b) => b.wins - a.wins || b.podium - a.podium || b.points / Math.max(1, b.parties) - a.points / Math.max(1, a.parties));
  },
};

// Bestenliste ansehen
UI.stats = function (back) {
  const S = HR.Stats, rows = S.rows(), d = S.load();
  UI._stBack = back;
  const body = rows.length ? `<div class="tablewrap"><table class="res"><thead><tr><th>#</th><th>Spieler</th><th class="num">Partys</th><th class="num">Siege</th><th class="num">Podest</th><th class="num">Rundensiege</th><th class="num">Ø Punkte</th><th class="num">Rekord</th></tr></thead><tbody>${rows.map((e, i) =>
    `<tr class="${e.name === Game.settings.name ? 'me' : ''}"><td>${i + 1}.</td><td>${UI.esc(e.name)}</td><td class="num">${e.parties}</td><td class="num">${e.wins}</td><td class="num">${e.podium}</td><td class="num">${e.roundWins}</td><td class="num">${(e.points / Math.max(1, e.parties)).toFixed(1)}</td><td class="num">${e.best}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="note">Noch keine Party zu Ende gespielt. Nach jeder Siegerehrung erscheinen hier alle Mitspieler.</p>';
  UI.show(`<div class="panel wide"><header><button class="backbtn" data-act="back">‹ Zurück</button><h2>Bestenliste</h2></header>
    <p class="note">Alle Partys auf diesem Gerät (${d.parties}), auch Singleplayer. Sortiert nach Party-Siegen, dann Podestplätzen. Computergegner zählen nicht mit.</p>
    ${body}
    ${rows.length ? '<nav class="list row"><button data-act="stclear">Bestenliste leeren</button></nav>' : ''}</div>`, () => { const b = UI._stBack; UI._stBack = null; b ? b() : UI.main(); });
};

Object.assign(UI.acts, {
  stats() { UI.stats(); },
  stclear(_, b) {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Wirklich leeren?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Bestenliste leeren'; } }, 3000); return; }
    HR.Stats.save({ players: {}, parties: 0, seen: [], me: HR.Stats.me() }); UI.stats(UI._stBack);
  },
  pstats() { UI.stats(() => { Party.screen = null; Party.show(); }); },
});
