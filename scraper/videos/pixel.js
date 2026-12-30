// «Videojuego» (skill pixel-game) en 3D de vóxeles: vender el grano como un nivel de 8 bits, con precios reales.
// 0–1,2 s: nivel de desplazamiento lateral. El agricultor corre por el campo, salta un «bulo» y en el salto recoge tres
//          monedas (los precios de tres lonjas) que llenan el medidor PRECIOS del marcador.
// Corte a 1,2: la arena del jefe final, «VENDER A CIEGAS» (un saco gigante con los ojos vendados) con su barra de vida.
//          El agricultor le lanza la primera moneda (el precio más bajo): el jefe parpadea y la barra baja.
// 1,9–6 s: el jefe escupe bulos que vienen saltando; el agricultor los salta, lanza las otras dos monedas (la última,
//          el mejor precio, en pleno salto), el saco se vacía, el grano y las monedas caen y se quedan en el suelo,
//          NIVEL SUPERADO y la cuenta real de un camión de 25 t.
// Datos reales en spec.datos (los manda el robot): producto, filas [[lonja, €/t], …] de mayor a menor, camion (€).
// Todo es función de t; las animaciones de los muñecos van a 12 fotogramas por segundo, como un juego de 8 bits.
import { THREE, W, H, scene, camera, registrar, listo, clamp, lerp, easeIO, easeIn, mulberry32, v3, gradTex, enPantalla, datos } from './base.js';

const D0 = { producto: 'CEBADA', filas: [['Salamanca', 239], ['Segovia', 232], ['León', 228]], camion: 275,
  nota: 'Precios publicados por cada lonja (€/t). Sin portes ni calidad.' };
const D = () => datos() || D0;

const PAL = {
  hierba: '#5cb33a', tierra: '#8a5a32', tierraO: '#5e3b22', oro: '#f2c14e', oroO: '#b8862a', rojo: '#d94a3a', piel: '#e8b08a',
  pielO: '#c98d66', vaquero: '#3a5fa8', tinta: '#1f1a2e', gris: '#7c7f8f', grisC: '#a9acb8', crema: '#fff6e3', marron: '#6b4a2a',
  piedra: '#8d8a85', piedraO: '#6a6762', arpillera: '#c8a96e', arpilleraO: '#a88a52', granero: '#a8473f', granero2: '#8f3d3a',
  verde: '#3f8a2a', verde2: '#4f9e33', blanco: '#ffffff', paja: '#e0c25a',
};
const G = 36;                         // gravedad del juego (unidades/s²): la misma para saltos, monedas, bulos y grano
const U = 0.125, UB = 0.25;           // tamaño del vóxel: muñecos / jefe
const B = 205, F = 201.4;             // x del jefe y del agricultor en la arena

// ---------------------------------------------------------------- vóxeles: cajas [x0,y0,z0,x1,y1,z1,color] → una malla
function bloques(lista, u) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [x0, y0, z0, x1, y1, z1, hex] of lista) {
    const g = new THREE.BoxGeometry((x1 - x0) * u, (y1 - y0) * u, (z1 - z0) * u).toNonIndexed();
    g.translate((x0 + x1) / 2 * u, (y0 + y1) / 2 * u, (z0 + z1) / 2 * u);
    c.set(hex);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); col.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}
const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
function malla(lista, u, mat = MAT, sombra = true) { const m = new THREE.Mesh(bloques(lista, u), mat); m.castShadow = sombra; m.receiveShadow = true; return m; }

function suelo(x0, x1, z0, z1, capas, semilla) {     // bloques de 1×1×1 con un poco de variación de color, como un mapa de tiles
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), (x1 - x0) * (z1 - z0) * capas.length);
  const r = mulberry32(semilla), M = new THREE.Matrix4(), c = new THREE.Color(); let i = 0;
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) for (const [y, col, va] of capas) {
    M.makeTranslation(x + 0.5, y - 0.5, z + 0.5); m.setMatrixAt(i, M);
    c.set(col); const k = 1 + (r() - 0.5) * va; c.r *= k; c.g *= k; c.b *= k; m.setColorAt(i++, c);
  }
  m.receiveShadow = true; m.frustumCulled = false; return m;
}

// ---------------------------------------------------------------- luz y cielos (bandas, como un fondo de 8 bits)
camera.fov = 40; camera.updateProjectionMatrix();
const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b5a3a, 1.5); scene.add(hemi);
const sol = new THREE.DirectionalLight(0xfff4e0, 2.3); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024);
Object.assign(sol.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 60 }); sol.shadow.bias = -0.0006; scene.add(sol, sol.target);
const bandas = (cs) => { const st = []; cs.forEach((c, i) => { st.push([i / cs.length, c], [(i + 1) / cs.length - 0.0001, c]); }); const tx = gradTex(st); tx.magFilter = THREE.NearestFilter; return tx; };
const CIELO_DIA = bandas(['#3f7fd6', '#5b97e0', '#7db2ea', '#a6d3f2', '#cbe7f6']);
const CIELO_JEFE = bandas(['#2e2850', '#4a3466', '#8f3d5a', '#c25b6e', '#e8805e', '#f4b27e']);

// ---------------------------------------------------------------- el nivel (x de -10 a 26)
scene.add(suelo(-10, 26, -5, 2, [[0, PAL.hierba, 0.16], [-1, PAL.tierra, 0.2], [-2, PAL.tierraO, 0.2]], 3));
scene.add(malla([[-40, -6, -22, 70, -0.25, -5, PAL.verde2]], 1, MAT, false));                    // campo de detrás
{ const r = mulberry32(5), L = [];
  for (let cx = -24; cx < 60; cx += 7 + r() * 5) {                                               // colinas escalonadas
    const w = 5 + Math.round(r() * 4), h = 3 + r() * 5, col = r() < 0.5 ? PAL.verde : '#478f31';
    for (let i = -w; i <= w; i++) { const y = Math.max(0.5, Math.round(h * Math.cos(i / w * Math.PI / 2) * 2) / 2); L.push([cx + i, -1, -24 - r(), cx + i + 1, y, -22, col]); }
  }
  for (let x = -12; x < 30; x += 4.5 + r() * 3) {                                                // árboles al fondo del campo
    const z = -8 - r() * 4; L.push([x, -0.3, z, x + 0.5, 1.3, z + 0.5, PAL.marron], [x - 0.75, 1.1, z - 0.75, x + 1.25, 2.6, z + 1.25, PAL.verde], [x - 0.35, 2.6, z - 0.35, x + 0.85, 3.2, z + 0.85, '#478f31']);
  }
  scene.add(malla(L, 1, MAT, false)); }
const nubes = new THREE.Group(); scene.add(nubes);
{ const r = mulberry32(8), L = []; for (let x = -30; x < 50; x += 7 + r() * 6) { const y = 8 + r() * 4, z = -30;
    L.push([x, y, z, x + 4, y + 1, z + 1, PAL.blanco], [x + 0.8, y + 1, z, x + 3, y + 2, z + 1, PAL.blanco], [x - 0.8, y + 0.3, z, x + 0.2, y + 1, z + 1, PAL.blanco]); }
  nubes.add(malla(L, 1, new THREE.MeshBasicMaterial({ vertexColors: true }), false)); }
// cebada: tallos y espigas que se mecen
const ESP = []; { const r = mulberry32(11); for (let x = -10; x < 26; x += 0.3) for (const z of [-4.4, -3.75, -3.1]) ESP.push([x + r() * 0.14, z + r() * 0.2, 0.8 + r() * 0.35, r() * 6]); }
const geoTallo = new THREE.BoxGeometry(0.07, 1, 0.07); geoTallo.translate(0, 0.5, 0);
const tallos = new THREE.InstancedMesh(geoTallo, new THREE.MeshLambertMaterial({ color: '#b5a642' }), ESP.length);
const espigas = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.32, 0.17), new THREE.MeshLambertMaterial({ color: PAL.oro }), ESP.length);
tallos.frustumCulled = espigas.frustumCulled = false; espigas.castShadow = true; scene.add(tallos, espigas);

// ---------------------------------------------------------------- la arena del jefe (x de 190 a 216): granero al atardecer
scene.add(suelo(190, 217, -6, 3, [[0, PAL.piedra, 0.2], [-1, PAL.piedraO, 0.2], [-2, PAL.piedraO, 0.2]], 9));
{ const L = [];
  for (let x = 190; x < 217; x++) L.push([x, 0, -7, x + 0.94, 8.2 + (x % 3 === 0 ? 0.25 : 0), -6, x % 2 ? PAL.granero : PAL.granero2]);
  L.push([190, 2.9, -5.9, 217, 3.3, -5.6, PAL.marron], [190, 6.6, -5.9, 217, 7, -5.6, PAL.marron], [190, 8.4, -6.4, 217, 9.2, -5.4, PAL.tinta]);
  L.push([201.5, 0, -5.98, 208.5, 6, -5.9, '#5a2a26'], [201.5, 0, -5.9, 208.5, 0.4, -5.7, PAL.marron], [201.3, 0, -5.9, 201.7, 6.2, -5.6, PAL.crema],
    [208.3, 0, -5.9, 208.7, 6.2, -5.6, PAL.crema], [201.3, 6, -5.9, 208.7, 6.4, -5.6, PAL.crema]);
  for (const [x0, z0] of [[192, -4.6], [193.6, -4.4], [192.6, -3.2], [211.4, -4.6], [213, -4.3]]) {   // pacas de paja
    L.push([x0, 0, z0, x0 + 1.5, 1.1, z0 + 1, PAL.paja], [x0 + 0.35, 0, z0 - 0.02, x0 + 0.47, 1.12, z0 + 1.02, PAL.oroO], [x0 + 1.03, 0, z0 - 0.02, x0 + 1.15, 1.12, z0 + 1.02, PAL.oroO]);
  }
  L.push([192.4, 1.1, -4.5, 193.9, 2.2, -3.5, PAL.paja], [211.8, 1.1, -4.5, 213.3, 2.2, -3.5, PAL.paja]);
  scene.add(malla(L, 1)); }

// ---------------------------------------------------------------- muñecos
function granjero() {
  const Gr = new THREE.Group(), cuerpo = new THREE.Group(); Gr.add(cuerpo);
  const pierna = (z) => { const g = new THREE.Group(); g.position.set(0, 7.2 * U, z * U);
    g.add(malla([[-1, -6, -1, 1, 0, 1, PAL.vaquero], [-1.15, -7.2, -1.15, 2.3, -5.7, 1.15, PAL.marron]], U)); cuerpo.add(g); return g; };
  const pI = pierna(-1.2), pD = pierna(1.2);
  cuerpo.add(malla([[-1.7, 6.8, -2.5, 1.7, 13, 2.5, PAL.rojo], [1.7, 7, -1.7, 1.95, 11, 1.7, PAL.vaquero], [-1.8, 6.6, -2.6, 1.8, 7.7, 2.6, PAL.vaquero],
    [1.7, 11, -1.7, 1.95, 12.8, -1.0, PAL.vaquero], [1.7, 11, 1.0, 1.95, 12.8, 1.7, PAL.vaquero], [-1.75, 9, -2.55, 1.75, 9.4, 2.55, '#b23a2e']], U));
  const brazo = (z) => { const g = new THREE.Group(); g.position.set(0, 12.4 * U, z * U);
    g.add(malla([[-0.9, -5, -0.9, 0.9, 0.6, 0.9, PAL.rojo], [-0.9, -6.3, -0.9, 0.9, -5, 0.9, PAL.piel]], U)); cuerpo.add(g); return g; };
  const bI = brazo(-3.4), bD = brazo(3.4);
  const cab = new THREE.Group(); cab.position.set(0, 13 * U, 0); cuerpo.add(cab);
  cab.add(malla([
    [-0.8, 0, -0.8, 0.8, 0.8, 0.8, PAL.piel], [-2, 0.6, -2, 2, 5, 2, PAL.piel],                      // cuello y cabeza
    [-2.15, 1.6, -2.15, -0.6, 4.9, 2.15, PAL.marron],                                               // pelo de la nuca
    [2, 2.7, -1.45, 2.12, 3.7, -0.55, PAL.blanco], [2, 2.7, 0.55, 2.12, 3.7, 1.45, PAL.blanco],     // ojos
    [2.1, 2.7, -1.15, 2.2, 3.5, -0.55, PAL.tinta], [2.1, 2.7, 0.85, 2.2, 3.5, 1.45, PAL.tinta],
    [2, 1.7, -0.45, 2.85, 2.6, 0.45, PAL.pielO],                                                    // nariz
    [2, 1.15, -1.35, 2.45, 1.7, 1.35, PAL.marron],                                                  // bigote
    [-0.4, 2.2, -2.25, 0.6, 3.4, -2, PAL.pielO], [-0.4, 2.2, 2, 0.6, 3.4, 2.25, PAL.pielO],         // orejas
    [-2.5, 5, -2.5, 2.8, 5.9, 2.5, PAL.tinta], [-0.4, 5.9, -0.4, 0.4, 6.5, 0.4, PAL.tinta],         // boina
  ], U));
  return { Gr, cuerpo, pI, pD, bI, bD, cab };
}
function bulo() {      // un «bulo»: bicho gris de mirada torva que va dando saltitos hacia la izquierda
  return malla([
    [-3, 1, -2.5, 3, 6, 2.5, PAL.gris], [-2.4, 6, -2, 2.4, 7, 2, PAL.grisC], [-3.3, 2, -2.2, -3, 5, 2.2, PAL.gris], [3, 2, -2.2, 3.3, 5, 2.2, PAL.gris],
    [-3.38, 3.3, -2.0, -3.3, 4.8, -0.5, PAL.blanco], [-3.38, 3.3, 0.5, -3.3, 4.8, 2.0, PAL.blanco],
    [-3.48, 3.3, -1.6, -3.38, 4.2, -0.9, PAL.tinta], [-3.48, 3.3, 0.9, -3.38, 4.2, 1.6, PAL.tinta],
    [-3.48, 4.9, -2.1, -3.3, 5.4, -0.4, PAL.tinta], [-3.48, 4.9, 0.4, -3.3, 5.4, 2.1, PAL.tinta],
    [-3.48, 2.1, -1.0, -3.3, 2.6, 1.0, PAL.tinta],
    [-2.2, 0, -1.4, -0.8, 1, 1.4, PAL.tinta], [0.8, 0, -1.4, 2.2, 1, 1.4, PAL.tinta],
  ], U);
}
function jefe() {      // VENDER A CIEGAS: un saco gigante de grano con los ojos vendados
  const g = new THREE.Group(), cuerpo = new THREE.Group(); g.add(cuerpo);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 });
  const A = PAL.arpillera, AO = PAL.arpilleraO;
  cuerpo.add(malla([
    [-8, 0, -6, 8, 15, 6, A], [-7, 15, -5, 7, 18, 5, A], [-5, 18, -3.5, 5, 20, 3.5, A], [-3, 20, -2.5, 3, 22, 2.5, A],
    [-8.5, 0, -6.5, 8.5, 1.2, 6.5, AO], [-3.6, 20.4, -3, 3.6, 21.4, 3, PAL.marron],
    [-2, 22, -1.5, 2, 24.5, 1.5, PAL.oro], [-3.2, 22, -0.6, -1.6, 23.6, 0.6, PAL.oro], [1.6, 22, -0.6, 3.2, 23.9, 0.6, PAL.oro],
    [-6.5, 2.5, 6, -3.5, 5.5, 6.15, AO], [4, 12.4, 6, 7, 14.4, 6.15, AO], [-8.05, 4, -3, -8, 8, 1, AO],
    [-8.3, 9.6, -6.3, 8.3, 12.4, 6.3, PAL.tinta],                                                   // la venda
    [-6.2, 13.1, 6.1, -2.8, 13.9, 6.4, PAL.tinta], [-2.8, 12.5, 6.1, -1.4, 13.3, 6.4, PAL.tinta],   // cejas enfadadas
    [2.8, 13.1, 6.1, 6.2, 13.9, 6.4, PAL.tinta], [1.4, 12.5, 6.1, 2.8, 13.3, 6.4, PAL.tinta],
  ], UB, mat));
  const boca = new THREE.Group(); boca.position.set(0, 6.6 * UB, 6.05 * UB); cuerpo.add(boca);
  boca.add(malla([[-4, -1.2, 0, 4, 1.2, 0.35, PAL.tinta], [-3.4, 0.5, 0.3, 3.4, 1.2, 0.45, PAL.blanco], [-0.4, -1.2, 0.36, 0.6, -0.4, 0.45, PAL.rojo]], UB, mat));
  return { g, cuerpo, boca, mat };
}
const TX_EURO = (() => {   // la cara de las monedas: un € de 8 bits
  const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d');
  x.fillStyle = PAL.oro; x.fillRect(0, 0, 16, 16); x.fillStyle = PAL.oroO;
  '..###|.#...|####.|.#...|####.|.#...|..###'.split('|').forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] === '#') x.fillRect(3 + i * 2, 1 + j * 2, 2, 2); });
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const geoMoneda = new THREE.CylinderGeometry(0.3, 0.3, 0.09, 10);
const matMoneda = [new THREE.MeshLambertMaterial({ color: PAL.oroO, emissive: 0x2a1a00 }), new THREE.MeshLambertMaterial({ map: TX_EURO, emissive: 0x2a1a00 }), new THREE.MeshLambertMaterial({ map: TX_EURO, emissive: 0x2a1a00 })];
function moneda(s = 1) { const m = new THREE.Mesh(geoMoneda, matMoneda); m.scale.setScalar(s); m.castShadow = true; scene.add(m); return m; }

const P = granjero(); scene.add(P.Gr);
const E0 = bulo(); scene.add(E0);
const BULOS = [{ s: 2.05, m: bulo() }, { s: 3.3, m: bulo() }]; BULOS.forEach(b => scene.add(b.m));
const J = jefe(); J.g.position.set(B, 0, -0.8); J.g.rotation.y = -0.38; scene.add(J.g);
const RECOGE = [0.40, 0.58, 0.76];                  // en el nivel: las tres monedas, recogidas en el salto
const PICK = RECOGE.map(() => moneda(1));
const LANZA = [1.27, 2.45, 4.40], VUELO = 0.30;     // en la arena: cuándo suelta cada moneda (la última, en el aire)
const THROW = LANZA.map(() => moneda(1.25));
const HB = LANZA[2] + VUELO + 0.15;                  // el saco revienta

// ---------------------------------------------------------------- movimiento (todo función de t)
const salto = (t, t0, dur = 0.56) => { const tt = t - t0; if (tt <= 0 || tt >= dur) return 0; const v0 = G * dur / 2; return v0 * tt - G * tt * tt / 2; };
const xNivel = (t) => -1 + 6.5 * t;
const SALTO_NIVEL = 0.30;
const LX = B - 2.4, VB = 2.6, CAE = 0.35;           // bulos de la arena: caen de la boca a LX y vienen saltando a VB
const pasa = (b) => b.s + CAE + (LX - F) / VB;       // cuándo pasa cada bulo por donde está el agricultor
const SALTOS = [pasa(BULOS[0]) - 0.28, pasa(BULOS[1]) - 0.28, HB + 0.32];
function posBulo(b, t) {
  const tt = t - b.s; if (tt < 0) return null;
  const ox = B - 1.1, oy = 1.5, oz = 1.0;
  if (tt < CAE) { const vy = (G / 2 * CAE * CAE - oy) / CAE; return [lerp(ox, LX, tt / CAE), oy + vy * tt - G * tt * tt / 2, lerp(oz, 0.6, tt / CAE)]; }
  const r = tt - CAE, p = (r / 0.3) % 1;
  return [LX - VB * r, 4 * 0.32 * p * (1 - p), 0.6];
}
function golpes() {                                 // del precio más bajo al mejor; si solo hay dos lonjas, dos golpes
  const f = D().filas.slice(0, 3), n = f.length;
  const t = n >= 3 ? LANZA : [LANZA[0], LANZA[2]];
  return f.slice().reverse().map((fila, i) => ({ fila, r: t[i], h: t[i] + VUELO }));
}
function vida(t) { const gs = golpes(); let v = 1; for (const g of gs) v -= clamp((t - g.h) / 0.18) / gs.length; return Math.max(0, v); }

function posar(t, modo, extra = {}) {
  const f = Math.floor(t * 12) / 12, Pz = P;
  for (const o of [Pz.pI, Pz.pD, Pz.bI, Pz.bD]) o.rotation.set(0, 0, 0);
  Pz.cuerpo.position.y = 0;
  if (modo === 'corre') {
    const s = Math.sin(f * Math.PI * 2 * 1.75);
    Pz.pI.rotation.z = s * 0.8; Pz.pD.rotation.z = -s * 0.8; Pz.bI.rotation.z = -s * 0.9; Pz.bD.rotation.z = s * 0.9;
    Pz.cuerpo.position.y = Math.abs(Math.cos(f * Math.PI * 2 * 1.75)) * 0.07;
  } else if (modo === 'salta') {
    Pz.pI.rotation.z = 0.9; Pz.pD.rotation.z = -0.5; Pz.bI.rotation.z = 2.5; Pz.bD.rotation.z = -0.6;
  } else if (modo === 'celebra') {
    Pz.pI.rotation.z = 0.5; Pz.pD.rotation.z = -0.3; Pz.bI.rotation.z = 2.9; Pz.bD.rotation.z = 2.9;
  } else {                                                                          // quieto: respira, de pie
    Pz.cuerpo.position.y = (Math.floor(t * 4) % 2) * 0.025; Pz.bI.rotation.z = 0.12; Pz.bD.rotation.z = -0.1;
  }
  if (extra.brazo !== undefined) Pz.bD.rotation.z = extra.brazo;                   // el brazo que lanza (el de la cámara)
}
function brazoLanza(t, r) {
  const f = Math.floor(t * 12) / 12;
  if (f < r - 0.3 || f > r + 0.3) return undefined;
  if (f < r) return lerp(0.1, -2.6, clamp((f - (r - 0.3)) / 0.25));
  return lerp(-2.6, 1.35, clamp((f - r) / 0.1));
}
const MANO = (x, y) => [x + 0.35, y + 2.0, 0.55];

// partículas: grano y monedas que caen con la misma gravedad y se quedan donde aterrizan
const PART = []; { const r = mulberry32(21);
  const gs0 = [1.57, 2.75, 4.70];
  for (const h of gs0) for (let i = 0; i < 8; i++) PART.push({ t0: h, p: [B - 1.3, 3.0, 1.2], v: [-1.5 - r() * 2.5, 2 + r() * 4, (r() - 0.5) * 3], o: 0, s: r() * 8 });
  for (let i = 0; i < 64; i++) PART.push({ t0: HB + r() * 0.25, p: [B + (r() - 0.5) * 2, 4.8 + r() * 0.8, -0.8 + (r() - 0.5) * 1.5], v: [(r() - 0.5) * 7, 5 + r() * 6, (r() - 0.5) * 3.5], o: 0, s: r() * 8 });
  for (let i = 0; i < 16; i++) PART.push({ t0: HB + r() * 0.3, p: [B + (r() - 0.5) * 1.5, 5, -0.8], v: [(r() - 0.5) * 6.5, 6 + r() * 5, 0.8 + r() * 2.2], o: 1, s: r() * 8 }); }
const granos = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshLambertMaterial({ color: PAL.oro }), PART.length);
const monedasP = new THREE.InstancedMesh(geoMoneda, matMoneda, PART.length);
granos.frustumCulled = monedasP.frustumCulled = false; granos.castShadow = monedasP.castShadow = true; scene.add(granos, monedasP);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), PV = new THREE.Vector3(), SV = new THREE.Vector3();
function particulas(t) {
  let ng = 0, nm = 0;
  for (const p of PART) {
    const tt = t - p.t0; if (tt < 0) continue;
    const r = p.o ? 0.045 : 0.08, [x0, y0, z0] = p.p, [vx, vy, vz] = p.v;
    const tl = (vy + Math.sqrt(vy * vy + 2 * G * (y0 - r))) / G;               // cuándo toca el suelo
    const k = Math.min(tt, tl);
    PV.set(x0 + vx * k, tt < tl ? y0 + vy * k - G * k * k / 2 : r, z0 + vz * k);
    if (tt < tl) EU.set(p.s + tt * 9, p.s, tt * 7); else EU.set(0, p.s, 0);
    Q.setFromEuler(EU); SV.setScalar(p.o ? 0.62 : 1); M4.compose(PV, Q, SV);
    if (p.o) monedasP.setMatrixAt(nm++, M4); else granos.setMatrixAt(ng++, M4);
  }
  granos.count = ng; monedasP.count = nm; granos.instanceMatrix.needsUpdate = monedasP.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- el fotograma
function seek(t) {
  const nivel = t < 1.2;
  scene.background = nivel ? CIELO_DIA : CIELO_JEFE;
  hemi.color.set(nivel ? 0xdff1ff : 0xffd2c0); hemi.groundColor.set(nivel ? 0x6b5a3a : 0x4a3466); hemi.intensity = nivel ? 1.5 : 1.35;
  sol.color.set(nivel ? 0xfff4e0 : 0xffb27a); sol.intensity = nivel ? 2.3 : 2.1;
  const f = Math.floor(t * 12) / 12;
  nubes.position.x = f * 0.6;
  if (nivel) {
    const x = xNivel(t), y = salto(t, SALTO_NIVEL);
    P.Gr.position.set(x, y, 0); P.Gr.rotation.y = -0.5; posar(t, y > 0 ? 'salta' : 'corre');
    const ex = 4.0 - 1.4 * t, ep = (t / 0.3) % 1; E0.position.set(ex, 4 * 0.25 * ep * (1 - ep), 0.1); E0.rotation.y = 0.45; E0.visible = true;
    RECOGE.forEach((tc, i) => { const m = PICK[i], cx = xNivel(tc) + 0.15, cy = salto(tc, SALTO_NIVEL) + 1.2;
      m.visible = t < tc + 0.12; m.position.set(cx, cy, 0.1); m.rotation.set(Math.PI / 2, 0, 0); m.rotation.y = 0;
      m.rotation.z = f * 7 + i; m.scale.setScalar(t < tc ? 1 : 1 + (t - tc) * 5); });
    camera.fov = 40; camera.position.set(x + 1.0, 2.7, 11.5); camera.lookAt(x + 1.0, 1.6, 0);
    sol.position.set(x - 4, 12, 8); sol.target.position.set(x + 1, 0, 0);
    THROW.forEach(m => m.visible = false); BULOS.forEach(b => b.m.visible = false);
    // la cebada se mece
    for (let i = 0; i < ESP.length; i++) { const [ex2, ez, h, fa] = ESP[i], a = Math.sin(f * 3 + fa) * 0.07;
      EU.set(0, 0, a); Q.setFromEuler(EU); PV.set(ex2, 0, ez); SV.set(1, h, 1); M4.compose(PV, Q, SV); tallos.setMatrixAt(i, M4);
      PV.set(ex2 - Math.sin(a) * h, Math.cos(a) * h + 0.12, ez); SV.set(1, 1, 1); M4.compose(PV, Q, SV); espigas.setMatrixAt(i, M4); }
    tallos.instanceMatrix.needsUpdate = espigas.instanceMatrix.needsUpdate = true;
  } else {
    E0.visible = false; PICK.forEach(m => m.visible = false);
    const gs = golpes();
    // agricultor: de pie, lanza, salta los bulos y celebra
    const y = Math.max(salto(t, SALTOS[0]), salto(t, SALTOS[1]), salto(t, SALTOS[2], 0.6));
    let brazo; for (const g of gs) { const b = brazoLanza(t, g.r); if (b !== undefined) brazo = b; }
    const modo = t > HB + 0.25 ? 'celebra' : (y > 0 ? 'salta' : 'quieto');
    P.Gr.position.set(F, y, 0); P.Gr.rotation.y = -0.55; posar(t, modo, { brazo });
    // monedas lanzadas: parábola de la mano a la cara del jefe
    gs.forEach((g, i) => { const m = THROW[i], k = (t - g.r) / VUELO;
      m.visible = k >= 0 && k < 1;
      if (m.visible) { const [hx, hy, hz] = MANO(F, Math.max(salto(g.r, SALTOS[0]), salto(g.r, SALTOS[1]))), tx = B - 1.3, ty = 3.0, tz = 1.2;
        m.position.set(lerp(hx, tx, k), lerp(hy, ty, k) + 4 * 0.6 * k * (1 - k), lerp(hz, tz, k)); m.rotation.set(Math.PI / 2, 0, f * 9); } });
    THROW.slice(gs.length).forEach(m => m.visible = false);
    // jefe: respira, parpadea al recibir, abre la boca para escupir bulos y se vacía al final
    let flash = 0, aplasta = 0;
    for (const g of gs) { const d = t - g.h; if (d >= 0 && d < 0.3) { flash = Math.max(flash, (d < 0.08 || (d > 0.15 && d < 0.22)) ? 1 : 0); aplasta = Math.max(aplasta, Math.exp(-d * 9)); } }
    J.mat.emissiveIntensity = flash * 0.9;
    const resp = (Math.floor(t * 4) % 2) * 0.05, cae = easeIn((t - HB) / 0.5);
    J.cuerpo.scale.set(1 + aplasta * 0.06 + cae * 0.2, lerp(1 - aplasta * 0.08 + resp * 0.3, 0.26, cae), 1 + aplasta * 0.06 + cae * 0.2);
    J.g.rotation.z = aplasta * 0.06;
    const abre = BULOS.some(b => t > b.s - 0.25 && t < b.s + 0.12) || gs.some(g => t > g.h + 0.05 && t < g.h + 0.4);
    J.boca.scale.y = t > HB ? 0.3 : (abre ? 2.6 : 1); J.boca.visible = t < HB + 0.3;
    BULOS.forEach(b => { const p = posBulo(b, t); b.m.visible = !!p && p[0] > F - 9; if (p) { b.m.position.set(...p); b.m.rotation.y = 0.45; } });
    const k = easeIO((t - 1.2) / 4.8);
    camera.fov = 42; camera.position.set(lerp(B - 1.95, B - 1.6, k), lerp(1.05, 1.3, k), lerp(12.6, 12.1, k)); camera.lookAt(lerp(B - 1.8, B - 1.55, k), 3.6, 0);
    sol.position.set(B - 8, 11, 9); sol.target.position.set(B - 2, 0, 0);
  }
  camera.updateProjectionMatrix();
  particulas(t);
}

// ---------------------------------------------------------------- marcador de 8 bits (dibujado a 180×320 y ampliado ×6)
const LW = 180, LH = 320, low = document.createElement('canvas'); low.width = LW; low.height = LH; const L = low.getContext('2d');
const GL = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.', C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.', E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#', I: '.###.|..#..|..#..|..#..|..#..|..#..|.###.',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..', K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#', 'Ñ': '.###.|.....|##..#|#.#.#|#.#.#|#..##|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....', Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#', S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..', W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#', Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.', 2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
  3: '####.|....#|....#|.###.|....#|....#|####.', 4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...', 8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|....#|.###.', '€': '..###|.#...|####.|.#...|####.|.#...|..###', '/': '....#|...#.|...#.|..#..|.#...|.#...|#....',
  '·': '.....|.....|.....|..#..|.....|.....|.....', '+': '.....|..#..|..#..|#####|..#..|..#..|.....', '-': '.....|.....|.....|.###.|.....|.....|.....',
  '.': '.....|.....|.....|.....|.....|.....|..#..', ',': '.....|.....|.....|.....|.....|..#..|.#...', ':': '.....|..#..|.....|.....|.....|..#..|.....',
  '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..', '¡': '..#..|.....|..#..|..#..|..#..|..#..|..#..', '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '×': '.....|#...#|.#.#.|..#..|.#.#.|#...#|.....', ' ': '.....|.....|.....|.....|.....|.....|.....',
};
const limpio = (s) => String(s).toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'Ñ');
const ancho = (s, k) => limpio(s).length * 6 * k - k;
function letras(s, x, y, k, col, borde = PAL.tinta) {
  s = limpio(s);
  for (const pase of borde ? [0, 1] : [1]) {
    L.fillStyle = pase ? col : borde; let cx = Math.round(x);
    for (const ch of s) { const gl = GL[ch]; if (gl) { const rows = gl.split('|');
      for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (rows[j][i] === '#') {
        if (pase) L.fillRect(cx + i * k, Math.round(y) + j * k, k, k);
        else for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) L.fillRect(cx + i * k + dx, Math.round(y) + j * k + dy, k, k); } }
      cx += 6 * k; }
  }
}
const centro = (s, y, k, col, borde) => letras(s, (LW - ancho(s, k)) / 2, y, k, col, borde);
const CORAZON = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
function corazon(x, y) { L.fillStyle = PAL.tinta; L.fillRect(x - 1, y - 1, 9, 8); L.fillStyle = PAL.rojo;
  CORAZON.forEach((r, j) => { for (let i = 0; i < 7; i++) if (r[i] === '#') L.fillRect(x + i, y + j, 1, 1); }); L.fillStyle = PAL.blanco; L.fillRect(x + 1, y + 1, 1, 1); }
const aLow = (p) => { const [x, y] = enPantalla(v3(...p)); return [x / 6, y / 6]; };
const parpadea = (t, fin) => t < fin - 0.25 || Math.floor(t * 16) % 2 === 0;

function rotulos(t) {   // subtítulos de 1–3 palabras, con letra de 8 bits
  const d = D();
  const lista = [[0, 'NIVEL 1-1'], [0.55, 'VENDER ' + d.producto], [1.2, 'JEFE FINAL'], [1.9, 'VENDER A CIEGAS'], [2.9, 'TU ARMA:'], [3.4, 'COMPARAR LONJAS'], [HB, '']];
  let s = ''; for (const [a, tx] of lista) if (t >= a) s = tx;
  if (!s) return;
  const pal = s.split(' '), lin = []; let cur = '';
  for (const p of pal) { if ((cur + ' ' + p).trim().length > 13 && cur) { lin.push(cur); cur = p; } else cur = (cur + ' ' + p).trim(); }
  lin.push(cur);
  lin.forEach((l, i) => centro(l, 254 + i * 17 - (lin.length - 1) * 8, 2, PAL.blanco));
}

function dibujar2d(g, t) {
  L.clearRect(0, 0, LW, LH);
  const d = D(), nivel = t < 1.2, gs = golpes();
  // marcador: nombre del nivel, vidas y medidor de PRECIOS (en el nivel se llena; en la arena son las balas)
  L.fillStyle = 'rgba(31,26,46,.82)'; L.fillRect(0, 27, LW, 30);
  letras(`${d.producto} 1-1`, 5, 30, 2, PAL.crema, null);
  for (let i = 0; i < 3; i++) corazon(150 + i * 10, 31);
  letras('PRECIOS', 5, 47, 1, PAL.oro, null);
  const llenas = nivel ? RECOGE.filter(tc => t >= tc).length : gs.length - gs.filter(gg => t >= gg.r).length;
  for (let i = 0; i < 3; i++) { L.fillStyle = PAL.tinta; L.fillRect(50 + i * 14, 46, 12, 8); L.fillStyle = i < llenas ? PAL.oro : '#3c3552'; L.fillRect(51 + i * 14, 47, 10, 6); }
  if (nivel) {
    RECOGE.forEach((tc, i) => { if (t >= tc && t < tc + 0.5) { const [x, y] = aLow([xNivel(tc) + 0.15, salto(tc, SALTO_NIVEL) + 1.2, 0.1]); letras('+1', x - 5, y - 16 - (t - tc) * 30, 1, PAL.oro); } });
    const [bx, by] = aLow([4.0 - 1.4 * t, 1.25, 0.1]); letras('BULO', bx - 11, by - 12, 1, PAL.blanco);
  } else {
    // barra del jefe
    L.fillStyle = 'rgba(31,26,46,.82)'; L.fillRect(0, 59, LW, 22);
    letras('VENDER A CIEGAS', 5, 61, 1, PAL.crema, null);
    const v = vida(t), fl = gs.some(gg => t >= gg.h && t < gg.h + 0.12);
    L.fillStyle = PAL.crema; L.fillRect(4, 71, 172, 8); L.fillStyle = PAL.tinta; L.fillRect(5, 72, 170, 6);
    L.fillStyle = fl ? PAL.blanco : PAL.rojo; L.fillRect(5, 72, Math.round(170 * v), 6);
    // bulos con su nombre
    BULOS.forEach(b => { const p = posBulo(b, t); if (p && p[0] > F - 7) { const [x, y] = aLow([p[0], p[1] + 1.15, p[2]]); letras('BULO', x - 11, y - 10, 1, PAL.blanco); } });
    // el precio de cada moneda al dar en el jefe
    gs.forEach((gg) => { if (t >= gg.h && t < gg.h + 1.1 && parpadea(t, gg.h + 1.1) && t < HB + 0.05) {
      const [x, y] = aLow([B - 1.3, 3.0, 1.2]), sube = Math.min(1, (t - gg.h) / 0.5) * 14;
      const n = limpio(gg.fila[0]).slice(0, 10), p = `${gg.fila[1]} €/T`;
      const xx = clamp(x - ancho(n, 2) / 2, 3, LW - 3 - ancho(n, 2)), xp = clamp(x - ancho(p, 2) / 2, 3, LW - 3 - ancho(p, 2));
      letras(n, xx, y - 52 - sube, 2, PAL.blanco); letras(p, xp, y - 35 - sube, 2, PAL.oro); } });
    // NIVEL SUPERADO (aún se ve vaciarse el saco) y luego el cartel con las lonjas y la cuenta del camión
    if (t > HB + 0.1) {
      const t0 = HB + 0.1, cae = (tt) => { tt = Math.max(0, tt); return tt < 0.12 ? -12 * (1 - (tt / 0.12) ** 2) : -3 * Math.abs(Math.sin((tt - 0.12) * 10)) * Math.exp(-(tt - 0.12) * 7); };
      const panel = t > t0 + 0.35;
      if (panel) { L.fillStyle = 'rgba(31,26,46,.82)'; L.fillRect(6, 86, LW - 12, 152); L.fillStyle = PAL.crema; L.fillRect(6, 86, LW - 12, 1); L.fillRect(6, 237, LW - 12, 1); }
      centro('NIVEL', 92 + cae(t - t0), 3, PAL.crema); centro('SUPERADO', 116 + cae(t - t0 - 0.06), 3, PAL.oro);
      const filas = d.filas.slice(0, 3);
      filas.forEach(([lonja, precio], i) => { if (t < t0 + 0.4 + i * 0.1) return;
        const col = i === 0 ? PAL.oro : (i === filas.length - 1 ? PAL.grisC : PAL.blanco), yy = 146 + i * 16 + cae(t - t0 - 0.4 - i * 0.1);
        letras(limpio(lonja).slice(0, 9), 12, yy, 2, col); const p = String(precio); letras(p, LW - 12 - ancho(p, 2), yy, 2, col); });
      if (t > t0 + 0.75) { const s = `+${String(d.camion).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`; centro(s, 199 + cae(t - t0 - 0.75), 3, PAL.oro); }
      if (t > t0 + 0.85) centro('POR CAMIÓN DE 25 T', 226, 1, PAL.crema, null);
    }
  }
  rotulos(t);
  g.save(); g.imageSmoothingEnabled = false; g.drawImage(low, 0, 0, W, H); g.restore();
}

registrar({ seek, dibujar2d, rotulos: [], nota: () => D().nota });
await listo();
