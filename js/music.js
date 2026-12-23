// Horizon Rush – Hintergrundmusik für Menü, Lobby und Ergebnisse (eigene Komposition, live mit Web Audio erzeugt)
// Keine Musikdateien: Bass, Akkorde, Arpeggio und Schlagzeug werden Ton für Ton geplant. Während der Spiele ist
// die Musik aus, dort laufen Motoren und Effekte.
'use strict';

HR.Music = {
  on: false, out: null, timer: null, t: 0, step: 0, tempo: 112,
  // zwei Teile mit je 8 Takten (Grundton als MIDI-Nummer, Akkord als Abstände)
  PARTS: [
    [[57, [0, 3, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]], [55, [0, 4, 7]], [57, [0, 3, 7]], [53, [0, 4, 7]], [55, [0, 4, 7]], [52, [0, 3, 7]]],
    [[53, [0, 4, 7, 11]], [55, [0, 4, 7]], [52, [0, 3, 7]], [57, [0, 3, 7]], [50, [0, 3, 7]], [53, [0, 4, 7]], [55, [0, 4, 7]], [55, [0, 5, 7]]],
  ],
  // Melodie: Stufen in der Tonleiter (a-Moll) je Achtel, null = Pause
  MEL: [
    [4, null, 2, 4, 7, null, 6, 4, 2, null, null, 0, 2, null, 4, null],
    [5, null, 4, 2, 4, null, 1, null, 2, 4, 5, null, 4, null, null, null],
  ],
  SCALE: [0, 2, 3, 5, 7, 8, 10],

  level() { const v = Game.settings.musicVol; return (v == null ? 100 : v) / 100; },
  setLevel() { const c = HR.Audio.ctx; if (this.out && c) { this.out.gain.cancelScheduledValues(c.currentTime); this.out.gain.setValueAtTime(0.32 * this.level(), c.currentTime); } },

  enabled() { return Game.settings.music !== false && Game.settings.sound !== false; },

  // jedes Bild: Musik an, wenn gerade kein Spiel läuft
  update() {
    const A = HR.Audio;
    if (!A.ctx || A.ctx.state !== 'running') return;
    const r = Game.race, playing = !!HR.Party.arena || (r && !r.demo) || (HR.Party.P && HR.Party.P.phase === 'play');
    const want = this.enabled() && !playing && !document.hidden;
    if (want && !this.on) this.start();
    else if (!want && this.on) this.stop();
  },

  start() {
    const A = HR.Audio, c = A.ctx;
    this.on = true;
    if (this.out) { try { this.out.disconnect(); } catch (_) { } }
    this.out = c.createGain();
    this.out.gain.setValueAtTime(0, c.currentTime);
    this.out.gain.linearRampToValueAtTime(0.32 * this.level(), c.currentTime + 2);
    this.out.connect(A.master);
    this.t = c.currentTime + 0.1;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.schedule(), 60);
  },

  stop() {
    const c = HR.Audio.ctx, out = this.out;
    this.on = false;
    clearInterval(this.timer); this.timer = null;
    if (out && c) { out.gain.cancelScheduledValues(c.currentTime); out.gain.setValueAtTime(out.gain.value, c.currentTime); out.gain.linearRampToValueAtTime(0, c.currentTime + 0.5); setTimeout(() => { try { out.disconnect(); } catch (_) { } }, 700); }
    this.out = null;
  },

  schedule() {
    const c = HR.Audio.ctx; if (!c || !this.out) return;
    const s16 = 60 / this.tempo / 4;
    if (this.t < c.currentTime - 0.5) this.t = c.currentTime + 0.05;   // nach einer Pause (Tab im Hintergrund) nicht alles nachholen
    while (this.t < c.currentTime + 0.3) { this.play(this.step, this.t); this.t += s16; this.step++; }
  },

  hz: m => 440 * Math.pow(2, (m - 69) / 12),

  tone(type, f, t, len, vol, cut) {
    const c = HR.Audio.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    let n = o;
    if (cut) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; o.connect(lp); n = lp; }
    n.connect(g); g.connect(this.out);
    o.start(t); o.stop(t + len + 0.05);
  },

  noise(t, len, vol, hp) {
    const A = HR.Audio, c = A.ctx; if (!A.noise) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = A.noise; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02);
  },

  kick(t) {
    const c = HR.Audio.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.25);
  },

  play(step, t) {
    const part = Math.floor(step / 128) % 2, bar = Math.floor(step / 16) % 8, s = step % 16;
    const [root, ch] = this.PARTS[part][bar], beat = 60 / this.tempo;
    const intro = step < 32;   // die ersten zwei Takte leiser einsteigen: nur Akkorde und Bass
    // Akkordflächen
    if (s === 0) for (const iv of ch) this.tone('triangle', this.hz(root + iv), t, beat * 3.6, 0.035, 1800);
    // Bass: Grundton mit kleinem Rhythmus
    if (s === 0 || s === 6 || s === 8 || s === 11 || s === 14) this.tone('square', this.hz(root - 24 + (s === 14 ? 7 : 0)), t, beat * 0.45, 0.07, 500);
    if (intro) return;
    // Arpeggio in Sechzehnteln
    const arp = ch.concat([12]);
    this.tone('square', this.hz(root + 12 + arp[s % arp.length]), t, beat * 0.2, 0.018, 2600);
    // Melodie im zweiten Durchlauf jedes Teils
    if (Math.floor(step / 64) % 2 === 1 && s % 2 === 0) {
      const d = this.MEL[part][(s / 2 + (bar % 2) * 8) % 16];
      if (d != null) { const o = Math.floor(d / 7), m = 69 + this.SCALE[d % 7] + 12 * o; this.tone('sawtooth', this.hz(m), t, beat * 0.42, 0.03, 2200); }
    }
    // Schlagzeug
    if (s === 0 || s === 8 || (s === 10 && bar % 2)) this.kick(t);
    if (s === 4 || s === 12) this.noise(t, 0.14, 0.12, 1500);
    if (s % 2 === 0) this.noise(t, 0.04, s % 4 ? 0.035 : 0.05, 7000);
  },
};
