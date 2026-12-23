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
  // limite entre deux virages : 30 m avant la fin de l'accélération, pour que même un freinage très précoce compte pour le virage qui suit
  out.forEach((c, k) => { const q = out[(k + 1) % n], g = (q.a - c.a + N) % N; let b = 0; for (let j = 0; j < g; j++) if (L.v[(c.a + j) % N] > L.v[(c.a + b) % N]) b = j; c.end = q.start = (c.a + Math.round(Math.max(.35 * g, Math.min(b - 30, g - 8)))) % N; c.name = 'Virage ' + (k + 1); });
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
    const i = (i0 + q) % N, j = (i + 1) % N, d = L.D[i], vt = L.v[j] + .12, ay = Math.min(G.aLat, v * v * Math.abs(L.k[i])), dr = P.dragAcc(v) + P.scrubAcc(ay) + 9.81 * T.sl[i];
    const go = Math.sqrt(Math.max(1, v * v + 2 * (P.engineAcc(v) - dr) * d));
    if (go <= vt) { out[q] = GO; v = go; continue; }
    const need = (v * v - vt * vt) / (2 * d), coast = dr + P.engineBrakeAcc(v);
    out[q] = need < coast * .3 ? GO : need < coast * 1.35 ? LIFT : BRAKE;
    v = Math.max(vt, Math.sqrt(Math.max(1, v * v - 2 * (G.aBrake * .9 + dr) * d)));
  }
  // on gomme les changements de moins de 3 m
  for (let q = 1; q < count;) { let e = q; while (e < count && out[e] === out[q]) e++; if (e - q < 3 && e < count) for (let k = q; k < e; k++) out[k] = Math.max(out[q - 1], out[e] === out[q - 1] ? 0 : Math.min(out[e], out[q])); q = e; }
  return out;
}

const m1 = x => x.toFixed(1).replace('.', ','), kmh = x => Math.round(x * 3.6);
// Le texte de chaque conseil, à partir de sa mesure (moyenne sur les tours analysés)
const TIP = {
  off: () => 'Tu sors de la piste. Arrive moins vite et vise d\'abord la corde.',
  brakeTurn: v => `Tu freines encore en tournant, sur ${Math.round(v)} m : le frein n'agit que sur l'arrière, qui se dérobe. Freine fort en ligne droite, relâche, puis tourne.`,
  noBrake: () => 'Pas besoin de freiner ici : lève juste le pied, le kart ralentit seul.',
  early: v => `Tu freines ${Math.round(v)} m trop tôt. Repousse ton repère de freinage.`,
  late: v => `Tu freines ${Math.round(v)} m trop tard : tu élargis et tu perds la sortie.`,
  coast: v => `Tu lèves le pied ${Math.round(v)} m avant le freinage. Reste à fond jusqu'à ton repère, puis freine franchement.`,
  needBrake: () => 'Il manque un vrai coup de frein, court et en ligne droite.',
  turnIn: v => `Entrée trop serrée de ${m1(v)} m. Pars plus large, au cône bleu.`,
  miss: v => `Corde manquée de ${m1(v)} m. Vise le cône jaune.`,
  slow: v => `Trop lent au milieu : ${Math.round(v * 3.6)} km/h de moins que l'idéal.`,
  gasLate: v => `Tu remets les gaz ${Math.round(v)} m trop tard.`,
  exit: v => `Tu ne prends pas toute la largeur en sortie. Laisse filer le kart sur ${m1(v)} m de plus.`,
  partGas: v => `Tu n'es pas à fond sur ${Math.round(v)} m où la ligne est verte.`,
  wobble: () => 'Trop de coups de volant : un seul geste, puis tiens-le. Chaque correction fait glisser les pneus et freine le kart.',
};
// Un tour comparé au tour de référence, virage par virage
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
    let off = 0, bt = 0; zone(i => { const o = Math.max(rec.n[i] - T.wl[i], -rec.n[i] - T.wr[i]); off = Math.max(off, o); if (rec.brk[i] > .35 && Math.abs(rec.st[i]) > .45) bt++; });
    const tips = []; // [importance, type, mesure]
    if (off > .5) tips.push([9, 'off', off]);
    if (bt > 3) tips.push([2.6 + bt * .12, 'brakeTurn', bt * T.ds]);
    if (pb >= 0 && rb < 0) tips.push([3 + rec.brk[pb], 'noBrake', 1]);
    if (pb >= 0 && rb >= 0) { const g = gap(rb, pb) * T.ds; if (g < -4) tips.push([2 - g * .25, 'early', -g]); if (g > 3 && rec.v[rb] > ref.v[rb] - .6) tips.push([2 + g * .4, 'late', g]); }
    if (rb >= 0) { let n = 0; for (let q = 1; q <= 40; q++) { const i = (rb - q + N) % N; if (ref.thr[i] < .8) break; if (rec.thr[i] < .3 && rec.brk[i] < .2) n++; } if (n * T.ds > 6) tips.push([2.2 + n * .1, 'coast', n * T.ds]); }
    if (pb < 0 && rb >= 0 && dv > .3) tips.push([3, 'needBrake', 1]);
    if (turnIn > .9) tips.push([1.5 + turnIn, 'turnIn', turnIn]);
    if (miss > .7) tips.push([1.8 + miss * 1.2, 'miss', miss]);
    if (dv < -.7) tips.push([1.5 - dv, 'slow', -dv]);
    const gg = gap(rg, pg) * T.ds; if (gg > 4) tips.push([1.6 + gg * .15, 'gasLate', gg]);
    if (exit > 1.1) tips.push([1.2 + exit * .6, 'exit', exit]);
    let gas = 0, wob = 0, wobR = 0, p = -1; zone(i => { if (ref.thr[i] > .8 && rec.thr[i] < .75) gas++; if (p >= 0) { wob += Math.abs(rec.st[i] - rec.st[p]); wobR += Math.abs(ref.st[i] - ref.st[p]); } p = i; });
    if (gas > 5) tips.push([1.4 + gas * .06, 'partGas', gas * T.ds]);
    if (wob > wobR * 1.7 + 1) tips.push([1.7, 'wobble', 1]);
    tips.sort((a, b) => b[0] - a[0]);
    const tip = lost < .06 ? 'Très bien, rien à changer.' : tips.length ? TIP[tips[0][1]](tips[0][2]) : 'Un peu lent sur toute la portion : garde plus de vitesse à l\'entrée.';
    return { c, lost, tip, tips, vmin: kmh(rec.v[pm]), vref: kmh(ref.v[rm]), time: dt(rec, c.start, c.end), pb, rb };
  });
}
// Le coach : plusieurs tours d'affilée. Pour chaque virage, le temps perdu en moyenne et ce qui revient le plus souvent.
export function coach(T, L, corners, recs, ref) {
  const per = recs.map(r => debrief(T, L, corners, r, ref)), n = recs.length, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const rows = corners.map((c, k) => {
    const d = per.map(p => p[k]), lost = d.map(x => x.lost), avg = mean(lost), best = Math.min(...lost), sd = Math.sqrt(mean(lost.map(x => (x - avg) ** 2))), by = {};
    for (const x of d) for (const [score, key, val] of x.tips) { const b = by[key] ||= { key, n: 0, score: 0, val: 0 }; b.n++; b.score += score; b.val += val; }
    // un défaut compte d'autant plus qu'il revient souvent
    const tips = Object.values(by).map(b => ({ key: b.key, n: b.n, score: b.score / n, text: TIP[b.key](b.val / b.n) })).sort((a, b) => b.score - a.score).filter((t, i) => i < 2 && (n < 3 || t.n * 3 >= n));
    const many = n > 1, txt = avg < .06 ? ['Très bien, rien à changer.'] : tips.length ? tips.map(t => t.text + (many ? ` (${t.n} tour${t.n > 1 ? 's' : ''} sur ${n})` : '')) : ['Un peu lent sur toute la portion : garde plus de vitesse à l\'entrée.'];
    if (many && n >= 3 && sd > .22 && avg >= .06) txt.push(`Irrégulier : ${m1(sd)} s d'écart d'un tour à l'autre. Cherche d'abord à refaire le même geste.`);
    return { c, k, lost: avg, best, sd, txt, vmin: Math.round(mean(d.map(x => x.vmin))), vref: d[0].vref, brakes: d.map(x => x.pb), rb: d[0].rb, time: Math.min(...d.map(x => x.time)) };
  });
  const times = recs.map(r => r.time);
  return { n, rows, mean: mean(times), best: Math.min(...times), ideal: rows.reduce((s, r) => s + r.time, 0), lost: rows.reduce((s, r) => s + Math.max(0, r.lost), 0) };
}
