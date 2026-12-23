// Horizon Rush – Animierte Erklärung vor jeder Runde: zeigt nacheinander, welche Taste was macht.
'use strict';

HR.HowTo = (() => {
  // Tasten: L R U D = Richtungen, A = große Aktionstaste, B = zweite Taste
  const drive = [['LR', 'lenken'], ['A', 'Gas geben'], ['B', 'bremsen']];
  const walk = [['LRUD', 'laufen']];
  const boost = [['LRUD', 'fahren'], ['A', 'Schub']];
  const G = {
    A1: drive, A2: drive, A3: drive, A5: drive.concat([['C', 'Extra einsetzen']]),
    B1: [['L', 'links abbiegen'], ['R', 'rechts abbiegen']],
    B2: [['LR', 'drehen'], ['UD', 'vor und zurück'], ['A', 'feuern']],
    B3: [['LR', 'lenken'], ['UD', 'Gas und rückwärts'], ['A', 'Stoß']],
    B4: drive, B6: [['LR', 'bewegen'], ['A', 'schubsen']],
    B7: [['L', 'links herum'], ['R', 'rechts herum']], B9: [['LR', 'Schläger bewegen']],
    B10: [['LRUD', 'ein Feld hüpfen']], C1: walk, C3: walk, C11: walk,
    C2: walk.concat([['A', 'springen']]), C4: walk.concat([['A', 'Sprint-Stoß']]),
    C5: [['LRUD', 'laufen und zielen'], ['A', 'Schneeball werfen']], C6: walk.concat([['A', 'stampfen']]),
    C7: [['A', 'halten: laufen, bei Rot loslassen']], C8: walk.concat([['A', 'halten: graben']]),
    C9: [['A', 'erst bei JETZT! drücken']], C10: [['A', 'pumpen'], ['B', 'Luft sichern']],
    C12: [['LR', 'laufen'], ['A', 'springen']], D1: [['LR', 'laufen'], ['A', 'springen, länger halten = höher']],
    E1: boost, E2: boost, E4: boost, E6: boost, E7: boost,
    E3: [['A', 'spät vor der Kante bremsen']], E5: [['LRUD', 'die gezeigte Richtung'], ['A', 'wenn A gezeigt wird']],
    E8: [['A', 'ziehen, wenn der Zeiger im grünen Feld ist']],
  };
  const KEY = { L: '←', R: '→', U: '↑', D: '↓' };

  // Beschriftung der Aktionstasten eines Spiels: [Kürzel, Text auf der Taste, Taste am Computer]
  function buttons(def) {
    if (def.kind === 'race') {
      const list = [['A', 'GAS', '↑'], ['B', 'BREMSE', '↓']];
      if (def.code === 'A5') list.push(['C', 'EXTRA', 'Leertaste']);
      return list;
    }
    const btns = def.btns || [];
    if (def.code === 'B4') return [['A', 'GAS', '↑'], ['B', 'BREMSE', '↓']];
    return btns.slice(0, 2).map((b, i) => [i ? 'B' : 'A', b[1], i ? 'Shift' : 'Leertaste']);
  }

  function box(g, x, y, w, h, r, fill, stroke, lw) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  function text(g, s, x, y, size, color, max) {
    g.font = `bold ${size}px ${HR.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(s, x, y, max);
  }

  // ein Bild zeichnen: Schritt i, t = Zeit im Schritt (0..1)
  function draw(g, W, H, def, i, t) {
    const steps = G[def.code] || walk, step = steps[i % steps.length], keys = step[0];
    const neon = HR.THEME === 'neon', on = neon ? '#18e7ff' : '#ffd23c', idle = 'rgba(255,255,255,.12)', line = 'rgba(255,255,255,.45)';
    const touch = HR.Input.touchMode, lefty = Game.settings.lefty;
    g.clearRect(0, 0, W, H);
    // welche Richtung gerade gedrückt ist: bei mehreren wechseln sie sich ab
    const dirs = [...keys].filter(k => KEY[k]), dir = dirs.length ? dirs[Math.floor(t * Math.max(2, dirs.length)) % dirs.length] : '';
    const press = k => KEY[k] ? k === dir : keys === k && (/halten/.test(step[1]) ? t > 0.1 && t < 0.85 : (t * 2) % 1 < 0.6);
    const s = 34, cy = 70, px = lefty && touch ? W - 90 : 90;
    const pos = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
    const hasDpad = steps.some(st => [...st[0]].some(k => KEY[k]));
    if (hasDpad) for (const k of 'LRUD') {
      const [dx, dy] = pos[k], used = steps.some(st => st[0].includes(k)), x = px + dx * s * 1.12, y = cy + dy * s * 1.12, p = press(k);
      g.globalAlpha = used ? 1 : 0.3;
      box(g, x - s / 2, y - s / 2 + (p ? 3 : 0), s, s, 8, p ? on : idle, p ? '#fff' : line, 2);
      text(g, KEY[k], x, y + (p ? 3 : 0), 20, p ? '#10101c' : '#fff');
      g.globalAlpha = 1;
    }
    buttons(def).forEach(([id, label, key], j) => {
      const p = press(id), dirn = lefty && touch ? -1 : 1, base = lefty && touch ? 70 : W - 70;
      const x = base - dirn * j * 92, y = cy + (p ? 3 : 0);
      if (touch) {
        g.beginPath(); g.arc(x, y, j ? 34 : 40, 0, 7); g.fillStyle = p ? on : idle; g.fill(); g.strokeStyle = p ? '#fff' : line; g.lineWidth = 2; g.stroke();
        text(g, label, x, y, 14, p ? '#10101c' : '#fff', j ? 60 : 72);
      } else {
        box(g, x - 40, y - 22, 80, 44, 8, p ? on : idle, p ? '#fff' : line, 2);
        text(g, key, x, y, 15, p ? '#10101c' : '#fff', 72);
        text(g, label, x, cy + 40, 12, 'rgba(255,255,255,.75)', 86);
      }
    });
    // Unterschrift: Taste und Wirkung
    const b = buttons(def).find(x => x[0] === keys);
    const name = b ? (touch ? b[1] : b[2]) : [...keys].map(k => KEY[k]).join(' ');
    text(g, name + '  =  ' + step[1], W / 2, H - 20, 19, on, W - 16);
  }

  return {
    steps: code => G[code],
    STEP: 1.8,
    mount(cv, def) {
      const W = 460, H = 170, dpr = Math.min(2, window.devicePixelRatio || 1), t0 = performance.now();
      cv.width = W * dpr; cv.height = H * dpr;
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = (G[def.code] || walk).length;
      const frame = now => {
        if (!cv.isConnected) return;
        const k = Math.max(0, now - t0) / 1000 / this.STEP;
        draw(g, W, H, def, Math.floor(k) % n, k % 1);
        requestAnimationFrame(frame);
      };
      draw(g, W, H, def, 0, 0.2);
      requestAnimationFrame(frame);
    },
  };
})();
