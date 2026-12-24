// Pilotes en pied pour l'écran de choix : combinaison, bottines, casque à la main, et le visage de la photo du joueur.
// Chaque pilote tourne sur son socle. Un seul petit moteur de rendu, créé à l'ouverture de l'écran et rendu à sa fermeture.
import * as THREE from '../vendor/three.module.min.js';

const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HEAD = 1.42;                       // tête un peu agrandie : le visage reste lisible sur un petit écran
const memo = new Map();                  // par joueur : textures peintes une fois (toiles 2D), gardées d'un écran à l'autre
const hex = c => new THREE.Color(c), shade = (c, k) => '#' + hex(c).multiplyScalar(k).getHexString();
const lum = c => { const k = hex(c); return .3 * k.r + .59 * k.g + .11 * k.b; };

// ---- forme de la tête : une sphère affinée vers le menton, avec un léger relief de nez ----
// (x, y, z) sur la sphère unité, visage vers +z. La même fonction sert au maillage et au placage de la photo, pour que la vue de face redonne exactement la photo.
function shape(x, y, z, kind) {
  if (kind === 2) return [x, y * (y < 0 ? 1.04 : 1), z * (z > 0 && y < -.15 ? 1 + .1 * ss(-.15, -.7, y) : 1)];   // casque : presque rond, mentonnière un peu avancée
  const d = y < 0 ? -y : 0, jaw = 1 - .14 * Math.pow(d, 1.8);
  let Z = z * (z > 0 ? 1 - .07 * d * d : 1.04);
  if (z > 0) Z += .09 * Math.exp(-(x * x / .018 + (y + .16) * (y + .16) / .05)) * z;
  return [x * jaw, y, Z];
}
function headGeo(kind) {
  const g = new THREE.SphereGeometry(1, 44, 30), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const [x, y, z] = shape(p.getX(i), p.getY(i), p.getZ(i), kind); p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); return g;
}
const avg = (d, W, H, cx, cy, r = 5) => { let a = 0, b = 0, c = 0, n = 0; for (let y = Math.max(0, cy - r | 0); y <= Math.min(H - 1, cy + r | 0); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(W - 1, cx + r | 0); x++) { const k = (y * W + x) * 4; a += d[k]; b += d[k + 1]; c += d[k + 2]; n++; } return n ? [a / n, b / n, c / n] : [120, 120, 120]; };

// Photo → texture de tête (déroulé de sphère). f = [cx, cy, rx, ry, pente en degrés, genre, cheveux x, y, peau x, y]
// genre : 0 cheveux courts, 1 cheveux longs, 2 photo prise avec le casque
function bakeHead(img, f) {
  const [cx, cy, rx, ry, tilt = 0, kind = 0, hx = cx, hy = cy - ry * .85, sx = cx, sy = cy - ry * .4] = f;
  const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height, sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
  const sg = sc.getContext('2d', { willReadFrequently: true }); sg.drawImage(img, 0, 0); const S = sg.getImageData(0, 0, sw, sh).data;
  const hair = avg(S, sw, sh, hx, hy).map(v => kind === 2 ? v * .3 + 236 * .7 : v), skin = avg(S, sw, sh, sx, sy), W = 512,   /* casque : coque claire derrière */
     H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), out = g.createImageData(W, H), D = out.data, ca = Math.cos(tilt * Math.PI / 180), sa = Math.sin(tilt * Math.PI / 180);
  for (let py = 0; py < H; py++) {
    const v = (py + .5) / H, sv = Math.sin(Math.PI * v), dy = Math.cos(Math.PI * v);
    for (let px = 0; px < W; px++) {
      const u = (px + .5) / W, dx = -Math.cos(2 * Math.PI * u) * sv, dz = Math.sin(2 * Math.PI * u) * sv, [x, y] = shape(dx, dy, dz, kind);
      // fond : cheveux au-dessus de la nuque, peau en dessous (cheveux longs et casque : une seule teinte)
      const k = kind ? 1 : ss(-.8, -.55, dy), fr = hair[0] * k + skin[0] * (1 - k), fg = hair[1] * k + skin[1] * (1 - k), fb = hair[2] * k + skin[2] * (1 - k);
      // photo vue de face : X vers la droite de l'image, Y vers le bas ; la pente redresse une tête penchée
      const X = cx + (x * ca - y * sa) * rx, Y = cy - (x * sa + y * ca) * ry; let a = ss(.08, .38, dz), r = fr, gg = fg, b = fb;
      if (a > 0 && X >= 0 && Y >= 0 && X < sw - 1 && Y < sh - 1) {
        const x0 = X | 0, y0 = Y | 0, tx = X - x0, ty = Y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4, w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        r = S[i] * w00 + S[i + 4] * w10 + S[j] * w01 + S[j + 4] * w11; gg = S[i + 1] * w00 + S[i + 5] * w10 + S[j + 1] * w01 + S[j + 5] * w11; b = S[i + 2] * w00 + S[i + 6] * w10 + S[j + 2] * w01 + S[j + 6] * w11;
        a *= ss(0, 6, Math.min(X, Y, sw - 1 - X, sh - 1 - Y));   /* bord de la photo : fondu vers le fond */
      } else a = 0;
      const o = (py * W + px) * 4; D[o] = r * a + fr * (1 - a); D[o + 1] = gg * a + fg * (1 - a); D[o + 2] = b * a + fb * (1 - a); D[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0); const css = k => `rgb(${k.map(Math.round).join(',')})`;
  return { c, hair: css(hair), skin: css(skin), kind, ratio: rx / ry };
}
// Invité : un casque intégral fermé, sans visage
function paintHelmet(col) {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, W, H); g.fillStyle = shade(col, .78); g.fillRect(0, H * .8, W, H * .2);
  g.fillStyle = '#d6281f'; g.fillRect(0, H * .1, W, 9); g.fillStyle = '#17181c'; g.fillRect(0, H * .1 + 9, W, 4);
  const x0 = W * .25 - W * .2, w = W * .4, y0 = H * .36, h = H * .2; g.fillStyle = '#101216'; g.beginPath(); g.roundRect(x0, y0, w, h, 26); g.fill();
  const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(150,190,235,.55)'); gr.addColorStop(.5, 'rgba(60,80,110,.15)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.roundRect(x0 + 6, y0 + 5, w - 12, h * .6, 20); g.fill();
  return { c, hair: col, skin: '#2a2c31', kind: 2, ratio: .86 };
}
// Combinaison : la toile fait le tour du buste (devant au milieu, dos sur les deux bords) ; de haut en bas elle va du col (y = 0) aux hanches
const FONT = () => getComputedStyle(document.getElementById('app') || document.body).fontFamily || 'system-ui, sans-serif';
function paintSuit(p) {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), col = p.color, dark = shade(col, .62), acc = lum(p.helmet) > .8 || lum(p.helmet) < .12 ? '#ffffff' : p.helmet, ink = lum(col) > .5 ? '#17181c' : '#ffffff';
  g.fillStyle = col; g.fillRect(0, 0, W, H);
  for (const x of [W * .25, W * .75]) { g.fillStyle = dark; g.fillRect(x - 34, 0, 68, H); g.fillStyle = '#fff'; g.fillRect(x - 38, 0, 5, H); g.fillRect(x + 33, 0, 5, H); }   // flancs sombres, liserés clairs
  g.fillStyle = shade(col, .8); g.fillRect(0, 0, W, 24);                                                                             // épaules
  g.fillStyle = '#fff'; g.fillRect(0, 54, W, 4); g.fillRect(0, 76, W, 3); g.fillStyle = acc; g.fillRect(0, 58, W, 18);                // bande de poitrine
  g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(W / 2 - 2, 0, 4, 168);                                                                  // fermeture éclair
  g.fillStyle = '#17181c'; g.fillRect(0, 168, W, 13); g.fillStyle = '#c9ccd2'; g.fillRect(W / 2 - 11, 166, 22, 17);                   // ceinture et boucle
  const num = String(p.guest ? '?' : p.num), put = (t, x, y, px, fill) => { g.save(); g.translate(x, y); g.scale(1, .7); g.font = `800 ${px}px ${FONT()}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(t, 0, 0); g.restore(); };
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(W / 2 + 24, 88, 64, 38, 7); g.fill(); put(num, W / 2 + 56, 108, 44, '#17181c'); put('PCB', W / 2 - 56, 106, 30, ink);
  for (const x of [0, W]) put(num, x, 122, 124, ink);                                                                                 // grand numéro dans le dos
  return c;
}
function paintLimb(p) {   // bras et jambes : la couleur, avec une bande sur le côté extérieur
  const c = document.createElement('canvas'); c.width = 128; c.height = 4; const g = c.getContext('2d'); g.fillStyle = p.color; g.fillRect(0, 0, 128, 4); g.fillStyle = shade(p.color, .62); g.fillRect(22, 0, 20, 4); g.fillStyle = '#fff'; g.fillRect(20, 0, 3, 4); g.fillRect(41, 0, 3, 4); return c;
}
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; }

// ---- le corps ----
const UP = new THREE.Vector3(0, 1, 0);
function limb(a, b, r1, r2, mat) {   // tronc de cône entre deux points, r1 au départ
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 14, 1), mat);
  m.position.copy(A).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize()); return m;
}
const ball = (p, r, mat, s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat); m.position.set(...p); if (s) m.scale.set(...s); return m; };
function boot(mat, sole, band) {   // bottine de pilote : fine, montante, semelle mince
  const s = new THREE.Shape(); s.moveTo(-.07, .014); s.lineTo(.175, .014); s.quadraticCurveTo(.205, .016, .2, .04); s.quadraticCurveTo(.185, .066, .12, .08); s.lineTo(.05, .105); s.lineTo(.038, .175); s.lineTo(-.062, .175); s.lineTo(-.076, .055); s.quadraticCurveTo(-.08, .016, -.07, .014);
  const g = new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelThickness: .02, bevelSize: .016, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -.025); g.rotateY(-Math.PI / 2);
  const o = new THREE.Group(), so = new THREE.Mesh(new THREE.BoxGeometry(.088, .016, .3), sole); so.position.set(0, .008, .062); o.add(new THREE.Mesh(g, mat), so);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(.058, .056, .022, 16), band); top.position.set(0, .185, -.012); top.scale.z = 1.12; o.add(top); return o;
}
function build(p, face) {
  const G = new THREE.Group(), L = c => new THREE.MeshLambertMaterial(c), st = tex(paintSuit(p)); st.offset.x = .5;
  const suit = L({ map: st }), limbM = L({ map: tex(paintLimb(p)) }), plain = L({ color: p.color }), dark = L({ color: shade(p.color, .62) }), white = L({ color: 0xf4f3ee }), black = L({ color: 0x1b1c20 }), skin = L({ color: face.skin });
  // buste : profil tourné puis aplati d'avant en arrière
  const prof = [[.02, .8], [.14, .83], [.178, .9], [.172, .98], [.16, 1.05], [.168, 1.16], [.192, 1.3], [.2, 1.38], [.176, 1.435], [.1, 1.475], [.062, 1.49]].map(([r, y]) => new THREE.Vector2(r, y));
  const tg = new THREE.LatheGeometry(prof, 28); { const P = tg.attributes.position, U = tg.attributes.uv; for (let i = 0; i < P.count; i++) U.setY(i, (P.getY(i) - .8) / .69); }   /* la toile suit la hauteur réelle */
  const torso = new THREE.Mesh(tg, suit); torso.scale.z = .64; G.add(torso);
  for (const s of [-1, 1]) {
    G.add(ball([s * .198, 1.395, 0], .072, plain, [1, .92, .98]));
    // le bras gauche du pilote (côté +x) porte le casque : il est un peu écarté
    const out = s > 0 && face.kind !== 2 ? .03 : 0, el = [s * (.252 + out), 1.13, -.012], wr = [s * (.246 + out * 1.6), .9, .035], turn = m => { if (s < 0) m.rotateY(Math.PI); return m; };   /* bande vers l'extérieur */
    G.add(turn(limb([s * .214, 1.4, 0], el, .064, .054, limbM)), turn(limb(el, wr, .053, .043, limbM)), ball(el, .054, plain));
    G.add(ball([wr[0], wr[1] - .058, wr[2] + .012], .046, black, [.85, 1.4, 1.05]), limb([wr[0], wr[1] + .028, wr[2] - .004], wr, .047, .047, dark));
    const kn = [s * .096, .5, .012]; G.add(turn(limb([s * .092, .9, 0], kn, .097, .074, limbM)), turn(limb(kn, [s * .098, .16, 0], .073, .057, limbM)), ball(kn, .074, plain));
    const b = boot(dark, white, white); b.position.set(s * .1, 0, -.02); b.rotation.y = s * .2; G.add(b);
  }
  // cou, col, tête
  const hy = 1.5 + .03 + .118 * HEAD, ry = .118 * HEAD, rx = ry * clamp(face.ratio, .66, .9), rz = ry * .86, big = face.kind === 2 ? 1.2 : 1;
  G.add(limb([0, 1.44, -.004], [0, hy - ry * .55, 0], .054, .05, skin));
  const col = new THREE.Mesh(new THREE.CylinderGeometry(.066, .074, .05, 20, 1, true), L({ color: shade(p.color, .8), side: THREE.DoubleSide })); col.position.set(0, 1.492, -.004); G.add(col);
  const head = new THREE.Mesh(headGeo(face.kind), L({ map: tex(face.c) })); head.scale.set(rx * big * (face.kind === 2 ? 1.06 : 1), ry * big, rz * big * (face.kind === 2 ? 1.12 : 1)); head.position.set(0, hy + (big - 1) * ry * .4, .004); G.add(head);
  if (face.kind === 1) {   // cheveux longs : une calotte derrière la tête et une nappe jusqu'aux épaules
    const hm = L({ color: face.hair, side: THREE.DoubleSide }), cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16, Math.PI, Math.PI), hm); cap.scale.set(rx * 1.07, ry * 1.05, rz * 1.1); cap.position.set(0, hy + .004, -.006); G.add(cap);
    const top = hy - ry * .1, bot = 1.45, fall = new THREE.Mesh(new THREE.CylinderGeometry(rx * 1.07, rx * .9, top - bot, 18, 1, true, Math.PI * .5, Math.PI), hm); fall.position.set(0, (top + bot) / 2, -.008); G.add(fall);
  }
  if (face.kind !== 2) {   // casque tenu à la main, visière vers l'avant
    const hc = p.helmet, h = new THREE.Group(), sh = new THREE.Mesh(headGeo(2), L({ map: tex(paintHelmet(hc).c) })); sh.scale.set(.118, .128, .135); h.add(sh); h.position.set(.32, .722, .05); h.rotation.set(.1, -.5, -.1); G.add(h);
  }
  // socle tournant
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.36, .375, .05, 40), L({ color: 0xe6e4dd })); base.position.y = -.026; G.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.348, .013, 8, 48), plain); ring.rotation.x = Math.PI / 2; ring.position.y = .002; G.add(ring);
  const sd = new THREE.Mesh(new THREE.CircleGeometry(.27, 28), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .16, depthWrite: false })); sd.rotation.x = -Math.PI / 2; sd.position.y = .003; sd.scale.set(1, .72, 1); G.add(sd);
  return G;
}
function faceOf(p) {   // toile de la tête : la photo si le joueur en a une, sinon un casque fermé
  if (memo.has(p.id)) return Promise.resolve(memo.get(p.id));
  if (!p.src || !p.face) { const f = paintHelmet(p.helmet); memo.set(p.id, f); return Promise.resolve(f); }
  return new Promise(ok => { const im = new Image(); im.onload = () => { let f; try { f = bakeHead(im, p.face); } catch { f = paintHelmet(p.helmet); } memo.set(p.id, f); ok(f); }; im.onerror = () => ok(paintHelmet(p.helmet)); im.src = p.src; });
}
function drop(o) { o.traverse(m => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); }

// Scène. show(root, entries) : entries = [{ el, p }] ; chaque pilote est dessiné dans le rectangle de son élément « el », placé dans « root » (qui doit être positionné).
// La toile et son moteur de rendu sont créés à l'ouverture et rendus à la fermeture : rien ne reste en mémoire pendant qu'on roule.
export function pilotStage(idle = () => false) {   // idle() vrai : on ne dessine pas (une vidéo passe par-dessus, par exemple)
  let R = null, canvas = null, root = null, raf = 0, items = [], gen = 0, t0 = 0, still = false, fix = null, view = null;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(19, 1, .5, 30);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a6, 2.5)); const sun = new THREE.DirectionalLight(0xfff4e6, 1.5); sun.position.set(-2.5, 4, 5); scene.add(sun);
  const box = el => { let x = 0, y = 0, e = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return [x, y, el.offsetWidth, el.offsetHeight]; };
  const loop = now => { raf = requestAnimationFrame(loop); if (!idle()) draw(now); };
  function draw(now) {
    if (!R || !items.length) return; const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
    const pr = Math.min(devicePixelRatio || 1, 3); if (canvas.width !== Math.round(W * pr) || canvas.height !== Math.round(H * pr)) { R.setPixelRatio(pr); R.setSize(W, H, false); }
    R.setScissorTest(false); R.clear(); R.setScissorTest(true); const t = (now - t0) / 1000;
    for (const it of items) {
      if (!it.g || !it.el.isConnected) continue; let [x, y, w, h] = box(it.el); if (w < 4 || h < 4) continue; const w0 = w; x -= w * .25; w *= 1.5;   /* le dessin déborde un peu sur les cases voisines (le casque à la main), mais les socles ne se touchent pas */
      const ph = t * .72 - it.k * .55, a = fix != null ? fix : still ? .35 : ph - .5 * Math.sin(ph);   /* s'attarde de face, passe vite de dos */
      it.g.rotation.y = a; it.g.visible = true; cam.aspect = w / h;
      // cadrage : le pilote entier, socle compris, quelle que soit la forme de la case
      const need = view ? view[0] : Math.max(2.1, .77 * h / w0), d = need / 2 / Math.tan(cam.fov * Math.PI / 360), cy = view ? view[1] : need / 2 - .13; cam.position.set(0, view ? cy : cy + .32, d); cam.lookAt(0, cy, 0); cam.updateProjectionMatrix();   /* pieds en bas de la case */
      R.setViewport(x, H - y - h, w, h); R.setScissor(x, H - y - h, w, h); R.clearDepth(); R.render(scene, cam); it.g.visible = false;
    }
  }
  const clear = list => { for (const it of list) if (it.g) { scene.remove(it.g); drop(it.g); it.g = null; } };
  return {
    show(to, entries) {
      if (R && to !== root) this.stop();
      if (!R) {
        root = to; canvas = document.createElement('canvas'); canvas.className = 'pStage';
        try { R = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); } catch { R = null; canvas = null; return false; }
        R.setClearColor(0x000000, 0); R.autoClear = false; root.prepend(canvas); t0 = performance.now(); still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      }
      // mêmes joueurs qu'avant : on garde les pilotes déjà construits, on ne change que leur case
      const my = ++gen, old = new Map(items.map(it => [it.p.id, it])); items = entries.map((e, k) => { const o = old.get(e.p.id); old.delete(e.p.id); return { el: e.el, p: e.p, k, g: o ? o.g : null }; }); clear([...old.values()]);
      for (const it of items) if (!it.g) faceOf(it.p).then(f => { if (my !== gen || !R || it.g) return; it.g = build(it.p, f); it.g.visible = false; scene.add(it.g); });
      if (!raf) raf = requestAnimationFrame(loop); return true;
    },
    stop() {
      gen++; cancelAnimationFrame(raf); raf = 0; clear(items); items = [];
      if (R) { R.dispose(); try { R.forceContextLoss(); } catch { } R = null; } if (canvas) canvas.remove(); canvas = null; root = null;
    },
    get on() { return !!R; }, pose(a, v = null) { fix = a; view = v; }, get memo() { return memo; }, paint() { draw(performance.now()); },   /* pour les essais : fige l'angle, dessine tout de suite */ get n() { return items.filter(i => i.g).length; }, get info() { return R ? { calls: R.info.render.calls, tris: R.info.render.triangles } : null; },
  };
}
