// Décor 3D : piste, pont, herbe, pneus, arbres, kart
import * as THREE from '../vendor/three.module.min.js';
import { locate } from './physics.js';
export { THREE };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

function tex(size, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const speckle = (base, dots, n, r) => (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); for (let i = 0; i < n; i++) { g.fillStyle = dots[i % dots.length]; g.fillRect(rnd() * s, rnd() * s, r * (.5 + rnd()), r * (.5 + rnd())); } };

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

export function buildWorld(T, line, corners) {
  const root = new THREE.Group(), { N } = T, add = (g, m) => { const o = new THREE.Mesh(g, m); root.add(o); return o; };
  const gap = (i, c) => { const d = Math.abs(i - c); return Math.min(d, N - d) * T.ds; };
  const two = { side: THREE.DoubleSide };
  // --- terrain ---
  const X0 = -110, X1 = 110, Y0 = -115, Y1 = 115, st = 1.25, nx = Math.round((X1 - X0) / st), ny = Math.round((Y1 - Y0) / st);
  const cell = {}, key = (x, y) => Math.floor(x / 10) + '_' + Math.floor(y / 10);
  for (let i = 0; i < N; i++) (cell[key(T.x[i], T.y[i])] ||= []).push(i);
  const near = (x, y) => { const o = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = cell[(Math.floor(x / 10) + a) + '_' + (Math.floor(y / 10) + b)]; if (c) o.push(...c); } return o; };
  const ground = (x, y) => {
    let sw = 0, sz = 0, md = 99;
    for (const i of near(x, y)) {
      if (gap(i, T.bridge.up) < 6) continue;
      const dx = x - T.x[i], dy = y - T.y[i], n = dx * T.nx[i] + dy * T.ny[i], l = dx * T.tx[i] + dy * T.ty[i];
      const e = Math.max(0, n > 0 ? n - T.wl[i] : -n - T.wr[i]), d = Math.hypot(e, Math.max(0, Math.abs(l) - .6)); if (d > 10) continue;
      const w = 1 / (Math.max(0, d - 1) ** 2 + .02) ** 2; sw += w; sz += w * T.z[i]; md = Math.min(md, d);
    }
    if (!sw) return 0; const f = clamp((9 - md) / 7, 0, 1); return sz / sw * f * f * (3 - 2 * f);
  };
  const gp = [], gu = [], gc = [], gi = [];
  for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) {
    const x = X0 + a * st, y = Y0 + b * st; gp.push(x, ground(x, y) - .1, -y); gu.push(x / 7, y / 7);
    const v = .86 + .1 * Math.sin(x * .13 + Math.sin(y * .09) * 2) + .07 * Math.sin(y * .21 + x * .05), dry = clamp(Math.sin(x * .07 + 2) * Math.sin(y * .06 + 1) * 1.3, 0, 1);
    gc.push(v * (1 + .22 * dry), v * (1 - .02 * dry), v * (1 - .1 * dry));
    if (a < nx && b < ny) { const k = b * (nx + 1) + a; gi.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3)); gg.setIndex(gi); gg.computeVertexNormals();
  const grass = tex(256, speckle('#5f8a3c', ['#6d9947', '#527a33', '#7aa550', '#496f2f', '#8a9a55'], 5200, 3));
  add(gg, lam(0xffffff, { map: grass, vertexColors: true }));
  const far = add(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), lam(0x6a9145)); far.position.y = -1.3;
  // --- piste ---
  const asphalt = tex(512, speckle('#6b6a70', ['#74737a', '#626167', '#7d7c82', '#5a595f'], 16000, 2.2));
  add(ribbon(T, i => T.wl[i] + .25, i => -T.wr[i] - .25, 0), lam(0xffffff, { map: asphalt, ...two }));
  const white = lam(0xf4f4f0, { ...two, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  add(ribbon(T, i => T.wl[i] + .06, i => T.wl[i] - .08, .012), white); add(ribbon(T, i => -T.wr[i] + .08, i => -T.wr[i] - .06, .012), white);
  const kerb = lam(0xffffff, { vertexColors: true, ...two }), rw = i => (i >> 1) & 1 ? [.8, .07, .05] : [.95, .95, .92];
  for (const c of corners) {
    const L = c.dir > 0, W = L ? T.wl : T.wr, s = L ? 1 : -1, from = c.a - 7, count = 14, ta = q => Math.min(1, q / 3, (count - q) / 3);
    const o = i => ((i - from) % N + N) % N;
    add(ribbon(T, i => [s * (W[i] + .08), .02], i => [s * (W[i] + .08 + .55 * ta(o(i))), .06], 0, { from, count, color: rw }), kerb);
  }
  // Damier de départ
  { const cells = 14, w = T.wl[0] + T.wr[0], g = new THREE.PlaneGeometry(.9, w), t = tex(64, (g2, s) => { g2.fillStyle = '#fff'; g2.fillRect(0, 0, s, s); g2.fillStyle = '#111'; g2.fillRect(0, 0, s / 2, s / 2); g2.fillRect(s / 2, s / 2, s / 2, s / 2); }, 1, cells / 2); t.magFilter = THREE.NearestFilter;
    const m = add(g, lam(0xffffff, { map: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), o = (T.wl[0] - T.wr[0]) / 2; m.rotation.set(-Math.PI / 2, 0, Math.atan2(T.ty[0], T.tx[0])); m.position.set(T.x[0] + T.nx[0] * o, T.z[0] + .02, -(T.y[0] + T.ny[0] * o)); }
  // --- pont ---
  const conc = lam(0xb9b5aa, two), dark = lam(0x8f8b82, two), U = T.bridge.up, D = T.bridge.low, zu = T.z[U];
  const deck = { from: U - 8, count: 16 };
  for (const [W, s] of [[T.wl, 1], [T.wr, -1]]) {
    const e = i => s * (W[i] + .25);
    add(ribbon(T, i => [e(i), -.45], i => [e(i), .5], 0, { from: U - 12, count: 24 }), conc);
    add(ribbon(T, i => [e(i), .5], i => [e(i) + s * .22, .5], 0, { from: U - 12, count: 24 }), conc);
    add(ribbon(T, i => [e(i) + s * .22, .5], i => [e(i) + s * .22, -.45], 0, { from: U - 12, count: 24 }), dark);
    const V = s > 0 ? T.wl : T.wr, top = i => Math.max(.35, (zu - .42 - T.z[i]) * clamp(1 - (gap(i, D) - 5) / 6, 0, 1));
    add(ribbon(T, i => [s * (V[i] + .3), -.3], i => [s * (V[i] + .3), top(i)], 0, { from: D - 11, count: 22 }), dark);
  }
  add(ribbon(T, i => T.wl[i] + .4, i => -T.wr[i] - .4, -.42, deck), lam(0x5d5a55, two));
  // --- pneus ---
  const spots = [], used = new Set(), hk = (x, y) => Math.round(x / .5) + ',' + Math.round(y / .5);
  for (const s of [1, -1]) {
    const W = s > 0 ? T.wl : T.wr, M = s > 0 ? T.ml : T.mr; let lx = 1e9, ly = 1e9;
    for (let q = 0; q < N * 4; q++) {
      const i = q >> 2, j = (i + 1) % N, f = (q & 3) / 4, n = s * ((W[i] + M[i]) * (1 - f) + (W[j] + M[j]) * f + .15);
      if (gap(i, U) < 13 || gap(i, D) < 11) continue;
      const x = (T.x[i] + T.nx[i] * n) * (1 - f) + (T.x[j] + T.nx[j] * n) * f, y = (T.y[i] + T.ny[i] * n) * (1 - f) + (T.y[j] + T.ny[j] * n) * f;
      if (Math.hypot(x - lx, y - ly) < .6 || used.has(hk(x, y))) continue;
      let bad = false; for (const k of near(x, y)) { const dx = x - T.x[k], dy = y - T.y[k], l = Math.abs(dx * T.tx[k] + dy * T.ty[k]), v = dx * T.nx[k] + dy * T.ny[k]; if (l < .8 && v < T.wl[k] + .35 && v > -T.wr[k] - .35) { bad = true; break; } }
      if (bad) continue; lx = x; ly = y; used.add(hk(x, y)); spots.push([x, y, Math.max(ground(x, y), T.z[i] * .5)]);
    }
  }
  const tg = new THREE.CylinderGeometry(.29, .29, .52, 9), tyres = new THREE.InstancedMesh(tg, lam(0xffffff), spots.length), m4 = new THREE.Matrix4(), cc = new THREE.Color();
  spots.forEach((p, i) => { m4.makeTranslation(p[0], p[2] + .16, -p[1]); tyres.setMatrixAt(i, m4); const b = Math.floor(i / 6) % 4; tyres.setColorAt(i, cc.set(b == 0 ? 0xc8281e : b == 2 ? 0xe9e7e0 : 0x26262a)); });
  tyres.frustumCulled = false; root.add(tyres);
  // --- bâtiment et paddock, d'après la photo ---
  const at = (px, py) => [(px - 680) * .0937, -(py - 720) * .0937], box = (px, py, w, d, h, c, r = 0) => { const [x, y] = at(px, py), o = add(new THREE.BoxGeometry(w, h, d), lam(c)); o.position.set(x, h / 2 - .1, -y); o.rotation.y = r; return o; };
  box(590, 85, 20, 19, 5, 0xe4e0d6, .1); { const o = box(590, 85, 21, 20, .5, 0x4d525c, .1); o.position.y = 5; }
  box(640, 215, 19, 5, 3, 0xc9c4b8, .1); { const o = box(640, 215, 19.6, 5.8, .3, 0xc8281e, .1); o.position.y = 3.05; }
  [0xdadada, 0x20242c, 0x8d1c18, 0x2c4a78, 0xf0f0f0, 0x55585e].forEach((c, i) => { box(110 + i * 38, 185, 1.8, 4.1, .8, c); const t = box(110 + i * 38, 186, 1.6, 2.2, .6, 0x22262c); t.position.y = .95; });
  // --- arbres ---
  const tr = [];
  for (let i = 0; i < 46; i++) { const f = i / 46; tr.push([1040 + 300 * f + rnd() * 70, 10 + 1400 * f]); }
  for (let i = 0; i < 26; i++) tr.push([520 + i * 34, 1490 + rnd() * 90]);
  for (let i = 0; i < 14; i++) tr.push([80 + rnd() * 60, 480 + i * 75]);
  for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, r = 1150 + rnd() * 700; tr.push([680 + Math.cos(a) * r, 720 + Math.sin(a) * r]); }
  const ok = tr.map(p => at(...p)).filter(([x, y]) => { const l = locate(T, x, y, 0, N); return Math.hypot(x - T.x[l.i], y - T.y[l.i]) > 8.2; });
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), lam(0xffffff, { flatShading: true }), ok.length * 2), trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .26, 3, 6), lam(0x5b4634), ok.length), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V3 = new THREE.Vector3();
  ok.forEach(([x, y], i) => { const h = 3.6 + rnd() * 2.6; trunk.setMatrixAt(i, m4.makeTranslation(x, 1.2, -y));
    for (let k = 0; k < 2; k++) { const r = 1.9 + rnd() * .9; m4.compose(V3.set(x + (rnd() - .5) * 1.6, h + k * 1.7, -y + (rnd() - .5) * 1.6), Q, S.set(r, r * 1.1 - k * .3, r)); crown.setMatrixAt(i * 2 + k, m4); crown.setColorAt(i * 2 + k, cc.setHSL(.27 + rnd() * .05, .38, .2 + rnd() * .1)); } });
  crown.frustumCulled = trunk.frustumCulled = false; root.add(crown, trunk);
  // --- repères pédagogiques ---
  const marks = new THREE.Group(), cone = new THREE.ConeGeometry(.2, .62, 10), base = new THREE.BoxGeometry(.46, .05, .46), put = (i, n, c) => { i = (i + N) % N; const g = new THREE.Group(), a = new THREE.Mesh(cone, lam(c)), b = new THREE.Mesh(base, lam(c)); a.position.y = .33; g.add(a, b); g.position.set(T.x[i] + T.nx[i] * n, T.z[i] + .03, -(T.y[i] + T.ny[i] * n)); marks.add(g); };
  for (const c of corners) { const s = c.dir > 0 ? 1 : -1, I = s > 0 ? T.wl : T.wr, O = s > 0 ? T.wr : T.wl; put(c.a, s * (I[c.a] + .3), 0xffd21a); put(c.turn, -s * (O[c.turn] + .35), 0x1f6fe0); }
  root.add(marks);
// --- panneaux publicitaires : au bout des lignes droites, face au pilote qui arrive ---
  const kap = i => { const j = (i + 1) % N; return (T.tx[i] * T.ty[j] - T.ty[i] * T.tx[j]) / T.ds; }, runs = [];
  { let s0 = -1; for (let q = 0; q < 2 * N; q++) { const i = q % N, st = Math.abs(kap(i)) < .03; if (st && s0 < 0) s0 = q; if (!st && s0 >= 0) { if (s0 < N && q - s0 > 18 / T.ds) runs.push({ e: i, len: (q - s0) * T.ds }); s0 = -1; } } }
  runs.sort((a, b) => b.len - a.len);
  const clear = (x, y) => { let m = 99; for (let i = 0; i < N; i++) { const dx = x - T.x[i], dy = y - T.y[i], n = dx * T.nx[i] + dy * T.ny[i], d = Math.hypot(dx, dy) - (n > 0 ? T.wl[i] + T.ml[i] : T.wr[i] + T.mr[i]); if (d < m) m = d; } return m; };
  const ads = [], pm = lam(0x2a2c31), dk = lam(0x17181b);
  for (const r of runs.slice(0, 3)) {
    const e = r.e, tx = T.tx[e], ty = T.ty[e]; let P = null;
    for (let d = 5; d < 45 && !P; d += 1) { const x = T.x[e] + tx * d, y = T.y[e] + ty * d; if (Math.min(clear(x, y), clear(x - ty * 4, y + tx * 4), clear(x + ty * 4, y - tx * 4)) > .8) P = [x, y, d]; }
    if (!P) continue;
    const g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x2a2c31 })), back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, .14), dk), legs = [-1, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(.16, 1, .16), pm));
    g.add(back, face, ...legs); g.position.set(P[0], ground(P[0], P[1]), -P[1]); g.rotation.y = Math.atan2(-tx, ty); root.add(g);
    g.size = (w, h) => { const y0 = 2; face.scale.set(w, h, 1); face.position.set(0, y0 + h / 2, .08); back.scale.set(w + .3, h + .3, 1); back.position.set(0, y0 + h / 2, 0); legs.forEach((l, k) => { l.scale.y = y0 + .2; l.scale.x = l.scale.z = 1.6; l.position.set((k ? 1 : -1) * w * .32, (y0 + .2) / 2 - .2, -.02); }); };
    g.size(9, 6); g.face = face; g.info = { e, len: Math.round(r.len), d: P[2] }; ads.push(g);
  }
  // la plus longue ligne droite reçoit la dernière image, les autres suivent dans l'ordre
  const setAds = srcs => { if (!srcs || !srcs.length) return; ads.forEach((g, k) => { const src = srcs[(srcs.length - 1 + k) % srcs.length], im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; g.face.material.map = t; g.face.material.color.set(0xffffff); g.face.material.needsUpdate = true; const a = im.width / im.height; a > 1 ? g.size(11, 11 / a) : g.size(10.5 * a, 10.5); }; im.src = src; }); };
  return { root, marks, setAds, ads };
}

// Kart de location type Sodi SR4 : protection périphérique, pontons, carénage avant,
// baquet, moteur Honda à droite, essieu arrière rigide, pilote animé.
export function buildKart(ghost) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const gm = ghost && new THREE.MeshLambertMaterial({ color: ghost, transparent: true, opacity: .28, depthWrite: false });
  const M = (c, shine) => gm || (shine ? new THREE.MeshPhongMaterial({ color: c, shininess: shine, specular: 0x555555 }) : lam(c));
  const paintM = M(0xd6281f, 70), helm = M(0xd6281f, 90), blk = M(0x17181b, 12), rub = M(0x101012), steel = M(0x9a9da3, 80), dark = M(0x2a2c31, 20), suit = M(0x2b2f3a), glove = M(0x111113), wht = M(0xf2f1ec, 30), hred = M(0xb3201a, 40);
  const two = m => { if (!gm) m.side = THREE.DoubleSide; return m; };
  const add = (geo, m, x, y, z, rz = 0, p = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; p.add(o); return o; };
  const rr = (w, d, r) => { const s = new THREE.Shape(), x = w / 2, y = d / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
  const slab = (w, d, h, r, bev = .014, hole) => { const sh = rr(w, d, r); if (hole) sh.holes.push(hole); const q = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 5 }); q.rotateX(-Math.PI / 2); return q; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (r, l, n = 12) => new THREE.CylinderGeometry(r, r, l, n);
  // châssis et carrosserie
  add(slab(1.9, 1.32, .09, .3, .02, rr(1.7, 1.12, .2)), blk, 0, .1, 0);            // protection périphérique
  add(slab(1.02, .5, .015, .05, .004), dark, .06, .075, 0);                        // plancher
  for (const z of [-.3, .3]) { const t = add(cyl(.016, 1.5, 8), steel, -.02, .09, z); t.rotation.z = Math.PI / 2; }
  add(slab(.4, .6, .1, .17, .02), paintM, .76, .13, 0);                            // carénage avant
  add(slab(.26, .36, .07, .12, .02), paintM, .7, .25, 0);
  const panel = add(slab(.05, .3, .3, .02, .012), paintM, .5, .17, 0, -.5);        // face avant sous le volant
  for (const z of [-.47, .47]) add(slab(.58, .16, .13, .07, .02), paintM, -.02, .12, z); // pontons
  add(slab(.34, .36, .04, .1, .012), blk, -.2, .12, 0);                            // baquet
  const back = add(new THREE.CylinderGeometry(.2, .19, .4, 14, 1, true, Math.PI, Math.PI), two(M(0x17181b, 12)), -.26, .33, 0, .14);
  // moteur Honda, à droite du pilote
  add(box(.24, .2, .2), steel, -.34, .25, .38); add(box(.25, .07, .2), wht, -.34, .39, .38); add(box(.05, .19, .19), hred, -.34, .25, .49); add(box(.1, .1, .1), blk, -.2, .34, .4);
  { const e = add(cyl(.045, .22, 10), dark, -.58, .3, .34); e.rotation.z = Math.PI / 2; }
  { const e = add(cyl(.02, 1.02, 8), steel, -.53, .14, 0); e.rotation.x = Math.PI / 2; const d1 = add(cyl(.09, .012, 16), steel, -.53, .14, -.2), d2 = add(cyl(.085, .014, 16), M(0xc9a23a, 60), -.53, .14, .22); d1.rotation.x = d2.rotation.x = Math.PI / 2; }
  add(box(.06, .09, .02), steel, .72, .2, .1, -.5); add(box(.06, .09, .02), steel, .72, .2, -.1, -.5);
  // volant
  const col = new THREE.Group(), tilt = new THREE.Group(), sw = new THREE.Group(); col.position.set(.27, .56, 0); col.rotation.y = Math.PI / 2; tilt.rotation.x = -.75; sw.rotation.order = 'ZXY';
  sw.add(new THREE.Mesh(new THREE.TorusGeometry(.15, .02, 8, 22), blk), new THREE.Mesh(box(.28, .035, .015), steel), new THREE.Mesh(box(.035, .14, .015), steel)); sw.children[2].position.y = -.07;
  const shaft = new THREE.Mesh(cyl(.014, .5, 6), steel); shaft.rotation.x = Math.PI / 2; shaft.position.z = -.25; tilt.add(sw, shaft); col.add(tilt); body.add(col);
  // pilote
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8), torso = new THREE.Group(); torso.position.set(-.2, .2, 0); body.add(torso);
  add(cap(.15, .22), suit, -.05, .3, 0, .2, torso);
  for (const z of [-.11, .11]) { add(cap(.07, .3), suit, .2, .28, z * 1.2, -1.15); add(cap(.055, .32), suit, .52, .27, z * 1.5, 1.2); add(box(.2, .07, .09), glove, .68, .17, z * 1.5, .9); }
  const head = new THREE.Group(); head.position.set(-.07, .62, 0); torso.add(head);
  { const h = new THREE.Mesh(new THREE.SphereGeometry(.16, 18, 14), helm); h.scale.set(1.08, 1, .98); head.add(h); add(box(.1, .08, .2), helm, .1, -.1, 0, 0, head); }
  const arms = [-1, 1].map(sd => { const a = new THREE.Mesh(cyl(.05, 1, 8), suit), h = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6), glove); body.add(a, h); return { a, h, sh: new THREE.Vector3(-.2, .66, sd * .2), sd }; });
  // roues
  const tyreG = (r, hw) => { const q = new THREE.LatheGeometry([[r * .6, -hw], [r * .92, -hw], [r, -hw * .72], [r, hw * .72], [r * .92, hw], [r * .6, hw]].map(p => new THREE.Vector2(p[0], p[1])), 18); q.rotateX(Math.PI / 2); return q; };
  const wheel = (x, z, r, hw) => { const p = new THREE.Group(), s = new THREE.Group(), rim = new THREE.Mesh(cyl(r * .62, hw * 1.9, 14), steel), hub = new THREE.Mesh(box(r * .9, r * .16, hw * 1.96), dark); rim.rotation.x = Math.PI / 2; s.add(new THREE.Mesh(tyreG(r, hw), rub), rim, hub); p.add(s); p.position.set(x, r, z); p.spin = s; body.add(p); return p; };
  const fr = [wheel(.52, -.46, .13, .065), wheel(.52, .46, .13, .065)], re = [wheel(-.53, -.45, .14, .1), wheel(-.53, .45, .14, .1)];
  let faceT = null, numT = null;
  if (!ghost) {
    const sc = document.createElement('canvas'); sc.width = sc.height = 64; { const x = sc.getContext('2d'), q = x.createRadialGradient(32, 32, 6, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); sh.rotation.x = -Math.PI / 2; sh.position.y = .035; g.add(sh);
    // visage : dans le casque et sur la plaque derrière le baquet ; numéro sur le carénage
    const fc = document.createElement('canvas'), nc = document.createElement('canvas'); fc.width = fc.height = 256; nc.width = nc.height = 64; faceT = new THREE.CanvasTexture(fc); numT = new THREE.CanvasTexture(nc); faceT.colorSpace = numT.colorSpace = THREE.SRGBColorSpace; faceT.anisotropy = 4;
    const fm = new THREE.MeshBasicMaterial({ map: faceT }), nm = new THREE.MeshLambertMaterial({ map: numT });
    const f1 = new THREE.Mesh(new THREE.CircleGeometry(.118, 24), fm); f1.position.set(.128, .01, 0); f1.rotation.y = Math.PI / 2; head.add(f1);
    const v = new THREE.Mesh(new THREE.RingGeometry(.116, .135, 24), blk); v.position.copy(f1.position); v.position.x += .001; v.rotation.y = Math.PI / 2; head.add(v);
    const plate = new THREE.Group(); plate.position.set(-.5, .42, 0); plate.rotation.set(0, -Math.PI / 2, 0); plate.rotation.order = 'YXZ'; plate.rotation.x = -.14; body.add(plate);
    plate.add(new THREE.Mesh(new THREE.CircleGeometry(.19, 28), paintM), new THREE.Mesh(new THREE.CircleGeometry(.168, 28), fm)); plate.children[1].position.z = .004;
    const n1 = new THREE.Mesh(new THREE.PlaneGeometry(.2, .2), nm); n1.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); n1.position.set(.7, .337, 0); body.add(n1);
    const n2 = new THREE.Mesh(new THREE.PlaneGeometry(.17, .17), nm); n2.rotation.y = Math.PI / 2; n2.position.set(.045, .15, 0); panel.add(n2);
    g.paint = (c1, c2, n, src) => {
      paintM.color.set(c1); helm.color.set(c2);
      const x = nc.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#17181c'; x.font = '800 46px "Barlow Semi Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 32, 35); numT.needsUpdate = true;
      const im = new Image(); im.onload = () => { fc.getContext('2d').drawImage(im, 0, 0, 256, 256); faceT.needsUpdate = true; }; im.src = src;
    };
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0); let lean = 0, nod = 0, rollS = 0, t = 0;
  g.pose = (c, z, pitch, dt) => {
    const ay = c.ay || 0, ax = c.ax || 0, k = Math.min(1, dt * 8); t += dt;
    // le châssis se tord : la roue arrière intérieure se soulève en appui
    const roll = clamp(-ay * .0035, -.045, .045); rollS += (roll - rollS) * k; lean += (clamp(ay * .028, -.34, .34) - lean) * k; nod += (clamp(-ax * .02, -.1, .16) - nod) * k;
    const shake = dt ? Math.sin(t * 61) * .0016 * Math.min(1, (c.u || 0) / 6) : 0;
    g.position.set(c.x, z, -c.y); g.rotation.set(0, c.psi, pitch, 'YZX');
    body.rotation.set(-rollS, 0, clamp(ax, -6, 3) * .003); body.position.y = Math.abs(rollS) * .5 + shake;
    torso.rotation.set(lean * .45, 0, -nod * .5); head.rotation.set(lean * .9, clamp(c.wheel * 1.2, -.5, .5), -nod);
    fr.forEach(f => { f.rotation.y = c.wheel; f.rotation.x = -c.wheel * .25; }); const sp = c.lock ? 0 : (c.u || 0) * dt / .14; fr.forEach(f => f.spin.rotation.z -= (c.u || 0) * dt / .13); re.forEach(f => f.spin.rotation.z -= sp);
    const a = clamp(c.wheel * 3.2, -1.6, 1.6); sw.rotation.z = a;
    for (const o of arms) { // les mains suivent le volant
      A.set(-o.sd * .15, 0, 0); sw.localToWorld(A); body.worldToLocal(A); B.copy(A).sub(o.sh); const l = B.length();
      o.h.position.copy(A); o.a.position.copy(o.sh).addScaledVector(B, .5); o.a.scale.y = l; o.a.quaternion.setFromUnitVectors(UP, B.normalize());
    }
  };
  g.cockpit = on => { head.visible = !on; torso.visible = !on; back.visible = !on; };
  g.rear = k => { const p = re[k < 0 ? 0 : 1]; return A.set(0, 0, 0).applyMatrix4(p.matrixWorld); };
  return g;
}

// Traces de gomme laissées quand l'arrière glisse ou se bloque
export function buildSkids(n = 360) {
  const pos = new Float32Array(n * 12), geo = new THREE.BufferGeometry(), idx = []; for (let i = 0; i < n; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  const at = new THREE.BufferAttribute(pos, 3); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', at); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.frustumCulled = false; let q = 0;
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
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false }));
  m.frustumCulled = false; m.renderOrder = 2;
  m.paint = (i, c, a) => { for (let k = 0; k < 4; k++) col.set([c[0], c[1], c[2], a], i * 16 + k * 4); }; m.flush = () => { ca.needsUpdate = true; };
  return m;
}
