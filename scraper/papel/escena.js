// Lonjas CyL · reel «de papel»: diorama de papel recortado (three.js) con la vida de un grano de trigo,
// de la siembra a la lonja, en 6 s. Plantilla nueva (dic. 2026), basada en el estilo «papercut».
// Interfaz igual que scraper/tres: montar(spec) → duración total; cuadro(t) → JPEG (dataURL) del instante t.
// Todo depende solo de t (generador pseudoaleatorio con semilla, sin Math.random ni transiciones CSS).
import * as THREE from 'three';

const W = 1080, H = 1920, CICLO = 6.0;
window.DURATION = CICLO;

// ---------- utilidades ----------
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const backOut = (x, s = 1.7) => { x = clamp(x); const c = s + 1; return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };

// ---------- render ----------
const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(1); gl.setSize(W, H, false);
gl.outputColorSpace = THREE.SRGBColorSpace;
gl.toneMapping = THREE.NeutralToneMapping;
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.VSMShadowMap;
const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;   // 3D + rótulos
const g2 = lienzo.getContext('2d');
lienzo.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain';
document.body.appendChild(lienzo);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#efe2c8');
const camera = new THREE.PerspectiveCamera(32, W / H, 0.5, 200);
const hemi = new THREE.HemisphereLight(0xfff3e0, 0x9a8670, 1.95); scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff0da, 1.75);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -15, right: 15, top: 17, bottom: -13, near: 1, far: 80 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015; key.shadow.radius = 10; key.shadow.blurSamples = 20; key.shadow.intensity = 0.85;
key.position.set(-7, 14, 18); key.target.position.set(0, 2, 0); scene.add(key, key.target);

// ---------- papel ----------
function noise2(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
}
let texSeed = 1;
// bounds [x0,y0,x1,y1] en unidades de escena; draw(ctx) dibuja en esas unidades (y hacia arriba). Borde rasgado y fibra.
function papelTex(bounds, draw, o = {}) {
  const [x0, y0, x1, y1] = bounds;
  let res = Math.min(o.res || 110, 1300 / (x1 - x0), 1300 / (y1 - y0));
  const w = Math.max(8, Math.round((x1 - x0) * res)), h = Math.max(8, Math.round((y1 - y0) * res));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.setTransform(w / (x1 - x0), 0, 0, -h / (y1 - y0), -x0 * w / (x1 - x0), y1 * h / (y1 - y0));
  g.fillStyle = '#efe9df'; g.strokeStyle = '#efe9df'; g.lineJoin = 'round'; g.lineCap = 'round';
  draw(g, res);
  const id = g.getImageData(0, 0, w, h), d = id.data, N = w * h, seed = texSeed++;
  const nA = noise2(seed * 7 + 1), nB = noise2(seed * 7 + 2), nF = noise2(seed * 7 + 3), nG = noise2(seed * 7 + 4);
  const A = new Float32Array(N); for (let i = 0; i < N; i++) A[i] = d[i * 4 + 3] / 255;
  const r = o.deckle === 0 ? 0 : Math.max(1, Math.round((o.deckle || 0.02) * res));
  let B = A;
  if (r > 0) {
    const T = new Float32Array(N); B = new Float32Array(N);
    for (let y = 0; y < h; y++) { let s = 0; const o0 = y * w; for (let x = -r; x <= r; x++) s += A[o0 + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) { T[o0 + x] = s / (2 * r + 1); s += A[o0 + Math.min(w - 1, x + r + 1)] - A[o0 + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += T[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) { B[y * w + x] = s / (2 * r + 1); s += T[Math.min(h - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x]; } }
  }
  const fs = res / 120;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, q = i * 4;
    let a = A[i];
    if (r > 0) { const n = nA(x / (5 * fs), y / (5 * fs)) * 0.65 + nB(x / (1.7 * fs), y / (1.7 * fs)) * 0.35 - 0.5; a = B[i] + n * 0.5 > 0.5 ? 1 : 0; }
    else a = a > 0.5 ? 1 : 0;
    const fib = (nF(x / (1.2 * fs), y / (14 * fs)) - 0.5) * 0.07 + (nG(x / 0.9, y / 0.9) - 0.5) * 0.06 + (nA(x / (40 * fs), y / (40 * fs)) - 0.5) * 0.045;
    let k = 1 + fib; if (r > 0 && a && B[i] < 0.9) k += 0.1;
    d[q] = clamp(d[q] * k, 0, 255); d[q + 1] = clamp(d[q + 1] * k, 0, 255); d[q + 2] = clamp(d[q + 2] * k * 0.99, 0, 255); d[q + 3] = a * 255;
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(id, 0, 0);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
const COL = (hex) => new THREE.Color(hex).multiplyScalar(1.17);
function papel(bounds, draw, color, o = {}) {
  const tex = o.tex || papelTex(bounds, draw, o);
  const [x0, y0, x1, y1] = bounds || [-0.5, -0.5, 0.5, 0.5];
  const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0); geo.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: COL(color), alphaTest: 0.5, roughness: 0.93, metalness: 0, side: THREE.DoubleSide, bumpMap: tex, bumpScale: o.bump ?? 1.2 });
  const m = new THREE.Mesh(geo, mat); m.castShadow = o.cast !== false; m.receiveShadow = true; return m;
}
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fill(); }
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
function perfil(x0, x1, yb, f, step = 0.05) { const p = [[x0, yb]]; for (let x = x0; x <= x1 + 1e-6; x += step) p.push([x, f(x)]); p.push([x1, yb]); return p; }

// ---------- el diorama ----------
const SOIL_Z = 1.0, SEED = new THREE.Vector3(0, -2.2, 1.14);
const mats = {};
const cielo = papel([-11, -3, 11, 17], (g) => { g.fillRect(-11, -3, 22, 20); g.fillStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(-6 + i * 4.5, 3 + i * 3, 5, 2, 0.2, 0, 6.3); g.fill(); } }, '#f2e3c2', { deckle: 0, res: 60, bump: 2 });
cielo.position.z = -7; cielo.castShadow = false; scene.add(cielo); mats.cielo = cielo.material;
const solG = new THREE.Group(); solG.position.set(3.0, 7.6, -6.6); scene.add(solG);
const solR = papel([-2.3, -2.3, 2.3, 2.3], (g) => { const p = []; for (let i = 0; i < 28; i++) { const a = i * Math.PI / 14, rr = i % 2 ? 1.5 : 2.15; p.push([Math.cos(a) * rr, Math.sin(a) * rr]); } poly(g, p); }, '#e7a03a', { res: 140 });
const solD = papel([-1.4, -1.4, 1.4, 1.4], (g) => circle(g, 0, 0, 1.32), '#f2c25a', { res: 160 });
solD.position.z = 0.18; solG.add(solR, solD); mats.solR = solR.material; mats.solD = solD.material;
const nubes = [];
function nubeForma(g, w) { for (const [x, y, r] of [[-w * 0.32, 0, w * 0.2], [-w * 0.05, w * 0.1, w * 0.27], [w * 0.25, 0, w * 0.2], [w * 0.42, -w * 0.06, w * 0.12], [-w * 0.48, -w * 0.06, w * 0.12]]) circle(g, x, y, r); g.fillRect(-w * 0.55, -w * 0.18, w * 1.05, w * 0.14); }
for (const [x, y, w, z] of [[-3.3, 9.6, 3.2, -6.7], [4.2, 6.4, 2.5, -6.62], [-0.8, 12.4, 2.4, -6.75]]) {
  const m = papel([-w * 0.62, -w * 0.25, w * 0.62, w * 0.42], (g) => nubeForma(g, w), '#fbf4e6', { res: 130 });
  m.position.set(x, y, z); scene.add(m); nubes.push({ m, x, sp: 0.12 + nubes.length * 0.05 });
}
// colinas de cereal (campos en franjas, como en la meseta)
function colina(z, base, amp, ph, col, seed) {
  const f = (x) => base + amp * Math.sin(0.55 * x + ph) + amp * 0.42 * Math.sin(1.37 * x + ph * 2.1);
  const m = papel([-13, -2.5, 13, base + amp * 1.8 + 1.2], (g) => {
    poly(g, perfil(-13, 13, -2.5, f));
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 0.05;
    for (let k = 1; k < 4; k++) { g.beginPath(); for (let x = -13; x <= 13; x += 0.2) { const y = f(x) - k * 0.45; x === -13 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    const rr = mulberry32(seed); for (let i = 0; i < 3; i++) { const tx = -8 + rr() * 16, y = f(tx) - 0.1, s = 0.5 + rr() * 0.3; g.fillRect(tx - 0.04 * s, y, 0.08 * s, 0.6 * s); circle(g, tx, y + 0.75 * s, 0.34 * s); }
  }, col, { res: 70 });
  m.position.z = z; scene.add(m); return m;
}
mats.lejos = colina(-4.6, 3.6, 0.8, 1.2, '#c9b98a', 1).material;
mats.medio = colina(-3.2, 2.2, 0.75, 2.6, '#a8a36b', 2).material;
mats.cerca = colina(-1.8, 0.85, 0.5, 0.3, '#8f9a5a', 3).material;
// suelo: repisa arriba y corte de tierra delante
const repisa = papel([-13, -0.98, 13, 1.2], (g) => { g.fillRect(-13, -0.98, 26, 2.18); g.fillStyle = 'rgba(0,0,0,.12)'; for (let z = -0.8; z < 1.1; z += 0.32) g.fillRect(-13, z, 26, 0.08); }, '#9b7a52', { deckle: 0, res: 50, bump: 2 });
repisa.rotation.x = -Math.PI / 2; scene.add(repisa); mats.repisa = repisa.material;
const sueloF = (x) => -0.02 + 0.05 * Math.sin(x * 2.3) + 0.03 * Math.sin(x * 5.1);
const tierra = papel([-13, -11, 13, 0.25], (g) => poly(g, perfil(-13, 13, -11, sueloF)), '#b8895b', { res: 60 });
tierra.position.z = SOIL_Z; scene.add(tierra);
const capa = papel([-13, -1.6, 13, 0.2], (g) => { const p = []; for (let x = -13; x <= 13; x += 0.05) p.push([x, sueloF(x) - 0.03]);
  for (let x = 13; x >= -13; x -= 0.05) p.push([x, -0.95 + 0.18 * Math.sin(x * 1.7 + 1) + 0.08 * Math.sin(x * 4.3)]); poly(g, p); }, '#6e4a32', { res: 70 });
capa.position.z = SOIL_Z + 0.03; scene.add(capa);
const arcilla = papel([-13, -6.6, 13, -3.6], (g) => { const p = []; for (let x = -13; x <= 13; x += 0.05) p.push([x, -4.25 + 0.22 * Math.sin(x * 0.9 + 2)]);
  for (let x = 13; x >= -13; x -= 0.05) p.push([x, -5.6 + 0.25 * Math.sin(x * 1.1)]); poly(g, p); }, '#d4a873', { res: 60 });
arcilla.position.z = SOIL_Z + 0.03; scene.add(arcilla);
const piedras = papel([-7, -8.5, 7, -0.8], (g) => { const rp = mulberry32(77);
  for (let i = 0; i < 24; i++) { const x = -6.5 + rp() * 13, y = -8 + rp() * 6.8; if (Math.abs(x) < 1.6 && y > -4.2) continue; g.beginPath(); g.ellipse(x, y, 0.12 + rp() * 0.2, 0.08 + rp() * 0.12, rp() * 3, 0, 6.3); g.fill(); } }, '#9a8775', { res: 90 });
piedras.position.z = SOIL_Z + 0.06; scene.add(piedras);
// surcos: lomos de tierra a lo largo del borde
const lomos = papel([-13, -0.2, 13, 0.3], (g) => { g.fillRect(-13, -0.2, 26, 0.22); for (let x = -13; x < 13; x += 0.55) { g.beginPath(); g.ellipse(x + 0.27, 0.02, 0.3, 0.16, 0, 0, Math.PI); g.fill(); } }, '#7d5a3a', { res: 110, deckle: 0.012 });
lomos.position.z = SOIL_Z + 0.08; scene.add(lomos);

// ---------- el grano: se abre, echa raíz y una hoja ----------
const granoG = new THREE.Group(); granoG.position.copy(SEED); scene.add(granoG);
function mitad(lado) { return papel([-0.6, -0.5, 0.6, 0.5], (g) => { g.save(); g.beginPath(); lado < 0 ? g.rect(-0.6, -0.5, 0.6, 1) : g.rect(0, -0.5, 0.6, 1); g.clip();
  g.beginPath(); g.ellipse(0, 0, 0.56, 0.3, 0.12, 0, 6.3); g.fill(); g.fillStyle = '#b48a52'; g.fillRect(-0.5, -0.02, 1, 0.04); g.restore(); }, '#d9a441', { res: 260, deckle: 0.01 }); }
const gL = mitad(-1), gR = mitad(1), gLp = new THREE.Group(), gRp = new THREE.Group();
gLp.position.set(0, -0.3, 0); gRp.position.set(0, -0.3, 0.005); gL.position.y = 0.3; gR.position.y = 0.3;
gLp.add(gL); gRp.add(gR); granoG.add(gLp, gRp); granoG.scale.setScalar(1.6);
const raizG = new THREE.Group(); raizG.position.set(SEED.x, SEED.y - 0.3, SEED.z - 0.02); scene.add(raizG);
raizG.add(papel([-0.9, -2.3, 0.9, 0.05], (g) => { g.lineWidth = 0.05;
  for (const [dx, k] of [[0, 1], [-0.5, 0.8], [0.55, 0.75], [-0.25, 0.6], [0.3, 0.55]]) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(dx * 0.4, -0.7 * k, dx, -1.3 * k, dx * 1.1, -2.1 * k); g.stroke(); } }, '#e9dcc0', { res: 220, deckle: 0.008 }));
const BROTE = 3.2;
const broteG = new THREE.Group(); broteG.position.set(SEED.x, SEED.y + 0.2, SEED.z + 0.03); scene.add(broteG);
broteG.add(papel([-0.4, -0.05, 0.6, BROTE + 0.1], (g) => { poly(g, [[-0.08, 0], [0.08, 0], [0.12 + 0.25, BROTE * 0.98], [0.3, BROTE], [0.0, BROTE * 0.6], [-0.06, BROTE * 0.3]]); }, '#9cc25e', { res: 200, deckle: 0.008 }));
const migas = [];
for (let i = 0; i < 5; i++) {
  const m = papel([-0.09, -0.07, 0.09, 0.07], (g) => { g.beginPath(); g.ellipse(0, 0, 0.08, 0.055, i, 0, 6.3); g.fill(); }, '#6e4a32', { res: 260, deckle: 0.006 });
  m.scale.setScalar(1.6); scene.add(m); migas.push({ m, vx: (i - 2) * 0.55 + 0.1, vy: 2.2 + (i % 3) * 0.5, z0: SOIL_Z + 0.12, z1: SOIL_Z - 0.15 - i * 0.08 });
}

// ---------- el campo de trigo (plano cercano) ----------
// tallo + hojas en una hoja de papel; la espiga en otra, que se monta en la punta del tallo
const ALTO = 5.0;
const talloTex = papelTex([-0.6, -0.05, 0.6, ALTO + 0.05], (g) => {
  poly(g, [[-0.05, 0], [0.05, 0], [0.035, ALTO], [-0.035, ALTO]]);
  for (const [y, s] of [[0.9, -1], [1.9, 1], [3.0, -1]]) poly(g, [[0, y], [s * 0.08, y + 0.05], [s * 0.55, y + 0.95], [s * 0.5, y + 1.0], [0, y + 0.2]]);
}, { res: 150, deckle: 0.006 });
const espigaTex = papelTex([-0.45, -0.1, 0.45, 1.7], (g) => {
  for (let i = 0; i < 9; i++) { const y = 0.1 + i * 0.13, s = i % 2 ? 1 : -1; g.beginPath(); g.ellipse(s * 0.07, y, 0.1, 0.07, s * 0.5, 0, 6.3); g.fill();
    g.lineWidth = 0.018; g.beginPath(); g.moveTo(s * 0.1, y + 0.03); g.lineTo(s * 0.32, y + 0.45); g.stroke(); }
  g.fillRect(-0.03, -0.1, 0.06, 0.3);
}, { res: 260, deckle: 0.004 });
const VERDE = '#7fae4e', ORO = '#d8a23a';
const filas = [];
const rw = mulberry32(4242);
for (const [z, n, x0, x1, esc] of [[-0.75, 13, -3.6, 3.6, 0.95], [-0.15, 11, -3.3, 3.3, 1.0], [0.45, 9, -3.0, 3.0, 1.05]]) {
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, (i + 0.5) / n) + (rw() - 0.5) * 0.25;
    const pie = new THREE.Group(); pie.position.set(x, 0, z + (rw() - 0.5) * 0.08); scene.add(pie);
    const tallo = papel(null, null, VERDE, { tex: talloTex }); tallo.material.color = COL(VERDE); pie.add(tallo);
    tallo.material = tallo.material.clone(); if (rw() > 0.5) tallo.rotation.y = Math.PI;
    const espG = new THREE.Group(); espG.position.y = ALTO; pie.add(espG);
    const esp = papel(null, null, VERDE, { tex: espigaTex }); esp.material = esp.material.clone(); espG.add(esp);
    filas.push({ pie, tallo, espG, esp, h: (0.6 + rw() * 0.2) * esc, ph: rw() * 6.28, t0: 1.2 + rw() * 0.25, x });
  }
}
// tapamos los papeles sin geometría (papel(null…) usa la textura): ajusta geometrías al tamaño de cada textura
for (const f of filas) {
  f.tallo.geometry.dispose(); f.tallo.geometry = new THREE.PlaneGeometry(1.2, ALTO + 0.1).translate(0, ALTO / 2, 0);
  f.esp.geometry.dispose(); f.esp.geometry = new THREE.PlaneGeometry(0.9, 1.8).translate(0, 0.8, 0);
}

// ---------- nieve ----------
const copoTex = papelTex([-0.2, -0.2, 0.2, 0.2], (g) => circle(g, 0, 0, 0.16), { res: 300, deckle: 0.01 });
const rs = mulberry32(808), copos = [];
for (let i = 0; i < 70; i++) {
  const m = papel([-0.2, -0.2, 0.2, 0.2], null, '#ffffff', { tex: copoTex }); m.geometry.dispose(); m.geometry = new THREE.PlaneGeometry(0.4, 0.4);
  m.visible = false; m.castShadow = false; m.receiveShadow = false; scene.add(m);
  const td = 1.95 + rs() * 0.4, tl = td + 0.55 + rs() * 0.25, y0 = 8.5 + rs() * 1.2;
  copos.push({ m, x0: -3.6 + ((i * 0.618) % 1) * 7.2, y0, z: -0.9 + rs() * 1.6, td, tl, A: 0.15 + rs() * 0.2, w: 2.5 + rs() * 2, ph: rs() * 6.28, sc: 0.6 + rs() * 0.5, melt: 2.85 + rs() * 0.25 });
}
const manto = papel([-9, -0.1, 9, 0.5], (g) => { const p = [[-9, -0.1]]; for (let x = -9; x <= 9.001; x += 0.08) p.push([x, 0.3 + 0.05 * Math.sin(x * 2.1) + 0.03 * Math.sin(x * 5.3)]); p.push([9, -0.1]); poly(g, p); }, '#f6f4ee', { res: 90, deckle: 0.012 });
manto.position.set(0, 0, SOIL_Z + 0.1); manto.visible = false; scene.add(manto);

// ---------- el cartel de la lonja: un poste que sale del suelo y un cartel que se despliega ----------
const CART = { x: 0.0, z: 1.5, h: 2.2 };
const posteG = new THREE.Group(); posteG.position.set(CART.x, 0, CART.z); scene.add(posteG);
posteG.add(papel([-0.12, 0, 0.12, CART.h], (g) => g.fillRect(-0.09, 0, 0.18, CART.h), '#7d5033', { res: 160 }));
const bisagra = new THREE.Group(); bisagra.position.set(CART.x, CART.h, CART.z + 0.06); scene.add(bisagra);
const tabla = papel([-1.7, -1.75, 1.7, 0.05], (g) => g.fillRect(-1.65, -1.7, 3.3, 1.72), '#f7efdc', { res: 150, bump: 0.6 });
bisagra.add(tabla);
const rotCanvas = document.createElement('canvas'); rotCanvas.width = 680; rotCanvas.height = 344;
const rotTex = new THREE.CanvasTexture(rotCanvas); rotTex.colorSpace = THREE.SRGBColorSpace;
const rotulo = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.67).translate(0, -0.86, 0), new THREE.MeshStandardMaterial({ map: rotTex, transparent: true, roughness: 0.95 }));
rotulo.position.z = 0.012; rotulo.receiveShadow = true; bisagra.add(rotulo);
function pintarCartel(c) {
  const g = rotCanvas.getContext('2d'); g.clearRect(0, 0, 680, 344); g.textAlign = 'center'; g.fillStyle = '#3b2a1a';
  g.font = '600 44px "Barlow Condensed", Inter, system-ui, sans-serif'; g.fillText(c.arriba || '', 340, 70);
  g.fillStyle = '#1f4d2b'; g.font = '700 132px "Barlow Condensed", Inter, system-ui, sans-serif'; g.fillText(c.grande || '', 340, 200);
  g.fillStyle = '#3b2a1a'; g.font = '600 40px "Barlow Condensed", Inter, system-ui, sans-serif'; g.fillText(c.abajo || '', 340, 268);
  g.font = '600 30px "Barlow Condensed", Inter, system-ui, sans-serif'; g.fillStyle = '#7a644a'; g.fillText(c.fecha || '', 340, 318);
  rotTex.needsUpdate = true;
}

// ---------- estaciones ----------
function estaciones(t) {           // pesos: otoño · invierno · primavera · verano
  const i = sstep(1.85, 2.05, t), p = sstep(2.8, 3.1, t), v = sstep(3.7, 4.2, t);
  return [1 - i, i * (1 - p), p * (1 - v), v];
}
function mezcla(cols, w) { const c = new THREE.Color(0, 0, 0); cols.forEach((h, i) => c.add(new THREE.Color(h).multiplyScalar(w[i]))); return c.multiplyScalar(1.17); }
const PAL = {
  cielo: ['#f2e3c2', '#cfd9de', '#eef0d8', '#f6dfa8'],
  lejos: ['#c9b98a', '#e6eae9', '#b9cf8c', '#e2c477'],
  medio: ['#a8a36b', '#dfe4e2', '#98bd6c', '#d6ad55'],
  cerca: ['#8f9a5a', '#d3d9d6', '#7ba854', '#c99c45'],
  repisa: ['#9b7a52', '#c9cfcc', '#86a75a', '#b99652'],
  solR: ['#e7a03a', '#e7d3a4', '#ecb04a', '#e8902c'],
  solD: ['#f2c25a', '#f3e6c2', '#f5cd6c', '#f6bd45'],
};

// ---------- rótulos (2D encima del 3D) ----------
let SPEC = null;
const FUENTE = '"Barlow Condensed", Inter, system-ui, sans-serif';
function etapa(t) { const e = SPEC.etapas; for (const x of e) if (t < x.hasta) return x; return e[e.length - 1]; }
function caja(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function rotulos(t) {
  const g = g2;
  // gancho fijo arriba
  g.fillStyle = 'rgba(251,245,232,.92)'; caja(g, 60, 70, W - 120, 210, 28); g.fill();
  g.textAlign = 'left'; g.fillStyle = '#1f4d2b'; g.font = `600 34px ${FUENTE}`; g.fillText('LONJAS CyL', 100, 125);
  g.fillStyle = '#2b2116'; g.font = `700 70px ${FUENTE}`;
  const [l1, l2] = SPEC.titulo; g.fillText(l1, 100, 195); if (l2) g.fillText(l2, 100, 258);
  // etapa: entra con un pequeño salto cada vez que cambia
  const e = etapa(t), ini = e.desde ?? 0, k = backOut((t - ini) / 0.25, 1.4);
  g.save(); g.translate(W / 2, 1700); g.scale(lerp(0.85, 1, clamp(k)), lerp(0.85, 1, clamp(k)));
  g.font = `700 76px ${FUENTE}`; const tw = g.measureText(e.texto).width;
  g.fillStyle = 'rgba(31,77,43,.94)'; caja(g, -tw / 2 - 44, -70, tw + 88, 110, 24); g.fill();
  g.fillStyle = '#fbf5e8'; g.textAlign = 'center'; g.fillText(e.texto, 0, 12); g.restore();
  if (SPEC.pie) { g.font = `600 30px ${FUENTE}`; g.fillStyle = 'rgba(43,33,22,.75)'; g.textAlign = 'center'; g.fillText(SPEC.pie, W / 2, 1840); }
}

// ---------- seek ----------
function seek(t) {
  const cerca = t >= 1.2;
  const w = estaciones(t);
  for (const k in PAL) mats[k].color.copy(mezcla(PAL[k], w));
  key.color.set(new THREE.Color('#fff0da').lerp(new THREE.Color('#e9f0ff'), w[1]));
  key.intensity = 1.75 - 0.3 * w[1];
  key.position.set(-7 + 1.6 * Math.sin(t * 0.9), 14 + 0.8 * Math.cos(t * 0.7), 18);
  solR.rotation.z = -t * 0.18; solG.position.y = 7.6 + 0.15 * Math.sin(t * 0.8);
  for (const n of nubes) n.m.position.x = n.x + t * n.sp;

  // plano general: el grano se abre, raíz y brote
  const abre = backOut((t - 0.3) / 0.18, 1.2);
  gLp.rotation.z = 0.32 * abre; gRp.rotation.z = -0.32 * abre; gLp.position.x = -0.06 * abre; gRp.position.x = 0.06 * abre;
  granoG.position.x = SEED.x + (t > 0.2 && t < 0.32 ? 0.025 * Math.sin(t * 120) : 0);
  const rk = easeOut((t - 0.36) / 0.64); raizG.scale.set(1.5 * lerp(0.6, 1, rk), 1.5 * Math.max(0.001, rk), 1); raizG.visible = t > 0.36;
  const bk = easeOut((t - 0.45) / 0.6); broteG.scale.set(1, Math.max(0.001, bk), 1); broteG.visible = t > 0.45 && !cerca;
  broteG.rotation.z = 0.03 * Math.sin(t * 3);
  for (let i = 0; i < migas.length; i++) {
    const c = migas[i], s = t - 0.78; c.m.visible = s > 0 && !cerca; if (s <= 0) continue;
    const gg = 9.8, tl = (c.vy + Math.sqrt(c.vy * c.vy + 2 * gg * 0.04)) / gg, ss = Math.min(s, tl);
    c.m.position.set(SEED.x + c.vx * ss * 0.6, 0.04 + c.vy * ss - 0.5 * gg * ss * ss, lerp(c.z0, c.z1, clamp(ss / tl))); c.m.rotation.set(s >= tl ? -1.25 : 0, 0, i + ss * 6);
  }

  // plano cercano: el campo nace del surco, aguanta la nieve, espiga, se dora y se inclina
  const crece = (f) => {
    const a = backOut((t - f.t0) / 0.45, 1.3) * 0.3;            // nace (otoño)
    const b = easeOut((t - 2.85 - f.x * 0.02) / 0.8) * 0.7;       // encaña y crece (primavera)
    return Math.max(0.001, (a + b) * f.h);
  };
  const oro = sstep(3.65, 4.35, t), viento = 0.05 + 0.05 * sstep(4.2, 5, t);
  for (const f of filas) {
    f.pie.visible = cerca && t > f.t0;
    const s = crece(f); f.pie.scale.set(lerp(0.55, 1, clamp(s / f.h)), s, 1);
    f.pie.rotation.z = viento * Math.sin(t * 2.2 + f.ph + f.x * 0.6);
    const ek = backOut((t - 3.2 - f.ph * 0.02) / 0.35, 1.8);
    f.espG.visible = t > 3.2; f.espG.scale.set(Math.max(0.001, ek) / Math.max(0.55, lerp(0.55, 1, clamp(s / f.h))), Math.max(0.001, ek) / Math.max(0.05, s), 1);
    f.espG.rotation.z = -0.45 * sstep(4.0, 4.8, t) * (f.ph > 3.14 ? 1 : -1) * 0.7;   // la espiga cargada se inclina
    const col = new THREE.Color(VERDE).lerp(new THREE.Color(ORO), oro).multiplyScalar(1.17);
    f.tallo.material.color.copy(col); f.esp.material.color.copy(new THREE.Color(VERDE).lerp(new THREE.Color('#e0aa3e'), sstep(3.55, 4.2, t)).multiplyScalar(1.17));
  }
  // nieve que cae, se posa en el suelo y se derrite en primavera
  for (const c of copos) {
    const s = t - c.td; c.m.visible = cerca && s > 0 && t < c.melt + 0.25; if (!c.m.visible) continue;
    const sc = Math.min(s, c.tl - c.td), posado = s >= c.tl - c.td;
    c.m.position.set(c.x0 + c.A * Math.sin(c.w * sc + c.ph), posado ? 0.04 : lerp(c.y0, 0.04, sc / (c.tl - c.td)), c.z);
    c.m.rotation.set(posado ? -1.3 : 0, 0, sc * 1.2 + c.ph);
    c.m.scale.setScalar(c.sc * Math.max(0.001, 1 - sstep(c.melt, c.melt + 0.22, t)));
  }
  const nieve = sstep(2.25, 2.6, t) * (1 - sstep(2.85, 3.05, t));
  manto.visible = cerca && nieve > 0.01; manto.scale.set(1, Math.max(0.001, nieve), 1);
  // cartel: el poste sale del suelo y el cartel se despliega (como un libro desplegable)
  const pk = easeOut((t - 4.5) / 0.3), ck = backOut((t - 4.75) / 0.35, 1.5);
  posteG.visible = cerca && t > 4.5; posteG.scale.set(1, Math.max(0.001, pk), 1);
  bisagra.visible = cerca && t > 4.75; bisagra.position.y = CART.h * Math.max(0.001, pk);
  bisagra.rotation.x = -Math.PI / 2 * (1 - clamp(ck, 0, 1.2)); bisagra.rotation.z = 0.02 * Math.sin(t * 2.4);

  // cámara
  if (!cerca) { const u = t / 1.2; camera.position.set(lerp(-0.45, 0.25, u), 2.4, 30.5 - 0.6 * u); camera.lookAt(lerp(-0.2, 0.1, u), 0.9, 0); }
  else { const e = sstep(1.2, 6, t); camera.position.set(lerp(0.9, -0.5, e), lerp(3.3, 3.6, e), lerp(16.5, 15.6, e)); camera.lookAt(lerp(0.15, -0.05, e), 2.75, 0.4); }
  gl.render(scene, camera);
  g2.drawImage(gl.domElement, 0, 0);
  rotulos(t);
}

const BASE = {
  titulo: ['Un grano de trigo:', '8 meses en 6 segundos'],
  etapas: [{ hasta: 1.2, texto: 'OCTUBRE · SE SIEMBRA' }, { hasta: 1.9, texto: 'NOVIEMBRE · NACE' }, { hasta: 2.9, texto: 'ENERO · AGUANTA LA HELADA' },
           { hasta: 3.7, texto: 'ABRIL · ESPIGA' }, { hasta: 4.6, texto: 'JUNIO · SE DORA' }, { hasta: 99, texto: 'Y LLEGA A LA LONJA' }],
  cartel: { arriba: 'TRIGO BLANDO', grande: '— €/t', abajo: 'Lonja', fecha: '' },
  pie: 'Precio real de la última sesión · lonjas-cyl', vueltas: 2,
};
window.montar = (spec = {}) => {
  SPEC = { ...BASE, ...spec, cartel: { ...BASE.cartel, ...(spec.cartel || {}) } };
  let d = 0; for (const e of SPEC.etapas) { e.desde = d; d = e.hasta; }
  pintarCartel(SPEC.cartel); return CICLO * (SPEC.vueltas || 1);
};
window.seek = (t) => seek(((t % CICLO) + CICLO) % CICLO);
window.cuadro = (t) => { window.seek(t); return lienzo.toDataURL('image/jpeg', 0.92); };

await document.fonts.ready;
try { await document.fonts.load(`700 40px "Barlow Condensed"`); await document.fonts.load(`600 40px "Barlow Condensed"`); } catch (e) { /* sin fuente propia */ }
window.montar(window.SPEC_INICIAL || {});
seek(0); seek(2);
window.listo = true;
if (window.REPRODUCIR) { const t0 = performance.now(); const bucle = () => { window.seek((performance.now() - t0) / 1000); requestAnimationFrame(bucle); }; bucle(); }
