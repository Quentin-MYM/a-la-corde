import * as P from './physics.js';
import * as C from './coach.js';
import { TRACKS } from './tracks.js';
import { ONLINE } from './config.js';
import { THREE, buildWorld, buildKart, buildLine, buildSkids } from './world.js';
import { DECOR, applyDecor } from './decor.js';
import * as I from './irl.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => x < a ? a : x > b ? b : x, DT = 1 / 240;
const COL = [[.13, .86, .32], [1, .58, .04], [1, .13, .1]], GREY = [.55, .56, .6];
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('corde.' + k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('corde.' + k, JSON.stringify(v)); } catch { } } };
const cfg = Object.assign({ track: 0, rev: 0, mode: 'learn', view: 'helmet', ghost: 'ideal', sens: 1, sound: 1, tilt: 0, auto: 0 }, store.get('cfg', {})); if (!cfg.v2) { cfg.v2 = 1; cfg.view = 'helmet'; } if (!TRACKS[cfg.track]) cfg.track = 0; // la vue de base est la vue casque (appliquée une fois aux appareils déjà réglés)
cfg.rev = 0; // un seul sens : le sens normal de la piste, départ vers la gauche
const save = () => store.set('cfg', cfg);
const fmt = t => { if (!t && t !== 0) return '–'; const m = Math.floor(t / 60), s = t - m * 60; return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(2).replace('.', ','); };
const sgn = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2).replace('.', ',');

// ---------- Écran : toujours en paysage, même si l'iPhone est verrouillé en portrait ----------
const app = $('app'), touchDev = matchMedia('(pointer:coarse)').matches; let rot = false, VW = 1, VH = 1;
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, .1, 900);
scene.background = new THREE.Color(0xa9cbe6); scene.fog = new THREE.Fog(0xb9d3e6, 150, 640);
{ // reflets doux sur les plastiques et le métal du kart : un ciel simplifié comme environnement
  const es = new THREE.Scene(), c = document.createElement('canvas'); c.width = 4; c.height = 64; const q = c.getContext('2d'), gr = q.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#9fc4ee'); gr.addColorStop(.48, '#eef3f8'); gr.addColorStop(.52, '#8a8f84'); gr.addColorStop(1, '#4d5246'); q.fillStyle = gr; q.fillRect(0, 0, 4, 64);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ map: tx, side: THREE.BackSide }))); const sunB = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); sunB.position.set(3, 6.4, 7); es.add(sunB);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, .03).texture; scene.environmentIntensity = 1; pm.dispose(); }
const hemi = new THREE.HemisphereLight(0xdcecff, 0x7a8250, 2.1); scene.add(hemi); const sun = new THREE.DirectionalLight(0xfff0d0, 2.2); sun.position.set(35, 71, 77); scene.add(sun);
// dehors : ciel bleu et soleil ; sous une halle : lumière blanche qui tombe du toit, sans soleil franc
const lightFor = indoor => { hemi.color.set(indoor ? 0xf4f3ec : 0xdcecff); hemi.groundColor.set(indoor ? 0x4c4a46 : 0x7a8250); hemi.intensity = indoor ? 2.5 : 2.1; sun.color.set(indoor ? 0xffffff : 0xfff0d0); sun.intensity = indoor ? .9 : 2.2; sun.position.set(...(indoor ? [8, 80, 12] : [35, 71, 77])); };
const wantRot = () => touchDev && innerHeight > innerWidth && state !== 'gate' && state !== 'login' && state !== 'irlrec';
function fit() {
  const w = innerWidth, h = innerHeight; rot = wantRot(); app.classList.toggle('rot', rot);
  VW = rot ? h : w; VH = rot ? w : h; app.style.width = VW + 'px'; app.style.height = VH + 'px';
  app.classList.toggle('low', VH < 350); app.classList.toggle('tight', VH < 410);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(VW, VH, false); cam.aspect = VW / VH; cam.updateProjectionMatrix(); if (state === 'debrief') drawDebrief();
}
const local = t => rot ? [t.clientY, innerWidth - t.clientX] : [t.clientX, t.clientY];

// ---------- Circuit ----------
let T, L, corners, ref, secs = [], secOf, tgt, exs = [], mine = [], world, lineMesh, best, state = 'gate', demo = false, players = [], me = null, acct = null;
const kart = buildKart(), ghost = buildKart(0x2f7bff); const skids = buildSkids(), lastR = [new THREE.Vector3(), new THREE.Vector3()]; scene.add(kart, ghost, skids); ghost.visible = false;
const bestKey = p => `best.${p.id}.${cfg.track}.${cfg.rev}`;
// les records appartiennent au compte, pas au personnage
const bestOf = p => { const b = store.get(bestKey(p), null); return b && b.t && b.t.length === T.N ? b : null; };
function free(o) { o.traverse(m => { m.geometry?.dispose(); const a = m.material; if (a) { a.map?.dispose(); a.dispose(); } }); scene.remove(o); }
function loadTrack() {
  if (world) { free(world.root); free(lineMesh); }
  const D = TRACKS[cfg.track], off = D.off[cfg.rev], decor = cfg.rev ? null : DECOR[D.name]; T = applyDecor(P.buildTrack(D.raw, !!cfg.rev), decor); L = P.profile(T, off); L.off = off;
  corners = C.findCorners(T, L); ref = C.referenceLap(T, L); secs = C.findSections(T, corners, ref); secOf = new Int8Array(T.N); secs.forEach(s => secOf.fill(s.k, s.a, s.b)); world = buildWorld(T, L, corners, decor || (D.raw.margin != null ? { indoor: {}, dark: .6 } : {})); lightFor(world.indoor); document.body.classList.toggle('indoor', world.indoor); world.setAds(pubs); scene.fog.color.set(world.horizon); scene.background.set(world.horizon); lineMesh = buildLine(T, L); scene.add(world.root, lineMesh);
  best = acct ? bestOf(acct) : null; loadHist(); remoteSecRead(store.get(`remoteSec.${cfg.track}.${cfg.rev}`, null)); loadSecs(); zoomC = null;
  mapPath = null; spawn(); menuTexts();
}

// ---------- Partie ----------
let car, hint, rec, lapT, lapOn, valid, lapNo, laps = [], offT, lastDebrief = null, lastRec = null, dem = { steer: 0, thr: 0, brk: 0 }, acts = [], lineHit = 0, lineTot = 0, loc, surf, stuck = 0;
const START = 34;
function spawn(at) {
  const i = at ?? T.N - START; car = C.placeKart(T, L, i, at == null ? Math.min(L.v[i], 9) : 3); hint = i; loc = P.locate(T, car.x, car.y, hint); surf = P.surfaceAt(T, loc); lapOn = false; lapT = 0; rec = C.newRec(T.N); valid = true; offT = 0; stuck = 0; lineHit = lineTot = 0; curSec = 0; camYaw = car.psi; dem.steer = dem.thr = dem.brk = 0;
}
function start(isDemo) {
  demo = isDemo; laps = []; lapNo = 0; lastDebrief = null; spawn(); state = 'run'; ui(); initAudio(); tiltGo(); toast(isDemo ? 'Démo : observe où et quand il freine' : 'Tour de lancement : le chrono part sur la ligne', 3200);
}
const inp = { steer: 0, thr: 0, brk: 0 }, keys = {};
function tick() {
  let want;
  if (demo || state === 'menu') want = P.autopilot(T, L, car, loc);
  else {
    const ks = (keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0);
    want = { steer: ks || (+cfg.tilt ? tiltSteer : inp.steer), thr: keys.ArrowUp || keys.KeyW ? 1 : inp.thr, brk: keys.ArrowDown || keys.KeyS || keys.Space ? 1 : inp.brk };
    if (+cfg.auto) want.thr = want.brk > .05 ? 0 : 1; // gaz automatique : à fond tant qu'on ne freine pas
  }
  const r = (a, b, up, dn) => a + clamp(b - a, -dn * DT, up * DT);
  dem.steer = keys.ArrowLeft || keys.ArrowRight || keys.KeyA || keys.KeyD ? r(dem.steer, want.steer, 3.2, 3.2) : want.steer; dem.thr = r(dem.thr, want.thr, 7, 12); dem.brk = r(dem.brk, want.brk, 6, 12);
  P.stepKart(car, dem, DT, surf);
  loc = P.locate(T, car.x, car.y, hint); const hit = P.collide(T, car, loc); if (hit > 1.2) thump(hit);
  surf = P.surfaceAt(T, loc); if (lapOn) lapT += DT;
  if (state === 'run' && !demo) { let e = car.psi - Math.atan2(T.ty[loc.i], T.tx[loc.i]); if (Math.cos(e) < -.2 && Math.hypot(car.u, car.w) < 2.5) { if (++stuck === 200) toast('Tête-à-queue : touche la flèche ronde pour repartir', 3500); } else stuck = 0; }
  // un tour compte toujours, même en coupant ou en sortant de la piste
  if (loc.i !== hint) {
    const fwd = (loc.i - hint + T.N) % T.N < T.N / 2, V = Math.hypot(car.u, car.w);
    if (fwd) {
      if (hint > T.N * .8 && loc.i < T.N * .2) lapDone();
      if (lapOn) { C.sample(rec, hint, loc.i, T.N, { t: lapT, v: V, n: loc.n, thr: dem.thr, brk: dem.brk, st: dem.steer }); lineTot++; if (Math.abs(loc.n - L.off[loc.i]) < .75) lineHit++; const k = secOf[loc.i]; if (k !== curSec) { if (k === curSec + 1) secDone(curSec, rec.t[secs[curSec].b]); curSec = k; } }
    }
    hint = loc.i;
  }
}
function lapDone() {
  // instant exact du passage sur la ligne
  const over = clamp(loc.s / Math.max(2, car.u), 0, DT);
  if (lapOn && rec.full >= T.N - 4) {
    rec.time = lapT - over; if (state === 'run' && !demo) {
      secDone(secs.length - 1, rec.time);
      const time = rec.time, pr = valid && (!best || time < best.time), tb = trackBest(), tr = pr && (!tb || time < tb.time), d = C.debrief(T, L, corners, rec, tgt, secs), w = worst(rec, d); let ns = false;
      if (time < ref.time * 2.5) { hist.push(rec); if (hist.length > 20) hist.shift(); saveHist(); ns = keepSecs(rec); if (ns) { saveSecs(); retarget(); } } lastRec = rec; lastDebrief = { d, time, valid, pr, tr, line: Math.round(100 * lineHit / Math.max(1, lineTot)), n: ++lapNo }; laps.push({ time, valid });
      if (pr) { best = rec; const q = a => Array.from(a, v => +v.toFixed(3)); store.set(bestKey(acct), { time, t: q(rec.t), v: q(rec.v), n: q(rec.n), thr: q(rec.thr), brk: q(rec.brk), st: q(rec.st) }); }
      if (pr || ns) sync(); lapCard(lastDebrief, w);
    }
  }
  lapOn = true; lapT = over; rec = C.newRec(T.N); valid = true; lineHit = lineTot = 0; curSec = 0;
}
// ---------- Historique des tours (pour le coach) : les 20 derniers, par compte, piste et sens ----------
let hist = [], span = 5, zoomC = null;
const HV = 2, SC = [200, 100, 100, 100, 100, 100], histKey = () => `laps.${acct.id}.${cfg.track}.${cfg.rev}`, fields = r => [r.t, r.v, r.n, r.thr, r.brk, r.st];
function pack(r) { const N = T.N, a = new Int16Array(N * 6); fields(r).forEach((f, k) => { for (let i = 0; i < N; i++) a[k * N + i] = Math.round(clamp(f[i] * SC[k], -32000, 32000)); }); const u = new Uint8Array(a.buffer); let o = ''; for (let i = 0; i < u.length; i += 4096) o += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(o); }
function unpack(d, time) { const N = T.N, u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); if (u.length !== N * 12) return null; const a = new Int16Array(u.buffer), r = C.newRec(N); fields(r).forEach((f, k) => { for (let i = 0; i < N; i++) f[i] = a[k * N + i] / SC[k]; }); r.time = time; r.full = N; r.pk = d; return r; }
function loadHist() { hist = []; if (!acct) return; const h = store.get(histKey(), null); if (h && h.v === HV) for (const l of h.laps) { try { const r = unpack(l.d, l.time); if (r) hist.push(r); } catch { } } }
function saveHist() { store.set(histKey(), { v: HV, laps: hist.slice(-20).map(r => ({ time: +r.time.toFixed(3), d: r.pk ||= pack(r) })) }); }
// ---------- Sections chronométrées : le meilleur passage de chaque compte, section par section ----------
const SLF = ['t', 'v', 'n', 'thr', 'brk', 'st'], secMem = new Map(), secKey = id => `sec.${id}.${cfg.track}.${cfg.rev}`, secSig = () => secs.map(s => s.a).join('-') + ':' + T.N;
function packSl(o) { const n = o.t.length, a = new Int16Array(n * 6); SLF.forEach((f, k) => { for (let i = 0; i < n; i++) a[k * n + i] = Math.round(clamp(o[f][i] * SC[k], -32000, 32000)); }); const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(s); }
function unpackSl(d, n, time) { try { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); if (u.length !== n * 12) return null; const a = new Int16Array(u.buffer), o = { time, d }; SLF.forEach((f, k) => { const x = o[f] = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = a[k * n + i] / SC[k]; }); return o; } catch { return null; } }
// les meilleures sections d'un compte de cet appareil
function secsOf(id) { if (secMem.has(id)) return secMem.get(id); const h = store.get(secKey(id), null), ok = h && h.sig === secSig(), o = secs.map((s, k) => { const e = ok && h.s[k]; return e ? unpackSl(e.d, s.b - s.a, e.time) : null; }); secMem.set(id, o); return o; }
function saveSecs() { store.set(secKey(acct.id), { v: 1, sig: secSig(), s: mine.map(e => e && { time: +e.time.toFixed(3), d: e.d ||= packSl(e) }) }); }
// un tour bouclé améliore-t-il certaines de mes sections ?
function keepSecs(r) { let ch = false; secs.forEach((s, k) => { const t = C.secTime(r, s, T.N); if (t > .5 && (!mine[k] || t < mine[k].time - .0005)) { mine[k] = C.slice(r, s, T.N); ch = true; } }); return ch; }
function loadSecs() { secMem.clear(); mine = acct ? secsOf(acct.id) : secs.map(() => null); if (acct) { let ch = false; for (const r of hist) ch = keepSecs(r) || ch; if (best) ch = keepSecs(best) || ch; if (ch) saveSecs(); } retarget(); }
// le plus rapide de chaque section parmi tous les comptes connus, puis le tour cible qui en découle
let remoteSec = [], remoteSecT = {};
function remoteSecRead(rows) { remoteSec = []; remoteSecT = {}; if (!Array.isArray(rows)) return; const sig = secSig(); for (const q of rows) { const s = secs[q.sec]; if (q.sig !== sig || !s) continue; (remoteSecT[q.player] ||= [])[q.sec] = +q.time_s; const sl = q.data && unpackSl(q.data, s.b - s.a, +q.time_s); if (sl && (!remoteSec[q.sec] || sl.time < remoteSec[q.sec].sl.time)) remoteSec[q.sec] = { sl, p: { id: q.player, name: cap(q.player) } }; } }
function retarget() {
  const who = people(); exs = secs.map((s, k) => { let o = null; const see = (e, p) => { if (e && (!o || e.time < o.time - .0005)) o = { time: e.time, sl: e, name: p.name, id: p.id, me: p.id === acct?.id }; }; for (const p of who) see((p.id === acct?.id ? mine : secsOf(p.id))[k], p); if (remoteSec[k]) see(remoteSec[k].sl, who.find(p => p.id === remoteSec[k].p.id) || remoteSec[k].p); return o; });
  tgt = C.target(T, secs, ref, exs);
}
// la section la plus coûteuse d'un tour, et dans celle-ci le virage qui coûte le plus
const worst = (r, d) => { let o = null; secs.forEach((s, k) => { const lost = C.secTime(r, s, T.N) - tgt.sec[k]; if (!o || lost > o.lost) o = { s, lost }; }); return { ...o, c: d.filter(x => o.s.cs.includes(x.c)).sort((a, b) => b.lost - a.lost)[0] }; };
// à chaque fin de section, son temps s'affiche sous le chrono : violet = record de tous les joueurs, vert = record personnel, sinon l'écart à ton meilleur passage
let curSec = 0, chipT = 0;
function secDone(k, tEnd) {
  const s = secs[k]; if (state !== 'run' || demo || !s) return; const t = tEnd - (s.a ? rec.t[s.a] : 0), my = mine[k], ex = exs[k], e = $('sec'); if (!(t > .5)) return;
  e.textContent = `S${k + 1}  ${fmt(t)}  ${sgn(t - (my ? my.time : tgt.sec[k]))}`; e.className = !ex || t < ex.time ? 'on rec' : my && t < my.time ? 'on pb' : 'on'; clearTimeout(chipT); chipT = setTimeout(() => { e.className = ''; }, 3400);
}
function medal(t) { const d = t - ref.time; return d < .8 ? 'Or' : d < 2 ? 'Argent' : d < 4 ? 'Bronze' : ''; }

// ---------- Affichage ----------
let camYaw = 0, orbit = 0; const camP = new THREE.Vector3(), look = new THREE.Vector3();
const zAt = (i, f) => P.lerpAt(T, T.z, i, f);
function camera(dt) {
  const z = zAt(loc.i, loc.f), v = Math.hypot(car.u, car.w);
  if (state === 'menu') { orbit += dt * .05; cam.fov = 46; cam.updateProjectionMatrix(); const k = world.indoor ? 1.36 : 1, cx = world.indoor ? -7 : 0, a = -1.2 + Math.sin(orbit) * .35, d = 128 * k; cam.position.set(Math.cos(a) * d * .55 - 2 + cx, 92 * k, -Math.sin(a) * d * .8); cam.up.set(0, 1, 0); cam.setViewOffset(VW, VH, -VW * .2, 0, VW, VH); cam.lookAt(cx, 0, 2); return; }   // la halle est plus large que Lohéac : on recule
  cam.clearViewOffset();
  if (window.__free) { const f = window.__free; cam.fov = f[6] || 40; cam.up.set(0, 1, 0); cam.position.set(f[0], f[2], -f[1]); cam.lookAt(f[3], f[5], -f[4]); cam.updateProjectionMatrix(); return; }   // mise au point : caméra libre
  if (window.__cam) { const [dx, dy, dz] = window.__cam; cam.fov = 40; cam.up.set(0, 1, 0); { const c = Math.cos(car.psi), s = Math.sin(car.psi); cam.position.set(car.x + c * dx - s * dz, z + dy, -(car.y + s * dx + c * dz)); } cam.lookAt(car.x, z + .35, -car.y); cam.updateProjectionMatrix(); return; }
  const slip = Math.atan2(car.w, Math.max(3, car.u)); let e = car.psi + slip * .6 + car.r * .09 - camYaw; e = Math.atan2(Math.sin(e), Math.cos(e)); camYaw += e * Math.min(1, dt * 7.5);
  if (cfg.view === 'top') { cam.fov = 50; cam.up.set(Math.cos(camYaw), 0, -Math.sin(camYaw)); cam.position.set(car.x + Math.cos(camYaw) * 6, z + 30, -(car.y + Math.sin(camYaw) * 6)); cam.lookAt(cam.position.x, 0, cam.position.z); }
  else if (cfg.view === 'helmet') { cam.up.set(0, 1, 0); cam.fov = window.__fov || 70; const c = Math.cos(car.psi), s = Math.sin(car.psi), a = car.psi + clamp(car.r * .22, -.4, .4); cam.position.set(car.x - c * .26, z + 1.02, -(car.y - s * .26)); cam.lookAt(cam.position.x + Math.cos(a) * 10, z - (window.__look ?? 1) + zLook(10) * .5, cam.position.z - Math.sin(a) * 10); }
  else { cam.up.set(0, 1, 0); cam.fov = 58 + v * .35; const c = Math.cos(camYaw), s = Math.sin(camYaw), zb = zAt((loc.i - 4 + T.N) % T.N, 0); camP.set(car.x - c * 3.4, Math.max(z, zb * .6 + z * .4) + 2.15, -(car.y - s * 3.7)); cam.position.copy(camP); look.set(car.x + c * 6.5, z + .15 + zLook(8) * .5, -(car.y + s * 6.5)); cam.lookAt(look); }
  cam.updateProjectionMatrix();
}
const zLook = d => T.z[(loc.i + d) % T.N] - T.z[loc.i];
const AHEAD = 85;
function paint() {
  const show = demo || state === 'menu' ? 'learn' : cfg.mode; lineMesh.visible = show !== 'race'; world.marks.visible = show !== 'race'; if (show === 'race' && !demo) { C.actions(T, L, loc.i, Math.max(3, Math.hypot(car.u, car.w)), 6, acts); return; }
  const v = Math.max(3, Math.hypot(car.u, car.w)), n = state === 'menu' ? T.N : AHEAD; C.actions(T, L, loc.i, v, n, acts);
  for (let q = 0; q < T.N; q++) {
    const i = (loc.i + q) % T.N; let c = GREY, a = 0;
    if (q < n) { c = COL[acts[q]]; a = state === 'menu' ? 1 : .92 * clamp((AHEAD - q) / 25, 0, 1); if (show === 'brake' && acts[q] === C.GO) a = 0; }
    else if (q > T.N - 6) a = 0;
    lineMesh.paint(i, c, a);
  }
  lineMesh.flush();
}
function ghostPose(t) {
  const g = demo ? null : cfg.ghost === 'ideal' ? ref : cfg.ghost === 'best' ? best : null; ghost.visible = !!g && state !== 'menu' && lapOn && t < g.time - .05; if (!ghost.visible) return;
  let a = 0, b = T.N - 1; while (b - a > 1) { const m = (a + b) >> 1; g.t[m] <= t ? a = m : b = m; }
  const f = clamp((t - g.t[a]) / Math.max(1e-4, g.t[b] - g.t[a]), 0, 1), at = i => [T.x[i] + T.nx[i] * g.n[i], T.y[i] + T.ny[i] * g.n[i]], p = at(a), q = at(b), dist = Math.hypot(q[0] - car.x, q[1] - car.y);
  if (dist < 4) { ghost.visible = false; return; }
  ghost.pose({ x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, psi: Math.atan2(q[1] - p[1], q[0] - p[0]), wheel: 0, u: g.v[a] }, zAt(a, 0), 0, 1 / 60);
}
let mapPath = null;
function mapXY(w, h, pad) { const x0 = Math.min(...T.x), x1 = Math.max(...T.x), y0 = Math.min(...T.y), y1 = Math.max(...T.y), k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0)), ox = (w - k * (x1 - x0)) / 2, oy = (h - k * (y1 - y0)) / 2; const f = (x, y) => [ox + (x - x0) * k, oy + (y1 - y) * k]; f.k = k; return f; }
function canvas(el) { const r = Math.min(devicePixelRatio || 1, 3), w = el.clientWidth, h = el.clientHeight; if (el.width !== Math.round(w * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); } const g = el.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
function minimap() {
  const el = $('map'), [g, w, h] = canvas(el); if (!w) return; if (!mapPath || mapPath.w !== w) { const f = mapXY(w, h, 6), p = new Path2D(); for (let i = 0; i < T.N; i += 2) { const q = f(T.x[i], T.y[i]); i ? p.lineTo(...q) : p.moveTo(...q); } p.closePath(); mapPath = { w, f, p }; }
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,21,26,.6)'; g.lineWidth = 6; g.stroke(mapPath.p); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(mapPath.p);
  const dot = (x, y, c) => { const q = mapPath.f(x, y); g.fillStyle = c; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); };
  if (ghost.visible) dot(ghost.position.x, -ghost.position.z, '#2f7bff'); dot(car.x, car.y, '#d6281f');
}
const txt = (id, s) => { const e = $(id); if (e._t !== s) { e._t = s; e.textContent = s; } };
let hudN = 0;
function hud() {
  const v = Math.hypot(car.u, car.w); txt('spd', String(Math.round(v * 3.6)));
  const a = Math.max(acts[0] || 0, acts[1] || 0, acts[2] || 0), s = $('act'), on = demo || cfg.mode !== 'race'; s.hidden = !on; if (on) { if (s.dataset.a != a) s.dataset.a = a; txt('act', ['Gaz', 'Lève', 'Freine'][a]); }
  $('pg').style.setProperty('--f', dem.brk > .05 ? 0 : dem.thr); $('pb').style.setProperty('--f', dem.brk); $('pl').style.setProperty('--f', dem.brk); if (demo) $('knob').style.transform = `translateX(${-dem.steer * 52}px)`;
  if (++hudN % 4) return; minimap(); txt('time', lapOn ? fmt(lapT) : '0,00');
  const R = cfg.mode === 'race' && best && !demo ? best : ref, d = $('delta'); if (lapOn && lapT > .5 && !demo) { const x = lapT - R.t[loc.i]; txt('delta', sgn(x)); d.className = x <= 0 ? 'good' : 'bad'; } else { txt('delta', demo ? 'Démo' : ' '); d.className = ''; }
  txt('ref', (R === ref ? 'Idéal ' : 'Cible ') + fmt(R.time)); txt('best', best ? 'Toi ' + fmt(best.time) : 'Toi –'); if (!(hudN % 60) || !$('trk')._t) { const tb = trackBest(); txt('trk', tb ? `Piste ${fmt(tb.time)} ${tb.p.name}` : 'Piste –'); }
}
let toastT = 0; function toast(s, ms) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
let cardT = 0; function lapCard(q, w) {
  $('lcTime').textContent = fmt(q.time); $('lcD').textContent = q.valid ? sgn(q.time - ref.time) + ' s sur l\'idéal' : 'Tour non compté'; $('lcM').textContent = q.tr ? 'Record de la piste !' : q.pr ? 'Record personnel' : medal(q.time) && q.valid ? medal(q.time) : ''; $('lcTip').textContent = w && w.lost > .06 ? `${w.s.name}${w.c && w.s.cs.length > 1 ? ', ' + w.c.c.name.toLowerCase() : ''} (${sgn(w.lost)} s) : ${w.c ? w.c.todo : 'garde plus de vitesse.'}` : `Tour parfait ou presque. Bravo ${acct.name} !`;
  $('lap').classList.add('on'); clearTimeout(cardT); cardT = setTimeout(() => $('lap').classList.remove('on'), 6500); beep(q.pr);
}

// ---------- Coach : tes derniers tours, section par section, face au plus rapide de chaque section ----------
function drawDebrief() {
  const X = dbx(), { tgt, mine, exs } = X, all = X.recs.length, n = Math.min(span || all, all), recs = X.recs.slice(-n), li = $('dbList'), N = T.N;
  document.querySelectorAll('#dbRef button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.r === irlRef)));
  document.querySelectorAll('#dbSpan button').forEach(b => { const v = +b.dataset.n; b.setAttribute('aria-pressed', String(v === span)); b.disabled = v > 1 && all < 2; });
  const [g, w, h] = canvas($('dbMap')); $('dbZoom').hidden = zoomC == null; $('dbKey').hidden = zoomC != null || !n; $('dbKeyZ').hidden = zoomC == null;
  if (!n) { $('dbTitle').textContent = 'Coach'; $('dbSub').textContent = 'Boucle un tour complet : le coach chronomètre chaque section, te dit où tu perds du temps et quoi changer.'; li.replaceChildren(); return; }
  const R = C.coach(T, L, corners, secs, recs, tgt, X.o), many = n > 1, refName = k => { const q = tgt.who[k]; return q ? (q.me ? 'toi' : q.name) : 'tour idéal'; };
  $('dbTitle').textContent = X.irl && many ? `Tes ${n} tours` : many ? `${n} derniers tours` : fmt(recs[0].time) + ' s';
  $('dbSub').textContent = (X.irl ? 'Sur le vrai circuit. ' : '') + (many ? `Moyenne ${fmt(R.mean)} s, meilleur ${fmt(R.best)} s. ` : '') + `Tes meilleures sections bout à bout : ${fmt(mine.every(Boolean) ? mine.reduce((s, e) => s + e.time, 0) : R.ideal)} s.` + (!X.irl ? ` Référence, le plus rapide de chaque section : ${fmt(tgt.time)} s.` : irlRef === 'ideal' ? ` Tour idéal du jeu : ${fmt(ref.time)} s.` : '');
  const rank = R.rows.slice().sort((a, b) => b.lost - a.lost), tone = r => { const i = rank.indexOf(r); return r.lost < .06 ? '#12803a' : i === 0 ? '#d6281f' : i < 3 ? '#e07a10' : '#17181c'; };
  // carte : tout le circuit, ou une section en gros plan
  let f = mapXY(w, h, 22);
  const Z = zoomC != null ? R.rows[zoomC] : null, inZ = i => !Z || (i >= Z.s.a && i < Z.s.b);
  if (Z) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let q = Z.s.a; q <= Z.s.b; q++) { const i = q % N; for (const s of [T.wl[i] + 2, -T.wr[i] - 2]) { const x = T.x[i] + T.nx[i] * s, y = T.y[i] + T.ny[i] * s; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    const pad = 26, k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0)), ox = (w - k * (x1 - x0)) / 2, oy = (h - k * (y1 - y0)) / 2; f = (x, y) => [ox + (x - x0) * k, oy + (y1 - y) * k]; f.k = k; }
  g.lineJoin = g.lineCap = 'round';
  const at = (j, n) => f(T.x[j] + T.nx[j] * n, T.y[j] + T.ny[j] * n);
  const path = (n, a, b) => { g.beginPath(); for (let i = a; i <= b; i++) { const j = i % N, p = at(j, n(j)); i === a ? g.moveTo(...p) : g.lineTo(...p); } };
  for (const [c, x] of [['#fff', 1.2], ['#55555d', 0]]) { g.fillStyle = c; for (let i = 0; i < N; i++) { const j = (i + 1) % N, W = x / f.k; g.beginPath(); g.moveTo(...at(i, T.wl[i] + W)); g.lineTo(...at(j, T.wl[j] + W)); g.lineTo(...at(j, -T.wr[j] - W)); g.lineTo(...at(i, -T.wr[i] - W)); g.fill(); } }
  if (!Z) { g.strokeStyle = '#fff'; g.lineWidth = 2; for (const s of secs) { g.beginPath(); g.moveTo(...at(s.a, T.wl[s.a] + 2.5 / f.k)); g.lineTo(...at(s.a, -T.wr[s.a] - 2.5 / f.k)); g.stroke(); } } // limites des sections
  // toutes tes trajectoires, colorées selon ta vitesse par rapport à la référence ; la plus récente au-dessus
  g.lineWidth = Z ? (many ? 2.2 : 3.4) : many ? 1.5 : 3; g.globalAlpha = many ? .8 : 1;
  for (const r of recs) for (let i = 0; i < N; i += 3) { if (!inZ(i)) continue; const d = r.v[i] - tgt.v[i]; g.strokeStyle = d > -.45 ? '#2fdc62' : d > -1.5 ? '#ffa01e' : '#ff3b2f'; path(k => r.n[k], i, Math.min(i + 3, N)); g.stroke(); }
  g.globalAlpha = 1; g.setLineDash(Z ? [5, 6] : [3, 4]); g.lineWidth = Z ? 2.2 : 1.6; g.strokeStyle = '#fff'; if (Z) path(i => tgt.n[i], Z.s.a, Z.s.b - 1); else path(i => tgt.n[i], 0, N); g.stroke(); g.setLineDash([]);
  g.font = '700 13px "Barlow Semi Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (Z) { // repères de chaque virage de la section : où la référence freine (trait blanc), où tu as freiné (points rouges), braquage (bleu), corde (jaune)
    const mark = (i, n, col, r) => { const p = at(i, n); g.fillStyle = col; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); g.strokeStyle = '#17181c'; g.lineWidth = 1.2; g.stroke(); };
    for (const x of Z.cs) { const c = x.c;
      if (x.rb >= 0 && inZ(x.rb)) { const a = at(x.rb, T.wl[x.rb]), b = at(x.rb, -T.wr[x.rb]); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText('frein', Math.max(a[0], b[0]) + 6, a[0] > b[0] ? a[1] : b[1]); g.textAlign = 'center'; }
      recs.forEach((r, q) => { const i = x.brakes[q]; if (i >= 0 && inZ(i)) mark(i, r.n[i], '#ff3b2f', 4.5); });
      mark(c.a, tgt.n[c.a], '#ffd21a', 5.5); if (inZ(c.turn)) mark(c.turn, tgt.n[c.turn], '#1f6fe0', 5.5); }
  } else R.rows.forEach(r => { const c = r.s.cs[0], i = c ? c.a : (r.s.a + r.s.b) >> 1, s = c ? c.dir : 1, W = s > 0 ? T.wl : T.wr, p = at(i, s * (W[i] + 16 / f.k)); g.fillStyle = tone(r); g.beginPath(); g.arc(p[0], p[1], 9.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(r.k + 1, p[0], p[1] + .5); });
  // liste : de la section la plus coûteuse à la moins coûteuse
  const mx = Math.max(.3, ...R.rows.map(x => x.lost)), up = s => s[0].toUpperCase() + s.slice(1);
  li.replaceChildren(...rank.map(x => { const e = document.createElement('li'), h3 = document.createElement('b'), t = document.createElement('span'), b = document.createElement('i'), m = document.createElement('small'), ex = exs[x.k];
    h3.textContent = x.s.name; t.textContent = sgn(x.lost) + ' s'; b.style.setProperty('--w', clamp(x.lost / mx, 0, 1) * 100 + '%'); const ps = x.txt.map(t => { const p = document.createElement('p'); p.textContent = t; return p; });
    m.textContent = `${up(x.s.label)} · ${many ? `moyenne ${fmt(x.avgT)} s, ton meilleur ${fmt(x.time)} s` : fmt(x.time) + ' s'} · référence ${fmt(tgt.sec[x.k])} s (${refName(x.k)})` + (ex && !tgt.who[x.k] ? ` · meilleur joueur : ${ex.me ? 'toi' : ex.name}, ${fmt(ex.time)} s` : '');
    e.className = (x.lost < .06 ? 'ok' : '') + (zoomC === x.k ? ' sel' : ''); e.dataset.c = x.k; e.append(h3, t, b, ...ps, m); return e; }));
}

// ---------- Menus ----------
function ui() {
  if (wantRot() !== rot) fit();
  app.dataset.s = state; app.classList.toggle('demo', demo); for (const [id, s] of [['gate', 'gate'], ['players', 'players'], ['login', 'login'], ['board', 'board'], ['menu', 'menu'], ['debrief', 'debrief'], ['help', 'help'], ['irl', 'irl'], ['irlRec', 'irlrec']]) $(id).hidden = state !== s; $('dbRef').hidden = back !== 'irl'; $('dbSpan').hidden = back === 'irl'; $('dbClose').textContent = back === 'irl' ? 'Retour' : 'Rouler'; $('pause').hidden = state !== 'pause' && state !== 'prefs'; $('hud').hidden = state !== 'run' && state !== 'pause';
  app.classList.toggle('tilt', !!+cfg.tilt); app.classList.toggle('auto', !!+cfg.auto); $('setMsg').textContent = '';
  $('fsHelp').hidden = true; $('lap').classList.remove('on'); if (state !== 'run') { $('toast').classList.remove('on'); inp.steer = inp.thr = inp.brk = 0; touches.clear(); $('knob').style.transform = ''; $('sec').className = ''; for (const id of ['pg', 'pb', 'pl']) $(id).classList.remove('on'); }
  $('toDb').disabled = !hist.length; kart.cockpit(cfg.view === 'helmet' && state !== 'menu'); document.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', String(cfg[b.dataset.k]) === b.dataset.v)); if (state === 'debrief') drawDebrief(); if (state === 'irl') drawIrl(); if (engine) engine.master.gain.setTargetAtTime(state === 'run' && +cfg.sound ? .5 : 0, engine.ctx.currentTime, .05);
}
const PLACE = { 'Lohéac': 'Lohéac, Les Clos d\'Ahaut', 'Roazhon': 'Roazhon, piste couverte' };
function menuTexts() { const nm = TRACKS[cfg.track].name; $('mPlace').textContent = PLACE[nm] || nm; $('mInfo').textContent = `${Math.round(T.L)} m, ${corners.length} virages, ${T.bridge ? 'un pont' : 'à plat sous la halle'}. Tour idéal ${fmt(ref.time)} s.`; $('mBest').textContent = (best ? `Toi : ${fmt(best.time)} s. ` : 'Pas encore de temps. ') + (me && trackBest() ? `Piste : ${fmt(trackBest().time)} s (${trackBest().p.name}).` : ''); }

// ---------- Mot de passe et joueurs ----------
// Noms et photos sont chiffrés : le bon mot de passe est celui qui les déchiffre.
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let pubs = [];
async function unlock(pw) {
  const r = await fetch('players.json'); if (!r.ok) throw new Error('réseau'); const f = await r.json(), S = crypto.subtle, k = await S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(f.s), iterations: f.n }, await S.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let d; try { d = await S.decrypt({ name: 'AES-GCM', iv: bytes(f.i) }, k, bytes(f.d)); } catch { return false; }
  gateKey = k;
  const o = JSON.parse(new TextDecoder().decode(d)); players = o.players || o; pubs = (o.pubs || []).map(b => 'data:image/jpeg;base64,' + b); world.setAds(pubs); for (const p of players) p.src = 'data:image/jpeg;base64,' + p.img; return true;
}
async function enter(pw, auto) {
  const m = $('gMsg'), b = $('gGo'); pw = pw.trim().toLowerCase(); if (!pw) return; b.disabled = true; m.textContent = 'Vérification…';
  try {
    if (await unlock(pw)) { store.set('pass', pw); sync(); $('pw').blur(); m.textContent = ''; scrollTo(0, 0); resume(); if (!auto) intro(); }
    else { m.textContent = auto ? '' : 'Ce n\'est pas le bon mot de passe.'; if (!auto) $('pw').select(); }
  } catch { m.textContent = crypto.subtle ? 'Connexion impossible. Réessaie.' : 'Ouvre le jeu avec une adresse en https.'; }
  b.disabled = false;
}
$('gate').addEventListener('submit', e => { e.preventDefault(); introPrime(); enter($('pw').value); });
// ---------- Vidéo d'introduction : jouée une fois le mot de passe trouvé, chiffrée comme les photos ----------
let gateKey = null, introBuf = null, introEl = null, introEnd = null;
const introFetch = () => introBuf ||= fetch('intro.bin').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
// À appeler pendant le geste (touche Entrer) : le téléphone accepte ensuite de lancer la vidéo avec le son.
function introPrime() { introFetch(); if (introEl) return; const v = introEl = document.createElement('video'); v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.preload = 'auto'; $('intro').prepend(v); try { v.load(); } catch { } }
async function intro() {
  const buf = await introFetch(); if (!buf || !gateKey || introEnd) return;
  let d; try { d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, gateKey, new Uint8Array(buf, 12)); } catch { return; }
  introPrime(); const v = introEl, box = $('intro'), url = URL.createObjectURL(new Blob([d], { type: 'video/mp4' }));
  introEnd = () => { introEnd = null; v.onended = v.onerror = null; v.pause(); v.removeAttribute('src'); try { v.load(); } catch { } URL.revokeObjectURL(url); box.hidden = true; };
  v.onended = v.onerror = () => introEnd?.(); v.muted = false; v.src = url; box.hidden = false; $('introPlay').hidden = true;
  // si le téléphone refuse le lancement automatique avec le son, un bouton de lecture apparaît
  try { await v.play(); } catch { if (introEnd) $('introPlay').hidden = false; }
}
$('intro').addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('#introPlay')) { $('introPlay').hidden = true; introEl.play().catch(() => introEnd?.()); } else introEnd?.(); });
function drawPlayers() {
  $('pList').replaceChildren(...players.map((p, i) => { const b = document.createElement('button'), im = new Image(), n = document.createElement('i'), h = document.createElement('b'), k = document.createElement('span'), t = document.createElement('span'), w = document.createElement('div'); b.dataset.p = i; b.style.setProperty('--c', p.color); im.src = p.src; im.alt = ''; n.textContent = p.num; w.append(im, n); h.textContent = p.name; k.textContent = p.nick; t.className = 'rec'; b.append(w, h, k); b.setAttribute('aria-pressed', String(cfg.player === p.id)); return b; }));
}
// ---------- Comptes : un prénom et un petit mot de passe, puis n'importe quel personnage ----------
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
async function pwHash(pw, salt) { const S = crypto.subtle; return b64(await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100000 }, await S.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']), 256)); }
const cap = s => s.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
// après le mot de passe du jeu : compte déjà ouvert sur cet appareil, sinon écran de connexion
function resume() {
  let q = store.get('session', null); if (typeof q === 'string') q = { id: q, name: cap(q) };
  if (q && q.id && store.get('key', '')) { acct = q; afterLogin(); } else { state = 'login'; $('lgMsg').textContent = ''; ui(); if (!touchDev) $('lgUser').focus(); }
}
function afterLogin() { const c = players.find(p => p.id === store.get('char.' + acct.id, '')); if (c) pick(c); else { state = 'players'; drawPlayers(); ui(); } }
function logout() { store.set('session', null); store.set('key', ''); acct = null; me = null; best = null; hist = []; loadSecs(); $('lgPw').value = ''; state = 'login'; ui(); }
$('login').addEventListener('submit', async e => {
  e.preventDefault(); const name = $('lgUser').value.trim().replace(/\s+/g, ' '), id = name.toLowerCase(), pw = $('lgPw').value, m = $('lgMsg'), a = store.get('acct.' + id, null);
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '-]{1,19}$/u.test(name)) { m.textContent = 'Écris ton prénom (2 à 20 lettres).'; return; }
  if (pw.length < 4) { m.textContent = 'Le mot de passe doit faire au moins 4 caractères.'; return; }
  const bad = () => { m.textContent = 'Ce prénom existe déjà avec un autre mot de passe.'; $('lgPw').select(); };
  m.textContent = '…'; const k = await pwHash(pw, b64(new TextEncoder().encode('corde:' + id))), r = await rpc('corde_login', { p_player: id, p_secret: k });
  if (r === 'bad') return bad();
  if (r === null && a && !(a.k ? a.k === k : await pwHash(pw, a.s) === a.h)) return bad(); // hors ligne : compte de l'appareil
  acct = { id, name: cap(name) }; store.set('acct.' + id, { k, name: acct.name }); store.set('key', k); store.set('session', acct);
  const L2 = store.get('accts', []).filter(x => x.id !== id); L2.push(acct); store.set('accts', L2);
  m.textContent = ''; $('lgPw').value = ''; $('lgPw').blur(); $('lgUser').blur(); scrollTo(0, 0); afterLogin();
});
// ---------- Classement partagé : les records de tous les téléphones ----------
const online = !!(ONLINE.url && ONLINE.key); let remote = store.get('remote', {}), remoteAv = store.get('remoteAv', {});
async function rpc(fn, args) { if (!online) return null; try { const r = await fetch(`${ONLINE.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ONLINE.key, Authorization: 'Bearer ' + ONLINE.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch { return null; } }
const timeOf = (p, tr = cfg.track, rv = +cfg.rev) => { const b = tr === cfg.track && rv === +cfg.rev ? bestOf(p) : store.get(`best.${p.id}.${tr}.${rv}`, null), l = b ? b.time : 1e9, q = remote[`${p.id}.${tr}.${rv}`] || 1e9, t = Math.min(l, q); return t < 1e9 ? t : null; };
async function sync() {
  const rows = await rpc('corde_board', {}); if (!Array.isArray(rows)) return;
  remote = {}; remoteAv = {}; for (const q of rows) { remote[`${q.player}.${q.track}.${q.rev}`] = +q.time_s; if (q.avatar) remoteAv[q.player] = q.avatar; } store.set('remote', remote); store.set('remoteAv', remoteAv);
  const k = store.get('key', ''); // mes temps faits hors ligne ou avant le branchement
  if (acct && me && k) for (let tr = 0; tr < TRACKS.length; tr++) for (const rv of [0, 1]) { const b = store.get(`best.${acct.id}.${tr}.${rv}`, null), id = `${acct.id}.${tr}.${rv}`; if (b && b.time && (!(remote[id] <= b.time + .0005) || remoteAv[acct.id] !== me.id)) { if (await rpc('corde_submit', { p_player: acct.id, p_secret: k, p_track: tr, p_rev: rv, p_time: +b.time.toFixed(3), p_avatar: me.id }) === 'ok') { remote[id] = Math.min(remote[id] || 1e9, +b.time.toFixed(3)); remoteAv[acct.id] = me.id; } } }
  // sections : les temps de tous, et le passage du plus rapide de chaque section pour servir d'exemple
  const sr = await rpc('corde_sections', { p_track: cfg.track, p_rev: +cfg.rev });
  if (Array.isArray(sr)) { store.set(`remoteSec.${cfg.track}.${cfg.rev}`, sr); remoteSecRead(sr); const got = (acct && remoteSecT[acct.id]) || [];
    if (acct && k && mine.some((e, i) => e && !(got[i] <= e.time + .0005))) await rpc('corde_section_submit', { p_player: acct.id, p_secret: k, p_track: cfg.track, p_rev: +cfg.rev, p_sig: secSig(), p_times: mine.map(e => e ? +e.time.toFixed(3) : null), p_data: mine.map(e => e ? (e.d ||= packSl(e)) : null) });
    retarget(); }
  if (state === 'menu') menuTexts(); if (state === 'board') drawBoard(); if (state === 'players') drawPlayers(); if (state === 'debrief') drawDebrief();
}
// tous les comptes connus : ceux de cet appareil et ceux du classement partagé, avec leur personnage
const people = () => { const m = new Map(); for (const k of Object.keys(remote)) { const id = k.split('.').slice(0, -2).join('.'); m.set(id, { id, name: cap(id) }); } for (const a of store.get('accts', [])) m.set(a.id, a); if (acct) m.set(acct.id, acct); return [...m.values()]; };
const charOf = a => players.find(p => p.id === (a.id === acct?.id && me ? me.id : store.get('char.' + a.id, '') || remoteAv[a.id]));
const initial = a => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3a3d44"/><text x="32" y="43" font-family="sans-serif" font-weight="700" font-size="30" fill="#fff" text-anchor="middle">${a.name[0]}</text></svg>`);
const trackBest = () => { let o = null; for (const p of people()) { const t = timeOf(p); if (t && (!o || t < o.time)) o = { p, time: t }; } return o; };
function drawBoard() {
  const rows = people().map(p => { const t = timeOf(p); return { p, b: t && { time: t } }; }).sort((a, b) => (a.b ? a.b.time : 1e9) - (b.b ? b.b.time : 1e9)), top = rows[0] && rows[0].b;
  $('bdSub').textContent = `${TRACKS[cfg.track].name}. Idéal ${fmt(ref.time)} s. ${online ? 'Classement partagé.' : 'Records de cet appareil.'}`;
  $('bdList').replaceChildren(...rows.map(({ p, b }, i) => { const li = document.createElement('li'), n = document.createElement('i'), im = new Image(), h = document.createElement('b'), t = document.createElement('span'), g = document.createElement('small'), c = charOf(p); n.textContent = b ? i + 1 : '–'; im.src = c ? c.src : initial(p); im.alt = ''; im.style.borderColor = c ? c.color : '#3a3d44'; h.textContent = p.name; t.textContent = b ? fmt(b.time) + ' s' : 'Pas de temps'; g.textContent = b ? (i ? sgn(b.time - top.time) : 'Record de la piste') : ''; if (p.id === acct?.id) li.className = 'me'; li.append(n, im, h, g, t); return li; }));
  // le meilleur de chaque section, tous comptes confondus
  $('bdSecT').textContent = 'Le plus rapide de chaque section' + (exs.length && exs.every(Boolean) ? ` (bout à bout : ${fmt(exs.reduce((s, e) => s + e.time, 0))} s)` : '');
  $('bdSec').replaceChildren(...secs.map((s, k) => { const li = document.createElement('li'), a = document.createElement('i'), h = document.createElement('b'), g = document.createElement('small'), t = document.createElement('span'), ex = exs[k], my = mine[k]; a.textContent = 'S' + (k + 1); h.textContent = ex ? ex.name : '–'; g.textContent = s.label + (my && ex && !ex.me ? ` · toi ${sgn(my.time - ex.time)} s` : ''); t.textContent = ex ? fmt(ex.time) + ' s' : 'Pas de temps'; if (ex?.me) li.className = 'me'; li.append(a, h, g, t); return li; }));
}
function pick(p) {
  setTimeout(sync, 0); me = p; cfg.player = p.id; save(); store.set('char.' + acct.id, p.id); best = bestOf(acct); loadHist(); loadSecs(); kart.paint(p.color, p.helmet, p.num, p.src); for (const id of ['whoImg', 'hudImg']) { $(id).src = p.src; $(id).style.borderColor = p.color; } $('whoName').textContent = acct.name;
  demo = false; state = 'menu'; spawn(); menuTexts(); ui();
}
let back = 'menu';
document.addEventListener('click', e => {
  const li = e.target.closest('#dbList li'); if (li) { zoomC = zoomC === +li.dataset.c ? null : +li.dataset.c; drawDebrief(); return; }
  const b = e.target.closest('button'); if (!b) return; initAudio();
  if (b.dataset.p) { pick(players[+b.dataset.p]); return; }
  if (b.dataset.n) { span = +b.dataset.n; drawDebrief(); return; }
  if (b.dataset.r) { irlRef = b.dataset.r; if (irlV) irlV.ctx = irlCtx(); drawDebrief(); return; }
  if (b.dataset.irl) { const e = irlList().find(x => String(x.id) === b.dataset.irl); if (e) irlOpen(e); return; }
  if (b.dataset.k) { const k = b.dataset.k, v = b.dataset.v, num = typeof cfg[k] === 'number'; cfg[k] = num ? +v : v; save(); if (k === 'rev' || k === 'track') loadTrack(); ui(); if (k === 'tilt' && cfg.tilt) tiltAsk(); return; }
  const f = { go: () => start(false), demo: () => start(true), pauseB: () => { state = 'pause'; ui(); }, resume: () => { state = 'run'; ui(); tiltGo(); }, setB: () => { state = 'prefs'; ui(); }, setClose: () => { state = 'menu'; ui(); }, again: () => { const d = demo; start(d); }, quit: () => { state = 'menu'; demo = false; spawn(); menuTexts(); ui(); }, toDb: () => { back = 'pause'; zoomC = null; state = 'debrief'; ui(); }, coachB: () => { back = 'menu'; zoomC = null; state = 'debrief'; ui(); }, dbZoom: () => { zoomC = null; drawDebrief(); }, fsB: fullscreen, fsB2: fullscreen, fsClose: () => { $('fsHelp').hidden = true; }, lap: () => { back = 'run'; zoomC = null; span = 1; state = 'debrief'; ui(); }, dbClose: () => { if (back === 'irl') { span = spanG; state = 'irl'; ui(); } else if (back === 'menu') start(false); else { state = back === 'run' ? 'run' : 'pause'; ui(); } }, irlB: () => { irlV = null; $('irlMsg').textContent = ''; state = 'irl'; ui(); }, irlClose: () => { if (irlV) irlV = null; else state = 'menu'; ui(); }, irlGo: irlStart, irlTry, irlCoach: () => { spanG = span; span = 0; back = 'irl'; zoomC = null; state = 'debrief'; ui(); }, irlExp: irlExport, irlExp2: irlExport, irlRecov: irlRecover, irlDel: () => { const d = $('irlDel'); if (d.textContent === 'Supprimer') { d.textContent = 'Confirmer la suppression'; return; } store.set(irlKey(), { v: 1, list: irlList().filter(x => x.id !== irlV.e.id) }); irlV = null; ui(); }, dbQuit: () => f.quit(), boardB: () => { state = 'board'; drawBoard(); ui(); sync(); }, bdClose: () => { state = 'menu'; ui(); }, acctB: logout, who: () => { state = 'players'; drawPlayers(); ui(); }, howB: () => { back = 'menu'; state = 'help'; ui(); }, hClose: () => { state = 'menu'; ui(); }, introB: () => { introPrime(); intro(); }, viewB: () => { const o = ['chase', 'helmet', 'top']; cfg.view = o[(o.indexOf(cfg.view) + 1) % 3]; save(); ui(); }, resetB: () => { spawn((hint - 6 + T.N) % T.N); toast('Remis en piste : le chrono repart à la ligne', 1800); } }; f[b.id]?.();
});

// ---------- Commandes tactiles ----------
const touches = new Map(), SENS = [.75, 1, 1.35];
const inUi = t => t.closest?.('button,.panel');
function steerFrom(dx) { const x = clamp(dx / 58, -1, 1) * 1; const m = Math.min(1, Math.abs(x) * SENS[cfg.sens]); inp.steer = -Math.sign(x) * Math.pow(m, 1.45); $('knob').style.transform = `translateX(${x * 52}px)`; }
// Les pédales : au pouce droit, Frein puis Gaz. En gaz automatique, tout le côté droit freine.
// En inclinant le téléphone, les deux pouces sont libres : frein à gauche, gaz à droite (ou frein des deux côtés en gaz automatique).
function pedals() {
  let g = 0, b = 0; for (const t of touches.values()) if (t.kind === 'p') { const left = t.x < VW / 2, R = t.x > VW - insetR() - $('pg').offsetWidth - 26, gas = !+cfg.auto && (+cfg.tilt ? !left : R), pr = clamp((VH - 10 - t.y) / 60, .35, 1); if (gas) g = Math.max(g, pr); else b = Math.max(b, pr); }
  inp.thr = g; inp.brk = b; $('pg').classList.toggle('on', g > 0); $('pb').classList.toggle('on', b > 0); $('pl').classList.toggle('on', b > 0);
}
const insetR = () => VW - $("pedals").offsetLeft - $("pedals").offsetWidth;
function down(id, x, y) { if (!+cfg.tilt && x < VW * .45) { for (const t of touches.values()) if (t.kind === 's') return; touches.set(id, { kind: 's', x0: x }); const j = $('joy'); j.style.left = clamp(x - 75, 4, VW * .45 - 130) + 'px'; j.classList.add('on'); steerFrom(0); } else { touches.set(id, { kind: 'p', x, y }); pedals(); } }
function move(id, x, y) { const t = touches.get(id); if (!t) return; if (t.kind === 's') { let d = x - t.x0; if (Math.abs(d) > 74) t.x0 = x - Math.sign(d) * 74; steerFrom(x - t.x0); } else { t.x = x; t.y = y; pedals(); } }
function up(id) { const t = touches.get(id); if (!t) return; touches.delete(id); if (t.kind === 's') { steerFrom(0); inp.steer = 0; const j = $('joy'); j.style.left = ''; j.classList.remove('on'); } else pedals(); }
const opt = { passive: false };
app.addEventListener('touchstart', e => { if (state !== 'run' || inUi(e.target)) return; e.preventDefault(); if (demo) return; for (const t of e.changedTouches) down(t.identifier, ...local(t)); }, opt);
app.addEventListener('touchmove', e => { if (state !== 'run') { if (!e.target.closest('.scroll')) e.preventDefault(); return; } e.preventDefault(); for (const t of e.changedTouches) move(t.identifier, ...local(t)); }, opt);
for (const n of ['touchend', 'touchcancel']) app.addEventListener(n, e => { for (const t of e.changedTouches) up(t.identifier); if (state === 'run' && !inUi(e.target)) e.preventDefault(); }, opt);
app.addEventListener('mousedown', e => { if (state === 'run' && !demo && !inUi(e.target)) down('m', ...local(e)); }); addEventListener('mousemove', e => move('m', ...local(e))); addEventListener('mouseup', () => up('m'));
for (const n of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(n, e => e.preventDefault(), opt);
addEventListener('keydown', e => { if (state === 'gate' || state === 'login') return; if (e.code === 'Escape' && state === 'run') { state = 'pause'; ui(); } if (/Arrow|Space/.test(e.code) && state === 'run') e.preventDefault(); keys[e.code] = 1; }); addEventListener('keyup', e => { keys[e.code] = 0; });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'run') { state = 'pause'; ui(); } });

// ---------- Volant par inclinaison : on tourne le téléphone comme un volant ----------
// L'angle vient de la pesanteur vue par le téléphone : il vaut zéro quand l'écran est à l'horizontale devant soi, quel que soit le côté où pointe le haut du téléphone.
let tiltSteer = 0, tiltOn = false, tiltSeen = 0; const TILT = [36, 28, 21]; // degrés pour braquer à fond, selon le réglage Direction
export function tiltAngle(beta, gamma) { const b = beta * Math.PI / 180, g = gamma * Math.PI / 180, dx = Math.cos(b) * Math.sin(g), dy = -Math.sin(b); return Math.hypot(dx, dy) < .25 ? null : Math.atan2(Math.sign(dx) * dy, Math.abs(dx)) * 180 / Math.PI; }
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return; tiltSeen = performance.now(); const a = tiltAngle(e.beta, e.gamma); if (a == null) { tiltSteer *= .9; return; } // téléphone posé à plat : pas de volant
  const x = clamp(a / TILT[cfg.sens], -1, 1), m = Math.max(0, Math.abs(x) - .04) / .96; tiltSteer += (-Math.sign(x) * Math.pow(m, 1.2) - tiltSteer) * .5;
}
// L'iPhone demande l'accord du joueur, et seulement pendant un toucher : à appeler depuis un bouton. Rend 'ok', 'none' (pas de capteur) ou 'denied'.
async function armTilt() {
  if (!+cfg.tilt || tiltOn) return 'ok'; const D = window.DeviceOrientationEvent; if (!D) return 'none';
  try { if (typeof D.requestPermission === 'function' && await D.requestPermission() !== 'granted') return 'denied'; } catch { return 'denied'; }
  if (!tiltOn) { addEventListener('deviceorientation', onTilt); tiltOn = true; } return 'ok';
}
// au départ et à la reprise : si le téléphone ne suit pas, on rend le volant au pouce plutôt que de laisser le kart sans direction
function tiltGo() { if (+cfg.tilt) armTilt().then(r => { if (r !== 'ok') { cfg.tilt = 0; save(); ui(); toast('Inclinaison indisponible : volant au pouce', 3500); } }); }
async function tiltAsk() {
  const off = s => { cfg.tilt = 0; save(); ui(); $('setMsg').textContent = s; }, none = 'Cet appareil ne donne pas son inclinaison : le volant reste au pouce.', r = await armTilt();
  if (r === 'denied') return off('L\'accès aux mouvements du téléphone a été refusé. Ferme complètement le jeu, rouvre-le, puis touche Autoriser quand le téléphone le demande.');
  if (r === 'none') return off(none);
  const t0 = performance.now(); setTimeout(() => { if (+cfg.tilt && tiltSeen < t0) off(none); }, 1500);
}

// ---------- Son ----------
let engine = null;
function initAudio() {
  if (engine) { if (engine.ctx.state !== 'running') engine.ctx.resume().catch(() => { }); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), eg = ctx.createGain(); o1.type = 'sawtooth'; o2.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 500; eg.gain.value = .12; o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(master); o1.start(); o2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 950; bp.Q.value = 3; const ng = ctx.createGain(); ng.gain.value = 0; ns.connect(bp); bp.connect(ng); ng.connect(master); ns.start();
    engine = { ctx, master, o1, o2, lp, eg, bp, ng }; ctx.resume?.().catch(() => { });
  } catch { engine = null; }
}
function sound() { if (!engine || state !== 'run') return; const t = engine.ctx.currentTime, f = car.rpm / 60 * (me?.pitch || 1); engine.o1.frequency.setTargetAtTime(f * 2, t, .04); engine.o2.frequency.setTargetAtTime(f, t, .04); engine.lp.frequency.setTargetAtTime(240 + dem.thr * 700 + car.rpm * .09, t, .05); engine.eg.gain.setTargetAtTime(.1 + dem.thr * .09, t, .05); const g = surf.out > .1, q = clamp(Math.max(car.slide * .6, car.over * .45), 0, 1) * clamp(Math.hypot(car.u, car.w) / 6, 0, 1); engine.bp.frequency.setTargetAtTime(g ? 320 : 950, t, .05); engine.ng.gain.setTargetAtTime(g ? .3 * clamp(car.u / 8, 0, 1) : q * .28, t, .05); }
function blip(f, d, g, type = 'sine', w = 0) { if (!engine || !+cfg.sound) return; const c = engine.ctx, o = c.createOscillator(), a = c.createGain(), t = c.currentTime + w; o.type = type; o.frequency.setValueAtTime(f, t); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(a); a.connect(c.destination); o.start(t); o.stop(t + d); }
let lastThump = 0; function thump(v) { const n = performance.now(); if (n - lastThump < 200 || state !== 'run') return; lastThump = n; blip(70, .22, clamp(v * .08, .05, .4), 'triangle'); } const beep = pr => { blip(660, .12, .12); if (pr) { blip(880, .14, .12, 'sine', .12); blip(1320, .3, .12, 'sine', .24); } };

// ---------- Mode IRL : une session sur le vrai circuit, téléphone en poche ----------
// Pendant la session, l'écran ne fait qu'enregistrer (GPS, accéléromètre) et se protège des appuis. L'analyse se fait à la fin, dans irl.js.
let irlS = null, irlV = null, irlRef = 'me', irlRaw = null, spanG = 5;
const geoOf = () => I.GEO[TRACKS[cfg.track].name], irlKey = () => `irl.${acct.id}.${cfg.track}`, irlList = () => { const h = store.get(irlKey(), null); return h && h.v === 1 && Array.isArray(h.list) ? h.list : []; };
const p2 = x => String(x).padStart(2, '0'), dateFr = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} à ${d.getHours()} h ${p2(d.getMinutes())}`; }, durFr = s => s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min', num1 = x => x.toFixed(1).replace('.', ',');
// ce que le coach compare : les tours de la session, face à mes meilleurs passages de la session ou au tour idéal du jeu
function irlCtx() {
  const laps = irlV.laps, N = T.N, mineI = secs.map(s => { let o = null; for (const r of laps) { const t = C.secTime(r, s, N); if (t > .5 && (!o || t < o.time)) o = C.slice(r, s, N); } return o; }), bestLap = laps.slice().sort((a, b) => a.time - b.time)[0];
  const tg = irlRef === 'ideal' ? C.target(T, secs, ref, []) : C.target(T, secs, bestLap, mineI.map(e => e && { time: e.time, sl: e, name: 'toi', id: acct.id, me: true }), true);
  return { recs: laps, tgt: tg, mine: mineI, exs: [], o: { irl: true }, irl: true };
}
const dbx = () => back === 'irl' && irlV ? irlV.ctx : { recs: hist, tgt, mine, exs };
function irlOpen(e) { const all = e.laps.map(l => { const r = unpack(l.d, l.time); if (r) { r.no = l.no; r.slow = !!l.slow; } return r; }).filter(Boolean); irlV = { e, all, laps: all.filter(r => !r.slow) }; if (!irlV.laps.length) { irlV = null; return; } irlV.ctx = irlCtx(); state = 'irl'; ui(); }
// fin de session : on refait les tours, on garde la session (les 4 dernières) et on montre le résultat
function irlDone(raw, sim) {
  const R = I.analyse(T, L, raw, geoOf()), km = R.km || 0;
  if (!sim) { irlRaw = raw; try { const j = I.toJSON(raw); store.set('irl.raw', j.imu.length < 14e5 ? j : { ...j, imu: '', ni: 0 }); store.set('irl.rawId', raw.t0); } catch { } store.set('irl.fail', R.ok ? 0 : 1); }
  if (!R.ok) { irlV = null; state = 'irl'; ui(); $('irlMsg').textContent = { short: `Session trop courte pour être analysée : ${R.fixes} position${R.fixes > 1 ? 's' : ''} reçue${R.fixes > 1 ? 's' : ''} en ${durFr(R.dur || 0)}.`, far: `Tu étais à ${km < 10 ? num1(km) : Math.round(km)} km du circuit : il n'y a rien à comparer.`, nofit: 'La trace GPS ne colle pas au circuit : positions trop imprécises cette fois.', nolap: 'Aucun tour complet n\'a été bouclé pendant la session.' }[R.why] || 'Analyse impossible.'; return; }
  const laps = R.all.slice(); if (laps.length > 30) { const keep = new Set(laps.slice().sort((a, b) => a.time - b.time).slice(0, 30)); for (let k = laps.length - 1; k >= 0; k--) if (!keep.has(laps[k])) laps.splice(k, 1); }
  const e = { id: raw.t0, dur: Math.round(R.dur), sim: sim ? 1 : 0, q: { acc: isFinite(R.acc) ? +R.acc.toFixed(1) : -1, hz: +R.hz.toFixed(2), imu: R.imu.ok ? +R.imu.r2.toFixed(2) : R.imu.n ? 0 : -1, shift: +R.fit.shift.toFixed(1), rms: +R.fit.rms.toFixed(2), vmax: +R.vmax.toFixed(1), gl: +R.gLat.toFixed(2), gb: +R.gBrk.toFixed(2) }, laps: laps.map(r => ({ no: r.no, time: +r.time.toFixed(3), slow: r.slow ? 1 : 0, d: pack(r) })) };
  store.set(irlKey(), { v: 1, list: [...irlList().filter(x => x.id !== e.id), e].slice(-4) }); irlOpen(e);
}
function drawIrl() {
  const home = !irlV, el = (t, s, c) => { const e = document.createElement(t); if (s != null) e.textContent = s; if (c) e.className = c; return e; }; $('irlHome').hidden = !home; $('irlRes').hidden = home; $('irlClose').textContent = home ? 'Fermer' : 'Retour';
  if (home) {
    $('irlSub').textContent = geoOf() ? 'Sur le vrai circuit, le téléphone dans la poche : il enregistre ta position et tes mouvements, puis le coach analyse tes tours, section par section.' : world.indoor ? 'Le mode IRL ne marche pas sur cette piste : elle est couverte, et le GPS ne passe pas sous un toit. Choisis Lohéac pour l\'utiliser.' : 'Ce circuit n\'est pas encore calé sur le terrain.'; $('irlGo').disabled = $('irlTry').disabled = !geoOf();
    const lv = store.get('irl.live', null); $('irlRecov').hidden = !(lv && lv.acct === acct.id && lv.track === cfg.track && lv.gps?.length > 30); $('irlExp2').hidden = !(store.get('irl.fail', 0) && (irlRaw || store.get('irl.rawId', 0)));
    const list = irlList().slice().reverse(); $('irlListT').hidden = !list.length;
    $('irlList').replaceChildren(...list.map(e => { const li = el('li'), b = el('button'), ok = e.laps.filter(l => !l.slow); b.dataset.irl = e.id; b.append(el('b', (e.sim ? 'Essai simulé du ' : 'Session du ') + dateFr(e.id)), el('span', `${ok.length} tour${ok.length > 1 ? 's' : ''} · meilleur ${fmt(Math.min(...ok.map(l => l.time)))} s`), el('i', '›')); li.append(b); return li; }));
    return;
  }
  const { e, all, laps } = irlV, N = T.N, q = e.q, bestLap = laps.slice().sort((a, b) => a.time - b.time)[0], tb = secs.map(s => Math.min(...laps.map(r => C.secTime(r, s, N)))), sum = tb.reduce((a, b) => a + b, 0), pl = laps.length > 1 ? 's' : '';
  $('irlSub').textContent = `${e.sim ? 'Essai simulé' : 'Session'} du ${dateFr(e.id)} · ${durFr(e.dur)} · ${laps.length} tour${pl} chronométré${pl}`;
  $('irlSum').textContent = `Meilleur tour ${fmt(bestLap.time)} s (tour ${bestLap.no}). Tes meilleures sections bout à bout : ${fmt(sum)} s. Tour idéal du jeu : ${fmt(ref.time)} s. Pointe à ${Math.round(q.vmax * 3.6)} km/h, ${num1(q.gl)} g en virage, ${num1(q.gb)} g au freinage.`;
  const row = (cells, cls) => { const tr = el('tr', null, cls); tr.append(...cells); return tr; }, head = el('thead'), body = el('tbody'), foot = el('tfoot');
  head.append(row([el('th', 'Tour'), el('th', 'Temps'), ...secs.map((s, k) => el('th', 'S' + (k + 1)))]));
  for (const r of all) body.append(row([el('td', r.no + (r.slow ? ' (lent)' : '')), el('td', fmt(r.time), r === bestLap ? 'b' : ''), ...secs.map((s, k) => { const x = C.secTime(r, s, N); return el('td', fmt(x), !r.slow && x <= tb[k] + .0005 ? 'b' : ''); })], r.slow ? 'slow' : ''));
  foot.append(row([el('td', 'Meilleur'), el('td', fmt(sum)), ...tb.map(x => el('td', fmt(x)))]), row([el('td', 'Jeu'), el('td', fmt(ref.time)), ...secs.map(s => el('td', fmt(C.secTime(ref, s, N))))]));
  $('irlTab').replaceChildren(head, body, foot);
  $('irlNote').textContent = (e.sim ? 'Session simulée pour te montrer le résultat : ce ne sont pas tes tours. ' : '') + `GPS à ${q.acc >= 0 ? '±' + Math.round(q.acc) + ' m' : 'précision inconnue'}, ${num1(q.hz)} position${q.hz >= 1.5 ? 's' : ''} par seconde, trace recalée de ${num1(q.shift)} m sur la piste. ` + (q.imu > 0 ? 'Accéléromètre utilisé pour situer les freinages et les reprises de gaz.' : q.imu === 0 ? 'Accéléromètre inexploitable cette fois : freinages et gaz estimés au GPS seul, moins précis.' : 'Sans accéléromètre : freinages et gaz estimés au GPS seul, moins précis.') + ' Les temps sont justes à un ou deux dixièmes, les positions à 2 m près.';
  $('irlExp').hidden = !!e.sim || !((irlRaw && irlRaw.t0 === e.id) || store.get('irl.rawId', 0) === e.id); $('irlDel').textContent = 'Supprimer';
}
// l'écran doit rester allumé : dès qu'il se verrouille, le navigateur coupe le GPS
const irlWake = async () => { const S = irlS; if (!S || S.wl || S.asking || !navigator.wakeLock || document.hidden || Date.now() < (S.wlNext || 0)) return; S.asking = true; try { const w = await navigator.wakeLock.request('screen'); if (irlS !== S) w.release().catch(() => { }); else { S.wl = w; S.wlFail = 0; w.addEventListener('release', () => { if (S.wl === w) S.wl = null; }); } } catch { S.wlFail = (S.wlFail || 0) + 1; S.wlNext = Date.now() + 4000; } S.asking = false; };
const irlKeep = () => { const S = irlS; if (S && S.raw.gps.length) store.set('irl.live', { t0: S.raw.t0, acct: acct.id, track: cfg.track, gps: S.raw.gps }); };
async function irlStart() {
  const m = $('irlMsg'), geo = geoOf(); if (irlS || !geo) return; if (!navigator.geolocation) { m.textContent = 'Ce navigateur ne donne pas la position : le mode IRL ne peut pas fonctionner ici.'; return; }
  let mot = 'none'; const DM = window.DeviceMotionEvent; // le téléphone ne demande l'accord pour les mouvements que pendant un toucher : on commence par là
  if (DM) { try { mot = typeof DM.requestPermission === 'function' ? await DM.requestPermission() : 'granted'; } catch { mot = 'denied'; } }
  const raw = I.newRaw(), S = irlS = { raw, mot, trk: I.tracker(T, geo), fixN: 0, acc: -1, lastFix: 0, wl: null, hid: 0, hidAt: 0, last: 0, bestL: 0 };
  S.onM = e => I.addMotion(raw, e); if (mot === 'granted') addEventListener('devicemotion', S.onM);
  S.watch = navigator.geolocation.watchPosition(p => { if (irlS !== S) return; const g = I.addFix(raw, p); if (!g) return; S.fixN++; S.acc = g[3]; S.lastFix = Date.now(); const lap = S.trk.add(g); if (lap) { S.last = lap; S.bestL = S.bestL ? Math.min(S.bestL, lap) : lap; } if (S.fixN % 20 === 0) irlKeep(); },
    e => { if (irlS === S && e.code === 1) irlAbort('Le téléphone a refusé de donner la position. Autorise la localisation pour ce site, avec « Position exacte » (Réglages de l\'iPhone, Confidentialité et sécurité, Service de localisation, Sites web Safari), puis recommence.'); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  m.textContent = ''; state = 'irlrec'; ui(); irlWake(); S.tick = setInterval(irlTick, 500); irlTick();
}
function irlTick() {
  const S = irlS; if (!S) return; const now = Date.now(), t = (now - S.raw.t0) / 1000, mn = Math.floor(t / 60), age = S.lastFix ? (now - S.lastFix) / 1000 : 0, w = (id, s, warn) => { txt(id, s); $(id).className = warn ? 'w' : ''; };
  txt('irT', `${mn}:${p2(Math.floor(t - mn * 60))}`); irlWake();
  w('irGps', !S.fixN ? 'GPS : recherche de la position…' : age > 6 ? 'GPS : signal perdu' : S.acc > 100 ? 'GPS : position approximative seulement. Active « Position exacte » pour ce site.' : `GPS : précision ${Math.round(S.acc)} m` + (S.acc > 15 ? ', faible' : ''), !S.fixN ? t > 20 : age > 6 || S.acc > 15);
  w('irMot', S.mot === 'granted' ? (S.raw.ni > 5 ? 'Mouvements : enregistrés' : 'Mouvements : en attente') : S.mot === 'none' ? 'Mouvements : pas de capteur ici, analyse au GPS seul' : 'Mouvements : non autorisés, analyse au GPS seul', S.mot !== 'granted');
  w('irScr', S.wl ? 'Écran : maintenu allumé' : navigator.wakeLock && !(S.wlFail > 1) ? 'Écran : en attente…' : 'Écran : ce téléphone ne laisse pas le jeu le garder allumé. Règle « Verrouillage automatique » sur Jamais le temps de la session.', !S.wl);
  w('irGap', S.hid > 3 ? `Enregistrement interrompu ${durFr(S.hid)} (écran éteint ou jeu quitté)` : '', true);
  txt('irLap', S.trk.laps.length ? `Tour ${S.trk.laps.length} : ${fmt(S.last)} s · meilleur ${fmt(S.bestL)} s` : !S.fixN ? '' : S.trk.on ? 'Sur la piste' : 'Hors de la piste');
}
function irlHalt() { const S = irlS; if (!S) return null; irlS = null; navigator.geolocation.clearWatch(S.watch); removeEventListener('devicemotion', S.onM); clearInterval(S.tick); S.wl?.release().catch(() => { }); $('irKnob').style.transform = ''; return S; }
function irlAbort(msg) { irlHalt(); store.set('irl.live', null); irlV = null; state = 'irl'; ui(); $('irlMsg').textContent = msg; }
function irlStop() { const S = irlHalt(); if (!S) return; I.endRaw(S.raw); store.set('irl.live', null); irlDone(S.raw, false); }
// une session simulée (le pilote automatique du jeu vu par un GPS et un accéléromètre de téléphone), pour voir le résultat avant d'aller sur la piste
function irlTry() { const pick = k => { const c = corners[Math.min(k, corners.length - 1)]; return c.start < c.a ? { a: c.start, b: c.a } : null; }, a = pick(4), b = pick(7), early = {}; if (a) early[1] = early[2] = early[3] = early[4] = { ...a, m: 12 }; if (b) early[5] = { ...b, m: 9 };
  const { raw } = I.simulate(T, L, geoOf(), { seed: Date.now() % 9973, t0: Date.now(), pace: [.9, .94, .97, .975, .96, .97, .985, .94], early }); irlDone(raw, true); }
async function irlExport() {
  const raw = irlRaw ? I.toJSON(irlRaw) : store.get('irl.raw', null); if (!raw) return; const name = `session-irl-${new Date(raw.t0).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, blob = new Blob([JSON.stringify({ app: 'irl', track: TRACKS[cfg.track].name, ...raw })], { type: 'application/json' });
  try { const file = new File([blob], name, { type: 'application/json' }); if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Session IRL' }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function irlRecover() { const lv = store.get('irl.live', null); if (!lv?.gps?.length) return; store.set('irl.live', null); const raw = I.newRaw(lv.t0); raw.gps = lv.gps; raw.dur = lv.gps[lv.gps.length - 1][0]; irlDone(raw, false); }
{ // le curseur de fin : un long glissement, qu'un frottement dans la poche ne fait pas par hasard
  const k = $('irKnob'); let sx = null, mx = 1;
  k.addEventListener('pointerdown', e => { if (!irlS) return; sx = local(e)[0]; mx = $('irSlide').clientWidth - 58; try { k.setPointerCapture(e.pointerId); } catch { } e.preventDefault(); });
  k.addEventListener('pointermove', e => { if (sx != null) k.style.transform = `translateX(${clamp(local(e)[0] - sx, 0, mx)}px)`; });
  k.addEventListener('pointerup', e => { if (sx == null) return; const d = local(e)[0] - sx; sx = null; if (d > mx * .85) irlStop(); else k.style.transform = ''; });
  k.addEventListener('pointercancel', () => { sx = null; k.style.transform = ''; });
}
document.addEventListener('visibilitychange', () => { const S = irlS; if (!S) return; const now = Date.now(); if (document.hidden) { S.hidAt = now; irlKeep(); } else { if (S.hidAt) { S.raw.gaps.push([(S.hidAt - S.raw.t0) / 1000, (now - S.raw.t0) / 1000]); S.hid += (now - S.hidAt) / 1000; S.hidAt = 0; } irlWake(); } });
addEventListener('pagehide', irlKeep);

// ---------- Boucle ----------
let last = 0, acc = 0, slowN = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
  if (state === 'run' || state === 'menu') { acc += dt; while (acc >= DT) { tick(); acc -= DT; if (state !== 'run' && state !== 'menu') break; } }
  else if (state !== 'pause') return;
  const z = zAt(loc.i, loc.f), slope = (T.z[(loc.i + 1) % T.N] - T.z[(loc.i + T.N - 1) % T.N]) / (2 * T.ds); kart.pose(car, z + .02 + (surf.out > 0 ? Math.random() * .02 : 0), Math.atan(slope), state === 'run' || state === 'menu' ? dt : 0);
  kart.updateMatrixWorld(); for (const k of [0, 1]) { const p = kart.rear(k ? 1 : -1); if (state === 'run' && surf.out < 0 && (car.lock || car.slide > .25) && Math.hypot(car.u, car.w) > 3) skids.mark(lastR[k], p); lastR[k].copy(p); }
  paint(); ghostPose(lapT); camera(dt); if (world.over.length) { const v = cam.position.y < world.roofY; if (world.over[0].visible !== v) for (const m of world.over) m.visible = v; }   // caméra au-dessus de la halle : on enlève le toit
  if (state === 'run' || state === 'pause') hud(); sound(); renderer.render(scene, cam);
}
window.__game = { get gl() { return { scene, cam, renderer, THREE }; }, get ads() { return world.ads.map(g => g.info); }, bench(n = 120) { const gl = renderer.getContext(), px = new Uint8Array(4); renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let q = 0; q < n; q++) renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return { ms: +((performance.now() - t0) / n).toFixed(3), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, px: renderer.getPixelRatio() }; }, at(i) { i = ((i % T.N) + T.N) % T.N; Object.assign(car, C.placeKart(T, L, i)); hint = i; }, get secs() { return { secs, tgt, mine, exs, hist }; }, get irl() { return { I, T, L, geo: geoOf(), S: irlS, V: irlV, done: irlDone }; }, tilt(b, g) { onTilt({ beta: b, gamma: g }); return tiltSteer; }, get s() { return { state, lapT, lapNo, laps, v: car.u, i: loc.i, n: loc.n, out: surf.out, slide: car.slide, best: best?.time, ref: ref.time, corners, lastDebrief, calls: renderer.info.render, inp, dem, rot, VW, VH }; }, tick(n) { for (let q = 0; q < n; q++) tick(); }, bot(sc, n) { const o = L.v; const f = L.v.map(v => v * sc); for (let q = 0; q < n && state === 'run'; q++) { L.v = f; const a = P.autopilot(T, L, car, loc); L.v = o; Object.assign(inp, a); tick(); } Object.assign(inp, { steer: 0, thr: 0, brk: 0 }); } };
addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
loadTrack(); fit(); ui(); $('load').remove(); requestAnimationFrame(frame); { const p = store.get('pass', ''); if (p) enter(p, true); else introFetch(); }
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; let framed = true; try { framed = window.top !== window; } catch { }
// ---------- Plein écran ----------
// Là où le navigateur le permet (Android, iPad, ordinateur), le bouton masque vraiment ses barres.
// Sur iPhone, aucune page n'en a le droit : le bouton explique comment lancer le jeu depuis l'écran d'accueil, où il n'y a plus de barres.
const fsRoot = document.documentElement, fsReq = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen, fsNow = () => document.fullscreenElement || document.webkitFullscreenElement;
function fsLabel() { const on = !!fsNow(); for (const id of ['fsB', 'fsB2']) $(id).textContent = on ? 'Quitter le plein écran' : 'Plein écran'; document.querySelectorAll('#fsB,.fs').forEach(e => e.hidden = !!standalone || framed); }
function fsGuide() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua)), chrome = /CriOS/.test(ua), other = /FxiOS|EdgiOS/.test(ua), li = t => { const e = document.createElement('li'); e.innerHTML = t; return e; };
  $('fsWhy').textContent = ios ? `Sur iPhone, ${chrome ? 'Chrome' : other ? 'ce navigateur' : 'Safari'} ne laisse aucune page masquer ses barres. Lancé depuis l'écran d'accueil, le jeu prend tout l'écran :` : 'Ce navigateur refuse le plein écran. Installe le jeu pour le lancer sans barres :';
  $('fsSteps').replaceChildren(...(ios ? [chrome ? 'Touche <b>Partager</b>, au bout de la barre d\'adresse.' : 'Touche <b>Partager</b>, le carré avec une flèche vers le haut (ou d\'abord le bouton ⋯).', chrome ? 'Choisis <b>Ajouter à l\'écran d\'accueil</b>.' : 'Fais défiler et choisis <b>Sur l\'écran d\'accueil</b>, puis Ajouter.', 'Ouvre le jeu avec sa nouvelle icône.'] : ['Ouvre le menu du navigateur.', 'Choisis <b>Installer</b> ou <b>Ajouter à l\'écran d\'accueil</b>.', 'Ouvre le jeu avec sa nouvelle icône.']).map(li));
  $('fsNote').textContent = 'La première fois, redonne le mot de passe du jeu puis ton prénom et ton mot de passe.'; $('fsHelp').hidden = false;
}
async function fullscreen() {
  if (fsNow()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (fsReq) {
    // certains navigateurs ne répondent ni oui ni non : on regarde le résultat au bout d'une seconde
    let ok = false; const later = ms => new Promise(r => setTimeout(() => r(!!fsNow()), ms));
    try { const p = fsReq.call(fsRoot, { navigationUI: 'hide' }); ok = await (p && p.then ? Promise.race([p.then(() => true), later(1200)]) : later(700)); } catch { }
    if (ok || fsNow()) { try { await screen.orientation.lock('landscape'); } catch { } return; }
  }
  fsGuide();
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { fsLabel(); setTimeout(fit, 60); });
fsLabel();
if (!framed && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { });
