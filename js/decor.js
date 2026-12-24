// Décor de chaque piste, relevé sur la vidéo embarquée et la photo aérienne.
// Tout ce qui borde la piste est repéré par le mètre de piste (0 = ligne de départ, sens normal) et le côté
// (L = à gauche du pilote, R = à droite). Les décalages sont comptés du bord du bitume à la face de l'objet.
// px = point de la photo aérienne, pour ce qui est loin de la piste (bâtiments, parking, bois).
//
// walls : [de, à, côté, décalage | [début, fin], type, options]
//   tyres : piles de pneus couchés   { h: pneus par pile, col: suite de couleurs (r w k b y g), base: couleur des pneus du dessous,
//                                      belt: hauteur d'une bâche noire devant, big: grosseur, deco: ne bloque pas le kart }
//   belt  : bâche noire (bande transporteuse)   conc : muret   hedge : haie   wire, net, stake : clôtures légères
//   fence : grillage rigide (décor seul)   none : limite sans objet (passage fermé)
// kerbs : [de, à, côté, largeur, style (brick groove block apron red pale tar sand), { apron, ap, off }]
const karts = () => { const o = [], cols = [0xe9e8e2, 0x23252b, 0xe9e8e2, 0xb5231d, 0x23252b, 0xe9e8e2]; let k = 0;
  for (const [x0, y0, n] of [[600, 318, 7], [606, 338, 7], [616, 358, 6], [632, 378, 5]]) for (let i = 0; i < n; i++) o.push({ px: [x0 + i * 15.5, y0 - i * 2.2], w: 1.25, d: 1.8, h: .5, rot: .19, col: cols[k++ % cols.length], flat: 1 });
  return o; };

export const DECOR = {
  // Piste couverte : une halle à charpente métallique, sol en bitume sombre, barrières noires basses à bandeaux,
  // cordes peintes en rouge. Les barrières, les bandeaux et les cordes sont posés tout seuls le long du tracé (voir world.js).
  // indoor : { pad: recul des murs derrière la piste, west: place en plus côté stands, eave / ridge: hauteurs du toit, bay: travée, grid: [de, à] }
  // Les positions sont en mètres depuis la ligne de départ, sur un tour de 376 m (voir outils/roazhon.mjs).
  'Roazhon': {
    lineW: .11, dark: .6,
    indoor: { pad: 2.6, west: 15, eave: 6.2, ridge: 8.8, bay: 6, grid: [3, 20] },
    cones: [[45, 'R', .2], [89, 'L', .25], [154, 'R', .25], [197, 'L', .2], [248, 'R', .25], [299, 'L', .2]],
    marks: [[358, 'R', 'portique rouge des stands', 'ms'], [340, 'R', 'karts rangés', 'mp']],   // repères de pilotage en plus de ceux tirés du décor : [mètre, côté, nom, genre]
    props: [
      // stands, à l'ouest du couloir de départ : karts rangés en épi, portique des temps en échafaudage rouge avec son écran, comptoir
      ...Array.from({ length: 14 }, (_, k) => ['box', 340 + (k % 7) * 2.3, 'R', 3.2 + (k / 7 | 0) * 3.4, { w: 1.8, d: 1.25, h: .5, rot: .35, col: [0xe9e8e2, 0x23252b, 0xb5231d][k % 3], top: 0x2b2d31, sh: 0 }]),
      ...[[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].map(([a, b]) => ['pole', 358 + a, 'R', 6.5 + b, { h: 4.6, r: .05, col: 0xc0261f }]),
      ['box', 358, 'R', 6.5, { w: 2.5, d: 2.5, h: .1, y0: 2.3, col: 0x8a6a45, sh: 0 }], ['box', 358, 'R', 6.5, { w: 2.5, d: 2.5, h: .08, y0: 4.5, col: 0xc0261f, sh: 0 }],
      ['box', 358, 'R', 5.3, { w: 2.3, d: .12, h: 1.3, y0: 3, rot: Math.PI / 2, col: 0x101318, sh: 0 }],
      ['box', 348, 'R', 12.5, { w: 9, d: 1.1, h: 1.1, col: 0x2a2c31, top: 0xd8d4c8, sh: 0 }],
    ],
  },
  'Lohéac': {
    lineW: .13,
    tone: [[7, 10, .94], [24, 50, 1.07], [50, 62, 1.04], [62, 90, .96], [104, 126, 1.05], [215, 240, 1.04], [250, 320, 1.06], [354, 368, .9]],
    bridge: { cut: .5, sign: 'ACTARUS' },
    walls: [
      // --- côté droit ---
      [543, 559, 'R', .55, 'tyres', { h: 3, col: 'rrrwww', belt: .5 }],                 // mur des stands, de l'ouverture jusqu'après la ligne
      [9, 17, 'R', [.55, 4.4], 'tyres', { h: 2, col: 'rrrwww' }],                      // il file tout droit, la piste tourne
      [17, 30, 'R', 4.4, 'tyres', { h: 2, col: 'rrwwwrrrww', base: 'k' }],             // extérieur de l'épingle 1
      [17, 41, 'R', 5.8, 'hedge', { h: 2.7 }],                                         // haie juste derrière
      [48, 57, 'R', [.8, .65], 'tyres', { h: 2, col: 'rrwwwrrrww', base: 'k' }],        // corde du droite : langue d'herbe bordée de pneus, dessus rouges et blancs
      [57, 61, 'R', .65, 'tyres', { h: 2, col: 'k' }],                                  // le nez est noir
      [62, 90, 'R', 11.5, 'hedge', { h: 2.3 }],
      [93, 99, 'R', [2.4, .5], 'tyres', { h: 3, col: 'k' }],                           // extérieur de l'épingle 2 : le mur noir part en retrait puis longe le bord
      [99, 122, 'R', .5, 'tyres', { h: 4, col: 'mmkmmmwmmkmm', base: 'k' }],           // dessus bordeaux
      [104, 122, 'R', 1.26, 'tyres', { h: 2, col: 'rrrrwwww', deco: 1 }],              // le même mur vu d'en bas : rouge et blanc
      [124, 127, 'R', [1.5, .45], 'belt', { h: 1.9, deck: 1, back: 1 }],               // parapet droit du pont, plus haut que le casque
      [127, 136, 'R', .45, 'belt', { h: 1.9, deck: 1, back: 1 }],
      [136, 138, 'R', [1.5, 2], 'conc', { h: .75, t: .5 }], [138, 140, 'R', [2, 2.5], 'conc', { h: .75, t: .5, col: [.88, .2, .16] }], [140, 142, 'R', [2.5, 3], 'conc', { h: .75, t: .5 }],   // trois gros blocs blanc, rouge, blanc
      [150, 163, 'R', [3.6, 2.4], 'tyres', { h: 2, col: 'mmmwww' }],                   // extérieur du gauche après le pont
      [163, 181, 'R', [2.4, 2], 'tyres', { h: 2, col: 'mmmwww' }],                     // la barrière type : une rangée, deux pneus de haut, par groupes de trois
      [155, 166, 'R', [6.5, 3.2], 'wire'], [166, 219, 'R', 3.2, 'wire'],               // clôture au milieu de la bande d'herbe entre les deux lignes droites
      [280, 292, 'R', 3.5, 'tyres', { h: 2, col: 'k' }],                               // barrière noire basse, au milieu de la bande d'herbe
      [372, 401, 'R', 3, 'stake'],
      [401, 414, 'R', [3, 3.3], 'tyres', { h: 2, col: 'wwwrrrwwwrrrrrk', big: 1.35 }],  // gros pneus au milieu de l'îlot de l'épingle sud
      [460, 469, 'R', [1.8, .5], 'belt', { h: .95 }], [469, 484, 'R', .5, 'belt', { h: .95 }],   // entonnoir noir du passage sous le pont
      [489, 494, 'R', .72, 'tyres', { h: 3, col: 'r', base: 'k', belt: .42 }],          // corde du droite après le pont : quatre piles au ras de la ligne blanche
      [494, 503, 'R', [.72, .5], 'tyres', { h: 2, col: 'wwwrrrrkrrrrwww' }],
      [508, 520, 'R', 2.3, 'tyres', { h: 2, col: 'rrrwww', base: 'k' }],
      [520, 526, 'R', [2.3, 3.4], 'none'], [526, 530, 'R', [3.4, 1.3], 'none'],        // entrée des stands, fermée par des cônes
      [530, 535, 'R', [1.3, .55], 'tyres', { h: 3, col: 'rrrwww', belt: .5 }],
      [535, 541, 'R', .55, 'tyres', { h: 3, col: 'rrrwww', belt: .5 }],
      [541, 543, 'R', .55, 'none'],                                                    // ouverture dans le mur des stands
      // --- côté gauche ---
      [528, 572, 'L', 9.5, 'stake'],                                                   // piquets dans la pelouse, le long de la ligne droite de départ
      [59, 68, 'L', [5.6, 2.7], 'tyres', { h: 2, col: 'wwrkkgwyrrkwgkwrr' }],          // rangée droite qui se rapproche de la piste
      [107, 114, 'L', [2.8, 1.1], 'tyres', { h: 3, col: 'wwwrrrwww', base: 'k' }],
      [114, 136, 'L', 1, 'belt', { h: 1, deck: 1, back: 1 }],                          // parapet gauche du pont
      [136, 146, 'L', [1.4, 5.5], 'tyres', { h: 3, col: 'wwwwrrrr', belt: .4 }],
      [146, 153, 'L', 5.5, 'net'], [153, 185, 'L', [5.5, 6], 'wire'],                  // clôture légère, un seul tronçon en filet vert vif
      [185, 199, 'L', [6.5, 2.6], 'tyres', { h: 1, col: 'wwkwwwrw' }],                 // bordure basse du paddock
      [185, 199, 'L', [7.4, 3.5], 'wire', { deco: 1 }],
      [200, 204, 'L', 1.7, 'conc', { h: .6, t: .5, col: [.66, .36, .29] }],               // blocs rouille
      [204, 212, 'L', 1.2, 'belt', { h: .9 }],
      [212, 229, 'L', 1.3, 'tyres', { h: 3, col: 'rrrwww' }],                          // extérieur de l'épingle nord
      [229, 238, 'L', 1.5, 'tyres', { h: 2, col: 'kkwkwkkrkwkk' }],
      [238, 242, 'L', [1.5, 2.5], 'tyres', { h: 3, col: 'r', base: 'k' }],             // devant la cabane : piles noires, pneu du dessus rouge
      [242, 251, 'L', [2.5, 3.6], 'tyres', { h: 3, col: 'wwkwkkwwkkk', base: 'k' }],
      [250, 322, 'L', 4.8, 'wire'], [322, 336, 'L', [4.8, 3.6], 'wire'], [336, 350, 'L', 3.6, 'wire'], [350, 370, 'L', [3.6, 5], 'wire'], [370, 403, 'L', [5, 6.3], 'wire'],
      [352, 368, 'L', [3.1, 4.3], 'tyres', { h: 1, col: 'k', deco: 1 }],
      [345, 350, 'L', 4.6, 'hedge', { h: 2.6, deco: 1 }], [350, 370, 'L', [4.6, 7], 'hedge', { h: 2.4, deco: 1 }], [370, 403, 'L', [7, 9], 'hedge', { h: 2.2, deco: 1 }],
      [403, 414, 'L', 2, 'tyres', { h: 2, col: 'kkkwkkkkwkk' }],
      [414, 425, 'L', 1.5, 'tyres', { h: 3, col: 'wwrrwwwrr' }],                       // extérieur de l'épingle sud
      [425, 434, 'L', 1.3, 'tyres', { h: 2, col: 'wwwrrr', belt: .25 }],
      [457, 461, 'L', 1.5, 'tyres', { h: 3, col: 'k' }],
      [461, 469, 'L', [1.5, .5], 'belt', { h: .95 }], [469, 478, 'L', .5, 'belt', { h: .95 }],
      [503, 509, 'L', [2.4, 1.6], 'tyres', { h: 2, col: 'wwwrrrwww' }],
    ],
    // rangées droites, d'un point à un autre : [[mètre, côté, écart], [mètre, côté, écart], options des pneus]
    rows: [[[226, 'R', 1.6], [226, 'R', 5.9], { h: 2, col: 'mmmmwww', big: 1.15 }]],     // pointe de l'îlot de l'épingle nord : part du vibreur et s'enfonce dans l'herbe
    islands: [[58.6, 'R', 1.05, 10, 'rwkrwk', 2], [460, 'L', 2.15, 5, 'k', 4], [530, 'R', 1.5, 1, 'r', 4], [543.3, 'R', .5, 1, 'r', 3], [141, 'R', 2.9, 2, 'k', 3]],
    kerbs: [
      [16, 23, 'L', .9, 'groove'], [32, 45, 'L', 1.1, 'groove', { apron: 1.7 }], [63, 73, 'L', 1, 'groove'], [73, 78, 'L', .9, 'sand'],
      [94, 104, 'L', 1.1, 'brick', { apron: 1.2 }], [148, 162, 'L', 1, 'block'], [200, 212, 'L', 1.2, 'apron'],
      [214, 236, 'L', 1.2, 'sand'], [236, 247, 'L', 1.2, 'tar', { apron: .7, ap: 'sand' }], [247, 253, 'L', 1.1, 'brick'], [322, 357, 'L', 1.5, 'tar'],
      [369, 380, 'L', 1, 'block'], [380, 383, 'L', .6, 'tar'], [384, 397, 'L', .7, 'sand'], [397, 403, 'L', .8, 'pale'], [425, 442, 'L', 1.1, 'brick'], [449, 459, 'L', 1.2, 'brick', { apron: .5 }],
      [478, 488, 'L', .5, 'block'], [501, 510, 'L', 1, 'block', { apron: 1.4 }], [510, 529, 'L', .3, 'pale'], [529, 539, 'L', .9, 'block'],
      [78, 88, 'R', .8, 'sand'], [122, 126, 'R', .6, 'pale'], [222, 234, 'R', 1.4, 'brick', { apron: 2, ap: 'sand' }], [334, 348, 'R', 1.2, 'groove'],
      [412, 428, 'R', 1.4, 'brick', { apron: 1 }], [508, 518, 'R', .9, 'block'], [518, 531, 'R', 3.6, 'tar'],
    ],
    cones: [[33, 'L', 1.3, 0x3d3b3a], [96, 'L', 1.5], [153, 'L', 2.5], [338, 'R', 3.3, 0xe07a3a], [340, 'R', 3.9, 0xe07a3a], [342.5, 'R', 3.1, 0xe07a3a], [450, 'L', 2.8],
      [542, 'R', .9, 0xe8a586], [521, 'R', 2.5], [523, 'R', 3], [525, 'R', 3.2], [527, 'R', 2.9], [529, 'R', 1.9]],
    earth: [[240, 'L', 1.6, 2.4], [256, 'L', .7, 1.6], [386, 'L', .9, 1.7], [410, 'R', 2.4, 2.2], [13, 'L', 5.5, 1.3, 1], [349, 'R', 9.5, 5.5, 1], [355, 'R', 10.5, 4.5, 1]],
    props: [
      ['box', 5, 'R', 2.2, { w: .85, d: .6, h: 2.8, col: 0x9c9a94 }],                  // écran des temps sur son pilier, éteint
      ['box', 5, 'R', 2.2, { w: 2.1, d: .3, h: 1.25, y0: 2.8, col: 0x1b2230, sh: 0 }], ['box', 5, 'R', 2.2, { w: 2, d: .7, h: .08, y0: 4.12, col: 0x8a8d90, sh: 0 }],
      ['pole', 141, 'R', 2.2, { h: 8.5, lamp: 1, col: 0x2a2f3a }],                     // mât d'éclairage au bout du pont
      ['box', 126, 'L', 1.07, { w: 1.5, d: .14, h: .14, y0: 1, deck: 1, col: 0xf0f0ea, sh: 0 }],
      ['cyl', 198.7, 'L', 1.6, { r: .45, h: 1, col: 0xc6c6c0 }], ['cyl', 199.6, 'L', 1.6, { r: .45, h: 1, col: 0xc6c6c0 }],
      ['cyl', 465.5, 'L', 2.7, { r: .55, h: .5, col: 0x8d8a84 }], ['cyl', 466.7, 'L', 3.4, { r: .4, h: .4, col: 0x99968e }],   // blocs de pierre au pied de la culée
      ['panel', 411, 'L', 2.7, { w: 1.2, h: 1, col: 0xf2f2ee, rot: 0 }],
      // banderoles du pont, face au pilote qui arrive par en dessous (textes illisibles sur la vidéo : de simples bandes)
      ['panel', 121.2, 'R', 1.75, { rot: 0, w: 3.5, h: 1.5, y0: .2, col: 0xc0261f, stripe: [0xf4f1ea, .16, .42] }],
      ['panel', 125.6, 'R', 1.18, { deck: 1, rot: -.37, w: 2.2, h: 1.1, y0: .5, col: 0xf4f4f0, stripe: [0x26324a, .3, .36] }],
      ['panel', 134.2, 'R', .74, { deck: 1, rot: 0, w: 2.4, h: 1, y0: .6, col: 0xf1f0ea, stripe: [0x8a8f98, .12, .5] }],
      ['panel', 138.6, 'R', 3.2, { rot: -.3, w: 2.2, h: 1.1, y0: .3, col: 0x5a1f2e, stripe: [0xe7b9c6, .2, .4] }],
    ],
    build: [
      { px: [588, 80], w: 20, d: 24, h: 8.6, rot: .24, col: 0x59636f, roof: 0x4b515c, eave: .5, win: [['E', 4, 3.2, .1, 2.8, 0xe9e9e4]] },                                   // grand hall
      { px: [563, 208], w: 25, d: 5.6, h: 7, rot: .19, col: 0xd3d6d6, roof: 0x9a9fa3, eave: .4, win: [['S', 0, 21, 4.3, 1.25], ['S', 0, 23.4, .15, 2.7, 0x14181c]] },   // façade : bardage clair, bandeau de vitres, rez-de-chaussée ouvert et sombre
      { px: [567, 252], w: 22, d: 4.4, h: .16, z: 2.95, rot: .19, col: 0x97a59a, flat: 1 },                                        // auvent translucide gris-vert
      { px: [716, 184], kind: 'silo', r: 1.8, h: 7.6, col: 0xbfc4c8, top: 0xaab0b5 },                                              // tour ronde au bout du bâtiment
      { px: [420, 238], kind: 'silo', r: 1.6, h: 10.5, col: 0xc9cdd0, top: 0xb4b9bd },                                             // silo
      { px: [462, 262], w: 5.5, d: 3.4, h: 3, rot: .19, col: 0xcfd1d0, roof: 0xa9adb0, eave: .3 },
      { at: [6.5, 80], w: 15, d: 7, h: 4.6, rot: .06, col: 0xc9b9a6, roof: 0x4a4f5a, gable: 3.4, win: [['S', -3.5, 1, 1.2, 1.3, 0xf2f0ea], ['S', 2.5, 2.4, .1, 2.2, 0xf2f0ea], ['S', 2.5, 1.5, 4.6, 1.6, 0xc99a8c]] },   // maison de pierre, toit d'ardoise
      { at: [32.6, 62.8], w: 3, d: 2.6, h: 2, rot: -.98, col: 0x7a7168, roof: 0x4a4b50, gable: .9 },                                // cabane
      { px: [258, 232], w: 2.2, d: 5.4, h: 2.5, rot: .5, col: 0xf0efe9 }, { px: [228, 262], w: 2.1, d: 5, h: 2.3, rot: .5, col: 0xe9e8e2 }, { px: [150, 150], w: 2, d: 4.6, h: 1.7, rot: .1, col: 0x8f959c },   // véhicules du parking
      { at: [-28.4, 38.8], kind: 'car911', w: 4.3, d: 1.66, h: 1.32, rot: .09 },                                                  // la Porsche 911 noire, seule au coin du parking, face à ceux qui arrivent sur la ligne
      ...karts(),
    ],
    paved: [
      { px: [[352, 366], [450, 372], [590, 384], [640, 397], [690, 412], [746, 442], [792, 412], [776, 300], [764, 200], [758, 60], [700, 60], [700, 296], [545, 296], [430, 286], [350, 330]], col: 0xb4b0a8 },   // paddock
      { px: [[100, 60], [420, 40], [430, 180], [405, 330], [240, 330], [100, 240]], col: 0xc4b79f },                               // parking de gravier
      { i: 351.5, side: 'R', off: 9.8, r: 2.4, col: 0x66788a },                                                                    // flaque au fond du creux
      { px: [[20, 250], [70, 240], [122, 600], [172, 900], [216, 1300], [240, 1528], [192, 1528], [162, 1300], [120, 900], [70, 600]], col: 0x8d8a86 },   // route
    ],
    woods: [
      { along: [14, 30, 'R', 8.6], rows: 1, step: 5.5, mix: [2, 2, 0], h: [6, 8.5], under: 0 },                 // grands arbres ronds derrière l'épingle 1
      { along: [28, 44, 'R', 9.8], rows: 2, step: 5.5, mix: [0, 1, 2, 0, 3], h: [7, 10.5], under: 0 },
      { along: [62, 88, 'R', 13.5], rows: 1, step: 6.5, mix: [0, 1, 2], h: [5, 8.5], under: 0 },
      { along: [84, 100, 'R', 10.5, 9.5], rows: 2, step: 4.5, mix: [0, 1, 0, 3, 1], h: [9, 12.5], under: 2.2 },   // rideau serré autour de l'épingle 2
      { along: [212, 250, 'L', 3.6, 5.2], rows: 2, step: 4.5, mix: [0, 2, 1, 0], h: [6, 9.5], under: 2.2 },   // buissons et arbres derrière les pneus de l'épingle nord
      { along: [250, 322, 'L', 6.4], rows: 2, step: 4, mix: [0, 1, 0, 1, 3, 0], h: [9, 12.5], under: 2.8 },   // mur d'arbres à l'est, juste derrière le grillage
      { along: [322, 350, 'L', 5.2, 5], rows: 2, step: 4, mix: [0, 3, 1, 0], h: [9, 12], under: 2.8 },
      { along: [350, 412, 'L', 10, 12.5], rows: 2, step: 5.5, mix: [0, 1, 2, 0], h: [7, 10.5], under: 0 },
      { px: [[1085, 40], [1010, 0]], rows: 2, mix: [2, 0, 1], h: [8, 12], under: 0 },
      { px: [[330, 1250], [300, 1340], [330, 1440], [440, 1500]], rows: 2, mix: [0, 1, 2, 3], h: [6, 9.5], under: 2.2 },
      { px: [[60, 420], [40, 700], [70, 1000], [110, 1300]], rows: 2, step: 6, mix: [2, 0, 1, 3], h: [8, 13], under: 0 },      // de l'autre côté de la route
    ],
    trees: [
      { i: 1, side: 'R', off: 4.9, k: 4, h: 5.6, w: 3.6 },                                              // palmier des stands
      { i: 67.6, side: 'L', off: 3.5, k: 2, h: 2.1, w: 1.5, tint: 0x9a4a40 },                            // arbuste rouge sombre
      { i: 77, side: 'R', off: 13, k: 2, h: 8.5, w: 6.5 }, { i: 79, side: 'R', off: 10.6, k: 2, h: 2.3, w: 2.6 },
      { i: 217, side: 'L', off: 3.6, k: 3, h: 7, w: 1.4 }, { i: 219.5, side: 'L', off: 5.4, k: 1, h: 9, w: 7, tint: 0xe6dca6 },   // tronc couvert de lierre, saule encore nu
      { i: 380, side: 'L', off: 7.6, k: 3, h: 3, w: 1.7 }, { i: 383, side: 'L', off: 7.7, k: 3, h: 2.8, w: 1.6 }, { i: 386, side: 'L', off: 7.8, k: 3, h: 3.1, w: 1.7 }, { i: 389, side: 'L', off: 7.9, k: 3, h: 2.9, w: 1.6 }, { i: 392, side: 'L', off: 8, k: 3, h: 3, w: 1.7 }, { i: 395, side: 'L', off: 8.1, k: 3, h: 2.8, w: 1.6 },   // thuyas taillés
      { i: 398.5, side: 'L', off: 11, k: 2, h: 9.5, w: 9.5, tint: 0x7c9468 },                            // gros arbre rond et sombre
      { i: 413, side: 'L', off: 7.4, k: 2, h: 5.6, w: 4.4 }, { i: 417, side: 'L', off: 7.2, k: 2, h: 5.4, w: 4.2 }, { i: 421, side: 'L', off: 7.4, k: 2, h: 5.7, w: 4.4 },
      { i: 340, side: 'R', off: 9, k: 2, h: .8, w: 1, tint: 0x6f8a5a },
      { px: [1150, 150], k: 2, h: 11 }, { px: [1210, 330], k: 0, h: 12 },
    ],
  },
};

// Les marges physiques de la piste (jusqu'où le kart peut aller de chaque côté) se déduisent de ce qui est dessiné :
// depuis chaque mètre de piste on regarde, perpendiculairement, le premier obstacle rencontré — barrière, clôture, haie,
// ou une autre branche du circuit. Là où rien n'arrête avant 7 m, la pelouse devient molle à 4,5 m du bord
// (T.soft) : on peut sortir large, on ne traverse pas pour couper.
const CAP = 14, SOFT = 4.5, HALF = .15;
// Vibreurs et tabliers dans la physique : [adhérence, vibration] de chaque revêtement (pavés, béton strié, blocs, tablier lisse, peinture, enrobé, sable)
const KERB = { brick: [.93, .55], groove: [.9, 1], block: [.93, .7], apron: [.95, .15], red: [.9, 0], pale: [.92, 0], tar: [.98, 0], sand: [.8, .25] };
export function applyDecor(T, D) {
  const N = T.N, ix = i => ((Math.round(i) % N) + N) % N, sg = s => s === 'L' ? 1 : -1, W = s => s > 0 ? T.wl : T.wr;
  if (D?.kerbs) {   // T.kerb : de chaque côté (0 = gauche, 1 = droite) et à chaque mètre, largeur roulable du vibreur (w) puis du tablier (aw), leur adhérence et leur vibration
    const mk = () => [new Float32Array(N), new Float32Array(N)], K = T.kerb = { w: mk(), g: mk(), r: mk(), aw: mk(), ag: mk(), ar: mk() };
    for (const [a, b, side, w = .6, style = 'brick', o = {}] of D.kerbs) { const sd = side === 'L' ? 0 : 1, len = Math.max(2, b - a), ta = q => Math.min(1, (q + .4) / 2.5, (len - q + .4) / 2.5), kk = KERB[style] || KERB.brick, ka = KERB[o.ap || 'apron'];
      for (let q = 0; q <= len; q++) { const i = ix(a + q), wq = .04 + (o.off || 0) + w * ta(q); if (wq <= K.w[sd][i]) continue; K.w[sd][i] = wq; K.g[sd][i] = kk[0]; K.r[sd][i] = kk[1];
        if (o.apron) { K.aw[sd][i] = o.apron * Math.sin(Math.PI * Math.min(1, q / len)) ** .7; K.ag[sd][i] = ka[0]; K.ar[sd][i] = ka[1]; } } }
  }
  if (!D?.walls) return T;
  const at = (q, s, off) => { const i = Math.floor(q), f = q - i, a = ix(i), b = ix(i + 1), n = s * (W(s)[a] * (1 - f) + W(s)[b] * f + off);
    return [(T.x[a] + T.nx[a] * n) * (1 - f) + (T.x[b] + T.nx[b] * n) * f, (T.y[a] + T.ny[a] * n) * (1 - f) + (T.y[b] + T.ny[b] * n) * f, T.z[a]]; };
  const segs = [];
  for (const [a, b, sd, off, type, o] of D.walls) { if (type === 'fence' || o?.deco) continue; const s = sg(sd), len = Math.max(1, b - a), d = o?.belt ? -.05 : 0; let p = null;
    for (let q = a; q <= b; q++) { const c = at(q, s, (Array.isArray(off) ? off[0] + (off[1] - off[0]) * (q - a) / len : off) + d); if (p) segs.push([p[0], p[1], c[0], c[1], c[2]]); p = c; } }
  for (const [A, B] of D.rows || []) { const p = at(A[0], sg(A[1]), A[2]), c = at(B[0], sg(B[1]), B[2]); segs.push([p[0], p[1], c[0], c[1], c[2]]); }
  for (const [i0, sd, off, n] of D.islands || []) { const i = ix(i0), c = at(i0, sg(sd), off), h = Math.min(2.5, .31 * Math.max(1.3, Math.sqrt(n) * 1.3)); segs.push([c[0] - T.tx[i] * h, c[1] - T.ty[i] * h, c[0] + T.tx[i] * h, c[1] + T.ty[i] * h, c[2]]); }
  const cell = new Map(), key = (x, y) => Math.floor(x / 8) * 1000 + Math.floor(y / 8);
  for (let i = 0; i < N; i++) { const k = key(T.x[i], T.y[i]); cell.has(k) ? cell.get(k).push(i) : cell.set(k, [i]); }
  const other = (x, y, self, z) => { const cx = Math.floor(x / 8), cy = Math.floor(y / 8);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const k of cell.get((cx + a) * 1000 + cy + b) || []) { const g = Math.abs(k - self); if (Math.min(g, N - g) < 24 || Math.abs(T.z[k] - z) > 1.2) continue;
      const dx = x - T.x[k], dy = y - T.y[k], v = dx * T.nx[k] + dy * T.ny[k]; if (Math.abs(dx * T.tx[k] + dy * T.ty[k]) < .7 && v < T.wl[k] && v > -T.wr[k]) return true; } return false; };
  T.soft = [new Float32Array(N), new Float32Array(N)];
  [[1, T.ml], [-1, T.mr]].forEach(([s, M], side) => {
    for (let i = 0; i < N; i++) {
      const ox = T.x[i] + T.nx[i] * s * W(s)[i], oy = T.y[i] + T.ny[i] * s * W(s)[i], dx = T.nx[i] * s, dy = T.ny[i] * s; let m = CAP;
      for (const [x0, y0, x1, y1, z] of segs) { if (Math.abs(z - T.z[i]) > 1.2) continue; const ex = x1 - x0, ey = y1 - y0, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((x0 - ox) * ey - (y0 - oy) * ex) / den, u = ((x0 - ox) * dy - (y0 - oy) * dx) / den; if (t > -.3 && t < m && u >= -.02 && u <= 1.02) m = Math.max(0, t); }
      for (let d = .5; d < m; d += .5) if (other(ox + dx * d, oy + dy * d, i, T.z[i])) { m = d - .5; break; }
      M[i] = m;
    }
    for (let p = 0; p < 2; p++) { for (let q = 1; q < 2 * N; q++) { const i = q % N, j = (q - 1) % N; if (M[i] > M[j] + T.ds) M[i] = M[j] + T.ds; } for (let q = 2 * N - 1; q > 0; q--) { const i = (q - 1) % N, j = q % N; if (M[i] > M[j] + T.ds) M[i] = M[j] + T.ds; } }
    for (let i = 0; i < N; i++) { T.soft[side][i] = M[i] > 7 ? SOFT : 0; M[i] = Math.max(.12, M[i] - HALF); }
  });
  return T;
}
