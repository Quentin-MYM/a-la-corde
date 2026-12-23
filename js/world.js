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
  return { root, marks };
}

export function buildKart(ghost) {
  const g = new THREE.Group(), M = (c, o) => ghost ? new THREE.MeshLambertMaterial({ color: ghost, transparent: true, opacity: .28, depthWrite: false }) : lam(c, o);
  const red = M(0xd6281f), hel = M(0xd6281f), blk = M(0x1c1d21), wht = M(0xf2f1ec), gry = M(0x7d8087), rub = M(0x121214);
  const B = (w, h, d, x, y, z, m, r) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (r) o.rotation.z = r; g.add(o); return o; };
  B(1.5, .05, .6, 0, .1, 0, gry); B(.34, .2, 1.16, .84, .2, 0, blk); B(.3, .2, .62, .74, .33, 0, red, -.35); B(.95, .2, .2, .02, .2, .56, red); B(.95, .2, .2, .02, .2, -.56, red); B(.2, .22, 1.2, -.9, .2, 0, blk); B(.22, .08, .34, .55, .5, 0, wht, .9);
  B(.42, .3, .3, -.42, .3, -.42, gry); B(.12, .5, .44, -.42, .42, 0, blk, .25); B(.4, .08, .42, -.22, .2, 0, blk);
  // pilote
  const body = B(.28, .52, .42, -.24, .52, 0, wht, .22), head = new THREE.Group(), hm = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 12), hel), vis = new THREE.Mesh(new THREE.SphereGeometry(.172, 14, 8, -.75, 1.5, 1.2, .55), blk); vis.rotation.y = Math.PI; vis.scale.setScalar(1.01); head.add(hm, vis); head.position.set(-.22, .95, 0); g.add(head);
  B(.62, .13, .14, .22, .3, .15, blk, -.1); B(.62, .13, .14, .22, .3, -.15, blk, -.1);
  const arms = [B(.44, .09, .09, .02, .6, .23, wht, -.25), B(.44, .09, .09, .02, .6, -.23, wht, -.25)];
  const sw = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(.15, .018, 8, 22), blk), bar = new THREE.Mesh(new THREE.BoxGeometry(.28, .03, .02), red); sw.add(ring, bar); const col = new THREE.Group(); col.position.set(.26, .56, 0); col.rotation.set(0, Math.PI / 2, 0); sw.rotation.order = 'ZXY'; const tilt = new THREE.Group(); tilt.rotation.x = -.75; tilt.add(sw); col.add(tilt); g.add(col);
  const wh = (x, z, w) => { const p = new THREE.Group(), o = new THREE.Mesh(new THREE.CylinderGeometry(.135, .135, w, 18), rub), h = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, w + .01, 8), gry); o.rotation.x = h.rotation.x = Math.PI / 2; const s = new THREE.Group(); s.add(o, h); p.add(s); p.position.set(x, .135, z); p.spin = s; g.add(p); return p; };
  const fr = [wh(.53, .5, .13), wh(.53, -.5, .13)], re = [wh(-.54, .52, .2), wh(-.54, -.52, .2)];
  if (!ghost) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); const s = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); s.rotation.x = -Math.PI / 2; s.position.y = .035; g.add(s); }
  g.pose = (c, z, pitch, dt) => { g.position.set(c.x, z, -c.y); g.rotation.set(0, c.psi, pitch, 'YZX'); fr.forEach(f => f.rotation.y = c.wheel); [...fr, ...re].forEach(f => f.spin.rotation.z -= c.u * dt / .135); sw.rotation.z = c.wheel * 3; };
  if (!ghost) { // numéro sur le pare-chocs arrière et le carénage avant
    const c = document.createElement('canvas'); c.width = c.height = 64; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const mt = new THREE.MeshLambertMaterial({ map: t }), P = (w, x, y, ry, rx) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, w), mt), h = new THREE.Group(); o.rotation.x = rx; h.rotation.y = ry; h.position.set(x, y, 0); h.add(o); g.add(h); };
    P(.24, -1.006, .2, -Math.PI / 2, 0);
    g.paint = (c1, c2, n) => { red.color.set(c1); hel.color.set(c2); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#17181c'; x.font = '800 46px "Barlow Semi Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 32, 35); t.needsUpdate = true; };
  }
  g.cockpit = on => { head.visible = body.visible = !on; };
  return g;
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
