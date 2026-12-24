// Repères de pilotage. Pour chaque virage : où freiner (ou lever le pied), où braquer, où est la corde, où finit la sortie,
// chacun décrit par rapport à ce qu'on voit au bord de la piste (vibreur, pneus, pont, panneau…), comme on les prend sur un vrai circuit.
// Les objets viennent du relevé du décor (decor.js), fait sur la vidéo embarquée et les photos : un repère vaut ce que vaut ce relevé.

const COL = { r: 'rouges', w: 'blancs', k: 'noirs', m: 'bordeaux', b: 'bleus', y: 'jaunes', g: 'verts' };
const VOW = /^[aeiouyéèêhâî]/i;
// articles selon le genre et le nombre (ms, fs, mp, fp)
const de = (n, g) => g[1] === 'p' ? 'des ' + n : VOW.test(n) ? 'de l\'' + n : g === 'fs' ? 'de la ' + n : 'du ' + n;
const le = (n, g) => g[1] === 'p' ? 'les ' + n : VOW.test(n) ? 'l\'' + n : g === 'fs' ? 'la ' + n : 'le ' + n;
const au = (n, g) => g[1] === 'p' ? 'aux ' + n : VOW.test(n) ? 'à l\'' + n : g === 'fs' ? 'à la ' + n : 'au ' + n;
const tyres = o => { const all = [...new Set(o?.col || 'rw')], c = all.filter(x => x !== 'k'), u = c.length ? c : all, big = o?.big ? 'gros ' : '';
  return big + 'pneus ' + (u.length === 1 ? COL[u[0]] : u.length === 2 ? `${COL[u[0]]} et ${COL[u[1]]}` : 'multicolores'); };
const KERB = { brick: ['vibreur en pavés', 'ms'], groove: ['vibreur strié', 'ms'], block: ['vibreur rouge et blanc', 'ms'], red: ['bande rouge', 'fs'] };
const offs = off => Array.isArray(off) ? off : [off, off];

// Tout ce qui peut servir de repère le long de la piste : { s (mètre de piste), side ('L', 'R' ou ''), the, at }
// the : « le début du vibreur strié de gauche » ; at : « au début du vibreur strié de gauche »
export function landmarks(T, D = {}, corners = []) {
  const N = T.N, out = [], sd = s => s === 'L' ? ' à gauche' : s === 'R' ? ' à droite' : '';
  const put = (s, side, n, g, edge) => { n += sd(side); const i = ((Math.round(s) % N) + N) % N;
    out.push(edge === 'a' ? { s: i, side, the: 'le début ' + de(n, g), at: 'au début ' + de(n, g) } : edge === 'b' ? { s: i, side, the: 'la fin ' + de(n, g), at: 'à la fin ' + de(n, g) } : { s: i, side, the: le(n, g), at: au(n, g) }); };
  // rangées continues (murs, vibreurs) : on ne garde que leurs vrais bouts, là où quelque chose commence, finit ou change
  const runs = list => { for (const w of list) {
    const prev = list.find(v => v !== w && v.side === w.side && Math.abs(v.b - w.a) <= 2), next = list.find(v => v !== w && v.side === w.side && Math.abs(v.a - w.b) <= 2);
    if (!prev || prev.n !== w.n) put(w.a, w.side, w.n, w.g, 'a'); if (!next) put(w.b, w.side, w.n, w.g, 'b'); } };
  const walls = []; for (const [a, b, side, off, type, o] of D.walls || []) { const [o0, o1] = offs(off); if (o?.deco || Math.min(o0, o1) > 4.5) continue;
    const nm = o?.lm ? [o.lm, o.lg || 'ms'] : type === 'tyres' ? [tyres(o), 'mp'] : type === 'belt' ? (o?.deck ? ['parapet du pont', 'ms'] : ['bâche noire', 'fs']) : type === 'conc' ? ['blocs de béton', 'mp'] : null;
    if (nm) walls.push({ a, b, side, o0, o1, n: nm[0], g: nm[1] }); }
  runs(walls);
  const kerbs = []; for (const [a, b, side, w = .6, style = 'brick'] of D.kerbs || []) { const k = KERB[style]; if (k) kerbs.push({ a, b, side, o0: 0, o1: 0, n: k[0], g: k[1] }); }
  runs(kerbs);
  for (const [i0, side] of D.islands || []) put(i0, side, 'pile de pneus', 'fs');
  { const cs = (D.cones || []).map(([i0, side]) => ({ i0, side })).sort((p, q) => p.i0 - q.i0); for (let k = 0; k < cs.length;) { let e = k; while (e + 1 < cs.length && cs[e + 1].i0 - cs[e].i0 < 6 && cs[e + 1].side === cs[k].side) e++; e > k ? put((cs[k].i0 + cs[e].i0) / 2, cs[k].side, 'cônes', 'mp') : put(cs[k].i0, cs[k].side, 'cône', 'ms'); k = e + 1; } }
  for (const [kind, i0, side, , o] of D.props || []) { if (kind === 'panel' && !o?.deck) put(i0, side, 'panneau', 'ms'); if (kind === 'pole' && o?.lamp) put(i0, side, 'mât d\'éclairage', 'ms'); }
  for (const [i0, side, n, g = 'ms'] of D.marks || []) put(i0, side, n, g);
  if (T.bridge) { put(T.bridge.up, '', 'sommet du pont', 'ms'); put(T.bridge.low, '', 'passage sous le pont', 'ms'); }
  // sous la halle : chaque corde est peinte en rouge sur le sol (même découpe que dans world.js)
  // sous la halle : les bandeaux des barrières passent du vert aux chevrons rouges et blancs dans les virages serrés (même règle que world.js), et la grille de départ est peinte en jaune
  if (D.indoor && !D.walls) { const bend = q => { const a = ((q - 3) % N + N) % N, b = (q + 3) % N; return (T.tx[a] * T.ty[b] - T.ty[a] * T.tx[b]) / (6 * T.ds); }, row = q => D.indoor.band ? D.indoor.band(q, 'L') : Math.abs(bend(q + 2)) > .055 ? 1 : 0;
    for (let q = 0; q < N; q += 5) { const r = row(q), r0 = row((q - 5 + N) % N); if (r === 1 && r0 !== 1) put(q, '', 'chevrons rouges et blancs', 'mp', 'a'); if (r !== 1 && r0 === 1) put(q, '', 'chevrons rouges et blancs', 'mp', 'b'); }
    const [ga, gb] = D.indoor.grid || [4, 40]; put(ga, '', 'grille de départ', 'fs', 'a'); put(gb, '', 'grille de départ', 'fs', 'b'); }
  if (D.indoor && !D.kerbs) for (const c of corners) { const len = Math.min(22, Math.max(12, Math.round(c.len * .55))), a = c.a - len / 2, side = c.dir > 0 ? 'L' : 'R'; put(a, side, 'peinture rouge', 'fs', 'a'); put(a + len, side, 'peinture rouge', 'fs', 'b'); }
  put(0, '', 'ligne de départ', 'fs');
  return out;
}

// Le repère le plus parlant pour un point de la piste : de préférence devant soi (on le voit arriver) et du côté où l'on regarde
function near(T, lms, i, side) {
  const N = T.N; let best = null, bc = 32;
  for (const m of lms) { const d = ((m.s - i) % N + N + N / 2) % N - N / 2, cost = Math.abs(d) + (d < -1 ? 5 : 0) + (m.side && side && m.side !== side ? 3 : 0); if (cost < bc) { bc = cost; best = { m, d: d * T.ds }; } }
  if (!best) return ''; const r = Math.round(Math.abs(best.d));
  return r <= 1 ? best.m.at : `${r} m ${best.d > 0 ? 'avant' : 'après'} ${best.m.the}`;
}

// Couleur et taille du cône de chaque repère, et de quel côté de la piste il est posé (dehors = extérieur du virage)
export const MARK = { F: ['#e0281e', 1.5, -1], L: ['#ff940a', 1.3, -1], B: ['#1f6fe0', 1, -1], C: ['#ffd21a', 1, 1], S: ['#21db52', 1, -1] };

// Les repères de chaque virage, d'après le tour idéal du joueur (ref : son poids compte, il déplace le freinage) :
// F = freine, L = lève le pied, B = braque, C = corde, S = sortie. Rend pour chaque virage { k, dir, ai, xi, ev : [{ i, w, s }] } dans l'ordre de la piste.
export function cornerMarks(T, L, corners, ref, lms) {
  const N = T.N, gap = (a, b) => ((b - a) % N + N + N / 2) % N - N / 2, ix = i => ((i % N) + N) % N;
  return corners.map((c, k) => {
    const out = c.dir > 0 ? 'R' : 'L', inn = c.dir > 0 ? 'L' : 'R', O = c.dir > 0 ? T.wr : T.wl, prev = corners[(k + corners.length - 1) % corners.length];
    // début d'une phase (freinage, pied levé) : le premier mètre du virage où elle a lieu avant la corde ; si elle a commencé avant le virage, on remonte à son début
    const onset = f => { let i = c.start, q = 0; for (; i !== c.end && q < N; i = (i + 1) % N, q++) { if (gap(i, c.a) < -3) return -1; if (f(i)) break; } if (i === c.end || !f(i)) return -1;
      for (let b = 0; b < 40 && f(ix(i - 1)) && (corners.length < 2 || gap(prev.a, ix(i - 1)) > 2); b++) i = ix(i - 1); return i; };
    const bi = onset(i => ref.brk[i] > .2); let li = onset(i => ref.thr[i] < .5), both = false; if (bi >= 0 && li >= 0 && gap(li, bi) < 5) li = -1;   // on lève le pied juste avant de freiner : un seul repère
    if (li >= 0 && Math.abs(gap(li, c.turn)) <= 3) { li = -1; both = true; }   // on braque en levant le pied : un seul repère aussi
    // point de sortie : là où la ligne revient le plus près du bord extérieur après la corde
    let xi = c.a, xm = 1e9; for (let i = (c.a + 3) % N, q = 0; i !== c.end && q < N; i = (i + 1) % N, q++) { const d = O[i] + c.dir * L.off[i]; if (d < xm - .02) { xm = d; xi = i; } }
    const ev = [{ i: c.turn, w: 'B', s: `${both ? 'Braque en levant le pied' : bi < 0 && li < 0 ? 'À fond, braque' : 'Braque'} ${near(T, lms, c.turn, out)}` }, { i: c.a, w: 'C', s: `Corde ${near(T, lms, c.a, inn)}` }];
    if (bi >= 0) ev.push({ i: bi, w: 'F', s: `Freine ${near(T, lms, bi, out)}` }); if (li >= 0) ev.push({ i: li, w: 'L', s: `Lève le pied ${near(T, lms, li, out)}` });
    ev.sort((p, q) => gap(c.a, p.i) - gap(c.a, q.i)); if (xi !== c.a) ev.push({ i: xi, w: 'S', s: `Sortie ${near(T, lms, xi, out)}` });
    return { k, dir: c.dir, ai: c.a, xi, ev };
  });
}

// Quel rappel écrire à chaque mètre de piste : le prochain repère du virage qui arrive, puis le suivant dès que le précédent est passé.
// Le premier s'annonce 45 m avant, sans couper le rappel de sortie du virage précédent (mais toujours au moins 12 m avant le repère).
// Rend { at : Int16Array (numéro du rappel ou -1), list : [{ k, s, w }] }
export function cueMap(T, marks) {
  const N = T.N, at = new Int16Array(N).fill(-1), list = [], gap = (a, b) => ((b - a) % N + N + N / 2) % N - N / 2, ix = i => ((i % N) + N) % N;
  const fill = (a, len, id) => { for (let q = 0; q < len; q++) at[ix(a + q)] = id; };
  for (const m of marks) { const x = m.ev.find(e => e.w === 'S'); if (x) { list.push({ k: m.k, s: x.s, w: 'S' }); fill(m.ai, gap(m.ai, m.xi), list.length - 1); } }
  marks.forEach((m, j) => { const prev = marks[(j + marks.length - 1) % marks.length], ev = m.ev.filter(e => e.w !== 'S'), first = gap(m.ai, ev[0].i);
    let a = marks.length > 1 ? Math.max(first - 45, Math.min(gap(m.ai, prev.xi), first - 12), gap(m.ai, prev.ai) + 1) : first - 45;
    for (const e of ev) { const b = gap(m.ai, e.i); list.push({ k: m.k, s: e.s, w: e.w }); if (b > a) fill(m.ai + a, b - a, list.length - 1); a = Math.max(a, b); } });
  return { at, list };
}
