// Modèle physique partagé par le jeu et par le calcul de la trajectoire idéale.
// Unités SI. x = est, y = nord, angles en radians, gauche = positif.
export const KART = {
  mass: 228,        // Sodi SR4 GX270 (148 kg) + pilote équipé (80 kg)
  wheelbase: 1.07,
  force: 400,       // poussée à la roue du GX270, un seul rapport (N), estimation
  vLimit: 18.6,     // régulateur moteur : ~67 km/h, estimation
  cda: 0.39,        // 1/2 rho Cx S
  roll: 0.17,       // résistance au roulement (m/s²)
  engineBrake: 0.75,// frein moteur, pied levé (m/s²)
  aBrake: 6.2,      // freins arrière uniquement (m/s²)
  aLat: 11.4,       // adhérence latérale, ~1,16 g, pneus de location
  slipPeak: 0.06,
  scrub: 0.04
};
const G = KART, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const engineAcc = v => {
  const cut = clamp((G.vLimit + .3 - v) / .9, 0, 1);
  return G.force / G.mass * cut;
};
export const dragAcc = v => G.cda * v * v / G.mass + G.roll;
const scrubAcc = ay => G.scrub * ay + G.slipPeak * ay * ay / G.aLat;

// ---------- Circuit ----------
export function buildTrack(raw, reverse) {
  let p = raw.p.map(a => a.slice()), wl = raw.wl.slice(), wr = raw.wr.slice();
  if (reverse) {
    const flip = a => [a[0], ...a.slice(1).reverse()];
    p = flip(p); [wl, wr] = [flip(wr), flip(wl)];
  }
  const M = p.length, cum = [0];
  for (let i = 0; i < M; i++) { const a = p[i], b = p[(i + 1) % M]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[M], N = Math.round(L), ds = L / N;
  const x = [], y = [], WL = [], WR = [];
  for (let i = 0, k = 0; i < N; i++) {
    const s = i * ds; while (cum[k + 1] < s) k++;
    const f = (s - cum[k]) / (cum[k + 1] - cum[k]), j = (k + 1) % M, mix = (a, b) => a + (b - a) * f;
    x.push(mix(p[k][0], p[j][0])); y.push(mix(p[k][1], p[j][1])); WL.push(mix(wl[k], wl[j])); WR.push(mix(wr[k], wr[j]));
  }
  const tx = [], ty = [], nx = [], ny = [];
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N, dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy);
    tx.push(dx / l); ty.push(dy / l); nx.push(-dy / l); ny.push(dx / l);
  }
  // Pont : la piste se croise elle-même. On cherche le croisement.
  let up = -1, low = -1, best = 9;
  for (let i = 0; i < N; i++) for (let j = i + 60; j < N; j++) {
    if (N - j + i < 60) continue;
    const d = Math.hypot(x[i] - x[j], y[i] - y[j]);
    if (d < best) { best = d; up = i; low = j; }
  }
  if (reverse) [up, low] = [low, up];
  const z = new Array(N).fill(0), gap = (i, c) => { const d = Math.abs(i - c); return Math.min(d, N - d) * ds; };
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  for (let i = 0; i < N; i++) z[i] = raw.bridge[0] * ease(1 - (gap(i, up) - 6) / 24) - raw.bridge[1] * ease(1 - (gap(i, low) - 7) / 20);
  const bridge = { up, low };
  // Dégagement avant les pneus, de chaque côté
  const side = (sg) => {
    const out = [];
    for (let i = 0; i < N; i++) {
      const w = sg > 0 ? WL[i] : WR[i]; let m = 3.6;
      if (gap(i, up) < 13) m = .55; else if (gap(i, low) < 10) m = .55;
      else for (let t = .5; t <= 8.4; t += .3) {
        const px = x[i] + sg * nx[i] * (w + t), py = y[i] + sg * ny[i] * (w + t); let hit = false;
        for (let j = 0; j < N; j += 1) {
          if (Math.min(Math.abs(i - j), N - Math.abs(i - j)) * ds < 8) continue;
          const qx = px - x[j], qy = py - y[j];
          if (qx * qx + qy * qy > 40) continue;
          const lat = qx * nx[j] + qy * ny[j], lon = Math.abs(qx * tx[j] + qy * ty[j]);
          if (lon < 1 && lat < WL[j] && lat > -WR[j]) { hit = true; break; }
        }
        if (hit) { m = Math.min(m, t / 2 - .1); break; }
      }
      out.push(Math.max(.4, m));
    }
    const sm = out.map((_, i) => { let v = 9; for (let k = -3; k <= 3; k++) v = Math.min(v, out[(i + k + N) % N]); return v; });
    return sm.map((_, i) => { let v = 0; for (let k = -3; k <= 3; k++) v += sm[(i + k + N) % N]; return v / 7; });
  };
  return { N, L: N * ds, ds, x, y, z, tx, ty, nx, ny, wl: WL, wr: WR, ml: side(1), mr: side(-1), bridge, reverse: !!reverse };
}

export function locate(T, px, py, hint, win = 14) {
  const { N } = T; let bi = hint, bd = 1e9;
  const a = win >= N / 2 ? 0 : -win, b = win >= N / 2 ? N - 1 : win;
  for (let k = a; k <= b; k++) { const i = (hint + k + N * 2) % N, d = (px - T.x[i]) ** 2 + (py - T.y[i]) ** 2; if (d < bd) { bd = d; bi = i; } }
  const dx = px - T.x[bi], dy = py - T.y[bi];
  const f = clamp((dx * T.tx[bi] + dy * T.ty[bi]) / T.ds, -.5, .5);
  return { i: bi, f, s: ((bi + f) * T.ds + T.L) % T.L, n: dx * T.nx[bi] + dy * T.ny[bi] };
}
export const lerpAt = (T, arr, i, f) => { const j = (i + (f < 0 ? T.N - 1 : 1)) % T.N, g = Math.abs(f); return arr[i] * (1 - g) + arr[j] * g; };

// ---------- Vitesse maximale possible le long d'une ligne ----------
export function profile(T, off, grip = .97) {
  const N = T.N, X = new Float64Array(N), Y = new Float64Array(N), D = new Float64Array(N), k0 = new Float64Array(N), k = new Float64Array(N), v = new Float64Array(N);
  for (let i = 0; i < N; i++) { X[i] = T.x[i] + T.nx[i] * off[i]; Y[i] = T.y[i] + T.ny[i] * off[i]; }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; D[i] = Math.hypot(X[j] - X[i], Y[j] - Y[i]); }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 2) % N, b = (i + 2) % N, ax = X[i] - X[a], ay = Y[i] - Y[a], bx = X[b] - X[i], by = Y[b] - Y[i], cx = X[b] - X[a], cy = Y[b] - Y[a];
    k0[i] = 2 * (ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy) + 1e-9);
  }
  const A = G.aLat * grip;
  for (let i = 0; i < N; i++) { k[i] = (k0[(i + N - 1) % N] + 2 * k0[i] + k0[(i + 1) % N]) / 4; v[i] = Math.min(G.vLimit, Math.sqrt(A / (Math.abs(k[i]) + 1e-6))); }
  for (let q = 0; q < 2 * N; q++) { // freinage, à rebours
    const i = (2 * N - 1 - q) % N, j = (i + 1) % N, u = v[j], ay = Math.min(A, u * u * Math.abs(k[j]));
    const dec = G.aBrake * .93 * Math.sqrt(Math.max(0, 1 - (ay / A) ** 2)) + dragAcc(u) + scrubAcc(ay) + G.engineBrake * .6;
    const m = Math.sqrt(u * u + 2 * dec * D[i]); if (v[i] > m) v[i] = m;
  }
  for (let q = 0; q < 2 * N; q++) { // accélération
    const i = q % N, j = (i + 1) % N, u = v[i], ay = Math.min(A, u * u * Math.abs(k[i]));
    const acc = engineAcc(u) - dragAcc(u) - scrubAcc(ay), m = Math.sqrt(Math.max(4, u * u + 2 * acc * D[i])); if (v[j] > m) v[j] = m;
  }
  let t = 0; for (let i = 0; i < N; i++) t += 2 * D[i] / (v[i] + v[(i + 1) % N]);
  return { t, v, k, X, Y, D };
}

// ---------- Dynamique du kart ----------
export const newKart = () => ({ x: 0, y: 0, psi: 0, u: 0, w: 0, r: 0, steer: 0, ay: 0, slide: 0, over: 0, wheel: 0 });
export const steerMax = V => Math.min(.5, Math.atan(G.wheelbase * 1.22 * G.aLat / Math.max(V * V, 1)));
export function stepKart(c, inp, dt, surf) {
  // surf : { grip, drag }
  const V = Math.hypot(c.u, c.w), ds = clamp(inp.steer - c.steer, -7 * dt, 7 * dt);
  c.steer += ds;
  const d = c.steer * steerMax(V); c.wheel = d;
  const brk = inp.brk, thr = brk > .05 ? 0 : inp.thr; // sécurité gaz/frein du SR4
  const A = G.aLat * surf.grip, cap = A * Math.sqrt(1 - (.8 * brk) ** 2);
  const beta = Math.atan2(c.w, Math.max(c.u, .8));
  const q = beta / G.slipPeak, sat = q / Math.pow(1 + q ** 4, .25);
  const ay = -cap * sat;
  const want = c.u * Math.tan(d) / G.wheelbase, lim = 1.05 * cap / Math.max(V, 1);
  c.over = Math.max(0, Math.abs(want) / lim - 1);
  let rd = clamp(want, -lim, lim);
  const ex = Math.abs(beta) - G.slipPeak * 1.4; if (ex > 0) rd += Math.sign(beta) * ex * 9 * Math.min(1, V / 5);
  c.r += (rd - c.r) * Math.min(1, dt / .07);
  let ax = thr * engineAcc(c.u) - dragAcc(V) * (V > .2 ? 1 : V * 5) - (1 - thr) * G.engineBrake * clamp(V - .6, 0, 1)
    - G.scrub * Math.abs(ay) - 3 * Math.min(1, c.over) - surf.drag * Math.min(1, V / 2);
  if (brk > 0) ax -= brk * G.aBrake * Math.min(1, surf.grip * 1.1) * Math.sqrt(Math.max(.1, 1 - .5 * (ay / G.aLat) ** 2)) * Math.min(1, V / .7);
  c.u += (ax + c.r * c.w) * dt; c.w += (ay - c.r * c.u) * dt;
  if (V < 3) c.w *= 1 - Math.min(1, 6 * dt * (1 - V / 3));
  if (c.u < 0) c.u = 0;
  c.psi += c.r * dt;
  const C = Math.cos(c.psi), S = Math.sin(c.psi);
  c.x += (c.u * C - c.w * S) * dt; c.y += (c.u * S + c.w * C) * dt;
  c.ay = ay; c.slide = Math.max(0, Math.abs(q) - 1);
}
// Pneus en bord de piste : on glisse le long, en perdant de la vitesse
export function collide(T, c, loc) {
  const L = lerpAt(T, T.wl, loc.i, loc.f) + T.ml[loc.i] - .5, R = lerpAt(T, T.wr, loc.i, loc.f) + T.mr[loc.i] - .5;
  let over = 0, sg = 0;
  if (loc.n > L) { over = loc.n - L; sg = 1; } else if (loc.n < -R) { over = -R - loc.n; sg = -1; }
  if (!sg) return 0;
  const nx = T.nx[loc.i] * sg, ny = T.ny[loc.i] * sg, C = Math.cos(c.psi), S = Math.sin(c.psi);
  c.x -= nx * over; c.y -= ny * over;
  let vx = c.u * C - c.w * S, vy = c.u * S + c.w * C; const vn = vx * nx + vy * ny;
  if (vn > 0) {
    vx -= nx * vn * 1.25; vy -= ny * vn * 1.25; const f = Math.max(.4, 1 - .09 * vn); vx *= f; vy *= f;
    const a = Math.atan2(T.ty[loc.i], T.tx[loc.i]); let e = a - c.psi; e = Math.atan2(Math.sin(e), Math.cos(e)); c.psi += e * .35;
    const C2 = Math.cos(c.psi), S2 = Math.sin(c.psi); c.u = Math.max(0, vx * C2 + vy * S2); c.w = -vx * S2 + vy * C2;
  }
  return Math.max(0, vn);
}
export function surfaceAt(T, loc) {
  const l = lerpAt(T, T.wl, loc.i, loc.f), r = lerpAt(T, T.wr, loc.i, loc.f), out = Math.max(loc.n - l, -r - loc.n);
  const g = clamp((out + .1) / .8, 0, 1); // 0 = piste, 1 = les quatre roues dans l'herbe
  return { grip: 1 - .42 * g, drag: 2.4 * g, out };
}
// Pilote automatique : suit la ligne idéale (démo et tour de référence)
export function autopilot(T, line, c, loc) {
  const N = T.N, V = Math.hypot(c.u, c.w), la = 1.6 + .2 * V, at = d => { const q = (loc.s + d) / T.ds, i = Math.floor(q) % N, f = q - Math.floor(q), j = (i + 1) % N; return [line.X[i] + (line.X[j] - line.X[i]) * f, line.Y[i] + (line.Y[j] - line.Y[i]) * f, line.v[i] + (line.v[j] - line.v[i]) * f, line.k[i]]; };
  const [gx, gy] = at(la), dx = gx - c.x, dy = gy - c.y, dist = Math.hypot(dx, dy);
  const dir = c.psi + Math.atan2(c.w, Math.max(c.u, 1)) * .5; let e = Math.atan2(dy, dx) - dir; e = Math.atan2(Math.sin(e), Math.cos(e));
  const d = Math.atan(2 * G.wheelbase * Math.sin(e) / dist), steer = clamp(d / steerMax(V), -1, 1);
  const vt = at(.1 * V + .3)[2], dv = vt - V;
  return { steer, thr: clamp(.55 + dv * 3, 0, 1), brk: dv < -.25 ? clamp((-dv - .15) * 1.6, 0, 1) : 0 };
}
