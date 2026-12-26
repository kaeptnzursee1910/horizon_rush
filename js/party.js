// Horizon Rush – Party-Modus: Party eröffnen, Lobby mit Chat, Rundenablauf, Punkte, Siegerehrung
// Der Gastgeber führt die Party. Alle anderen bekommen seinen Zustand und sehen dieselben Einstellungen.
'use strict';

HR.PARTY_PREFIX = 'horizonparty-v1-';
// Spielerfarben je Grafikstil; Spieler tauschen nur die Nummer der Farbe aus, daher passt beides zusammen
HR.PARTY_COLORS = HR.THEME === 'neon'
  ? [[255, 51, 85], [255, 226, 61], [24, 231, 255], [182, 255, 46], [255, 122, 26], [155, 92, 255], [232, 244, 255], [255, 43, 214]]
  : [[235, 60, 55], [255, 205, 40], [60, 125, 245], [60, 195, 95], [250, 135, 35], [165, 80, 230], [45, 215, 225], [250, 115, 185]];
HR.PARTY_COLOR_NAMES = HR.THEME === 'neon'
  ? ['Rot', 'Gelb', 'Cyan', 'Limette', 'Orange', 'Violett', 'Eisweiß', 'Magenta']
  : ['Rot', 'Gelb', 'Blau', 'Grün', 'Orange', 'Lila', 'Türkis', 'Pink'];

// Spiele melden sich hier an (partyrace.js und games/*.js)
HR.GAMES = {};
HR.GAME_ORDER = ['A1', 'A2', 'A3', 'A5', 'B1', 'B2', 'B3', 'B4', 'B6', 'B7', 'B9', 'B10', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'D1', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8'];
HR.addGame = def => { HR.GAMES[def.code] = def; };

const Party = HR.Party = {
  P: null,          // geteilter Zustand (der Gastgeber schickt ihn an alle)
  chat: [],
  ctl: null,        // laufendes Spiel
  arena: null,      // laufendes 2D-Spiel (zeichnet selbst)
  screen: null,

  active() { return !!this.P; },
  isHost() { return !!this.P && this.P.host; },
  me() { return this.P ? this.P.myId : null; },
  player(id) { return this.P && this.P.players.find(p => p.id === id); },
  color(p) { return HR.PARTY_COLORS[(p && p.color) || 0]; },
  hostName() { const h = this.player(0); return h ? h.name : 'der Gastgeber'; },

  // ---------- Eröffnen und beitreten ----------
  hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); },
  look() { const s = Game.settings; return { hat: s.hat | 0, glasses: s.glasses | 0, deco: s.deco | 0 }; },

  // Verbindungsweg der Mitspieler ermitteln und in der Spielerliste anzeigen
  watchVia() {
    clearInterval(this._viaT);
    this._viaT = setInterval(async () => {
      const P = this.P;
      if (!P || !P.host || P.solo) { clearInterval(this._viaT); return; }
      if (await HR.Net.measureVia(P.players)) this.changed();
    }, 3000);
  },

  create() {
    if (HR.Net.modeProblem()) { UI.error(HR.Net.modeProblem(), () => UI.party()); return; }
    UI.busy('Party wird eröffnet …');
    HR.Net.onMsg = (m, from) => this.msg(m, from);
    HR.Net.onDrop = id => this.drop(id);
    HR.Net.host((err, code) => {
      if (err) { this.reset(); UI.error(err, () => UI.party(), true); return; }
      HR.Audio.init();
      this.P = {
        host: true, myId: 0, code, phase: 'lobby', max: 8, rounds: 5, pick: 'random', picks: HR.GAME_ORDER.slice(), double: true, joker: true, teams: false, preset: 'frei', boost: true, jused: {}, extra: {}, chooser: null, jokers: {}, gen: 0, waiting: [],
        players: [Object.assign({ id: 0, name: Game.settings.name, color: 0, car: Game.settings.car, kh: this.hash(this.key()) }, this.look())],
        scores: {}, round: 0, playlist: [], current: null, ready: [], last: null,
      };
      HR.Net.limit = this.P.max;
      this.chat = [];
      Game.party = this;
      this.sys('Party eröffnet. Code: ' + code);
      this.show();
      this.watchVia();
    }, HR.PARTY_PREFIX);
  },

  // Singleplayer: dieselbe Party, aber nur auf diesem Gerät, die Mitspieler sind Computer
  createSolo() {
    HR.Audio.init();
    this.P = {
      host: true, solo: true, myId: 0, code: '', phase: 'lobby', max: 6, rounds: 5, pick: 'random', picks: HR.GAME_ORDER.slice(), double: true, joker: true, teams: false, preset: 'frei', boost: true, jused: {}, extra: {}, chooser: null, jokers: {}, gen: 0, waiting: [],
      players: [Object.assign({ id: 0, name: Game.settings.name, color: 0, car: Game.settings.car }, this.look())],
      scores: {}, round: 0, playlist: [], current: null, ready: [], last: null,
    };
    this.chat = [];
    this.botPool = HR.makeAI(7, Game.diff);
    this.fillBots();
    Game.party = this;
    this.show();
  },

  // Üben: ein Spiel allein gegen Computergegner, ohne Wertung
  createPractice(code) {
    this.createSolo();
    const P = this.P;
    P.practice = true; P.rounds = 1; P.pick = 'pick'; P.max = 4; this.fillBots();
    this.practiceAgain(code);
  },
  practiceAgain(code) {
    const P = this.P;
    this.stopGame();
    P.phase = 'lobby'; P.round = 0; P.current = code;
    this.start();
    this.choose(code);
  },

  fillBots() {
    const P = this.P, me = P.players[0];
    const colors = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => c !== me.color);
    const [lo, hi] = HR.DIFFS[Game.diff][1];
    P.players = [me].concat(this.botPool.slice(0, P.max - 1).map((a, i) => ({
      id: i + 1, name: a.name, color: colors[i], car: a.car, ai: true, skill: lo + (hi - lo) * (i % 3) / 2, team: (i + 1) % 2,
    })));
    if (me.team == null) me.team = 0;
    for (const p of P.players) if (p.ai) p.team = (p.id % 2 === 0) ? me.team : 1 - me.team;
  },

  // Teams gleich groß machen: Menschen behalten ihre Wahl (soweit möglich), Computer füllen die kleinere Mannschaft
  balanceTeams() {
    const P = this.P; if (!P.teams) return;
    const n = [0, 0], half = Math.ceil(P.players.length / 2);
    for (const p of P.players.filter(q => !q.ai).concat(P.players.filter(q => q.ai))) {
      let t = p.ai || p.team == null ? (n[0] <= n[1] ? 0 : 1) : p.team;
      if (n[t] >= half) t = 1 - t;
      p.team = t; n[t]++;
    }
  },

  // Online-Party: freie Plätze beim Start mit Computergegnern auffüllen (laufen beim Gastgeber)
  addBots() {
    const P = this.P;
    P.players = P.players.filter(p => !p.ai);
    const free = P.max - P.players.length; if (free <= 0) return;
    const used = P.players.map(p => p.color), colors = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => !used.includes(c));
    const taken = P.players.map(p => p.name.toLowerCase());
    const [lo, hi] = HR.DIFFS[Game.diff][1];
    HR.makeAI(HR.AI_NAMES.length, Game.diff).filter(a => !taken.includes(a.name.toLowerCase())).slice(0, free).forEach((a, i) => {
      P.players.push({ id: 100 + i, name: a.name, color: colors[i] == null ? (i + 1) % 8 : colors[i], car: a.car, ai: true, skill: lo + (hi - lo) * (i % 3) / 2 });
    });
    this.sys(P.players.filter(p => p.ai).length + ' Computergegner füllen die freien Plätze auf.');
  },

  // Schlüssel dieses Geräts: daran erkennt der Gastgeber einen Mitspieler wieder, der kurz weg war
  key() {
    let k = null;
    try { k = localStorage.getItem('hr_pkey'); } catch (_) { }
    if (!k) { k = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); try { localStorage.setItem('hr_pkey', k); } catch (_) { } }
    return k;
  },
  // zuletzt besuchte Party (für „Zurück in die Party“ nach einem Neuladen der Seite)
  lastParty() {
    try { const l = JSON.parse(localStorage.getItem('hr_lastparty') || 'null'); return l && Date.now() - l.t < 30 * 60000 ? l.code : null; } catch (_) { return null; }
  },
  setLastParty(code) {
    try { if (code) localStorage.setItem('hr_lastparty', JSON.stringify({ code, t: Date.now() })); else localStorage.removeItem('hr_lastparty'); } catch (_) { }
  },

  // gen: wievielter Gastgeber-Wechsel (die Party ist dann unter „1234-g1“ usw. zu finden)
  netCode(code, gen) { return code + (gen ? '-g' + gen : ''); },
  join(code, again, gen, firstErr) {
    if (HR.Net.modeProblem()) { UI.error(HR.Net.modeProblem(), () => UI.party(code)); return; }
    gen = gen || 0;
    if (!again && !gen) UI.busy('Verbinde mit Party ' + code + ' …');
    HR.Net.onMsg = (m, from) => this.msg(m, from);
    HR.Net.onDrop = id => this.drop(id);
    HR.Net.join(this.netCode(code, gen), (err, id, type) => {
      if (err) {
        if (again) { if (this._re && this._re.code === code) this.retry(err, type, gen); return; }
        if (type === 'peer-unavailable' && gen < 2) { this.join(code, false, gen + 1, firstErr || err); return; }
        this.reset(); UI.error(firstErr || err, () => UI.party(), true); return;
      }
      HR.Audio.init();
      const chat = again ? this.chat : [];
      this._re = null;
      this.P = { host: false, myId: id, code, gen, phase: 'lobby', players: [], max: 8, rounds: 5, pick: 'random', picks: [], scores: {}, jokers: {}, jused: {}, extra: {}, chooser: null, round: 0, ready: [] };
      this.chat = chat; this.screen = null;
      Game.party = this;
      this.setLastParty(code);
      HR.Net.send(Object.assign({ t: 'phello', name: Game.settings.name, car: Game.settings.car, key: this.key() }, this.look()));
    }, HR.PARTY_PREFIX, 1);
  },

  // Gast: Verbindung zum Gastgeber verloren, immer wieder neu versuchen (bis zu 2 Minuten)
  reconnect() {
    const code = this.P && this.P.code;
    const snap = this.P && this.P.players.length ? JSON.parse(JSON.stringify(this.P)) : null;
    this.stopGame();
    HR.Net.close();
    this.P = null; this.screen = null;
    Game.startDemo();
    if (!code) { this.reset(); UI.error('Die Verbindung zur Party ist abgebrochen.', () => UI.main(), true); return; }
    this._re = { code, n: 0, t0: Date.now(), snap, gen: snap ? snap.gen | 0 : 0, gone: 0 };
    HR.NetLog.warn('', 'Verbindung zur Party verloren, verbinde automatisch neu …');
    this.retry();
  },
  // Wer übernimmt, wenn der Gastgeber weg ist: die verbundenen Menschen der Reihe nach
  successorRank(r) {
    if (!r.snap) return -1;
    return r.snap.players.filter(p => !p.ai && p.id !== 0).map(p => p.id).sort((a, b) => a - b).indexOf(r.snap.myId);
  },
  retry(err, type, gen) {
    const r = this._re; if (!r) return;
    // antwortet der Gastgeber nicht mehr? (eigene Netzprobleme zählen nicht)
    if (err && gen === r.gen) r.gone += type === 'peer-unavailable' ? 1 : type === 'timeout' ? 0.5 : 0;
    const rank = this.successorRank(r);
    if (err && rank >= 0 && r.gone >= 1 + 2 * rank) { this.takeOver(r); return; }
    if (Date.now() - r.t0 > 120000) { this._re = null; this.reset(); UI.error('Die Verbindung zur Party ist abgebrochen und kam nicht wieder.' + (err ? ' ' + err : ''), () => UI.party(), true); return; }
    r.n++;
    UI.show(`<div class="panel narrow"><h2>Verbindung verloren</h2>
      <p class="note">Die Verbindung zur Party <b>${r.code}</b> ist abgebrochen. Ich verbinde automatisch neu (Versuch ${r.n}) …</p>
      <p class="note">Bis du zurück bist, spielt ein Computer für dich weiter. Deine Punkte bleiben erhalten.</p>
      <nav class="list"><button data-act="pleave">Party verlassen</button></nav></div>`, () => Party.leave());
    clearTimeout(this._reT);
    this._reT = setTimeout(() => { if (this._re === r) this.join(r.code, true, r.n % 2 ? r.gen : r.gen + 1); }, r.n === 1 ? 800 : 3000);
  },

  // Gastgeber-Wechsel: dieses Gerät führt die Party mit dem letzten bekannten Stand weiter
  takeOver(r) {
    const gen = r.gen + 1;
    UI.busy('Der Gastgeber ist weg. Dieses Gerät übernimmt die Party …');
    HR.Net.onMsg = (m, from) => this.msg(m, from);
    HR.Net.onDrop = id => this.drop(id);
    HR.Net.host(err => {
      if (this._re !== r) { HR.Net.close(); return; }
      if (err) { r.gone = 0; r.gen = gen; this.retry(); return; }   // jemand anderes war schneller: dort beitreten
      this._re = null;
      HR.Net.nextId = 20 * gen;
      const P = this.P = r.snap, S = P.scores;
      const [lo, hi] = HR.DIFFS[Game.diff][1], skill = (lo + hi) / 2;
      const old = P.players.find(p => p.id === 0), me = P.players.find(p => p.id === P.myId);
      P.host = true; P.gen = gen; P.waiting = [];
      if (old) { this.moveId(old, 200 + gen); Object.assign(old, { ai: true, away: true, skill }); }
      this.moveId(me, 0); me.kh = this.hash(this.key()); P.myId = 0; delete me.via; delete me.ping;
      for (const p of P.players) if (p !== me && !p.ai) Object.assign(p, { ai: true, away: true, skill });
      if (P.phase === 'lobby') P.players = P.players.filter(p => !p.ai);
      if (P.phase === 'play') P.phase = 'intro';   // die laufende Runde beginnt neu
      // Bereit sind vorerst nur echte Computergegner; wer nicht zurückkommt, wird nach 12 s übergangen
      P.ready = P.players.filter(p => p.ai && !p.away).map(p => p.id);
      setTimeout(() => { if (this.P !== P || P.phase !== 'intro') return; for (const p of P.players) if (p.away && !P.ready.includes(p.id)) P.ready.push(p.id); this.changed(); this.checkReady(); }, 12000);
      HR.Net.limit = P.max;
      Game.party = this; this.screen = null;
      this.sys(me.name + ' ist jetzt Gastgeber.' + (P.phase === 'intro' ? ' Die Runde beginnt neu.' : ''));
      Game.startDemo();
      this.show();
      this.watchVia();
    }, HR.PARTY_PREFIX, this.netCode(r.code, gen));
  },

  // Punkte, Joker und Verlauf eines Spielers auf eine neue Nummer übertragen
  moveId(p, nid) {
    const P = this.P, old = p.id;
    if (old === nid) return;
    if (P.scores[old] != null) { P.scores[nid] = P.scores[old]; delete P.scores[old]; }
    for (const m of [P.jokers, P.jused, P.extra]) if (m && m[old] != null) { m[nid] = m[old]; delete m[old]; }
    if (P.chooser === old) P.chooser = nid;
    if (P.last && P.last.rows) for (const r of P.last.rows) if (r.id === old) r.id = nid;
    for (const h of P.hist || []) for (const r of h.rows) if (r.id === old) r.id = nid;
    P.ready = P.ready.filter(x => x !== old && x !== nid);
    p.id = nid;
  },

  // alles zurücksetzen und die normalen Online-Rennen wieder anmelden
  reset() {
    clearInterval(this._viaT);
    clearTimeout(this._reT); this._re = null;
    this.stopGame();
    HR.Net.close();
    this.P = null; this.chat = []; this.screen = null;
    Game.party = null;
    HR.Net.onMsg = (m, from) => Game.netMsg(m, from);
    HR.Net.onDrop = id => Game.netDrop(id);
  },

  leave() {
    this.setLastParty(null);
    this._bye = true; setTimeout(() => { this._bye = false; }, 1000);
    const P = this.P;
    // Verlässt der Gastgeber die Lobby oder die Siegerehrung, ist die Party zu Ende; mittendrin übernimmt ein anderer
    if (P && P.host && !P.solo && (P.phase === 'lobby' || P.phase === 'final') && HR.Net.conns.size) {
      HR.Net.broadcast({ t: 'pend' });
      this.stopGame(); UI.busy('Party wird beendet …');
      setTimeout(() => { this.reset(); Game.quitToMenu(); }, 300);
      return;
    }
    this.reset();
    Game.quitToMenu();
  },

  // ---------- Nachrichten ----------
  broadcastState() {
    if (!this.isHost()) return;
    const P = this.P;
    HR.Net.broadcast({ t: 'pstate', s: {
      code: P.code, phase: P.phase, max: P.max, rounds: P.rounds, pick: P.pick, picks: P.picks, players: P.players,
      scores: P.scores, round: P.round, playlist: P.playlist, current: P.current, ready: P.ready, last: P.last,
      double: P.double, hist: P.hist, pid: P.pid,
      joker: P.joker, jokers: P.jokers, teams: P.teams, gen: P.gen,
      preset: P.preset, boost: P.boost, jused: P.jused, extra: P.extra, chooser: P.chooser,
    } });
  },

  changed() { this.broadcastState(); this.refresh(); },

  msg(m, from) {
    const P = this.P;
    if (!P) return;
    if (m.t === 'chat') { this.onChat(m, from); return; }
    if (P.host) {
      if (m.t === 'phello') {
        if (this.comeBack(m, from)) return;
        if (P.phase !== 'lobby') { this.lateJoin(m, from); return; }
        if (P.players.length >= P.max) { HR.Net.sendTo(from, { t: 'pfull', max: P.max }); return; }
        const used = P.players.map(p => p.color);
        const color = [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.includes(c));
        const name = this.uniqueName(String(m.name || 'Gast').trim().slice(0, 16) || 'Gast');
        P.players.push(this.newPlayer(m, from, name, color == null ? from % 8 : color));
        this.balanceTeams();
        HR.Net.sendTo(from, { t: 'chatlog', list: this.chat.slice(-40) });
        HR.Audio.play('blip');
        this.sys(name + ' ist beigetreten.');
        this.changed();
      } else if (m.t === 'pcolor') { this.cycleColor(from); }
      else if (m.t === 'pready') { this.setReady(from); }
      else if (m.t === 'pjoker') { this.setJoker(from); }
      else if (m.t === 'pchoose') { if (from === this.P.chooser) this.choose(String(m.code), from); }
      else if (m.t === 'pteam') { this.cycleTeam(from); }
      else if (m.t === 'plook') { this.setLook(from, m); }
      else if (m.t === 'emote') { if (this.player(from)) this.showEmote(from, m.i); }
      else if (this.ctl && this.ctl.msg) this.ctl.msg(m, from);
    } else {
      if (m.t === 'pstate') { this.applyState(m.s); }
      else if (m.t === 'chatlog') { this.chat = m.list || []; this.renderChat(); }
      else if (m.t === 'pgo') { this.startGame(m); }
      else if (m.t === 'pfull') { this.reset(); UI.error('Die Party ist schon voll (' + m.max + ' Spieler).', () => UI.party()); }
      else if (m.t === 'emote') { this.showEmote(m.id, m.i, true); }
      else if (m.t === 'pend') { this._bye = true; setTimeout(() => { this._bye = false; }, 1500); this.setLastParty(null); this.reset(); Game.startDemo(); UI.error('Der Gastgeber hat die Party beendet.', () => UI.main(), true); }
      else if (m.t === 'pwait') {
        UI.show(`<div class="panel narrow"><h2>${m.late ? 'Gleich geht’s los' : 'Wieder verbunden'}</h2><p class="note">${m.late ? 'Du kommst in die laufende Party. Sobald diese Runde vorbei ist, spielst du mit.' : 'Die laufende Runde spielt noch ein Computer für dich zu Ende. Ab der nächsten Runde bist du wieder selbst dabei.'}</p>
          <nav class="list"><button data-act="pleave">Party verlassen</button></nav></div>`, () => Party.leave());
      }
      else if (m.t === 'pbusy') { this.reset(); UI.error('Die Party läuft gerade. Neue Mitspieler können nur in der Lobby beitreten.', () => UI.party()); }
      else if (this.ctl && this.ctl.msg) this.ctl.msg(m, from);
    }
  },

  uniqueName(name) {
    let n = name, k = 2;
    while (this.P.players.some(p => p.name === n)) n = name.slice(0, 13) + ' ' + k++;
    return n;
  },

  applyState(s) {
    const P = this.P, oldPhase = P.phase, oldRound = P.round;
    Object.assign(P, s);
    if (!P.players.some(p => p.id === P.myId)) return;
    if (P.phase !== oldPhase || P.round !== oldRound || !this.screen) {
      if (P.phase !== 'play') this.stopGame();
      this.show();
    } else this.refresh();
  },

  drop(id) {
    const P = this.P;
    if (!P) return;
    if (P.host) {
      P.waiting = (P.waiting || []).filter(q => q.id !== id);
      for (const q of P.players) if (q.back === id) delete q.back;   // war gerade dabei, zurückzukommen
      const p = this.player(id);
      if (p && !p.ai && P.phase !== 'lobby') {
        // mitten in der Party: Platz und Punkte bleiben, ein Computer spielt weiter, bis der Mitspieler zurück ist
        const [lo, hi] = HR.DIFFS[Game.diff][1];
        p.ai = true; p.away = true; p.skill = (lo + hi) / 2;
        if (!P.ready.includes(id)) P.ready.push(id);
        this.sys(p.name + ' hat die Verbindung verloren. Ein Computer spielt weiter, bis ' + p.name + ' zurück ist.');
        if (this.ctl && this.ctl.takeover) this.ctl.takeover(id, p);
        else if (this.ctl && this.ctl.drop) this.ctl.drop(id);
        this.changed();
        if (P.phase === 'intro') this.checkReady();
        return;
      }
      P.players = P.players.filter(x => x.id !== id);
      P.ready = P.ready.filter(x => x !== id);
      if (p) this.sys(p.name + ' hat die Party verlassen.');
      if (this.ctl && this.ctl.drop) this.ctl.drop(id);
      this.changed();
      if (P.phase === 'intro') this.checkReady();
    } else if (this._bye) {
      this.reset();
    } else this.reconnect();
  },

  // Gastgeber: meldet sich ein Mitspieler zurück, der die Verbindung verloren hatte (gleicher Geräteschlüssel)?
  comeBack(m, from) {
    const P = this.P, key = m.key ? this.hash(String(m.key)) : '';
    if (!key) return false;
    if (P.phase === 'lobby') {   // in der Lobby: hängende alte Verbindung desselben Geräts entfernen, dann normal beitreten
      const old = P.players.find(q => q.kh === key && q.id !== from && !q.ai);
      if (old) { const c = HR.Net.conns.get(old.id); HR.Net.drop(old.id, 'Gerät hat sich neu verbunden'); if (c) try { c.close(); } catch (_) { } }
      return false;
    }
    const p = P.players.find(q => q.kh === key && q.id !== from);
    if (!p) return false;
    // alte Verbindung hängt noch (der Gastgeber hat den Abbruch noch nicht bemerkt): jetzt schließen
    if (!p.away) { const c = HR.Net.conns.get(p.id); HR.Net.drop(p.id, 'Gerät hat sich neu verbunden'); if (c) try { c.close(); } catch (_) { } }
    if (!p.away) return false;
    HR.Net.sendTo(from, { t: 'chatlog', list: this.chat.slice(-40) });
    if (P.phase === 'play') { p.back = from; HR.Net.sendTo(from, { t: 'pwait' }); this.sys(p.name + ' ist wieder verbunden und spielt ab der nächsten Runde selbst.'); }
    else this.rekey(p, from);
    return true;
  },

  // Spieler unter seiner neuen Verbindungsnummer weiterführen, Punkte mitnehmen
  rekey(p, nid) {
    this.moveId(p, nid);
    delete p.back; delete p.away; p.ai = false; delete p.skill;
    this.sys(p.name + ' ist wieder dabei.');
    this.changed();
  },
  rekeyAll() { for (const p of this.P.players.slice()) if (p.back != null) this.rekey(p, p.back); },

  newPlayer(m, from, name, color) {
    return { id: from, name, color, car: U.clamp(m.car | 0, 0, 3), kh: m.key ? this.hash(String(m.key)) : null,
      hat: U.clamp(m.hat | 0, 0, HR.Extras.HATS.length - 1), glasses: U.clamp(m.glasses | 0, 0, HR.Extras.GLASSES.length - 1), deco: U.clamp(m.deco | 0, 0, HR.Extras.DECOS.length - 1) };
  },

  // Später einsteigen: neue Mitspieler übernehmen den Platz (und die Punkte) eines Computergegners
  lateJoin(m, from) {
    const P = this.P;
    const bots = P.players.filter(p => p.ai && !p.away).length, waiting = P.waiting || (P.waiting = []);
    if (waiting.length >= bots + (P.max - P.players.length)) { HR.Net.sendTo(from, { t: 'pfull', max: P.max }); return; }
    const np = this.newPlayer(m, from, this.uniqueName(String(m.name || 'Gast').trim().slice(0, 16) || 'Gast'), 0);
    HR.Net.sendTo(from, { t: 'chatlog', list: this.chat.slice(-40) });
    if (P.phase === 'play' || P.phase === 'final') {
      waiting.push(np);
      HR.Net.sendTo(from, { t: 'pwait', late: true });
      this.sys(np.name + ' steigt gleich ein.');
    } else this.admit(np);
  },
  admit(np) {
    const P = this.P;
    const bot = P.players.filter(p => p.ai && !p.away).sort((a, b) => (P.scores[a.id] || 0) - (P.scores[b.id] || 0))[0];
    if (bot) {
      np.color = bot.color; np.team = bot.team;
      const i = P.players.indexOf(bot);
      this.moveId(bot, np.id);
      P.players[i] = np;
      this.sys(np.name + ' ist eingestiegen und übernimmt den Platz von ' + bot.name + '.');
    } else {
      const used = P.players.map(p => p.color);
      np.color = [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.includes(c)) || 0;
      if (P.teams) np.team = P.players.filter(p => p.team === 0).length <= P.players.filter(p => p.team === 1).length ? 0 : 1;
      P.players.push(np); P.scores[np.id] = 0;
      this.sys(np.name + ' ist eingestiegen.');
    }
    HR.Audio.play('blip');
    this.changed();
  },
  admitWaiting() { const w = this.P.waiting || []; this.P.waiting = []; for (const np of w) if (HR.Net.conns.has(np.id)) this.admit(np); },

  // ---------- Joker, Teams, Figur, Emotes ----------
  // ein Joker pro Spieler, mit Aufholhilfe bekommt der Letzte einen zweiten
  canJoker(id) {
    const P = this.P;
    return !!P.joker && !P.practice && P.rounds > 1 && !this.bonusRound() && P.jokers[id] !== P.round &&
      ((P.jused || {})[id] || 0) < 1 + ((P.extra || {})[id] ? 1 : 0);
  },
  playJoker(id) { const P = this.P; P.jokers[id] = P.round; (P.jused || (P.jused = {}))[id] = (P.jused[id] || 0) + 1; },
  useJoker() { if (this.P.host) this.setJoker(0); else HR.Net.send({ t: 'pjoker' }); },
  setJoker(id) {
    const P = this.P, p = this.player(id);
    if (!p || P.phase !== 'intro' || !this.canJoker(id)) return;
    this.playJoker(id);
    this.sys('🃏 ' + p.name + ' setzt den Joker: doppelte Punkte in dieser Runde.');
    this.changed();
    if (id === P.myId) this.show();
  },
  cycleTeam(id) {
    const P = this.P, p = this.player(id); if (!p || !P.teams || P.phase !== 'lobby') return;
    p.team = p.team ? 0 : 1;
    if (P.solo) for (const q of P.players) if (q.ai) q.team = (q.id % 2 === 0) ? p.team : 1 - p.team;
    this.changed();
  },
  myTeam() { if (this.P.host) this.cycleTeam(0); else HR.Net.send({ t: 'pteam' }); },
  setLook(id, look) {
    const p = this.player(id); if (!p) return;
    p.hat = U.clamp(look.hat | 0, 0, HR.Extras.HATS.length - 1); p.glasses = U.clamp(look.glasses | 0, 0, HR.Extras.GLASSES.length - 1);
    p.deco = U.clamp(look.deco | 0, 0, HR.Extras.DECOS.length - 1);
    this.changed();
  },
  sendEmote(i) {
    const P = this.P; if (!P || P.solo || performance.now() - (this._em || 0) < 700) return;
    this._em = performance.now();
    if (P.host) this.showEmote(0, i); else HR.Net.send({ t: 'emote', i });
  },
  showEmote(id, i, fromHost) {
    const P = this.P; i = U.clamp(i | 0, 0, HR.Extras.EMOTES.length - 1);
    if (P.host && !fromHost) HR.Net.broadcast({ t: 'emote', id, i });
    HR.Extras.active[id] = { e: i, t: performance.now() };
    const p = this.player(id);
    if (p && this.ctl && !this.arena) UI.toast(p.name + ' ' + HR.Extras.EMOTES[i]);
    if (P.phase !== 'play') { PUI.players(); clearTimeout(this._emT); this._emT = setTimeout(() => { if (this.P && this.P.phase !== 'play') PUI.players(); }, 2600); }
  },
  // Namensschild über einem Auto im Rennen
  tagName(c) {
    const P = this.P; if (!P || !this.ctl) return c.name;
    const p = this.player(+String(c.id).slice(1)); if (!p) return c.name;
    return (HR.Extras.patterns() ? HR.Extras.symbol(this.color(p)) + ' ' : '') + (P.teams ? HR.Extras.TEAMS[p.team | 0] + ' · ' : '') + c.name + ' ' + HR.Extras.emoteOf(p.id);
  },
  // Teamwertung; ungleich große Teams werden auf die Größe des größeren hochgerechnet
  teamScores() {
    const P = this.P, m = [0, 1].map(t => P.players.filter(p => (p.team | 0) === t)), big = Math.max(m[0].length, m[1].length);
    return m.map((list, t) => ({ team: t, n: list.length, pts: list.length ? Math.round(list.reduce((s, p) => s + (P.scores[p.id] || 0), 0) * big / list.length) : 0, names: list.map(p => p.name) }));
  },

  // ---------- Chat ----------
  sendChat(text) {
    text = String(text || '').trim().slice(0, 200);
    if (!text || !this.P) return;
    if (this.P.host) this.onChat({ text }, 0);
    else HR.Net.send({ t: 'chat', text });
  },

  onChat(m, from) {
    const P = this.P;
    if (P.host) {
      const p = this.player(from); if (!p) return;
      const e = { id: from, name: p.name, color: p.color, text: String(m.text || '').slice(0, 200) };
      this.addChat(e);
      HR.Net.broadcast({ t: 'chat', e });
    } else if (m.e) this.addChat(m.e);
  },

  sys(text) {
    const e = { sys: true, text };
    this.addChat(e);
    if (this.isHost()) HR.Net.broadcast({ t: 'chat', e });
  },

  addChat(e) {
    if (e.sys && this.P && !this.P.solo) HR.NetLog.info('', 'Party: ' + e.text);
    this.chat.push(e);
    if (this.chat.length > 80) this.chat.shift();
    if (!e.sys && e.id !== this.me()) HR.Audio.play('blip');
    this.renderChat();
    // während eines Spiels erscheint die Nachricht kurz unten
    if ((this.ctl || (this.P && this.P.phase === 'play')) && !e.sys) UI.toast(e.name + ': ' + e.text);
  },

  // ---------- Einstellungen (nur Gastgeber) ----------
  set(key, val) {
    const P = this.P; if (!P || !P.host || P.phase !== 'lobby') return;
    if (P.solo && (key === 'max' || key === 'diff')) {
      if (key === 'max') P.max = U.clamp(P.max + val, 2, 8);
      else { Game.diff = U.clamp(Game.diff + val, 0, 2); Game.save(); }
      this.fillBots(); this.refresh(); return;
    }
    if (key === 'max') P.max = U.clamp(P.max + val, Math.max(2, P.players.length), 8);
    if (key === 'rounds') P.rounds = U.clamp(P.rounds + val, 1, 20);
    if (key === 'pick') P.pick = val;
    if (key === 'double') P.double = !!val;
    if (key === 'joker') P.joker = !!val;
    if (key === 'boost') P.boost = !!val;
    if (key === 'preset') {
      const pr = HR.Catalog.preset(val);
      P.preset = pr.k;
      if (pr.rounds) P.rounds = pr.rounds;
      if (pr.k !== 'frei') P.pick = 'random';
      HR.Catalog.tab = pr.cat || 'all';
    }
    if (key === 'teams') { P.teams = !!val; if (P.teams && !P.solo) this.balanceTeams(); }
    if (key === 'toggle') { P.picks = P.picks.includes(val) ? P.picks.filter(c => c !== val) : HR.GAME_ORDER.filter(c => c === val || P.picks.includes(c)); }
    if (key === 'all') P.picks = val ? HR.GAME_ORDER.slice() : [];
    HR.Net.limit = P.max;
    this.changed();
  },

  cycleColor(id) {
    const P = this.P, p = this.player(id); if (!p || P.phase !== 'lobby') return;
    if (P.solo) { p.color = (p.color + 1) % 8; this.fillBots(); this.refresh(); return; }
    const used = P.players.filter(x => x !== p).map(x => x.color);
    for (let k = 1; k <= 8; k++) { const c = (p.color + k) % 8; if (!used.includes(c)) { p.color = c; break; } }
    this.changed();
  },

  myColor() { if (this.P.host) this.cycleColor(0); else HR.Net.send({ t: 'pcolor' }); },

  // ---------- Ablauf ----------
  start() {
    const P = this.P; if (!P.host) return;
    // Zufällig: Spielliste mit jedem Spiel einmal in zufälliger Reihenfolge, dann von vorn, ohne direkte Wiederholung.
    // Auswählen: der Gastgeber wählt vor jeder Runde, die Liste füllt sich dabei.
    const list = [];
    while (P.pick === 'random' && list.length < P.rounds) {
      let bag = U.shuffle(HR.Catalog.pool(P.preset));
      if (bag.length > 1 && list.length && bag[0] === list[list.length - 1]) bag.push(bag.shift());
      list.push(...bag);
    }
    P.playlist = list.slice(0, P.rounds);
    if (!P.solo) { this.addBots(); this.balanceTeams(); }
    P.jokers = {}; P.jused = {}; P.extra = {}; P.chooser = null; P.waiting = [];
    P.scores = {}; for (const p of P.players) P.scores[p.id] = 0;
    P.round = 0; P.last = null; P.hist = []; P.pid = (P.code || 'solo') + '-' + Date.now().toString(36);
    this.sys('Die Party beginnt: ' + P.rounds + (P.rounds === 1 ? ' Runde.' : ' Runden.'));
    this.nextRound();
  },

  nextRound() {
    const P = this.P;
    if (P.round >= P.rounds) { P.phase = 'final'; this.changed(); this.show(); return; }
    P.round += 1;
    P.ready = P.players.filter(p => p.ai).map(p => p.id);   // Computergegner sind immer bereit
    // Computergegner setzen ihren Joker irgendwann
    P.chooser = this.catchUp();
    for (const p of P.players) if (p.ai && !p.away && this.canJoker(p.id) && Math.random() < 0.7 / Math.max(1, P.rounds - P.round)) this.playJoker(p.id);
    if (P.pick === 'pick' || P.chooser != null) { P.current = null; P.phase = 'choose'; }
    else { P.current = P.playlist[P.round - 1]; P.phase = 'intro'; }
    // ein Computergegner, der wählen darf, greift einfach zu
    const c = P.chooser != null && this.player(P.chooser);
    if (c && c.ai) { this.broadcastState(); const pool = HR.Catalog.pool(P.preset); this.choose(pool[Math.floor(Math.random() * pool.length)], c.id); return; }
    this.broadcastState();
    this.show();
  },

  // Aufholhilfe ab der zweiten Hälfte: der Letzte bekommt einen zweiten Joker. Beim Modus „Auswählen“
  // (oder ohne Joker) darf er außerdem das nächste Spiel bestimmen. Gibt die Nummer des Wählenden zurück.
  catchUp() {
    const P = this.P;
    if (!P.boost || P.practice || P.rounds < 3 || P.round <= Math.ceil(P.rounds / 2)) return null;
    const scores = P.players.map(p => P.scores[p.id] || 0), low = Math.min(...scores);
    if (low === Math.max(...scores)) return null;
    const last = P.players.filter(p => (P.scores[p.id] || 0) === low);
    const p = last[Math.floor(Math.random() * last.length)];
    // der zweite Joker geht nur einmal pro Party weg
    if (P.joker && !Object.keys(P.extra || (P.extra = {})).length) { P.extra[p.id] = 1; this.sys('🚀 Aufholhilfe: ' + p.name + ' bekommt einen zweiten Joker.'); }
    if (P.pick !== 'pick' && P.joker) return null;
    this.sys('🚀 Aufholhilfe: ' + p.name + ' wählt das nächste Spiel.');
    return p.id;
  },
  // wer darf in diesem Moment wählen?
  mayChoose(id) {
    const P = this.P;
    if (P.chooser == null) return P.host && id === P.myId;
    if (id === P.chooser) return true;
    const c = this.player(P.chooser);
    return P.host && id === P.myId && (!c || c.away);   // Wählender weg: der Gastgeber springt ein
  },

  // Gastgeber wählt das Minispiel der nächsten Runde
  choose(code, from) {
    const P = this.P;
    if (P.phase !== 'choose' || !HR.GAMES[code]) return;
    if (!P.host) { if (this.mayChoose(P.myId)) HR.Net.send({ t: 'pchoose', code }); return; }
    const by = from != null ? from : P.myId;
    if (from == null && !this.mayChoose(by)) return;
    P.current = code;
    P.playlist = P.playlist.slice(0, P.round - 1).concat([code]);
    P.phase = 'intro';
    const who = this.player(by);
    this.sys((who ? who.name : Party.hostName()) + ' hat ' + HR.GAMES[code].name + ' gewählt.');
    this.broadcastState();
    this.show();
  },

  ready() {
    if (!this.P || this.P.phase !== 'intro') return;
    if (this.P.solo) { this.P.ready = this.P.players.map(p => p.id); this.checkReady(); return; }
    if (this.P.host) this.setReady(0); else HR.Net.send({ t: 'pready' });
    const b = UI.el.querySelector('[data-act="pready"]'); if (b) { b.disabled = true; b.textContent = 'Warte auf die anderen …'; }
  },

  setReady(id) {
    const P = this.P; if (P.phase !== 'intro' || P.ready.includes(id) || !this.player(id)) return;
    P.ready.push(id);
    HR.Audio.play('blip');
    this.changed();
    this.checkReady();
  },

  checkReady() {
    const P = this.P;
    if (P.phase !== 'intro' || !P.players.length) return;
    if (P.players.every(p => P.ready.includes(p.id))) setTimeout(() => this.go(), 400);
  },

  go() {
    const P = this.P; if (!P.host || P.phase !== 'intro') return;
    const def = HR.GAMES[P.current];
    const seed = Math.floor(Math.random() * 2 ** 31);
    const players = P.players.map(p => ({ id: p.id, name: p.name, color: p.color, car: p.car, ai: p.ai, skill: p.skill, hat: p.hat, glasses: p.glasses, deco: p.deco, team: P.teams ? p.team | 0 : null }));
    const setup = def.setup ? def.setup(players, seed) : null;
    P.phase = 'play';
    this.broadcastState();
    const m = { t: 'pgo', code: P.current, seed, players, setup };
    HR.Net.broadcast(m);
    this.startGame(m);
  },

  // Wechsel des Spielabschnitts ins Verbindungslog schreiben (Zusammenhang für spätere Probleme)
  logPhase() {
    const P = this.P; if (!P || P.solo) return;
    const k = P.phase + ':' + P.round + ':' + P.current;
    if (k === this._logKey) return;
    this._logKey = k;
    HR.NetLog.info('', 'Abschnitt: ' + HR.NetLog.ctx() + ' · ' + P.players.length + ' Spieler (' + P.players.filter(p => p.ai).length + ' Computer).');
  },

  startGame(m) {
    this.stopGame();
    HR.Replay.drop();
    this.logPhase();
    const def = HR.GAMES[m.code];
    UI.hide();
    this.screen = 'play';
    HR.Audio.init();
    const ctx = { party: this, code: m.code, seed: m.seed, players: m.players, setup: m.setup, host: this.P.host, me: this.P.myId };
    this.ctl = def.create(ctx);
    this.ctl.onEnd = ranking => this.roundEnd(ranking);
    this.ctl.start();
    Game.requestWakeLock();
  },

  stopGame() {
    HR.Replay.raceFinish();
    if (this.ctl) { try { this.ctl.stop(); } catch (e) { console.warn(e); } }
    this.ctl = null; this.arena = null;
    HR.Input.actKeys = false;
    HR.Audio.stopEngines();
  },

  // ranking: [{id, s, txt}] beste zuerst; gleiches s = gleicher Platz
  roundEnd(ranking) {
    const P = this.P; if (!P || !P.host || P.phase !== 'play') return;
    const rows = ranking.filter(r => this.player(r.id));
    const x2 = this.bonusRound();
    let place = 0;
    rows.forEach((r, i) => {
      if (i === 0 || r.s !== rows[i - 1].s) place = i;
      r.place = place + 1;
      r.joker = !!P.jokers && P.jokers[r.id] === P.round;
      r.pts = (HR.POINTS[place] || 0) * (x2 || r.joker ? 2 : 1);
      P.scores[r.id] = (P.scores[r.id] || 0) + r.pts;
    });
    // Geistertipps: richtig auf den Sieger getippt gibt einen Punkt
    const tips = (this.ctl && this.ctl.tips) || {}, winners = rows.filter(r => r.place === 1).map(r => r.id);
    for (const r of rows) if (!P.practice && tips[r.id] != null && winners.includes(tips[r.id])) { r.tip = 1; r.pts += 1; P.scores[r.id] += 1; }
    P.last = { code: P.current, rows, x2 };
    (P.hist || (P.hist = [])).push({ code: P.current, x2, rows: rows.map(r => ({ id: r.id, place: r.place, pts: r.pts })) });
    P.phase = 'round';
    this.stopGame();
    this.rekeyAll();
    this.admitWaiting();
    Game.startDemo();
    this.broadcastState();
    this.show();
  },

  // letzte Runde zählt doppelt (Einstellung „Bonusrunde“, ab 2 Runden)
  bonusRound() { const P = this.P; return !!P && !!P.double && P.rounds > 1 && P.round === P.rounds; },

  // Spiel unterbrechen und zurück in die Lobby (nur Gastgeber)
  toLobby() {
    const P = this.P; if (!P.host) return;
    this.stopGame();
    if (!P.solo) this.rekeyAll();
    if (P.practice) { this.reset(); Game.startDemo(); UI.practice(); return; }
    P.phase = 'lobby'; P.round = 0; P.ready = []; P.current = null; P.jokers = {}; P.jused = {}; P.extra = {}; P.chooser = null;
    if (!P.solo) { P.players = P.players.filter(p => !p.ai); this.admitWaiting(); }
    this.broadcastState();
    Game.startDemo();
    this.show();
  },

  // ---------- Spielverlauf während eines Rennens ----------
  standings() {
    const P = this.P;
    return P.players.slice().sort((a, b) => (P.scores[b.id] || 0) - (P.scores[a.id] || 0) || a.id - b.id);
  },

  // ---------- Bildschirme ----------
  show() {
    const P = this.P; if (!P) return;
    this.logPhase();
    if (P.phase === 'play') { if (!this.ctl) this.screen = null; return; }
    if (!Game.race || !Game.race.demo) Game.startDemo();
    // Vorschau: in der Spielerklärung läuft im Hintergrund nur das kommende Spiel
    HR.Showcase.focus(P.phase === 'intro' ? P.current : null);
    this.screen = P.phase + ':' + P.round;
    PUI[P.phase]();
  },

  refresh() {
    const P = this.P; if (!P || !this.screen || P.phase === 'play') return;
    if (PUI.refresh[P.phase]) PUI.refresh[P.phase]();
  },

  renderChat() {
    const log = document.getElementById('pchatlog'); if (!log) return;
    log.innerHTML = this.chat.map(e => e.sys ? `<p class="sys">${UI.esc(e.text)}</p>`
      : `<p><b style="color:${U.rgb(HR.PARTY_COLORS[e.color || 0])}">${UI.esc(e.name)}:</b> ${UI.esc(e.text)}</p>`).join('');
    log.scrollTop = log.scrollHeight;
  },
};

// ======================================================================
// Party-Bildschirme
// ======================================================================
const PUI = HR.PUI = {
  dot(p) { return HR.THEME === 'neon' ? `<span class="pdot">${HR.ST.tokenSVG(Party.color(p), 22)}</span>` : `<span class="pdot" style="background:${U.rgb(Party.color(p))}">${HR.Extras.patterns() ? HR.Extras.symbol(Party.color(p)) : ''}</span>`; },

  chatBox() {
    return `<section class="pchat"><h3>Chat</h3><div id="pchatlog" class="chatlog" aria-live="polite"></div>
      <form id="pchatform" class="chatform" autocomplete="off"><input id="pchatin" maxlength="200" placeholder="Nachricht schreiben …" enterkeyhint="send"><button type="submit">Senden</button></form></section>`;
  },

  bindChat() {
    const f = document.getElementById('pchatform'); if (!f) return;
    f.addEventListener('submit', e => {
      e.preventDefault();
      const i = document.getElementById('pchatin');
      Party.sendChat(i.value); i.value = '';
    });
    Party.renderChat();
  },

  frame(title, sub, body) {
    const P = Party.P;
    UI.show(`<div class="panel wide party">
      <header><button class="backbtn" data-act="pleave">‹ ${P.solo ? 'Beenden' : 'Verlassen'}</button><div class="ptitle"><h2>${title}</h2>${sub ? `<span>${sub}</span>` : ''}</div>
        ${P.solo ? '' : `<span class="codepill">Code <b>${P.code}</b></span>`}</header>
      <div class="pgrid"><div class="pmain">${body}</div><div class="pside"><section><h3>Spieler <span id="pcount"></span></h3><ul class="players" id="pplayers"></ul>${P.solo ? '' : '<p class="note netlink"><button class="link" data-act="netlog" data-arg="party">Verbindungslog</button></p>'}</section>${P.solo ? '' : this.chatBox()}</div></div>
    </div>`, null);
    this.bindChat();
    this.players();
  },

  players() {
    const P = Party.P, ul = document.getElementById('pplayers'); if (!ul) return;
    const phase = P.phase;
    ul.innerHTML = P.players.map(p => {
      let right = p.away ? (p.back != null ? '<small class="wait">kommt zurück</small>' : '<small class="wait">getrennt · Computer spielt</small>') : p.ai ? '<small>Computer</small>' : p.id === 0 && !P.solo ? '<small>Gastgeber</small>' : phase === 'lobby' ? UI.viaTag(p) : '';
      if (phase === 'intro' && !p.away) right = P.ready.includes(p.id) ? '<small class="ok">✓ bereit</small>' : '<small class="wait">liest …</small>';
      if ((phase === 'round' || phase === 'final') && !P.practice) right = `<small>${P.scores[p.id] || 0} Pkt.</small>`;
      const me = p.id === P.myId;
      const dot = !(me && phase === 'lobby') ? this.dot(p) : HR.THEME === 'neon'
        ? `<button class="pdot btn" data-act="pcolor" title="Farbe und Symbol wechseln" aria-label="Farbe und Symbol wechseln">${HR.ST.tokenSVG(Party.color(p), 26)}</button>`
        : `<button class="pdot btn" data-act="pcolor" title="Farbe wechseln" aria-label="Farbe wechseln" style="background:${U.rgb(Party.color(p))}">${HR.Extras.patterns() ? HR.Extras.symbol(Party.color(p)) : ''}</button>`;
      const team = !P.teams ? '' : me && phase === 'lobby' ? `<button class="team t${p.team | 0}" data-act="pteam" title="Team wechseln">Team ${HR.Extras.TEAMS[p.team | 0]} ⇄</button>` : `<span class="team t${p.team | 0}">${HR.Extras.TEAMS[p.team | 0]}</span>`;
      return `<li class="${me ? 'me' : ''}">${dot}<b>${UI.esc(p.name)} ${HR.Extras.emoteOf(p.id)}</b>${team}${right}</li>`;
    }).join('');
    const c = document.getElementById('pcount'); if (c) c.textContent = phase === 'lobby' && !P.solo ? `(${P.players.length}/${P.max})` : `(${P.players.length})`;
    UI.bind(ul);
  },

  // --- Lobby: alle sehen die Einstellungen des Gastgebers ---
  // QR-Codes zum Hotspot und zur Party: Mitspieler am selben Tisch scannen sie mit der Kamera
  qr(text, label) {
    if (typeof window.qrcode !== 'function') return '';
    try {
      if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];   // Umlaute im WLAN-Namen
      const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
      return `<figure class="qr"><div>${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><figcaption>${label}</figcaption></figure>`;
    } catch (_) { return ''; }
  },
  hotspotBox(P) {
    if (HR.Net.getMode() !== 'hotspot') return '';
    const hs = HR.Net.getHotspot();
    if (!hs) return `<p class="note">Verbindung über Hotspot: Trage in den <button class="link" data-act="keyform">Verbindungseinstellungen</button> Name und Passwort deines Hotspots ein, dann reisen sie im Einladungslink mit.</p>`;
    const link = location.origin + location.pathname + '?party=' + P.code + '&via=hotspot';
    return `<div class="hotspot"><h3>Hotspot</h3>
      <p class="note">WLAN <b>${UI.esc(hs.ssid)}</b>${hs.pass ? ` · Passwort <b>${UI.esc(hs.pass)}</b>` : ''}. Mitspieler scannen erst den linken Code (verbindet mit dem Hotspot), dann den rechten (öffnet die Party).</p>
      <div class="qrs">${this.qr(HR.Net.wifiCode(hs), '1. Hotspot')}${this.qr(link, '2. Party')}</div></div>`;
  },

  lobby() {
    this.frame(Party.P.solo ? 'Singleplayer' : 'Party-Lobby', Party.P.solo ? 'Minispiele gegen Computergegner' : '', '<div id="pset"></div>');
    this.settings();
  },

  settings() {
    const P = Party.P, el = document.getElementById('pset'); if (!el) return;
    const host = P.host, dis = host ? '' : 'disabled';
    const focus = document.activeElement && el.contains(document.activeElement) ? [document.activeElement.dataset.act, document.activeElement.dataset.arg] : null;
    const step = (key, label, val) => `<div class="pstep"><span>${label}</span>
      <button class="arrow small" data-act="pset" data-arg="${key}:-1" ${dis} aria-label="${label} weniger">◄</button><b>${val}</b>
      <button class="arrow small" data-act="pset" data-arg="${key}:1" ${dis} aria-label="${label} mehr">►</button></div>`;
    const preset = HR.Catalog.preset(P.preset), pool = HR.Catalog.pool(P.preset);
    const games = pool.map(c => `<button class="gchip auto" disabled>${HR.GAMES[c].name}</button>`).join('');
    const n = pool.length, wasOpen = !!el.querySelector('details.gamelist[open]');
    // Start und Einladen stehen oben, damit sie auch auf kleinen Bildschirmen sofort zu sehen sind
    const startRow = P.solo ? '<nav class="list row startrow"><button class="hot" data-act="pstart">Starten</button></nav>'
      : host ? '<nav class="list row startrow"><button class="hot" data-act="pstart">Party starten</button><button data-act="pinvite">Einladungslink teilen</button></nav>'
      : `<p class="note wait">Nur ${UI.esc(Party.hostName())} kann die Einstellungen ändern. Warte, bis die Party startet …</p>`;
    el.innerHTML = `
      ${startRow}
      <h3>Einstellungen</h3>
      <div class="pstep wrap"><span>Vorlage</span><div class="chips">${HR.Catalog.PRESETS.map(p => `<button class="chip${p.k === preset.k ? ' on' : ''}" data-act="ppreset" data-arg="${p.k}" ${dis}>${p.n}</button>`).join('')}</div></div>
      <p class="note">${preset.d}${preset.k === 'fav' && !HR.Catalog.favs().length ? ' Noch keine markiert, deshalb kommen alle Spiele dran.' : ''}</p>
      ${P.solo ? step('max', 'Gegner', P.max - 1) + step('diff', 'Stärke', HR.DIFFS[Game.diff][0]) : step('max', 'Spieler', P.max)}
      ${step('rounds', 'Runden', P.rounds)}
      <div class="pstep"><span>Minispiele</span><div class="seg">
        <button class="${P.pick === 'random' ? 'on' : ''}" data-act="ppick" data-arg="random" ${dis}>Zufällig</button>
        <button class="${P.pick === 'pick' ? 'on' : ''}" data-act="ppick" data-arg="pick" ${dis}>Auswählen</button></div></div>
      <div class="pstep"><span>Bonusrunde</span><div class="seg">
        <button class="${P.double ? '' : 'on'}" data-act="pdouble" data-arg="0" ${dis}>Aus</button>
        <button class="${P.double ? 'on' : ''}" data-act="pdouble" data-arg="1" ${dis}>Letzte doppelt</button></div></div>
      ${['joker', 'teams'].map(k => `<div class="pstep"><span>${k === 'joker' ? 'Joker' : 'Teams'}</span><div class="seg">
        <button class="${P[k] ? '' : 'on'}" data-act="pflag" data-arg="${k}:0" ${dis}>Aus</button>
        <button class="${P[k] ? 'on' : ''}" data-act="pflag" data-arg="${k}:1" ${dis}>${k === 'joker' ? 'Einer pro Spieler' : 'Zwei Teams'}</button></div></div>`).join('')}
      <div class="pstep"><span>Aufholhilfe</span><div class="seg">
        <button class="${P.boost ? '' : 'on'}" data-act="pflag" data-arg="boost:0" ${dis}>Aus</button>
        <button class="${P.boost ? 'on' : ''}" data-act="pflag" data-arg="boost:1" ${dis}>An</button></div></div>
      ${P.boost ? '<p class="note">Ab der zweiten Hälfte hilft die Party dem Letzten: ein zweiter Joker, oder er wählt das nächste Spiel.</p>' : ''}
      ${P.teams ? '<p class="note">Die Punkte zählen fürs Team. In der Spielerliste kannst du dein Team wechseln. In den Spielen kann man auch Teamkollegen treffen. Team A hat einen weißen Ring, Team B einen schwarzen.</p>' : ''}
      <p class="note"><button class="link" data-act="look" data-arg="party">Meine Figur: Hut, Brille, Lackierung</button></p>
      <p class="note">${P.pick === 'random' ? `Jede Runde kommt ein zufälliges Spiel aus ${n} Minispielen.` : `Vor jeder Runde wählt ${host ? 'du' : UI.esc(Party.hostName())} das Spiel aus.`}</p>
      <details class="gamelist"${wasOpen ? ' open' : ''}><summary>${n} Minispiele ansehen</summary><div class="games">${games}</div></details>
      ${P.solo ? `<p class="note">Lieber ein normales Rennen? <button class="link" data-act="soloRace">Freies Rennen fahren</button></p>`
      : host ? `<p class="note">Freie Plätze bis ${P.max} Spieler füllen beim Start Computergegner auf (Stärke wie in den Einstellungen).</p>
        <p class="note">Wer den Link öffnet, kommt direkt in die Party. Oder: <b>Multiplayer</b> tippen und den Code <b>${P.code}</b> eingeben.</p>
        ${PUI.hotspotBox(P)}`
        : ''}`;
    UI.bind(el);
    if (focus) { const b = el.querySelector(`[data-act="${focus[0]}"]${focus[1] != null ? `[data-arg="${focus[1]}"]` : ''}`); if (b && !b.disabled) b.focus({ preventScroll: true }); }
    else if (host && !UI.el.contains(document.activeElement)) { const b = el.querySelector('[data-act="pstart"]'); if (b) b.focus({ preventScroll: true }); }
  },

  // --- Minispiel für die nächste Runde wählen (Modus "Auswählen") ---
  choose() {
    const P = Party.P, may = Party.mayChoose(P.myId), c = P.chooser != null && Party.player(P.chooser);
    const cards = HR.Catalog.grid('pchoose', { disabled: !may, note: code => { const n = P.playlist.filter(x => x === code).length; return n ? `<small>schon ${n}× gespielt</small>` : ''; } });
    const body = `${may ? `<p class="note">${c && c.id === P.myId ? '🚀 Aufholhilfe: Du bist hinten und darfst wählen. ' : ''}Tippe auf das Minispiel für diese Runde.${P.solo ? '' : ' Alle sehen deine Auswahl.'}</p>`
      : `<p class="note wait">${c ? '🚀 Aufholhilfe: ' : ''}${UI.esc(c ? c.name : Party.hostName())} wählt gerade das Minispiel für diese Runde …</p>`}${cards}`;
    this.frame('Minispiel wählen', `Runde ${P.round} von ${P.rounds}`, body);
    if (may) { const b = UI.el.querySelector('.gcard'); if (b) b.focus({ preventScroll: true }); }
  },

  // --- Spielbeschreibung vor jeder Runde ---
  intro() {
    const P = Party.P, def = HR.GAMES[P.current];
    const touch = HR.Input.touchMode;
    const body = `<div class="intro">
      ${Party.bonusRound() ? '<p class="bonus">✨ Bonusrunde: Hier gibt es doppelte Punkte!</p>' : ''}
      <canvas id="ppreview" class="preview" aria-label="Vorschau: ${def.name}"></canvas>
      <p class="gcode">${def.kind === 'race' ? 'Fahrspiel' : 'Arena-Spiel'}</p>
      <canvas id="phowto" class="howto" role="img" aria-label="Steuerung: ${UI.esc(touch ? def.touch : def.keys)}"></canvas>
      <p class="goal"><b>Ziel:</b> ${def.goal}</p>
      <details class="more"><summary>Mehr lesen</summary>
      <p class="gdesc">${def.desc}</p>
      <div class="ctrl"><div class="${touch ? 'cur' : ''}"><b>Touch</b><span>${def.touch}</span></div><div class="${touch ? '' : 'cur'}"><b>Tastatur</b><span>${def.keys}</span></div></div></details>
      ${P.jokers && P.jokers[P.myId] === P.round ? '<p class="bonus">🃏 Dein Joker zählt: doppelte Punkte für dich in dieser Runde!</p>' : ''}
      <nav class="list row">${Party.canJoker(P.myId) && P.players.some(p => p.id === P.myId) ? '<button data-act="pjoker">🃏 Joker setzen (doppelte Punkte)</button>' : ''}<button class="hot" data-act="pready" ${P.ready.includes(P.myId) ? 'disabled' : 'autofocus'}>${P.ready.includes(P.myId) ? 'Warte auf die anderen …' : P.solo ? 'Los!' : 'Bereit!'}</button></nav>
      <p class="note" id="preadynote"></p></div>`;
    this.frame(def.name, P.practice ? 'Üben ohne Wertung' : `Runde ${P.round} von ${P.rounds}`, body);
    const how = UI.el.querySelector('#phowto'); if (how) HR.HowTo.mount(how, def);
    this.refresh.intro();
  },

  // --- Ergebnis einer Runde ---
  round() {
    const P = Party.P, last = P.last, def = HR.GAMES[last.code];
    const rows = last.rows.map(r => { const p = Party.player(r.id) || { name: '?', color: 0 };
      return `<tr class="${r.id === P.myId ? 'me' : ''}"><td>${r.place}.</td><td>${this.dot(p)}${UI.esc(p.name)}</td><td>${UI.esc(r.txt || '')}</td><td class="num">+${r.pts}${r.joker ? ' 🃏' : ''}${r.tip ? ' <small>inkl. Tipp</small>' : ''}</td></tr>`; }).join('');
    const stand = Party.standings().map((p, i) => `<tr class="${p.id === P.myId ? 'me' : ''}"><td>${i + 1}.</td><td>${this.dot(p)}${UI.esc(p.name)}</td><td class="num">${P.scores[p.id] || 0}</td></tr>`).join('');
    const lastRound = P.round >= P.rounds;
    if (P.practice) {
      this.frame('Ergebnis: ' + def.name, 'Üben ohne Wertung', `<div id="preplay"></div><div class="tablewrap"><table class="res"><thead><tr><th>#</th><th>Spieler</th><th>Ergebnis</th></tr></thead><tbody>${last.rows.map(r => { const p = Party.player(r.id) || { name: '?', color: 0 }; return `<tr class="${r.id === P.myId ? 'me' : ''}"><td>${r.place}.</td><td>${this.dot(p)}${UI.esc(p.name)}</td><td>${UI.esc(r.txt || '')}</td></tr>`; }).join('')}</tbody></table></div>
        <nav class="list row"><button class="hot" data-act="pagain" autofocus>Nochmal</button><button data-act="plobby">Anderes Spiel</button></nav>`);
      HR.Audio.play('finish'); HR.Replay.mount();
      return;
    }
    const body = `<div id="preplay"></div><div class="tablewrap"><table class="res"><thead><tr><th>#</th><th>Spieler</th><th>Ergebnis</th><th class="num">Punkte</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${this.teamTable()}
      <h3>Gesamtwertung</h3><div class="tablewrap"><table class="res"><tbody>${stand}</tbody></table></div>
      ${P.host ? `<nav class="list row"><button class="hot" data-act="pnext" autofocus>${lastRound ? 'Zur Siegerehrung' : 'Nächste Runde'}</button></nav><p class="note" id="pauto"></p>`
        : `<p class="note wait">${UI.esc(Party.hostName())} startet gleich ${lastRound ? 'die Siegerehrung' : 'die nächste Runde'} …</p>`}`;
    this.frame('Ergebnis: ' + def.name, `Runde ${P.round} von ${P.rounds}${last.x2 ? ' · Bonusrunde, doppelte Punkte' : ''}`, body);
    HR.Audio.play('finish'); HR.Replay.mount();
    if (P.host) {
      // nach 20 Sekunden geht es von selbst weiter
      let left = 20;
      clearInterval(this._auto);
      const tick = () => {
        const n = document.getElementById('pauto');
        if (!n || Party.P !== P || P.phase !== 'round') { clearInterval(this._auto); return; }
        n.textContent = `Geht in ${left} s automatisch weiter.`;
        if (left-- <= 0) { clearInterval(this._auto); Party.nextRound(); }
      };
      tick(); this._auto = setInterval(tick, 1000);
    }
  },

  // --- Siegerehrung ---
  teamTable() {
    const P = Party.P; if (!P.teams) return '';
    return `<h3>Teamwertung</h3><div class="tablewrap"><table class="res"><tbody>${Party.teamScores().filter(t => t.n).sort((a, b) => b.pts - a.pts).map(t => `<tr class="${(Party.player(P.myId) || {}).team === t.team ? 'me' : ''}"><td><span class="team t${t.team}">Team ${HR.Extras.TEAMS[t.team]}</span></td><td>${UI.esc(t.names.join(', '))}</td><td class="num">${t.pts}</td></tr>`).join('')}</tbody></table></div>`;
  },
  champ(st) {
    const P = Party.P;
    if (P.teams) { const t = Party.teamScores(); return t[0].pts === t[1].pts ? 'Unentschieden zwischen den Teams!' : `Team ${HR.Extras.TEAMS[t[0].pts > t[1].pts ? 0 : 1]} gewinnt die Party!`; }
    return st[0] ? UI.esc(st[0].name) + ' gewinnt die Party!' : '';
  },

  final() {
    const P = Party.P, st = Party.standings();
    const pod = [1, 0, 2].map(i => { const p = st[i]; if (!p) return '<div class="pod empty"></div>';
      return `<div class="pod p${i + 1}"><span class="pname">${this.dot(p)}${UI.esc(p.name)}</span><span class="ppts">${P.scores[p.id] || 0} Punkte</span><div class="block">${i + 1}</div></div>`; }).join('');
    const rest = st.map((p, i) => `<tr class="${p.id === P.myId ? 'me' : ''}"><td>${i + 1}.</td><td>${this.dot(p)}${UI.esc(p.name)}</td><td class="num">${P.scores[p.id] || 0} Pkt.</td></tr>`).join('');
    HR.Stats.record(P);
    const body = `<p class="champ">${this.champ(st)}</p>${this.teamTable()}<div class="podium">${pod}</div>
      ${HR.Stats.awardsHtml(P)}
      <div class="tablewrap"><table class="res"><tbody>${rest}</tbody></table></div>
      ${P.host ? `<nav class="list row"><button class="hot" data-act="plobby" autofocus>${P.solo ? 'Nochmal spielen' : 'Neue Party-Runde'}</button><button data-act="pstats">Bestenliste</button><button data-act="pleave">${P.solo ? 'Beenden' : 'Party beenden'}</button></nav>`
        : `<p class="note wait">${UI.esc(Party.hostName())} entscheidet, ob es weitergeht.</p><nav class="list row"><button data-act="pstats">Bestenliste</button></nav>`}`;
    this.frame('Siegerehrung', `${P.rounds} Runde${P.rounds === 1 ? '' : 'n'} gespielt`, body);
    HR.Audio.play('finish');
  },
};

PUI.refresh = {
  lobby() { PUI.players(); PUI.settings(); },
  intro() {
    PUI.players();
    const P = Party.P, n = document.getElementById('preadynote');
    if (n && P.solo) n.textContent = '';
    else if (n) { const wait = P.players.filter(p => !P.ready.includes(p.id)).map(p => p.name); n.textContent = wait.length ? 'Warte auf: ' + wait.join(', ') : 'Alle bereit – los geht’s!'; }
  },
  choose() {
    PUI.players();
    if (Party.mayChoose(Party.P.myId) && UI.el.querySelector('.gcard:disabled')) PUI.choose();   // Wählender weg: Gastgeber darf
  },
  round() { PUI.players(); },
  final() { PUI.players(); },
};

Object.assign(UI.acts, {
  party() { UI.party(); },
  pcreate() { UI.acts.readName(); Party.create(); },
  pjoin() {
    UI.acts.readName();
    const c = (UI.el.querySelector('#jcode').value || '').replace(/\D/g, '');
    if (c.length !== 4) { const e = UI.el.querySelector('#err'); e.textContent = 'Bitte den 4-stelligen Code eingeben.'; e.hidden = false; return; }
    Party.join(c);
  },
  pleave() { Party.leave(); },
  // Einladungslink: über das Teilen-Menü (WhatsApp usw.) oder in die Zwischenablage
  hcopy() {
    const hs = HR.Net.getHotspot(); if (!hs) return;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(hs.pass).then(() => UI.toast('Passwort kopiert'), () => {});
  },
  pinvite() {
    const P = Party.P; if (!P || !P.code) return;
    // die Zugangsdaten des Verbindungsservers reisen im Teil nach # mit: der wird nie an einen Server geschickt
    const k = HR.Net.getKey(), hs = HR.Net.getMode() === 'hotspot' ? HR.Net.getHotspot() : null;
    const b64 = a => btoa(unescape(encodeURIComponent(JSON.stringify(a)))).replace(/=+$/, '');
    const hash = [];
    if (k && k.user && k.pass) hash.push('k=' + b64([k.user, k.pass]));
    if (hs) hash.push('w=' + b64([hs.ssid, hs.pass]));
    const url = location.origin + location.pathname + '?party=' + P.code + '&via=' + HR.Net.getMode() + (hash.length ? '#' + hash.join('&') : '');
    // Hotspot-Daten auch als Text: ohne Internet lässt sich der Link erst öffnen, wenn man im Hotspot ist
    const text = hs ? `Komm in meine Horizon-Rush-Party! Verbinde dich zuerst mit dem WLAN „${hs.ssid}“${hs.pass ? ` (Passwort: ${hs.pass})` : ''}, dann öffne den Link. Code ${P.code}`
      : 'Komm in meine Horizon-Rush-Party! Code ' + P.code;
    if (navigator.share) { navigator.share({ title: 'Horizon Rush', text, url }).catch(() => {}); return; }
    const done = () => UI.toast('Link kopiert: ' + url);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text + '\n' + url).then(done, () => window.prompt('Link kopieren:', url));
    else window.prompt('Link kopieren:', url);
  },
  pset(a) { const [k, d] = a.split(':'); Party.set(k, +d); },
  ppick(v) { Party.set('pick', v); },
  pdouble(v) { Party.set('double', v === '1'); },
  ppreset(k) { Party.set('preset', k); },
  pflag(a) { const [k, v] = a.split(':'); Party.set(k, v === '1'); },
  pteam() { Party.myTeam(); },
  pjoker() { Party.useJoker(); },
  pagain() { Party.practiceAgain(Party.P.current); },
  practice() { UI.practice(); },
  ppractice(c) { Party.createPractice(c); },
  look(from) { UI.look(from === 'party' ? () => { Party.screen = null; Party.show(); } : () => UI.settings()); },
  hat(d) { UI.lookStep('hat', +d); },
  glasses(d) { UI.lookStep('glasses', +d); },
  deco(d) { UI.lookStep('deco', +d); },
  ptoggle(c) { Party.set('toggle', c); },
  pall(v) { Party.set('all', v === '1'); },
  pstart() { Party.start(); },
  pchoose(c) { Party.choose(c); },
  pready() { Party.ready(); },
  pnext() { clearInterval(PUI._auto); Party.nextRound(); },
  plobby() { Party.toLobby(); },
  pcolor() { Party.myColor(); },
  presume() { Game.paused = false; UI.hide(); },
  solo() { Party.createSolo(); },
  soloRace() { Party.reset(); Game.startDemo(); UI.acts.mode('race'); },
  pabort() { Party.toLobby(); },
});

// Startbildschirm des Party-Modus
UI.party = function (invite) {
  const s = Game.settings, key = HR.Net.getKey();
  if (!HR.Net.available() || navigator.onLine === false) { this.error(navigator.onLine === false ? 'Du bist gerade offline. Der Multiplayer braucht Internet oder einen Hotspot. Der Singleplayer geht auch ohne Internet.' : 'Der Party-Modus konnte nicht geladen werden. Ist das Gerät mit dem Internet verbunden?', () => this.main()); return; }
  UI._keyBack = () => UI.party();
  this.show(`<div class="panel narrow"><header><button class="backbtn" data-act="back">‹ Zurück</button><h2>Party</h2></header>
    ${invite ? `<p class="note">Du wurdest in die Party <b>${invite}</b> eingeladen. Gib deinen Namen ein und tippe auf <b>Beitreten</b>.</p>`
      : '<p class="note">Bis zu 8 Spieler, jeder auf seinem eigenen Gerät. Mehrere Runden mit wechselnden Minispielen, am Ende gibt es eine Siegerehrung.</p>'}
    ${!invite && Party.lastParty() ? `<p class="note">Du warst eben in der Party <b>${Party.lastParty()}</b>. Tippe auf <b>Beitreten</b>, um zurückzukehren. Deine Punkte sind noch da, solange sie läuft.</p>` : ''}
    ${UI.hotspotSteps(invite)}
    <label class="field"><span>Dein Name</span><input id="pname" maxlength="16" value="${this.esc(s.name)}" autocomplete="off"></label>
    ${invite ? '' : '<nav class="list"><button data-act="pcreate" autofocus>Party eröffnen</button></nav>'}
    <div class="join">
      <label class="field"><span>Code einer Party</span><input id="jcode" inputmode="numeric" maxlength="4" placeholder="1234" autocomplete="off" value="${invite || Party.lastParty() || ''}"></label>
      <button data-act="pjoin" ${invite || Party.lastParty() ? 'class="hot" autofocus' : ''}>Beitreten</button>
    </div>
    <p class="note"><button class="link" data-act="keyform">Verbindungseinstellungen</button> (Weg: ${HR.Net.MODES[HR.Net.getMode()]})</p>
    <p class="error" id="err" hidden></p></div>`, () => this.main());
  this.el.querySelector('#jcode').addEventListener('keydown', e => { if (e.key === 'Enter') UI.acts.pjoin(); });
  this.el.querySelector('#pname').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
};

// Anleitung für den Hotspot-Weg: erst ins WLAN des Gastgebers, dann beitreten
UI.hotspotSteps = function (invite) {
  if (HR.Net.getMode() !== 'hotspot') return '';
  const hs = HR.Net.getHotspot();
  if (!invite) return hs ? `<p class="note">Weg: Hotspot <b>${this.esc(hs.ssid)}</b>. Zuerst den Hotspot einschalten (Handy, iPad oder Windows „Mobiler Hotspot“) und alle Geräte damit verbinden.</p>` : '';
  if (!hs) return '<p class="note">Verbinde dich zuerst mit dem Hotspot des Gastgebers.</p>';
  return `<div class="hotspot"><p class="note"><b>1.</b> Öffne <b>Einstellungen → WLAN</b> und verbinde dich mit <b>${this.esc(hs.ssid)}</b>.</p>
    ${hs.pass ? `<p class="note">Passwort: <b class="pw">${this.esc(hs.pass)}</b> <button class="link" data-act="hcopy">kopieren</button></p>` : ''}
    <p class="note"><b>2.</b> Komm hierher zurück und tippe auf <b>Beitreten</b>.</p></div>`;
};

// Üben: ein Minispiel aussuchen
UI.practice = function () {
  this.show(`<div class="panel wide"><header><button class="backbtn" data-act="back">‹ Zurück</button><h2>Üben</h2></header>
    <p class="note">Jedes Minispiel zum Ausprobieren, gegen 3 Computergegner und ohne Wertung.</p>${HR.Catalog.grid('ppractice')}</div>`, () => this.main());
  const b = this.el.querySelector('.gcard'); if (b) b.focus({ preventScroll: true });
};

// Figur gestalten: Hut, Brille, Lackierung
UI.look = function (back) {
  this._lookBack = back;
  const s = Game.settings, E = HR.Extras, me = HR.Stats.me(), locked = [];
  for (const kind in E.UNLOCK) for (const i in E.UNLOCK[kind]) if (!E.unlocked(kind, i, me)) {
    const [k, n] = E.UNLOCK[kind][i];
    locked.push(`<li>${E.names(kind)[i]}: ${E.need(kind, i)} (${Math.min(me[k], n)}/${n})</li>`);
  }
  const row = (key, names) => `<div class="lookrow"><button class="arrow small" data-act="${key}" data-arg="-1" aria-label="vorheriges">◄</button><b>${names[s[key] | 0]}</b><button class="arrow small" data-act="${key}" data-arg="1" aria-label="nächstes">►</button></div>`;
  this.show(`<div class="panel narrow"><header><button class="backbtn" data-act="back">‹ Zurück</button><h2>Meine Figur</h2></header>
    <canvas id="lookcv" width="320" height="360"></canvas>${row('hat', E.HATS)}${row('glasses', E.GLASSES)}${row('deco', E.DECOS)}
    ${locked.length ? `<details class="locks"><summary>🔒 Noch ${locked.length} freizuschalten</summary><ul>${locked.join('')}</ul></details>` : '<p class="note">🔓 Alles freigeschaltet.</p>'}
    <p class="note">Emotes schickst du in einer Party über den Knopf 😀 oder mit den Tasten 1 bis 6.</p></div>`, () => { const b = this._lookBack; this._lookBack = null; b ? b() : this.main(); });
  const g = this.el.querySelector('#lookcv').getContext('2d'), mine = Party.P && Party.player(Party.me()), col = mine ? Party.color(mine) : HR.PARTY_COLORS[0];
  HR.ST.char(g, 160, 185, 90, col, { still: true, look: [0, 0.2] });
  E.wear(g, 160, 185, 90, s.hat | 0, s.glasses | 0);
  if (HR.ST.car) {
    HR.ST.car(g, 160, 320, 0, col, 130);
    if (s.deco) E.deco(g, 160, 320, 0, 130, s.deco | 0);
  }
};
UI.lookStep = function (key, d) {
  const s = Game.settings, E = HR.Extras, n = E.names(key).length;
  let i = s[key] | 0;
  do { i = (i + d + n) % n; } while (!E.unlocked(key, i));   // Gesperrtes wird übersprungen
  s[key] = i; Game.save();
  const P = Party.P;
  if (P) { if (P.host) Party.setLook(0, s); else HR.Net.send(Object.assign({ t: 'plook' }, Party.look())); }
  const back = this._lookBack;
  // setLook zeichnet die Lobby neu, daher die Figurenseite wieder obenauf legen
  this.look(back);
  const b = this.el.querySelector(`[data-act="${key}"][data-arg="${d}"]`); if (b) b.focus({ preventScroll: true });
};

// Menü während eines Party-Spiels
UI.partyPause = function () {
  const host = Party.isHost(), solo = Party.P.solo;
  if (solo) { Game.paused = true; HR.Audio.silence(); }
  this.show(`<div class="panel narrow"><h2>${solo ? 'PAUSE' : 'MENÜ'}</h2>${solo ? '' : '<p class="note">Das Spiel läuft weiter.</p>'}
    <nav class="list">
      <button data-act="presume" autofocus>Weiter</button>
      <button data-act="sound">${Game.settings.sound ? 'Ton aus' : 'Ton an'}</button>
      ${host ? `<button data-act="pabort">Runde abbrechen (zur ${solo ? 'Auswahl' : 'Lobby'})</button>` : ''}
      ${solo ? '' : '<button data-act="netlog" data-arg="pause">Verbindungslog</button>'}
      <button data-act="pleave">${solo ? 'Beenden' : 'Party verlassen'}</button>
    </nav></div>`, () => UI.acts.presume());
};

// ---------- Verbindungslog ansehen, herunterladen, teilen, von allen Geräten einsammeln ----------
UI.netlog = function (back) {
  const L = HR.NetLog;
  UI._nlBack = back;
  const host = HR.Net.isHost && HR.Net.conns.size > 0;
  this.show(`<div class="panel wide netlog"><header><button class="backbtn" data-act="back">‹ Zurück</button><h2>Verbindungslog</h2></header>
    <p class="note">Jedes Gerät schreibt hier mit, wie gut die Verbindungen bei Partys und Online-Rennen laufen: Ping (Antwortzeit), Funkstille, Abbrüche und Hänger des Geräts. Das Log bleibt auch nach einem Absturz gespeichert.
      ${host ? 'Als Gastgeber kannst du die Logs <b>aller verbundenen Geräte</b> einsammeln und als eine Datei speichern.' : 'Nach einem Problem: herunterladen oder teilen und weiterschicken.'}</p>
    <div id="nlsum"></div>
    <nav class="list row nlbtns">
      ${host ? '<button class="hot" data-act="nlall">Logs aller Geräte einsammeln</button>' : ''}
      <button data-act="nldl" ${host ? '' : 'autofocus'}>Herunterladen</button>
      ${navigator.share ? '<button data-act="nlshare">Teilen</button>' : ''}
      <button data-act="nlcopy">Kopieren</button>
      <button data-act="nlclear">Leeren</button>
    </nav>
    <p class="note" id="nlstat"></p>
    <label class="nlfilter"><input type="checkbox" id="nlonly"> nur Warnungen und Fehler</label>
    <pre class="nlpre" id="nllog"></pre></div>`, () => { clearInterval(UI._nlT); const b = UI._nlBack; UI._nlBack = null; b ? b() : UI.main(); });
  let shown = -1, only = false;
  const box = this.el.querySelector('#nllog');
  this.el.querySelector('#nlonly').addEventListener('change', e => { only = e.target.checked; shown = -1; draw(); });
  const draw = () => {
    if (!document.body.contains(box)) { clearInterval(UI._nlT); return; }
    // Übersicht der aktuellen Verbindungen
    const ov = L.overview(), sum = document.getElementById('nlsum');
    sum.innerHTML = !L.active ? `<p class="note">Gerade keine Mehrspieler-Verbindung. Unten stehen die gespeicherten Einträge (${L.list.length}).</p>`
      : !ov.length ? '<p class="note">Verbindung aktiv, aber noch kein Mitspieler verbunden.</p>'
      : `<div class="tablewrap"><table class="res nlsum"><thead><tr><th>Gerät</th><th>Weg</th><th class="num">Ping</th><th class="num">Ø</th><th class="num">max</th><th class="num">Funkstille</th><th class="num">Daten vor</th></tr></thead><tbody>${ov.map(o =>
        `<tr><td>${UI.esc(o.who)}</td><td>${o.relay == null ? '…' : o.relay ? '☁ Server' : '⇄ Direkt'}</td><td class="num ${o.ping > 300 ? 'bad' : ''}">${o.ping != null ? o.ping + ' ms' : '–'}</td><td class="num">${o.avg != null ? o.avg + ' ms' : '–'}</td><td class="num">${o.max != null ? o.max + ' ms' : '–'}</td><td class="num ${o.gaps ? 'bad' : ''}">${o.gaps}×</td><td class="num ${o.quiet > 3000 ? 'bad' : ''}">${L.secs(o.quiet)}</td></tr>`).join('')}</tbody></table></div>`;
    // Einträge
    if (L.list.length === shown) return;
    shown = L.list.length;
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    const rows = (only ? L.list.filter(e => e[1] !== 'i') : L.list).slice(-400);
    box.innerHTML = rows.length ? rows.map(e => `<span class="nl-${e[1]}">${UI.esc(L.line(e))}</span>`).join('\n') : 'Noch keine Einträge.';
    if (atEnd || shown === rows.length) box.scrollTop = box.scrollHeight;
  };
  draw(); box.scrollTop = box.scrollHeight;
  clearInterval(UI._nlT); UI._nlT = setInterval(draw, 1000);
};

Object.assign(UI.acts, {
  netlog(from) {
    const back = { settings: () => UI.settings(), pause: () => UI.partyPause(), party: () => { Party.screen = null; Party.show(); }, error: () => UI.acts.errok() }[from];
    UI.netlog(back || (() => UI.main()));
  },
  nldl() { const L = HR.NetLog; L.download(L.text(), L.fileName()); UI.toast('Log wird gespeichert'); },
  async nlshare() { const L = HR.NetLog; if (!await L.share(L.text(), L.fileName())) UI.acts.nldl(); },
  nlcopy() {
    const t = HR.NetLog.text();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => UI.toast('Log kopiert'), () => UI.toast('Kopieren nicht möglich, bitte herunterladen'));
    else UI.toast('Kopieren nicht möglich, bitte herunterladen');
  },
  nlclear(_, b) {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Wirklich leeren?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Leeren'; } }, 3000); return; }
    HR.NetLog.clear(); b.classList.remove('armed'); b.textContent = 'Leeren'; UI.toast('Log geleert');
  },
  nlall(_, b) {
    const st = document.getElementById('nlstat'), L = HR.NetLog;
    if (b) b.disabled = true;
    if (st) st.textContent = 'Sammle Logs ein …';
    L.collect((text, n, missing) => {
      if (b && b.isConnected) b.disabled = false;
      const name = L.fileName(true);
      if (st && st.isConnected) st.textContent = 'Logs von ' + n + ' Geräten zusammengefasst' + (missing.length ? ' (ohne Antwort: ' + missing.join(', ') + ')' : '') + '.';
      UI._nlAll = { text, name };
      if (navigator.share && st && st.isConnected) st.innerHTML += ' <button class="link" data-act="nlallshare">Datei teilen</button>', UI.bind(st);
      L.download(text, name);
    }, (got, total) => { if (st && st.isConnected) st.textContent = 'Sammle Logs ein … ' + got + ' von ' + total + ' Geräten fertig'; });
  },
  async nlallshare() { const a = UI._nlAll; if (a && !await HR.NetLog.share(a.text, a.name)) HR.NetLog.download(a.text, a.name); },
});
