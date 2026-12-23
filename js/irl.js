// Mode IRL : le téléphone enregistre GPS et accéléromètre sur le vrai circuit ; ici on en refait des tours comparables à ceux du jeu.
// Rien ne dépend de la façon dont le téléphone est rangé : le sens des axes, son orientation dans la poche et le retard du GPS
// sont retrouvés dans les données elles-mêmes, en comparant l'accéléromètre à ce que le GPS dit des accélérations.
import * as P from './physics.js';
import { newRec } from './coach.js';

const clamp = (x, a, b) => x < a ? a : x > b ? b : x, G0 = 9.81, K = P.KART, HZ = 20, W = 10;
// Origine du repère du jeu sur le terrain. Lohéac : calé sur le tracé du karting dans OpenStreetMap (écart moyen 1 m).
// © les contributeurs d'OpenStreetMap, licence ODbL.
export const GEO = { 'Lohéac': { lat: 47.866995, lon: -1.89682, rot: .0015 } };
export function projector(geo) {
  const f = geo.lat * Math.PI / 180, MLAT = 111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f), MLON = 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + .118 * Math.cos(5 * f), c = Math.cos(geo.rot), s = Math.sin(geo.rot);
  return {
    xy(lat, lon) { const e = (lon - geo.lon) * MLON, n = (lat - geo.lat) * MLAT; return [c * e + s * n, -s * e + c * n]; },
    ll(x, y) { return [geo.lat + (s * x + c * y) / MLAT, geo.lon + (c * x - s * y) / MLON]; },
    vel(spd, hdg) { const h = hdg * Math.PI / 180, e = spd * Math.sin(h), n = spd * Math.cos(h); return [c * e + s * n, -s * e + c * n]; },
  };
}

// ---------- Enregistrement ----------
// gps : [t, lat, lon, précision, vitesse, cap] (-1 = inconnu) ; imu : 10 valeurs par vingtième de seconde
// [t, accélération avec pesanteur x y z, accélération seule x y z, vitesse de rotation alpha beta gamma]
export const newRaw = (t0 = Date.now()) => ({ v: 1, t0, gps: [], imu: new Float32Array(W * 4096), ni: 0, gaps: [], bin: null });
export function addFix(raw, p, now = Date.now()) {
  const c = p.coords; let ts = p.timestamp; if (!(Math.abs(ts - now) < 6e5)) ts = now;
  const t = (ts - raw.t0) / 1000, last = raw.gps[raw.gps.length - 1], num = x => x == null || !isFinite(x) || x < 0 ? -1 : x;
  if (!isFinite(c.latitude) || !isFinite(c.longitude) || (last && t <= last[0] + .05)) return null;
  const g = [t, c.latitude, c.longitude, num(c.accuracy), num(c.speed), num(c.heading)]; raw.gps.push(g); return g;
}
function flush(raw, b) {
  if (raw.ni * W >= raw.imu.length) { const a = new Float32Array(raw.imu.length * 2); a.set(raw.imu); raw.imu = a; }
  const o = raw.ni++ * W, s = b.s, m = raw.imu; m[o] = (b.k + .5) / HZ;
  for (let q = 0; q < 3; q++) { m[o + 1 + q] = s[q] / b.n; m[o + 4 + q] = b.un ? s[3 + q] / b.un : NaN; m[o + 7 + q] = b.rn ? s[6 + q] / b.rn : NaN; }
}
export function addMotion(raw, e, now = Date.now()) {
  const a = e.accelerationIncludingGravity, u = e.acceleration, r = e.rotationRate; if (!a || a.x == null) return;
  const k = Math.floor((now - raw.t0) / 1000 * HZ); let b = raw.bin;
  if (!b || b.k !== k) { if (b && b.n) flush(raw, b); b = raw.bin = { k, n: 0, un: 0, rn: 0, s: new Float64Array(9) }; }
  const s = b.s; b.n++; s[0] += a.x; s[1] += a.y; s[2] += a.z;
  if (u && u.x != null) { b.un++; s[3] += u.x; s[4] += u.y; s[5] += u.z; }
  if (r && r.alpha != null) { b.rn++; s[6] += r.alpha; s[7] += r.beta; s[8] += r.gamma; }
}
export function endRaw(raw, now = Date.now()) { if (raw.bin && raw.bin.n) flush(raw, raw.bin); raw.bin = null; raw.dur = (now - raw.t0) / 1000; return raw; }
// pour garder ou envoyer une session brute
export function toJSON(raw) { const u = new Uint8Array(raw.imu.buffer, 0, raw.ni * W * 4); let s = ''; for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode(...u.subarray(i, i + 4096)); return { v: 1, t0: raw.t0, dur: raw.dur, gps: raw.gps.map(g => [+g[0].toFixed(3), +g[1].toFixed(7), +g[2].toFixed(7), +g[3].toFixed(1), +g[4].toFixed(2), +g[5].toFixed(1)]), ni: raw.ni, imu: btoa(s), gaps: raw.gaps }; }
export function fromJSON(o) { const b = atob(o.imu || ''), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return { v: 1, t0: o.t0, dur: o.dur, gps: o.gps || [], imu: new Float32Array(u.buffer, 0, u.length >> 2), ni: o.ni || 0, gaps: o.gaps || [], bin: null }; }

// ---------- Outils ----------
const median = a => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : NaN; };
// passe-bas sans retard (un aller, un retour), les trous sont comblés par la dernière valeur connue
function smooth(a, tau, dt) {
  const n = a.length, o = new Float64Array(n), k = 1 - Math.exp(-dt / tau); let y = NaN;
  for (let i = 0; i < n; i++) { const x = a[i]; if (x === x) y = y === y ? y + (x - y) * k : x; o[i] = y; }
  y = NaN; for (let i = n - 1; i >= 0; i--) { const x = o[i]; if (x === x) y = y === y ? y + (x - y) * k : x; o[i] = y; }
  if (!(y === y)) o.fill(0); else for (let i = 0; i < n && !(o[i] === o[i]); i++) o[i] = y;
  return o;
}
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---------- Analyse d'une session ----------
export function analyse(T, L, raw, geo) {
  const N = T.N, pr = projector(geo), F = [];
  for (const g of raw.gps) { const [x, y] = pr.xy(g[1], g[2]); F.push({ t: g[0], x, y, acc: g[3], spd: g[4], hdg: g[5] }); }
  F.sort((a, b) => a.t - b.t);
  const dur = F.length ? F[F.length - 1].t - F[0].t : 0, base = { fixes: F.length, dur, acc: median(F.filter(f => f.acc >= 0).map(f => f.acc)) };
  if (F.length < 20 || dur < 20) return { ok: false, why: 'short', ...base };
  { let cx = 0, cy = 0; for (let i = 0; i < N; i++) { cx += T.x[i] / N; cy += T.y[i] / N; } const far = median(F.map(f => Math.hypot(f.x - cx, f.y - cy))); if (far > 400) return { ok: false, why: 'far', km: far / 1000, ...base }; }

  // 1. vitesse à chaque point : celle que donne le GPS (effet Doppler, précise), sinon la différence des positions
  for (let k = 0; k < F.length; k++) {
    const f = F[k], a = F[Math.max(0, k - 1)], b = F[Math.min(F.length - 1, k + 1)], dt = b.t - a.t; let vx = dt > 0 && dt < 5 ? (b.x - a.x) / dt : 0, vy = dt > 0 && dt < 5 ? (b.y - a.y) / dt : 0;
    if (f.spd > 1 && f.hdg >= 0) [vx, vy] = pr.vel(f.spd, f.hdg); else if (f.spd >= 0) { const m = Math.hypot(vx, vy); if (m > .3) { vx *= f.spd / m; vy *= f.spd / m; } else vx = vy = 0; }
    f.vx = vx; f.vy = vy; f.v = f.spd >= 0 ? f.spd : Math.hypot(vx, vy);
  }
  // 2. positions lissées : la vitesse donne la forme du trajet d'un point au suivant, la position corrige la dérive
  for (let k = 0, q = null; k < F.length; k++) { const f = F[k], p = F[k - 1]; if (!p || f.t - p.t > 3.5) { q = [f.x, f.y]; f.seg = p ? p.seg + 1 : 0; } else { const h = f.t - p.t; q = [q[0] + (p.vx + f.vx) / 2 * h, q[1] + (p.vy + f.vy) / 2 * h]; f.seg = p.seg; } f.rx = f.x - q[0]; f.ry = f.y - q[1]; f.qx = q[0]; f.qy = q[1]; }
  for (let a = 0; a < F.length;) { let b = a; while (b < F.length && F[b].seg === F[a].seg) b++; const s = F.slice(a, b), dt = Math.max(.2, (s[s.length - 1].t - s[0].t) / Math.max(1, s.length - 1)), rx = smooth(s.map(f => f.rx), 2.5, dt), ry = smooth(s.map(f => f.ry), 2.5, dt); s.forEach((f, k) => { f.x = f.qx + rx[k]; f.y = f.qy + ry[k]; }); a = b; }

  // 3. décalage du GPS : on fait glisser toute la trace pour qu'elle colle au mieux à la piste (écart mesuré en travers de la piste)
  const mov = F.filter(f => f.v > 4), sub = mov.filter((_, k) => k % Math.max(1, Math.ceil(mov.length / 240)) === 0);
  const slide = (pts, dx, dy, its) => { let rms = 0, n = 0, well = false;
    for (let it = 0; it < its; it++) { let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0, ss = 0; n = 0;
      for (const f of pts) { const px = f.x + dx, py = f.y + dy, ux = f.vx / f.v, uy = f.vy / f.v; let bd = 196, bi = -1;
        for (let i = 0; i < N; i++) { if (T.tx[i] * ux + T.ty[i] * uy < .5) continue; const d = (L.X[i] - px) ** 2 + (L.Y[i] - py) ** 2; if (d < bd) { bd = d; bi = i; } }
        if (bi < 0) continue; const nx = T.nx[bi], ny = T.ny[bi], e = (L.X[bi] - px) * nx + (L.Y[bi] - py) * ny; a11 += nx * nx; a12 += nx * ny; a22 += ny * ny; b1 += nx * e; b2 += ny * e; ss += e * e; n++; }
      if (n < 12) return { dx, dy, rms: 99, n, well: false }; const det = a11 * a22 - a12 * a12; rms = Math.sqrt(ss / n); well = det > .05 * (a11 + a22) ** 2; if (!well) break; dx += (a22 * b1 - a12 * b2) / det; dy += (a11 * b2 - a12 * b1) / det; }
    return { dx, dy, rms, n, well }; };
  let fit = null; for (const sx of [0, -12, 12]) for (const sy of [0, -12, 12]) { const r = slide(sub, sx, sy, 8); if (!fit || r.n > fit.n * 1.15 || (r.n > fit.n * .87 && r.rms < fit.rms)) fit = r; }
  if (!fit || fit.n < 12) return { ok: false, why: 'short', ...base };
  fit = slide(sub, fit.dx, fit.dy, 12); fit.shift = Math.hypot(fit.dx, fit.dy);
  if (fit.rms > 7 || fit.shift > 40 || fit.n < sub.length * .5) return { ok: false, why: 'nofit', fit, ...base };
  // ce décalage dérive pendant la session : il est recalé par tranches de 40 s (un tour environ), sans s'écarter de plus de 5 m du calage d'ensemble
  const tw = []; for (let a = mov[0].t; a < mov[mov.length - 1].t; a += 20) { const w = mov.filter(f => f.t >= a && f.t < a + 40), r = w.length >= 25 ? slide(w, fit.dx, fit.dy, 4) : null, ok = r && r.well && r.n >= 20, ex = ok ? r.dx - fit.dx : 0, ey = ok ? r.dy - fit.dy : 0, k = Math.min(1, 5 / Math.max(1e-6, Math.hypot(ex, ey))); tw.push({ dx: fit.dx + ex * k, dy: fit.dy + ey * k }); }
  fit.drift = tw.length ? Math.max(...tw.map(w => Math.hypot(w.dx - fit.dx, w.dy - fit.dy))) : 0;
  for (const f of F) { let dx = fit.dx, dy = fit.dy; if (tw.length) { const u = clamp((f.t - mov[0].t - 20) / 20, 0, tw.length - 1), a = Math.min(tw.length - 1, Math.floor(u)), b = Math.min(tw.length - 1, a + 1), g = u - a; dx = tw[a].dx + (tw[b].dx - tw[a].dx) * g; dy = tw[a].dy + (tw[b].dy - tw[a].dy) * g; } f.x += dx; f.y += dy; }

  // 4. trajet dense (10 fois par seconde) : entre deux points, une courbe qui respecte positions et vitesses mesurées
  const D = { t: [], x: [], y: [], v: [], S: [], n: [], seg: [], run: [] };
  for (let k = 0; k < F.length; k++) { const a = F[k], b = F[k + 1];
    if (!b || b.seg !== a.seg) { D.t.push(a.t); D.x.push(a.x); D.y.push(a.y); D.v.push(a.v); D.seg.push(a.seg); continue; }
    const h = b.t - a.t, n = Math.max(1, Math.round(h * 10));
    for (let q = 0; q < n; q++) { const s = q / n, s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = 3 * s2 - 2 * s3, h11 = s3 - s2;
      D.t.push(a.t + s * h); D.x.push(h00 * a.x + h10 * h * a.vx + h01 * b.x + h11 * h * b.vx); D.y.push(h00 * a.y + h10 * h * a.vy + h01 * b.y + h11 * h * b.vy); D.v.push(a.v + (b.v - a.v) * s); D.seg.push(a.seg); } }
  // 5. position le long de la piste, de proche en proche (au pont la piste se croise : on ne cherche que juste devant et derrière)
  const M = D.t.length; let hint = -1, lost = 0, lapc = 0, ps = 0, top = 0, run = 0;
  for (let j = 0; j < M; j++) {
    const px = D.x[j], py = D.y[j]; if (j && D.seg[j] !== D.seg[j - 1]) hint = -1;
    if (hint < 0) { // accroche : le point de piste le plus proche qui va dans le même sens
      D.S.push(NaN); D.n.push(NaN); D.run.push(-1); const v = D.v[j], j2 = Math.min(M - 1, j + 3); if (!(v > 3) || D.seg[j2] !== D.seg[j]) continue; const ux = D.x[j2] - px, uy = D.y[j2] - py, um = Math.hypot(ux, uy); if (um < .5) continue;
      let bd = 225, bi = -1; for (let i = 0; i < N; i++) { if ((T.tx[i] * ux + T.ty[i] * uy) / um < .5) continue; const d = (T.x[i] - px) ** 2 + (T.y[i] - py) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bi < 0) continue; hint = bi; lost = 0; D.run[j] = ++run; lapc = Math.ceil(top / N) + 1; const l = P.locate(T, px, py, hint, 6); ps = l.i + l.f; hint = l.i; D.S[j] = lapc * N + ps; D.n[j] = l.n; top = D.S[j]; continue; }
    const l = P.locate(T, px, py, hint, 16), s = l.i + l.f; if (Math.abs(l.n) > 22) { if (++lost > 30) hint = -1; } else lost = 0;
    if (s - ps < -N / 2) lapc++; else if (s - ps > N / 2) lapc--; ps = s; hint = l.i; const S = Math.max(lapc * N + s, D.S[j - 1] === D.S[j - 1] ? D.S[j - 1] : -1e9); D.S.push(S); D.n.push(l.n); D.run.push(run); top = Math.max(top, S);
  }
  { const n = D.n.slice(); for (let j = 2; j < M - 2; j++) { let s = 0, c = 0; for (let q = -2; q <= 2; q++) if (n[j + q] === n[j + q]) { s += n[j + q]; c++; } if (c) D.n[j] = s / c; } }

  // 6. accéléromètre : accélération dans le plan horizontal, puis orientation du téléphone retrouvée face au GPS
  const imu = motion(raw, F), t0 = D.t[0], tn = D.t[M - 1], nG = Math.max(2, Math.round((tn - t0) * HZ) + 1), dtG = 1 / HZ, vg = new Float64Array(nG), aL = new Float64Array(nG), aT = new Float64Array(nG), okG = new Uint8Array(nG);
  { // vitesse, accélération et virage vus par le GPS seul, sur la même grille de temps
    let k = 0; for (let j = 0; j < nG; j++) { const t = t0 + j * dtG; while (k + 2 < F.length && F[k + 1].t <= t) k++; const a = F[k], b = F[Math.min(F.length - 1, k + 1)], h = b.t - a.t, s = h > 0 ? clamp((t - a.t) / h, 0, 1) : 0; vg[j] = a.v + (b.v - a.v) * s; okG[j] = h <= 3.5 ? 1 : 0;
      const pa = Math.atan2(a.vy, a.vx), pb = Math.atan2(b.vy, b.vx); aL[j] = h > 0 && h <= 3.5 ? (b.v - a.v) / h : 0; aT[j] = h > 0 && h <= 3.5 && a.v > 2 && b.v > 2 ? vg[j] * wrap(pb - pa) / h : 0; }
    const sl = smooth(aL, .35, dtG), st = smooth(aT, .35, dtG); aL.set(sl); aT.set(st); }
  let v = vg;
  if (imu.ok) { // accélérations mesurées 20 fois par seconde, et vitesse recalée dessus entre deux points GPS
    for (let j = 0; j < nG; j++) { const z = imu.at(t0 + j * dtG); if (z) { aL[j] = z[0]; aT[j] = z[1]; } }
    const tc = dtG / 1.5, vf = new Float64Array(nG), vb = new Float64Array(nG); vf[0] = vg[0]; vb[nG - 1] = vg[nG - 1];
    for (let j = 1; j < nG; j++) { const p = vf[j - 1] + aL[j] * dtG; vf[j] = okG[j] ? p + (vg[j] - p) * tc : p; }
    for (let j = nG - 2; j >= 0; j--) { const p = vb[j + 1] - aL[j + 1] * dtG; vb[j] = okG[j] ? p + (vg[j] - p) * tc : p; }
    v = new Float64Array(nG); for (let j = 0; j < nG; j++) v[j] = Math.max(0, (vf[j] + vb[j]) / 2);
  }
  const grid = (a, t) => { const x = clamp((t - t0) * HZ, 0, nG - 1), j = Math.min(nG - 2, Math.floor(x)), f = x - j; return a[j] + (a[j + 1] - a[j]) * f; };

  // 7. les tours : un échantillon par mètre de piste, comme dans le jeu
  const tAt = (S, from) => { let j = from; while (j + 1 < M && !(D.S[j] <= S && D.S[j + 1] > S && D.run[j] === D.run[j + 1])) j++; if (j + 1 >= M) return null; const f = (S - D.S[j]) / (D.S[j + 1] - D.S[j]); return [D.t[j] + f * (D.t[j + 1] - D.t[j]), j, f]; };
  const laps = [], all = []; let j0 = 0; while (j0 < M && !(D.S[j0] === D.S[j0])) j0++;
  for (let j = j0; j + 1 < M;) {
    if (!(D.S[j] === D.S[j])) { j++; continue; } const k = Math.floor(D.S[j] / N) + 1, a = tAt(k * N, j); if (!a) break; const b = tAt((k + 1) * N, a[1]); if (!b) break;
    let good = true; for (let q = a[1]; q <= b[1] + 1 && q < M; q++) if (D.run[q] !== D.run[a[1]]) { good = false; break; }
    if (good) { const r = newRec(N); r.time = b[0] - a[0]; r.at = a[0]; r.full = N; r.g = new Float32Array(N); let p = a[1], mxn = 0;
      for (let i = 0; i < N; i++) { const c = tAt(k * N + i, p); p = c[1]; const t = c[0], vv = grid(v, t), al = grid(aL, t), at = grid(aT, t), nn = D.n[c[1]] + (D.n[c[1] + 1] - D.n[c[1]]) * c[2];
        const coast = P.dragAcc(vv) + P.scrubAcc(Math.min(Math.abs(at), K.aLat * .99)) + G0 * T.sl[i], eb = P.engineBrakeAcc(vv), lift = -(coast + eb), x = clamp((al - lift) / Math.max(.4, P.engineAcc(vv) + eb), 0, 1), bk = clamp((lift - al) / K.aBrake, 0, 1);
        r.t[i] = t - a[0]; r.v[i] = vv; r.n[i] = nn; r.brk[i] = bk > .13 ? bk : 0; r.thr[i] = bk > .13 ? 0 : x > .6 ? 1 : x < .25 ? 0 : x; r.st[i] = clamp(at / G0, -1.5, 1.5); r.g[i] = al / G0; mxn = Math.max(mxn, Math.abs(nn)); }
      r.wide = mxn; all.push(r); }
    j = b[1];
  }
  if (!all.length) return { ok: false, why: 'nolap', fit, imu: imu.info, ...base };
  // un tour bien plus lent que les autres (sortie des stands, drapeau, tête-à-queue) ne sert pas au coaching
  const bestT = Math.min(...all.map(r => r.time)); all.forEach((r, k) => { r.no = k + 1; r.slow = r.time > bestT * 1.25 + 2 || r.wide > 25; if (!r.slow) laps.push(r); });
  let dist = 0, vmax = 0; for (let k = 1; k < F.length; k++) if (F[k].seg === F[k - 1].seg) dist += Math.hypot(F[k].x - F[k - 1].x, F[k].y - F[k - 1].y); for (let j = 0; j < nG; j++) vmax = Math.max(vmax, v[j]);
  let gLat = 0, gBrk = 0; { const sl = smooth(aL, .3, dtG), st = smooth(aT, .3, dtG); for (let j = 0; j < nG; j++) if (v[j] > 5) { gLat = Math.max(gLat, Math.abs(st[j]) / G0); gBrk = Math.max(gBrk, -sl[j] / G0); } }
  let hz = 0; { let n = 0, s = 0; for (let k = 1; k < F.length; k++) { const h = F[k].t - F[k - 1].t; if (h < 3.5) { s += h; n++; } } hz = n ? n / s : 0; }
  return { ok: true, laps, all, fit, imu: imu.info, hz, dist, vmax, gLat, gBrk, trace: D, ...base };
}

// Accéléromètre : du repère du téléphone (inconnu) au repère du kart (avant, gauche)
function motion(raw, F) {
  const n0 = raw.ni || 0, info = { ok: false, n: n0 }, no = { ok: false, info, at: () => null }; if (n0 < 200) return no;
  const m = raw.imu, tA = m[0], tB = m[(n0 - 1) * W], n = Math.round((tB - tA) * HZ) + 1, dt = 1 / HZ; if (!(n > 200) || n > 4e6) return no;
  const A = [0, 1, 2].map(() => new Float64Array(n).fill(NaN)), U = [0, 1, 2].map(() => new Float64Array(n).fill(NaN)); let nu = 0;
  for (let k = 0; k < n0; k++) { const o = k * W, j = Math.round((m[o] - tA) * HZ); if (j < 0 || j >= n) continue; for (let q = 0; q < 3; q++) { A[q][j] = m[o + 1 + q]; U[q][j] = m[o + 4 + q]; } if (m[o + 4] === m[o + 4]) nu++; }
  const hasU = nu > n0 * .8, lin = [], gv = [];
  for (let q = 0; q < 3; q++) { if (hasU) { const g = new Float64Array(n); for (let j = 0; j < n; j++) g[j] = A[q][j] - U[q][j]; gv.push(smooth(g, .3, dt)); lin.push(U[q]); } else { const g = smooth(A[q], 2, dt), l = new Float64Array(n); for (let j = 0; j < n; j++) l[j] = A[q][j] - g[j]; gv.push(g); lin.push(l); } }
  // axe du téléphone le plus horizontal : il sert de repère dans le plan du sol
  const mg = gv.map(g => { let s = 0; for (let j = 0; j < n; j++) s += g[j]; return Math.abs(s / n); }), ax = mg.indexOf(Math.min(...mg)), zr = new Float64Array(n), zi = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let gx = gv[0][j], gy = gv[1][j], gz = gv[2][j]; const gm = Math.hypot(gx, gy, gz) || 1; gx /= gm; gy /= gm; gz /= gm;
    const r = [0, 0, 0]; r[ax] = 1; const d = r[0] * gx + r[1] * gy + r[2] * gz; let e1x = r[0] - d * gx, e1y = r[1] - d * gy, e1z = r[2] - d * gz; const em = Math.hypot(e1x, e1y, e1z) || 1; e1x /= em; e1y /= em; e1z /= em;
    const e2x = gy * e1z - gz * e1y, e2y = gz * e1x - gx * e1z, e2z = gx * e1y - gy * e1x, lx = lin[0][j], ly = lin[1][j], lz = lin[2][j];
    if (lx === lx) { zr[j] = lx * e1x + ly * e1y + lz * e1z; zi[j] = lx * e2x + ly * e2y + lz * e2z; } else zr[j] = zi[j] = NaN;
  }
  const sr = smooth(zr, .12, dt), si = smooth(zi, .12, dt), cr = new Float64Array(n + 1), ci = new Float64Array(n + 1); for (let j = 0; j < n; j++) { cr[j + 1] = cr[j] + sr[j]; ci[j + 1] = ci[j] + si[j]; }
  // moyenne de l'accéléromètre entre deux instants (en secondes de la session)
  const avg = (a, b) => { const ja = (a - tA) * HZ, jb = (b - tA) * HZ; if (ja < 0 || jb > n - 1 || jb - ja < 1) return null; const at = (c, x) => { const j = Math.floor(x), f = x - j; return c[j] + (c[j + 1] - c[j]) * f; }, w = jb - ja; return [(at(cr, jb) - at(cr, ja)) / w, (at(ci, jb) - at(ci, ja)) / w]; };
  // ce que le GPS dit de l'accélération entre le point d'avant et le point d'après : en long (la vitesse change), en travers (le cap tourne)
  const R = []; for (let k = 1; k + 1 < F.length; k++) { const a = F[k - 1], f = F[k], b = F[k + 1], h = b.t - a.t; if (h > 3.2 || h < .5 || f.v < 3 || a.v < 2 || b.v < 2) continue; R.push({ t: f.t, a: a.t, b: b.t, l: (b.v - a.v) / h, s: f.v * wrap(Math.atan2(b.vy, b.vx) - Math.atan2(a.vy, a.vx)) / h }); }
  if (R.length < 25) return no;
  // on cherche le décalage d'horloge, la rotation et le sens (miroir ou non) qui expliquent le mieux le GPS
  const sums = (lag, rows) => { let s1r = 0, s1i = 0, s2r = 0, s2i = 0, zz = 0, rr = 0, c = 0; for (const q of rows) { const z = avg(q.a + lag, q.b + lag); if (!z) continue; const [x, y] = z; s1r += q.l * x + q.s * y; s1i += q.s * x - q.l * y; s2r += q.l * x - q.s * y; s2i += q.s * x + q.l * y; zz += x * x + y * y; rr += q.l * q.l + q.s * q.s; c++; } return { s1r, s1i, s2r, s2i, zz, rr, c }; };
  let best = null; for (let lag = -1.5; lag <= 1.5001; lag += .05) { const s = sums(lag, R); if (s.c < 25 || !(s.zz > 0) || !(s.rr > 0)) continue; for (const mir of [0, 1]) { const pr = mir ? s.s2r : s.s1r, pi = mir ? s.s2i : s.s1i, r2 = (pr * pr + pi * pi) / (s.zz * s.rr); if (!best || r2 > best.r2) best = { lag, mir, r2, cr: pr / s.zz, ci: pi / s.zz }; } }
  if (!best) return no; Object.assign(info, { r2: best.r2, lag: best.lag, mir: best.mir, gain: Math.hypot(best.cr, best.ci), user: hasU });
  if (best.r2 < .3 || info.gain < .35 || info.gain > 2.2) return no;
  // le téléphone bouge dans la poche : la rotation est recalculée par tranches de 40 s
  const wins = []; for (let a = R[0].t; a < R[R.length - 1].t; a += 20) { const s = sums(best.lag, R.filter(q => q.t >= a && q.t < a + 40)), pr = best.mir ? s.s2r : s.s1r, pi = best.mir ? s.s2i : s.s1i, r2 = s.zz > 0 && s.rr > 0 ? (pr * pr + pi * pi) / (s.zz * s.rr) : 0, good = s.c >= 12 && r2 > .35 && Math.hypot(pr, pi) / s.zz > .35; wins.push({ t: a + 20, cr: good ? pr / s.zz : best.cr, ci: good ? pi / s.zz : best.ci, good }); }
  info.ok = true; info.wins = wins.filter(w => w.good).length + '/' + wins.length;
  const at = t => { const x = (t + best.lag - tA) * HZ; if (!(x >= 0 && x <= n - 1)) return null; const j = Math.min(n - 2, Math.floor(x)), f = x - j, zx = sr[j] + (sr[j + 1] - sr[j]) * f, zy = (si[j] + (si[j + 1] - si[j]) * f) * (best.mir ? -1 : 1);
    let c = [best.cr, best.ci]; if (wins.length) { const u = clamp((t - wins[0].t) / 20, 0, wins.length - 1), a = Math.min(wins.length - 1, Math.floor(u)), b = Math.min(wins.length - 1, a + 1), g = u - a; c = [wins[a].cr + (wins[b].cr - wins[a].cr) * g, wins[a].ci + (wins[b].ci - wins[a].ci) * g]; }
    return [c[0] * zx - c[1] * zy, c[0] * zy + c[1] * zx]; };
  return { ok: true, info, at };
}

// Suivi en direct pendant la session (indicatif) : où en est le pilote, et le temps de chaque tour bouclé
export function tracker(T, geo) {
  const N = T.N, pr = projector(geo); let hint = -1, ps = 0, pt = 0, lineT = null; const o = { laps: [], i: -1, on: false,
    add(g) { const [x, y] = pr.xy(g[1], g[2]); if (hint < 0 || g[0] - pt > 4) { let h0 = 0; if (g[4] > 3 && g[5] >= 0) { const [ux, uy] = pr.vel(1, g[5]); let bd = 1e9; for (let i = 0; i < N; i++) { if (T.tx[i] * ux + T.ty[i] * uy < .4) continue; const d = (T.x[i] - x) ** 2 + (T.y[i] - y) ** 2; if (d < bd) { bd = d; h0 = i; } } }
        const l = P.locate(T, x, y, h0, h0 ? 8 : N); o.on = Math.abs(l.n) < 25; if (!o.on || (g[4] >= 0 && g[4] < 3)) { hint = -1; lineT = null; return null; } hint = l.i; ps = l.i + l.f; pt = g[0]; o.i = l.i; return null; }
      const l = P.locate(T, x, y, hint, 45), s = l.i + l.f; let lap = null; o.on = Math.abs(l.n) < 25; if (!o.on) { hint = -1; lineT = null; return null; }
      if (ps > N * .7 && s < N * .3) { const d = N - ps + s, t = pt + (g[0] - pt) * (N - ps) / Math.max(.01, d); if (lineT != null && t - lineT > 15) { lap = t - lineT; o.laps.push(lap); } lineT = t; }
      hint = l.i; ps = s; pt = g[0]; o.i = l.i; return lap; } };
  return o;
}

// ---------- Session simulée : le pilote automatique du jeu, vu à travers un GPS et un accéléromètre de téléphone ----------
export function simulate(T, L, geo, opt = {}) {
  let seed = opt.seed ?? 7; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, gauss = () => { let s = 0; for (let q = 0; q < 6; q++) s += rnd(); return (s - 3) * 1.414; };
  const N = T.N, dt = 1 / 240, pace = opt.pace || [.9, .95, .975, 1, .96, .985, .94], pr = projector(geo), early = opt.early || {};
  const lineFor = k => { const sc = pace[Math.min(k, pace.length - 1)], v = Float64Array.from(L.v, x => x * sc), e = early[k]; if (e) for (let i = e.a; i < e.b; i++) { let m = v[i % N]; for (let q = 1; q <= e.m; q++) m = Math.min(m, v[(i + q) % N]); v[i % N] = m; } return { ...L, v }; };
  const c = P.newKart(), i0 = N - 70; c.x = L.X[i0]; c.y = L.Y[i0]; c.psi = Math.atan2(T.ty[i0], T.tx[i0]); c.u = 6;
  let h = i0, t = 0, lap = 0, line = lineFor(0), ps = null, px = c.x, py = c.y, lv = null; const tr = { t: [], x: [], y: [], v: [], psi: [], thr: [], brk: [], i: [] }, cross = [];
  const steps = Math.round((opt.dur || pace.length * 60) / dt); let tEnd = 1e9;
  for (let q = 0; q < steps && t < tEnd; q++) {
    const l = P.locate(T, c.x, c.y, h); h = l.i; if (ps !== null && ps > T.L * .8 && l.s < T.L * .2) { cross.push(t - dt * (l.s / Math.max(.001, l.s + T.L - ps))); lap++; line = lineFor(lap); if (lap >= pace.length) tEnd = t + 3; } ps = l.s;
    const a = P.autopilot(T, line, c, l); P.stepKart(c, a, dt, P.surfaceAt(T, l)); t += dt;
    const vx = (c.x - px) / dt, vy = (c.y - py) / dt; px = c.x; py = c.y; tr.t.push(t); tr.x.push(c.x); tr.y.push(c.y); tr.v.push(Math.hypot(vx, vy)); tr.psi.push(c.psi); tr.thr.push(a.thr); tr.brk.push(a.brk); tr.i.push(l.i); lv = [vx, vy];
  }
  const n = tr.t.length, at = (a, tt) => { const x = clamp(tt / dt - 1, 0, n - 1), j = Math.min(n - 2, Math.floor(x)), f = x - j; return a[j] + (a[j + 1] - a[j]) * f; };
  const raw = newRaw(opt.t0 ?? 1.8e12), T1 = tr.t[n - 1], late = opt.late ?? .25;
  // GPS : un point par seconde, en retard d'un quart de seconde, décalé de quelques mètres (le décalage dérive lentement)
  let bx = opt.bias ? opt.bias[0] : (rnd() - .5) * 6, by = opt.bias ? opt.bias[1] : (rnd() - .5) * 6; const drift = opt.drift ?? .05, noise = opt.noise ?? .4, rate = opt.rate || 1;
  for (let tt = 1 + rnd() * .3; tt < T1; tt += 1 / rate) { const ts = tt - late; if (ts < dt * 2) continue; bx += gauss() * drift / Math.sqrt(rate); by += gauss() * drift / Math.sqrt(rate);
    const x = at(tr.x, ts), y = at(tr.y, ts), x2 = at(tr.x, ts + .05), y2 = at(tr.y, ts + .05), sp = Math.max(0, at(tr.v, ts) + gauss() * .1), [lat, lon] = pr.ll(x + bx + gauss() * noise, y + by + gauss() * noise);
    const hd = ((Math.atan2(x2 - x, y2 - y) * 180 / Math.PI + gauss() * Math.min(20, 15 / Math.max(1, sp))) % 360 + 360) % 360; raw.gps.push([tt, lat, lon, 4 + rnd() * 3, opt.noSpeed ? -1 : sp, opt.noSpeed || sp < .5 ? -1 : hd]); }
  // accéléromètre : téléphone dans une poche, orientation quelconque, qui bouge un peu et se déplace une fois ; vibrations du moteur
  if (!opt.noImu) {
    const rot = (y, p, r) => { const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r); return [[cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr], [sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr], [-sp, cp * sr, cp * cr]]; };
    const mul = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
    const y0 = rnd() * 6.28, p0 = (rnd() - .5) * 2.4, r0 = (rnd() - .5) * 5, sg = opt.sign ?? -1, gs = opt.gsign ?? 1, vib = opt.vib ?? .9, shift = opt.shift ?? .7, off = opt.clock ?? .12, w = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let k = 2; (k + 1) / HZ < T1 - .1; k++) { const ta = k / HZ, tb = (k + 1) / HZ, tm = (ta + tb) / 2, ps = at(tr.psi, tm), d = .02;
      const ax = (at(tr.x, tb + d) - at(tr.x, tb - d) - at(tr.x, ta + d) + at(tr.x, ta - d)) / (2 * d) / (tb - ta), ay = (at(tr.y, tb + d) - at(tr.y, tb - d) - at(tr.y, ta + d) + at(tr.y, ta - d)) / (2 * d) / (tb - ta);
      const kf = [ax * Math.cos(ps) + ay * Math.sin(ps), -ax * Math.sin(ps) + ay * Math.cos(ps), 0], yaw = (at(tr.psi, tb) - at(tr.psi, ta)) / (tb - ta) * 180 / Math.PI;
      const Mx = rot(y0 + (tm > T1 * .55 ? shift : 0) + .08 * Math.sin(tm * 2.1 + w[0]), p0 + .06 * Math.sin(tm * 3.3 + w[1]), r0 + .06 * Math.sin(tm * 2.7 + w[2])), u = mul(Mx, kf).map(x => sg * x + gauss() * vib), g = mul(Mx, [0, 0, -G0 * gs]), rr = mul(Mx, [0, 0, yaw]);
      if (raw.ni * W >= raw.imu.length) { const a = new Float32Array(raw.imu.length * 2); a.set(raw.imu); raw.imu = a; } const o = raw.ni++ * W, mm = raw.imu; mm[o] = tm + off;
      for (let q = 0; q < 3; q++) { mm[o + 1 + q] = g[q] + u[q]; mm[o + 4 + q] = opt.noUser ? NaN : u[q] + gauss() * .05; mm[o + 7 + q] = rr[q]; } }
  }
  raw.dur = T1; return { raw, truth: { tr, cross, pace } };
}
