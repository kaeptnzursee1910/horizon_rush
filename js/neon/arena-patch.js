// Horizon Rush – Neon-Stil: wird nur geladen, wenn in den Einstellungen „Neon“ gewählt ist.
// Automatisch aus dem Stand vor der Umstellung erzeugt; ersetzt nur Zeichen-Code, die Spiellogik bleibt gemeinsam.
'use strict';

HR.ArenaGame.prototype.render = function (g, W, H, dpr) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    HR.ST.backdrop(g, W, H, this.def.bgTop, this.def.bgBot);
    this.place(W, H);
    g.save();
    this.def.draw(g, this.S, this, W, H);
    g.restore();
    const w = this.watching();
    if (w && this.def.spot && this.phase === 'play') {
      const s = this.def.spot(this.S, w);
      if (s) { g.save(); this.world(g); this.meMark(g, s[0], s[1], 46, this.S.time); this.label(g, this.name(w.id), s[0], s[1] - 50, 26, HR.ST.YELLOW); g.restore(); }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    HR.ST.overlay(g, W, H);
    if (this.show) return;
    this.hud(g, W, H);
    HR.Render.touch(g);
  };

HR.ArenaGame.prototype.meMark = function (g, x, y, r, t) {
    g.setLineDash([r * 0.25, r * 0.18]); HR.ST.oct(g, x, y, r, (t || 0) * 0.8);
    HR.ST.glow(g, HR.ST.YELLOW, Math.max(2, r * 0.07), 0.55 + 0.45 * Math.sin((t || 0) * 8)); g.setLineDash([]);
  };

HR.ArenaGame.prototype.label = function (g, txt, x, y, size, color) { HR.ST.text(g, txt, x, y, size, color || HR.ST.TEXT, 'center', 'bottom'); };

HR.ArenaGame.prototype.hud = function (g, W, H) {
    const ST = HR.ST, S = this.S, sc = U.clamp(Math.min(W / 1000, H / 640), 0.62, 1.3);
    const Y = ST.YELLOW;
    this.chips(g, W, H, (chip, d) => {
      const { x, y, w, h, fs } = chip, cy = y + h / 2, c = this.color(d.p);
      ST.rrect(g, x, y, w, h, 6 * sc); g.fillStyle = 'rgba(12,10,28,.85)'; g.fill(); ST.thin(g, d.mine ? c : [58, 52, 102], d.mine ? 1.8 : 1.2, 0.9);
      ST.oct(g, x + fs * 0.75, cy, fs * 0.55); g.fillStyle = ST.BODY; g.fill(); ST.glow(g, c, 1.5);
      ST.symbol(g, ST.symFor(c), x + fs * 0.75, cy, fs * 0.32, c);
      g.font = `700 ${fs}px ${HR.FONT}`; g.textBaseline = 'middle'; g.textAlign = 'right';
      g.fillStyle = d.out ? ST.RED : U.rgb(c);
      const val = (d.out ? 'RAUS' : d.st).toUpperCase(), vw = g.measureText(val).width;
      g.fillText(val, x + w - 5, cy + 1);
      g.font = `${d.mine ? 700 : 500} ${fs}px ${HR.FONT}`; g.textAlign = 'left'; g.fillStyle = d.mine ? Y : ST.TEXT;
      g.fillText(this.fit(g, d.name.toUpperCase(), w - fs * 1.5 - vw - 11), x + fs * 1.45, cy + 1);
    });
    // Titel und Zeit oben rechts
    const T = ST.text;
    T(g, this.def.name.toUpperCase(), W - 14, 18 * sc, 15 * sc, ST.DIM, 'right');
    if (this.def.duration && this.phase !== 'count') {
      const left = Math.max(0, this.def.duration - S.time), f = left / this.def.duration;
      T(g, U.fmtTime(left).replace(/\.\d+$/, ''), W - 14, 18 * sc + 26 * sc, 28 * sc, left < 10 ? ST.RED : ST.CYAN, 'right');
      const bw = 150 * sc, by = 18 * sc + 46 * sc;
      g.fillStyle = 'rgba(24,231,255,.15)'; g.fillRect(W - 14 - bw, by, bw, 3 * sc);
      ST.line(g, W - 14 - bw, by + 1.5 * sc, W - 14 - bw + bw * f, by + 1.5 * sc); ST.glow(g, left < 10 ? ST.RED : ST.CYAN, 3 * sc);
    }
    if (this.def.hud) this.def.hud(g, S, this, W, H, sc);
    // Countdown, LOS, Ende
    if (this.phase === 'count') {
      const c = Math.ceil(this.count);
      if (c > 0 && c <= 3) { ST.oct(g, W / 2, H * 0.42, 78 * sc); g.fillStyle = 'rgba(12,10,28,.7)'; g.fill(); ST.glow(g, ST.MAGENTA, 4 * sc); T(g, String(c), W / 2, H * 0.42 + 4 * sc, 100 * sc, ST.TEXT); }
      T(g, (this.def.short || '').toUpperCase(), W / 2, H * 0.42 + 112 * sc, 22 * sc, ST.CYAN);
    } else if (this.goT > 0) T(g, 'LOS!', W / 2, H * 0.42, 110 * sc, ST.LIME);
    if (this.phase === 'end') T(g, 'ENDE!', W / 2, H * 0.42, 90 * sc, ST.MAGENTA);
    else if (this.phase === 'play' && this.def.isOut && this.def.isOut(S, S.p.find(p => p.id === this.me) || {})) {
      T(g, 'AUSGESCHIEDEN', W / 2, H * 0.12 + 20 * sc, 30 * sc, ST.RED);
      const w = this.watching();
      T(g, w ? 'Du schaust ' + this.name(w.id) + ' zu  ·  ◀ ▶ wechseln' : 'Du schaust den anderen zu', W / 2, H * 0.12 + 52 * sc, 17 * sc, ST.TEXT);
      if (w && this.ghostable(S.p.find(p => p.id === this.me))) {
        const tip = this.tips[this.me], left = this.host ? Math.ceil(Math.max(0, (this.ghostCd[this.me] || 0) - S.time)) : (this.cdLeft || {})[this.me] || 0;
        HR.Ghost.hud(g, W / 2, H * 0.12 + 78 * sc, sc, tip == null ? null : this.name(tip), this.def.ghost ? this.def.ghostName : null, left);
      }
    }
  };
