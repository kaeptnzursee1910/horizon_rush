// Horizon Rush – Spiele sortieren (Kategorien, Favoriten) und Turnier-Vorlagen
'use strict';

HR.Catalog = {
  CATS: [['auto', 'Autos & Rennen'], ['action', 'Duelle & Action'], ['skill', 'Geschick & Köpfchen']],
  LIST: {
    auto: ['A1', 'A2', 'A3', 'A5', 'B1', 'B3', 'B4', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'],
    skill: ['B6', 'B7', 'B10', 'C1', 'C2', 'C3', 'C6', 'C7', 'C9', 'C10', 'D1', 'E8'],
  },
  of(c) { return this.LIST.auto.includes(c) ? 'auto' : this.LIST.skill.includes(c) ? 'skill' : 'action'; },

  favs() {
    try { const a = JSON.parse(localStorage.getItem('hr_favs')); return Array.isArray(a) ? a.filter(c => HR.GAMES[c]) : []; } catch (e) { return []; }
  },
  toggle(c) {
    const f = this.favs(), next = f.includes(c) ? f.filter(x => x !== c) : f.concat([c]);
    try { localStorage.setItem('hr_favs', JSON.stringify(next)); } catch (e) { /* ohne Speicher keine Favoriten */ }
  },
  list(tab) {
    if (tab === 'fav') { const f = this.favs(); return HR.GAME_ORDER.filter(c => f.includes(c)); }
    if (tab && tab !== 'all') return HR.GAME_ORDER.filter(c => this.of(c) === tab);
    return HR.GAME_ORDER.slice();
  },

  // Vorlagen für ein ganzes Turnier: aus welchen Spielen gezogen wird und wie viele Runden
  PRESETS: [
    { k: 'frei', n: 'Frei', d: 'Alle Spiele, Runden frei wählbar.' },
    { k: 'kurz', n: 'Kurze Party', rounds: 4, d: '4 Runden, etwa 10 Minuten.' },
    { k: 'lang', n: 'Lange Party', rounds: 10, d: '10 Runden, etwa 25 Minuten.' },
    { k: 'auto', n: 'Nur Autos', cat: 'auto', d: 'Nur Spiele mit Autos.' },
    { k: 'skill', n: 'Nur Geschick', cat: 'skill', d: 'Nur Geschicklichkeit und Köpfchen.' },
    { k: 'fav', n: 'Meine Favoriten', cat: 'fav', d: 'Nur die Spiele, die du mit ★ markiert hast.' },
  ],
  preset(k) { return this.PRESETS.find(p => p.k === k) || this.PRESETS[0]; },
  // nie leer: ohne Favoriten wird aus allen Spielen gezogen
  pool(k) { const l = this.list(this.preset(k).cat); return l.length ? l : HR.GAME_ORDER.slice(); },

  // Karten mit Reitern und Stern; act = Aktion beim Antippen einer Karte
  grid(act, { disabled, note } = {}) {
    const favs = this.favs(), tab = this.tab || 'all';
    const tabs = [['all', 'Alle'], ['fav', '★ Favoriten']].concat(this.CATS)
      .map(([k, n]) => `<button class="tab${k === tab ? ' on' : ''}" data-act="gtab" data-arg="${k}" aria-pressed="${k === tab}">${n}</button>`).join('');
    let codes = this.list(tab);
    if (tab === 'all') codes = codes.filter(c => favs.includes(c)).concat(codes.filter(c => !favs.includes(c)));
    const cards = codes.map(c => {
      const g = HR.GAMES[c], f = favs.includes(c), extra = note ? note(c) : '';
      return `<div class="gwrap"><button class="gcard" data-act="${act}" data-arg="${c}" ${disabled ? 'disabled' : ''}>
        <i>${g.kind === 'race' ? 'Fahrspiel' : 'Arena-Spiel'}</i><strong>${g.name}</strong><span>${g.short || ''}</span>${extra}</button>
        <button class="fav${f ? ' on' : ''}" data-act="gfav" data-arg="${c}" aria-label="${g.name}: Favorit" aria-pressed="${f}">${f ? '★' : '☆'}</button></div>`;
    }).join('');
    return `<div class="tabs">${tabs}</div>${codes.length ? `<div class="gcards">${cards}</div>` : '<p class="note">Noch keine Favoriten. Tippe bei einem Spiel auf den Stern ☆.</p>'}`;
  },
  // nach Reiter- oder Stern-Wechsel dieselbe Seite neu zeichnen und den Fokus behalten
  redraw(sel) {
    const panel = UI.el.querySelector('.panel'), top = panel ? panel.scrollTop : 0, top2 = UI.el.scrollTop;
    if (Party.P && Party.P.phase === 'choose') HR.PUI.choose(); else UI.practice();
    const p2 = UI.el.querySelector('.panel'); if (p2) p2.scrollTop = top; UI.el.scrollTop = top2;
    const b = UI.el.querySelector(sel); if (b) b.focus({ preventScroll: true });
  },
};

Object.assign(UI.acts, {
  gtab(k) { HR.Catalog.tab = k; HR.Catalog.redraw(`[data-act="gtab"][data-arg="${k}"]`); },
  gfav(c) { HR.Catalog.toggle(c); HR.Catalog.redraw(`[data-act="gfav"][data-arg="${c}"]`); },
});
