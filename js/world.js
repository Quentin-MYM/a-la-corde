// Décor 3D : piste, pont, herbe, pneus, arbres, kart
import * as THREE from '../vendor/three.module.min.js';
import { locate } from './physics.js';
export { THREE };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

function tex(size, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'), [cw, ch] = Array.isArray(size) ? size : [size, size]; c.width = cw; c.height = ch; draw(c.getContext('2d'), cw, ch);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Bande qui suit la piste entre deux décalages latéraux
export function ribbon(T, a, b, dz, opt = {}) {
  const { from = 0, count = T.N, color } = opt, pos = [], uv = [], col = [], idx = [];
  for (let q = 0; q <= count; q++) {
    const i = (from + q + T.N) % T.N;
    for (const f of [a, b]) {
      const o = f(i), n = typeof o === 'number' ? o : o[0], h = typeof o === 'number' ? dz : o[1];
      const x = T.x[i] + T.nx[i] * n, y = T.y[i] + T.ny[i] * n; pos.push(x, T.z[i] + h, -y); uv.push(x / 5, y / 5);
      if (color) { const c = color(i, q); col.push(c[0], c[1], c[2]); }
    }
    if (q < count) { const k = q * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ---------- Textures dessinées dans un canevas : rien à télécharger, quelques millisecondes au chargement ----------
// Les teintes sont relevées sur la vidéo embarquée de la vraie piste (bitume gris chaud, herbe de printemps, ciel bleu vif).
const HORIZON = '#cfe2ee', NT = 5;
const blot = (g, x, y, r, rgb, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
const wrap = (w, h, x, y, r, f) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) if (x + ox + r > 0 && x + ox - r < w && y + oy + r > 0 && y + oy - r < h) f(x + ox, y + oy); };
const clampT = t => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
const TEX = {
  asphalt: () => tex(512, (g, s) => {
    g.fillStyle = '#7b7779'; g.fillRect(0, 0, s, s);
    const c = ['#8b8688', '#6d696b', '#979193', '#615e60', '#a59f9c', '#57555a', '#868079', '#73706f'];
    for (let i = 0; i < 34000; i++) { g.fillStyle = c[i % c.length]; const r = .7 + rnd() * rnd() * 2.6; g.fillRect(rnd() * s, rnd() * s, r, r); }   // granulats
    for (let i = 0; i < 30; i++) { const x = rnd() * s, y = rnd() * s, r = 28 + rnd() * 80, d = rnd() < .55, a = .06 + rnd() * .07; wrap(s, s, x, y, r, (X, Y) => blot(g, X, Y, r, d ? '46,44,48' : '176,170,164', a)); }   // usure inégale
    g.lineCap = g.lineJoin = 'round';
    for (let i = 0; i < 4; i++) { let x = 60 + rnd() * (s - 120), y = 60 + rnd() * (s - 120), a = rnd() * 6.28; g.strokeStyle = 'rgba(44,42,46,.38)'; g.lineWidth = .9; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 12; k++) { a += (rnd() - .5) * 1.2; x = clamp(x + Math.cos(a) * 8, 6, s - 6); y = clamp(y + Math.sin(a) * 8, 6, s - 6); g.lineTo(x, y); } g.stroke(); }   // fissures fines
  }),
  grass: () => tex(512, (g, s) => {
    g.fillStyle = '#5d8530'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 46; i++) { const x = rnd() * s, y = rnd() * s, r = 30 + rnd() * 70, d = rnd() < .5; wrap(s, s, x, y, r, (X, Y) => blot(g, X, Y, r, d ? '62,94,30' : '142,164,70', .16)); }
    const c = ['#6c9438', '#527428', '#7aa240', '#466422', '#8aac4a', '#628a30', '#98b25a'];
    for (let i = 0; i < 15000; i++) { g.fillStyle = c[i % c.length]; g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 1.4, 2 + rnd() * 5); }   // brins
    g.fillStyle = 'rgba(246,246,236,.9)'; for (let i = 0; i < 110; i++) g.fillRect(rnd() * s, rnd() * s, 1.6, 1.6);   // pâquerettes
  }),
  // vibreurs et abords, tous plats, une bande par style (de haut en bas) : pavés rouges et blancs posés en rayons, béton strié à sections rouges passées,
  // blocs lisses rouges et blancs, tablier de béton beige, béton peint en rouge, béton clair. La moitié gauche et la moitié droite alternent le long de la piste.
  kerb: () => tex([256, 512], (g, w, H) => {
    const h = 64, half = w / 2, grit = (y0, n, x0 = 0, ww = w) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)'; g.fillRect(x0 + rnd() * (ww - 6), y0 + rnd() * (h - 2), 2 + rnd() * 5, 1 + rnd() * 2); } };
    const bare = (y0, x0, ww, n, rgb) => { for (let i = 0; i < n; i++) { const x = x0 + rnd() * ww, y = y0 + rnd() * h, r = 4 + rnd() * 12; g.save(); g.beginPath(); g.rect(x0, y0, ww, h); g.clip(); blot(g, x, y, r, rgb, .5); g.restore(); } };
    for (const [x0, col, jo] of [[0, '#b3382d', 'rgba(70,20,16,.45)'], [half, '#d8d4cb', 'rgba(110,104,96,.4)']]) { g.fillStyle = col; g.fillRect(x0, 0, half, h); grit(0, 900, x0, half);
      g.strokeStyle = jo; g.lineWidth = 1; g.beginPath(); for (let y = 0; y <= h; y += 8) { g.moveTo(x0, y + .5); g.lineTo(x0 + half, y + .5); for (let x = (y / 8 % 2) * 8; x < half; x += 16) { g.moveTo(x0 + x + .5, y); g.lineTo(x0 + x + .5, y + 8); } } g.stroke(); }
    g.fillStyle = '#b9b3a7'; g.fillRect(0, h, w, h); g.fillStyle = '#a8483c'; g.fillRect(0, h, half, h); bare(h, 0, half, 26, '185,179,167'); grit(h, 1500); g.fillStyle = 'rgba(40,36,32,.3)'; for (let x = 0; x < w; x += 5) g.fillRect(x, h, 1.3, h * .58);
    g.fillStyle = '#b03a30'; g.fillRect(0, 2 * h, half, h); g.fillStyle = '#cfcac0'; g.fillRect(half, 2 * h, half, h); bare(2 * h, 0, half, 9, '190,150,140'); grit(2 * h, 1300); g.fillStyle = 'rgba(40,36,32,.22)'; for (let x = half; x < w; x += 6) g.fillRect(x, 2 * h, 1.3, h); g.fillStyle = 'rgba(30,26,24,.35)'; g.fillRect(0, 2 * h, 1.5, h); g.fillRect(half, 2 * h, 1.5, h);
    g.fillStyle = '#c9bfa8'; g.fillRect(0, 3 * h, w, h); grit(3 * h, 1700); g.fillStyle = 'rgba(80,72,58,.3)'; g.fillRect(0, 3 * h, 1.5, h); g.fillRect(half, 3 * h, 1.5, h);
    g.fillStyle = '#b4574b'; g.fillRect(0, 4 * h, w, h); bare(4 * h, 0, w, 60, '188,176,164'); grit(4 * h, 1700);
    g.fillStyle = '#d6d1c0'; g.fillRect(0, 5 * h, w, h); grit(5 * h, 1700); g.fillStyle = 'rgba(80,72,58,.25)'; g.fillRect(0, 5 * h, 1.5, h);
    g.fillStyle = '#77736f'; g.fillRect(0, 6 * h, w, h); grit(6 * h, 2600); bare(6 * h, 0, w, 14, '52,50,50'); bare(6 * h, 0, w, 10, '150,140,124'); g.strokeStyle = 'rgba(30,28,28,.5)'; g.lineWidth = 1; for (let i = 0; i < 9; i++) { let x = rnd() * w, y = 6 * h + rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += 8 + rnd() * 22; y = clamp(y + (rnd() - .5) * 22, 6 * h + 1, 7 * h - 1); g.lineTo(x, y); } g.stroke(); }   // vieux goudron fendu
    g.fillStyle = '#bfae8c'; g.fillRect(0, 7 * h, w, h); grit(7 * h, 2400); bare(7 * h, 0, w, 22, '160,142,108'); bare(7 * h, 0, w, 12, '120,132,74');   // terre battue
    for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(20,20,22,${.04 + rnd() * .1})`; g.lineWidth = 1 + rnd() * 3; const y = rnd() * 7 * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + (rnd() - .5) * 8, w * .6, y + (rnd() - .5) * 8, w, y); g.stroke(); }   // gomme
  }),
  // pile de pneus en niveaux de gris, teintée ensuite pneu par pneu : à gauche le flanc de trois pneus empilés, à droite le dessus avec son trou
  tyre: () => tex([128, 64], (g, w, h) => {
    const b = h / 3; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) { const q = g.createLinearGradient(0, k * b, 0, (k + 1) * b); q.addColorStop(0, '#2c2c2c'); q.addColorStop(.16, '#a9a9a9'); q.addColorStop(.5, '#f4f4f4'); q.addColorStop(.84, '#a9a9a9'); q.addColorStop(1, '#262626'); g.fillStyle = q; g.fillRect(0, k * b, w / 2, b);
      g.fillStyle = 'rgba(0,0,0,.2)'; for (let x = 0; x < w / 2; x += 6) g.fillRect(x, k * b + b * .34, 1.5, b * .32); }
    const cx = w * .75, cy = h / 2, R = h / 2, ring = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, 6.3); g.fill(); };
    g.fillStyle = '#9a9a9a'; g.fillRect(w / 2, 0, w / 2, h); ring(R, '#b9b9b9'); ring(R * .9, '#ececec'); ring(R * .68, '#c6c6c6'); ring(R * .62, '#e2e2e2'); ring(R * .5, '#6a6a6a'); ring(R * .44, '#0c0c0c');
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * .16})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); }
  }),
  // bâche noire (bande transporteuse) : lés verticaux, bas poussiéreux
  belt: () => tex([256, 128], (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#2b2f33'); q.addColorStop(.72, '#2a2d30'); q.addColorStop(1, '#4b473f'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.1)'; g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 30, 1 + rnd() * 1.5); }
    for (let x = 0; x < w; x += 64) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 2, 0, 1.5, h); }
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, w, 3);
  }),
  conc: () => tex([256, 128], (g, w, h) => {
    g.fillStyle = '#d6d2c8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.08)' : 'rgba(60,56,50,.07)'; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 4, 1 + rnd() * 3); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,66,58,${.04 + rnd() * .1})`; g.fillRect(rnd() * w, 0, 1 + rnd() * 5, h * (.3 + rnd() * .7)); }   // coulures
    g.fillStyle = 'rgba(60,56,50,.25)'; for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 1.5, h);
  }),
  // clôtures, une bande par type : grillage rigide vert, fils sur piquets de bois, filet de chantier vert, piquets bas
  fence: () => tex([64, 256], (g, w) => { const h = 64;
    g.fillStyle = 'rgba(46,92,58,.5)'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h); g.fillStyle = 'rgba(46,92,58,.85)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 2); g.fillStyle = '#2c5636'; g.fillRect(0, 0, 4, h); g.fillRect(0, 0, w, 3);
    g.fillStyle = 'rgba(150,150,146,.75)'; for (const y of [12, 32, 52]) g.fillRect(0, h + y, w, 1.2); g.fillStyle = '#6b5d4c'; g.fillRect(0, h + 3, 5, h - 3);
    g.fillStyle = 'rgba(64,170,84,.42)'; g.fillRect(0, 2 * h + 8, w, h - 8); g.fillStyle = 'rgba(40,140,62,.6)'; for (let x = 0; x < w; x += 3) g.fillRect(x, 2 * h + 8, 1, h - 8); for (let y = 8; y < h; y += 3) g.fillRect(0, 2 * h + y, w, 1); g.fillStyle = '#b9b6a8'; g.fillRect(0, 2 * h + 2, 2.5, h - 2);
    g.fillStyle = 'rgba(120,120,116,.55)'; for (const y of [20, 44]) g.fillRect(0, 3 * h + y, w, 1); g.fillStyle = '#3d332a'; g.fillRect(0, 3 * h + 4, 4, h - 4); }),
  // bardage clair à nervures, teinté par la couleur de chaque bâtiment
  // bandeaux des barrières : en haut vert à flèches, en bas rouge et blanc à chevrons
  band: () => tex([256, 128], (g, w, h) => { g.fillStyle = '#35b233'; g.fillRect(0, 0, w, 64); g.fillStyle = '#141516'; g.fillRect(0, 0, 10, 64); g.fillRect(124, 0, 8, 64); g.fillStyle = '#e9f3e4';
    for (const x of [50, 178]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 26, 20); g.lineTo(x + 26, 12); g.lineTo(x + 44, 32); g.lineTo(x + 26, 52); g.lineTo(x + 26, 44); g.lineTo(x, 44); g.fill(); }
    g.fillStyle = '#f1efe9'; g.fillRect(0, 64, w, 64); g.fillStyle = '#c9211d'; g.fillRect(0, 64, 128, 64); g.lineWidth = 7; g.lineJoin = 'miter';
    for (const [x0, c] of [[34, '#f1efe9'], [162, '#c9211d']]) { g.strokeStyle = c; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x0 + k * 22, 78); g.lineTo(x0 + 14 + k * 22, 96); g.lineTo(x0 + k * 22, 114); g.stroke(); } }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * .07})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1); } }),
  // murs de la halle, une travée par répétition : en haut bardage clair nervuré et poteau sombre, en bas parpaings surmontés d'un bandeau translucide
  hall: () => tex([256, 512], (g, w, H) => { const h = 256;
    g.fillStyle = '#c9c4b3'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.09)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x + 4, 0, 2, h); }
    const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(0,0,0,.34)'); sh.addColorStop(.3, 'rgba(0,0,0,.08)'); sh.addColorStop(1, 'rgba(0,0,0,.2)'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
    g.fillStyle = '#232528'; g.fillRect(0, 0, 9, h); g.fillRect(0, 118, w, 4); g.fillStyle = '#b5261e'; g.fillRect(120, 196, 9, 20); g.fillStyle = '#e8e6df'; g.fillRect(118, 184, 13, 9);
    g.fillStyle = '#8f8e87'; g.fillRect(0, h, w, h); for (let r = 0; r < 12; r++) for (let x = (r & 1) * -32; x < w; x += 64) { const v = 132 + rnd() * 26; g.fillStyle = `rgb(${v},${v},${v - 6})`; g.fillRect(x + 1, h + 108 + r * 12.4, 62, 11.2); }
    const q = g.createLinearGradient(0, h, 0, h + 106); q.addColorStop(0, '#aab4ad'); q.addColorStop(.25, '#f3f7f0'); q.addColorStop(1, '#dfe8dd'); g.fillStyle = q; g.fillRect(0, h, w, 106);
    g.fillStyle = '#232528'; g.fillRect(0, h, 9, h); g.fillRect(0, h + 104, w, 5); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, h + 236, w, 20); }),
  // sous-face du toit : tôle claire nervurée, plaques translucides en quinconce, rampe de néons
  roof: () => tex(256, (g, s) => { g.fillStyle = '#9da19f'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 8) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, 0, 2, s); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 4, 0, 2, s); }
    for (const [x, y, ww, hh] of [[34, 22, 62, 96], [162, 138, 62, 96]]) { const q = g.createRadialGradient(x + ww / 2, y + hh / 2, 6, x + ww / 2, y + hh / 2, 86); q.addColorStop(0, 'rgba(255,255,250,.5)'); q.addColorStop(1, 'rgba(255,255,250,0)'); g.fillStyle = q; g.fillRect(x - 40, y - 40, ww + 80, hh + 80); g.fillStyle = '#f6f9f3'; g.fillRect(x, y, ww, hh); g.fillStyle = 'rgba(120,130,125,.35)'; g.fillRect(x, y + hh / 2 - 1, ww, 2); }
    g.fillStyle = '#fffef2'; g.fillRect(150, 40, 8, 58); g.fillRect(22, 168, 8, 58); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, s, 3); g.fillRect(0, 127, s, 3); }),
  clad: () => tex(64, (g, s) => { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += 8) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, 0, 1.5, s); g.fillStyle = 'rgba(0,0,0,.035)'; g.fillRect(x + 1.5, 0, 2, s); } for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * .05})`; g.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 6, 4 + rnd() * 20); } }),
  // cinq arbres : deux feuillus encore nus avec leurs bourgeons (fin mars), un feuillu déjà vert, un persistant sombre, un palmier
  trees: () => clampT(tex([1280, 512], (g, w, h) => {
    const cw = w / NT; g.lineCap = 'round';
    const twig = (x, y, a, len, wd, d, bud) => {
      const x2 = x + Math.cos(a) * len, y2 = y - Math.sin(a) * len; g.lineWidth = Math.max(1.3, wd); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
      if (d <= 0 || len < 6) { if (bud) { g.fillStyle = bud[(rnd() * bud.length) | 0]; g.beginPath(); g.arc(x2, y2, 3 + rnd() * 6, 0, 6.3); g.fill(); } return; }
      const n = 2 + (rnd() < .45 ? 1 : 0); for (let k = 0; k < n; k++) twig(x2, y2, a + (k - (n - 1) / 2) * (.5 + rnd() * .3) + (rnd() - .5) * .3, len * (.66 + rnd() * .16), wd * .68, d - 1, bud);
    };
    const cell = (k, f) => { g.save(); g.beginPath(); g.rect(k * cw + 2, 2, cw - 4, h - 4); g.clip(); f(k * cw + cw / 2); g.restore(); };
    cell(0, cx => { g.strokeStyle = '#62584d'; twig(cx, h - 2, 1.57, h * .2, 9, 7, ['rgba(150,172,72,.5)', 'rgba(176,188,92,.42)', 'rgba(124,152,62,.5)']); });
    cell(1, cx => { g.strokeStyle = '#675c50'; twig(cx, h - 2, 1.62, h * .17, 7.5, 7, ['rgba(170,160,104,.36)', 'rgba(146,150,86,.32)', 'rgba(190,180,120,.28)']); });
    cell(2, cx => { g.strokeStyle = '#463c30'; twig(cx, h - 2, 1.57, h * .22, 12, 4, null); const c = ['rgba(88,124,46,.9)', 'rgba(108,144,54,.9)', 'rgba(72,104,40,.9)', 'rgba(128,156,66,.85)']; for (let i = 0; i < 520; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()), x = cx + Math.cos(a) * r * cw * .44, y = h * .4 + Math.sin(a) * r * h * .34; g.fillStyle = c[i % 4]; g.beginPath(); g.arc(x, y, 7 + rnd() * 11, 0, 6.3); g.fill(); } });
    cell(3, cx => { g.fillStyle = '#3f352b'; g.fillRect(cx - 5, h * .8, 10, h * .2); const c = ['rgba(40,66,38,.95)', 'rgba(52,78,44,.95)', 'rgba(32,54,32,.95)']; for (let i = 0; i < 420; i++) { const t = rnd(), y = h * (.08 + t * .8), x = cx + (rnd() - .5) * cw * (.16 + t * .62); g.fillStyle = c[i % 3]; g.beginPath(); g.arc(x, y, 6 + rnd() * 9, 0, 6.3); g.fill(); } });
    cell(4, cx => { g.strokeStyle = '#4a3a2b'; g.lineWidth = 15; g.beginPath(); g.moveTo(cx - 4, h - 2); g.quadraticCurveTo(cx + 8, h * .6, cx, h * .3); g.stroke(); const c = ['#4f7a34', '#3f6a2c', '#6a8f3e', '#55803a'];
      for (let k = 0; k < 15; k++) { const a = -3.5 + k * .27 + (rnd() - .5) * .15, L = cw * (.34 + rnd() * .1), ex = cx + Math.cos(a) * L, ey = h * .3 + Math.sin(a) * L * .55 + L * .5, mx = cx + Math.cos(a) * L * .55, my = h * .3 + Math.sin(a) * L * .7 - L * .15; g.strokeStyle = c[k % 4];
        for (let t = 0; t <= 1; t += .05) { const x = (1 - t) ** 2 * cx + 2 * t * (1 - t) * mx + t * t * ex, y = (1 - t) ** 2 * h * .3 + 2 * t * (1 - t) * my + t * t * ey, l = 16 * (1 - t * .6); g.lineWidth = 3.2; g.beginPath(); g.moveTo(x - l * .35, y - l * .3); g.lineTo(x, y); g.lineTo(x + l * .35, y + l); g.stroke(); } }
      g.fillStyle = '#8a9a45'; g.beginPath(); g.arc(cx, h * .3, 11, 0, 6.3); g.fill(); });
  })),
  // sous-bois : une bande de broussailles au pied des arbres, découpée en haut
  hedge: () => { const t = tex([512, 128], (g, w, h) => { const c = ['#3e5a2c', '#4b6a33', '#34502a', '#586f3a', '#4a5a30', '#62783e']; for (let i = 0; i < 3200; i++) { const x = rnd() * w, y = h * (.2 + rnd() * .85) - (rnd() < .2 ? rnd() * h * .12 : 0), r = 3 + rnd() * 6; g.fillStyle = c[i % c.length]; for (const ox of [-w, 0, w]) { g.beginPath(); g.arc(x + ox, y, r, 0, 6.3); g.fill(); } } }); t.wrapT = THREE.ClampToEdgeWrapping; return t; },
  // lointain : la ligne d'arbres et de toits qui ferme l'horizon, déjà voilée par l'air
  far: () => { const t = tex([1024, 64], (g, w, h) => { for (let i = 0; i < 520; i++) { const x = rnd() * w, r = 5 + rnd() * 13, y = h - rnd() * rnd() * h * .62, v = rnd(); g.fillStyle = `rgb(${96 + v * 26 | 0},${118 + v * 22 | 0},${98 + v * 18 | 0})`; for (const ox of [-w, 0, w]) { g.beginPath(); g.ellipse(x + ox, y, r * 1.5, r, 0, 0, 6.3); g.fill(); } } g.fillStyle = '#6f8a6c'; g.fillRect(0, h * .72, w, h * .28); }); t.wrapT = THREE.ClampToEdgeWrapping; return t; },
  // ciel d'éclaircies : bleu franc au zénith, pâle à l'horizon, cumulus épars
  sky: () => { const t = tex([1024, 256], (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#3f8be0'); q.addColorStop(.45, '#6fb6f8'); q.addColorStop(.8, '#a9d2ee'); q.addColorStop(.9, HORIZON); q.addColorStop(1, HORIZON); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { const el = .06 + rnd() * rnd() * .6, y = h * (.9 - el * .88), sc = .3 + el * 1.3, x = rnd() * w, n = 7 + (rnd() * 8 | 0), len = (26 + rnd() * 50) * sc, P = [];
      for (let k = 0; k < n; k++) P.push([(rnd() - .5) * len, 0, (7 + rnd() * 11) * sc, 0]); for (let k = 0; k < n * 2; k++) P.push([(rnd() - .5) * len, rnd() * 6 * sc, (6 + rnd() * 10) * sc, 1]);
      for (const ox of [-w, 0, w]) for (const [dx, dy, r, top] of P) top ? blot(g, x + ox + dx, y - r * .35 - dy, r, '255,255,255', .5) : blot(g, x + ox + dx, y + r * .25, r * 1.25, '150,170,190', .22); }
  }); t.wrapT = THREE.ClampToEdgeWrapping; return t; },
};

// Assemble plusieurs géométries (mêmes attributs) en une seule : un seul appel de dessin pour tout un type d'objet
function merge(list) {
  const out = new THREE.BufferGeometry(), idx = []; let base = 0;
  for (const n of Object.keys(list[0].attributes)) { const sz = list[0].attributes[n].itemSize, a = new Float32Array(list.reduce((s, g) => s + g.attributes[n].array.length, 0)); let o = 0; for (const g of list) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; } out.setAttribute(n, new THREE.BufferAttribute(a, sz)); }
  for (const g of list) { const c = g.attributes.position.count; if (g.index) for (const k of g.index.array) idx.push(k + base); else for (let k = 0; k < c; k++) idx.push(base + k); base += c; g.dispose(); }
  out.setIndex(idx); return out;
}
// ---------- Porsche 911 type G (1974-1989) ----------
// Profil fuyant, phares ronds au bout des ailes, gros pare-chocs, jantes à cinq branches, bandeau rouge à l'arrière.
// Rend deux géométries dans le repère de l'auto (x vers l'avant, y vers le haut, z vers la droite) : ce qui brille et ce qui est mat.
function car911(body = 0x0a0a0c) {
  const G = [], M = [], K = new THREE.Color(), GLASS = 0x2a3942, CHROME = 0xc9ccd0, RUBBER = 0x141416;
  const put = (L, g, col, x = 0, y = 0, z = 0) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); const n = g.attributes.position.count, a = new Float32Array(n * 3), f = typeof col === 'function'; for (let i = 0; i < n; i++) { K.set(f ? col(Math.floor(i / 6)) : col); a[i * 3] = K.r; a[i * 3 + 1] = K.g; a[i * 3 + 2] = K.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.translate(x, y, z); L.push(g); return g; };
  // peau tendue entre des couples [x, points [y, z]] rangés de l'avant vers l'arrière ; col(couple, panneau) donne la teinte de chaque panneau
  const loft = (rings, col, open) => { const n = rings[0][1].length, m = open ? n - 1 : n, pos = [], idx = [];
    for (const [x, pts] of rings) for (const [y, z] of pts) pos.push(x, y, z);
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); put(G, g, q => col(Math.floor(q / m), q % m)); };
  // caisse : coupes arrondies, fermées aux deux bouts
  // f : hauteur des ailes au-dessus du capot (les ailes d'une 911 dépassent, le capot plonge entre elles)
  const ring = (x, yb, yt, hw, f = 0, k = 1) => [x, Array.from({ length: 16 }, (_, q) => { const t = (q + .5) / 8 * Math.PI, c = Math.cos(t), s = Math.sin(t), u = Math.abs(c) ** .5; return [(yb + yt) / 2 + (yt - yb) / 2 * k * Math.sign(s) * Math.abs(s) ** .5 + (s > 0 ? f * k * Math.exp(-(((u - .8) / .22) ** 2)) : 0), hw * k * Math.sign(c) * u]; })];
  const S = [[2.145, .37, .56, .66], [2.06, .27, .60, .76], [2.0, .25, .615, .78], [1.95, .24, .63, .79, .18], [1.85, .22, .66, .795, .17], [1.17, .20, .76, .805, .12], [.78, .19, .86, .80, .05], [0, .19, .90, .80], [-.70, .19, .92, .81], [-1.10, .20, .93, .835], [-1.60, .23, .92, .82], [-2.0, .30, .82, .77], [-2.145, .38, .60, .69]];
  loft([ring(...S[0], 0, 0), ...S.map(s => ring(...s)), ring(...S[S.length - 1], 0, 0)], () => body);
  // pavillon : pare-brise, toit, lunette et vitres de custode
  const gh = (x, yt, ht, hb) => [x, [[.86, hb], [Math.max(.86, yt - .11), ht + .05], [yt, ht - .09], [yt, .09 - ht], [Math.max(.86, yt - .11), -ht - .05], [.86, -hb]]];
  loft([gh(.76, .93, .60, .70), gh(.20, 1.27, .56, .72), gh(-.12, 1.32, .56, .73), gh(-.62, 1.28, .55, .73), gh(-1.02, 1.17, .52, .73), gh(-1.36, 1.04, .48, .71), gh(-1.98, .84, .42, .64)],
    (i, j) => j === 2 ? (i === 0 || i === 3 || i === 4 ? GLASS : body) : j === 0 || j === 4 ? (i < 4 ? GLASS : body) : body, true);
  for (const s of [-1, 1]) {
    put(G, new THREE.CircleGeometry(.108, 14).rotateY(Math.PI / 2).rotateZ(.28), CHROME, 1.992, .69, s * .615); put(G, new THREE.CircleGeometry(.088, 14).rotateY(Math.PI / 2).rotateZ(.28), 0xdfe7ea, 1.997, .69, s * .615);   // phares ronds au bout des ailes
    put(G, new THREE.BoxGeometry(.02, .05, .2), 0xe08a2c, 2.15, .5, s * .5);                                   // clignotants dans le pare-chocs
    put(G, new THREE.BoxGeometry(1.72, .016, .012), CHROME, -.12, .9, s * .735);                               // jonc au bas des vitres
    put(G, new THREE.BoxGeometry(.1, .07, .05), body, .6, .97, s * .83);                                       // rétroviseurs
    put(G, new THREE.BoxGeometry(.04, .1, .15), 0xe08a2c, -2.075, .71, s * .62);                                 // clignotants arrière
    for (const [x, hw] of [[1.17, .805], [-1.1, .835]]) { const zc = hw - .085, flip = g => s < 0 ? g.rotateY(Math.PI) : g, zf = s * (zc + .101);   // roues : pneu, jante à cinq branches
      put(M, new THREE.CylinderGeometry(.31, .31, .2, 16).rotateX(Math.PI / 2), RUBBER, x, .31, s * zc);
      put(G, flip(new THREE.CircleGeometry(.205, 16)), CHROME, x, .31, zf); put(G, flip(new THREE.CircleGeometry(.155, 14)), 0x0c0c0e, x, .31, zf + s * .002);
      for (let k = 0; k < 5; k++) put(G, flip(new THREE.PlaneGeometry(.13, .058).translate(.097, 0, 0).rotateZ(k * 1.2566 + .3)), CHROME, x, .31, zf + s * .004);
      put(G, flip(new THREE.CircleGeometry(.05, 8)), CHROME, x, .31, zf + s * .006); }
  }
  put(M, new THREE.BoxGeometry(.02, .045, 1.3), RUBBER, 2.156, .47, 0); put(M, new THREE.BoxGeometry(.02, .045, 1.32), RUBBER, -2.156, .49, 0);   // bourrelets de pare-chocs
  put(G, new THREE.BoxGeometry(.012, .11, .5), 0xecece6, 2.16, .4, 0); put(G, new THREE.BoxGeometry(.012, .11, .5), 0xecece6, -2.166, .49, 0);       // plaques
  put(G, new THREE.BoxGeometry(.04, .1, 1.08), 0xa3120f, -2.075, .71, 0);                                                                            // bandeau rouge entre les feux
  put(M, new THREE.BoxGeometry(.34, .012, .62).rotateZ(.31), 0x1b1b1d, -1.67, .952, 0);                                                               // grille du capot moteur
  put(G, new THREE.CylinderGeometry(.035, .035, .1, 8).rotateZ(Math.PI / 2), CHROME, -2.16, .3, .42);                                              // sortie d'échappement
  return { gloss: merge(G), matte: merge(M) };
}

// Bande le long de la piste. prof(i, q) rend la coupe en travers : une liste de points [décalage latéral, hauteur au-dessus de la piste, v].
// u = distance parcourue / us ; avec us = 0 la texture est posée à plat sur le monde (bitume).
function strip(T, from, count, prof, o = {}) {
  const { us = 1, color, alpha } = o, N = T.N, P = [], U = [], C = [], I = []; let np = 0;
  for (let q = 0; q <= count; q++) {
    const i = ((from + q) % N + N) % N, pr = prof(i, q); np = pr.length;
    for (const [n, h, v] of pr) { const x = T.x[i] + T.nx[i] * n, y = T.y[i] + T.ny[i] * n; P.push(x, T.z[i] + h, -y); if (us) U.push(q * T.ds / us, v); else U.push(x / 5, y / 5); if (color) C.push(...color(i, q, n, v)); }
    if (q < count) for (let k = 0; k < np - 1; k++) { const a = q * np + k; I.push(a, a + 1, a + np, a + 1, a + np + 1, a + np); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(C, alpha ? 4 : 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// Le décor suit une table D (voir decor.js) : barrières, vibreurs, îlots de pneus, bâtiments, bois… relevés sur la vidéo de la vraie piste,
// repérés par le mètre de piste et le côté (L = à gauche du pilote, R = à droite). Sans table, on retombe sur un décor générique.
export function buildWorld(T, line, corners, D = {}) {
  seed = 11;
  const root = new THREE.Group(), { N } = T, cache = {}, tx = k => cache[k] ||= TEX[k](), und3 = [], add = (g, m) => { const o = new THREE.Mesh(g, m); root.add(o); return o; };
  const gap = (i, c) => { if (c < 0) return 1e9; const d = Math.abs(i - c); return Math.min(d, N - d) * T.ds; };
  const two = { side: THREE.DoubleSide }, ix = i => ((Math.round(i) % N) + N) % N, U = T.bridge ? T.bridge.up : -1, Dn = T.bridge ? T.bridge.low : -1, sg = s => s === 'L' ? 1 : -1;
  // piste couverte : D.indoor décrit la halle. Son emprise suit la piste : hb = murs (mètres), He = hauteur à l'égout, Hr = au faîtage (le long du grand axe est-ouest)
  const over = [], IN = D.indoor || null, hb = IN && (() => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); y0 = Math.min(y0, T.y[i]); y1 = Math.max(y1, T.y[i]); }
    const w = 3.6 + (IN.pad ?? 2.4); return { x0: x0 - w - (IN.west ?? 0), x1: x1 + w, y0: y0 - w, y1: y1 + w, yc: (y0 + y1) / 2, He: IN.eave ?? 6.2, Hr: IN.ridge ?? 8.6 }; })();
  const roofZ = y => hb.He + (hb.Hr - hb.He) * (1 - Math.abs(y - hb.yc) / ((hb.y1 - hb.y0) / 2));
  root.userData.tex = cache;
  const m4 = new THREE.Matrix4(), cc = new THREE.Color(), S3c = new THREE.Color(), grey = new THREE.Color(0x77736c), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), V3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const at = (px, py) => [(px - 680) * .0937, -(py - 720) * .0937];   // point de la photo aérienne → mètres
  // --- terrain ---
  const X0 = -110, X1 = 110, Y0 = -115, Y1 = 115, st = 1.25, nx = Math.round((X1 - X0) / st), ny = Math.round((Y1 - Y0) / st);
  const cell = {}, key = (x, y) => Math.floor(x / 10) + '_' + Math.floor(y / 10);
  for (let i = 0; i < N; i++) (cell[key(T.x[i], T.y[i])] ||= []).push(i);
  const near = (x, y) => { const o = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = cell[(Math.floor(x / 10) + a) + '_' + (Math.floor(y / 10) + b)]; if (c) o.push(...c); } return o; };
  const ground = (x, y) => {
    let sw = 0, sz = 0, md = 99;
    for (const i of near(x, y)) {
      if (gap(i, U) < 6) continue;
      const dx = x - T.x[i], dy = y - T.y[i], n = dx * T.nx[i] + dy * T.ny[i], l = dx * T.tx[i] + dy * T.ty[i];
      const e = Math.max(0, n > 0 ? n - T.wl[i] : -n - T.wr[i]), d = Math.hypot(e, Math.max(0, Math.abs(l) - .6)); if (d > 10) continue;
      const w = 1 / (Math.max(0, d - 1) ** 2 + .02) ** 2; sw += w; sz += w * T.z[i]; md = Math.min(md, d);
    }
    if (!sw) return 0; const f = clamp((9 - md) / 7, 0, 1); return sz / sw * f * f * (3 - 2 * f);
  };
  // ce qu'on a sous les pieds en (x, y) : la piste si on est dessus (au croisement, la branche la plus proche de zref), sinon l'herbe
  const surfZ = (x, y, zref = 0) => { let best = null, bd = 9; for (const k of near(x, y)) { const dx = x - T.x[k], dy = y - T.y[k], l = Math.abs(dx * T.tx[k] + dy * T.ty[k]), v = dx * T.nx[k] + dy * T.ny[k]; if (l < .75 && v < T.wl[k] + .25 && v > -T.wr[k] - .25) { const d = Math.abs(T.z[k] - zref); if (d < bd) { bd = d; best = T.z[k]; } } } return best ?? ground(x, y) - .1; };
  const onTrack = (x, y) => { for (const k of near(x, y)) { const dx = x - T.x[k], dy = y - T.y[k], l = Math.abs(dx * T.tx[k] + dy * T.ty[k]), v = dx * T.nx[k] + dy * T.ny[k]; if (l < .8 && v < T.wl[k] + .3 && v > -T.wr[k] - .3) return true; } return false; };
  // y a-t-il une autre branche de la piste, plus basse, sous ce point (le passage sous le pont) ?
  const below = (x, y, z) => { for (const k of near(x, y)) { if (z - T.z[k] < 1.2) continue; const dx = x - T.x[k], dy = y - T.y[k], v = dx * T.nx[k] + dy * T.ny[k]; if (Math.abs(dx * T.tx[k] + dy * T.ty[k]) < .8 && v < T.wl[k] + 1 && v > -T.wr[k] - 1) return true; } return false; };
  const sideXY = (i0, side, off) => { const i = ix(i0), s = sg(side), n = s * ((s > 0 ? T.wl : T.wr)[i] + off); return [T.x[i] + T.nx[i] * n, T.y[i] + T.ny[i] * n, i, Math.atan2(T.ty[i], T.tx[i])]; };
  const earth = (D.earth || []).map(([i0, side, off, r, dark]) => [...sideXY(i0, side, off).slice(0, 2), r, dark]);
  if (IN) {   // dalle de la halle : un seul rectangle, bitume sombre
    const g = new THREE.BufferGeometry(), a = hb.x0 - 1, b = hb.x1 + 1, c = hb.y0 - 1, d = hb.y1 + 1, z = -.06;
    g.setAttribute('position', new THREE.Float32BufferAttribute([a, z, -c, b, z, -c, b, z, -d, a, z, -d], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([a / 6, c / 6, b / 6, c / 6, b / 6, d / 6, a / 6, d / 6], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
    add(g, lam(new THREE.Color().setScalar((D.dark ?? 1) * .93), { map: tx('asphalt') }));
  } else {
  const gp = [], gu = [], gc = [], gi = [];
  for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) {
    const x = X0 + a * st, y = Y0 + b * st; gp.push(x, ground(x, y) - .1, -y); gu.push(x / 7, y / 7);
    const v = .9 + .09 * Math.sin(x * .13 + Math.sin(y * .09) * 2) + .06 * Math.sin(y * .21 + x * .05), dry = clamp(Math.sin(x * .07 + 2) * Math.sin(y * .06 + 1) * 1.3, 0, 1);
    let e = 0, dk = 0; for (const [ex, ey, er, dark] of earth) { const d = Math.hypot(x - ex, y - ey); if (d < er) { const f = (1 - d / er) ** .6 * (.75 + .25 * Math.sin(x * 2.1 + y * 1.7)); dark ? dk = Math.max(dk, f) : e = Math.max(e, f); } }
    gc.push(v * (1 + .13 * dry) * (1 + 1.05 * e) * (1 - .42 * dk), v * (1 + .03 * dry) * (1 + .36 * e) * (1 - .5 * dk), v * (1 - .06 * dry) * (1 + .95 * e) * (1 - .45 * dk));
    if (a < nx && b < ny) { const k = b * (nx + 1) + a; gi.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3)); gg.setIndex(gi); gg.computeVertexNormals();
  add(gg, lam(0xffffff, { map: tx('grass'), vertexColors: true }));
  const far = add(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), lam(0x5f8732)); far.position.y = -1.3;
  }
  // --- ombres portées, posées au sol : le soleil est au sud-ouest, assez haut, comme sur la vidéo ---
  const SH = [-.36, .74], shad = [];   // le soleil est au sud-sud-est, à 40° : les ombres partent vers le nord-nord-ouest
  const shadow = pts => { if (IN || pts.length < 2) return; const P = [], I = [], flat = []; pts.forEach(([x, y, h, z0], q) => { const x2 = x + SH[0] * h, y2 = y + SH[1] * h, za = surfZ(x, y, z0), zb = surfZ(x2, y2, z0); flat.push(Math.abs(zb - za) < .5); P.push(x, za + .03, -y, x2, zb + .03, -y2); }); for (let q = 0; q < pts.length - 1; q++) if (flat[q] && flat[q + 1]) { const a = q * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } if (!I.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); shad.push(g); };
  // --- piste : bitume nuancé (reprises plus sombres, bords poussiéreux, ombre du pont) ---
  const tone = new Float32Array(N).fill(D.dark ?? 1); for (const [a, b, f] of D.tone || []) for (let q = a; q <= b; q++) tone[ix(q)] *= f;
  const shadeAt = i => { if (Dn < 0) return 0; let d = i - (Dn + 1.2); if (d > N / 2) d -= N; if (d < -N / 2) d += N; return clamp((4.6 - Math.abs(d * T.ds)) / 1.1, 0, 1); };
  const lat = i => { const a = T.wl[i], b = T.wr[i], o = [a + .45, a + .1, a - .55]; for (let k = 1; k <= 4; k++) o.push(a - .55 - k / 5 * (a + b - 1.1)); o.push(-b + .55, -b - .1, -b - .45); return o; };
  add(strip(T, 0, N, i => lat(i).map(n => [n, Math.abs(n) > Math.max(T.wl[i], T.wr[i]) ? -.012 : 0, 0]), { us: 0, color: (i, q, n) => {
    const v = tone[i] * (1 + .035 * Math.sin(i * .043 + 1.3) + .02 * Math.sin(i * .19 + n * .8)), e = Math.min(T.wl[i] - n, T.wr[i] + n), du = clamp(1 - e / .6, 0, 1), sa = clamp(-e / .3, 0, 1), sh = shadeAt(i);
    return [v * (1 + .07 * du + .2 * sa) * (1 - .6 * sh), v * (1 + .055 * du + .13 * sa) * (1 - .55 * sh), v * (1 + .02 * du - .04 * sa) * (1 - .44 * sh)]; } }), lam(0xffffff, { map: tx('asphalt'), vertexColors: true, ...two }));
  // lignes blanches de rive, un peu passées
  const white = lam(0xffffff, { ...two, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), lw = D.lineW ?? .13, wc = i => { const v = (.8 + .12 * Math.sin(i * .7) + .06 * Math.sin(i * 2.3)) * (1 - .5 * shadeAt(i)); return [v, v, v * .97]; };
  add(merge([strip(T, 0, N, i => [[T.wl[i] + .04, .012, 0], [T.wl[i] + .04 - lw, .012, 1]], { color: wc }), strip(T, 0, N, i => [[-T.wr[i] - .04 + lw, .012, 0], [-T.wr[i] - .04, .012, 1]], { color: wc })]), white);
  // gomme déposée sur la trajectoire, là où les karts appuient
  if (line?.off) {
    const load = new Float32Array(N); for (let i = 0; i < N; i++) load[i] = clamp(line.v[i] ** 2 * Math.abs(line.k[i]) / 9, 0, 1);
    const sm = i => { let s = 0; for (let k = -4; k <= 4; k++) s += load[(i + k + N) % N]; return s / 9; }, lim = (i, n) => clamp(n, -T.wr[i] - .2, T.wl[i] + .2);
    add(strip(T, 0, N, i => [[-.8, 0], [-.32, 1], [.32, 1], [.8, 0]].map(([d, v]) => [lim(i, line.off[i] + d), .008, v]), { alpha: true, color: (i, q, n, v) => [1, 1, 1, v ? (.05 + .26 * sm(i)) * (1 - .6 * shadeAt(i)) : 0] }),
      new THREE.MeshBasicMaterial({ color: 0x151517, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  }
  // --- vibreurs et tabliers : [de, à, côté, largeur, style, { apron: largeur du tablier derrière, ap: son style, off: recul }] ---
  const KROW = { brick: 0, groove: 1, block: 2, apron: 3, red: 4, pale: 5, tar: 6, sand: 7 }, KU = { brick: 3, groove: 5, block: 4, apron: 4, red: 4, pale: 4, tar: 5, sand: 5 }, kv = (row, v) => 1 - (row + .06 + .88 * v) / 8;
  const kerbs = D.kerbs || (IN ? [] : corners.map(c => [c.a - 7, c.a + 7, c.dir > 0 ? 'L' : 'R', .55])), kg = [];
  if (IN && !D.kerbs) { const red = [], wh = [], pm = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    for (const c of corners) { const s = c.dir > 0 ? 1 : -1, W = s > 0 ? T.wl : T.wr, len = clamp(Math.round(c.len * .55), 12, 22), a = c.a - len / 2, cr = q => Math.sin(Math.PI * clamp(q / len, 0, 1)) ** .6;
      red.push(strip(T, ix(a), len, (i, q) => [[s * (W[i] + .42), .011, kv(4, 0)], [s * (W[i] - 1.3 * cr(q)), .011, kv(4, 1)]], { us: 4 }));
      wh.push(strip(T, ix(a), len, (i, q) => { const n = W[i] - 1.3 * cr(q); return [[s * n, .013, 0], [s * (n - .1), .013, 1]]; })); }
    if (red.length) { add(merge(red), lam(0xf2e6e2, { map: tx('kerb'), ...pm, ...two })); add(merge(wh), lam(0xe6e3da, { ...pm, ...two })); }
    // grille de départ : emplacements jaunes en quinconce après la ligne
    const [ga, gb] = IN.grid || [4, 40], P = [], I = []; for (let q = ga, k = 0; q < gb; q += 4.5, k++) { const i = ix(q), sd = k & 1 ? -1 : 1;
      for (const [n0, n1, t0, t1] of [[.5, 2.5, 0, .12], [.5, .62, -1.7, 0], [2.38, 2.5, -1.7, 0]]) { const b = P.length / 3; for (const [n, t] of [[n0, t0], [n1, t0], [n1, t1], [n0, t1]]) P.push(T.x[i] + T.nx[i] * sd * n + T.tx[i] * t, .014, -(T.y[i] + T.ny[i] * sd * n + T.ty[i] * t)); I.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, lam(0xe9c531, { ...pm, ...two })); }
  for (const [a, b, side, w = .6, style = 'brick', o = {}] of kerbs) { const s = sg(side), W = s > 0 ? T.wl : T.wr, len = Math.max(2, b - a), ta = q => Math.min(1, (q + .4) / 2.5, (len - q + .4) / 2.5), row = KROW[style] ?? 0, n0 = i => W[i] + .04 + (o.off || 0);
    kg.push(strip(T, ix(a), len, (i, q) => { const wq = w * ta(q), n = n0(i); return [[s * n, .014, kv(row, 0)], [s * (n + wq * .5), .04, kv(row, .5)], [s * (n + wq), .045, kv(row, 1)], [s * (n + wq + .06), -.12, kv(row, 1)]]; }, { us: KU[style] || 3 }));
    if (o.apron) { const r2 = KROW[o.ap || 'apron'], cr = q => Math.sin(Math.PI * clamp(q / len, 0, 1)) ** .7; kg.push(strip(T, ix(a), len, (i, q) => { const e = n0(i) + w * ta(q), wa = o.apron * cr(q); return [[s * (e - .03), .043, kv(r2, 0)], [s * (e + wa * .5), .042, kv(r2, .5)], [s * (e + wa), .04, kv(r2, 1)], [s * (e + wa + .06), -.12, kv(r2, 1)]]; }, { us: 4 })); } }
  if (kg.length) add(merge(kg), lam(0xffffff, { map: tx('kerb'), ...two }));
  // ligne de départ : deux traits blancs en travers (la vraie piste n'a pas de damier)
  { const w = T.wl[0] + T.wr[0], o = (T.wl[0] - T.wr[0]) / 2, a = Math.atan2(T.ty[0], T.tx[0]), g = merge([-.21, .21].map(d => new THREE.PlaneGeometry(.17, w).translate(d, 0, 0)));
    const m = add(g, lam(0xe6e3da, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.set(-Math.PI / 2, 0, a); m.position.set(T.x[0] + T.nx[0] * o, T.z[0] + .02, -(T.y[0] + T.ny[0] * o)); }
  // --- barrières : piles de pneus, bâches, murets, grillages ---
  const offAt = (off, f) => Array.isArray(off) ? off[0] + (off[1] - off[0]) * f : off;
  const stacks = { 1: [], 2: [], 3: [], 4: [] }, PAL = { r: 0xb7281f, w: 0xdedbd2, k: 0x2a2b2f, b: 0x2a5bb0, y: 0xdcb21f, g: 0x2f7a3c, m: 0x6e2428 };
  const stack = (x, y, z, k, c, sc = 1) => { cc.set(PAL[c] ?? PAL.k).lerp(grey, rnd() * .2); stacks[k].push([x, y, z, rnd() * 6.28, cc.getHex(), sc]); };
  // une pile : k pneus de la couleur c, ou bien le pneu du dessus de la couleur c sur des pneus de couleur base (seul le dessus est repeint)
  const pile = (x, y, z, k, c, base, sc = 1) => { x += (rnd() - .5) * .05; y += (rnd() - .5) * .05; if (base && k > 1) { stack(x, y, z, k - 1, base, sc); stack(x, y, z + (k - 1) * .205 * sc, 1, c, sc); } else stack(x, y, z, k, c, sc); };
  const baseZ = (x, y, i, deck) => deck ? T.z[i] : Math.max(ground(x, y), T.z[i] * .5) - .1;
  const tyreRow = (a, b, s, off, o = {}) => {
    const k = o.h || 3, pat = o.col || 'rw', run = o.run || 1, W = s > 0 ? T.wl : T.wr, len = Math.max(1, b - a), sh = [], sc = o.big || 1;
    for (let r = 0; r < (o.rows || 1); r++) { let lx = 1e9, ly = 1e9, c = r * run;
      for (let q = 0; q <= len * 4; q++) { const i = ix(a + (q >> 2)), j = (i + 1) % N, f = (q & 3) / 4, n = s * (W[i] * (1 - f) + W[j] * f + offAt(off, q / (len * 4)) + .31 * sc + r * .57 * sc);
        const x = (T.x[i] + T.nx[i] * n) * (1 - f) + (T.x[j] + T.nx[j] * n) * f, y = (T.y[i] + T.ny[i] * n) * (1 - f) + (T.y[j] + T.ny[j] * n) * f;
        if (Math.hypot(x - lx, y - ly) < .63 * sc) continue; if (!o.deck && gap(i, U) > 14 && gap(i, Dn) > 14 && onTrack(x, y)) continue;
        lx = x; ly = y; const z = baseZ(x, y, i, o.deck); pile(x, y, z, k, pat[Math.floor(c++ / run) % pat.length], o.base, sc); if (!r && !(q & 3)) sh.push([x, y, k * .205 * sc + .3, z]); } }
    shadow(sh);
  };
  const wg = { belt: [], conc: [], fence: [], hedge: [], band: [] }, WH = { belt: 1.15, conc: .8, hedge: 2, fence: 1.7, wire: 1.1, net: 1, stake: .7 }, WU = { belt: 4, conc: 3, hedge: 9, fence: 2.5, wire: 3, net: 2, stake: 4.5 }, FROW = { fence: 0, wire: 1, net: 2, stake: 3 }, one = () => [1, 1, 1];
  const wall = (a, b, s, off, type, o = {}) => {
    const W = s > 0 ? T.wl : T.wr, len = Math.max(1, b - a), h = o.h || WH[type], th = type === 'conc' ? (o.t || .2) : 0, fr = FROW[type], d = fr != null ? 0 : o.deck ? .02 : .15, vv = v => fr != null ? 1 - (fr + .03 + .94 * v) / 4 : v, sh = [], solid = fr == null && type !== 'hedge';
    const pt = (i, q, e = 0) => { const n = s * (W[i] + offAt(off, q / len) + e), x = T.x[i] + T.nx[i] * n, y = T.y[i] + T.ny[i] * n; return [n, x, y]; };
    wg[fr != null ? 'fence' : type].push(strip(T, ix(a), len, (i, q) => { const [n, x, y] = pt(i, q), z = baseZ(x, y, i, o.deck), r = z - T.z[i], hh = type === 'hedge' ? h * (.82 + .18 * Math.sin(q * 1.3 + a)) : h; if (fr == null) sh.push([x, y, hh, z]);
      return th ? [[n, r - d, 0], [n, r + h, 1], [n + s * th, r + h, 1.2], [n + s * th, r - d, 2.2]] : [[n, r - d, vv(0)], [n, r + hh, vv(1)]]; }, { us: WU[type], color: type === 'conc' ? () => o.col || [1, 1, 1] : null }));
    shadow(sh);
    // parapet du pont : dos de béton peint en blanc (il descend jusqu'au talus), couvertine, et le sol entre le bitume et le pied du mur
    if (o.back) { const wht = () => [1.9, 1.9, 1.86];
      wg.conc.push(strip(T, ix(a), len, (i, q) => { const [n] = pt(i, q), [n2, x, y] = pt(i, q, .2), rb = below(x, y, T.z[i]) ? -.45 : Math.min(-.45, ground(x, y) - .5 - T.z[i]); return [[n, h, 0], [n2, h, .1], [n2, rb, .1 + (h - rb) / 2]]; }, { us: 4, color: wht }));
      wg.conc.push(strip(T, ix(a), len, (i, q) => [[s * (W[i] + .4), -.012, 0], [pt(i, q)[0], -.012, .5]], { us: 3, color: () => [.72, .74, .6] })); }
  };
  // bandeau de couleur agrafé sur la face d'une barrière (0 = vert, 1 = rouge et blanc)
  const band = (a, b, s, off, row) => { const W = s > 0 ? T.wl : T.wr, len = Math.max(1, b - a);
    wg.band.push(strip(T, ix(a), len, (i, q) => { const n = s * (W[i] + offAt(off, q / len) - .02); return [[n, .15, 1 - (row + .96) / 2], [n, .46, 1 - (row + .04) / 2]]; }, { us: 2.5 })); };
  // sans table : une rangée de pneus tout le long, à la limite physique
  const walls = D.walls ? D.walls.slice() : [];
  // sous la halle : barrière noire basse au ras de la piste, bandeau vert ou rouge et blanc, pneus noirs derrière là où il y a la place
  if (!D.walls && IN) { for (const side of ['L', 'R']) { const M = side === 'L' ? T.ml : T.mr;
    const bend = q => { const a = ix(q - 3), b = ix(q + 3); return (T.tx[a] * T.ty[b] - T.ty[a] * T.tx[b]) / (6 * T.ds); };   // courbure en plan : chevrons rouges et blancs dans les virages serrés
    const lane = (q, s) => { const i = ix(q), n = s * ((s > 0 ? T.wl : T.wr)[i] + M[i] + .9), x = T.x[i] + T.nx[i] * n, y = T.y[i] + T.ny[i] * n;   // un autre couloir juste derrière la barrière ?
      for (const k of near(x, y)) { if (gap(k, i) < 20) continue; const dx = x - T.x[k], dy = y - T.y[k], v = dx * T.nx[k] + dy * T.ny[k]; if (Math.abs(dx * T.tx[k] + dy * T.ty[k]) < 1 && v < T.wl[k] + T.ml[k] + .5 && v > -T.wr[k] - T.mr[k] - .5) return true; } return false; };
    for (let q = 0; q < N; q += 5) { const e = Math.min(N, q + 5), off = [M[q] - .1, M[ix(e)] - .1], row = IN.band ? IN.band(q, side) : Math.abs(bend(q + 2)) > .055 ? 1 : 0;
      walls.push([q, e, side, off, 'belt', { h: .68 }]); if (!lane(q + 2, sg(side))) walls.push([q, e, side, off.map(v => v + .22), 'tyres', { h: 2, col: 'kkkkkkkkkkkwkkkkkkkkkkkkk' }]); if (row >= 0) band(q, e, sg(side), off, row); } } }
  else if (!D.walls) for (const side of ['L', 'R']) { const M = side === 'L' ? T.ml : T.mr; let s0 = -1; for (let i = 0; i <= N; i++) { const free = i < N && gap(i, U) >= 13 && gap(i, Dn) >= 11; if (free && s0 < 0) s0 = i; if (!free && s0 >= 0) { for (let q = s0; q < i - 1; q += 4) { const e = Math.min(i - 1, q + 4); walls.push([q, e, side, [M[q] - .16, M[ix(e)] - .16], 'tyres', { h: 3, col: 'rrrrrrkkkkkkwwwwwwkkkkkk' }]); } s0 = -1; } } }
  for (const [a, b, side, off, type, o] of walls) { if (type === 'none') continue; if (type !== 'tyres') { wall(a, b, sg(side), off, type, o); continue; } tyreRow(a, b, sg(side), off, o);
    if (o?.belt) wall(a, b, sg(side), Array.isArray(off) ? off.map(v => v - .05) : off - .05, 'belt', { h: o.belt, deck: o.deck }); }   // bâche noire devant le bas des pneus
  for (const [A, B, o = {}] of D.rows || []) { const [x0, y0, i] = sideXY(...A), [x1, y1] = sideXY(...B), sc = o.big || 1, n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / (.63 * sc))), pat = o.col || 'rw', k = o.h || 2;
    for (let q = 0; q <= n; q++) { const x = x0 + (x1 - x0) * q / n, y = y0 + (y1 - y0) * q / n; pile(x, y, baseZ(x, y, i), k, pat[q % pat.length], o.base, sc); } shadow([[x0, y0, k * .205 * sc + .3, baseZ(x0, y0, i)], [x1, y1, k * .205 * sc + .3, baseZ(x1, y1, i)]]); }
  // îlots de pneus posés à la corde
  for (const [i0, side, off, n, pat = 'rw', k = 3] of D.islands || []) { const i = ix(i0), s = sg(side), W = s > 0 ? T.wl : T.wr, c = []; for (let r = 0; r < 4; r++) for (let a = -4; a <= 4; a++) c.push([a + (r & 1) * .5, r * .87]); c.sort((p, q) => p[0] ** 2 + (p[1] * 1.25) ** 2 - q[0] ** 2 - (q[1] * 1.25) ** 2);
    c.slice(0, n).forEach(([al, la], m) => { const nn = s * (W[i] + off + .31 + la * .62), x = T.x[i] + T.nx[i] * nn + T.tx[i] * al * .62, y = T.y[i] + T.ny[i] * nn + T.ty[i] * al * .62; pile(x, y, baseZ(x, y, i), k, pat[m % pat.length], k > 2 && pat[m % pat.length] !== 'k' ? 'k' : null, n === 1 ? 1.3 : 1); }); }
  // --- pont : dessous de la dalle, et tranchée du passage inférieur tenue par deux murs de béton (les parapets viennent de la table) ---
  if (T.bridge) { const B = D.bridge || {}, zu = T.z[U], cutW = B.cut ?? .3, bg = [], dk = { L: .4, R: .4 }; for (const [a, b, side, off, , o] of D.walls || []) if (o?.deck && o.back && a <= U && b >= U) dk[side] = offAt(off, 1) + .2;
    for (const [W, s] of [[T.wl, 1], [T.wr, -1]]) {
      const top = i => Math.max(.35, (zu - .42 - T.z[i]) * clamp(1 - (gap(i, Dn) - 5) / 6, 0, 1));
      wg.conc.push(strip(T, ix(Dn - 11), 22, i => [[s * (W[i] + cutW + .05), -.3, 0], [s * (W[i] + cutW + .05), top(i), 1]], { us: 3, color: i => { const v = 1 - .35 * shadeAt(i); return [v, v, v]; } }));
      if (!D.walls) { const e = i => s * (W[i] + .25); bg.push(strip(T, ix(U - 12), 24, i => [[e(i) + s * .22, -.45, 0], [e(i) + s * .22, .5, 1], [e(i), .5, 1.2], [e(i), -.45, 2.2]], { us: 3, color: one })); wg.belt.push(strip(T, ix(Dn - 11), 22, i => [[s * (W[i] + .28), -.3, 0], [s * (W[i] + .28), Math.min(1.1, top(i)), 1]], { us: 4 })); }
    }
    if (bg.length) wg.conc.push(...bg);
    add(strip(T, ix(U - 8), 16, i => [[T.wl[i] + dk.L, -.42, 0], [-T.wr[i] - dk.R, -.42, 1]], { us: 3 }), lam(0x6b6862, { map: tx('conc'), ...two }));
    // lettrage peint sur les bâches du passage, des deux côtés
    if (B.sign) { const t = clampT(tex([512, 64], (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#e2552d'; for (const cx of [36, w - 36]) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k & 1 ? 11 : 27; g.lineTo(cx + Math.cos(a) * r, 33 + Math.sin(a) * r); } g.fill(); }
        g.fillStyle = '#eceae4'; g.font = '900 50px Arial, Helvetica, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(B.sign, w / 2, 35, 360); })), P = [], Uv = [], I = [];
      for (const s of [1, -1]) { const W = s > 0 ? T.wl : T.wr, i0 = ix(Dn - 3), n0 = P.length / 3; for (let q = 0; q <= 6; q++) { const i = ix(i0 + q), n = s * (W[i] + cutW - .07), x = T.x[i] + T.nx[i] * n, y = T.y[i] + T.ny[i] * n, u = s > 0 ? q / 6 : 1 - q / 6; P.push(x, T.z[i] + .28, -y, x, T.z[i] + .92, -y); Uv.push(u, 0, u, 1); if (q < 6) { const k = n0 + q * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setIndex(I); add(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: 0xb9b9b9, forceSinglePass: true, ...two })).renderOrder = 3; } }
  const tyreGeo = k => { const r = .31, h = .205 * k, sd = new THREE.CylinderGeometry(r, r, h, 10, 1, true), tp = new THREE.CircleGeometry(r, 10); sd.translate(0, h / 2, 0); tp.rotateX(-Math.PI / 2); tp.translate(0, h, 0);
    const u = sd.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, .01 + u.getX(i) * .48, u.getY(i) * k / 3); const v = tp.attributes.uv; for (let i = 0; i < v.count; i++) v.setXY(i, .51 + v.getX(i) * .48, .02 + v.getY(i) * .96); return merge([sd, tp]); };
  const tyreM = lam(0xffffff, { map: tx('tyre') }); let tyreCount = 0;
  for (const k of [1, 2, 3, 4]) { const L = stacks[k]; if (!L.length) continue; const im = new THREE.InstancedMesh(tyreGeo(k), tyreM, L.length); L.forEach(([x, y, z, r, c, sc], i) => { m4.compose(V3.set(x, z, -y), Q.setFromAxisAngle(UP, r), S3.set(sc, sc, sc)); im.setMatrixAt(i, m4); im.setColorAt(i, cc.set(c)); }); im.frustumCulled = false; root.add(im); tyreCount += L.length; }
  if (wg.belt.length) add(merge(wg.belt), lam(0xffffff, { map: tx('belt'), ...two }));
  if (wg.conc.length) add(merge(wg.conc), lam(0xffffff, { map: tx('conc'), vertexColors: true, ...two }));
  if (wg.band.length) add(merge(wg.band), lam(0xffffff, { map: tx('band'), ...two }));
  if (wg.fence.length) add(merge(wg.fence), new THREE.MeshBasicMaterial({ map: tx('fence'), transparent: true, depthWrite: false, forceSinglePass: true, ...two }));
  for (const g of wg.hedge) { g.deleteAttribute('normal'); und3.push(g); }
  // --- volumes : bâtiments, silo, postes, portique… fusionnés en un seul maillage teinté par sommet ---
  const solids = [], tint = (g, col, top) => { const c = new THREE.Color(col), t = top != null ? new THREE.Color(top) : c, p = g.attributes.position, nrm = g.attributes.normal, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const q = nrm.getY(i) > .5 ? t : c; a.set([q.r, q.g, q.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  // boîte posée au sol : centre (x, y), largeur w le long de l'axe tourné de rot, profondeur d, hauteur h à partir de z0 ; top = couleur du dessus
  const box = (x, y, z0, w, d, h, rot, col, top) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, dm = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; u.setXY(i, u.getX(i) * dm[f][0] / 2, u.getY(i) * dm[f][1] / 2); } tint(g, col, top); g.rotateY(rot); g.translate(x, z0 + h / 2, -y); solids.push(g); };
  const cyl = (x, y, z0, r, h, col, top, r2 = r, n = 14) => { const g = new THREE.CylinderGeometry(r2, r, h, n); tint(g, col, top); g.translate(x, z0 + h / 2, -y); solids.push(g); };
  // toit à deux pans, faîtage le long de w
  const gable = (x, y, z0, w, d, h, rot, col) => { const a = w / 2, b = d / 2, P = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, 0], [a, h, 0]], F = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [3, 0, 4], [1, 2, 5]], p = [], u = []; for (const f of F) for (const k of f) { p.push(...P[k]); u.push(P[k][0] / 2, P[k][2] / 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); tint(g, col); g.rotateY(rot); g.translate(x, z0, -y); solids.push(g); };
  const gnd = (x, y) => ground(x, y) - .1, where = o => o.px ? at(...o.px) : o.at;
  for (const o of D.build || []) { const [x, y] = where(o), z = o.z ?? gnd(x, y), r = o.rot || 0;
    if (o.kind === 'car911') { const c = car911(o.col), k = Math.cos(r), s = Math.sin(r), hl = 2.15, hw = .8, Q = (a, b) => [x + a * k - b * s, y + a * s + b * k]; for (const g of [c.gloss, c.matte]) { g.rotateY(r); g.translate(x, z + .03, -y); }
      add(c.gloss, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .2, metalness: 0, envMapIntensity: 1.3 })); add(c.matte, lam(0xffffff, { vertexColors: true }));
      shadow([[...Q(-hl, -hw), 1, z], [...Q(hl, -hw), .7, z], [...Q(hl, hw), .7, z], [...Q(-hl, hw), 1, z], [...Q(-hl, -hw), 1, z]]); continue; }
    if (o.kind === 'silo') { cyl(x, y, z, o.r, o.h, o.col, o.top); cyl(x, y, z + o.h, o.r, o.r * .5, o.top ?? o.col, o.top, o.r * .25); shadow([[x - o.r, y, o.h, z], [x + o.r, y, o.h, z]]); continue; }
    if (o.flat) { box(x, y, z, o.w, o.d, o.h, r, o.col, o.roof); continue; }
    box(x, y, z - .2, o.w, o.d, o.h + .2, r, o.col, o.roof);
    if (o.gable) gable(x, y, z + o.h, o.w + .5, o.d + .6, o.gable, r, o.roof ?? o.col); else if (o.eave) box(x, y, z + o.h, o.w + o.eave, o.d + o.eave, .22, r, o.roof ?? o.col);
    if (o.band) box(x, y, z + o.h - o.band[0], o.w + .06, o.d + .06, o.band[0] - .02, r, o.band[1]);
    const c = Math.cos(r), s = Math.sin(r), P = (a, b) => [x + a * c - b * s, y + a * s + b * c];
    for (const [face, a0, w, y0, h, col = 0x27323a] of o.win || []) { const e = face === 'S' || face === 'N' ? [a0, (face === 'N' ? 1 : -1) * o.d / 2] : [(face === 'E' ? 1 : -1) * o.w / 2, a0], [X, Y] = P(...e), ns = face === 'S' || face === 'N'; box(X, Y, z + y0, ns ? w : .1, ns ? .1 : w, h, r, col); }
    const hw = o.w / 2, hd = o.d / 2; shadow([[...P(-hw, -hd), o.h, z], [...P(hw, -hd), o.h, z], [...P(hw, hd), o.h, z], [...P(-hw, hd), o.h, z], [...P(-hw, -hd), o.h, z]]);
  }
  // accessoires au bord de la piste, placés par mètre de piste : ['pole'|'post'|'panel'|'box', i, côté, décalage, options]
  for (const [kind, i0, side, off, o = {}] of D.props || []) { const [x, y, i, th] = sideXY(i0, side, off), z = baseZ(x, y, i, o.deck);
    if (kind === 'pole') { cyl(x, y, z, o.r || .07, o.h || 5, o.col || 0x8a8d90, null, o.r || .07, 6); if (o.lamp) box(x, y, z + (o.h || 5), .9, .35, .18, th + Math.PI / 2, 0x3a3d42); }
    else if (kind === 'box') { box(x, y, z + (o.y0 || 0), o.w || 1, o.d || 1, o.h || 1, th + (o.rot || 0), o.col || 0x8a8d90, o.top); if (o.sh !== 0) shadow([[x - (o.w || 1) / 2, y, o.h || 1, z], [x + (o.w || 1) / 2, y, o.h || 1, z]]); }
    else if (kind === 'cyl') { cyl(x, y, z, o.r || .4, o.h || 1, o.col || 0x8a8d90, o.top, o.r || .4, 10); shadow([[x - (o.r || .4), y, o.h || 1, z], [x + (o.r || .4), y, o.h || 1, z]]); }
    else if (kind === 'panel') { const h = o.h || 1, w = o.w || 2, y0 = o.y0 ?? 0, r = th + (o.rot ?? Math.PI / 2); box(x, y, z + y0, w, .08, h, r, o.col || 0xffffff); if (y0 > .3) for (const e of [-1, 1]) cyl(x + Math.cos(r) * e * w * .42, y + Math.sin(r) * e * w * .42, z, .05, y0, 0x777a7e, null, .05, 5); if (o.stripe) box(x, y, z + y0 + h * (o.stripe[2] ?? .35), w + .02, .1, h * (o.stripe[1] ?? .3), r, o.stripe[0]); }
  }
  if (IN) {
    const { x0, x1, y0, y1, yc, He, Hr } = hb, P = [], Uv = [], I = [], bay = IN.bay ?? 6, steel = 0x1d1f22;
    // un pan vertical ou incliné : quatre coins [x, y, z], u de 0 à nu, v sur la rangée row de l'image (0 = bardage, 1 = parpaings et bandeau translucide)
    const quad = (pts, nu, row, rows = 2) => { const k = P.length / 3; pts.forEach(([x, y, z], q) => { P.push(x, z, -y); Uv.push(q === 1 || q === 2 ? nu : 0, 1 - (row + (q < 2 ? 1 : 0)) / rows); }); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const wallQ = (ax, ay, bx, by, h, row) => quad([[ax, ay, -.1], [bx, by, -.1], [bx, by, h], [ax, ay, h]], Math.hypot(bx - ax, by - ay) / bay, row);
    wallQ(x0, y0, x1, y0, He, 1); wallQ(x1, y0, x1, y1, Hr, 0); wallQ(x1, y1, x0, y1, He, 0); wallQ(x0, y1, x0, y0, Hr, 0);
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setIndex(I); add(g, new THREE.MeshBasicMaterial({ map: tx('hall'), ...two })); }
    // toit à deux pans : tôle claire et plaques translucides, éclairé par lui-même
    { const g = new THREE.BufferGeometry(), nu = (x1 - x0) / bay, nv = (yc - y0) / 6.5;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x0, He, -y0, x1, He, -y0, x1, Hr, -yc, x0, Hr, -yc, x0, He, -y1, x1, He, -y1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, nu, 0, nu, nv, 0, nv, 0, 0, nu, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4]);
      over.push(add(g, new THREE.MeshBasicMaterial({ map: tx('roof'), ...two }))); }
    // charpente : un portique par travée (deux arbalétriers), pannes filantes, et un poteau gainé sous le faîtage là où il ne tombe pas sur la piste
    const frame = [], beam = (x, ya, za, yb, zb, t) => { const g = new THREE.BoxGeometry(t, t * 1.7, Math.hypot(yb - ya, zb - za)); g.rotateX(Math.atan2(zb - za, yb - ya)); g.translate(x, (za + zb) / 2 - t, -(ya + yb) / 2); frame.push(g); };
    const blocked = (x, y, m) => { for (const k of near(x, y)) { const dx = x - T.x[k], dy = y - T.y[k], v = dx * T.nx[k] + dy * T.ny[k]; if (Math.abs(dx * T.tx[k] + dy * T.ty[k]) < 1 && v < T.wl[k] + T.ml[k] + m && v > -T.wr[k] - T.mr[k] - m) return true; } return false; };
    const nb = Math.round((x1 - x0) / bay);
    for (let k = 1; k < nb; k++) { const x = x0 + (x1 - x0) * k / nb; beam(x, y0, He, yc, Hr, .24); beam(x, yc, Hr, y1, He, .24);
      for (const yq of [yc, (y0 + yc) / 2, (y1 + yc) / 2]) for (const dy of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6, 4.8, -4.8]) { const y = yq + dy; if (blocked(x, y, .5)) continue; box(x, y, -.1, .3, .3, roofZ(y) + .1, 0, steel); box(x, y, -.1, .56, .56, 1.5, 0, 0xb4b5b1, 0x9d9e9a); break; } }
    for (const f of [.2, .4, .6, .8]) for (const [ya, yb] of [[y0, yc], [yc, y1]]) { const y = ya + (yb - ya) * f; frame.push(new THREE.BoxGeometry(x1 - x0, .14, .1).translate((x0 + x1) / 2, roofZ(y) - .1, -y)); }
    over.push(add(merge(frame), new THREE.MeshBasicMaterial({ color: steel })));
  }
  if (solids.length) add(merge(solids), lam(0xffffff, { map: tx('clad'), vertexColors: true, ...two }));
  // aires en dur : parking, paddock, allées (polygones en mètres ou en points de la photo)
  { const pv = []; for (const o of D.paved || []) { let pts = (o.px || []).map(p => at(...p)).concat(o.at || []), zz = o.z ?? -.1; if (o.i != null) { const [cx, cy] = sideXY(o.i, o.side, o.off); pts = Array.from({ length: 12 }, (_, k) => [cx + Math.cos(k * .5236) * o.r * (1 + .25 * Math.sin(k * 2.1)), cy + Math.sin(k * .5236) * o.r * (.8 + .2 * Math.cos(k * 1.7))]); zz = ground(cx, cy) + .03; } const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))).toNonIndexed(); g.rotateX(-Math.PI / 2); const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) { u.setXY(i, p.getX(i) / 5, -p.getZ(i) / 5); p.setY(i, zz + .02); } g.deleteAttribute('normal'); g.computeVertexNormals(); tint(g, o.col || 0x9a968f); pv.push(g); }
    if (pv.length) add(merge(pv), lam(0xffffff, { map: tx('asphalt'), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); }
  // --- cônes ---
  const coneG = merge([new THREE.ConeGeometry(.2, .62, 10).translate(0, .33, 0), new THREE.BoxGeometry(.46, .05, .46).translate(0, .025, 0)].map(g => g.toNonIndexed()));
  const cones = (list, mat) => { const im = new THREE.InstancedMesh(coneG, mat, Math.max(1, list.length)); list.forEach(([x, y, z, c], i) => { im.setMatrixAt(i, m4.makeTranslation(x, z, -y)); im.setColorAt(i, cc.set(c)); }); im.count = list.length; im.frustumCulled = false; root.add(im); return im; };
  if (D.cones?.length) cones(D.cones.map(([i0, side, off, c = 0xe8641b]) => { const [x, y, i] = sideXY(i0, side, off); return [x, y, surfZ(x, y, T.z[i]) + .01, c]; }), lam(0xffffff));
  // repères pédagogiques : cône jaune au point de corde, bleu au point de braquage
  const mk = []; for (const c of corners) { const s = c.dir > 0 ? 1 : -1, I = s > 0 ? T.wl : T.wr, O = s > 0 ? T.wr : T.wl; for (const [i0, n, col] of [[c.a, s * (I[c.a] + .3), 0xffd21a], [c.turn, -s * (O[c.turn] + .35), 0x1f6fe0]]) { const i = (i0 + N) % N; mk.push([T.x[i] + T.nx[i] * n, T.y[i] + T.ny[i] * n, T.z[i] + .03, col]); } }
  const marks = cones(mk.concat(mk, mk), lam(0xffffff)); marks.count = mk.length;   // place pour six repères par virage (mode « Repères » : freinage, pied levé et sortie en plus)
  // le jeu choisit les repères à montrer : [x, y, z, couleur, taille]
  marks.put = list => { const n = Math.min(list.length, mk.length * 3); for (let i = 0; i < n; i++) { const [x, y, z, c, k = 1] = list[i]; marks.setMatrixAt(i, m4.makeScale(k, k, k).setPosition(x, z, -y)); marks.setColorAt(i, cc.set(c)); } marks.count = n; marks.instanceMatrix.needsUpdate = true; if (marks.instanceColor) marks.instanceColor.needsUpdate = true; };
  // emplacements des panneaux publicitaires : au bout des trois plus longues lignes droites, face au pilote qui arrive
  const kap = i => { const j = (i + 1) % N; return (T.tx[i] * T.ty[j] - T.ty[i] * T.tx[j]) / T.ds; }, runs = [];
  { let s0 = -1; for (let q = 0; q < 2 * N; q++) { const i = q % N, st = Math.abs(kap(i)) < .03; if (st && s0 < 0) s0 = q; if (!st && s0 >= 0) { if (s0 < N && q - s0 > 18 / T.ds) runs.push({ e: i, len: (q - s0) * T.ds }); s0 = -1; } } }
  runs.sort((a, b) => b.len - a.len);
  const clear = (x, y) => { let m = 99; for (let i = 0; i < N; i++) { const dx = x - T.x[i], dy = y - T.y[i], n = dx * T.nx[i] + dy * T.ny[i], d = Math.hypot(dx, dy) - (n > 0 ? T.wl[i] : T.wr[i]) - 3.6; if (d < m) m = d; } return m; };
  const spots = [];
  if (IN) for (const r of runs.slice(0, 3)) { const e = r.e, ux = T.tx[e], uy = T.ty[e]; let d = 1e9, w = null;
    for (const [c, v, lim, wx, wy] of [[T.x[e], ux, hb.x1, -1, 0], [T.x[e], ux, hb.x0, 1, 0], [T.y[e], uy, hb.y1, 0, -1], [T.y[e], uy, hb.y0, 0, 1]]) { const t = v ? (lim - c) / v : -1; if (t > 0 && t < d) { d = t; w = [wx, wy]; } }
    if (w) { const along = v => clamp(v, -1e9, 1e9), px = clamp(T.x[e] + ux * d, hb.x0 + 5, hb.x1 - 5), py = clamp(T.y[e] + uy * d, hb.y0 + 5, hb.y1 - 5); spots.push({ r, P: [w[0] ? T.x[e] + ux * d + w[0] * .12 : px, w[1] ? T.y[e] + uy * d + w[1] * .12 : py, d], wall: w }); } }
  else for (const r of runs.slice(0, 3)) { const e = r.e, ux = T.tx[e], uy = T.ty[e]; for (let d = 5; d < 45; d += 1) { const x = T.x[e] + ux * d, y = T.y[e] + uy * d; if (Math.min(clear(x, y), clear(x - uy * 4, y + ux * 4), clear(x + uy * 4, y - ux * 4)) > .8) { spots.push({ r, P: [x, y, d] }); break; } } }
  const adNear = (x, y) => spots.some(({ r, P }) => { const e = r.e, dx = x - T.x[e], dy = y - T.y[e], l = dx * T.tx[e] + dy * T.ty[e]; return l > 0 && l < P[2] + 4 && Math.abs(dx * T.ty[e] - dy * T.tx[e]) < 7; });
  // --- arbres : deux plans croisés par arbre, quatre essences dans une seule image ---
  const trees = Array.from({ length: NT }, () => []), TW = [.62, .58, .8, .42, .7], foot = (D.build || []).filter(o => !o.flat).map(o => { const [x, y] = where(o), r = o.rot || 0; return o.kind === 'silo' ? [x, y, 1, 0, o.r + 1.2, o.r + 1.2] : [x, y, Math.cos(r), Math.sin(r), o.w / 2 + 1.2, o.d / 2 + 1.2]; }),
    inBuild = (x, y) => foot.some(([bx, by, c, s, hw, hd]) => Math.abs((x - bx) * c + (y - by) * s) < hw && Math.abs(-(x - bx) * s + (y - by) * c) < hd),
    tree = (x, y, k, h, w, tint, m = 1.2) => { if (inBuild(x, y)) return; const l = locate(T, x, y, 0, N), n = (x - T.x[l.i]) * T.nx[l.i] + (y - T.y[l.i]) * T.ny[l.i]; if (n < T.wl[l.i] + m && n > -T.wr[l.i] - m && Math.hypot(x - T.x[l.i], y - T.y[l.i]) < 9 || adNear(x, y)) return; trees[k].push([x, y, h, w ?? h * TW[k], tint]); };
  if (D.woods || D.trees || IN) {
    for (const o of D.woods || []) { const pts = (o.px || []).map(p => at(...p)).concat(o.at || []); let out = 1; if (o.along) { const [a, b, side, o0, o1 = o0] = o.along; out = side === 'R' ? -1 : 1; for (let q = a; q <= b; q += 3) pts.push(sideXY(q, side, o0 + (o1 - o0) * (q - a) / Math.max(1, b - a)).slice(0, 2)); }
      const rows = o.rows || 2, sp = o.step || 4.5, mix = o.mix || [0, 0, 1, 2, 3], hh = o.h || [8, 13], und = [];
      for (let k = 0; k < pts.length - 1; k++) { const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L;
        for (let r = 0; r < rows; r++) for (let d = (r & 1) * sp / 2; d < L; d += sp) { const e = out * (r * 3.2 + rnd() * 2); tree(x0 + ux * d - uy * e + (rnd() - .5) * 2, y0 + uy * d + ux * e + (rnd() - .5) * 2, mix[(rnd() * mix.length) | 0], hh[0] + rnd() * (hh[1] - hh[0]), undefined, undefined, 3.2); }
        for (let d = 0; d <= L; d += 3) und.push([x0 + ux * d, y0 + uy * d]); }
      if (o.under !== 0 && und.length > 1) { const P = [], Uv = [], I = [], uh = o.under || 2.6; let s = 0; und.forEach(([x, y], q) => { if (q) s += Math.hypot(x - und[q - 1][0], y - und[q - 1][1]); const z = gnd(x, y); P.push(x, z - .1, -y, x, z + uh, -y); Uv.push(s / 9, 0, s / 9, 1); if (q < und.length - 1) { const a = q * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setIndex(I); und3.push(g); }
    }
    for (const o of D.trees || []) { const [x, y] = o.px ? at(o.px[0], o.px[1]) : o.at || sideXY(o.i, o.side, o.off); tree(x, y, o.k ?? 0, o.h ?? 9, o.w, o.tint); }
  } else {
    const tr = []; for (let i = 0; i < 46; i++) { const f = i / 46; tr.push([1040 + 300 * f + rnd() * 70, 10 + 1400 * f]); } for (let i = 0; i < 26; i++) tr.push([520 + i * 34, 1490 + rnd() * 90]); for (let i = 0; i < 14; i++) tr.push([80 + rnd() * 60, 480 + i * 75]);
    for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, r = 1150 + rnd() * 700; tr.push([680 + Math.cos(a) * r, 720 + Math.sin(a) * r]); }
    for (const p of tr) { const [x, y] = at(...p); tree(x, y, (rnd() * 4) | 0, 7 + rnd() * 5); }
  }
  const treeM = new THREE.MeshBasicMaterial({ map: tx('trees'), alphaTest: .3, ...two });
  trees.forEach((L, k) => { if (!L.length) return; const a = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), b = a.clone().rotateY(Math.PI / 2), g = merge([a, b]), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, (k + .01 + u.getX(i) * .98) / NT);
    const im = new THREE.InstancedMesh(g, treeM, L.length); L.forEach(([x, y, h, w, tint], i) => { m4.compose(V3.set(x, gnd(x, y) - .15, -y), Q.setFromAxisAngle(UP, rnd() * 3.14), S3.set(w, h, w)); im.setMatrixAt(i, m4); const v = .82 + rnd() * .3; cc.setRGB(v, v, v * .96); if (tint != null) cc.multiply(S3c.set(tint)); im.setColorAt(i, cc); }); im.frustumCulled = false; root.add(im); });
  if (und3.length) add(merge(und3), new THREE.MeshBasicMaterial({ map: tx('hedge'), alphaTest: .35, ...two }));
  // --- lointain et ciel ---
  if (!IN) { const g = new THREE.CylinderGeometry(330, 330, 17, 48, 1, true), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 4); const m = add(g, new THREE.MeshBasicMaterial({ map: tx('far'), alphaTest: .4, side: THREE.BackSide })); m.position.y = 7.2;
    const sky = add(new THREE.SphereGeometry(680, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2 + .15), new THREE.MeshBasicMaterial({ map: tx('sky'), side: THREE.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -10; sky.frustumCulled = false; }
  if (shad.length) { const m = add(merge(shad), new THREE.MeshBasicMaterial({ color: 0x0b1016, transparent: true, opacity: .34, depthWrite: false, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...two })); m.renderOrder = 2; }
  const ads = [], pm = lam(0x2a2c31), dk = lam(0x17181b);
  for (const { r, P, wall } of spots) {
    const e = r.e, tx = wall ? -wall[0] : T.tx[e], ty = wall ? -wall[1] : T.ty[e];
    const g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x2a2c31 })), back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, .14), dk), legs = [-1, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(.16, 1, .16), pm));
    g.add(back, face, ...legs); g.position.set(P[0], ground(P[0], P[1]), -P[1]); g.rotation.y = Math.atan2(-tx, ty); root.add(g);
    if (wall) { g.max = [7.6, 3.9]; legs.forEach(l => l.visible = false); }
    g.size = (w, h) => { const y0 = wall ? 1.9 : 2; face.scale.set(w, h, 1); face.position.set(0, y0 + h / 2, .08); back.scale.set(w + .3, h + .3, 1); back.position.set(0, y0 + h / 2, 0); legs.forEach((l, k) => { l.scale.y = y0 + .2; l.scale.x = l.scale.z = 1.6; l.position.set((k ? 1 : -1) * w * .32, (y0 + .2) / 2 - .2, -.02); }); };
    wall ? g.size(6.4, 3.6) : g.size(9, 6); g.face = face; g.info = { e, len: Math.round(r.len), d: P[2] }; ads.push(g);
  }
  // la plus longue ligne droite reçoit la dernière image, les autres suivent dans l'ordre
  const setAds = srcs => { if (!srcs || !srcs.length) return; ads.forEach((g, k) => { const src = srcs[(srcs.length - 1 + k) % srcs.length], im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; g.face.material.map = t; g.face.material.color.set(0xffffff); g.face.material.needsUpdate = true; const a = im.width / im.height; if (g.max) { const w = Math.min(g.max[0], g.max[1] * a); g.size(w, w / a); } else a > 1 ? g.size(11, 11 / a) : g.size(10.5 * a, 10.5); }; im.src = src; }); };
  return { root, marks, setAds, ads, indoor: !!IN, over, roofY: IN ? hb.He : 0, horizon: IN ? '#3b3d40' : HORIZON, count: { tyres: tyreCount, trees: trees.reduce((s, l) => s + l.length, 0) } };
}

// Kart de location type Sodi SR : ceinture de protection noire, carrosserie à la couleur du pilote
// avec bandes blanches, carénage de direction, baquet, réservoir blanc, moteur à droite, pilote articulé.
// Textures du poste de pilotage, dessinées une fois : tissu de la combinaison, jante du volant, flanc et bande des pneus.
const kartTex = {
  // en gris : la couleur vient de la matière. Trame, plis en travers de la manche, bande sombre liserée de blanc le long du bras
  fabric: () => tex([64, 128], (g, w, h) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1100; i++) { g.fillStyle = `rgba(0,0,0,${.03 + rnd() * .07})`; g.fillRect(rnd() * w, rnd() * h, 1, 2); }
    for (let k = 0; k < 8; k++) { const y = rnd() * h, q = g.createLinearGradient(0, y - 6, 0, y + 6); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(.45, 'rgba(0,0,0,.22)'); q.addColorStop(.6, 'rgba(255,255,255,.1)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, y - 6, w, 12); }
    g.fillStyle = '#26262a'; g.fillRect(26, 0, 12, h); g.fillStyle = '#f6f6f6'; g.fillRect(23, 0, 2, h); g.fillRect(39, 0, 2, h); }),
  // jante gainée : grain, piqûres côté pilote, repère jaune en haut (u = 0,25)
  rim: () => tex([256, 32], (g, w, h) => { g.fillStyle = '#1d1e21'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.25)'; g.fillRect(rnd() * w, rnd() * h, 1, 1); }
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let x = 2; x < w; x += 6) for (let y = 3; y < h; y += 6) g.fillRect(x + (y % 12 ? 0 : 3), y, 2, 2);
    g.fillStyle = '#8f9196'; for (let x = 1; x < w; x += 7) g.fillRect(x, 15, 4, 1); g.fillStyle = '#f2c81e'; g.fillRect(58, 0, 12, h); }),
  // pneu : v court d'un flanc à l'autre. Bande de roulement lustrée, épaules granuleuses, marquages gris sur les flancs
  tyre: () => tex([512, 64], (g, w, h) => { g.fillStyle = '#232325'; g.fillRect(0, 0, w, h); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(.3, 'rgba(70,70,74,0)'); q.addColorStop(.5, 'rgba(70,70,74,.55)'); q.addColorStop(.7, 'rgba(70,70,74,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const y = rnd() * h, t = Math.abs(y / h - .5) < .16; g.fillStyle = t ? `rgba(0,0,0,${.12 + rnd() * .2})` : `rgba(255,255,255,${rnd() * .05})`; g.fillRect(rnd() * w, y, t ? 3 : 1, 1); }
    g.fillStyle = '#85868a'; g.font = '700 8px sans-serif'; g.textBaseline = 'middle'; for (let x = 6; x < w; x += 128) { g.fillText('10 x 4.50 - 5   KART', x, 6); g.fillText('10 x 4.50 - 5   KART', x + 60, h - 6); }
    g.fillStyle = '#c9a83a'; g.fillRect(40, 3, 5, 5); g.fillStyle = '#3a3a3d'; g.fillRect(0, 12, w, 1); g.fillRect(0, h - 13, w, 1); }),
};
export function buildKart(ghost) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const gm = ghost && new THREE.MeshLambertMaterial({ color: ghost, transparent: true, opacity: .28, depthWrite: false });
  const S = (c, rough = .5, metal = 0, o) => gm || new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...o });
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const black = S(0x121316, .38), matte = S(0x1b1c20, .75), paintM = S(0xffffff, .32), shieldM = S(0xffffff, .32), alu = S(0xc9ccd0, .28, .9), steel = S(0x8f9298, .35, .85), rub = S(0x29292b, .95), red = S(0xb5161a, .4), tankM = S(0xecebe4, .45), suit = S(0x2a2e36, .8), trim = S(0xd6281f, .7), glove = S(0x0b0b0c, .6), helm = S(0xd6281f, .18), shoe = S(0x0f0f10, .7);
  if (!gm) for (const m of [black, matte, paintM, shieldM, suit]) m.side = THREE.DoubleSide;
  const capM = S(0xd6281f, .32), padM = S(0xd6281f, .55);   // pastille du volant et dos des gants, à la couleur du pilote
  if (!gm) { trim.map = suit.map = kartTex.fabric(); rub.map = kartTex.tyre(); rub.color.set(0xffffff); glove.roughness = .72; }
  const add = (geo, m, x = 0, y = 0, z = 0, p = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (r, l, n = 12, r2 = r) => new THREE.CylinderGeometry(r2, r, l, n), sph = (r, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * .7));
  // contour fermé lissé (x vers l'avant, z vers la droite), extrudé vers le haut
  const outline = (pts, k = 1) => { const all = pts.concat(pts.slice(1, -1).reverse().map(([x, z]) => [x, -z])); return new THREE.CatmullRomCurve3(all.map(([x, z]) => V(x * k + (k < 1 ? .0 : 0), z * k, 0)), true, 'catmullrom', .5).getPoints(72).map(p => new THREE.Vector2(p.x, p.y)); };
  const solid = (pts, h, bev = .015, hole) => { const sh = new THREE.Shape(pts); if (hole) sh.holes.push(new THREE.Path(hole)); const q = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 6 }); q.rotateX(-Math.PI / 2); return q; };
  const rr = (w, d, r) => { const x = w / 2, y = d / 2, s = new THREE.Shape(); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s.getPoints(5); };
  const slab = (w, d, h, r, bev = .014) => solid(rr(w, d, r), h, bev);
  // la texture se pose vue de dessus : u le long du kart, v en travers
  const fit = (q, ax = 'x', ay = 'z') => { q.computeBoundingBox(); const b = q.boundingBox, p = q.attributes.position, uv = q.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getComponent(i, ax === 'x' ? 0 : 2) - b.min[ax]) / (b.max[ax] - b.min[ax]), (p.getComponent(i, ay === 'y' ? 1 : 2) - b.min[ay]) / (b.max[ay] - b.min[ay])); return q; };

  // --- ceinture de protection : large devant, pincée à la taille, renflée autour des roues arrière ---
  const O = [[-1, 0], [-.98, .34], [-.9, .6], [-.7, .7], [-.42, .7], [-.18, .63], [.1, .58], [.36, .62], [.62, .69], [.84, .66], [.97, .46], [1.01, 0]];
  const I = O.map(([x, z]) => [x * .915, Math.max(0, z - .085)]);
  add(solid(outline(O), .15, .022, outline(I)), black, 0, .07, 0);
  add(solid(outline(O.map(([x, z]) => [x * .99, z * .985])), .02, 0, outline(I.map(([x, z]) => [x * 1.01, z + .012]))), matte, 0, .045, 0);
  // plancher et tubes du châssis
  add(slab(1.15, .46, .012, .04, .003), S(0x3a3d42, .5, .6), .12, .07, 0);
  for (const z of [-.26, .26]) { const t = add(cyl(.016, 1.45, 8), steel, -.05, .095, z); t.rotation.z = Math.PI / 2; }
  for (const x of [.62, -.3]) { const t = add(cyl(.014, .52, 8), steel, x, .095, 0); t.rotation.x = Math.PI / 2; }
  // --- carrosserie peinte ---
  add(fit(solid([[-.16, -.4], [.1, -.36], [.2, -.2], [.23, 0], [.2, .2], [.1, .36], [-.16, .4], [-.1, 0]].map(p => new THREE.Vector2(p[0], p[1])), .07, .02)), paintM, .74, .2, 0);          // spoiler avant
  for (const s of [-1, 1]) {
    add(fit(solid([[-.34, -.1], [.2, -.1], [.33, -.02], [.3, .1], [-.3, .1]].map(p => new THREE.Vector2(p[0], p[1] * 1)), .1, .02)), paintM, .0, .16, s * .5).scale.z = s;                // pontons
    add(fit(slab(.2, .09, .05, .03, .012)), paintM, .86, .215, s * .5);                                                                                                                 // inserts d'angle avant
  }
  add(fit(slab(.5, .3, .09, .08, .02)), paintM, -.5, .25, -.4);                                    // capot arrière gauche
  add(cyl(.035, .03, 10), black, -.46, .36, -.4);                                                   // bouchon
  // carénage de direction, incliné vers le pilote
  const nas = new THREE.Group(); nas.position.set(.79, .2, 0); nas.rotation.z = .77; nas.scale.setScalar(.92); body.add(nas);   // parallèle à la colonne, en avant du volant
  { const sh = [[-.07, 0], [.07, 0], [.13, .2], [.17, .42], [.13, .55], [0, .59], [-.13, .55], [-.17, .42], [-.13, .2]].map(p => new THREE.Vector2(p[0], p[1])), q = new THREE.ExtrudeGeometry(new THREE.Shape(sh), { depth: .03, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 });
    q.computeBoundingBox(); const b = q.boundingBox, p = q.attributes.position, uv = q.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
    const m = new THREE.Mesh(q, shieldM); m.rotation.y = Math.PI / 2; nas.add(m); }
  // réservoir blanc entre les jambes, colonne et volant
  add(slab(.2, .2, .26, .05, .02), tankM, .3, .1, 0); add(cyl(.03, .03, 10), black, .3, .4, 0);
  // le haut du volant s'éloigne du pilote, la colonne descend vers l'avant jusqu'au boîtier de direction
  const col = new THREE.Group(), tilt = new THREE.Group(), sw = new THREE.Group(); col.position.set(.3, .6, 0); col.rotation.y = Math.PI / 2; tilt.rotation.x = .82;
  { // jante gainée, moyeu à trois branches ajourées en alu, pastille au centre (le pilote voit la face z < 0)
    const v2 = p => new THREE.Vector2(p[0], p[1]), sp = new THREE.Shape([[-.137, -.02], [-.137, .02], [-.06, .034], [0, .046], [.06, .034], [.137, .02], [.137, -.02], [.06, -.034], [.036, -.06], [.022, -.137], [-.022, -.137], [-.036, -.06], [-.06, -.034]].map(v2));
    for (const [x, y, a, b] of [[-.097, 0, .05, .016], [.097, 0, .05, .016], [0, -.097, .016, .05]]) sp.holes.push(new THREE.Path(rr(a, b, .0075).map(p => new THREE.Vector2(p.x + x, p.y + y))));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.15, .02, 10, 32), gm || S(0xffffff, .8, 0, { map: kartTex.rim() })), plate = new THREE.Mesh(new THREE.ExtrudeGeometry(sp, { depth: .005, bevelEnabled: false, curveSegments: 4 }), alu); plate.position.z = .007;
    const boss = new THREE.Mesh(cyl(.042, .034, 16), black); boss.rotation.x = Math.PI / 2; const cap = new THREE.Mesh(new THREE.CircleGeometry(.031, 20), capM); cap.rotation.y = Math.PI; cap.position.z = -.0175;
    const bolts = new THREE.Mesh(merge([[-.06, 0], [.06, 0], [0, -.064]].map(([x, y]) => new THREE.CylinderGeometry(.0065, .0065, .006, 8).rotateX(Math.PI / 2).translate(x, y, .005))), steel);
    sw.add(rim, plate, boss, cap, bolts); }
  { const sh = new THREE.Mesh(cyl(.014, .55, 6), steel); sh.rotation.x = Math.PI / 2; sh.position.z = .275; tilt.add(sw, sh); } col.add(tilt); body.add(col);
  // pédales
  for (const z of [-.19, .19]) { const p = add(box(.02, .11, .06), alu, .74, .19, z); p.rotation.z = -.5; }
  // --- baquet ---
  const seat = new THREE.Group(); seat.position.set(-.2, .11, 0); body.add(seat);
  { const pr = [[.15, 0], [.19, .05], [.215, .2], [.2, .36], [.165, .47], [.15, .49]].map(p => new THREE.Vector2(p[0], p[1])), q = new THREE.LatheGeometry(pr, 18, Math.PI - .75, Math.PI + 1.5); const b = new THREE.Mesh(q, black); b.rotation.z = .16; seat.add(b); add(slab(.36, .34, .035, .1, .012), black, .03, 0, 0, seat); }
  // --- moteur à droite, réservoir noir, échappement ---
  add(box(.22, .17, .2), matte, -.36, .2, .38); add(box(.2, .06, .22), black, -.36, .315, .38); add(cyl(.03, .02, 10), black, -.36, .355, .38);
  add(box(.05, .2, .2), red, -.36, .21, .5).rotation.x = .0; add(cyl(.07, .03, 14), red, -.36, .22, .525).rotation.x = Math.PI / 2;
  add(box(.1, .1, .1), black, -.22, .3, .4); { const e = add(cyl(.045, .24, 12), alu, -.6, .25, .36); e.rotation.z = Math.PI / 2; const t = add(cyl(.014, .2, 6), steel, -.5, .2, .32); t.rotation.z = 1.1; }
  { const a = add(cyl(.02, 1.04, 8), steel, -.55, .14, 0); a.rotation.x = Math.PI / 2; const d1 = add(cyl(.095, .01, 18), steel, -.55, .14, -.16), d2 = add(cyl(.09, .014, 18), S(0xc9a23a, .35, .8), -.55, .14, .2); d1.rotation.x = d2.rotation.x = Math.PI / 2; add(box(.26, .03, .05), black, -.47, .2, .2); }
  // --- roues : slicks, jantes alu ---
  const tyreG = (r, hw) => { const q = new THREE.LatheGeometry([[r * .56, -hw], [r * .9, -hw], [r, -hw * .78], [r, hw * .78], [r * .9, hw], [r * .56, hw]].map(p => new THREE.Vector2(p[0], p[1])), 20); q.rotateX(Math.PI / 2); return q; };
  const wheel = (x, z, r, hw) => { const p = new THREE.Group(), s = new THREE.Group(), rim = new THREE.Mesh(cyl(r * .58, hw * 1.7, 16), alu), hub = new THREE.Mesh(box(r * .7, r * .14, hw * 1.76), steel), cap = new THREE.Mesh(cyl(r * .2, hw * 1.9, 8), steel); rim.rotation.x = cap.rotation.x = Math.PI / 2; s.add(new THREE.Mesh(tyreG(r, hw), rub), rim, hub, cap); p.add(s); p.position.set(x, r, z); p.spin = s; body.add(p); return p; };
  const fr = [wheel(.56, -.49, .128, .065), wheel(.56, .49, .128, .065)], re = [wheel(-.55, -.5, .14, .105), wheel(-.55, .5, .14, .105)];

  // --- pilote ---
  const torso = new THREE.Group(); torso.position.set(-.2, .2, 0); body.add(torso);
  const limb = (o, A, B) => { const d = B.clone().sub(A), l = d.length(); o.position.copy(A).addScaledVector(d, .5); o.scale.y = l; o.quaternion.setFromUnitVectors(UP, d.normalize()); };
  const seg = (r, m, p, r2 = r) => { const o = new THREE.Mesh(cyl(r, 1, 10, r2), m); p.add(o); return o; };
  { const hip = add(sph(.16), suit, .0, .08, 0, torso); hip.scale.set(1, .75, 1.05); const ab = add(sph(.155), suit, -.03, .22, 0, torso); ab.scale.set(.95, 1.15, 1.05); const ch = add(sph(.17), suit, -.06, .39, 0, torso); ch.scale.set(.9, 1, 1.2);
    for (const s of [-1, 1]) { add(sph(.075), trim, -.07, .47, s * .2, torso); const st = add(box(.02, .3, .05), trim, .075, .35, s * .09, torso); st.rotation.z = -.12; }
    add(cyl(.055, .08, 10), suit, -.08, .56, 0, torso); }
  for (const s of [-1, 1]) { // jambes repliées, pieds sur les pédales
    const H = V(-.14, .29, s * .1), K = V(.2, .43, s * .19), A = V(.6, .22, s * .19); limb(seg(.07, suit, body, .085), H, K); { const st = seg(.072, trim, body, .08); limb(st, H.clone().lerp(K, .55), H.clone().lerp(K, .8)); } limb(seg(.055, suit, body, .068), K, A); add(sph(.07, 10), suit, K.x, K.y, K.z);
    const f = add(box(.2, .07, .085), shoe, .68, .2, s * .19); f.rotation.z = .95; }
  const head = new THREE.Group(); head.position.set(-.09, .72, 0); torso.add(head);
  { const h = new THREE.Mesh(sph(.158, 22), helm); h.scale.set(1.1, 1, .96); head.add(h); const chin = new THREE.Mesh(sph(.11, 14), helm); chin.scale.set(1, .62, 1.12); chin.position.set(.07, -.085, 0); head.add(chin);
    const st = new THREE.Mesh(new THREE.TorusGeometry(.16, .012, 6, 20, Math.PI), S(0xf2f1ec, .3)); st.rotation.set(0, Math.PI / 2, 0); st.scale.set(1.1, 1, 1); st.position.y = .002; head.add(st); }
  // gants serrés sur la jante à 9 h 15 : dos de la main, phalanges, doigts passés derrière, pouce ; ils tournent avec le volant
  const hand = s => { const e = -s, R = e * .15, P = (n, sx, sy, sz, x, y, z) => new THREE.SphereGeometry(1, n, Math.round(n * .7)).scale(sx, sy, sz).translate(R + e * x, y, z);
    const gl = merge([P(12, .046, .056, .04, .014, 0, -.014), P(10, .036, .05, .022, -.004, 0, .028), P(8, .015, .046, .015, -.006, .056, -.027), ...[-.027, -.009, .009, .027].map(y => P(6, .0125, .0125, .0125, .034, y, .02))]);
    sw.add(new THREE.Mesh(gl, glove), new THREE.Mesh(merge([P(10, .031, .036, .012, .02, -.006, -.051), P(8, .012, .03, .008, -.006, .052, -.038)]), padM)); };
  if (!gm) for (const s of [-1, 1]) hand(s);
  const arms = [-1, 1].map(s => ({ s, sh: V(-.27, .67, s * .2), up: seg(.058, trim, body, .05), fo: seg(.05, trim, body, .036), el: add(sph(.052, 10), trim), cu: seg(.042, glove, body, .035) }));

  let faceT = null;
  const fc = !ghost && document.createElement('canvas'), lc = !ghost && document.createElement('canvas'), sc = !ghost && document.createElement('canvas');
  if (!ghost) {
    const bl = document.createElement('canvas'); bl.width = bl.height = 64; { const x = bl.getContext('2d'), q = x.createRadialGradient(32, 32, 6, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bl), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); sh.rotation.x = -Math.PI / 2; sh.position.y = .035; g.add(sh);
    fc.width = fc.height = 256; lc.width = lc.height = 256; sc.width = 128; sc.height = 256;
    faceT = new THREE.CanvasTexture(fc); const lt = new THREE.CanvasTexture(lc), stx = new THREE.CanvasTexture(sc); for (const t of [faceT, lt, stx]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; } paintM.map = lt; shieldM.map = stx;
    // visage : dans la visière du casque et sur la plaque derrière le baquet
    const fm = new THREE.MeshBasicMaterial({ map: faceT });
    const f1 = new THREE.Mesh(new THREE.CircleGeometry(.1, 24), fm); f1.scale.set(1.15, .8, 1); f1.position.set(.176, .012, 0); f1.rotation.y = Math.PI / 2; head.add(f1);
    const vr = new THREE.Mesh(new THREE.RingGeometry(.098, .118, 24), S(0x08090b, .2, .5)); vr.scale.copy(f1.scale); vr.position.copy(f1.position); vr.position.x += .001; vr.rotation.y = Math.PI / 2; head.add(vr);
    const plate = new THREE.Group(); plate.position.set(-.47, .43, 0); plate.rotation.order = 'YXZ'; plate.rotation.set(-.16, -Math.PI / 2, 0); body.add(plate);
    plate.add(new THREE.Mesh(new THREE.CircleGeometry(.19, 28), black), new THREE.Mesh(new THREE.CircleGeometry(.168, 28), fm)); plate.children[1].position.z = .004;
    g.paint = (c1, c2, n, src) => {
      helm.color.set(c2); trim.color.set(c1); capM.color.set(c1); padM.color.set(c1);
      // livrée : couleur du pilote, bande blanche, bas noir tramé
      let x = lc.getContext('2d'); x.fillStyle = c1; x.fillRect(0, 0, 256, 256); x.fillStyle = '#f4f4f1'; x.beginPath(); x.moveTo(0, 96); x.lineTo(256, 30); x.lineTo(256, 78); x.lineTo(0, 150); x.fill();
      x.fillStyle = '#0f1013'; x.beginPath(); x.moveTo(0, 196); x.lineTo(256, 120); x.lineTo(256, 256); x.lineTo(0, 256); x.fill(); x.fillStyle = c1; for (let r = 0; r < 5; r++) for (let k = 0; k < 22; k++) { x.beginPath(); x.arc(k * 12 + (r % 2) * 6, 206 - k * 3.55 + r * 11, Math.max(.6, 4.2 - r * .85), 0, 7); x.fill(); } lt.needsUpdate = true;
      // carénage : haut noir avec le numéro, flancs blancs, pointe à la couleur du pilote (v = 0 en bas)
      x = sc.getContext('2d'); x.fillStyle = c1; x.fillRect(0, 0, 128, 256); x.fillStyle = '#f4f4f1'; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 0); x.lineTo(128, 150); x.lineTo(64, 120); x.lineTo(0, 150); x.fill();
      x.fillStyle = '#0d0e10'; x.beginPath(); x.moveTo(14, 0); x.lineTo(114, 0); x.lineTo(114, 122); x.lineTo(64, 100); x.lineTo(14, 122); x.fill(); x.fillStyle = '#fff'; x.font = '800 74px "Barlow Semi Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 54); stx.needsUpdate = true;
      const im = new Image(); im.onload = () => { fc.getContext('2d').drawImage(im, 0, 0, 256, 256); faceT.needsUpdate = true; }; im.src = src;
    };
  }
  const A = V(0, 0, 0), E = V(0, 0, 0), D = V(0, 0, 0); let lean = 0, nod = 0, rollS = 0, t = 0;
  g.pose = (c, z, pitch, dt) => {
    const ay = c.ay || 0, ax = c.ax || 0, k = Math.min(1, dt * 8); t += dt;
    // le châssis se tord : la roue arrière intérieure se soulève en appui
    const roll = clamp(-ay * .0035, -.045, .045); rollS += (roll - rollS) * k; lean += (clamp(ay * .028, -.34, .34) - lean) * k; nod += (clamp(-ax * .02, -.1, .16) - nod) * k;
    const shake = dt ? Math.sin(t * 61) * .0016 * Math.min(1, (c.u || 0) / 6) : 0;
    g.position.set(c.x, z, -c.y); g.rotation.set(0, c.psi, pitch, 'YZX');
    body.rotation.set(-rollS, 0, clamp(ax, -6, 3) * .003); body.position.y = Math.abs(rollS) * .5 + shake;
    torso.rotation.set(lean * .4, 0, -.1 - nod * .5); head.rotation.set(lean * .9, clamp(c.wheel * 1.2, -.5, .5), .1 - nod);
    fr.forEach(f => { f.rotation.y = c.wheel; f.rotation.x = -c.wheel * .25; f.spin.rotation.z -= (c.u || 0) * dt / .128; }); const sp = (c.om != null ? c.om : c.lock ? 0 : (c.u || 0) / .14) * dt; re.forEach(f => f.spin.rotation.z -= sp);   // l'essieu arrière tourne à sa propre vitesse : il se bloque au freinage, il patine à l'accélération
    const a = clamp(c.wheel * 3.2, -1.6, 1.6); sw.rotation.z = -a; body.updateMatrixWorld();   // vu du pilote : braquer à gauche fait tourner le volant vers la gauche
    for (const o of arms) { // les mains suivent le volant, le coude plie vers l'extérieur et le bas
      A.set(-o.s * .2, -.035, -.05); sw.localToWorld(A); body.worldToLocal(A); D.copy(A).sub(o.sh); const d = D.length(), h = Math.sqrt(Math.max(.0004, .078 - d * d / 4));   // le poignet, juste derrière le gant
      E.copy(o.sh).addScaledVector(D, .5); E.y -= h * .8; E.z += o.s * h * .6; limb(o.up, o.sh, E); limb(o.fo, E, A); o.el.position.copy(E); D.copy(A).sub(E).normalize(); E.copy(A).addScaledVector(D, -.085); A.addScaledVector(D, .012); limb(o.cu, E, A);
    }
  };
  g.cockpit = on => { head.visible = !on; torso.visible = !on; seat.visible = !on; };
  g.rear = k => A.set(0, 0, 0).applyMatrix4(re[k < 0 ? 0 : 1].matrixWorld).clone();
  return g;
}

// Un adversaire de la course en ligne : le kart et son pilote fondus en un seul objet translucide (un appel de dessin par kart au lieu d'une cinquantaine),
// de la couleur du personnage, avec son prénom au-dessus. La forme est calculée une fois et partagée par tous les adversaires.
let rivalG = null;
export function buildRival(color, name, alpha = .55) {
  if (!rivalG) { const k = buildKart(0xffffff), parts = []; let n = 0; k.pose({ x: 0, y: 0, psi: 0, wheel: 0, u: 0 }, 0, 0, 0); k.updateMatrixWorld(true);
    k.traverse(o => { if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes.position) return; const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); if (!g.attributes.normal) g.computeVertexNormals(); parts.push(g); n += g.attributes.position.count; });
    const P = new Float32Array(n * 3), Q = new Float32Array(n * 3); let o = 0; for (const g of parts) { P.set(g.attributes.position.array, o); Q.set(g.attributes.normal.array, o); o += g.attributes.position.count * 3; g.dispose(); }
    rivalG = new THREE.BufferGeometry(); rivalG.setAttribute('position', new THREE.BufferAttribute(P, 3)); rivalG.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); rivalG.computeBoundingSphere();
    k.traverse(m => { m.geometry?.dispose(); m.material?.dispose?.(); }); }
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: alpha, depthWrite: false }), body = new THREE.Mesh(rivalG, mat); g.add(body);
  g.pose = (px, py, z, psi) => { g.position.set(px, z, -py); g.rotation.set(0, psi, 0); };
  if (!name) { g.fade = a => { mat.opacity = alpha * a; }; g.free = () => mat.dispose(); return g; }   // sans prénom : le fantôme du tour idéal ou d'un record
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '700 40px system-ui, -apple-system, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = 'rgba(15,16,20,.85)'; x.strokeText(name, 128, 34, 240); x.fillStyle = '#fff'; x.fillText(name, 128, 34, 240);
  const tex = new THREE.CanvasTexture(c), lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); tex.colorSpace = THREE.SRGBColorSpace; lab.scale.set(1.7, .425, 1); lab.position.y = 1.55; g.add(lab);
  g.fade = a => { mat.opacity = alpha * a; lab.material.opacity = a; };
  g.free = () => { mat.dispose(); tex.dispose(); lab.material.dispose(); };
  return g;
}

// Traces de gomme laissées quand l'arrière glisse ou se bloque
export function buildSkids(n = 360) {
  const pos = new Float32Array(n * 12), geo = new THREE.BufferGeometry(), idx = []; for (let i = 0; i < n; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  const at = new THREE.BufferAttribute(pos, 3); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', at); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: .42, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.frustumCulled = false; let q = 0;
  m.mark = (a, b, w = .09) => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); if (l < .02 || l > 2) return; const nx = -dz / l * w, nz = dx / l * w; pos.set([a.x + nx, a.y + .012, a.z + nz, a.x - nx, a.y + .012, a.z - nz, b.x + nx, b.y + .012, b.z + nz, b.x - nx, b.y + .012, b.z - nz], q * 12); q = (q + 1) % n; at.needsUpdate = true; };
  m.clear = () => { pos.fill(0); at.needsUpdate = true; };
  return m;
}

// Ligne de conduite colorée
export function buildLine(T, line) {
  const { N } = T, pos = new Float32Array(N * 12), uv = new Float32Array(N * 8), col = new Float32Array(N * 16), idx = [], h = .27;
  const e = (i, s) => { i = (i + N) % N; return [line.X[i] + T.nx[i] * h * s, T.z[i] + .03, -(line.Y[i] + T.ny[i] * h * s)]; };
  for (let i = 0; i < N; i++) { [e(i, 1), e(i, -1), e(i + 1, 1), e(i + 1, -1)].forEach((p, k) => { pos.set(p, i * 12 + k * 3); uv.set([k & 1, ((i % 2) + (k >> 1)) / 2], i * 8 + k * 2); }); const k = i * 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); const ca = new THREE.BufferAttribute(col, 4); ca.setUsage(THREE.DynamicDrawUsage); g.setAttribute('color', ca); g.setIndex(idx);
  const t = tex(64, (x, s) => { x.fillStyle = '#d2d2d2'; x.fillRect(0, 0, s, s); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, s * .75); x.lineTo(s / 2, s * .3); x.lineTo(s, s * .75); x.lineTo(s, s * .98); x.lineTo(s / 2, s * .53); x.lineTo(0, s * .98); x.fill(); });
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false }));
  m.frustumCulled = false; m.renderOrder = 2;
  m.paint = (i, c, a) => { for (let k = 0; k < 4; k++) col.set([c[0], c[1], c[2], a], i * 16 + k * 4); }; m.flush = () => { ca.needsUpdate = true; };
  return m;
}
