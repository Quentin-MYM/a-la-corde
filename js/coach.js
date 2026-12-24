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
  off: () => 'Tu sors de la piste et tu y perds du temps. Arrive moins vite et vise d\'abord la corde.',
  brakeTurn: v => `Tu freines encore en tournant, sur ${Math.round(v)} m : le frein n'agit que sur l'arrière, qui se dérobe. Freine fort en ligne droite, relâche, puis tourne.`,
  noBrake: (v, q) => q ? `Tu freines ici, pas ${q} : lève juste le pied, le kart ralentit seul.` : 'Pas besoin de freiner ici : lève juste le pied, le kart ralentit seul.',
  early: (v, q) => q ? `Tu freines ${Math.round(v)} m plus tôt que ${q}. Repousse ton repère de freinage.` : `Tu freines ${Math.round(v)} m trop tôt. Repousse ton repère de freinage.`,
  late: (v, q) => `Tu freines ${Math.round(v)} m ${q ? 'plus tard que ' + q : 'trop tard'} : tu élargis et tu perds la sortie.`,
  coast: v => `Tu lèves le pied ${Math.round(v)} m avant le freinage. Reste à fond jusqu'à ton repère, puis freine franchement.`,
  needBrake: () => 'Il manque un vrai coup de frein, court et en ligne droite.',
  turnIn: (v, q) => q ? `À l'entrée, tu es ${m1(v)} m plus à l'intérieur que ${q}. Pars plus large.` : `Entrée trop serrée de ${m1(v)} m. Pars plus large, au cône bleu.`,
  miss: (v, q) => q ? `Tu passes ${m1(v)} m plus loin de la corde que ${q}.` : `Corde manquée de ${m1(v)} m. Vise le cône jaune.`,
  slow: (v, q) => `Trop lent au milieu : ${Math.round(v * 3.6)} km/h de moins que ${q || 'l\'idéal'}.`,
  gasLate: (v, q) => `Tu remets les gaz ${Math.round(v)} m ${q ? 'plus tard que ' + q : 'trop tard'}.`,
  exit: (v, q) => q ? `En sortie, tu restes ${m1(v)} m plus à l'intérieur que ${q}. Laisse filer le kart.` : `Tu ne prends pas toute la largeur en sortie. Laisse filer le kart sur ${m1(v)} m de plus.`,
  partGas: (v, q) => q ? `Tu lèves le pied sur ${Math.round(v)} m de plus que ${q}.` : `Tu n'es pas à fond sur ${Math.round(v)} m où la ligne est verte.`,
  wobble: () => 'Trop de coups de volant : un seul geste, puis tiens-le. Chaque correction fait glisser les pneus et freine le kart.',
};
// ---------- Sections chronométrées ----------
// Une section regroupe les virages qui s'enchaînent : ce que tu gagnes dans l'un, tu peux le perdre dans le suivant, seul le temps de l'ensemble compte.
// Entre deux virages, la limite n'est gardée que si le tour de référence y roule à fond assez longtemps (2,5 s, avant et après) : là, ils sont indépendants.
// La ligne de départ est toujours une limite, pour que les sections d'un tour s'additionnent exactement.
export function findSections(T, corners, ref) {
  const { N } = T, step = i => { const j = (i + 1) % N, x = ref.t[j] - ref.t[i]; return j ? x : x + ref.time; };
  const run = (b, dir) => { let s = 0; for (let q = 0, i = dir < 0 ? (b - 1 + N) % N : b; q < N && ref.thr[i] > .9; q++, i = (i + dir + N) % N) s += step(i); return s; };
  const cuts = new Set([0]); for (const c of corners) { const b = c.end; if (Math.min(b, N - b) < 16) continue; if (run(b, -1) + run(b, 1) >= 2.5) cuts.add(b); }
  // Sur une piste sinueuse (couverte), presque rien n'est à fond 2,5 s : une section de plus de 10 s est recoupée entre deux virages,
  // là où le tour de référence reste le plus longtemps à fond, tant que chaque morceau dure au moins 3,5 s.
  const tAt0 = i => i >= N ? ref.time : ref.t[i];
  for (let guard = 0; guard < 12; guard++) { const S = [...cuts].sort((a, b) => a - b); let pick = -1, score = 0;
    S.forEach((a, k) => { const b = S[k + 1] ?? N; if (tAt0(b) - tAt0(a) <= 10) return;
      for (const c of corners) { const e = c.end; if (e <= a || e >= b || tAt0(e) - tAt0(a) < 3.5 || tAt0(b) - tAt0(e) < 3.5) continue; const r = run(e, -1) + run(e, 1) + 1e-3; if (r > score) { score = r; pick = e; } } });
    if (pick < 0) break; cuts.add(pick); }
  const B = [...cuts].sort((a, b) => a - b), list = n => n.length < 2 ? 'virage ' + n[0] : n.length === 2 ? `virages ${n[0]} et ${n[1]}` : `virages ${n[0]} à ${n[n.length - 1]}`;
  return B.map((a, k) => { const b = B[k + 1] ?? N, cs = corners.filter(c => c.a >= a && c.a < b); return { k, a, b, cs, name: 'Section ' + (k + 1), label: cs.length ? list(cs.map(c => corners.indexOf(c) + 1)) : 'ligne droite' }; });
}
const tAt = (r, i, N) => i <= 0 ? 0 : i >= N ? r.time : r.t[i];
export const secTime = (r, s, N) => tAt(r, s.b, N) - tAt(r, s.a, N);
const FIELDS = ['t', 'v', 'n', 'thr', 'brk', 'st'];
// Le passage d'un tour dans une section : de quoi le rejouer et le comparer (le temps repart de zéro)
export function slice(r, s, N) { const len = s.b - s.a, t0 = tAt(r, s.a, N), o = { time: secTime(r, s, N) }; for (const f of FIELDS) { const a = o[f] = new Float32Array(len); for (let q = 0; q < len; q++) a[q] = r[f][s.a + q] - (f === 't' ? t0 : 0); } return o; }
// Tour cible : pour chaque section, le passage le plus rapide connu, calcul idéal ou meilleur joueur (ex[k] = { time, sl, name, me } ou rien)
export function target(T, secs, ref, ex, force) {
  const { N } = T, g = newRec(N); g.who = []; g.sec = []; let t0 = 0;
  secs.forEach((s, k) => {
    const e = ex[k], rt = secTime(ref, s, N), use = !!e && (force || e.time < rt - .0005), r0 = tAt(ref, s.a, N);
    for (let i = s.a; i < s.b; i++) { const q = i - s.a; for (const f of FIELDS) g[f][i] = use ? e.sl[f][q] : ref[f][i]; g.t[i] = t0 + (use ? e.sl.t[q] : ref.t[i] - r0); }
    g.who[k] = use ? e : null; g.sec[k] = use ? e.time : rt; t0 += g.sec[k];
  });
  g.time = t0; g.full = N; return g;
}

// Un tour comparé à la référence (tour idéal ou tour cible), virage par virage
// o.irl : tour mesuré sur le vrai circuit. La position en travers de la piste et le volant ne sont pas connus assez finement,
// les conseils se limitent donc au frein, aux gaz et à la vitesse, avec des seuils plus larges.
export function debrief(T, L, corners, rec, ref, secs, o = {}) {
  const irl = !!o.irl;
  const { N } = T, dt = (r, a, b) => { const x = r.t[b] - r.t[a]; return b >= a ? x : x + r.time; }, gap = (a, b) => ((b - a) % N + N + N / 2) % N - N / 2;
  return corners.map(c => {
    const w = secs && ref.who ? ref.who[secs.findIndex(s => s.cs.includes(c))] : null, q = w ? (w.me ? 'sur ton meilleur passage' : w.name) : '';
    const lost = dt(rec, c.start, c.end) - dt(ref, c.start, c.end), zone = f => { for (let i = c.start, q = 0; i !== c.end && q < N; i = (i + 1) % N, q++) if (f(i)) return i; return -1; };
    const toA = i => gap(i, c.a) > -3, bk = r => zone(i => toA(i) && r.brk[i] > .2), pb = bk(rec), rb = bk(ref);
    let pm = c.start, rm = c.start; zone(i => { if (rec.v[i] < rec.v[pm]) pm = i; if (ref.v[i] < ref.v[rm]) rm = i; });
    const re = (r, m) => { for (let q = 0; q < 40; q++) { const i = (m + q) % N; if (r.thr[i] > .5) return i; } return (m + 40) % N; };
    const pg = re(rec, pm), rg = re(ref, rm), dv = rec.v[pm] - ref.v[rm];
    const miss = c.dir * (ref.n[c.a] - rec.n[c.a]), turnIn = c.dir * (rec.n[c.turn] - ref.n[c.turn]); // > 0 : loin de la corde / trop à l'intérieur à l'entrée
    const x = (c.a + 14) % N, exit = c.dir * (rec.n[x] - ref.n[x]);
    let off = 0, offR = 0, bt = 0; zone(i => { off = Math.max(off, rec.n[i] - T.wl[i], -rec.n[i] - T.wr[i]); offR = Math.max(offR, ref.n[i] - T.wl[i], -ref.n[i] - T.wr[i]); if (rec.brk[i] > .35 && Math.abs(rec.st[i]) > .45) bt++; });
    const tips = []; // [importance, type, mesure]
    if (!irl && off > .5 && off > offR + .5) tips.push([9, 'off', off]); // sortir de la piste n'est un défaut que si le plus rapide, lui, y reste
    if (!irl && bt > 3) tips.push([2.6 + bt * .12, 'brakeTurn', bt * T.ds]);
    let hard = 0; if (irl) zone(i => { if (toA(i) && rec.brk[i] > .3) hard++; }); // sur le vrai circuit, un freinage n'est retenu que s'il est net
    if (pb >= 0 && rb < 0 && (!irl || hard >= 4)) tips.push([3 + rec.brk[pb], 'noBrake', 1]);
    if (pb >= 0 && rb >= 0) { const g = gap(rb, pb) * T.ds; if (g < (irl ? -6 : -4)) tips.push([2 - g * .25, 'early', -g]); if (g > (irl ? 6 : 3) && rec.v[rb] > ref.v[rb] - .6) tips.push([2 + g * .4, 'late', g]); }
    if (rb >= 0) { let n = 0; for (let q = 1; q <= 40; q++) { const i = (rb - q + N) % N; if (ref.thr[i] < .8) break; if (rec.thr[i] < .3 && rec.brk[i] < .2) n++; } if (n * T.ds > (irl ? 11 : 6)) tips.push([2.2 + n * .1, 'coast', n * T.ds]); }
    if (pb < 0 && rb >= 0 && dv > .3) tips.push([3, 'needBrake', 1]);
    if (!irl && turnIn > .9) tips.push([1.5 + turnIn, 'turnIn', turnIn]);
    if (!irl && miss > .7) tips.push([1.8 + miss * 1.2, 'miss', miss]);
    if (dv < (irl ? -1.1 : -.7)) tips.push([1.5 - dv, 'slow', -dv]);
    const gg = gap(rg, pg) * T.ds; if (gg > (irl ? 8 : 4)) tips.push([1.6 + gg * .15, 'gasLate', gg]);
    if (!irl && exit > 1.1) tips.push([1.2 + exit * .6, 'exit', exit]);
    let gas = 0, wob = 0, wobR = 0, p = -1; zone(i => { if (ref.thr[i] > .8 && rec.thr[i] < .75) gas++; if (p >= 0) { wob += Math.abs(rec.st[i] - rec.st[p]); wobR += Math.abs(ref.st[i] - ref.st[p]); } p = i; });
    if (gas > (irl ? 14 : 5)) tips.push([1.4 + gas * .06, 'partGas', gas * T.ds]);
    if (!irl && wob > wobR * 1.7 + 1) tips.push([1.7, 'wobble', 1]);
    tips.sort((a, b) => b[0] - a[0]);
    const todo = tips.length ? TIP[tips[0][1]](tips[0][2], q) : 'Un peu lent sur toute la portion : garde plus de vitesse à l\'entrée.', tip = lost < .06 ? 'Très bien, rien à changer.' : todo;
    return { c, lost, tip, todo, q, tips, vmin: kmh(rec.v[pm]), vref: kmh(ref.v[rm]), time: dt(rec, c.start, c.end), pb, rb };
  });
}
// Le coach : plusieurs tours d'affilée, section par section. Ce qui compte est le temps de la section face au plus rapide connu ;
// les conseils viennent ensuite des virages qu'elle contient, en commençant par celui qui coûte le plus.
export function coach(T, L, corners, secs, recs, tgt, o) {
  const { N } = T, per = recs.map(r => debrief(T, L, corners, r, tgt, secs, o)), n = recs.length, many = n > 1, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const cr = corners.map((c, k) => {
    const d = per.map(p => p[k]), by = {};
    for (const x of d) for (const [score, key, val] of x.tips) { const b = by[key] ||= { key, n: 0, score: 0, val: 0 }; b.n++; b.score += score; b.val += val; }
    // un défaut compte d'autant plus qu'il revient souvent
    const tips = Object.values(by).map(b => ({ key: b.key, n: b.n, score: b.score / n, text: TIP[b.key](b.val / b.n, d[0].q) })).sort((a, b) => b.score - a.score).filter(t => n < 3 || t.n * 3 >= n);
    return { c, k, lost: mean(d.map(x => x.lost)), tips, vmin: Math.round(mean(d.map(x => x.vmin))), vref: d[0].vref, brakes: d.map(x => x.pb), rb: d[0].rb };
  });
  const rows = secs.map((s, k) => {
    const ts = recs.map(r => secTime(r, s, N)), lost = ts.map(t => t - tgt.sec[k]), avg = mean(lost), best = Math.min(...lost), sd = Math.sqrt(mean(lost.map(x => (x - avg) ** 2)));
    const cs = s.cs.map(c => cr[corners.indexOf(c)]).sort((a, b) => b.lost - a.lost), multi = cs.length > 1, txt = [];
    if (avg < .06) txt.push(tgt.who[k]?.me ? 'C\'est toi le plus rapide ici. Refais pareil.' : 'Très bien, rien à changer.');
    else {
      for (const x of cs) { if (multi && x.lost < .04 && txt.length) continue; for (const t of x.tips.slice(0, multi ? 1 : 2)) txt.push((multi ? x.c.name + ' : ' : '') + t.text + (many ? ` (${t.n} tour${t.n > 1 ? 's' : ''} sur ${n})` : '')); }
      if (!txt.length) txt.push('Un peu lent sur toute la portion : garde plus de vitesse à l\'entrée.'); txt.length = Math.min(txt.length, 3);
      if (many && n >= 3 && sd > .22) txt.push(`Irrégulier : ${m1(sd)} s d'écart d'un tour à l'autre. Cherche d'abord à refaire le même geste.`);
    }
    return { s, k, lost: avg, best, sd, txt, time: Math.min(...ts), avgT: mean(ts), cs };
  });
  const times = recs.map(r => r.time);
  return { n, rows, cr, mean: mean(times), best: Math.min(...times), ideal: rows.reduce((s, r) => s + r.time, 0), lost: rows.reduce((s, r) => s + Math.max(0, r.lost), 0) };
}

// ---------- Virage en boucle ----------
// Une unité de travail = les virages d'une section : ceux qui s'enchaînent se travaillent ensemble, seul le temps de l'ensemble compte.
// Le kart est posé quelques secondes avant, dans l'état exact du tour de référence (vitesse, appui, pneus). Le chrono court de g0, une
// seconde avant le premier geste du virage (frein, lever de pied ou braquage), à g1, la sortie du dernier virage, avant que le virage
// suivant ne commence. Ces passages lancés ne comptent ni pour les records ni pour les sections : on n'y entre pas comme dans un vrai tour.
export function drillUnits(T, L, corners, secs, ref) {
  const { N } = T, nc = corners.length, fw = (a, b) => ((b - a) % N + N) % N, rt = (a, b) => { const x = ref.t[b] - ref.t[a]; return x < 0 ? x + ref.time : x; };
  // le premier geste d'un virage, sur le tour de référence, une fois les gaz remis après le virage d'avant
  const act = k => { const c = corners[k], p = corners[(k - 1 + nc) % nc], lim = fw(p.a, c.a) || N; let q = 2, a = lim;
    while (q < lim && ref.thr[(p.a + q) % N] < .9) q++;
    for (; q < lim; q++) { const i = (p.a + q) % N; if (ref.brk[i] > .2 || ref.thr[i] < .5) { a = q; break; } }
    const tn = fw(p.a, c.turn); if (tn > 2 && tn < a) a = tn; return (p.a + Math.max(3, Math.min(a, lim - 1))) % N; };
  return secs.filter(s => s.cs.length).map(s => {
    const cs = s.cs, last = cs[cs.length - 1], k0 = corners.indexOf(cs[0]), kn = corners.indexOf(last), p = corners[(k0 - 1 + nc) % nc];
    const A = act(k0), g0 = (A - Math.min(Math.round(.9 * Math.max(5, ref.v[A]) / T.ds), Math.max(0, fw(p.a, A) - 2)) + N) % N;
    const g1 = (last.a + Math.max(8, Math.min(fw(last.a, last.end), fw(last.a, act((kn + 1) % nc)) - 2))) % N;
    // où poser le kart : 1,5 à 3,4 s avant le chrono, là où le tour de référence roule droit et à fond, sans freinage d'ici le chrono
    let i0 = g0, best = 1e9;
    for (let m = 4; m < N / 2; m++) {
      const i = (g0 - m + N) % N, lead = rt(i, g0); if (lead < 1.5) continue; if (lead > 3.4) break; let sc = Math.abs(lead - 2.2) * .004;
      for (let q = 0; q < m; q++) { const j = (i + q) % N; if (q < 12) sc += Math.abs(L.k[j]) + (ref.thr[j] < .9 ? .03 : 0); if (ref.brk[j] > .1) sc += .5; else if (ref.thr[j] < .5) sc += .1; }
      if (sc < best) { best = sc; i0 = i; } }
    return { k: s.k, cs, name: s.label[0].toUpperCase() + s.label.slice(1), i0, g0, g1, d0: fw(i0, g0), d1: fw(i0, g1), ref: rt(g0, g1), lead: rt(i0, g0), calm: best };
  });
}
// L'état du kart du tour de référence au point de pose de chaque unité : le même tour que referenceLap, photographié au passage
export function drillKarts(T, L, units) {
  const { N } = T, c = placeKart(T, L, N - 30), out = units.map(() => null), snap = a => ({ c: { ...c, tb: c.tb.slice(), tf: c.tf.slice() }, a: { steer: a.steer, thr: a.thr, brk: a.brk } }); let h = N - 30, on = false, left = units.length;
  for (let q = 0; q < 240 * 240 && left; q++) {
    const l = P.locate(T, c.x, c.y, h), a = P.autopilot(T, L, c, l);
    if (l.i !== h) { if (h > N * .8 && l.i < N * .2) { if (on) break; on = true; }
      if (on) units.forEach((u, k) => { if (!out[k] && (l.i - u.i0 + N) % N < N / 2 && (u.i0 - h + N) % N < N / 2) { out[k] = snap(a); left--; } }); }
    h = l.i; P.stepKart(c, a, DT, P.surfaceAt(T, l));
  }
  return out.map((o, k) => o || { c: placeKart(T, L, units[k].i0, ref0(L, units[k].i0)), a: { steer: 0, thr: 1, brk: 0 } });
}
const ref0 = (L, i) => L.v[i];
// L'enregistrement d'un passage part du tour de référence : ce qui n'est pas parcouru reste neutre dans la comparaison
export function drillRec(T, u, ref) { const { N } = T, r = newRec(N), t0 = ref.t[u.i0]; for (const f of FIELDS) r[f].set(ref[f]); for (let i = 0; i < N; i++) { const x = ref.t[i] - t0; r.t[i] = x < 0 ? x + ref.time : x; } r.time = 0; return r; }
// Le verdict d'un passage : temps face à l'idéal, puis le virage de l'unité qui coûte le plus et ce qu'il faut y changer
export function drillVerdict(T, L, u, rec, ref, time) {
  const { N } = T, n = u.cs.length, gap = (a, b) => ((b - a) % N + N + N / 2) % N - N / 2, rt = (a, b) => { const x = ref.t[b] - ref.t[a]; return x < 0 ? x + ref.time : x; }, d = debrief(T, L, u.cs, rec, ref, null);
  const parts = u.cs.map((c, q) => { const a = q ? c.start : u.g0, b = q < n - 1 ? c.end : u.g1; return { ...d[q], lost: rec.t[b] - rec.t[a] - rt(a, b) }; }), lost = time - u.ref, w = n > 1 ? parts.slice().sort((a, b) => b.lost - a.lost)[0] : parts[0];
  return { time, lost, parts, w, brake: w.rb >= 0 && w.pb >= 0 ? gap(w.rb, w.pb) * T.ds : null, noBrake: w.rb >= 0 && w.pb < 0, extraBrake: w.rb < 0 && w.pb >= 0, vmin: w.vmin, vref: w.vref, vx: kmh(rec.v[u.g1]), vxr: kmh(ref.v[u.g1]), todo: (n > 1 ? w.c.name + ' : ' : '') + w.todo };
}
