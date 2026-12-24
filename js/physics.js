// Modèle physique partagé par le jeu et par le calcul de la trajectoire idéale.
// Unités SI. x = est, y = nord, angles en radians, gauche = positif.
//
// Kart : Sodi SR4 de location, Honda GX270 (19,1 N·m à 2500 tr/min, 6,3 kW à 3600 tr/min, régulateur),
// embrayage centrifuge, un seul rapport, un seul frein à disque sur l'essieu arrière rigide, pneus durs.
// Le modèle est calé sur les vitesses relevées tour par tour dans une vidéo embarquée tournée à Lohéac
// (11 tours, 30 mars 2025) : pointe à 59 km/h, 1,3 à 1,6 m/s² à l'accélération entre 30 et 50 km/h,
// 5,5 à 6,5 m/s² au freinage, environ 1,1 g en virage, tours en 44,8 à 46,6 s.
export const KART = {
  mass: 228,        // kart 148 kg + pilote équipé 80 kg
  wheelbase: 1.05, a: .60, b: .45, // centre de gravité : 57 % du poids sur l'arrière
  h: .23, track: 1.12, trackF: 1.0, iz: 66, // hauteur du centre de gravité, voie arrière, voie avant (m)
  // pneus durs de location sur enrobé sec : l'avant, plus étroit, décroche le premier (le kart sous-vire)
  muF: .92, muR: 1.45, muX: .93, ls: .03,   // ls : ce qu'un pneu perd d'adhérence, en proportion, quand sa charge double
  pkF: .149, pkR: .164,            // glissement au pic d'adhérence : dérive de 8,5° à l'avant, 9,4° à l'arrière (et autant de glissement en long)
  relF: .25, relR: .35, relK: .25, // longueur de roulage (m) qu'il faut au pneu pour donner sa force ; relK : part donnée tout de suite
  ratio: 3.5, rWheel: .14, eff: .9, stall: 2150, idle: 1500, govA: 3710, govB: 4130, lag: .12,
  cda: .39, roll: .2, engineBrake: .42,
  brakeForce: 1610, // frein à fond, sur le seul essieu arrière (N) : de quoi bloquer les roues, comme sur le vrai kart
  brakeLock: .77,   // part de la pédale où l'essieu commence à se bloquer, en ligne droite sur le sec : le meilleur freinage est juste en dessous
  brakeRef: 1150,   // force de freinage du pilote automatique et du tour de référence (N), sous le blocage
  steerLag: .8,     // retard (s) de la démultiplication de la direction quand le kart ralentit
  axleI: .06,       // inertie de l'essieu arrière, avec ses roues, son disque et sa couronne (kg·m²)
  rollF: .3, jack: 1500, // part du transfert de charge en virage reprise par l'avant ; charge que le braquage retire à la roue arrière intérieure (N par radian)
  steerK: 1.15, steerA: .1, steerB: .22, // direction : marge au-delà de l'angle géométrique, plage utile, fin de course
  // valeurs équivalentes, mesurées sur le modèle complet, pour calculer la trajectoire idéale
  // aLat : appui maximal, gaz en partie ouverts (m/s²) ; aCoast : part qu'il en reste pied levé ; gg : appui perdu par m/s² de freinage ;
  // aBrake : freinage en ligne juste sous le blocage ; scrub : ce que coûte un virage
  aLat: 10.8, aCoast: .84, gg: .82, aBrake: 5.0, scrub: 1,
  // température des pneus (°C) : la gomme dure accroche moins à froid (premier tour) et quand on la fait surchauffer en glissant
  tAmb: 20, tStart: 20, tWarm: 60,       // air et piste ; pneus au départ d'une session ; pneus en température
  tLo: 43, tLoK: .005, tLoM: .12,        // sous 43 °C à cœur : −0,5 % d'adhérence par degré, jusqu'à −12 %
  tHi: 85, tHiK: .0045, tHiM: .16,       // au-delà de 85 °C en surface : −0,45 % par degré, jusqu'à −16 %
  heatB: 360, heatS: 340, heatCap: 1500, // chaleur qu'il faut pour un degré, à cœur et en surface (J/°C) ; au-delà de 1,5 kW le frottement ne chauffe plus que la surface
  flash: 5, cool0: .008, cool1: .0015,   // temps (s) que met la surface à retomber ; refroidissement par l'air (1/s, et par m/s de vitesse)
  // piste : gomme déposée là où passent les roues sur la trajectoire (rubA : demi-largeur pleine, rubB : dégradé, m), poussière ailleurs, davantage au bord
  rubA: 1.1, rubB: .9, dust: .04, dustE: .03,
  rumble: .3, pitch: .4                  // vibreur : part de la charge qui oscille sous une roue, pas des stries (m)
};
const G = KART, clamp = (x, a, b) => x < a ? a : x > b ? b : x, GRAV = 9.81;
// Poids du pilote équipé (kg). Le kart seul pèse 148 kg ; le pilote, assis plus haut que le châssis, remonte le centre de gravité.
// Un pilote lourd accélère moins, charge davantage ses pneus (un peu moins d'appui), et son essieu arrière bloque plus tard à la pédale.
// Les valeurs équivalentes (appui, freinage, blocage) ont été mesurées sur le modèle complet de 50 à 125 kg ; à 80 kg on retrouve KART tel qu'écrit.
export const DRIVER = { kg: 80, min: 45, max: 130 };
export function setDriver(kg) {
  kg = clamp(Math.round(+kg || 80), DRIVER.min, DRIVER.max); const d = kg - 80; DRIVER.kg = kg;
  G.mass = 148 + kg; G.h = (25.24 + .34 * kg) / G.mass; G.iz = 45 + .2625 * kg;
  G.aLat = 10.8 * (1 - .00075 * d); G.aBrake = 5 - .0029 * d;
  G.brakeLock = clamp(.77 + .0029 * d, .6, .93); G.brakeRef = 1150 * G.brakeLock / .77;
  return kg;
}
export const rpmAt = v => Math.abs(v) / G.rWheel * G.ratio * 9.549;
// Poussée à pleins gaz (m/s²). Sous ~33 km/h l'embrayage centrifuge patine : le moteur reste vers 2150 tr/min.
// Au-delà de 3700 tr/min le régulateur referme les gaz : la vitesse plafonne vers 60 km/h.
export const engineAcc = v => {
  const rpm = Math.max(G.stall, rpmAt(v)), T = 19.1 * (1 - ((rpm - 2500) / 3100) ** 2);
  return T * G.ratio * G.eff / G.rWheel / G.mass * clamp((G.govB - rpm) / (G.govB - G.govA), 0, 1);
};
export const dragAcc = v => G.cda * v * v / G.mass + G.roll;
// Frein moteur : faible, et nul dès que l'embrayage décolle (sous ~25 km/h le kart est en roue libre)
export const engineBrakeAcc = v => G.engineBrake * clamp((Math.abs(v) - 6.2) / 2, 0, 1);
// Courbe des pneus (force / force maximale selon le glissement, 1 = glissement du pic) : passé le pic, la gomme dure glisse et accroche
// moins : -6 % à 20° de dérive, -12 % à 30°, -17 % à 45°, -20 % roue bloquée. Trop braquer, partir en travers ou bloquer se paie donc.
// Ce que coûte un virage : les pneus travaillent en dérive et la roue arrière intérieure frotte tant qu'elle porte ; à la limite le kart perd ~1,3 m/s²
export const scrubAcc = (ay, A = G.aLat) => { const x = Math.min(1, Math.abs(ay) / A), x2 = x * x, x6 = x2 * x2 * x2; return G.scrub * A * (.09 * x2 + .035 * x6 * x6); };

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
  // Une piste sans pont (raw.bridge absent) reste à plat.
  const B = raw.bridge; let up = -1, low = -1, best = 9;
  if (B) for (let i = 0; i < N; i++) for (let j = i + 60; j < N; j++) {
    if (N - j + i < 60) continue;
    const d = Math.hypot(x[i] - x[j], y[i] - y[j]);
    if (d < best) { best = d; up = i; low = j; }
  }
  if (reverse) [up, low] = [low, up];
  const gap = (i, c) => { const d = Math.abs(i - c); return Math.min(d, N - d) * ds; };
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  // Relief relevé sur la vidéo embarquée : la piste grimpe sur le pont par une rampe courte, en redescend par une pente plus longue,
  // et repasse dessous dans une légère cuvette. Les distances sont comptées dans le sens normal de roulage.
  const along = (i, c) => { let d = i - c; if (d > N / 2) d -= N; if (d < -N / 2) d += N; return d * ds * (reverse ? -1 : 1); };
  const hump = (d, h, flat, before, after) => h * ease(1 - (Math.abs(d) - flat) / (d < 0 ? before : after));
  let z = new Array(N);
  for (let i = 0; i < N; i++) z[i] = B ? hump(along(i, up), B.up, B.top, B.climb, B.descent) - hump(along(i, low), B.low, 5, B.dip, B.dip) : 0;
  for (let q = 0; q < 4; q++) z = z.map((v, i) => (z[(i + N - 1) % N] + 2 * v + z[(i + 1) % N]) / 4);
  const sl = z.map((_, i) => (z[(i + 1) % N] - z[(i + N - 1) % N]) / (2 * ds)), kv = z.map((_, i) => (z[(i + 1) % N] - 2 * z[i] + z[(i + N - 1) % N]) / (ds * ds));
  const bridge = B ? { up, low } : null, room = raw.margin ?? 3.6;   // room : recul maximal des barrières (une piste couverte les a au ras de la ligne)
  // Dégagement avant les pneus, de chaque côté
  const side = (sg) => {
    const out = [];
    for (let i = 0; i < N; i++) {
      const w = sg > 0 ? WL[i] : WR[i]; let m = room;
      if (B && gap(i, up) < 13) m = .55; else if (B && gap(i, low) < 10) m = .55;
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
  return { N, L: N * ds, ds, x, y, z, sl, kv, tx, ty, nx, ny, wl: WL, wr: WR, ml: side(1), mr: side(-1), bridge, reverse: !!reverse };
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
// Point matériel sur la ligne, avec les mêmes limites que le modèle complet : adhérence latérale (allégée sur une bosse,
// augmentée dans un creux), poussée du moteur, traînée, perte en dérive, pente, frein sur l'essieu arrière seulement.
// Le kart freine fort en ligne, moins en appui, et tient son appui maximal seulement avec des gaz : il faut finir de freiner droit,
// tourner, et reprendre les gaz avant la corde.
export function profile(T, off, grip = .97) {
  const N = T.N, X = new Float64Array(N), Y = new Float64Array(N), D = new Float64Array(N), k0 = new Float64Array(N), k = new Float64Array(N), v = new Float64Array(N);
  for (let i = 0; i < N; i++) { X[i] = T.x[i] + T.nx[i] * off[i]; Y[i] = T.y[i] + T.ny[i] * off[i]; }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; D[i] = Math.hypot(X[j] - X[i], Y[j] - Y[i]); }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 2) % N, b = (i + 2) % N, ax = X[i] - X[a], ay = Y[i] - Y[a], bx = X[b] - X[i], by = Y[b] - Y[i], cx = X[b] - X[a], cy = Y[b] - Y[a];
    k0[i] = 2 * (ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy) + 1e-9);
  }
  const A = G.aLat * grip, load = (i, u) => clamp(1 + u * u * T.kv[i] / GRAV, .5, 1.5);
  for (let i = 0; i < N; i++) { k[i] = (k0[(i + N - 1) % N] + 2 * k0[i] + k0[(i + 1) % N]) / 4; v[i] = Math.min(25, Math.sqrt(A / Math.max(Math.abs(k[i]) - A * T.kv[i] / GRAV, 1e-6))); }
  for (let q = 0; q < 2 * N; q++) { // freinage, à rebours
    const i = (2 * N - 1 - q) % N, j = (i + 1) % N, u = v[j], Aj = A * load(j, u), ay = Math.min(Aj, u * u * Math.abs(k[j]));
    // Le frein n'agit que sur l'essieu arrière, et en appui surtout sur sa roue extérieure : freiner redresse le kart. Plus on freine, moins on
    // peut tourner ; pied levé le kart ne tient qu'une part de son appui maximal ; au-delà il faut déjà des gaz, donc arriver moins vite.
    const x = ay / Aj, base = dragAcc(u) + scrubAcc(ay, Aj) + GRAV * T.sl[i], f = clamp((x - G.aCoast) / (1 - G.aCoast), 0, 1);
    const dec = base + (f > 0 ? (1 - f) * engineBrakeAcc(u) * .8 - f * engineAcc(u) : Math.min(G.aBrake * .93 * load(j, u), (G.aCoast - x) * Aj / G.gg) + engineBrakeAcc(u) * .8);
    const m = Math.sqrt(Math.max(1, u * u + 2 * dec * D[i])); if (v[i] > m) v[i] = m;
  }
  for (let q = 0; q < 2 * N; q++) { // accélération
    const i = q % N, j = (i + 1) % N, u = v[i], Ai = A * load(i, u), ay = Math.min(Ai, u * u * Math.abs(k[i]));
    const acc = engineAcc(u) - dragAcc(u) - scrubAcc(ay, Ai) - GRAV * T.sl[i], m = Math.sqrt(Math.max(4, u * u + 2 * acc * D[i])); if (v[j] > m) v[j] = m;
  }
  let t = 0; for (let i = 0; i < N; i++) t += 2 * D[i] / (v[i] + v[(i + 1) % N]);
  return { t, v, k, X, Y, D };
}

// ---------- Dynamique du kart ----------
// Modèle à quatre roues. Chaque roue a sa charge (transfert au freinage et à l'accélération, transfert en virage, effet du braquage
// qui déleste la roue arrière intérieure), son sol et son pneu. Le pneu donne sa force selon son glissement, en travers (dérive) et,
// à l'arrière, en long : les deux se partagent la même adhérence. Il lui faut quelques dizaines de centimètres de roulage pour la donner.
// L'essieu arrière est rigide et a sa propre vitesse de rotation : moteur, frein moteur et frein agissent sur lui. En virage ses deux roues
// voudraient tourner à des vitesses différentes : tant que la roue intérieure porte du poids elle frotte et le kart refuse de tourner.
// Trop de frein et l'essieu ralentit plus vite que le kart, jusqu'à se bloquer : il freine alors moins fort, ne guide plus, et il faut
// relâcher nettement pour qu'il reparte. Freiner en appui prend sur l'adhérence latérale de l'arrière : le kart pivote, puis part en
// tête-à-queue. Trop braquer fait dépasser leur pic aux pneus avant : le kart élargit et se freine.
export const newKart = () => ({ x: 0, y: 0, psi: 0, u: 0, w: 0, r: 0, steer: 0, eng: 0, ax: 0, ay: 0, slide: 0, over: 0, wheel: 0, lift: 0, lock: 0, squeal: 0, vs: 0, rpm: 1500,
  om: null, s0: 0, s1: 0, s2: 0, s3: 0, spin: 0,      // om : vitesse de rotation de l'essieu arrière (rad/s) ; s0 à s3 : dérive établie de chaque pneu
  tb: new Float32Array(4).fill(G.tWarm), tf: new Float32Array(4), ph: 0, rumble: 0, grass: 0, qf: 0, qr: 0 });   // tb, tf : température à cœur de chaque pneu et surchauffe de sa surface (°C)
// Du volant à l'angle des roues, selon la vitesse. Autour du centre la direction reste douce et précise : la plage utile va jusqu'à
// l'angle qui donne l'appui maximal. La fin de course braque au-delà de ce que les pneus avant peuvent tenir :
// ils dépassent leur pic, le kart tire tout droit et se freine, comme quand on met trop de volant sur un vrai kart.
const steerBase = V => Math.atan(G.wheelbase * G.steerK * G.aLat / Math.max(V * V, 1)), steerLin = V => Math.min(.5, steerBase(V) + G.steerA);
export const steerMax = V => Math.min(.5, steerBase(V) + G.steerB);
export const wheelAngle = (s, V) => { const a = steerLin(V); return a * s + (steerMax(V) - a) * s * s * s; };
// l'inverse : le volant qui donne un angle de roues voulu (pilote automatique)
export const steerFor = (d, V) => { const a = steerLin(V), b = steerMax(V) - a; if (Math.abs(d) >= a + b) return Math.sign(d); let s = d / (a + b); for (let q = 0; q < 4; q++) s -= (a * s + b * s * s * s - d) / (a + 3 * b * s * s); return s; };
// Un pneu : sx, sy = glissement en long et en travers, lim = adhérence × charge. Les deux glissements, rapportés à celui du pic,
// se composent ; la force suit la courbe du pneu et s'oppose au glissement. Résultat dans tx_, ty_ (N) et tq_ (1 = au pic).
let tx_ = 0, ty_ = 0, tq_ = 0;
function tyre(sx, sy, lim, X, E, kx, ky, ex = 1) {
  const a = sx * kx, b = sy * ky, q = Math.hypot(a, b); tq_ = q;
  if (q < 1e-9) { tx_ = ty_ = 0; return; }
  const x = X * q, f = lim * Math.sin(1.5 * Math.atan(x - E * (x - Math.atan(x)))) / q; tx_ = f * a * ex; ty_ = f * b;
}
const XF = 2.075, EF = .36, XR = 2.28, ER = .49, V0 = 1.5, EPS = 1e-3;
// Le sol sous une roue, à y mètres de l'axe de la piste (gauche positif). gg_ : part d'herbe, gm_ : adhérence du sol dur, gr_ : vibration.
// Sur la piste : gomme là où passent les roues sur la trajectoire, poussière ailleurs. Au-delà du bord : vibreur ou tablier s'il y en a un
// (un peu moins d'adhérence, et des stries qui secouent), sinon 25 cm de sol ferme, puis l'herbe.
let gg_ = 0, gm_ = 1, gr_ = 0;
function ground(surf, y) {
  const oL = y - surf.wl, oR = -surf.wr - y, sd = oL > oR ? 0 : 1, o = sd ? oR : oL, K = surf.K, i = surf.i;
  gm_ = surf.ln === undefined ? 1 : 1 - clamp((Math.abs(y - surf.ln) - G.rubA) / G.rubB, 0, 1) * (G.dust + G.dustE * clamp(1 + o / .6, 0, 1));
  gg_ = gr_ = 0; if (o <= 0) return;
  let pav = .25;
  if (K) { const kw = K.w[sd][i], aw = K.aw[sd][i];
    if (o < kw) { gm_ *= K.g[sd][i]; gr_ = K.r[sd][i]; } else if (o < kw + aw) { gm_ *= K.ag[sd][i]; gr_ = K.ar[sd][i]; }
    if (kw + aw > pav) pav = kw + aw; }
  gg_ = clamp((o - pav) / .3, 0, 1); gr_ *= 1 - gg_;
}
const hp_ = new Float64Array(4);   // chaleur que le frottement donne à chaque pneu (W)
export function stepKart(c, inp, dt, surf) {
  const g = GRAV, m = G.mass, L = G.wheelbase, rw = G.rWheel, hF = G.trackF / 2, hR = G.track / 2, V = Math.hypot(c.u, c.w);
  if (c.om == null) c.om = c.u / rw;
  if (!c.tb) { c.tb = new Float32Array(4).fill(G.tWarm); c.tf = new Float32Array(4); c.ph = 0; }
  c.steer += clamp(inp.steer - c.steer, -8 * dt, 8 * dt);
  // La démultiplication suit la vitesse, mais avec du retard quand on ralentit : pendant un freinage, volant tenu, les roues gardent
  // presque leur angle, comme avec un vrai volant, et le virage se desserre de lui-même à mesure que le kart ralentit.
  c.vs = V >= c.vs ? V : c.vs + (V - c.vs) * Math.min(1, dt / G.steerLag);
  const d = wheelAngle(c.steer, c.vs); c.wheel = d;
  const brk = inp.brk, thr = brk > .05 ? 0 : inp.thr; // sécurité gaz/frein du SR4 : freiner coupe les gaz
  c.eng += (thr - c.eng) * Math.min(1, dt / (thr > c.eng ? G.lag : G.lag * .6)); // le moteur met un instant à répondre
  // pente (le poids tire le kart vers le bas) et relief (on s'allège sur une bosse, on s'écrase dans un creux)
  const C = Math.cos(c.psi), S = Math.sin(c.psi), hx = surf.tx * C + surf.ty * S, hy = -surf.tx * S + surf.ty * C;
  const gl = -g * surf.slope * hx, gt = -g * surf.slope * hy, nf = clamp(1 + V * V * surf.kv * hx * hx / g, .45, 1.6);
  // --- charge de chaque roue : avant gauche (0), avant droite (1), arrière gauche (2), arrière droite (3) ---
  const tr = clamp(c.ax, -9, 4) * G.h / L, w0f = m * g * G.b / L / 2, w0r = m * g * G.a / L / 2;
  const FzF = Math.max(0, 2 * w0f - m * tr) * nf, FzR = Math.max(0, 2 * w0r + m * tr) * nf;
  // En virage le poids passe sur les roues extérieures, surtout à l'arrière. Braquer appuie la roue avant intérieure au sol et soulève
  // d'autant la roue arrière intérieure (chasse des fusées, châssis qui se tord). Une roue ne peut pas porter moins que rien : ce qu'un
  // essieu ne peut plus reprendre passe sur l'autre.
  const roll = m * clamp(c.ay, -14, 14) * G.h * nf, jk = G.jack * d;
  let TR = (1 - G.rollF) * roll / (2 * hR) + jk, TF = G.rollF * roll / (2 * hF) - jk * hR / hF;
  const eR = TR - clamp(TR, -FzR / 2, FzR / 2); TR -= eR; TF += eR * hR / hF;
  const eF = TF - clamp(TF, -FzF / 2, FzF / 2); TF -= eF; TR = clamp(TR + eF * hF / hR, -FzR / 2, FzR / 2);
  let z0 = FzF / 2 - TF, z1 = FzF / 2 + TF, z2 = FzR / 2 - TR, z3 = FzR / 2 + TR;
  // --- sol sous chaque roue ---
  let g0 = 0, g1 = 0, g2 = 0, g3 = 0, m0 = 1, m1 = 1, m2 = 1, m3 = 1, r0 = 0, r1 = 0, r2 = 0, r3 = 0; const each = surf.wl !== undefined;
  if (each) { const n = surf.n, fa = -G.a * hy, fb = G.b * hy;
    ground(surf, n + fa + hF * hx); g0 = gg_; m0 = gm_; r0 = gr_; ground(surf, n + fa - hF * hx); g1 = gg_; m1 = gm_; r1 = gr_;
    ground(surf, n + fb + hR * hx); g2 = gg_; m2 = gm_; r2 = gr_; ground(surf, n + fb - hR * hx); g3 = gg_; m3 = gm_; r3 = gr_; }
  // sur les stries d'un vibreur la roue rebondit : sa charge oscille, au rythme de la vitesse
  if (r0 + r1 + r2 + r3 > 0) { const A = G.rumble, ph = c.ph = (c.ph + V * dt * 6.2832 / G.pitch) % 6283.2;
    z0 *= 1 + A * r0 * Math.sin(ph); z1 *= 1 + A * r1 * Math.sin(ph + 2.1); z2 *= 1 + A * r2 * Math.sin(ph + 1.3); z3 *= 1 + A * r3 * Math.sin(ph + 3.6); }
  c.rumble = Math.max(r0, r1, r2, r3) * clamp(V / 5, 0, 1); c.grass = (g0 + g1 + g2 + g3) / 4;
  // température : un pneu froid à cœur ou surchauffé en surface accroche moins
  const tb = c.tb, tf = c.tf, tg = i => 1 - clamp((G.tLo - tb[i]) * G.tLoK, 0, G.tLoM) - clamp((tb[i] + tf[i] - G.tHi) * G.tHiK, 0, G.tHiM);
  const mu = (gr, md) => each ? (1 - .46 * gr) * md : surf.grip, ls = G.ls, lsf = (z, w0) => clamp(1 - ls * (z / w0 - 1), .7, 1.2);   // un pneu plus chargé adhère un peu moins bien en proportion
  const l0 = mu(g0, m0) * tg(0) * G.muF * lsf(z0, w0f) * z0, l1 = mu(g1, m1) * tg(1) * G.muF * lsf(z1, w0f) * z1, l2 = mu(g2, m2) * tg(2) * G.muR * lsf(z2, w0r) * z2, l3 = mu(g3, m3) * tg(3) * G.muR * lsf(z3, w0r) * z3;
  let Fx = 0, Fy = 0, Mz = 0;
  // --- pneus avant : ils roulent librement, chacun braqué selon son rayon de virage (épure de direction) ---
  const kyF = 1 / Math.tan(G.pkF), kyR = 1 / Math.tan(G.pkR), tn = Math.tan(d), vyf = c.w + G.a * c.r, rel = (v, len) => 1 - Math.exp(-dt * Math.max(Math.abs(v), 3) / len);
  let qF = 0;
  for (let i = 0; i < 2; i++) {
    const sg = i ? -1 : 1, di = Math.atan(L * tn / (L - sg * hF * tn)), cd = Math.cos(di), sd = Math.sin(di), vxb = c.u - sg * c.r * hF;
    const vxw = vxb * cd + vyf * sd, raw = -(-vxb * sd + vyf * cd) / Math.max(Math.abs(vxw), V0);
    let s = i ? c.s1 : c.s0; s += (raw - s) * rel(vxw, G.relF); if (i) c.s1 = s; else c.s0 = s;
    const lim = i ? l1 : l0, se = s + G.relK * (raw - s); tyre(0, se, lim, XF, EF, 0, kyF);
    Fx -= ty_ * sd; Fy += ty_ * cd; Mz += ty_ * (G.a * cd + sg * hF * sd); qF += tq_ * lim; hp_[i] = Math.abs(ty_ * se) * Math.max(Math.abs(vxw), V0);
  }
  qF /= l0 + l1 + 1;
  // --- essieu arrière : une seule vitesse de rotation pour les deux roues ---
  const vyr = c.w - G.b * c.r, vxL = c.u - c.r * hR, vxR = c.u + c.r * hR, vL = Math.max(Math.abs(vxL), V0), vR = Math.max(Math.abs(vxR), V0);
  const rawL = -vyr / vL, rawR = -vyr / vR; c.s2 += (rawL - c.s2) * rel(vxL, G.relR); c.s3 += (rawR - c.s3) * rel(vxR, G.relR);
  const syL = c.s2 + G.relK * (rawL - c.s2), syR = c.s3 + G.relK * (rawR - c.s3);
  // couple sur l'essieu : moteur (l'embrayage centrifuge patine sous ~33 km/h), frein moteur, frein
  const vw = c.om * rw, Td = (c.eng * engineAcc(vw) - (1 - c.eng) * engineBrakeAcc(vw) * Math.tanh(vw * 4)) * m * rw, Tb = brk * G.brakeForce * rw;
  // Les pneus répondent bien plus vite que le pas de calcul : on résout la vitesse de l'essieu en tenant compte de leur raideur
  let sL = (vw - vxL) / vL, sR = (vw - vxR) / vR;
  tyre(sL, syL, l2, XR, ER, kyR, kyR, G.muX); const fL = tx_; tyre(sL + EPS, syL, l2, XR, ER, kyR, kyR, G.muX); const kL = (tx_ - fL) / EPS * rw / vL;
  tyre(sR, syR, l3, XR, ER, kyR, kyR, G.muX); const fR = tx_; tyre(sR + EPS, syR, l3, XR, ER, kyR, kyR, G.muX); const kR = (tx_ - fR) / EPS * rw / vR;
  const I = G.axleI + dt * rw * Math.max(0, kL + kR), db = dt * Tb / I;
  let om = c.om + dt * (Td - rw * (fL + fR)) / I; om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db; c.om = om;
  sL = (om * rw - vxL) / vL; sR = (om * rw - vxR) / vR;
  tyre(sL, syL, l2, XR, ER, kyR, kyR, G.muX); const FxL = tx_, FyL = ty_, qL = tq_; tyre(sR, syR, l3, XR, ER, kyR, kyR, G.muX); const FxR = tx_, FyR = ty_, qR = (qL * l2 + tq_ * l3) / (l2 + l3 + 1);
  Fx += FxL + FxR; Fy += FyL + FyR; Mz += -G.b * (FyL + FyR) + hR * (FxR - FxL);
  // --- température des pneus : le frottement chauffe la gomme, vite en surface, lentement à cœur ; l'air la refroidit ---
  hp_[2] = Math.abs(FxL * (om * rw - vxL)) + Math.abs(FyL * syL) * vL; hp_[3] = Math.abs(FxR * (om * rw - vxR)) + Math.abs(FyR * syR) * vR;
  { const kc = dt * (G.cool0 + G.cool1 * V), hb = dt / G.heatB, hs = dt / G.heatS, kf = dt / G.flash;
    for (let i = 0; i < 4; i++) { tb[i] += Math.min(hp_[i], G.heatCap) * hb - (tb[i] - G.tAmb) * kc; tf[i] += hp_[i] * hs - tf[i] * kf; } }
  // --- herbe : elle freine chaque roue qui y roule, ce qui tire le kart de ce côté ---
  if (each ? g0 + g1 + g2 + g3 > 0 : surf.drag > 0) {
    const q = m / 4, dg = i => each ? 2.6 * i : surf.drag, f = (px, py, k) => { if (!k) return; const vx = c.u - c.r * py, vy = c.w + c.r * px, e = -q * k / (Math.hypot(vx, vy) + .5); Fx += e * vx; Fy += e * vy; Mz += px * e * vy - py * e * vx; };
    f(G.a, hF, dg(g0)); f(G.a, -hF, dg(g1)); f(-G.b, hR, dg(g2)); f(-G.b, -hR, dg(g3));
  }
  c.lift = FzR > 1 ? 1 - 2 * Math.min(z2, z3) / FzR : 1;
  const dr = G.cda * V / m + (surf.mud || 0), rollx = G.roll * Math.tanh(c.u * 3);
  const ax = Fx / m - dr * c.u - rollx, ay = Fy / m - dr * c.w;
  c.u += (ax + gl + c.r * c.w) * dt; c.w += (ay + gt - c.r * c.u) * dt; c.r += Mz / G.iz * dt;
  if (V < .25 && thr < .05 && Math.abs(gl) < .3) { c.u *= .9; c.w *= .9; c.r *= .9; c.om *= .9; }
  c.psi += c.r * dt;
  c.x += (c.u * C - c.w * S) * dt; c.y += (c.u * S + c.w * C) * dt;
  const f = Math.min(1, dt * 14); c.ax += (ax - c.ax) * f; c.ay += (ay - c.ay) * f;
  // essieu bloqué (ou presque) : il tourne bien moins vite que le kart n'avance ; spin : il tourne plus vite (patinage)
  const sl = Math.abs(c.u) > 1 ? (om * rw - c.u) / Math.abs(c.u) : 0; c.lock = c.u > 1 ? clamp((-sl - .45) / .35, 0, 1) : 0; c.spin = clamp((sl - .2) / .5, 0, 1);
  c.slide = Math.min(2.5, Math.max(0, qR - 1)); c.over = Math.max(0, qF - 1); c.qf = qF; c.qr = qR;   // glissement de chaque essieu, 1 = au pic d'adhérence
  c.squeal = Math.max(c.lock, clamp((Math.max(qF, qR) - .7) / .9, 0, 1));   // les pneus se font entendre dès l'approche de la limite
  c.rpm = Math.max(rpmAt(om * rw), G.idle + (G.stall - G.idle) * c.eng);    // essieu bloqué : l'embrayage décolle, le moteur retombe au ralenti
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
    const C2 = Math.cos(c.psi), S2 = Math.sin(c.psi); c.u = Math.max(0, vx * C2 + vy * S2); c.w = -vx * S2 + vy * C2; c.r *= .4;
  }
  return Math.max(0, vn);
}
// Le sol sous le kart : enrobé sec (adhérence 1), herbe (deux fois moins d'adhérence, et elle freine fort), pente, relief
export function surfaceAt(T, loc) {
  const l = lerpAt(T, T.wl, loc.i, loc.f), r = lerpAt(T, T.wr, loc.i, loc.f), out = Math.max(loc.n - l, -r - loc.n);
  const g = clamp((out + .1) / .8, 0, 1); // 0 = piste, 1 = les quatre roues dans l'herbe
  // pelouse ouverte, sans barrière : loin de la piste le sol est mou et le kart s'y enlise (on ne coupe pas à travers), T.soft dit à partir d'où
  const so = T.soft ? T.soft[loc.n > 0 ? 0 : 1][loc.i] : 0, mud = so ? 1.5 * clamp((out - so) / 1.5, 0, 1) : 0;
  return { grip: 1 - .46 * g, drag: 2.6 * g, mud, out, n: loc.n, wl: l, wr: r, i: loc.i, K: T.kerb, ln: T.line ? lerpAt(T, T.line, loc.i, loc.f) : undefined, slope: lerpAt(T, T.sl, loc.i, loc.f), kv: T.kv[loc.i], tx: T.tx[loc.i], ty: T.ty[loc.i] };
}
export const FLAT = { grip: 1, drag: 0, out: -1, slope: 0, kv: 0, tx: 1, ty: 0 };
// Pilote automatique : suit la ligne idéale (démo et tour de référence)
export function autopilot(T, line, c, loc) {
  const N = T.N, V = Math.hypot(c.u, c.w), la = 2.2 + .22 * V, at = d => { const q = (loc.s + d) / T.ds, i = Math.floor(q) % N, f = q - Math.floor(q), j = (i + 1) % N; return [line.X[i] + (line.X[j] - line.X[i]) * f, line.Y[i] + (line.Y[j] - line.Y[i]) * f, line.v[i] + (line.v[j] - line.v[i]) * f, line.k[i]]; };
  const [gx, gy] = at(la), dx = gx - c.x, dy = gy - c.y, dist = Math.hypot(dx, dy);
  const dir = c.psi + Math.atan2(c.w, Math.max(c.u, 1)); let e = Math.atan2(dy, dx) - dir; e = Math.atan2(Math.sin(e), Math.cos(e));
  const kap = 2 * Math.sin(e) / dist, ayw = clamp(kap * V * V, -G.aLat, G.aLat);
  const d = Math.atan(G.wheelbase * kap) + AP.us * ayw / G.aLat - AP.damp * (c.r - V * kap), steer = steerFor(d, Math.max(V, c.vs || 0));
  const vt = at(AP.look * V + .3)[2], dv = vt - V, room = clamp((G.aCoast * G.aLat - Math.abs(c.ay)) / (G.gg * G.aBrake), AP.min, 1);   // en appui il reste peu de frein
  return { steer, thr: clamp(AP.thr + dv * 3, 0, 1), brk: dv < -.25 ? Math.min(clamp((-dv - .15) * 1.6, 0, 1), room) * G.brakeRef / G.brakeForce : 0 };   // il freine juste sous le blocage
}
export const AP = { us: .15, damp: .1, look: .16, thr: .85, min: .08 };
