// Virages, tour de référence, couleurs de la ligne et débrief
import * as P from './physics.js';
const DT = 1 / 240, G = P.KART;
export const GO = 0, LIFT = 1, BRAKE = 2;

export function findCorners(T, L) {
  const { N } = T, out = [];
  // un virage = une portion de ligne courbée dans le même sens
  const bent = i => { i = (i + N) % N; return Math.abs(L.k[i]) > .033 ? Math.sign(L.k[i]) : 0; };
  let s0 = 0; while (bent(s0)) s0++;
  for (let q = 0; q < N;) {
    const dir = bent(s0 + q); if (!dir) { q++; continue; }
    let e = q, turnSum = 0, km = 0; while (e < N && (bent(s0 + e) === dir || bent(s0 + e + 2) === dir || bent(s0 + e + 4) === dir)) { const j = (s0 + e) % N; turnSum += Math.abs(L.k[j]) * L.D[j]; km = Math.max(km, Math.abs(L.k[j])); e++; }
    if (turnSum > .45) {
      const W = dir > 0 ? T.wl : T.wr; let m = 1e9, a = 0; for (let k = q; k < e; k++) { const j = (s0 + k) % N, d = W[j] - dir * L.off[j]; if (d < m) { m = d; a = j; } }
      let vi = a; for (let k = q; k < e; k++) { const j = (s0 + k) % N; if (L.v[j] < L.v[vi]) vi = j; }
      const turn = (s0 + q) % N; out.push({ a, dir, turn, vi, len: e - q, deg: Math.round(turnSum * 57.3) });
    }
    q = Math.max(e, q + 1);
  }
  out.sort((p, q) => p.a - q.a);
  const n = out.length;
  // limite entre deux virages : un peu avant la fin de l'accélération, pour voir aussi un freinage trop précoce
  out.forEach((c, k) => { const q = out[(k + 1) % n], g = (q.a - c.a + N) % N; let b = 0; for (let j = 0; j < g; j++) if (L.v[(c.a + j) % N] > L.v[(c.a + b) % N]) b = j; c.end = q.start = (c.a + Math.round(Math.max(.35 * g, Math.min(b - 12, g - 8)))) % N; c.name = 'Virage ' + (k + 1); });
  return out;
}

export const newRec = N => ({ t: new Float32Array(N), v: new Float32Array(N), n: new Float32Array(N), thr: new Float32Array(N), brk: new Float32Array(N), st: new Float32Array(N), full: 0 });
// Enregistre un échantillon par mètre de piste
export function sample(rec, from, to, N, d) { let c = 0; for (let i = (from + 1) % N; c < 20; i = (i + 1) % N, c++) { rec.t[i] = d.t; rec.v[i] = d.v; rec.n[i] = d.n; rec.thr[i] = d.thr; rec.brk[i] = d.brk; rec.st[i] = d.st; rec.full++; if (i === to) break; } }

export function referenceLap(T, L) {
  const c = placeKart(T, L, T.N - 30); let h = T.N - 30, t = 0, on = false, rec = newRec(T.N), thr = 0, brk = 0;
  for (let q = 0; q < 240 * 120; q++) {
    const l = P.locate(T, c.x, c.y, h), a = P.autopilot(T, L, c, l);
    if (l.i !== h) { if (h > T.N * .8 && l.i < T.N * .2) { if (on) { rec.time = t; return rec; } on = true; t = 0; sample(rec, T.N - 1, l.i, T.N, { t: 0, v: c.u, n: l.n, thr, brk, st: 0 }); } else if (on) sample(rec, h, l.i, T.N, { t, v: Math.hypot(c.u, c.w), n: l.n, thr, brk, st: a.steer }); }
    h = l.i; thr = a.thr; brk = a.brk; P.stepKart(c, a, DT, P.surfaceAt(T, l)); t += DT;
  }
  return null;
}
export function placeKart(T, L, i, v) { const c = P.newKart(), j = (i + 1) % T.N; c.x = L.X[i]; c.y = L.Y[i]; c.psi = Math.atan2(L.Y[j] - L.Y[i], L.X[j] - L.X[i]); c.u = v ?? L.v[i]; return c; }

// Que faire sur chaque mètre à venir, compte tenu de la vitesse RÉELLE du joueur
export function actions(T, L, i0, v, count, out) {
  const { N } = T;
  for (let q = 0; q < count; q++) {
    const i = (i0 + q) % N, j = (i + 1) % N, d = L.D[i], vt = L.v[j] + .12, ay = Math.min(G.aLat, v * v * Math.abs(L.k[i])), dr = P.dragAcc(v) + G.scrub * ay + G.slipPeak * ay * ay / G.aLat;
    const go = Math.sqrt(Math.max(1, v * v + 2 * (P.engineAcc(v) - dr) * d));
    if (go <= vt) { out[q] = GO; v = go; continue; }
    const need = (v * v - vt * vt) / (2 * d), coast = dr + G.engineBrake;
    out[q] = need < coast * .3 ? GO : need < coast * 1.35 ? LIFT : BRAKE;
    v = Math.max(vt, Math.sqrt(Math.max(1, v * v - 2 * (G.aBrake * .95 + dr) * d)));
  }
  // on gomme les changements de moins de 3 m
  for (let q = 1; q < count;) { let e = q; while (e < count && out[e] === out[q]) e++; if (e - q < 3 && e < count) for (let k = q; k < e; k++) out[k] = Math.max(out[q - 1], out[e] === out[q - 1] ? 0 : Math.min(out[e], out[q])); q = e; }
  return out;
}

const m1 = x => x.toFixed(1).replace('.', ','), kmh = x => Math.round(x * 3.6);
export function debrief(T, L, corners, rec, ref) {
  const { N } = T, dt = (r, a, b) => { const x = r.t[b] - r.t[a]; return b >= a ? x : x + r.time; }, gap = (a, b) => ((b - a) % N + N + N / 2) % N - N / 2;
  return corners.map(c => {
    const lost = dt(rec, c.start, c.end) - dt(ref, c.start, c.end), zone = f => { for (let i = c.start, q = 0; i !== c.end && q < N; i = (i + 1) % N, q++) if (f(i)) return i; return -1; };
    const toA = i => gap(i, c.a) > -3, bk = r => zone(i => toA(i) && r.brk[i] > .2), pb = bk(rec), rb = bk(ref);
    let pm = c.start, rm = c.start; zone(i => { if (rec.v[i] < rec.v[pm]) pm = i; if (ref.v[i] < ref.v[rm]) rm = i; });
    const re = (r, m) => { for (let q = 0; q < 40; q++) { const i = (m + q) % N; if (r.thr[i] > .5) return i; } return (m + 40) % N; };
    const pg = re(rec, pm), rg = re(ref, rm), dv = rec.v[pm] - ref.v[rm];
    const miss = c.dir * (ref.n[c.a] - rec.n[c.a]), turnIn = c.dir * (rec.n[c.turn] - ref.n[c.turn]); // > 0 : loin de la corde / trop à l'intérieur à l'entrée
    const x = (c.a + 14) % N, exit = c.dir * (rec.n[x] - ref.n[x]);
    let off = 0; zone(i => { const o = Math.max(rec.n[i] - T.wl[i], -rec.n[i] - T.wr[i]); off = Math.max(off, o); });
    const tips = [];
    if (off > .5) tips.push([9, 'Tu es sorti de la piste. Arrive moins vite et vise d\'abord la corde.']);
    if (pb >= 0 && rb < 0) tips.push([3 + rec.brk[pb], 'Pas besoin de freiner ici : lève juste le pied, le kart ralentit seul.']);
    if (pb >= 0 && rb >= 0) { const g = gap(rb, pb) * T.ds; if (g < -4) tips.push([2 - g * .25, `Tu freines ${Math.round(-g)} m trop tôt. Repousse ton repère de freinage.`]); if (g > 3) tips.push([2 + g * .4, `Tu freines ${Math.round(g)} m trop tard : tu élargis et tu perds la sortie.`]); }
    if (pb < 0 && rb >= 0 && dv > .3) tips.push([3, 'Il manque un vrai coup de frein, court et en ligne droite.']);
    if (turnIn > .9) tips.push([1.5 + turnIn, `Entrée trop serrée de ${m1(turnIn)} m. Pars plus large, au cône bleu.`]);
    if (miss > .7) tips.push([1.8 + miss * 1.2, `Corde manquée de ${m1(miss)} m. Vise le cône jaune.`]);
    if (dv < -.7) tips.push([1.5 - dv, `Trop lent au milieu : ${kmh(rec.v[pm])} km/h au lieu de ${kmh(ref.v[rm])}.`]);
    const gg = gap(rg, pg) * T.ds; if (gg > 4) tips.push([1.6 + gg * .15, `Tu remets les gaz ${Math.round(gg)} m trop tard.`]);
    if (exit > 1.1) tips.push([1.2 + exit * .6, `Tu ne prends pas toute la largeur en sortie. Laisse filer le kart sur ${m1(exit)} m de plus.`]);
    let gas = 0, coast = 0, wob = 0, wobR = 0, p = -1; zone(i => { if (ref.thr[i] > .8 && rec.thr[i] < .75) gas++; if (p >= 0) { wob += Math.abs(rec.st[i] - rec.st[p]); wobR += Math.abs(ref.st[i] - ref.st[p]); } p = i; });
    if (gas > 5) tips.push([1.4 + gas * .06, `Tu n'es pas à fond sur ${Math.round(gas * T.ds)} m où la ligne est verte.`]);
    if (wob > wobR * 1.7 + 1) tips.push([1.7, 'Trop de coups de volant : un seul geste, puis tiens-le. Chaque correction freine le kart.']);
    tips.sort((a, b) => b[0] - a[0]);
    const tip = lost < .06 ? 'Très bien, rien à changer.' : tips.length ? tips[0][1] : 'Un peu lent sur toute la portion : garde plus de vitesse à l\'entrée.';
    return { c, lost, tip, vmin: kmh(rec.v[pm]), vref: kmh(ref.v[rm]) };
  });
}
