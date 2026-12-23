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
  h: .23, track: 1.12, iz: 66,
  // pneus durs de location sur enrobé sec : l'avant, plus étroit, décroche le premier (le kart sous-vire)
  muF: 1.14, muR: 1.30, ls: .35, muSlide: .8,
  ratio: 3.5, rWheel: .14, eff: .9, stall: 2150, idle: 1500, govA: 3710, govB: 4130, lag: .12,
  cda: .39, roll: .2, engineBrake: .42,
  brakeForce: 1650, // frein à fond, sur le seul essieu arrière (N) : de quoi bloquer les roues, comme sur le vrai kart
  brakeLock: .77,   // part de la pédale où l'essieu commence à se bloquer, en ligne droite sur le sec : le meilleur freinage est juste en dessous
  brakeRef: 1180,   // force de freinage du pilote automatique et du tour de référence (N), sous le blocage
  steerLag: .8,     // retard (s) de la démultiplication de la direction quand le kart ralentit
  axle: 12, jack: 1500, rollR: .7, // essieu rigide : la roue arrière intérieure doit se délester pour que le kart tourne
  // valeurs équivalentes, mesurées sur le modèle complet, pour calculer la trajectoire idéale
  aLat: 10.7, aBrake: 5.1, scrub: 1
};
const G = KART, clamp = (x, a, b) => x < a ? a : x > b ? b : x, GRAV = 9.81;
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
// Courbes des pneus (force latérale / force maximale selon l'angle de dérive) : pic vers 8,5° à l'avant, 9,5° à l'arrière.
// Passé le pic, la gomme dure glisse et accroche moins : -7 % à 20° de dérive, -12 % à 30°, -17 % à 45°.
// Trop braquer ou partir en travers se paie donc en adhérence et en vitesse, comme en vrai.
const curve = (B, E) => a => { const x = B * Math.abs(a), f = Math.sin(1.5 * Math.atan(x - E * (x - Math.atan(x)))); return a < 0 ? -f : f; };
const tyreF = curve(13.93, .36), tyreR = curve(13.87, .49), PEAK = .15;
// Ce que coûte un virage : les pneus travaillent en dérive, la résultante freine le kart (jusqu'à ~1,4 m/s² à la limite)
export const scrubAcc = (ay, A = G.aLat) => { const x = Math.min(.995, Math.abs(ay) / A); return G.scrub * Math.abs(ay) * Math.tan(Math.asin(x) / 1.33) / 15.7; };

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
    const dec = G.aBrake * .93 * load(j, u) * Math.sqrt(Math.max(0, 1 - (ay / Aj) ** 2)) + dragAcc(u) + scrubAcc(ay, Aj) + engineBrakeAcc(u) * .8 + GRAV * T.sl[i];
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
// Modèle à deux essieux : dérive des pneus avant et arrière, transfert de charge au freinage et à l'accélération,
// moteur, frein moteur et frein qui ne passent que par l'essieu arrière, pente et relief.
// Le frein peut bloquer l'essieu arrière (au-delà de KART.brakeLock de pédale en ligne droite, plus tôt en appui) : le kart freine
// alors moins fort et l'arrière ne guide plus. Freiner en appui prend sur l'adhérence latérale de l'arrière : le kart pivote, puis part
// en tête-à-queue. Trop braquer fait dépasser leur pic aux pneus avant : le kart élargit et se freine.
export const newKart = () => ({ x: 0, y: 0, psi: 0, u: 0, w: 0, r: 0, steer: 0, eng: 0, ax: 0, ay: 0, slide: 0, over: 0, wheel: 0, lift: 0, lock: 0, squeal: 0, vs: 0, rpm: 1500 });
// Du volant à l'angle des roues, selon la vitesse. Autour du centre la direction reste douce et précise : la plage utile va jusqu'à
// l'angle qui donne l'appui maximal. La fin de course braque au-delà de ce que les pneus avant peuvent tenir (0,22 rad de trop à fond) :
// ils dépassent leur pic, le kart tire tout droit et se freine, comme quand on met trop de volant sur un vrai kart.
const steerBase = V => Math.atan(G.wheelbase * 1.15 * G.aLat / Math.max(V * V, 1)), steerLin = V => Math.min(.5, steerBase(V) + .1);
export const steerMax = V => Math.min(.5, steerBase(V) + .22);
export const wheelAngle = (s, V) => { const a = steerLin(V); return a * s + (steerMax(V) - a) * s * s * s; };
// l'inverse : le volant qui donne un angle de roues voulu (pilote automatique)
export const steerFor = (d, V) => { const a = steerLin(V), b = steerMax(V) - a; if (Math.abs(d) >= a + b) return Math.sign(d); let s = d / (a + b); for (let q = 0; q < 4; q++) s -= (a * s + b * s * s * s - d) / (a + 3 * b * s * s); return s; };
export function stepKart(c, inp, dt, surf) {
  const g = GRAV, m = G.mass, L = G.wheelbase, V = Math.hypot(c.u, c.w);
  c.steer += clamp(inp.steer - c.steer, -8 * dt, 8 * dt);
  // La démultiplication suit la vitesse, mais avec du retard quand on ralentit : pendant un freinage, volant tenu, les roues gardent
  // presque leur angle, comme avec un vrai volant, et le virage se desserre de lui-même à mesure que le kart ralentit.
  c.vs = V >= c.vs ? V : c.vs + (V - c.vs) * Math.min(1, dt / G.steerLag);
  const d = wheelAngle(c.steer, c.vs), cd = Math.cos(d), sd = Math.sin(d); c.wheel = d;
  const brk = inp.brk, thr = brk > .05 ? 0 : inp.thr; // sécurité gaz/frein du SR4 : freiner coupe les gaz
  c.eng += (thr - c.eng) * Math.min(1, dt / (thr > c.eng ? G.lag : G.lag * .6)); // le moteur met un instant à répondre
  // pente (le poids tire le kart vers le bas) et relief (on s'allège sur une bosse, on s'écrase dans un creux)
  const C = Math.cos(c.psi), S = Math.sin(c.psi), hx = surf.tx * C + surf.ty * S, hy = -surf.tx * S + surf.ty * C;
  const gl = -g * surf.slope * hx, gt = -g * surf.slope * hy, nf = clamp(1 + V * V * surf.kv * hx * hx / g, .45, 1.6);
  const mu = surf.grip, tr = clamp(c.ax, -9, 4) * G.h / L, Fzf0 = m * g * G.b / L, Fzr0 = m * g * G.a / L;
  const Fzf = Math.max(0, Fzf0 - m * tr) * nf, Fzr = Math.max(0, Fzr0 + m * tr) * nf;
  // avant : un pneu plus chargé adhère un peu moins bien en proportion
  const vyf = c.w + G.a * c.r, vxw = c.u * cd + vyf * sd, vyw = -c.u * sd + vyf * cd, af = Math.atan2(vyw, Math.abs(vxw) + 1.5);
  const Ff = -mu * G.muF * (1 - G.ls * (Fzf / Fzf0 - 1)) * Fzf * tyreF(af);
  // arrière
  const vyr = c.w - G.b * c.r, ar = Math.atan2(vyr, Math.abs(c.u) + 1.5), lim = Math.max(1, mu * G.muR * (1 - G.ls * (Fzr / Fzr0 - 1)) * Fzr), dir = Math.tanh(c.u * 4);
  const want = c.eng * engineAcc(c.u) * m - (brk * G.brakeForce + (1 - c.eng) * engineBrakeAcc(c.u) * m) * dir;
  // Le frein demande plus que ce que les pneus arrière peuvent donner : l'essieu se bloque (en moins d'un dixième de seconde)
  // et ne se débloque qu'en relâchant nettement, car un pneu qui glisse accroche moins qu'un pneu qui roule.
  const kr = Math.abs(want) / lim;
  c.lock = clamp(c.lock + (brk > .05 && kr > (c.lock > .5 ? G.muSlide : 1) ? 16 : -9) * dt, 0, 1);
  // pneus qui roulent : freiner ou accélérer prend sur l'adhérence latérale (cercle d'adhérence)
  const k1 = Math.min(1, kr), FxRoll = clamp(want, -lim, lim), FyRoll = -lim * tyreR(ar) * Math.sqrt(1 - .76 * k1 * k1);
  // pneus bloqués : ils ne guident plus rien, la force s'oppose simplement au glissement
  const vs = Math.hypot(c.u, vyr) + .3, FxLock = -lim * G.muSlide * c.u / vs, FyLock = -lim * G.muSlide * vyr / vs, s = c.lock;
  const Fx = FxRoll + (FxLock - FxRoll) * s, Fyr = FyRoll + (FyLock - FyRoll) * s;
  // essieu rigide : les deux roues tournent à la même vitesse, la roue intérieure frotte tant qu'elle porte du poids
  const Fin = Math.max(0, Fzr / 2 - G.rollR * m * Math.abs(c.ay) * G.h / G.track - G.jack * Math.abs(d));
  const Mx = -G.track * Fin * clamp(G.axle * c.r * G.track / (2 * Math.max(Math.abs(c.u), 1.5)), -1, 1) * mu * G.muR * (1 - s);
  c.lift = Fzr > 1 ? 1 - Fin / (Fzr / 2) : 1;
  const dr = (G.cda * V / m + surf.drag / (V + .5) + (surf.mud || 0)), rollx = G.roll * Math.tanh(c.u * 3);
  const ax = (Fx - Ff * sd) / m - dr * c.u - rollx, ay = (Ff * cd + Fyr) / m - dr * c.w;
  c.u += (ax + gl + c.r * c.w) * dt; c.w += (ay + gt - c.r * c.u) * dt; c.r += (G.a * Ff * cd - G.b * Fyr + Mx) / G.iz * dt;
  if (V < .25 && thr < .05 && Math.abs(gl) < .3) { c.u *= .9; c.w *= .9; c.r *= .9; }
  c.psi += c.r * dt;
  c.x += (c.u * C - c.w * S) * dt; c.y += (c.u * S + c.w * C) * dt;
  const f = Math.min(1, dt * 14); c.ax += (ax - c.ax) * f; c.ay += (ay - c.ay) * f;
  c.slide = Math.max(0, Math.abs(ar) / PEAK - 1) + s * .8; c.over = Math.max(0, Math.abs(af) / PEAK - 1);
  c.squeal = Math.max(s, clamp((Math.max(Math.abs(af), Math.abs(ar)) / PEAK - .7) / .9, 0, 1));   // les pneus se font entendre dès l'approche de la limite
  c.rpm = Math.max(rpmAt(c.u * (1 - c.lock)), G.idle + (G.stall - G.idle) * c.eng);   // roues bloquées : l'embrayage décolle, le moteur retombe au ralenti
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
  return { grip: 1 - .46 * g, drag: 2.6 * g, mud, out, slope: lerpAt(T, T.sl, loc.i, loc.f), kv: T.kv[loc.i], tx: T.tx[loc.i], ty: T.ty[loc.i] };
}
export const FLAT = { grip: 1, drag: 0, out: -1, slope: 0, kv: 0, tx: 1, ty: 0 };
// Pilote automatique : suit la ligne idéale (démo et tour de référence)
export function autopilot(T, line, c, loc) {
  const N = T.N, V = Math.hypot(c.u, c.w), la = 2.2 + .22 * V, at = d => { const q = (loc.s + d) / T.ds, i = Math.floor(q) % N, f = q - Math.floor(q), j = (i + 1) % N; return [line.X[i] + (line.X[j] - line.X[i]) * f, line.Y[i] + (line.Y[j] - line.Y[i]) * f, line.v[i] + (line.v[j] - line.v[i]) * f, line.k[i]]; };
  const [gx, gy] = at(la), dx = gx - c.x, dy = gy - c.y, dist = Math.hypot(dx, dy);
  const dir = c.psi + Math.atan2(c.w, Math.max(c.u, 1)); let e = Math.atan2(dy, dx) - dir; e = Math.atan2(Math.sin(e), Math.cos(e));
  const kap = 2 * Math.sin(e) / dist, ayw = clamp(kap * V * V, -G.aLat, G.aLat);
  const d = Math.atan(G.wheelbase * kap) + AP.us * ayw / G.aLat - AP.damp * (c.r - V * kap), steer = steerFor(d, Math.max(V, c.vs || 0));
  const vt = at(AP.look * V + .3)[2], dv = vt - V, room = Math.sqrt(Math.max(0, 1 - (c.ay / (G.aLat * 1.05)) ** 2));
  return { steer, thr: clamp(.55 + dv * 3, 0, 1), brk: dv < -.25 ? Math.min(clamp((-dv - .15) * 1.6, 0, 1), .2 + .8 * room) * G.brakeRef / G.brakeForce : 0 };   // il freine juste sous le blocage
}
export const AP = { us: .07, damp: .15, look: .16 };
