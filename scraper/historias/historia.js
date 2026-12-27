// Lonjas CyL · historias 3D con personajes y terrenos (vídeos del simulador de riego, desde el 28 dic 2026).
// Un mundo distinto en cada vídeo: relieve, parcelas, pivots, cobertura, goteo, pozo, balsa, pueblo, árboles, río,
// vehículos y lluvia; personajes que andan, gesticulan y hablan con bocadillos; planos de cámara con guion.
// Misma interfaz que scraper/tres: montar(spec) → duración; cuadro(t) → JPEG. Todo depende solo de t (y de la semilla).
import * as THREE from 'three';

const W = 1080, H = 1920, FUENTE = '"Barlow Condensed", Inter, system-ui, sans-serif';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const easeIO = (k) => (k = clamp(k), k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const backOut = (x, s = 1.7) => { x = clamp(x); const c = s + 1; return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(1); gl.setSize(W, H, false);
gl.outputColorSpace = THREE.SRGBColorSpace; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.0;
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(36, W / H, 0.2, 900);
let scene = new THREE.Scene();

const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
lienzo.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain';
document.body.appendChild(lienzo);
const g2 = lienzo.getContext('2d');

// ---------------------------------------------------------------- ruido y relieve
function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function ruido(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
const fbm = (x, y, s, o = 4) => { let a = 0, f = 1, amp = 1, n = 0; for (let i = 0; i < o; i++) { a += amp * ruido(x * f, y * f, s + i * 17); n += amp; f *= 2.03; amp *= 0.5; } return a / n; };

let M = null;              // el mundo montado: { alto(x,z), animar(t), ... }
let SPEC = null, DUR = 20, PERS = {}, ANIM = [];

function crearAlto(m) {
  const s = m.semilla || 1, tipo = m.tipo || 'vega';
  const rio = m.rio ? (x) => m.rio.z + Math.sin(x * 0.018 + s) * (m.rio.curva ?? 14) : null;
  return (x, z) => {
    let h;
    if (tipo === 'paramo') h = fbm(x * 0.006, z * 0.006, s) * 9 + fbm(x * 0.03, z * 0.03, s + 5) * 0.6;
    else if (tipo === 'ladera') h = z * -0.11 + fbm(x * 0.01, z * 0.012, s) * 5 + fbm(x * 0.05, z * 0.05, s + 3) * 0.4;
    else if (tipo === 'huerta') h = fbm(x * 0.008, z * 0.008, s) * 1.6 + fbm(x * 0.06, z * 0.06, s + 2) * 0.15;
    else h = fbm(x * 0.005, z * 0.005, s) * 2.2 + fbm(x * 0.05, z * 0.05, s + 9) * 0.18;           // vega
    const dc = Math.hypot(x, z);
    h += Math.max(0, dc - 230) * (tipo === 'paramo' ? 0.16 : 0.22) * (0.7 + 0.6 * (fbm(x * 0.01, z * 0.01, s + 40) + 1) / 2);  // sierras al fondo
    if (rio) { const d = Math.abs(z - rio(x)); h -= 2.4 * (1 - sstep(0, 9, d)); }
    for (const p of m.llanos || []) { const d = Math.hypot(x - p.x, z - p.z); const k = 1 - sstep(p.r * 0.85, p.r * 1.15, d); h = lerp(h, p.h ?? 0, k); }
    return h;
  };
}

// ---------------------------------------------------------------- materiales y utilidades
const MAT = {};
function mat(c, r = 0.8, o = {}) { const k = c + ':' + r + JSON.stringify(o); return MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o })); }
function malla(geo, m, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], padre = scene, sombra = true) {
  const o = new THREE.Mesh(geo, m); o.position.set(...p); o.scale.set(...s); o.rotation.set(...r); padre.add(o); o.castShadow = sombra; o.receiveShadow = true; return o;
}
const BOX = new THREE.BoxGeometry(1, 1, 1), CIL = new THREE.CylinderGeometry(1, 1, 1, 14), ESF = new THREE.SphereGeometry(1, 20, 14),
  CONO = new THREE.ConeGeometry(1, 1, 10), CAP = new THREE.CapsuleGeometry(1, 1, 6, 12);       // alto total 3 × escala y
function tejado(w, h, d) {          // prisma a dos aguas, base w×d, alto h
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(0, h); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
}
function cielo(stops) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  for (const [k, col] of stops) gr.addColorStop(k, col); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const HORAS = {
  manana:    { cielo: [[0, '#6fa6d8'], [0.55, '#b9d6ea'], [1, '#e9e2cf']], sol: [-60, 70, 50], solC: 0xfff1da, solI: 3.0, hemi: [0xcfe3f5, 0x8a7a5c, 0.9], niebla: 0xc9d8de },
  mediodia:  { cielo: [[0, '#3f86cf'], [0.6, '#9cc7ea'], [1, '#dfeaf0']], sol: [30, 120, 40], solC: 0xffffff, solI: 3.3, hemi: [0xd8ebff, 0x8f7c56, 1.0], niebla: 0xbcd3e2 },
  atardecer: { cielo: [[0, '#3c4f86'], [0.45, '#d9876b'], [0.75, '#f3c48c'], [1, '#f6dfb8']], sol: [-120, 30, -40], solC: 0xffb072, solI: 3.2, hemi: [0xf1c7a3, 0x5d4a44, 0.75], niebla: 0xe7b998 },
  tormenta:  { cielo: [[0, '#47515c'], [0.6, '#7a848e'], [1, '#a7adae']], sol: [20, 90, 60], solC: 0xd5dde6, solI: 2.1, hemi: [0xb9c4cf, 0x5c5a52, 1.35], niebla: 0x98a0a6 },
  primavera: { cielo: [[0, '#5d9be0'], [0.55, '#a8d0f0'], [1, '#eef0dc']], sol: [-40, 85, 60], solC: 0xfff6e2, solI: 3.1, hemi: [0xd3ecff, 0x7f8a55, 1.0], niebla: 0xcde0e6 },
};
const CULTIVOS = {
  maiz: [0x4f8a2e, 0x5f9a35], rastrojo: [0xcdb46a, 0xd8c27c], arado: [0x7a5a3c, 0x86654a], alfalfa: [0x3f7a34, 0x4a8a3c],
  cebada: [0xb8a55a, 0xc8b56a], girasol: [0x6e6a2e, 0x7d7838], barbecho: [0x9b8a62, 0xa89670], remolacha: [0x3d7d3a, 0x478a40],
  huerta: [0x5d8f3a, 0x6a9b44], seco: [0xb49a66, 0xc2a874], verde: [0x5b8a3c, 0x6b9846],
};

// ---------------------------------------------------------------- el mundo
function montarMundo(m) {
  scene = new THREE.Scene(); PERS = {}; ANIM = [];
  const rnd = mulberry32(m.semilla || 7), hora = HORAS[m.hora || 'manana'];
  const alto = crearAlto(m);
  scene.background = cielo(hora.cielo);
  scene.fog = new THREE.Fog(hora.niebla, m.nieblaCerca ?? 140, m.nieblaLejos ?? 520);
  const sol = new THREE.DirectionalLight(hora.solC, hora.solI); sol.position.set(...hora.sol); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0005; sol.shadow.normalBias = 0.05;
  Object.assign(sol.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 });
  scene.add(sol); scene.add(sol.target);
  scene.add(new THREE.HemisphereLight(hora.hemi[0], hora.hemi[1], hora.hemi[2]));

  // --- terreno con parcelas pintadas en los vértices
  const T = 760, N = 300;
  const geo = new THREE.PlaneGeometry(T, T, N, N); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const fw = m.parcela?.[0] || 46, fd = m.parcela?.[1] || 34, giro = m.giroParcelas ?? 0.12, cg = Math.cos(giro), sg = Math.sin(giro);
  const lista = m.cultivos || ['maiz', 'rastrojo', 'arado', 'alfalfa', 'cebada', 'girasol'];
  const zonas = m.zonas || [];        // [{x,z,r,cultivo}] o [{x0,z0,x1,z1,cultivo}] que mandan sobre el mosaico
  const rioZ = m.rio ? (x) => m.rio.z + Math.sin(x * 0.018 + (m.semilla || 1)) * (m.rio.curva ?? 14) : null;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i); const y = alto(x, z); pos.setY(i, y);
    const u = x * cg - z * sg, v = x * sg + z * cg;
    const fi = Math.floor(u / fw), fj = Math.floor(v / fd), du = u / fw - fi, dv = v / fd - fj;
    let tipo = lista[Math.floor(hash2(fi, fj, m.semilla || 3) * lista.length)];
    for (const zn of zonas) if (zn.r ? Math.hypot(x - zn.x, z - zn.z) < zn.r : (x > zn.x0 && x < zn.x1 && z > zn.z0 && z < zn.z1)) tipo = zn.cultivo;
    const par = CULTIVOS[tipo] || CULTIVOS.verde;
    c.setHex(par[0]).lerp(new THREE.Color(par[1]), (fbm(x * 0.15, z * 0.15, 11) + 1) / 2);
    if (tipo === 'arado' || tipo === 'maiz' || tipo === 'huerta') { const surco = 0.5 + 0.5 * Math.sin(v * (tipo === 'arado' ? 2.6 : 1.6)); c.multiplyScalar(0.9 + 0.12 * surco); }
    const linde = Math.min(du, 1 - du, dv, 1 - dv); if (linde < 0.015) c.lerp(new THREE.Color(0x8f8458), 0.55);
    for (const cam of m.caminos || []) {                                     // caminos de tierra
      const d = distSeg(x, z, cam[0], cam[1], cam[2], cam[3]); if (d < 2.6) c.lerp(new THREE.Color(0xc4b08a), 1 - sstep(1.6, 2.6, d));
    }
    const dc = Math.hypot(x, z); if (dc > 225) c.lerp(new THREE.Color(m.tipo === 'paramo' ? 0x8e8a5e : 0x6f7f4e), sstep(225, 300, dc));
    if (rioZ) { const d = Math.abs(z - rioZ(x)); if (d < 12) c.lerp(new THREE.Color(0x56703c), 1 - sstep(5, 12, d)); }
    if (m.humedad) for (const hm of m.humedad) { const d = Math.hypot(x - hm.x, z - hm.z); if (d < hm.r) c.multiplyScalar(lerp(0.62, 1, sstep(hm.r * 0.3, hm.r, d))); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const suelo = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })); suelo.receiveShadow = true; scene.add(suelo);

  if (rioZ) {                                                                  // agua del río
    const rg = new THREE.PlaneGeometry(T, 10, 220, 1); rg.rotateX(-Math.PI / 2); const rp = rg.attributes.position;
    for (let i = 0; i < rp.count; i++) { const x = rp.getX(i); rp.setZ(i, rp.getZ(i) + rioZ(x)); rp.setY(i, alto(x, rioZ(x)) + 0.9); }
    const agua = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x4f7f95, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 })); scene.add(agua);
    for (let i = 0; i < 90; i++) { const x = -360 + i * 8 + rnd() * 4, lado = rnd() < 0.5 ? -1 : 1; arbol('chopo', x, rioZ(x) + lado * (7 + rnd() * 3), rnd, alto); }
  }
  for (const a of m.arboles || []) {                                           // [{tipo, x, z, n, r}] bosquetes
    for (let i = 0; i < (a.n || 1); i++) { const an = rnd() * Math.PI * 2, d = (a.r || 0) * Math.sqrt(rnd()); arbol(a.tipo, a.x + Math.cos(an) * d, a.z + Math.sin(an) * d, rnd, alto); }
  }
  for (const p of m.pueblos || []) pueblo(p, rnd, alto);
  for (const p of m.pivots || []) pivot(p, rnd, alto);
  for (const p of m.coberturas || []) cobertura(p, rnd, alto);
  for (const p of m.goteos || []) goteo(p, rnd, alto);
  for (const p of m.maizales || []) maizal(p, rnd, alto);
  for (const p of m.pozos || []) pozo(p, alto);
  for (const p of m.balsas || []) balsa(p, alto);
  for (const p of m.vehiculos || []) vehiculo(p, alto);
  if (m.lluvia) lluvia(m.lluvia, rnd, alto);
  for (const p of m.regueros || []) reguero(p, alto);
  for (const p of m.nubes ?? [[-80, 95, -220], [120, 110, -260], [10, 120, -330], [-200, 100, -300]]) nube(p, rnd);
  return { alto, sol };
}
function distSeg(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, k = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)); return Math.hypot(px - ax - vx * k, pz - az - vz * k);
}

function arbol(tipo, x, z, rnd, alto) {
  const y = alto(x, z), s = 0.8 + rnd() * 0.5;
  if (tipo === 'chopo') { malla(CIL, mat(0x6b5a48), [x, y + 2.5 * s, z], [0.22 * s, 5 * s, 0.22 * s]); malla(ESF, mat(rnd() < 0.5 ? 0x5f8a3a : 0x6f9a44, 0.9), [x, y + 8 * s, z], [1.5 * s, 5.2 * s, 1.5 * s]); }
  else if (tipo === 'encina') { malla(CIL, mat(0x5a4a3a), [x, y + 1.2 * s, z], [0.28 * s, 2.4 * s, 0.28 * s]); malla(ESF, mat(0x3f5a2c, 0.95), [x, y + 3.4 * s, z], [3 * s, 2 * s, 3 * s]); }
  else if (tipo === 'pino') { malla(CIL, mat(0x6b4a33), [x, y + 2 * s, z], [0.25 * s, 4 * s, 0.25 * s]); malla(ESF, mat(0x35532e, 0.95), [x, y + 5.6 * s, z], [2.6 * s, 1.6 * s, 2.6 * s]); }
  else if (tipo === 'frutal') { malla(CIL, mat(0x6b5240), [x, y + 0.8, z], [0.15, 1.6, 0.15]); malla(ESF, mat(rnd() < 0.5 ? 0x6f9a3c : 0x7fa84a, 0.9), [x, y + 2.3, z], [1.5, 1.2, 1.5]); }
}
function casa(x, z, y, w, d, h, giro, padre, rnd, colPared, colTejado) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = giro; padre.add(g);
  malla(BOX, mat(colPared, 0.9), [0, h / 2, 0], [w, h, d], [0, 0, 0], g);
  malla(tejado(w * 1.08, h * 0.45, d * 1.08), mat(colTejado, 0.85), [0, h, 0], [1, 1, 1], [0, 0, 0], g);
  for (let i = 0; i < Math.max(1, Math.floor(w / 3)); i++) malla(BOX, mat(0x3a3a3a, 0.5), [-w / 2 + 1.5 + i * 3, h * 0.6, d / 2 + 0.02], [0.7, 0.8, 0.05], [0, 0, 0], g, false);
  return g;
}
function pueblo(p, rnd, alto) {
  const g = new THREE.Group(); scene.add(g);
  const paredes = [0xe8dcc4, 0xd9c7a5, 0xcdb48e, 0xf0e6d2, 0xc9a77f], tejas = [0xa55a3c, 0xb4673f, 0x9a4f36];
  for (let i = 0; i < (p.n || 26); i++) {
    const a = rnd() * Math.PI * 2, d = (p.r || 30) * Math.sqrt(rnd()), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    casa(x, z, alto(x, z), 5 + rnd() * 5, 5 + rnd() * 4, 3.5 + rnd() * 3, Math.round(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.2, g, rnd,
      paredes[Math.floor(rnd() * paredes.length)], tejas[Math.floor(rnd() * tejas.length)]);
  }
  const y = alto(p.x, p.z);                                                       // la iglesia y su torre
  casa(p.x, p.z, y, 9, 18, 9, 0.1, g, rnd, 0xd8c39a, 0x9a4f36);
  const tx = p.x + 1, tz = p.z - 11;
  malla(BOX, mat(0xd2bb90, 0.9), [tx, y + 9, tz], [4.2, 18, 4.2], [0, 0.1, 0], g);
  malla(CONO, mat(0x8f4a32, 0.8), [tx, y + 20.5, tz], [3.2, 5, 3.2], [0, Math.PI / 4 + 0.1, 0], g);
  if (p.silo) { malla(CIL, mat(0xb9bcbf, 0.4, { metalness: 0.5 }), [p.x + p.r, alto(p.x + p.r, p.z) + 9, p.z], [3, 18, 3], [0, 0, 0], g); }
}
function pivot(p, rnd, alto) {                       // pivot: torre central, tramos con torres de ruedas, agua cayendo
  const y0 = alto(p.x, p.z), R = p.r || 60, n = p.tramos || 5, g = new THREE.Group(); g.position.set(p.x, y0, p.z); scene.add(g);
  const metal = mat(0xb7bec4, 0.35, { metalness: 0.65 }), oxido = mat(0x8c6c4c, 0.7);
  malla(CIL, metal, [0, 2.6, 0], [0.5, 5.2, 0.5], [0, 0, 0], g); malla(BOX, oxido, [0, 0.3, 0], [3, 0.6, 3], [0, 0, 0], g);
  const brazo = new THREE.Group(); brazo.position.y = 4.6; g.add(brazo);
  const tubo = malla(CIL, metal, [R / 2, 0, 0], [0.16, R, 0.16], [0, 0, Math.PI / 2], brazo);
  for (let i = 1; i <= n; i++) {
    const x = (R / n) * i, yl = alto(p.x + x, p.z) - y0;
    for (const s of [-1, 1]) malla(CIL, metal, [x, -2.3 + yl / 2, s * 1.1], [0.07, 4.8, 0.07], [s * 0.24, 0, 0], brazo);
    for (const s of [-1, 1]) malla(CIL, mat(0x222222, 0.8), [x, -4.2 + yl, s * 1.9], [0.75, 0.38, 0.75], [Math.PI / 2, 0, 0], brazo);
    for (let k = 0; k < 6; k++) { const xa = (R / n) * (i - 1) + (R / n) * (k + 0.5) / 6; malla(CIL, metal, [xa, -0.9 + Math.abs(Math.sin(k)) * 0.1, 0], [0.035, 1.8, 0.035], [0, 0, (k % 2 ? 1 : -1) * 0.5], brazo); }
    malla(CIL, metal, [x - R / n / 2, -1.7, 0], [0.05, R / n, 0.05], [0, 0, Math.PI / 2], brazo);
  }
  const gotas = 900, gp = new Float32Array(gotas * 3), sem = [];
  for (let i = 0; i < gotas; i++) sem.push([rnd() * R, (rnd() - 0.5) * 1.6, rnd()]);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  const pm = new THREE.PointsMaterial({ color: 0xdbeeff, size: 0.18, transparent: true, opacity: p.riega === false ? 0 : 0.85, depthWrite: false });
  const ag = new THREE.Points(pg, pm); brazo.add(ag);
  if (p.circulo !== false) {                                       // el círculo regado, más oscuro
    const rg = new THREE.RingGeometry(R * 0.02, R, 96, 1); rg.rotateX(-Math.PI / 2);
    const rp = rg.attributes.position; for (let i = 0; i < rp.count; i++) rp.setY(i, alto(p.x + rp.getX(i), p.z + rp.getZ(i)) - y0 + 0.08);
    const anillo = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: p.colorCirculo || 0x3f7a2a, roughness: 1, transparent: true, opacity: 0.55 })); anillo.receiveShadow = true; g.add(anillo);
  }
  ANIM.push((t) => {
    brazo.rotation.y = -(p.angulo || 0) - t * (p.vel ?? 0.05);
    for (let i = 0; i < gotas; i++) { const [x, z, f] = sem[i], k = (t * 1.6 + f) % 1; gp[i * 3] = x; gp[i * 3 + 1] = -1.8 - k * 2.6; gp[i * 3 + 2] = z + (k - 0.5) * 0.3; }
    pg.attributes.position.needsUpdate = true;
  });
}
function cobertura(p, rnd, alto) {                   // cobertura enterrada: aspersores en marco cuadrado con chorros girando
  const n = [], paso = p.marco || 12;
  for (let x = p.x0; x <= p.x1; x += paso) for (let z = p.z0; z <= p.z1; z += paso) n.push([x, z]);
  const gotas = 26, gp = new Float32Array(n.length * gotas * 3), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  for (const [x, z] of n) { const y = alto(x, z); malla(CIL, mat(0x5a5f63, 0.5, { metalness: 0.4 }), [x, y + 0.75, z], [0.04, 1.5, 0.04], [0, 0, 0], scene, false); malla(BOX, mat(0x7c6a50), [x, y + 1.52, z], [0.12, 0.08, 0.2], [0, 0, 0], scene, false); }
  const ag = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xe5f3ff, size: 0.16, transparent: true, opacity: p.riega === false ? 0 : 0.8, depthWrite: false })); scene.add(ag);
  ANIM.push((t) => {
    let j = 0;
    for (let a = 0; a < n.length; a++) {
      const [x, z] = n[a], y = alto(x, z) + 1.55, ang = t * 0.9 + a * 1.7;
      for (let i = 0; i < gotas; i++) { const k = i / gotas, d = k * (paso * 0.62); gp[j++] = x + Math.cos(ang) * d; gp[j++] = y + Math.sin(k * Math.PI) * 1.6 - k * 1.5; gp[j++] = z + Math.sin(ang) * d; }
    }
    pg.attributes.position.needsUpdate = true;
  });
}
function goteo(p, rnd, alto) {                       // goteo: líneas negras sobre los surcos, plantas y manchas de humedad
  const filas = Math.floor((p.z1 - p.z0) / (p.entre || 1.6));
  const planta = new THREE.InstancedMesh(ESF, mat(p.colorPlanta || 0x4f9a3a, 0.85), filas * Math.ceil((p.x1 - p.x0) / (p.paso || 0.9)));
  const humedo = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12), new THREE.MeshStandardMaterial({ color: 0x3e2f22, roughness: 1, transparent: true, opacity: 0.45 }), planta.count);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), qh = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); let k = 0;
  for (let f = 0; f < filas; f++) {
    const z = p.z0 + f * (p.entre || 1.6), ya = alto(p.x0, z), yb = alto(p.x1, z), largo = p.x1 - p.x0;
    malla(CIL, mat(0x161616, 0.5), [(p.x0 + p.x1) / 2, (ya + yb) / 2 + 0.06, z], [0.03, largo, 0.03], [0, 0, Math.PI / 2], scene, false);
    for (let x = p.x0 + 0.3; x < p.x1; x += (p.paso || 0.9)) {
      const y = alto(x, z), s = (p.tam || 0.32) * (0.75 + rnd() * 0.5);
      mtx.compose(new THREE.Vector3(x, y + s * 0.7, z), q, new THREE.Vector3(s, s * (p.alto || 0.8), s)); planta.setMatrixAt(k, mtx);
      mtx.compose(new THREE.Vector3(x, y + 0.03, z), qh, new THREE.Vector3(0.38, 0.38, 0.38)); humedo.setMatrixAt(k, mtx); k++;
    }
  }
  planta.count = humedo.count = k; planta.castShadow = true; scene.add(planta); scene.add(humedo);
  if (p.estacas) for (let f = 0; f < filas; f += 1) for (let x = p.x0 + 0.5; x < p.x1; x += 1.8) { const z = p.z0 + f * (p.entre || 1.6); malla(CIL, mat(0x9b7a4e), [x, alto(x, z) + 0.8, z + 0.15], [0.025, 1.6, 0.025], [0, 0, 0], scene, false); }
}
function maizal(p, rnd, alto) {                      // maíz de cerca: cañas instanciadas en filas
  const n = p.n || 2600, caña = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 1, 5), mat(0x5d9a34, 0.85), n), mtx = new THREE.Matrix4(), q = new THREE.Quaternion();
  let k = 0;
  for (let i = 0; i < n * 3 && k < n; i++) {
    const fila = Math.floor(rnd() * ((p.z1 - p.z0) / 0.75)), z = p.z0 + fila * 0.75 + (rnd() - 0.5) * 0.08, x = p.x0 + rnd() * (p.x1 - p.x0);
    const h = (p.alto || 2.2) * (0.8 + rnd() * 0.35); q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.15, rnd() * 6, (rnd() - 0.5) * 0.15));
    mtx.compose(new THREE.Vector3(x, alto(x, z) + h / 2, z), q, new THREE.Vector3(1, h, 1)); caña.setMatrixAt(k++, mtx);
  }
  caña.count = k; caña.castShadow = true; caña.receiveShadow = true; scene.add(caña);
}
function pozo(p, alto) {                             // caseta del pozo con bomba, tubería y contador
  const y = alto(p.x, p.z), g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.y = p.giro || 0; scene.add(g);
  malla(BOX, mat(p.pared || 0xd9cdb4, 0.9), [0, 1.4, 0], [3.4, 2.8, 2.8], [0, 0, 0], g);
  malla(tejado(3.8, 0.9, 3.2), mat(0x8a8f93, 0.6, { metalness: 0.3 }), [0, 2.8, 0], [1, 1, 1], [0, 0, 0], g);
  malla(BOX, mat(0x4b6f8a, 0.6), [0.6, 1.05, 1.41], [1, 2.1, 0.05], [0, 0, 0], g);
  malla(CIL, mat(0x3c6e9e, 0.4, { metalness: 0.4 }), [-2.6, 0.5, 0], [0.18, 2.6, 0.18], [0, 0, Math.PI / 2], g);
  malla(CIL, mat(0x3c6e9e, 0.4, { metalness: 0.4 }), [-3.9, 0.5, 4], [0.18, 8, 0.18], [Math.PI / 2, 0, 0], g);
  malla(BOX, mat(0x2b2b2b, 0.5), [-2.4, 0.9, 0], [0.5, 0.5, 0.4], [0, 0, 0], g);
  if (p.poste) { malla(CIL, mat(0x6b5a48), [2.8, 4, -1.5], [0.12, 8, 0.12], [0, 0, 0], g); malla(BOX, mat(0x6b5a48), [2.8, 7.6, -1.5], [2, 0.12, 0.12], [0, 0, 0], g); }
}
function balsa(p, alto) {
  const y = alto(p.x, p.z);
  malla(BOX, mat(0x9a8462, 0.95), [p.x, y + 0.6, p.z], [p.w + 3, 1.2, p.d + 3], [0, p.giro || 0, 0]);
  const a = malla(BOX, new THREE.MeshStandardMaterial({ color: 0x4b7a8f, roughness: 0.12, metalness: 0.15 }), [p.x, y + 1.15, p.z], [p.w, 0.1, p.d], [0, p.giro || 0, 0], scene, false);
}
function vehiculo(p, alto) {
  const y = alto(p.x, p.z), g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.y = p.giro || 0; scene.add(g);
  const rueda = (x, z, r) => malla(CIL, mat(0x1c1c1c, 0.8), [x, r, z], [r, 0.35, r], [Math.PI / 2, 0, 0], g);
  if (p.tipo === 'tractor') {
    const c = mat(p.color || 0x2e7d32, 0.45);
    malla(BOX, c, [0.6, 1.3, 0], [2.6, 1.0, 1.2], [0, 0, 0], g); malla(BOX, c, [-0.9, 1.6, 0], [1.4, 1.4, 1.5], [0, 0, 0], g);
    malla(BOX, mat(0x9cc3d8, 0.1, { transparent: true, opacity: 0.55 }), [-0.9, 2.9, 0], [1.3, 1.2, 1.4], [0, 0, 0], g); malla(BOX, c, [-0.9, 3.55, 0], [1.5, 0.12, 1.6], [0, 0, 0], g);
    for (const s of [-1, 1]) { rueda(-1, s * 1.05, 1.0); rueda(1.4, s * 0.85, 0.55); }
    malla(CIL, mat(0x333333, 0.5), [1.4, 2.3, 0.35], [0.07, 1.2, 0.07], [0, 0, 0], g);
  } else {                                                           // furgoneta / pick-up
    const c = mat(p.color || 0xf1f1ec, 0.35, { metalness: 0.2 });
    malla(BOX, c, [0, 0.95, 0], [4.6, 0.8, 1.8], [0, 0, 0], g); malla(BOX, c, [0.55, 1.65, 0], [1.9, 0.75, 1.7], [0, 0, 0], g);
    malla(BOX, mat(0x2a3640, 0.1), [0.56, 1.7, 0], [1.92, 0.5, 1.72], [0, 0, 0], g);
    for (const s of [-1, 1]) { rueda(1.5, s * 0.9, 0.42); rueda(-1.5, s * 0.9, 0.42); }
  }
}
function lluvia(p, rnd, alto) {
  const n = p.n || 5000, gp = new Float32Array(n * 6), sem = []; for (let i = 0; i < n; i++) sem.push([(rnd() - 0.5) * (p.ancho || 120), (rnd() - 0.5) * (p.ancho || 120), rnd()]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc8d4de, transparent: true, opacity: 0.45 })); scene.add(l);
  ANIM.push((t) => { for (let i = 0; i < n; i++) { const [x, z, f] = sem[i], X = (p.x || 0) + x, Z = (p.z || 0) + z, y0 = alto(X, Z), y = y0 + 40 * (1 - ((t * 0.9 + f) % 1));
    gp.set([X, y, Z, X - 0.15, y + 1.1, Z], i * 6); } geo.attributes.position.needsUpdate = true; });
}
function reguero(p, alto) {                          // agua de escorrentía bajando por la ladera (cinta azul que avanza)
  const pts = p.puntos.map(([x, z]) => new THREE.Vector3(x, alto(x, z) + 0.12, z)), curva = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curva, 120, p.ancho || 0.45, 6, false); geo.scale(1, 0.25, 1);
  const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, alto(x, z) + 0.1); }
  const mt = new THREE.MeshStandardMaterial({ color: 0x5f8fae, roughness: 0.2, transparent: true, opacity: 0.85 });
  const tubo = new THREE.Mesh(geo, mt); scene.add(tubo); const total = geo.index.count;
  ANIM.push((t) => { const k = sstep(p.t0 ?? 0, p.t1 ?? 6, t); geo.setDrawRange(0, Math.floor(total * k / 3) * 3); tubo.visible = k > 0.01; });
}
function nube([x, y, z], rnd) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  for (let i = 0; i < 6; i++) malla(ESF, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 }), [(rnd() - 0.5) * 30, (rnd() - 0.5) * 4, (rnd() - 0.5) * 8], [10 + rnd() * 8, 4 + rnd() * 3, 7 + rnd() * 4], [0, 0, 0], g, false);
}

// ---------------------------------------------------------------- personajes
function persona(o) {
  const raiz = new THREE.Group(); scene.add(raiz);
  const cuerpo = new THREE.Group(); raiz.add(cuerpo);
  const piel = mat(o.piel || 0xd9a888, 0.55), camisa = mat(o.camisa || 0x3f6fa0, 0.8), pant = mat(o.pantalon || 0x3d4652, 0.85),
    zapato = mat(o.zapato || 0x2a211b, 0.7), pelo = mat(o.pelo || 0x3a2a1e, 0.8), somb = mat(o.colorSombrero || 0x2f6b3a, 0.75);
  const escala = o.altura || 1.0, cargado = o.edad === 'mayor' ? 0.14 : 0;
  // piernas (pivote en la cadera)
  const piernas = [];
  for (const s of [-1, 1]) {
    const cad = new THREE.Group(); cad.position.set(s * 0.11, 0.92, 0); cuerpo.add(cad);
    malla(CAP, pant, [0, -0.24, 0], [0.085, 0.16, 0.085], [0, 0, 0], cad);
    const rod = new THREE.Group(); rod.position.y = -0.46; cad.add(rod);
    malla(CAP, pant, [0, -0.2, 0], [0.075, 0.15, 0.075], [0, 0, 0], rod);
    malla(BOX, zapato, [0, -0.43, 0.05], [0.13, 0.09, 0.27], [0, 0, 0], rod);
    piernas.push({ cad, rod });
  }
  const tronco = new THREE.Group(); tronco.position.y = 0.92; cuerpo.add(tronco);
  malla(CAP, camisa, [0, 0.3, 0], [0.19, 0.2, 0.13], [0, 0, 0], tronco);
  if (o.chaleco) malla(CAP, mat(o.chaleco, 0.85), [0, 0.32, 0.005], [0.205, 0.165, 0.14], [0, 0, 0], tronco);
  if (o.cinturon !== false) malla(CIL, mat(0x2a1f17, 0.6), [0, 0.02, 0], [0.19, 0.06, 0.135], [0, 0, 0], tronco);
  const brazos = [];
  for (const s of [-1, 1]) {
    const hom = new THREE.Group(); hom.position.set(s * 0.25, 0.55, 0); tronco.add(hom);
    malla(CAP, camisa, [0, -0.15, 0], [0.065, 0.11, 0.065], [0, 0, 0], hom);
    const codo = new THREE.Group(); codo.position.y = -0.31; hom.add(codo);
    malla(CAP, o.mangaCorta ? piel : camisa, [0, -0.13, 0], [0.055, 0.095, 0.055], [0, 0, 0], codo);
    malla(ESF, piel, [0, -0.3, 0], [0.06, 0.07, 0.05], [0, 0, 0], codo);
    brazos.push({ hom, codo, s });
  }
  const movil = malla(BOX, mat(0x15181c, 0.3), [0, -0.33, 0.04], [0.08, 0.15, 0.012], [0, 0, 0], brazos[1].codo); movil.visible = false;
  const pantalla = malla(BOX, new THREE.MeshBasicMaterial({ color: 0x8fd0a6 }), [0, -0.33, 0.047], [0.068, 0.13, 0.004], [0, 0, 0], brazos[1].codo, false); pantalla.visible = false;
  // cabeza
  const cuello = new THREE.Group(); cuello.position.y = 0.62; tronco.add(cuello);
  malla(CIL, piel, [0, 0.04, 0], [0.06, 0.1, 0.06], [0, 0, 0], cuello);
  const cabeza = new THREE.Group(); cabeza.position.y = 0.2; cuello.add(cabeza);
  malla(ESF, piel, [0, 0, 0], [0.13, 0.155, 0.14], [0, 0, 0], cabeza);
  malla(ESF, piel, [0, -0.01, 0.14], [0.025, 0.035, 0.03], [0, 0, 0], cabeza);                              // nariz
  for (const s of [-1, 1]) {
    malla(ESF, mat(0x14100d, 0.3), [s * 0.048, 0.03, 0.125], [0.017, 0.02, 0.012], [0, 0, 0], cabeza, false);
    malla(BOX, pelo, [s * 0.05, 0.075, 0.125], [0.05, 0.012, 0.012], [0, 0, s * -0.12], cabeza, false);
    malla(ESF, piel, [s * 0.132, 0, 0], [0.02, 0.04, 0.025], [0, 0, 0], cabeza);                             // orejas
  }
  const boca = malla(BOX, mat(0x6e3a32, 0.6), [0, -0.07, 0.128], [0.05, 0.01, 0.01], [0, 0, 0], cabeza, false);
  if (o.bigote) malla(BOX, pelo, [0, -0.045, 0.135], [0.08, 0.018, 0.015], [0, 0, 0], cabeza, false);
  if (o.barba) malla(ESF, pelo, [0, -0.09, 0.06], [0.12, 0.09, 0.1], [0, 0, 0], cabeza);
  if (o.peinado === 'largo') { malla(ESF, pelo, [0, 0.03, -0.02], [0.145, 0.165, 0.15], [0, 0, 0], cabeza); malla(CAP, pelo, [0, -0.12, -0.08], [0.11, 0.08, 0.06], [0, 0, 0], cabeza); }
  else if (o.peinado === 'coleta') { malla(ESF, pelo, [0, 0.04, -0.02], [0.142, 0.16, 0.148], [0, 0, 0], cabeza); malla(CAP, pelo, [0, -0.05, -0.17], [0.04, 0.05, 0.04], [0.5, 0, 0], cabeza); }
  else if (o.peinado !== 'calvo') malla(ESF, pelo, [0, 0.05, -0.02], [0.138, 0.14, 0.146], [0, 0, 0], cabeza);
  if (o.sombrero === 'gorra') { malla(ESF, somb, [0, 0.07, -0.005], [0.142, 0.1, 0.152], [0, 0, 0], cabeza); malla(CIL, somb, [0, 0.075, 0.15], [0.1, 0.012, 0.09], [0.15, 0, 0], cabeza); }
  else if (o.sombrero === 'boina') malla(CIL, somb, [0, 0.12, 0], [0.16, 0.045, 0.16], [-0.12, 0, 0.08], cabeza);
  else if (o.sombrero === 'paja') { malla(CIL, mat(0xd8c07a, 0.9), [0, 0.12, 0], [0.27, 0.015, 0.27], [0, 0, 0], cabeza); malla(CIL, mat(0xd8c07a, 0.9), [0, 0.18, 0], [0.12, 0.12, 0.12], [0, 0, 0], cabeza); malla(CIL, mat(0x7a3b2a, 0.8), [0, 0.13, 0], [0.122, 0.025, 0.122], [0, 0, 0], cabeza); }
  else if (o.sombrero === 'panuelo') malla(ESF, somb, [0, 0.06, -0.02], [0.148, 0.14, 0.152], [0, 0, 0], cabeza);
  raiz.scale.setScalar(escala);
  const P = { o, raiz, cuerpo, tronco, cuello, cabeza, piernas, brazos, movil, pantalla, boca, cargado, x: o.x, z: o.z, rot: o.rot || 0 };
  PERS[o.id] = P; return P;
}
// estado de un personaje en t según sus acciones: andar por un camino, mirar, gestos
function poseEn(P, t, alto, sinMira = false) {
  const acc = (SPEC.acciones || []).filter(a => a.quien === P.o.id);
  let x = P.o.x, z = P.o.z, rot = P.o.rot || 0, paso = 0, andando = 0;
  for (const a of acc) {
    if (!a.anda) continue;
    const pts = [[x, z], ...a.anda], segs = []; let L = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); L += d; }
    if (t <= a.t0) break;
    const k = clamp((t - a.t0) / (a.t1 - a.t0)), dist = L * (a.suave === false ? k : easeIO(k) * 0.15 + k * 0.85);
    let r = dist, i = 0; while (i < segs.length - 1 && r > segs[i]) { r -= segs[i]; i++; }
    const f = segs[i] ? clamp(r / segs[i]) : 1;
    x = lerp(pts[i][0], pts[i + 1][0], f); z = lerp(pts[i][1], pts[i + 1][1], f);
    if (t < a.t1) { rot = Math.atan2(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); paso = dist; andando = Math.min(sstep(a.t0, a.t0 + 0.3, t), 1 - sstep(a.t1 - 0.3, a.t1, t)); }
    else rot = Math.atan2(pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][1] - pts[pts.length - 2][1]);
  }
  if (!sinMira) for (const a of acc) if (a.mira !== undefined && t >= a.t0 - 0.4) {          // girarse hacia un punto o un personaje
    const obj = typeof a.mira === 'string' ? posBase(PERS[a.mira], a.t0) : a.mira;
    const r2 = Math.atan2(obj[0] - x, obj[1] - z); let d = r2 - rot; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    rot += d * sstep(a.t0 - 0.4, a.t0 + 0.2, t) * (a.t1 === undefined || t < a.t1 + 0.4 ? 1 : 1 - sstep(a.t1, a.t1 + 0.4, t));
  }
  return { x, z, y: alto(x, z), rot, paso, andando };
}
function posBase(P, t) { const p = poseEn(P, t, M.alto, true); return [p.x, p.z]; }
function cabezaMundo(P) { const v = new THREE.Vector3(); P.cabeza.getWorldPosition(v); return v; }

function animarPersona(P, t) {
  const p = poseEn(P, t, M.alto);
  P.raiz.position.set(p.x, p.y, p.z); P.raiz.rotation.y = p.rot;
  const fase = p.paso * 2.6, a = p.andando;
  P.piernas[0].cad.rotation.x = Math.sin(fase) * 0.55 * a; P.piernas[1].cad.rotation.x = -Math.sin(fase) * 0.55 * a;
  P.piernas[0].rod.rotation.x = Math.max(0, -Math.sin(fase)) * 0.7 * a; P.piernas[1].rod.rotation.x = Math.max(0, Math.sin(fase)) * 0.7 * a;
  P.cuerpo.position.y = Math.abs(Math.sin(fase)) * 0.035 * a;
  const resp = Math.sin(t * 2.1 + P.o.x) * 0.012;
  P.tronco.rotation.x = P.cargado + resp + 0.04 * a; P.cuello.rotation.x = -P.cargado * 0.7;
  // brazos: balanceo al andar, reposo y gestos
  let bI = { h: [-Math.sin(fase) * 0.45 * a, 0, -0.08], c: [-0.15 - 0.2 * a, 0, 0] }, bD = { h: [Math.sin(fase) * 0.45 * a, 0, 0.08], c: [-0.15 - 0.2 * a, 0, 0] };
  let cab = [0, 0, 0], movil = false, habla = 0;
  for (const g of (SPEC.acciones || []).filter(x => x.quien === P.o.id && x.gesto)) {
    const k = Math.min(sstep(g.t0, g.t0 + 0.35, t), 1 - sstep(g.t1 - 0.35, g.t1, t)); if (k <= 0) continue;
    const mix = (b, h, c) => { b.h = b.h.map((v, i) => lerp(v, h[i], k)); b.c = b.c.map((v, i) => lerp(v, c[i], k)); };
    if (g.gesto === 'señala') mix(bD, [-1.35, 0.15, 0.25 + Math.sin(t * 3) * 0.04], [-0.1, 0, 0]);
    else if (g.gesto === 'movil') { mix(bD, [-0.55, 0.2, 0.35], [-1.55, 0.45, 0]); cab = [0.35 * k, -0.15 * k, 0]; movil = true; }
    else if (g.gesto === 'enseña') { mix(bD, [-1.2, -0.25, 0.15], [-0.35, 0, 0]); movil = true; }
    else if (g.gesto === 'rasca') { mix(bD, [-2.4, 0.3, 0.5], [-2.1, 0, 0]); cab = [0.1 * k, 0, 0.12 * k]; }
    else if (g.gesto === 'brazos') { mix(bI, [-0.4, 0, -0.9 - Math.sin(t * 5) * 0.15], [-0.5, 0, 0]); mix(bD, [-0.4, 0, 0.9 + Math.sin(t * 5) * 0.15], [-0.5, 0, 0]); }
    else if (g.gesto === 'saluda') { mix(bD, [-2.6, 0, 0.3], [-0.4 + Math.sin(t * 10) * 0.35, 0, 0]); }
    else if (g.gesto === 'jarras') { mix(bI, [0.2, 0, -0.55], [-1.9, 0, 0]); mix(bD, [0.2, 0, 0.55], [-1.9, 0, 0]); }
    else if (g.gesto === 'asiente') cab = [Math.sin(t * 9) * 0.18 * k, 0, 0];
    else if (g.gesto === 'niega') cab = [0, Math.sin(t * 9) * 0.3 * k, 0];
    else if (g.gesto === 'mira-arriba') cab = [-0.45 * k, 0, 0];
  }
  for (const b of SPEC.bocadillos || []) if (b.quien === P.o.id && t > b.t0 && t < b.t1) habla = 1;
  for (const [b, v] of [[P.brazos[0], bI], [P.brazos[1], bD]]) { b.hom.rotation.set(...v.h); b.codo.rotation.set(...v.c); }
  P.cabeza.rotation.set(cab[0], cab[1], cab[2]);
  P.movil.visible = P.pantalla.visible = movil;
  P.boca.scale.y = 0.01 * (habla ? 1 + Math.abs(Math.sin(t * 17)) * 2.6 : 1);
}

// ---------------------------------------------------------------- cámara
function punto(v, t) {                  // [x,y,z] | "@id" (cabeza) | {de:"id", off:[dx,dy,dz]} (relativo a su mirada)
  if (Array.isArray(v)) return new THREE.Vector3(...v);
  if (typeof v === 'string') { const P = PERS[v.slice(1)]; const p = poseEn(P, t, M.alto); return new THREE.Vector3(p.x, p.y + 1.55 * (P.o.altura || 1), p.z); }
  const P = PERS[v.de], p = poseEn(P, t, M.alto), [dx, dy, dz] = v.off || [0, 0, 0], c = Math.cos(p.rot), s = Math.sin(p.rot);
  return new THREE.Vector3(p.x + dx * c + dz * s, p.y + dy, p.z - dx * s + dz * c);
}
function camara(t) {
  const pl = SPEC.planos; let i = pl.findIndex(p => t < p.t1); if (i < 0) i = pl.length - 1; const p = pl[i];
  const k = (p.ease === 'lineal' ? (x) => x : easeIO)(clamp((t - p.t0) / (p.t1 - p.t0)));
  const pos = punto(p.desde, t).lerp(punto(p.hasta || p.desde, t), k), obj = punto(p.mira, t).lerp(punto(p.miraHasta || p.mira, t), k);
  if (p.temblor) { pos.x += Math.sin(t * 1.7) * p.temblor; pos.y += Math.sin(t * 2.3) * p.temblor * 0.6; }
  camera.position.copy(pos); camera.fov = lerp(p.fov || 36, p.fovHasta || p.fov || 36, k); camera.updateProjectionMatrix(); camera.lookAt(obj);
  // la sombra sigue a lo que se mira
  M.sol.target.position.copy(obj); M.sol.position.copy(obj).add(new THREE.Vector3(...HORAS[SPEC.mundo.hora || 'manana'].sol).normalize().multiplyScalar(160));
  return i;
}

// ---------------------------------------------------------------- 2D encima: bocadillos, rótulos, móvil, cierre
function caja(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function lineas(g, texto, ancho) { const out = []; let l = ''; for (const w of texto.split(' ')) { const p = l ? l + ' ' + w : w; if (g.measureText(p).width > ancho && l) { out.push(l); l = w; } else l = p; } if (l) out.push(l); return out; }
function bocadillo(g, b, t) {
  const P = PERS[b.quien]; const v = cabezaMundo(P); v.y += 0.32 * (P.o.altura || 1); const q = v.clone().project(camera);
  if (q.z > 1) return;
  let x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * H; const k = backOut((t - b.t0) / 0.25, 1.5), sal = 1 - sstep(b.t1 - 0.2, b.t1, t);
  g.save(); g.font = `600 50px ${FUENTE}`; const ls = lineas(g, b.texto, 620), w = Math.max(...ls.map(l => g.measureText(l).width)) + 64, h = ls.length * 58 + 70;
  const bx = clamp(x - w / 2 + (b.dx || 0), 40, W - 40 - w), by = clamp(y - h - 70 + (b.dy || 0), 220, H - 520);
  g.globalAlpha = sal; g.translate(bx + w / 2, by + h); g.scale(clamp(k, 0, 1.2), clamp(k, 0, 1.2)); g.translate(-(bx + w / 2), -(by + h));
  g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
  g.fillStyle = b.pensando ? 'rgba(255,255,255,.92)' : '#fffdf7'; caja(g, bx, by, w, h, 34); g.fill();
  g.shadowColor = 'transparent';
  const tx = clamp(x, bx + 40, bx + w - 40); g.beginPath(); g.moveTo(tx - 22, by + h - 2); g.lineTo(tx + 22, by + h - 2); g.lineTo(clamp(x, 60, W - 60), Math.min(y - 12, by + h + 60)); g.closePath(); g.fill();
  g.fillStyle = P.o.colorNombre || '#2f6b3a'; g.font = `700 34px ${FUENTE}`; g.textBaseline = 'top'; g.fillText((P.o.nombre || P.o.id).toUpperCase(), bx + 32, by + 18);
  g.fillStyle = '#1d2420'; g.font = `600 50px ${FUENTE}`; ls.forEach((l, i) => g.fillText(l, bx + 32, by + 52 + i * 58));
  g.restore();
}
function rotulo(g, t) {
  for (const r of SPEC.rotulos || []) {
    if (t < r.t0 || t > r.t1) continue;
    const k = backOut((t - r.t0) / 0.25, 1.4), sal = 1 - sstep(r.t1 - 0.25, r.t1, t);
    g.save(); g.globalAlpha = sal; g.font = `700 ${r.tam || 78}px ${FUENTE}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ls = lineas(g, r.texto, 940), y0 = r.y || 1520;
    g.translate(W / 2, y0); g.scale(lerp(0.85, 1, clamp(k)), lerp(0.85, 1, clamp(k)));
    ls.forEach((l, i) => { const y = (i - (ls.length - 1) / 2) * (r.tam || 78) * 1.1; g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = 'rgba(12,18,15,.82)'; g.strokeText(l, 0, y); g.fillStyle = r.color || '#fff'; g.fillText(l, 0, y); });
    g.restore();
  }
}
function movilApp(g, m, t) {          // el móvil con el simulador de riego, en grande, entrando desde abajo
  const k = easeIO((t - m.t0) / 0.5), sal = 1 - easeIO((t - (m.t1 - 0.45)) / 0.45), e = Math.min(k, sal); if (e <= 0) return;
  const w = 600, h = 1100, x = (W - w) / 2, y = lerp(H + 40, 330, e);
  g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 50; g.fillStyle = '#121519'; caja(g, x, y, w, h, 70); g.fill(); g.shadowColor = 'transparent';
  const sx = x + 22, sy = y + 22, sw = w - 44, sh = h - 44; g.save(); caja(g, sx, sy, sw, sh, 52); g.clip();
  g.fillStyle = '#f4f1e8'; g.fillRect(sx, sy, sw, sh);
  g.fillStyle = '#1f4d2b'; g.fillRect(sx, sy, sw, 150); g.fillStyle = '#fbf5e8'; g.font = `700 46px ${FUENTE}`; g.textBaseline = 'middle'; g.fillText('Simulador de riego', sx + 36, sy + 95);
  g.font = `600 28px ${FUENTE}`; g.fillStyle = '#cfe3d3'; g.fillText(m.sub || 'Lonjas CyL · gratis', sx + 36, sy + 132);
  let yy = sy + 190;
  for (const [i, c] of (m.tarjetas || []).entries()) {
    const ent = easeIO((t - m.t0 - 0.5 - i * 0.45) / 0.35); if (ent <= 0) continue;
    g.globalAlpha = ent; g.fillStyle = '#ffffff'; caja(g, sx + 24, yy + (1 - ent) * 40, sw - 48, c.alto || 170, 22); g.fill();
    g.fillStyle = c.color || '#2f6b3a'; g.fillRect(sx + 24, yy + (1 - ent) * 40, 10, c.alto || 170);
    g.fillStyle = '#5b6a60'; g.font = `600 30px ${FUENTE}`; g.textBaseline = 'top'; g.fillText(c.titulo.toUpperCase(), sx + 56, yy + 22 + (1 - ent) * 40);
    g.fillStyle = '#1d2420'; g.font = `700 ${c.tam || 44}px ${FUENTE}`; lineas(g, c.texto, sw - 120).forEach((l, j) => g.fillText(l, sx + 56, yy + 64 + j * ((c.tam || 44) + 6) + (1 - ent) * 40));
    g.globalAlpha = 1; yy += (c.alto || 170) + 22;
  }
  if (m.nota) { g.fillStyle = '#7a857d'; g.font = `600 26px ${FUENTE}`; g.textBaseline = 'bottom'; g.fillText(m.nota, sx + 36, sy + sh - 30); }
  g.restore(); g.restore();
}
function cierre(g, t) {
  const c = SPEC.cierre; if (!c || t < c.t0) return;
  const k = easeIO((t - c.t0) / 0.6);
  g.save(); g.fillStyle = `rgba(20,46,31,${0.82 * k})`; g.fillRect(0, 0, W, H);
  g.globalAlpha = k; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fbf5e8';
  g.font = `700 104px ${FUENTE}`; lineas(g, c.titulo, 900).forEach((l, i, a) => g.fillText(l, W / 2, 760 + (i - (a.length - 1) / 2) * 112));
  g.font = `600 52px ${FUENTE}`; g.fillStyle = '#cfe3d3'; lineas(g, c.texto, 880).forEach((l, i) => g.fillText(l, W / 2, 960 + i * 62));
  const kb = backOut((t - c.t0 - 0.5) / 0.4, 1.3); g.translate(W / 2, 1200); g.scale(clamp(kb), clamp(kb));
  g.font = `700 50px ${FUENTE}`; const tw = g.measureText(c.boton).width; g.fillStyle = '#f2c14e'; caja(g, -tw / 2 - 46, -52, tw + 92, 104, 52); g.fill();
  g.fillStyle = '#1f2a22'; g.fillText(c.boton, 0, 2); g.restore();
}
function marca(g) {
  g.save(); g.font = `600 34px ${FUENTE}`; const txt = SPEC.marca || 'LONJAS CyL · SIMULADOR DE RIEGO', tw = g.measureText(txt).width;
  g.fillStyle = 'rgba(20,40,32,.72)'; caja(g, W / 2 - tw / 2 - 24, 96, tw + 48, 54, 27); g.fill(); g.fillStyle = '#f4efe2'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, 124);
  if (SPEC.ficcion) { g.font = `600 28px ${FUENTE}`; g.fillStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.4)'; g.strokeText('Historia inventada', W / 2, 180); g.fillText('Historia inventada', W / 2, 180); }
  g.restore();
}

// ---------------------------------------------------------------- montaje y cuadros
function dibujar(t) {
  for (const f of ANIM) f(t);
  for (const id in PERS) animarPersona(PERS[id], t);
  camara(t);
  gl.render(scene, camera);
  g2.clearRect(0, 0, W, H); g2.drawImage(gl.domElement, 0, 0);
  if (!SPEC.cierre || t < SPEC.cierre.t0 + 0.6) {
    for (const b of SPEC.bocadillos || []) if (t > b.t0 && t < b.t1) bocadillo(g2, b, t);
    rotulo(g2, t);
    for (const m of SPEC.moviles || []) if (t > m.t0 && t < m.t1) movilApp(g2, m, t);
  }
  marca(g2); cierre(g2, t);
}
window.montar = (spec) => {
  SPEC = spec; M = montarMundo(spec.mundo);
  for (const p of spec.personajes || []) persona(p);
  DUR = spec.duracion || Math.max(...spec.planos.map(p => p.t1));
  return DUR;
};
window.seek = (t) => dibujar(t);
window.__depuraNo = () => { const out = []; scene.updateMatrixWorld(true); scene.traverse(o => { if (!o.isMesh) return; const b = new THREE.Box3().setFromObject(o), s = new THREE.Vector3(); b.getSize(s); const c = new THREE.Vector3(); b.getCenter(c); if (Math.max(s.x, s.y, s.z) > 0.9 && Math.max(s.x, s.y, s.z) < 40 && Math.abs(c.x - 2) < 4 && Math.abs(c.z + 26) < 4) out.push([o.geometry.type, s.toArray().map(v => +v.toFixed(2)), c.toArray().map(v => +v.toFixed(1)), o.material.color?.getHexString()]); }); return out; };
window.cuadro = (t) => { dibujar(t); return lienzo.toDataURL('image/jpeg', 0.9); };
(async () => {
  await document.fonts.ready;
  try { await document.fonts.load(`700 40px "Barlow Condensed"`); await document.fonts.load(`600 40px "Barlow Condensed"`); } catch (e) { /* sin fuente propia */ }
  window.listo = true;
  if (window.SPEC_INICIAL) { window.montar(window.SPEC_INICIAL); dibujar(0); }
})();
