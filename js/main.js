import * as P from './physics.js';
import * as C from './coach.js';
import { TRACKS } from './tracks.js';
import { ONLINE } from './config.js';
import { THREE, buildWorld, buildKart, buildLine, buildSkids, buildRival } from './world.js';
import { DECOR, applyDecor } from './decor.js';
import * as I from './irl.js';
import { landmarks, cornerMarks, cueMap, MARK } from './reperes.js';
import { joinRoom } from './net.js';
import { pilotStage } from './pilotes.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => x < a ? a : x > b ? b : x, DT = 1 / 240;
const COL = [[.13, .86, .32], [1, .58, .04], [1, .13, .1]], GREY = [.55, .56, .6];
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('corde.' + k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('corde.' + k, JSON.stringify(v)); } catch { } } };
const cfg = Object.assign({ track: 0, rev: 0, mode: 'learn', view: 'helmet', ghost: 'ideal', sens: 1, sound: 1, tilt: 0, auto: 0 }, store.get('cfg', {})); if (!cfg.v2) { cfg.v2 = 1; cfg.view = 'helmet'; } if (!TRACKS[cfg.track]) cfg.track = 0; // la vue de base est la vue casque (appliquée une fois aux appareils déjà réglés)
cfg.rev = 0; // un seul sens : le sens normal de la piste, départ vers la gauche
const save = () => store.set('cfg', cfg);
// Retour d'un e-mail de réinitialisation : le lien ramène ici avec un jeton dans l'adresse. On le lit, puis on le retire aussitôt de l'adresse.
let recov = null, recovErr = ''; { const h = new URLSearchParams(location.hash.slice(1)); if (h.get('access_token') && h.get('type') === 'recovery') recov = { a: h.get('access_token'), e: Date.now() + (+h.get('expires_in') || 3600) * 1000 }; else if (h.get('error_code') || h.get('error')) recovErr = 'Ce lien n\'est plus valable. Redemande un e-mail depuis « Mot de passe oublié ».';
  if (h.get('access_token') || recovErr) history.replaceState(null, '', location.pathname + location.search); }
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
const kart = buildKart(), ghost = buildRival(0x2f7bff, '', .3);   /* le fantôme : un seul objet fondu, bien plus léger à dessiner qu'un second kart complet */ const skids = buildSkids(), lastR = [new THREE.Vector3(), new THREE.Vector3()]; scene.add(kart, ghost, skids); ghost.visible = false;
const bestKey = p => `best.${p.id}.${cfg.track}.${cfg.rev}`;
// les records appartiennent au compte, pas au personnage
const bestOf = p => { const b = store.get(bestKey(p), null); return b && b.t && b.t.length === T.N ? b : null; };
function free(o) { o.traverse(m => { m.geometry?.dispose(); const a = m.material; if (a) { a.map?.dispose(); a.dispose(); } }); scene.remove(o); }
// Poids du pilote équipé, par compte (80 kg tant qu'il n'a rien réglé)
const kgOf = () => acct ? clamp(+store.get('kg.' + acct.id, 80) || 80, P.DRIVER.min, P.DRIVER.max) : 80;
// Ce qui dépend du poids du pilote : les vitesses le long de la ligne et le tour idéal. Les virages et les sections, eux, sont découpés
// au poids de référence (80 kg) pour rester les mêmes pour tout le monde : les sections se comparent d'un joueur à l'autre.
function profileTrack() {
  const off = TRACKS[cfg.track].off[cfg.rev], kg = kgOf(); T.line = off;   // T.line : là où la gomme est déposée
  P.setDriver(80); L = P.profile(T, off); L.off = off; corners = C.findCorners(T, L); ref = C.referenceLap(T, L); secs = C.findSections(T, corners, ref); secOf = new Int8Array(T.N); secs.forEach(s => secOf.fill(s.k, s.a, s.b));
  if (kg !== 80) { P.setDriver(kg); L = P.profile(T, off); L.off = off; ref = C.referenceLap(T, L); }
  loadMarks(); drU = C.drillUnits(T, L, corners, secs, ref); drK = null;
}
function loadTrack() {
  if (world) { free(world.root); free(lineMesh); }
  const D = TRACKS[cfg.track], decor = cfg.rev ? null : DECOR[D.name]; decorNow = decor || (D.raw.margin != null ? { indoor: {}, dark: .6 } : {}); T = applyDecor(P.buildTrack(D.raw, !!cfg.rev), decor); profileTrack();
  world = buildWorld(T, L, corners, decorNow); marksKey = ''; lightFor(world.indoor); document.body.classList.toggle('indoor', world.indoor); world.setAds(pubs); scene.fog.color.set(world.horizon); scene.background.set(world.horizon); lineMesh = buildLine(T, L); scene.add(world.root, lineMesh);
  best = acct ? bestOf(acct) : null; loadHist(); remoteSecRead(store.get(`remoteSec.${cfg.track}.${cfg.rev}`, null)); remoteRecRead(store.get(`remoteRec.${cfg.track}.${cfg.rev}`, null)); loadSecs(); zoomC = null;
  mapPath = null; spawn(); menuTexts();
}

// ---------- Repères ----------
// Mode « Repères » : plus de ligne à suivre. Chaque virage a quatre repères accrochés à ce qu'on voit au bord de la piste (reperes.js).
// Les aides s'effacent virage par virage : niveau 0 = cônes posés sur la piste et rappel écrit, 1 = rappel écrit seul, 2 = acquis, plus rien.
// Deux passages réussis de suite font monter d'un niveau, deux ratés de suite font redescendre. Réussi = rester en piste et passer
// le virage à moins de 6 % du temps idéal du joueur (à son poids).
let decorNow = {}, mk = [], cue = { at: new Int16Array(0), list: [] }, lv = [], cornerOf = new Int8Array(0), zone = null, runT = 0, marksKey = '', cueR = null;
const lvKey = () => `rep.${acct ? acct.id : '-'}.${cfg.track}.${cfg.rev}`, lvOf = k => lv[k] ? lv[k][0] : 0, LVN = ['Cônes et rappel écrit', 'Rappel écrit seul', 'Acquis, sans aide'];
function loadMarks() {
  mk = cornerMarks(T, L, corners, ref, landmarks(T, decorNow, corners)); cue = cueMap(T, mk); cornerOf = new Int8Array(T.N); corners.forEach((c, k) => { for (let i = c.start, q = 0; i !== c.end && q < T.N; i = (i + 1) % T.N, q++) cornerOf[i] = k; });
  const v = store.get(lvKey(), []); lv = corners.map((c, k) => Array.isArray(v[k]) ? [clamp(v[k][0] | 0, 0, 2), v[k][1] | 0] : [0, 0]); zone = null; marksKey = '';
}
// Les cônes à montrer : avec la ligne, corde (jaune) et braquage (bleu) partout ; en mode « Repères », tous les repères des virages encore au niveau 0
function setMarks(show) {
  const out = [];
  mk.forEach((m, k) => { if (show === 'marks' && lvOf(k)) return; const s = m.dir > 0 ? 1 : -1, I = s > 0 ? T.wl : T.wr, O = s > 0 ? T.wr : T.wl;
    for (const e of m.ev) { if (show !== 'marks' && e.w !== 'B' && e.w !== 'C') continue; const [c, size, side] = MARK[e.w], n = side > 0 ? s * (I[e.i] + .3) : -s * (O[e.i] + .35); out.push([T.x[e.i] + T.nx[e.i] * n, T.y[e.i] + T.ny[e.i] * n, T.z[e.i] + .03, c, size]); } });
  world.marks.put(out);
}
// Fin d'un virage : réussi ou non, et les aides qui montent ou descendent
function zoneStep() {
  const k = cornerOf[loc.i]; if (zone && zone.k === k) { if (car.grass > .5) zone.off = true; return; }
  if (zone && zone.live && k === (zone.k + 1) % corners.length) zoneDone(zone);
  zone = { k, t0: runT, off: false, live: lapOn && cfg.mode === 'marks' };
}
function zoneDone(z) {
  const c = corners[z.k], rd = ((ref.t[c.end % T.N] - ref.t[c.start]) % ref.time + ref.time) % ref.time, lost = runT - z.t0 - rd, ok = !z.off && lost <= Math.max(.15, .06 * rd), m = lv[z.k], n = z.k + 1; if (!(rd > .3)) return;
  m[1] = ok ? Math.max(1, m[1] + 1) : Math.min(-1, m[1] - 1); cueR = { s: `V${n} ${ok ? '✓' : '✗'} ${z.off ? 'hors piste' : sgn(lost)}`, ok, until: runT + 2.4 };
  if (m[1] >= 2 && m[0] < 2) { m[0]++; m[1] = 0; marksKey = ''; toast(m[0] === 1 ? `Virage ${n} réussi deux fois : ses cônes s'effacent` : lv.every(x => x[0] === 2) ? 'Tous les virages sont acquis : tu roules sans aucune aide' : `Virage ${n} acquis : plus aucune aide`, 3000); }
  else if (m[1] <= -2 && m[0] > 0) { m[0]--; m[1] = 0; marksKey = ''; toast(`Virage ${n} : les aides reviennent`, 2600); }
  store.set(lvKey(), lv);
}
// La fiche des repères du circuit
function drawMarks() {
  const done = lv.filter(x => x[0] === 2).length; $('mkTitle').textContent = `Repères · ${TRACKS[cfg.track].name}`; $('mkSub').textContent = `${done} virage${done > 1 ? 's' : ''} acquis sur ${mk.length}. Deux passages réussis de suite effacent une aide, deux ratés la font revenir.`;
  $('mkList').innerHTML = mk.map((m, k) => `<li><header><b>Virage ${k + 1}</b><span>${m.dir > 0 ? 'à gauche' : 'à droite'}, ${Math.round(corners[k].deg)}°</span><em data-l="${lvOf(k)}">${LVN[lvOf(k)]}</em></header>${m.ev.map(e => `<p><i style="background:${MARK[e.w][0]}"></i>${e.s}</p>`).join('')}</li>`).join('');
}

// ---------- Virage en boucle ----------
// On choisit un virage, ou un enchaînement : les virages d'une même section se travaillent ensemble. Le jeu pose le kart quelques secondes
// avant, dans l'état exact du tour idéal, et le laisse filer une demi-seconde avant de rendre les commandes. Deux lignes peintes sur la
// piste : le chrono part à la blanche et s'arrête au damier (coach.js : drillUnits). À la sortie, le verdict, puis le kart est replacé.
// Ces passages lancés ne touchent ni aux records, ni aux sections, ni à l'historique du coach : seuls leur nombre et le meilleur sont gardés.
let drill = null, drU = [], drK = null, jump = 0, robot = 0;
const drKey = () => `boucle.${acct ? acct.id : '-'}.${cfg.track}.${cfg.rev}`, drSig = u => `${u.g0}-${u.g1}-${P.DRIVER.kg}`, drOf = u => { const m = store.get(drKey(), {})[u.k]; return m && m.sig === drSig(u) ? m : null; }, refT = (a, b) => { const x = ref.t[b] - ref.t[a]; return x < 0 ? x + ref.time : x; }, plur = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
// l'instant où un tour enregistré passe là où est le kart, entre deux mètres de piste (sinon l'écart affiché saute d'un mètre à l'autre)
const tHere = R => { const i = loc.i, d = R.t[(i + 1) % T.N] - R.t[i]; return R.t[i] + clamp(loc.f + .5, 0, 1) * (d < 0 ? d + R.time : d); };
const gates = [0, 1].map(k => { const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 8); if (k) { g.fillStyle = '#17181c'; for (let i = 0; i < 16; i++) g.fillRect(i * 4, (i & 1) * 4, 4, 4); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .9, depthWrite: false })); m.visible = false; scene.add(m); return m; });
function gateAt(m, i) { const n = (T.wl[i] - T.wr[i]) / 2; m.position.set(T.x[i] + T.nx[i] * n, T.z[i] + .05, -(T.y[i] + T.ny[i] * n)); m.rotation.y = Math.atan2(T.ny[i], T.nx[i]); m.scale.set(T.wl[i] + T.wr[i], 1, .7); m.visible = true; }
function drillStop() { drill = null; gates[0].visible = gates[1].visible = false; }
function drillGo(k) {
  const q = drU.findIndex(u => u.k === k); if (q < 0 || race) return; drK ||= C.drillKarts(T, L, drU); const u = drU[q], m = drOf(u);
  demo = false; laps = []; lapNo = 0; lastDebrief = null; drill = { u, q, n: 0, ok: 0, acq: false, list: [], best: m ? m.best : null, last: null, t: 0, d: 0, t0: -1, hold: 0, off: false, card: false, mp: null, mw: 0, kn: false, fade: clamp(u.lead - .4, .6, 1.3) };   /* fade : l'instant où tu as seul les commandes */
  gateAt(gates[0], u.g0); gateAt(gates[1], u.g1); drillPlace(2); tyreWarm = true; hotT = 0; hotTip = 0; state = 'run'; ui(); drillCard(); initAudio(); tiltGo();
}
// Le kart revient au point de pose, dans l'état du tour idéal, et attend « hold » secondes avant de repartir
function drillPlace(hold) {
  const u = drill.u, k = drK[drill.q], N = T.N, h = N >> 1; car = { ...k.c, tb: k.c.tb.slice(), tf: k.c.tf.slice() }; loc = P.locate(T, car.x, car.y, u.i0); hint = loc.i; surf = P.surfaceAt(T, loc);
  lapOn = false; lapT = 0; stuck = 0; camYaw = car.psi; dem.steer = k.a.steer; dem.thr = k.a.thr; dem.brk = k.a.brk; zone = null; cueR = null; rec = C.drillRec(T, u, ref); jump = 2;
  drill.t = 0; drill.d = ((loc.i - u.i0) % N + N + h) % N - h; drill.t0 = -1; drill.off = false; drill.hold = hold;
}
function drillStep(V, fwd) {
  const u = drill.u, N = T.N, h = N >> 1; drill.d += ((loc.i - hint) % N + N + h) % N - h; if (!fwd) return;
  C.sample(rec, hint, loc.i, N, { t: drill.t, v: V, n: loc.n, thr: dem.thr, brk: dem.brk, st: dem.steer }); if (car.grass > .5) drill.off = true;
  const at = d0 => drill.t - (drill.d - d0 + loc.f + .5) * T.ds / Math.max(2, V);   /* l'instant exact où la ligne est franchie */
  if (drill.t0 < 0 && drill.d >= u.d0) drill.t0 = at(u.d0);
  if (drill.t0 >= 0 && drill.d >= u.d1) drillDone(at(u.d1) - drill.t0);
}
function drillDone(time) {
  const u = drill.u, v = C.drillVerdict(T, L, u, rec, ref, time), m = store.get(drKey(), {}), o = drOf(u) || { sig: drSig(u), n: 0, best: null };
  v.off = drill.off; v.pb = drill.best != null && time < drill.best - .0005; drill.n++; drill.last = v; drill.list.push(v.lost); if (drill.best == null || time < drill.best) drill.best = time;
  o.n++; o.best = +(o.best == null ? time : Math.min(o.best, time)).toFixed(3); m[u.k] = o; store.set(drKey(), m);
  drill.ok = !v.off && v.lost <= Math.max(.1, .03 * u.ref) ? drill.ok + 1 : 0; beep(v.pb); drillPlace(2.4); drillCard();
  if (drill.ok >= 3 && !drill.acq) { drill.acq = true; toast(`Trois passages de suite au niveau du tour idéal : ${u.name.toLowerCase()}, c'est acquis. Passe à un autre depuis la pause.`, 5200); }
}
// La carte du haut : avant le premier passage ce qui va se passer, ensuite le verdict du passage qui vient de finir. Le trait rouge donne le temps qu'il reste avant de repartir.
function drillCard() {
  const u = drill.u, v = drill.last, e = $('lap'), b = v && v.brake;
  $('lcTime').textContent = v ? fmt(v.time) : u.name; $('lcM').textContent = v && v.pb ? 'Meilleur passage' : ''; $('lcD').textContent = v ? `${sgn(v.lost)} s sur l'idéal` : `idéal ${fmt(u.ref)} s`;
  const facts = v ? [v.off ? 'hors piste' : '', b != null ? (Math.abs(b) < 2.5 ? 'frein au bon endroit' : `frein ${Math.round(Math.abs(b))} m ${b < 0 ? 'trop tôt' : 'plus tard que l\'idéal'}`) : v.noBrake ? 'sans freiner' : v.extraBrake ? 'un freinage en trop' : '', `au plus lent ${v.vmin} km/h (idéal ${v.vref})`, `sortie ${v.vx} (idéal ${v.vxr})`].filter(Boolean).join(' · ') : 'le chrono part à la ligne blanche et s\'arrête au damier';
  $('lcF').textContent = facts[0].toUpperCase() + facts.slice(1); $('lcTip').textContent = !v ? (Math.abs(drK[drill.q].c.r) > .5 ? 'Tu repars en plein virage : le kart file seul une seconde, accompagne-le au volant, puis c\'est toi.' : 'Le kart file seul une seconde, puis c\'est toi.') + ' À la sortie, ton verdict, et le jeu te replace ici.' : v.lost < -.03 ? 'Plus vite que le tour idéal. Refais exactement pareil.' : v.lost < .055 ? 'Très bien, rien à changer. Refais-le pour l\'ancrer.' : v.todo;
  e.style.setProperty('--h', drill.hold + 's'); e.classList.remove('on', 'hold'); void e.offsetWidth; e.classList.add('on', 'hold'); drill.card = true;
}
function drillHud() {
  const u = drill.u, on = drill.t0 >= 0, d = $('delta'); txt('time', on ? fmt(drill.t - drill.t0) : '0,00');
  if (on && drill.t - drill.t0 > .4) { let x = drill.t - drill.t0 - (tHere(ref) - ref.t[u.g0]); if (x > ref.time / 2) x -= ref.time; else if (x < -ref.time / 2) x += ref.time; txt('delta', sgn(x)); d.className = x <= 0 ? 'good' : 'bad'; } else { txt('delta', ' '); d.className = ''; }
  txt('ref', 'Idéal ' + fmt(u.ref)); txt('best', drill.best != null ? 'Toi ' + fmt(drill.best) : 'Toi –'); txt('trk', drill.n ? `${plur(drill.n, 'passage')} · dernier ${sgn(drill.last.lost)}` : u.name);
  if (drill.card && drill.hold <= 0 && drill.t > 1.2) { drill.card = false; $('lap').classList.remove('on', 'hold'); }
}
function drillSum() {
  const l = drill.list, n = l.length, u = drill.u, mean = a => a.reduce((s, x) => s + x, 0) / a.length; if (!n) return `${u.name} en boucle · idéal ${fmt(u.ref)} s · pas encore de passage.`;
  return `${u.name} en boucle · ${plur(n, 'passage')} · ton meilleur ${fmt(drill.best)} s, idéal ${fmt(u.ref)} s · ` + (n >= 6 ? `tes 3 premiers ${sgn(mean(l.slice(0, 3)))} s, tes 3 derniers ${sgn(mean(l.slice(-3)))} s.` : `dernier ${sgn(l[n - 1])} s.`);
}
// L'écran de choix : chaque virage ou enchaînement, ce que tu y perds sur tes derniers tours complets, et ce que tu y as déjà fait en boucle
function drawLoop() {
  const recs = hist.slice(-5), over = (u, r) => { const x = r.t[u.g1] - r.t[u.g0]; return x < 0 ? x + r.time : x; }, rows = drU.map(u => ({ u, m: drOf(u), lost: recs.length ? recs.reduce((s, r) => s + over(u, r), 0) / recs.length - u.ref : null })), w = rows.filter(r => r.lost > .06).sort((a, b) => b.lost - a.lost)[0];
  txt('lpTitle', `Virage en boucle · ${TRACKS[cfg.track].name}`); txt('lpSub', 'Le jeu te pose juste avant le virage, lancé comme dans le tour idéal. Il chronomètre l\'entrée et la sortie, te dit quoi changer, puis te replace aussitôt.' + (recs.length ? '' : ' Boucle un tour complet et le coach te dira lequel travailler en premier.'));
  $('lpList').innerHTML = rows.map(r => `<li><button data-u="${r.u.k}"${drill && drill.u === r.u ? ' class="cur"' : ''}><b>${r.u.name}</b>${r === w ? '<em>Là où tu perds le plus</em>' : ''}<span>Idéal ${fmt(r.u.ref)}\u00a0s${r.lost != null ? ` · tes\u00a0tours ${sgn(r.lost)}\u00a0s` : ''}</span><span>${r.m ? `${plur(r.m.n, 'passage')}, meilleur ${fmt(r.m.best)}\u00a0s` : 'Jamais travaillé'}</span></button></li>`).join('');
}

// ---------- Course en ligne ----------
// Chacun fait rouler son kart sur son téléphone ; les autres sont dessinés comme des fantômes vivants et on se traverse : aucun contact,
// donc rien à arbitrer entre les téléphones. Un salon, c'est un code de 4 lettres sur un canal de diffusion Supabase (net.js).
// Le plus ancien du salon est l'hôte : il choisit la piste et le nombre de tours et donne le départ. Départ arrêté, tous à la même hauteur ;
// le classement se fait au temps de course de chacun, du feu vert à la ligne (le chrono de course ne s'arrête jamais, même en pause).
// On n'envoie ni nom, ni photo, ni poids : seulement le numéro du personnage, que chaque téléphone connaît déjà.
const MPL = 'ABCDEFGHJKLMNPQRSTUVWXYZ', MPLAPS = [3, 5, 8];
let mp = null, race = null, mpErr = '', mpWant = (new URLSearchParams(location.search).get('salon') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const chOf = c => players[c] || GUEST, fmtR = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0').replace('.', ',')}`;
const raceD = () => race ? (lapOn ? race.lapN * T.N + loc.i + loc.f : loc.i + loc.f - T.N) : 0;   // distance parcourue depuis la ligne (négative avant le premier passage)
const mpAll = () => [{ id: mp.id, c: players.findIndex(p => me && p.id === me.id), st: mp.st, born: mp.born, fin: mp.fin, bl: mp.bl, rk: mp.rk, d: raceD(), me: true }, ...mp.peers.values()];
const hostOf = () => { let h = null; for (const p of mpAll()) if (!h || p.born < h.born || (p.born === h.born && p.id < h.id)) h = p; return h; };
const amHost = () => !!mp && hostOf().me === true;
// Cadence d'envoi des positions : elle baisse quand on est nombreux, pour rester loin des 100 messages par seconde de l'offre gratuite
// (un envoi compte, chaque réception aussi) : 10 par seconde à deux, environ 1 par seconde à sept. L'affichage comble les trous.
const mpPeriod = () => { const n = mpAll().filter(p => p.st === 'race').length; return clamp(17 * n * n, 100, 900) * mp.slow; };
function mpHi() { if (!mp || !mp.net.open) return; const o = { id: mp.id, c: mpAll()[0].c, st: mp.st, born: mp.born, rk: mp.rk }; if (mp.fin) { o.fin = mp.fin; o.bl = mp.bl; } if (amHost()) o.cfg = mp.cfg; mp.net.send('hi', o); mp.hiAt = performance.now(); }
function mpJoin(code) {
  mpLeave(); mpErr = ''; mpWant = '';
  mp = { code, id: Math.random().toString(36).slice(2, 6).padEnd(4, 'x'), born: Date.now(), peers: new Map(), cfg: { track: cfg.track, laps: 3 }, st: 'lobby', fin: 0, bl: 0, rk: 0, link: 'connecting', slow: 1, hiAt: 0, last: null };
  const room = mp; room.net = joinRoom(ONLINE.url, ONLINE.key, 'pcb-' + code, { state: s => { if (mp !== room) return; mp.link = s; if (s === 'open') mpHi(); if (state === 'mp') drawMp(); }, msg: (e, p) => { if (mp === room) mpMsg(e, p); }, slow: () => { if (mp === room) mp.slow = Math.min(4, mp.slow * 2); } });
  room.timer = setInterval(() => { if (mp !== room) return; const now = performance.now(); for (const p of [...mp.peers.values()]) if (now - p.seen > 13000) mpDrop(p.id); mpHi(); if (state === 'mp') drawMp(); }, 4000);
}
function mpDrop(id) { const p = mp && mp.peers.get(id); if (!p) return; if (p.kart) { scene.remove(p.kart); p.kart.free(); } mp.peers.delete(id); }
function mpLeave() { if (!mp) return; mp.net.send('bye', { id: mp.id }); clearInterval(mp.timer); for (const id of [...mp.peers.keys()]) mpDrop(id); mp.net.close(); mp = null; race = null; $('cd').hidden = true; }
const mpCfg = c => { const t = c.track | 0, l = c.laps | 0; if (TRACKS[t] && l >= 1 && l <= 20) mp.cfg = { track: t, laps: l }; };
function mpMsg(ev, p) {
  if (!p) return; const id = ev === 'p' ? p[0] : p.id; if (typeof id !== 'string' || id === mp.id || id.length > 8) return;
  if (ev === 'bye') { mpDrop(id); if (state === 'mp') drawMp(); return; }
  let q = mp.peers.get(id); const fresh = !q; if (!q) { if (mp.peers.size >= 11) return; q = { id, c: -1, st: 'lobby', born: Date.now(), fin: 0, bl: 0, rk: 0, s: 0, n: 0, a: 0, v: 0, d: 0, tS: 0, ds: -1, dn: 0, da: 0, kart: null, live: false }; mp.peers.set(id, q); }
  q.seen = performance.now(); if (ev !== 'p' && +p.born) q.born = +p.born;
  if (ev === 'hi') { const c = p.c | 0; if (q.kart && c !== q.c) { scene.remove(q.kart); q.kart.free(); q.kart = null; } q.c = c; q.st = String(p.st); q.rk = +p.rk || 0; q.fin = +p.fin || 0; q.bl = +p.bl || 0; if (p.cfg && hostOf() === q) mpCfg(p.cfg); if (fresh && performance.now() - mp.hiAt > 400) mpHi(); if (state === 'mp') drawMp(); }
  else if (ev === 'p') { q.s = +p[1] || 0; q.n = +p[2] || 0; q.a = +p[3] || 0; q.v = +p[4] || 0; q.d = +p[5] || 0; q.tS = q.seen; }
  else if (ev === 'fin') { q.fin = +p.t || 0; q.bl = +p.bl || 0; q.rk = +p.rk || q.rk; q.st = 'done'; if (state === 'mp') drawMp(); else if (race && q.rk === mp.rk) toast(`${chOf(q.c).name} a fini en ${fmtR(q.fin)}`, 2400); }
  else if (ev === 'cfg') { if (hostOf() === q) { mpCfg(p); if (state === 'mp') drawMp(); } }
  else if (ev === 'go') { if (hostOf() === q && state === 'mp' && mp.st !== 'race') raceStart(p); }
}
function raceStart(g) {
  mpCfg(g); mp.rk = +g.rk || 1; if (cfg.track !== mp.cfg.track) { cfg.track = mp.cfg.track; save(); loadTrack(); }
  for (const p of mp.peers.values()) { p.fin = 0; p.bl = 0; p.d = -START; p.ds = -1; p.tS = 0; p.rk = mp.rk; p.st = 'race'; }   // en attendant leur prochain signe de vie
  mp.st = 'race'; mp.fin = 0; mp.bl = 0; race = { laps: mp.cfg.laps, go: performance.now() + 5000, shown: 9, t0: 0, lapN: 0, done: 0, sendT: 0 };
  demo = false; laps = []; lapNo = 0; lastDebrief = null; spawn();
  // la grille : tous à la même hauteur, côte à côte sur la largeur de la piste (on se traverse, personne ne gêne personne)
  const ids = mpAll().map(p => p.id).sort(), i = T.N - START, n = (T.wl[i] - .7) - (ids.indexOf(mp.id) + .5) / ids.length * (T.wl[i] + T.wr[i] - 1.4);
  car = C.placeKart(T, L, i, .1); car.x = T.x[i] + T.nx[i] * n; car.y = T.y[i] + T.ny[i] * n; car.psi = Math.atan2(T.ty[i], T.tx[i]); car.tb.fill(P.KART.tStart); loc = P.locate(T, car.x, car.y, hint); surf = P.surfaceAt(T, loc); camYaw = car.psi;
  tyreWarm = false; hotT = 0; hotTip = 0; state = 'run'; ui(); initAudio(); tiltGo(); mpHi();
}
function raceFinish() {
  race.done = (performance.now() - race.t0) / 1000; mp.st = 'done'; mp.fin = +race.done.toFixed(2); mp.bl = laps.length ? +Math.min(...laps.map(l => l.time)).toFixed(2) : 0;
  mp.net.send('fin', { id: mp.id, t: mp.fin, bl: mp.bl, rk: mp.rk }); mpHi(); toast(`Arrivée ! ${fmtR(mp.fin)}`, 2600); const r = race; setTimeout(() => { if (race === r && (state === 'run' || state === 'pause')) { race = null; state = 'mp'; ui(); } }, 2600);
}
function raceQuit() { race = null; if (mp) { mp.st = 'lobby'; mp.fin = 0; mpHi(); } $('cd').hidden = true; state = mp ? 'mp' : 'menu'; ui(); }
// À chaque image pendant une course : le compte à rebours, l'envoi de ma position, et les autres karts
function raceFrame(dt, now) {
  if (race.go) { const n = Math.ceil((race.go - now) / 1000); if (n !== race.shown) { race.shown = n; const e = $('cd'); e.textContent = n > 0 ? n : 'Partez !'; e.hidden = false; blip(n > 0 ? 520 : 880, n > 0 ? .1 : .35, .14); if (n <= 0) { race.go = 0; race.t0 = now; setTimeout(() => { e.hidden = true; }, 900); } } }
  if (race.t0 && !race.done && state === 'run' && now - race.sendT >= mpPeriod()) { race.sendT = now; let a = car.psi - Math.atan2(T.ty[loc.i], T.tx[loc.i]); a = Math.atan2(Math.sin(a), Math.cos(a));
    mp.net.send('p', [mp.id, +(loc.i + loc.f).toFixed(2), +loc.n.toFixed(2), +a.toFixed(2), +(Math.hypot(car.u, car.w) * Math.cos(a)).toFixed(1), +raceD().toFixed(1)]); }
  const N = T.N, hold = mpPeriod() * .0015 + .3;
  for (const p of mp.peers.values()) {
    const age = (now - p.tS) / 1000; p.live = p.st === 'race' && p.rk === mp.rk && p.tS > 0 && age < 4; if (!p.live) { if (p.kart) p.kart.visible = false; continue; }
    if (!p.kart) { const ch = chOf(p.c); p.kart = buildRival(ch.color, ch.name); scene.add(p.kart); p.ds = -1; }
    // entre deux positions reçues, le kart continue à sa vitesse le long de la piste ; l'écart est rattrapé en douceur à la position suivante
    const est = p.s + p.v * Math.min(age, hold) / T.ds; if (p.ds < 0) { p.ds = est; p.dn = p.n; p.da = p.a; } else { if (age < hold) p.ds += p.v * dt / T.ds; const e = ((est - p.ds) % N + N + N / 2) % N - N / 2; if (Math.abs(e) > 25) p.ds = est; else p.ds += e * Math.min(1, dt * 4); p.dn += (p.n - p.dn) * Math.min(1, dt * 5); p.da += (p.a - p.da) * Math.min(1, dt * 5); }
    p.ds = (p.ds % N + N) % N; const i0 = Math.floor(p.ds) % N, f = p.ds - Math.floor(p.ds), i1 = (i0 + 1) % N, mix = A => A[i0] + (A[i1] - A[i0]) * f;
    p.x = mix(T.x) + mix(T.nx) * p.dn; p.y = mix(T.y) + mix(T.ny) * p.dn; p.kart.pose(p.x, p.y, zAt(i0, f) + .02, Math.atan2(mix(T.ty), mix(T.tx)) + p.da); p.kart.fade(clamp((4 - age) / 2, 0, 1)); p.kart.visible = Math.hypot(p.x - car.x, p.y - car.y) > 1.6;
  }
}
// Le salon : qui est là, le classement de la dernière course, et pour l'hôte le choix de la piste et le départ
function drawMp() {
  $('mpHome').hidden = !!mp; $('mpRoom').hidden = !mp; $('mpQuit').textContent = mp ? 'Quitter le salon' : 'Fermer'; $('mpMsg').textContent = mpErr;
  if (!mp) { $('mpTitle').textContent = 'Course en ligne'; $('mpSub').textContent = online ? 'Jusqu\'à 7 pilotes, chacun sur son téléphone.' : 'Indisponible : le jeu n\'est pas relié au serveur.'; if (mpWant && !$('mpCode').value) $('mpCode').value = mpWant; return; }
  const all = mpAll(), host = hostOf(), iHost = host.me === true, lapOf = p => Math.max(1, Math.min(mp.cfg.laps, Math.floor(p.d / T.N) + 1));
  const inR = p => p.rk === mp.rk && mp.rk, key = p => inR(p) && p.fin ? p.fin : inR(p) && p.st === 'race' ? 1e6 - p.d : 2e6 + (p.born % 1e6) / 1e6; all.sort((a, b) => key(a) - key(b));
  $('mpTitle').textContent = `Salon ${mp.code}`; $('mpSub').textContent = mp.link === 'open' ? `${all.length} pilote${all.length > 1 ? 's' : ''} dans le salon. Donne ce code aux autres.` : mp.link === 'refused' ? 'Le serveur refuse la connexion.' : 'Connexion en cours…';
  let rank = 0; $('mpList').innerHTML = all.map(p => { const ch = p.me ? me : chOf(p.c), fin = inR(p) && p.fin; return `<li${p.me ? ' class="me"' : ''}><i>${fin ? ++rank : ''}</i><img src="${ch.src}" alt="" style="border-color:${ch.color}"><b>${p.me ? acct.name : ch.name}${p.id === host.id ? ' <small>hôte</small>' : ''}</b><small>${fin && p.bl ? 'meilleur tour ' + fmt(p.bl) : ''}</small><span>${fin ? fmtR(p.fin) : p.st === 'race' ? (inR(p) ? `en course, tour ${lapOf(p)}/${mp.cfg.laps}` : 'en course') : 'prêt'}</span></li>`; }).join('');
  const busy = all.filter(p => !p.me && p.st === 'race').length;
  $('mpHostBox').hidden = !iHost; $('mpGo').hidden = !iHost; $('mpGo').disabled = mp.link !== 'open';
  if (iHost) { $('mpTrack').innerHTML = TRACKS.map((t, k) => `<button data-mt="${k}" aria-pressed="${k === mp.cfg.track}">${t.name}</button>`).join(''); $('mpLaps').innerHTML = MPLAPS.map(l => `<button data-ml="${l}" aria-pressed="${l === mp.cfg.laps}">${l} tours</button>`).join(''); }
  $('mpWait').textContent = iHost ? (busy ? `${busy} pilote${busy > 1 ? 's' : ''} encore en course : ils ne prendront pas ce départ.` : all.length < 2 ? 'Tu es seul pour l\'instant : invite les autres, ou pars pour un essai.' : 'Tout le monde est là ? Donne le départ.') : `${chOf(host.c).name} choisit et donne le départ : ${TRACKS[mp.cfg.track].name}, ${mp.cfg.laps} tours. Reste sur cet écran.`;
}
function mpShare() {
  const url = `${location.origin}${location.pathname}?salon=${mp.code}`, text = `Course de karting : rejoins le salon ${mp.code}`, done = s => { mpErr = s; drawMp(); };
  if (navigator.share) navigator.share({ title: 'Porsche Club Bretagne Simulator', text, url }).catch(() => { }); else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => done('Lien copié : colle-le dans un message.'), () => done(`Code du salon : ${mp.code}`)); else done(`Code du salon : ${mp.code}`);
}

// ---------- Partie ----------
let car, hint, rec, lapT, lapOn, valid, lapNo, laps = [], offT, lastDebrief = null, lastRec = null, dem = { steer: 0, thr: 0, brk: 0 }, acts = [], lineHit = 0, lineTot = 0, loc, surf, stuck = 0;
const START = 34;
function spawn(at) {
  if (drill) drillStop(); const old = car, i = at ?? T.N - START; car = C.placeKart(T, L, i, at == null ? Math.min(L.v[i], 9) : 3); if (at != null && old?.tb) { car.tb = old.tb; car.tf = old.tf; } /* remis en piste : les pneus gardent leur température */ hint = i; loc = P.locate(T, car.x, car.y, hint); surf = P.surfaceAt(T, loc); lapOn = false; lapT = 0; rec = C.newRec(T.N); valid = true; offT = 0; stuck = 0; lineHit = lineTot = 0; curSec = 0; camYaw = car.psi; dem.steer = dem.thr = dem.brk = 0; zone = null; cueR = null;
}
function start(isDemo) {
  demo = isDemo; laps = []; lapNo = 0; lastDebrief = null; spawn(); if (!isDemo) car.tb.fill(P.KART.tStart); tyreWarm = isDemo; hotT = 0; hotTip = 0; state = 'run'; ui(); initAudio(); tiltGo(); toast(isDemo ? 'Démo : observe où et quand il freine' : cfg.ghost === 'track' && !trackGhost() ? 'Pas encore de record sur cette piste : pas de fantôme à battre' : 'Tour de lancement, pneus froids : ça accroche moins au début', 3600);
}
const inp = { steer: 0, thr: 0, brk: 0 }, keys = {};
function tick() {
  if (drill && drill.hold > 0) { drill.hold -= DT; return; }   /* virage en boucle : le temps de lire le verdict, le kart attend */
  let want;
  if (demo || state === 'menu' || robot) { want = P.autopilot(T, L, car, loc); if (robot === 2 && ref.brk[(loc.i + 6) % T.N] > .2 && ref.brk[loc.i] <= .2) want = { steer: want.steer, thr: 0, brk: .6 }; }   /* robot : mise au point, le pilote automatique roule à ta place (2 : il freine trop tôt) */
  else {
    const ks = (keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0);
    want = { steer: ks || (+cfg.tilt ? tiltSteer : inp.steer), thr: keys.ArrowUp || keys.KeyW ? 1 : inp.thr, brk: keys.Space ? 1 : keys.ArrowDown || keys.KeyS ? P.KART.brakeLock - .03 : inp.brk };   // au clavier : flèche = freinage fort sans bloquer, espace = à fond
    if (+cfg.auto) want.thr = want.brk > .05 ? 0 : 1; // gaz automatique : à fond tant qu'on ne freine pas
    if (drill && drill.t < drill.fade) { const a = P.autopilot(T, L, car, loc), k = clamp((drill.t - .3) / (drill.fade - .3), 0, 1); for (const f of ['steer', 'thr', 'brk']) want[f] = a[f] + (want[f] - a[f]) * k; }   /* passage de relais : le kart repart sur sa lancée, puis c'est toi */
  }
  const r = (a, b, up, dn) => a + clamp(b - a, -dn * DT, up * DT);
  dem.steer = keys.ArrowLeft || keys.ArrowRight || keys.KeyA || keys.KeyD ? r(dem.steer, want.steer, 3.2, 3.2) : want.steer; dem.thr = r(dem.thr, want.thr, 7, 12); dem.brk = r(dem.brk, want.brk, 6, 12);
  P.stepKart(car, dem, DT, surf);
  loc = P.locate(T, car.x, car.y, hint); const hit = P.collide(T, car, loc); if (hit > 1.2) thump(hit);
  surf = P.surfaceAt(T, loc); if (lapOn) lapT += DT; runT += DT; if (drill) drill.t += DT;
  if (state === 'run' && !demo) { let e = car.psi - Math.atan2(T.ty[loc.i], T.tx[loc.i]); if (Math.cos(e) < -.2 && Math.hypot(car.u, car.w) < 2.5) { if (++stuck === 200) toast('Tête-à-queue : touche la flèche ronde pour repartir', 3500); } else stuck = 0; }
  // un tour compte toujours, même en coupant ou en sortant de la piste
  if (loc.i !== hint) {
    const fwd = (loc.i - hint + T.N) % T.N < T.N / 2, V = Math.hypot(car.u, car.w);
    if (drill) drillStep(V, fwd);
    else if (fwd) {
      if (hint > T.N * .8 && loc.i < T.N * .2) lapDone();
      if (state === 'run' && !demo) zoneStep();
      if (lapOn) { C.sample(rec, hint, loc.i, T.N, { t: lapT, v: V, n: loc.n, thr: dem.thr, brk: dem.brk, st: dem.steer }); lineTot++; if (Math.abs(loc.n - L.off[loc.i]) < .75) lineHit++; const k = secOf[loc.i]; if (k !== curSec) { if (k === curSec + 1) secDone(curSec, rec.t[secs[curSec].b]); curSec = k; } }
    }
    hint = loc.i;
  }
  if (drill && drill.t > drill.u.ref * 2 + drill.u.lead + 6) { drillPlace(1.2); $('lap').classList.remove('on', 'hold'); toast('Trop long : on reprend ce passage', 1800); }
}
function lapDone() {
  // instant exact du passage sur la ligne
  const over = clamp(loc.s / Math.max(2, car.u), 0, DT);
  if (lapOn && rec.full >= T.N - 4) {
    rec.time = lapT - over; if (state === 'run' && !demo) {
      secDone(secs.length - 1, rec.time);
      const time = rec.time, pr = valid && (!best || time < best.time), tb = trackBest(), tr = pr && !acct.guest && (!tb || time < tb.time), d = C.debrief(T, L, corners, rec, tgt, secs), w = worst(rec, d); let ns = false;
      if (time < ref.time * 2.5) { hist.push(rec); if (hist.length > 20) hist.shift(); saveHist(); ns = keepSecs(rec); if (ns) { saveSecs(); retarget(); } } lastRec = rec; lastDebrief = { d, time, valid, pr, tr, line: Math.round(100 * lineHit / Math.max(1, lineTot)), n: ++lapNo }; laps.push({ time, valid });
      if (pr) { best = rec; tgMemo = undefined; const q = a => Array.from(a, v => +v.toFixed(3)); store.set(bestKey(acct), { time, t: q(rec.t), v: q(rec.v), n: q(rec.n), thr: q(rec.thr), brk: q(rec.brk), st: q(rec.st) }); }
      if (pr || ns) sync(); lapCard(lastDebrief, w);
    }
  }
  if (race && race.t0 && !race.done && state === 'run') { if (lapOn) race.lapN++; if (race.lapN >= race.laps) raceFinish(); else if (lapOn) toast(race.lapN === race.laps - 1 ? 'Dernier tour !' : `Tour ${race.lapN + 1} sur ${race.laps}`, 1800); }
  lapOn = true; lapT = over; rec = C.newRec(T.N); valid = true; lineHit = lineTot = 0; curSec = 0;
}
// ---------- Historique des tours (pour le coach) : les 20 derniers, par compte, piste et sens ----------
let hist = [], span = 5, zoomC = null;
const HV = 2, SC = [200, 100, 100, 100, 100, 100], histKey = () => `laps.${acct.id}.${cfg.track}.${cfg.rev}`, fields = r => [r.t, r.v, r.n, r.thr, r.brk, r.st];
function pack(r, N = T.N) { const a = new Int16Array(N * 6); fields(r).forEach((f, k) => { for (let i = 0; i < N; i++) a[k * N + i] = Math.round(clamp(f[i] * SC[k], -32000, 32000)); }); const u = new Uint8Array(a.buffer); let o = ''; for (let i = 0; i < u.length; i += 4096) o += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(o); }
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
  const sk = Math.max(car.rumble, car.grass * .7 * clamp(v / 6, 0, 1)), now = performance.now(), shake = sk > .02 && state === 'run' ? (Math.sin(now * .09) + Math.sin(now * .147)) * .006 * sk : 0;   // vibreur, herbe : ça secoue
  const slip = Math.atan2(car.w, Math.max(3, car.u)); let e = car.psi + slip * .6 + car.r * .09 - camYaw; e = Math.atan2(Math.sin(e), Math.cos(e)); camYaw += e * Math.min(1, dt * 7.5);
  if (cfg.view === 'top') { cam.fov = 50; cam.up.set(Math.cos(camYaw), 0, -Math.sin(camYaw)); cam.position.set(car.x + Math.cos(camYaw) * 6, z + 30, -(car.y + Math.sin(camYaw) * 6)); cam.lookAt(cam.position.x, 0, cam.position.z); }
  else if (cfg.view === 'helmet') { cam.up.set(0, 1, 0); cam.fov = window.__fov || 70; const c = Math.cos(car.psi), s = Math.sin(car.psi), a = car.psi + clamp(car.r * .22, -.4, .4), hx = .26 + clamp(car.ax, -8, 3) * .011, hy = clamp(car.ay, -12, 12) * .0035;   // la tête part en avant au freinage et vers l'extérieur en appui
    cam.position.set(car.x - c * hx + s * hy, z + 1.02 + shake, -(car.y - s * hx - c * hy)); cam.lookAt(cam.position.x + Math.cos(a) * 10, z - (window.__look ?? 1) + zLook(10) * .5 + clamp(car.ax, -8, 3) * .035, cam.position.z - Math.sin(a) * 10); cam.rotateZ(-clamp(car.ay, -12, 12) * .0032); }
  else { cam.up.set(0, 1, 0); cam.fov = 58 + v * .35; const c = Math.cos(camYaw), s = Math.sin(camYaw), zb = zAt((loc.i - 4 + T.N) % T.N, 0); camP.set(car.x - c * 3.4, Math.max(z, zb * .6 + z * .4) + 2.15 + shake * .5, -(car.y - s * 3.7)); cam.position.copy(camP); look.set(car.x + c * 6.5, z + .15 + zLook(8) * .5, -(car.y + s * 6.5)); cam.lookAt(look); }
  cam.updateProjectionMatrix();
}
const zLook = d => T.z[(loc.i + d) % T.N] - T.z[loc.i];
const AHEAD = 85;
function paint() {
  const show = demo || state === 'menu' ? 'learn' : cfg.mode, bare = show === 'race' || show === 'marks'; lineMesh.visible = !bare; world.marks.visible = show !== 'race'; if (marksKey !== show) { marksKey = show; setMarks(show); } if (bare && !demo) { C.actions(T, L, loc.i, Math.max(3, Math.hypot(car.u, car.w)), 6, acts); return; }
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
  let g = demo ? null : cfg.ghost === 'ideal' ? ref : cfg.ghost === 'best' ? best : cfg.ghost === 'track' ? trackGhost() : null;
  if (drill) { g = cfg.ghost === 'none' ? null : ref; t = (ref.t[drill.u.i0] + drill.t) % ref.time; ghost.visible = !!g && drill.hold <= 0; }   /* en boucle : toujours le tour idéal, parti du même point au même instant */
  else ghost.visible = !!g && !race && state !== 'menu' && lapOn && t < g.time - .05;
  if (!ghost.visible) return;
  let a = 0, b = T.N - 1; while (b - a > 1) { const m = (a + b) >> 1; g.t[m] <= t ? a = m : b = m; }
  const f = clamp((t - g.t[a]) / Math.max(1e-4, g.t[b] - g.t[a]), 0, 1), at = i => [T.x[i] + T.nx[i] * g.n[i], T.y[i] + T.ny[i] * g.n[i]], p = at(a), q = at(b), dist = Math.hypot(q[0] - car.x, q[1] - car.y);
  if (dist < 4) { ghost.visible = false; return; }
  ghost.pose(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, zAt(a, 0), Math.atan2(q[1] - p[1], q[0] - p[0]));
}
let mapPath = null;
function mapXY(w, h, pad) { const x0 = Math.min(...T.x), x1 = Math.max(...T.x), y0 = Math.min(...T.y), y1 = Math.max(...T.y), k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0)), ox = (w - k * (x1 - x0)) / 2, oy = (h - k * (y1 - y0)) / 2; const f = (x, y) => [ox + (x - x0) * k, oy + (y1 - y) * k]; f.k = k; return f; }
function canvas(el) { const r = Math.min(devicePixelRatio || 1, 3), w = el.clientWidth, h = el.clientHeight; if (el.width !== Math.round(w * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); } const g = el.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
function minimap() {
  const el = $('map'), [g, w, h] = canvas(el); if (!w) return; if (!mapPath || mapPath.w !== w) { const f = mapXY(w, h, 6), p = new Path2D(); for (let i = 0; i < T.N; i += 2) { const q = f(T.x[i], T.y[i]); i ? p.lineTo(...q) : p.moveTo(...q); } p.closePath(); mapPath = { w, f, p }; }
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,21,26,.6)'; g.lineWidth = 6; g.stroke(mapPath.p); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(mapPath.p);
  if (drill) { if (drill.mw !== w) { const p = new Path2D(), u = drill.u; for (let q = 0, n = (u.g1 - u.g0 + T.N) % T.N; q <= n; q++) { const i = (u.g0 + q) % T.N, z = mapPath.f(T.x[i], T.y[i]); q ? p.lineTo(...z) : p.moveTo(...z); } drill.mp = p; drill.mw = w; } g.strokeStyle = '#ffd21a'; g.lineWidth = 3; g.stroke(drill.mp); }   /* la portion chronométrée */
  const dot = (x, y, c) => { const q = mapPath.f(x, y); g.fillStyle = c; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); };
  if (ghost.visible) dot(ghost.position.x, -ghost.position.z, '#2f7bff'); if (race && mp) for (const p of mp.peers.values()) if (p.live && p.x != null) dot(p.x, p.y, chOf(p.c).color); dot(car.x, car.y, '#d6281f');
}
const txt = (id, s) => { const e = $(id); if (e._t !== s) { e._t = s; e.textContent = s; } };
let hudN = 0;
function hud() {
  const v = Math.hypot(car.u, car.w); txt('spd', String(Math.round(v * 3.6)));
  const a = Math.max(acts[0] || 0, acts[1] || 0, acts[2] || 0), s = $('act'), on = demo || (cfg.mode !== 'race' && cfg.mode !== 'marks'); s.hidden = !on; if (on) { if (s.dataset.a != a) s.dataset.a = a; txt('act', ['Gaz', 'Lève', 'Freine'][a]); }
  $('pg').style.setProperty('--f', dem.brk > .05 ? 0 : dem.thr); { const f = brakeFill(dem.brk); $('pb').style.setProperty('--f', f); $('pl').style.setProperty('--f', f); } { const k = car.lock > .5 && !demo; if (k !== lockOn) { lockOn = k; $('pb').classList.toggle('lock', k); $('pl').classList.toggle('lock', k); } if (k && state === 'run') { if ((lockT += 1 / 60) > .45 && lockTip < 2 && surf.out < 0) { lockTip++; lockT = -8; toast('Roues arrière bloquées : freine moins haut sur la pédale', 3200); } } else if (lockT > 0) lockT = 0; } { const as = !!drill && (drill.hold > 0 || drill.t < drill.fade); if (demo || as) $('knob').style.transform = `translateX(${-dem.steer * 52}px)`; else if (drill && drill.kn) $('knob').style.transform = inp.steer ? `translateX(${knobX * 52}px)` : ''; if (drill) drill.kn = as; }   /* en boucle, tant que le kart file seul, le manche montre ce qu'il fait */
  if (++hudN % 4) return;
  if (!(hudN % 16)) { const K = P.KART, E = tyEls ||= [...$('tyres').children]; let cold = 0, hot = 0;   // pneus : bleu = froid, vert = en température, orange puis rouge = surchauffe
    for (let i = 0; i < 4; i++) { const b = car.tb[i], sf = b + car.tf[i], k = sf > K.tHi + 8 ? 4 : sf > K.tHi - 5 ? 3 : b < K.tLo - 10 ? 0 : b < K.tLo ? 1 : 2; if (k < 2) cold++; if (k > 3) hot++; if (E[i]._k !== k) { E[i]._k = k; E[i].dataset.t = k; } }
    if (state === 'run' && !demo) { if (!tyreWarm && cold < 2) { tyreWarm = true; toast('Pneus en température', 2200); } hotT = hot ? hotT + 1 : 0; if (hotT > 3 && hotTip < 2) { hotTip++; hotT = -40; toast('Pneus en surchauffe : tu glisses trop, ils accrochent moins', 3400); } } }
  minimap(); if (!drill) txt('time', lapOn ? fmt(lapT) : '0,00');
  { const e = $('pos'), on = !!(race && mp); if (on) { const d = raceD(), all = mpAll().filter(p => p.rk === mp.rk && p.st !== 'lobby'), rank = 1 + all.filter(p => !p.me && (p.fin ? true : p.d > d)).length; txt('pos', `${rank}${rank === 1 ? 'er' : 'e'} sur ${all.length} · tour ${Math.min(race.laps, race.lapN + 1)}/${race.laps}`); } if (e.hidden === on) e.hidden = !on; }
  { const on = cfg.mode === 'marks' && !demo && state === 'run', q = on ? cue.list[cue.at[loc.i]] : null, r = on && cueR && runT < cueR.until ? cueR : null, s = q && lvOf(q.k) < 2 ? `V${q.k + 1} · ${q.s}` : '', e = $('cue'); txt('cueT', s); if (q && e.dataset.w !== q.w) e.dataset.w = q.w; txt('cueR', r ? r.s : ''); $('cueR').className = r ? (r.ok ? 'ok' : 'ko') : ''; const h = !s && !r; if (e.hidden !== h) e.hidden = h; }
  if (drill) { drillHud(); return; }
  const R = cfg.mode === 'race' && best && !demo ? best : ref, d = $('delta'); if (lapOn && lapT > .5 && !demo) { const x = lapT - tHere(R); txt('delta', sgn(x)); d.className = x <= 0 ? 'good' : 'bad'; } else { txt('delta', demo ? 'Démo' : ' '); d.className = ''; }
  txt('ref', (R === ref ? 'Idéal ' : 'Cible ') + fmt(R.time)); txt('best', best ? 'Toi ' + fmt(best.time) : 'Toi –'); if (!(hudN % 60) || !$('trk')._t) { const tb = trackBest(); txt('trk', tb ? `Piste ${fmt(tb.time)} ${tb.p.name}` : 'Piste –'); }
}
let toastT = 0; function toast(s, ms) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
let cardT = 0; function lapCard(q, w) {
  $('lcF').textContent = ''; $('lap').classList.remove('hold'); $('lcTime').textContent = fmt(q.time); $('lcD').textContent = q.valid ? sgn(q.time - ref.time) + ' s sur l\'idéal' : 'Tour non compté'; $('lcM').textContent = q.tr ? 'Record de la piste !' : q.pr ? 'Record personnel' : medal(q.time) && q.valid ? medal(q.time) : ''; $('lcTip').textContent = w && w.lost > .06 ? `${w.s.name}${w.c && w.s.cs.length > 1 ? ', ' + w.c.c.name.toLowerCase() : ''} (${sgn(w.lost)} s) : ${w.c ? w.c.todo : 'garde plus de vitesse.'}` : `Tour parfait ou presque. Bravo ${acct.name} !`;
  $('lap').classList.add('on'); clearTimeout(cardT); cardT = setTimeout(() => $('lap').classList.remove('on'), 6500); beep(q.pr);
}

// ---------- Coach : tes derniers tours, section par section, face au plus rapide de chaque section ----------
function drawDebrief() {
  const X = dbx(), { tgt, mine, exs } = X, all = X.recs.length, n = Math.min(span || all, all), recs = X.recs.slice(-n), li = $('dbList'), N = T.N;
  document.querySelectorAll('#dbRef button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.r === irlRef)));
  document.querySelectorAll('#dbSpan button').forEach(b => { const v = +b.dataset.n; b.setAttribute('aria-pressed', String(v === span)); b.disabled = v > 1 && all < 2; });
  const [g, w, h] = canvas($('dbMap')); $('dbZoom').hidden = zoomC == null; $('dbDrill').hidden = zoomC == null || back === 'irl' || !!race || !drU.some(u => u.k === zoomC); $('dbKey').hidden = zoomC != null || !n; $('dbKeyZ').hidden = zoomC == null;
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
  app.dataset.s = state; app.classList.toggle('demo', demo); for (const [id, s] of [['gate', 'gate'], ['players', 'players'], ['login', 'login'], ['board', 'board'], ['menu', 'menu'], ['debrief', 'debrief'], ['help', 'help'], ['irl', 'irl'], ['irlRec', 'irlrec'], ['marksP', 'marks'], ['mp', 'mp'], ['kgAsk', 'kg'], ['loopP', 'loop']]) $(id).hidden = state !== s; app.classList.toggle('drill', !!drill); $('toDb').hidden = !!drill; $('drOther').hidden = !drill; $('drSum').hidden = !drill || state !== 'pause'; if (drill) txt('drSum', drillSum()); if (state === 'loop') drawLoop(); if (state !== 'players' && state !== 'kg') stage.stop(); if (state === 'kg') drawKg(); $('marksB').hidden = cfg.mode !== 'marks'; $('mPlace').hidden = cfg.mode === 'marks'; $('again').hidden = !!race || !!drill; $('quit').textContent = race ? 'Quitter la course' : 'Menu'; if (state === 'mp') drawMp(); if (state === 'marks') drawMarks(); { const d = lv.filter(x => x[0] === 2).length; txt('marksN', `${d} acquis sur ${lv.length}`); } $('dbRef').hidden = back !== 'irl'; $('dbSpan').hidden = back === 'irl'; $('dbClose').textContent = back === 'irl' ? 'Retour' : 'Rouler'; $('pause').hidden = state !== 'pause' && state !== 'prefs'; $('hud').hidden = state !== 'run' && state !== 'pause';
  app.classList.toggle('tilt', !!+cfg.tilt); app.classList.toggle('auto', !!+cfg.auto); $('setMsg').textContent = ''; txt('kgV', kgOf() + ' kg');
  $('fsHelp').hidden = true; $('lap').classList.remove('on', 'hold'); if (state !== 'run') { $('toast').classList.remove('on'); inp.steer = inp.thr = inp.brk = 0; touches.clear(); $('knob').style.transform = ''; $('sec').className = ''; for (const id of ['pg', 'pb', 'pl']) $(id).classList.remove('on'); }
  $('toDb').disabled = !hist.length; kart.cockpit(cfg.view === 'helmet' && state !== 'menu'); document.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', String(cfg[b.dataset.k]) === b.dataset.v)); for (const [id, v] of [['ref', 'ideal'], ['best', 'best'], ['trk', 'track']]) $(id).classList.toggle('gh', drill ? v === 'ideal' && cfg.ghost !== 'none' : cfg.ghost === v); if (state === 'debrief') drawDebrief(); if (state === 'irl') drawIrl(); if (engine) engine.master.gain.setTargetAtTime(state === 'run' && +cfg.sound ? .5 : 0, engine.ctx.currentTime, .05);
}
const PLACE = { 'Lohéac': 'Lohéac, Les Clos d\'Ahaut', 'Roazhon': 'Roazhon, piste couverte' };
function menuTexts() { const nm = TRACKS[cfg.track].name; $('mPlace').textContent = PLACE[nm] || nm; $('mInfo').textContent = `${Math.round(T.L)} m, ${corners.length} virages, ${T.bridge ? 'un pont' : 'à plat sous la halle'}. Tour idéal ${fmt(ref.time)} s pour ${P.DRIVER.kg} kg.`; $('mBest').textContent = (best ? `Toi : ${fmt(best.time)} s. ` : 'Pas encore de temps. ') + (me && trackBest() ? `Piste : ${fmt(trackBest().time)} s (${trackBest().p.name}).` : ''); }

// ---------- Mot de passe et joueurs ----------
// Noms et photos sont chiffrés : le bon mot de passe est celui qui les déchiffre.
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let pubs = [];
async function unlock(pw) {
  const r = await fetch('players.json'); if (!r.ok) throw new Error('réseau'); const f = await r.json(), S = crypto.subtle, k = await S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(f.s), iterations: f.n }, await S.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let d; try { d = await S.decrypt({ name: 'AES-GCM', iv: bytes(f.i) }, k, bytes(f.d)); } catch { return false; }
  gateKey = k;
  const o = JSON.parse(new TextDecoder().decode(d)); players = o.players || o; pubs = (o.pubs || []).map(b => 'data:image/jpeg;base64,' + b); world.setAds(pubs); if (o.club) { $('pClub').src = 'data:image/jpeg;base64,' + o.club; $('pClub').hidden = false; } for (const p of players) p.src = 'data:image/jpeg;base64,' + p.img; return true;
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
// Le neuvième choix : un invité, sans compte ni mot de passe. Ses tours sont gardés sur l'appareil comme ceux des autres.
const GUEST = { id: 'invite', name: 'Invité', nick: 'Sans compte', num: 0, color: '#5b6068', helmet: '#f2f1ec', pitch: 1, guest: true };
{ const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#5b6068'; g.fillRect(0, 0, 256, 256);   // son portrait : un casque blanc, visière baissée
  g.fillStyle = '#eceae4'; g.beginPath(); g.ellipse(128, 134, 86, 94, 0, 0, 7); g.fill(); g.fillStyle = '#d6281f'; g.fillRect(119, 40, 18, 46);
  g.fillStyle = '#17181b'; g.beginPath(); g.ellipse(128, 126, 72, 32, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.ellipse(102, 114, 30, 7, -.12, 0, 7); g.fill(); GUEST.src = c.toDataURL('image/jpeg', .85); }
const everyone = () => [...players, GUEST];
function drawPlayers() {
  const open = acct && !acct.guest ? acct.id : ''; $('acctB').hidden = !open; $('pMsg').textContent = pMsg;
  $('pList').replaceChildren(...everyone().map((p, i) => { const b = document.createElement('button'), im = new Image(), h = document.createElement('b'), k = document.createElement('span'), t = document.createElement('span'), w = document.createElement('div'); b.dataset.p = i; b.style.setProperty('--c', p.color); im.src = p.src; im.alt = ''; w.className = 'fig'; w.append(im); k.className = 'nick'; h.textContent = p.name; k.textContent = p.nick; t.className = 'rec';
    t.textContent = p.guest ? 'Entrée libre' : open === p.id ? 'C\'est toi' : accOf(p.id) || mailOf(p.id) || taken.includes(p.id) ? 'Mot de passe' : 'À créer'; b.append(w, h, k, t); b.setAttribute('aria-pressed', String(acct?.id === p.id)); return b; }));
  if (state === 'players') $('pList').classList.toggle('three', !!stage.show($('pWrap'), everyone().map((p, i) => ({ p, el: $('pList').children[i].firstChild }))));   /* les pilotes en pied, qui tournent sur leur socle */
}
// ---------- Comptes : un par personnage (adresse e-mail et mot de passe), plus un invité sans mot de passe ----------
// Le mot de passe ne quitte jamais le téléphone : on n'en garde et on n'en envoie qu'une empreinte (k).
// Sans base en ligne (config.js vide), les comptes vivent sur l'appareil. Avec elle, ils sont reliés à Supabase Auth :
// un personnage ne peut être pris que par un seul compte, et un mot de passe oublié se refait par un lien reçu par e-mail.
// L'adresse e-mail n'est demandée qu'à la création : rien ne permet ensuite de la changer.
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
async function pwHash(pw, salt) { const S = crypto.subtle; return b64(await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100000 }, await S.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']), 256)); }
const cap = s => s.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
// acct.<personnage> = { k, email, pend } ; pend = 1 : pas encore créé dans la base, 2 : créé, en attente de confirmation de l'adresse ; clash : le personnage y appartient à un autre compte
const accOf = id => { const a = store.get('acct.' + id, null); return a && a.k && a.email ? a : null; }, mailOf = id => store.get('acct.' + id, null)?.email || '';
const mask = e => e.replace(/^(.)[^@]*/, '$1•••');
let taken = store.get('taken', []), lg = null, pMsg = '', stale = false;
// Passage à « un compte par personnage » : les temps d'un ancien compte au prénom libre vont au personnage qu'il utilisait.
function migrate() {
  if (store.get('v3', 0)) return; store.set('v3', 1); const ids = new Set(players.map(p => p.id)), P = 'corde.';
  // Roazhon a été recalée sur les records réels (376 m) : les temps faits sur l'ancien tracé ne comptent plus
  for (const key of Object.keys(localStorage)) if (/^corde\.(best|laps|sec)\.[^.]+\.1\.|^corde\.remoteSec\.1\./.test(key)) localStorage.removeItem(key);
  const K = Object.keys(localStorage);
  for (const a of store.get('accts', [])) { const to = store.get('char.' + a.id, ''); localStorage.removeItem(P + 'char.' + a.id); if (ids.has(a.id)) continue; localStorage.removeItem(P + 'acct.' + a.id);
    for (const key of K) for (const kind of ['best', 'laps', 'sec', 'irl']) { const pre = `${P}${kind}.${a.id}.`; if (!key.startsWith(pre)) continue; const nk = `${P}${kind}.${to}.` + key.slice(pre.length), v = localStorage.getItem(key), cur = localStorage.getItem(nk); let take = ids.has(to) && cur == null;
      if (!take && ids.has(to) && kind === 'best') { try { take = JSON.parse(v).time < JSON.parse(cur).time; } catch { } } localStorage.removeItem(key); if (take) try { localStorage.setItem(nk, v); } catch { } } }   // on déplace : l'ancienne clé est retirée d'abord, pour ne pas saturer le stockage
  for (const k of ['accts', 'remoteAv', 'remote']) localStorage.removeItem(P + k); remote = {};
  store.set('session', null); store.set('key', '');
}
// Remise à zéro générale des records (demandée le 23 décembre 2026, après la refonte de la physique) : au premier lancement de cette
// version, les records, sections et tours gardés sur l'appareil sont mis de côté (clés corde.old.*, pas effacés) et tout le monde repart
// de zéro, invité compris. Pour une nouvelle remise à zéro : monter EPOCH, publier, puis suivre la note en bas de outils/base.sql.
// La base refuse les temps d'une autre époque : un téléphone resté sur une vieille version ne peut pas y remettre d'anciens records.
const EPOCH = 1;
function resetAll() {
  if (store.get('epoch', 0) >= EPOCH) return; const P = 'corde.', K = Object.keys(localStorage);
  for (const k of K) if (k.startsWith(P + 'old.')) localStorage.removeItem(k);
  for (const k of K) { if (/^corde\.(best|laps|sec)\./.test(k)) { const v = localStorage.getItem(k); localStorage.removeItem(k); try { localStorage.setItem(P + 'old.' + k.slice(P.length), v); } catch { } } else if (/^corde\.(remote$|remoteSec\.|remoteRec\.)/.test(k)) localStorage.removeItem(k); }
  remote = {}; remoteSecRead(null); remoteRecRead(null); store.set('epoch', EPOCH);
}
// après le mot de passe du jeu : session déjà ouverte sur cet appareil, sinon « Qui es-tu ? »
function resume() {
  migrate(); resetAll(); if (recov) return recovery(); if (recovErr) { const m = recovErr; recovErr = ''; return who(m); }
  const q = store.get('session', null), c = q && everyone().find(p => p.id === q.id), a = c && !c.guest && accOf(c.id);
  if (c && (c.guest || (a && a.k === store.get('key', '')))) enterAs(c); else who();
}
function who(msg = '') { pMsg = msg; state = 'players'; drawPlayers(); ui(); rpc('corde_taken', {}).then(r => { if (Array.isArray(r)) { taken = r.map(String); store.set('taken', taken); if (state === 'players') drawPlayers(); } }); }
function enterAs(c) { acct = { id: c.id, name: c.name, guest: !!c.guest }; store.set('session', acct); if (c.guest) { store.set('key', ''); store.set('guest', 1); tok = null; } pick(c); }
function logout(msg) { store.set('session', null); store.set('key', ''); tok = null; acct = null; me = null; best = null; tgMemo = undefined; hist = []; loadSecs(); who(typeof msg === 'string' ? msg : ''); }
// un personnage : sa session si elle est ouverte, sinon son mot de passe (ou la création de son compte) ; l'invité entre directement
function choose(c) { if (c.guest || acct?.id === c.id) return enterAs(c); lg = { c, mode: accOf(c.id) || mailOf(c.id) || taken.includes(c.id) ? 'login' : 'create' }; openLogin(); }
const LG = {   // titre, texte, adresse demandée ?, invite du mot de passe (vide : pas de mot de passe), bouton
  create: c => [`${c.name}, crée ton compte`, online && !mailOn ? 'Ton adresse e-mail identifie ton compte et ne pourra plus être changée. Note bien ton mot de passe : sa récupération par e-mail n\'est pas encore en service.' : 'Ton adresse e-mail sert à retrouver ton mot de passe si tu l\'oublies. Elle ne pourra plus être changée.', 1, 'Choisis un mot de passe', 'Créer'],
  // un personnage qui a déjà son compte ne demande que le mot de passe, même sur un appareil qui ne connaît pas son adresse (lg.full : secours)
  login: c => { const solo = mailOf(c.id) || (online && taken.includes(c.id) && !lg?.full); return [c.name, solo ? 'Tape ton mot de passe.' : 'Tape l\'adresse e-mail et le mot de passe de ton compte.', !solo, 'Mot de passe', 'Entrer']; },
  lost: () => ['Mot de passe oublié', online ? 'Tape l\'adresse e-mail de ton compte : tu y recevras un lien pour choisir un nouveau mot de passe.' : 'Tape l\'adresse e-mail de ton compte, puis choisis un nouveau mot de passe.', 1, online ? '' : 'Nouveau mot de passe', online ? 'Envoyer' : 'Changer'],
  new: c => ['Nouveau mot de passe', `${c.name}, choisis ton nouveau mot de passe.`, 0, 'Nouveau mot de passe', 'Valider'],
};
function openLogin(msg = '') {
  const { c, mode } = lg, [title, sub, mail, ph, go] = LG[mode](c), M = $('lgMail'), W = $('lgPw'); $('lgImg').src = c.src; $('lgImg').style.borderColor = c.color; $('lgTitle').textContent = title; $('lgSub').textContent = sub;
  M.hidden = !mail; M.value = ''; W.hidden = !ph; W.placeholder = ph; W.value = ''; W.autocomplete = mode === 'login' ? 'current-password' : 'new-password'; $('lgGo').textContent = go; $('lgLost').hidden = mode !== 'login'; $('lgMsg').textContent = msg;
  state = 'login'; ui(); if (!touchDev) (mail ? M : W).focus();
}
function opened(c, k, email, more) { store.set('acct.' + c.id, { k, email, ...more }); store.set('key', k); lg = null; $('lgPw').value = ''; $('lgPw').blur(); $('lgMail').blur(); scrollTo(0, 0); enterAs(c); }
const OTHER = c => `Reviens en arrière et connecte-toi, ou utilise « Mot de passe oublié ».`;
async function create(c, email, k) {
  let more = { pend: 1 };
  if (online) {
    let s = await auth('/signup', { email, password: k });
    if (s && !s.ok) {
      if (s.status === 429) return 'Trop d\'essais : réessaie dans une minute.';
      if (/exist|registered/i.test(s.code + ' ' + (s.msg || ''))) { s = await auth('/token?grant_type=password', { email, password: k }); if (!s?.access_token) return 'Cette adresse a déjà un compte. ' + OTHER(c); }   // adresse déjà inscrite
      else if (/email|validation/i.test(s.code)) return 'Cette adresse e-mail est refusée.';
    }
    if (s?.access_token) { const t = setTok(s, c.id), got = await rpc('corde_claim', { p_pilot: c.id }, t);
      if (got === c.id) more = {}; else { tok = null; const o = players.find(p => p.id === got); if (got === 'taken') { if (!taken.includes(c.id)) taken.push(c.id); return `${c.name} a déjà un compte. ` + OTHER(c); } if (o) return `Cette adresse est déjà celle du compte de ${o.name}.`; } }
    else if (s?.ok) more = { pend: 2 };   // la base demande de confirmer l'adresse : on joue tout de suite, le compte sera relié ensuite
  }
  opened(c, k, email, more); return '';
}
async function signin(c, email, k) {
  const a = accOf(c.id), bad = 'Mot de passe incorrect.';
  if (online && !email) {   // cet appareil ne connaît pas l'adresse du compte : la base la retrouve d'après le personnage et ouvre la session
    const r = await rpc('corde_login', { p_pilot: c.id, p_k: k }), mail = String(r?.user?.email || '').toLowerCase();
    if (r?.access_token && mail) { const t = setTok(r, c.id), got = await rpc('corde_claim', { p_pilot: c.id }, t); if (got === c.id) { opened(c, k, mail, {}); return ''; } tok = null; return 'Connexion impossible. Réessaie.'; }
    if (r?.error === 'bad') return bad;
    if (r?.error === 'wait') return 'Trop d\'essais : réessaie dans une minute.';
    if (r?.error === 'none') { taken = taken.filter(x => x !== c.id); store.set('taken', taken); lg.mode = 'create'; openLogin('Ce personnage n\'a pas encore de compte : crée-le.'); return ''; }
    lg.full = true; openLogin('Tape aussi l\'adresse e-mail de ton compte.'); return '';   // secours : la base n'a pas pu ouvrir la session elle-même
  }
  if (online) { const s = await auth('/token?grant_type=password', { email, password: k });
    if (s?.access_token) { const t = setTok(s, c.id), got = await rpc('corde_claim', { p_pilot: c.id }, t); if (got === c.id || (got === null && a?.k === k)) { opened(c, k, email, {}); return ''; }
      tok = null; const o = players.find(p => p.id === got); return o ? `Ce compte est celui de ${o.name}.` : got === 'taken' ? `${c.name} appartient à un autre compte.` : 'Connexion impossible. Réessaie.'; }
    if (s && s.status === 429) return 'Trop d\'essais : réessaie dans une minute.';
    if (s && !(a && a.pend && a.k === k)) return a ? bad : 'Adresse ou mot de passe incorrect.';   // refus de la base (un compte pas encore relié se vérifie sur l'appareil)
    if (!s && !a) return 'Pas de réseau : connexion impossible pour l\'instant.';
  }
  if (!a || a.k !== k) return bad;
  opened(c, k, a.email, a.pend ? { pend: a.pend } : {}); return '';
}
async function lost(c, email, k) {
  if (online) { if (!mailOn) return NOMAIL; const s = await auth('/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email }); if (!s) return 'Pas de réseau : réessaie plus tard.'; if (s.status === 429) return 'Un e-mail est déjà parti : attends une minute avant d\'en redemander un.'; if (!s.ok) return 'L\'e-mail n\'a pas pu partir. Réessaie plus tard.';
    return (mailOf(c.id) ? `Un e-mail vient de partir à ${mask(email)}.` : 'Si cette adresse est bien celle du compte, un e-mail vient de partir.') + ' Ouvre son lien pour choisir un nouveau mot de passe.'; }
  const a = accOf(c.id); if (!a || a.email !== email) return 'Ce n\'est pas l\'adresse de ce compte.';
  opened(c, k, a.email, a.pend ? { pend: a.pend } : {}); return '';
}
// retour du lien reçu par e-mail : le jeton du lien permet de choisir un nouveau mot de passe
async function recovery() {
  const u = await auth('/user', null, recov.a, 'GET'), id = u?.ok ? await rpc('corde_me', {}, recov.a) : null, c = players.find(p => p.id === id);
  if (!c) { recov = null; return who(u ? 'Ce lien n\'est plus valable. Redemande un e-mail depuis « Mot de passe oublié ».' : 'Pas de réseau : rouvre le lien reçu par e-mail.'); }
  recov.email = String(u.email || '').toLowerCase(); lg = { c, mode: 'new' }; openLogin();
}
async function renew(c, _, k) {
  const s = await auth('/user', { password: k }, recov.a, 'PUT'); if (!s) return 'Pas de réseau : réessaie.';
  if (!s.ok && s.code !== 'same_password') return s.status === 401 || s.status === 403 ? 'Ce lien a expiré. Redemande un e-mail depuis « Mot de passe oublié ».' : 'Changement impossible. Réessaie.';
  setTok({ access_token: recov.a, expires_in: (recov.e - Date.now()) / 1000 }, c.id); const email = recov.email; recov = null; opened(c, k, email, {}); return '';
}
$('login').addEventListener('submit', async e => {
  e.preventDefault(); if (!lg || lg.busy) return; const { c, mode } = lg, pw = $('lgPw').value, needMail = !$('lgMail').hidden, needPw = !$('lgPw').hidden, typed = $('lgMail').value.trim().toLowerCase(), say = t => { $('lgMsg').textContent = t; };
  if (needMail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) return say('Écris une adresse e-mail valide.');
  if (needPw && pw.length < (mode === 'login' ? 1 : 6)) return say(mode === 'login' ? 'Tape ton mot de passe.' : 'Le mot de passe doit faire au moins 6 caractères.');
  const job = lg; job.busy = true; say('…');
  try { const k = needPw ? await pwHash(pw, b64(new TextEncoder().encode('corde:' + c.id))) : '', out = await ({ create, login: signin, lost, new: renew })[mode](c, needMail ? typed : mailOf(c.id), k); if (out && lg === job) { say(out); if (needPw && mode === 'login') $('lgPw').select(); } }
  catch { if (lg === job) say('Ça n\'a pas marché. Réessaie.'); } finally { job.busy = false; }
});
// « Mot de passe oublié ? » : si l'appareil connaît l'adresse du compte, l'e-mail part tout de suite ; sinon on la demande
async function forgot() { if (!lg || lg.busy) return; if (online && !mailOn) { $('lgMsg').textContent = NOMAIL; return; } const { c } = lg, m = mailOf(c.id); if (online && m) { lg.busy = true; $('lgMsg').textContent = '…'; const out = await lost(c, m, ''); lg.busy = false; if (lg?.c === c) $('lgMsg').textContent = out; } else { lg.mode = 'lost'; openLogin(); } }
// ---------- Base en ligne : comptes (Supabase Auth) et records de tous les téléphones ----------
const online = !!(ONLINE.url && ONLINE.key); let remote = store.get('remote', {}), tok = null;
// Tant qu'aucun service d'envoi d'e-mails n'est branché à la base (ONLINE.mail), le jeu ne promet pas d'e-mail qui n'arriverait pas.
const mailOn = online && !!ONLINE.mail, NOMAIL = 'Le mot de passe oublié par e-mail n\'est pas encore en service. Demande à la personne qui gère le jeu de libérer ton personnage, puis recrée ton compte.';
// la clé publique va dans apikey ; Authorization ne porte que le jeton d'un compte connecté
const hdr = t => { const h = { apikey: ONLINE.key, 'Content-Type': 'application/json' }; if (t) h.Authorization = 'Bearer ' + t; return h; };
async function rpc(fn, args, t) { if (!online) return null; try { const r = await fetch(`${ONLINE.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: hdr(t), body: JSON.stringify(args) }); return r.ok ? await r.json() : null; } catch { return null; } }
// renvoie la réponse de Supabase Auth avec ok, status et code d'erreur, ou null sans réseau
async function auth(path, body, t, method = 'POST') { if (!online) return null; try { const r = await fetch(ONLINE.url + '/auth/v1' + path, { method, headers: hdr(t), body: body ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch { } return { ...j, ok: r.ok, status: r.status, code: String(j.error_code || j.error || (typeof j.code === 'string' ? j.code : '') || '') }; } catch { return null; } }
const setTok = (r, id) => { tok = { a: r.access_token, e: Date.now() + (r.expires_in || 3600) * 1000, id }; return tok.a; };
// Relie le compte de l'appareil à la base : connexion, création s'il n'y est pas encore, puis prise du personnage.
// Renvoie le jeton de session, ou null (invité, hors ligne, compte en attente).
let linking = null; const link = () => linking ||= link1().finally(() => { linking = null; });   // une seule connexion à la fois
async function link1() {
  if (!online || !acct || acct.guest) return null; const id = acct.id; if (tok && tok.id === id && tok.e > Date.now() + 60000) return tok.a;
  const a = accOf(id); if (!a || a.clash) return null;
  let s = await auth('/token?grant_type=password', { email: a.email, password: a.k });
  if (s && !s.access_token && a.pend === 1) { const u = await auth('/signup', { email: a.email, password: a.k }); if (u?.access_token) s = u; else if (u?.ok) store.set('acct.' + id, { ...a, pend: 2 }); }
  if (!s?.access_token) { if (s && !a.pend && s.code === 'invalid_credentials') stale = true; return null; }   // sans attente en cours, un refus veut dire que le mot de passe a été changé ailleurs
  const t = setTok(s, id);
  if (a.pend) { const got = await rpc('corde_claim', { p_pilot: id }, t); if (got === id) store.set('acct.' + id, { k: a.k, email: a.email }); else { tok = null; if (typeof got === 'string') store.set('acct.' + id, { ...a, clash: 1 }); return null; } }
  return t;
}
const timeOf = (p, tr = cfg.track, rv = +cfg.rev) => { const b = tr === cfg.track && rv === +cfg.rev ? bestOf(p) : store.get(`best.${p.id}.${tr}.${rv}`, null), l = b ? b.time : 1e9, q = remote[`${p.id}.${tr}.${rv}`] || 1e9, t = Math.min(l, q); return t < 1e9 ? t : null; };
async function sync() {
  if (!online) return; const rows = await rpc('corde_board', {}); if (!Array.isArray(rows)) return;
  remote = {}; for (const q of rows) remote[`${q.player}.${q.track}.${q.rev}`] = +q.time_s; store.set('remote', remote);
  // le tour du détenteur du record de cette piste, pour le fantôme : redemandé seulement quand le record a changé
  { const tr0 = cfg.track, rv0 = +cfg.rev, key = `remoteRec.${tr0}.${rv0}`, have = store.get(key, null); let top = null; for (const q of rows) if (q.track === tr0 && q.rev === rv0 && (!top || +q.time_s < +top.time_s)) top = q;
    if (!top) { if (have) { store.set(key, null); if (cfg.track === tr0 && +cfg.rev === rv0) remoteRecRead(null); } }
    else if (!(have && have.data && have.player === top.player && +have.time_s === +top.time_s)) { const rr = await rpc('corde_record', { p_track: tr0, p_rev: rv0 }); if (Array.isArray(rr)) { store.set(key, rr[0] || null); if (cfg.track === tr0 && +cfg.rev === rv0) remoteRecRead(rr[0] || null); } } }
  const mine0 = acct, t = await link(), same = () => acct === mine0; // mes temps faits hors ligne ou avant le branchement
  if (t && same()) for (let tr = 0; tr < TRACKS.length; tr++) for (const rv of [0, 1]) { const b = store.get(`best.${acct.id}.${tr}.${rv}`, null), id = `${acct.id}.${tr}.${rv}`; if (b && b.time && !(remote[id] <= b.time + .0005)) { let d = null; try { d = pack(b, b.t.length); } catch { } if (await rpc('corde_submit', { p_track: tr, p_rev: rv, p_time: +b.time.toFixed(3), p_data: d, p_epoch: EPOCH }, t) === 'ok') remote[id] = Math.min(remote[id] || 1e9, +b.time.toFixed(3)); if (!same()) break; } }
  // sections : les temps de tous, et le passage du plus rapide de chaque section pour servir d'exemple
  const sr = await rpc('corde_sections', { p_track: cfg.track, p_rev: +cfg.rev });
  if (Array.isArray(sr)) { store.set(`remoteSec.${cfg.track}.${cfg.rev}`, sr); remoteSecRead(sr); const got = (acct && remoteSecT[acct.id]) || [];
    if (t && same() && mine.some((e, i) => e && !(got[i] <= e.time + .0005))) await rpc('corde_section_submit', { p_track: cfg.track, p_rev: +cfg.rev, p_sig: secSig(), p_times: mine.map(e => e ? +e.time.toFixed(3) : null), p_data: mine.map(e => e ? (e.d ||= packSl(e)) : null), p_epoch: EPOCH }, t);
    retarget(); }
  if (stale && same() && /^(menu|board|players)$/.test(state)) { stale = false; return logout('Ton mot de passe a changé : reconnecte-toi.'); }
  if (state === 'menu') menuTexts(); if (state === 'board') drawBoard(); if (state === 'players') drawPlayers(); if (state === 'debrief') drawDebrief();
}
// ceux qu'on classe : les sept personnages, et l'invité s'il a roulé sur cet appareil
const people = () => { const L = players.map(p => ({ id: p.id, name: p.name })); if (acct?.guest || store.get('guest', 0)) L.push({ id: GUEST.id, name: GUEST.name }); return L; };
const charOf = a => everyone().find(p => p.id === a.id);
const initial = a => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3a3d44"/><text x="32" y="43" font-family="sans-serif" font-weight="700" font-size="30" fill="#fff" text-anchor="middle">${a.name[0]}</text></svg>`);
// Le record de la piste : le meilleur temps de tous les personnages. L'invité n'y prétend pas.
const trackBest = () => { let o = null; for (const p of people()) { if (p.id === GUEST.id) continue; const t = timeOf(p); if (t && (!o || t < o.time)) o = { p, time: t }; } return o; };
// Son tour, mètre par mètre, pour le fantôme « Record piste » : celui d'un compte de cet appareil, ou celui reçu de la base en ligne
let remoteRec = null, tgMemo;
function remoteRecRead(q) { tgMemo = undefined; remoteRec = null; if (!q || !q.data || q.player === GUEST.id) return; try { const r = unpack(q.data, +q.time_s); if (r && r.time > 0) { r.player = q.player; remoteRec = r; } } catch { } }
function trackGhost() {
  if (tgMemo !== undefined) return tgMemo; let o = null;
  for (const p of people()) { if (p.id === GUEST.id) continue; const b = p.id === acct?.id ? best : bestOf(p); if (b && (!o || b.time < o.time)) o = b; }
  if (remoteRec && (!o || remoteRec.time < o.time - .0005)) o = remoteRec; return tgMemo = o;
}
function drawBoard() {
  const rows = people().map(p => { const t = timeOf(p); return { p, b: t && { time: t }, g: p.id === GUEST.id }; }).sort((a, b) => (a.b ? a.b.time : 1e9) - (b.b ? b.b.time : 1e9)), top = rows.find(r => !r.g && r.b)?.b; let rank = 0;
  $('bdSub').textContent = `${TRACKS[cfg.track].name}. Idéal ${fmt(ref.time)} s. ${online ? 'Classement partagé.' : 'Records de cet appareil.'}` + (acct?.guest ? ' En invité, tes temps restent sur cet appareil.' : !online || !acct ? '' : accOf(acct.id)?.clash ? ` ${acct.name} a déjà un compte sur un autre appareil : tes temps restent ici.` : accOf(acct.id)?.pend === 2 ? ' Confirme ton adresse depuis l\'e-mail reçu pour apparaître au classement.' : '');
  $('bdList').replaceChildren(...rows.map(({ p, b, g: guest }) => { const i = b && !guest ? rank++ : -1; const li = document.createElement('li'), n = document.createElement('i'), im = new Image(), h = document.createElement('b'), t = document.createElement('span'), g = document.createElement('small'), c = charOf(p); n.textContent = i >= 0 ? i + 1 : '–'; im.src = c ? c.src : initial(p); im.alt = ''; im.style.borderColor = c ? c.color : '#3a3d44'; h.textContent = p.name; t.textContent = b ? fmt(b.time) + ' s' : 'Pas de temps'; g.textContent = !b ? '' : guest ? 'Hors classement' + (top ? ' · ' + sgn(b.time - top.time) : '') : i ? sgn(b.time - top.time) : 'Record de la piste'; if (p.id === acct?.id) li.className = 'me'; li.append(n, im, h, g, t); return li; }));
  // le meilleur de chaque section, tous comptes confondus
  $('bdSecT').textContent = 'Le plus rapide de chaque section' + (exs.length && exs.every(Boolean) ? ` (bout à bout : ${fmt(exs.reduce((s, e) => s + e.time, 0))} s)` : '');
  $('bdSec').replaceChildren(...secs.map((s, k) => { const li = document.createElement('li'), a = document.createElement('i'), h = document.createElement('b'), g = document.createElement('small'), t = document.createElement('span'), ex = exs[k], my = mine[k]; a.textContent = 'S' + (k + 1); h.textContent = ex ? ex.name : '–'; g.textContent = s.label + (my && ex && !ex.me ? ` · toi ${sgn(my.time - ex.time)} s` : ''); t.textContent = ex ? fmt(ex.time) + ' s' : 'Pas de temps'; if (ex?.me) li.className = 'me'; li.append(a, h, g, t); return li; }));
}
function pick(p) {
  setTimeout(sync, 0); me = p; cfg.player = p.id; save(); if (kgOf() !== P.DRIVER.kg) profileTrack(); else loadMarks(); best = bestOf(acct); loadHist(); loadSecs(); kart.paint(p.color, p.helmet, p.num, p.src); for (const id of ['whoImg', 'hudImg']) { $(id).src = p.src; $(id).style.borderColor = p.color; } $('whoName').textContent = acct.name;
  demo = false; state = mpWant && online ? 'mp' : 'menu'; if (store.get('kg.' + acct.id, null) == null) { kgNext = state; kgTmp = 80; state = 'kg'; }   /* première fois avec ce pilote : on demande son poids avant tout */
  spawn(); menuTexts(); ui();
}
let back = 'menu';
// Poids du pilote : il change l'accélération, le freinage et l'appui du kart, donc le tour idéal de ce joueur.
// Demandé au premier choix d'un pilote, puis modifiable depuis les réglages. Il reste sur l'appareil.
const stage = pilotStage(() => !$('intro').hidden); let kgNext = 'menu', kgTmp = 80;
function drawKg() {
  txt('kgTitle', kgNext === 'prefs' ? 'Ton poids' : `Ton poids, ${acct.guest ? 'pilote' : acct.name} ?`); txt('kgBig', kgTmp + ' kg'); $('kgR').value = kgTmp; txt('kgOk', kgNext === 'prefs' ? 'Valider' : 'C\'est parti');
  $('kgAsk').classList.toggle('three', !!stage.show($('kgAsk'), [{ p: me, el: $('kgFig') }]));
}
function kgStep(d) { if (state !== 'kg') return; kgTmp = clamp(kgTmp + d, P.DRIVER.min, P.DRIVER.max); txt('kgBig', kgTmp + ' kg'); $('kgR').value = kgTmp; }
function kgOpen() { if (state !== 'prefs') { $('setMsg').textContent = 'Le poids se règle depuis le menu, avant de rouler.'; return; } kgNext = 'prefs'; kgTmp = kgOf(); state = 'kg'; ui(); }
function kgDone() {
  if (state !== 'kg') return; const kg = clamp(Math.round(kgTmp), P.DRIVER.min, P.DRIVER.max), ch = kg !== P.DRIVER.kg; store.set('kg.' + acct.id, kg); if (ch) { profileTrack(); loadSecs(); spawn(); }
  menuTexts(); state = kgNext; ui(); if (kgNext === 'prefs') $('setMsg').textContent = `À ${kg} kg, ton tour idéal sur ${TRACKS[cfg.track].name} : ${fmt(ref.time)} s.`;
}
$('kgR').addEventListener('input', e => { kgTmp = clamp(+e.target.value || 80, P.DRIVER.min, P.DRIVER.max); txt('kgBig', kgTmp + ' kg'); });
document.addEventListener('click', e => {
  const li = e.target.closest('#dbList li'); if (li) { zoomC = zoomC === +li.dataset.c ? null : +li.dataset.c; drawDebrief(); return; }
  const b = e.target.closest('button'); if (!b) return; initAudio();
  if (b.dataset.p) { choose(everyone()[+b.dataset.p]); return; }
  if (b.dataset.u) { drillGo(+b.dataset.u); return; }
  if (b.dataset.n) { span = +b.dataset.n; drawDebrief(); return; }
  if (b.dataset.r) { irlRef = b.dataset.r; if (irlV) irlV.ctx = irlCtx(); drawDebrief(); return; }
  if (b.dataset.irl) { const e = irlList().find(x => String(x.id) === b.dataset.irl); if (e) irlOpen(e); return; }
  if (b.dataset.mt || b.dataset.ml) { if (amHost()) { if (b.dataset.mt) mp.cfg.track = +b.dataset.mt; else mp.cfg.laps = +b.dataset.ml; mp.net.send('cfg', { id: mp.id, born: mp.born, ...mp.cfg }); drawMp(); } return; }
  if (b.dataset.k) { const k = b.dataset.k, v = b.dataset.v, num = typeof cfg[k] === 'number'; cfg[k] = num ? +v : v; save(); if (k === 'rev' || k === 'track') loadTrack(); ui(); if (k === 'tilt' && cfg.tilt) tiltAsk(); return; }
  const f = { go: () => start(false), demo: () => start(true), pauseB: () => { state = 'pause'; ui(); }, resume: () => { state = 'run'; ui(); tiltGo(); }, setB: () => { state = 'prefs'; ui(); }, setClose: () => { state = 'menu'; ui(); }, again: () => { const d = demo; start(d); }, quit: () => { if (race) { raceQuit(); return; } state = 'menu'; demo = false; spawn(); menuTexts(); ui(); }, toDb: () => { back = 'pause'; zoomC = null; state = 'debrief'; ui(); }, coachB: () => { back = 'menu'; zoomC = null; state = 'debrief'; ui(); }, dbZoom: () => { zoomC = null; drawDebrief(); }, fsB: fullscreen, fsB2: fullscreen, fsClose: () => { $('fsHelp').hidden = true; }, loopB: () => { state = 'loop'; ui(); }, drOther: () => { state = 'loop'; ui(); }, lpClose: () => { state = drill ? 'pause' : 'menu'; ui(); }, dbDrill: () => drillGo(zoomC), lap: () => { if (race || drill) return; back = 'run'; zoomC = null; span = 1; state = 'debrief'; ui(); }, dbClose: () => { if (back === 'irl') { span = spanG; state = 'irl'; ui(); } else if (back === 'menu') start(false); else { state = back === 'run' ? 'run' : 'pause'; ui(); } }, irlB: () => { irlV = null; $('irlMsg').textContent = ''; state = 'irl'; ui(); }, irlClose: () => { if (irlV) irlV = null; else state = 'menu'; ui(); }, irlGo: irlStart, irlTry, irlCoach: () => { spanG = span; span = 0; back = 'irl'; zoomC = null; state = 'debrief'; ui(); }, irlExp: irlExport, irlExp2: irlExport, irlRecov: irlRecover, irlDel: () => { const d = $('irlDel'); if (d.textContent === 'Supprimer') { d.textContent = 'Confirmer la suppression'; return; } store.set(irlKey(), { v: 1, list: irlList().filter(x => x.id !== irlV.e.id) }); irlV = null; ui(); }, dbQuit: () => f.quit(), boardB: () => { state = 'board'; drawBoard(); ui(); sync(); }, bdClose: () => { state = 'menu'; ui(); }, acctB: logout, who: () => who(), lgBack: () => { lg = null; recov = null; who(); }, lgLost: forgot, howB: () => { back = 'menu'; state = 'help'; ui(); }, mpB: () => { mpErr = ''; state = 'mp'; ui(); }, mpNew: () => { if (!online) return; mpJoin(Array.from({ length: 4 }, () => MPL[Math.random() * MPL.length | 0]).join('')); drawMp(); }, mpIn: () => { const c = $('mpCode').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== 4) mpErr = 'Le code du salon fait 4 lettres.'; else if (online) mpJoin(c); drawMp(); }, mpQuit: () => { mpLeave(); mpWant = ''; state = 'menu'; spawn(); menuTexts(); ui(); }, mpShare, mpGo: () => { if (!amHost() || mp.link !== 'open') return; const g = { id: mp.id, born: mp.born, ...mp.cfg, rk: Date.now() % 1e9 + 1 }; mp.net.send('go', g); raceStart(g); },
    marksB: () => { $('mkReset').textContent = 'Remettre toutes les aides'; state = 'marks'; ui(); }, mkClose: () => { state = 'menu'; ui(); }, mkReset: () => { const b = $('mkReset'); if (b.textContent !== 'Confirmer') { b.textContent = 'Confirmer'; return; } lv = lv.map(() => [0, 0]); store.set(lvKey(), lv); marksKey = ''; b.textContent = 'Remettre toutes les aides'; ui(); }, hClose: () => { state = 'menu'; ui(); }, introB: () => { introPrime(); intro(); }, viewB: () => { const o = ['chase', 'helmet', 'top']; cfg.view = o[(o.indexOf(cfg.view) + 1) % 3]; save(); ui(); }, kgB: kgOpen, kgM: () => kgStep(-1), kgPl: () => kgStep(1), kgOk: kgDone, resetB: () => { if (drill) { drillPlace(1.2); $('lap').classList.remove('on', 'hold'); toast('On reprend ce passage', 1500); return; } spawn((hint - 6 + T.N) % T.N); toast('Remis en piste : le chrono repart à la ligne', 1800); } }; f[b.id]?.();
});

// ---------- Commandes tactiles ----------
const touches = new Map(), SENS = [.75, 1, 1.35]; let lockOn = false, lockT = 0, lockTip = 0, tyreWarm = true, hotT = 0, hotTip = 0, tyEls = null;
const inUi = t => t.closest?.('button,.panel');
let knobX = 0; function steerFrom(dx) { const x = clamp(dx / 58, -1, 1) * 1; knobX = x; const m = Math.min(1, Math.abs(x) * SENS[cfg.sens]); inp.steer = -Math.sign(x) * Math.pow(m, 1.45); $('knob').style.transform = `translateX(${x * 52}px)`; }
// Les pédales : au pouce droit, Frein puis Gaz. En gaz automatique, tout le côté droit freine.
// En inclinant le téléphone, les deux pouces sont libres : frein à gauche, gaz à droite (ou frein des deux côtés en gaz automatique).
// Le frein se dose sur toute la hauteur de la pédale : léger en bas (pour faire pivoter le kart en entrée de virage),
// fort sur une large zone au milieu, et le quart du haut (hachuré) bloque les roues arrière, comme un coup de pédale trop appuyé.
const brakeAt = h => { const k = P.KART.brakeLock - .01; return h < .45 ? .1 + h * (.6 - .1) / .45 : h < .8 ? .6 + (h - .45) * (k - .6) / .35 : k + (h - .8) * (1 - k) / .2; };
const brakeFill = b => { const k = P.KART.brakeLock - .01; return b <= 0 ? 0 : b < .6 ? Math.max(.04, (b - .1) * .45 / .5) : b < k ? .45 + (b - .6) * .35 / (k - .6) : .8 + (b - k) * .2 / (1 - k); };   // hauteur de pédale qui correspond à un freinage donné
function pedals() {
  let g = 0, b = 0; for (const t of touches.values()) if (t.kind === 'p') { const left = t.x < VW / 2, R = t.x > VW - insetR() - $('pg').offsetWidth - 26, gas = !+cfg.auto && (+cfg.tilt ? !left : R); if (gas) g = Math.max(g, clamp((VH - 10 - t.y) / 60, .35, 1)); else { const el = [left ? 'pl' : 'pb', 'pb', 'pl'].map($).find(e => e.offsetHeight), q = el.getBoundingClientRect(); b = Math.max(b, brakeAt(clamp((q.bottom - t.y) / q.height, 0, 1))); } }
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
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'run') { state = 'pause'; ui(); } if (!document.hidden && mp) { mp.net.wake(); mpHi(); } });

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
    // pneus avant (frottement plus grave que l'arrière) et vibreur (grondement haché au rythme des stries)
    const bf = ctx.createBiquadFilter(), fg = ctx.createGain(); bf.type = 'bandpass'; bf.frequency.value = 720; bf.Q.value = 4; fg.gain.value = 0; ns.connect(bf); bf.connect(fg); fg.connect(master);
    const kb = ctx.createBiquadFilter(), kg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); kb.type = 'lowpass'; kb.frequency.value = 280; kg.gain.value = 0; lfo.type = 'square'; lfo.frequency.value = 30; lg.gain.value = 0; lfo.connect(lg); lg.connect(kg.gain); ns.connect(kb); kb.connect(kg); kg.connect(master); lfo.start();
    engine = { ctx, master, o1, o2, lp, eg, bp, ng, bf, fg, kg, lfo, lg }; ctx.resume?.().catch(() => { });
  } catch { engine = null; }
}
function sound() { if (!engine || state !== 'run') return; const t = engine.ctx.currentTime, f = car.rpm / 60 * (me?.pitch || 1); engine.o1.frequency.setTargetAtTime(f * 2, t, .04); engine.o2.frequency.setTargetAtTime(f, t, .04); engine.lp.frequency.setTargetAtTime(240 + dem.thr * 700 + car.rpm * .09, t, .05); engine.eg.gain.setTargetAtTime(.1 + dem.thr * .09, t, .05); const v = Math.hypot(car.u, car.w), vk = clamp(v / 6, 0, 1), gr = car.grass > .4;
  // Les pneus s'entendent avant de décrocher : l'avant frotte dès 80 % de son adhérence (sous-virage), l'arrière crisse plus aigu quand il glisse, et gronde essieu bloqué
  const aR = Math.max(car.lock, clamp((car.qr - .75) / .6, 0, 1)) * vk, aF = clamp((car.qf - .8) / .55, 0, 1) * vk * (1 - car.grass), k = car.rumble;
  engine.bp.frequency.setTargetAtTime(gr ? 320 : car.lock > .5 ? 640 : 930 + aR * 260, t, .05); engine.ng.gain.setTargetAtTime(gr ? .3 * clamp(v / 8, 0, 1) * car.grass : aR * .26, t, .05);
  engine.bf.frequency.setTargetAtTime(700 + aF * 200, t, .05); engine.fg.gain.setTargetAtTime(aF * .2, t, .05);
  engine.lfo.frequency.setTargetAtTime(clamp(v / P.KART.pitch, 14, 70), t, .05); engine.kg.gain.setTargetAtTime(k * .3, t, .03); engine.lg.gain.setTargetAtTime(k * .3, t, .03); }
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
  if (race && race.go && state === 'run') acc = 0;   /* compte à rebours : les karts attendent le feu vert */
  else if (state === 'run' || state === 'menu') { acc += dt; while (acc >= DT) { tick(); acc -= DT; if (state !== 'run' && state !== 'menu') break; } }
  else if (state !== 'pause') return;
  if (race && mp) raceFrame(dt, now);
  const z = zAt(loc.i, loc.f), slope = (T.z[(loc.i + 1) % T.N] - T.z[(loc.i + T.N - 1) % T.N]) / (2 * T.ds); kart.pose(car, z + .02 + (surf.out > 0 ? Math.random() * .02 : 0), Math.atan(slope), state === 'run' || state === 'menu' ? dt : 0);
  kart.updateMatrixWorld(); for (const k of [0, 1]) { const p = kart.rear(k ? 1 : -1); if (state === 'run' && !jump && !(drill && drill.hold > 0) && surf.out < 0 && (car.lock || car.slide > .25) && Math.hypot(car.u, car.w) > 3) skids.mark(lastR[k], p); lastR[k].copy(p); } if (jump) jump--;   /* kart replacé : pas de trace de gomme d'un bout à l'autre de la piste */
  paint(); ghostPose(lapT); camera(dt); if (world.over.length) { const v = cam.position.y < world.roofY; if (world.over[0].visible !== v) for (const m of world.over) m.visible = v; }   // caméra au-dessus de la halle : on enlève le toit
  if (state === 'run' || state === 'pause') hud(); sound(); renderer.render(scene, cam);
}
window.__game = { get drill() { return drill && { name: drill.u.name, n: drill.n, t: drill.t, d: drill.d, hold: drill.hold, t0: drill.t0, best: drill.best, list: drill.list, ok: drill.ok, last: drill.last && { time: drill.last.time, lost: drill.last.lost, brake: drill.last.brake, vmin: drill.last.vmin, vref: drill.last.vref, vx: drill.last.vx, vxr: drill.last.vxr, todo: drill.last.todo, off: drill.last.off, pb: drill.last.pb } }; }, get drU() { return drU; }, set robot(v) { robot = v; }, steps(n) { for (let q = 0; q < n && state === 'run'; q++) tick(); for (let q = 0; q < 4; q++) hud(); return state; }, get stage() { return stage; }, get everyone() { return everyone(); }, get gl() { return { scene, cam, renderer, THREE }; }, get ads() { return world.ads.map(g => g.info); }, bench(n = 120) { const gl = renderer.getContext(), px = new Uint8Array(4); renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let q = 0; q < n; q++) renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return { ms: +((performance.now() - t0) / n).toFixed(3), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, px: renderer.getPixelRatio() }; }, at(i) { i = ((i % T.N) + T.N) % T.N; Object.assign(car, C.placeKart(T, L, i)); hint = i; }, get secs() { return { secs, tgt, mine, exs, hist }; }, get mp() { return { mp, race, raceStart, mpMsg, mpJoin, mpLeave, amHost: amHost(), period: mp ? mpPeriod() : 0 }; }, get rep() { return { lv, mk, cueR, zone, kg: P.DRIVER.kg, cue: $('cueT').textContent, res: $('cueR').textContent, cones: world.marks.count }; }, get tg() { const g = trackGhost(); return g ? { time: g.time, player: g.player || null, n: g.t.length, remote: g === remoteRec } : null; }, get irl() { return { I, T, L, geo: geoOf(), S: irlS, V: irlV, done: irlDone }; }, tilt(b, g) { onTilt({ beta: b, gamma: g }); return tiltSteer; }, get s() { return { state, lapT, lapNo, laps, v: car.u, i: loc.i, n: loc.n, out: surf.out, slide: car.slide, tb: Array.from(car.tb, x => +x.toFixed(1)), tf: Array.from(car.tf, x => +x.toFixed(1)), rumble: car.rumble, grass: car.grass, qf: car.qf, qr: car.qr, best: best?.time, ref: ref.time, corners, lastDebrief, calls: renderer.info.render, inp, dem, rot, VW, VH }; }, tick(n) { for (let q = 0; q < n; q++) tick(); }, bot(sc, n) { const o = L.v; const f = L.v.map(v => v * sc); for (let q = 0; q < n && state === 'run'; q++) { L.v = f; const a = P.autopilot(T, L, car, loc); L.v = o; Object.assign(inp, a); tick(); } Object.assign(inp, { steer: 0, thr: 0, brk: 0 }); } };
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
