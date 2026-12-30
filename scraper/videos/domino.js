// «Reacción en cadena» (skill chain-reaction): un riego bien calculado tira la primera ficha de 2 cm y la cadena
// crece ×1,5 por ficha hasta una de 13 m en el campo, junto a la nave y el tractor. Física: cada ficha gira sobre su
// arista inferior de delante (barra rígida, θ'' = 3g/(2h)·sen θ) y solo empieza a caer cuando la anterior la toca.
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, sstep, easeOut, easeIO, mulberry32, v3, gradTex, etiqueta, enPantalla, datos } from './base.js';

const G = 9.81, N = 17, H0 = 0.02, K = 1.5;
scene.background = gradTex([[0, '#7fb2dc'], [0.45, '#b8d6ea'], [0.62, '#e8e1cf'], [1, '#e8e1cf']]);
scene.fog = new THREE.Fog('#dfe3dc', 40, 140);
camera.near = 0.004; camera.far = 300; camera.fov = 36; camera.updateProjectionMatrix();
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8a7a5a, 1.2));
const sol = new THREE.DirectionalLight(0xfff1dc, 2.4); sol.position.set(-30, 45, 20); sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096); Object.assign(sol.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 });
sol.shadow.bias = -0.0002; sol.shadow.normalBias = 0.02; sol.target.position.set(0, 0, -15); scene.add(sol, sol.target);
gl.shadowMap.type = THREE.PCFSoftShadowMap;

// suelo: tierra apisonada para las fichas, maíz y rastrojo alrededor
const ruido = (c, base, n, seed, col) => { const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, c.width, c.height); const r = mulberry32(seed);
  for (let i = 0; i < n; i++) { g.fillStyle = col; g.globalAlpha = 0.08 + r() * 0.2; g.fillRect(r() * c.width, r() * c.height, 1 + r() * 2, 1 + r() * 2); } g.globalAlpha = 1; };
const cv = document.createElement('canvas'); cv.width = cv.height = 512; ruido(cv, '#b99a6e', 9000, 3, '#6d5236');
const tierraTex = new THREE.CanvasTexture(cv); tierraTex.wrapS = tierraTex.wrapT = THREE.RepeatWrapping; tierraTex.repeat.set(60, 60); tierraTex.colorSpace = THREE.SRGBColorSpace;
const suelo = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: tierraTex, roughness: 1 }));
suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; scene.add(suelo);
const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 256; ruido(cv2, '#8fa456', 4000, 5, '#4f6a2a');
const campoTex = new THREE.CanvasTexture(cv2); campoTex.wrapS = campoTex.wrapT = THREE.RepeatWrapping; campoTex.repeat.set(30, 30); campoTex.colorSpace = THREE.SRGBColorSpace;
for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(150, 300), new THREE.MeshStandardMaterial({ map: campoTex, roughness: 1 }));
  c.rotation.x = -Math.PI / 2; c.position.set(sx * 82, 0.002, -60); c.receiveShadow = true; scene.add(c); }

// fichas
const mats = [new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.55 }), new THREE.MeshStandardMaterial({ color: 0x1f4d2b, roughness: 0.5 })];
const pip = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.4 });
const fichas = [];
let z = 0;
for (let i = 0; i < N; i++) {
  const h = H0 * Math.pow(K, i), w = 0.5 * h, d = 0.2 * h;
  const piv = new THREE.Group(); piv.position.set(0, 0, z - d); scene.add(piv);          // arista de abajo, lado de caída (−z)
  const cuerpo = new THREE.Group(); cuerpo.position.set(0, 0, d / 2); piv.add(cuerpo);
  const geo = new THREE.BoxGeometry(w, h, d, 1, 1, 1); geo.translate(0, h / 2, 0);
  const m = new THREE.Mesh(geo, i === N - 1 ? mats[1] : mats[0]); m.castShadow = m.receiveShadow = true; cuerpo.add(m);
  const raya = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.02, d * 1.02), pip); raya.position.y = h / 2; cuerpo.add(raya);
  for (const [px, py] of [[0, 0.25], [-0.2, 0.75], [0.2, 0.75]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.07, w * 0.07, d * 1.03, 20), i === N - 1 ? mats[0] : pip);
    p.rotation.x = Math.PI / 2; p.position.set(px * w, py * h, 0); cuerpo.add(p); }
  const hueco = 0.55 * h;                                    // distancia hasta la siguiente ficha
  fichas.push({ i, h, w, d, piv, zFrente: z, zAtras: z - d, hueco });
  z = z - d - hueco;
}
// alcance: la ficha i toca a la i+1 cuando su arista de arriba avanza «hueco»: h·sen θ = hueco (+ grosor por el giro)
for (const f of fichas) f.thC = Math.asin(clamp(f.hueco / f.h, 0, 1));
// integración de θ(t) desde una inclinación y velocidad iniciales (sin motor de física: tabla precalculada)
function curva(h, th0, w0, Tmax) { const dt = 1 / 2000, out = []; let th = th0, w = w0;
  for (let t = 0; t <= Tmax; t += dt) { out.push(th); if (th < Math.PI / 2) { w += 1.5 * G / h * Math.sin(th) * dt; th = Math.min(Math.PI / 2, th + w * dt); } else { th = Math.PI / 2; w = 0; } }
  return { at: (s) => (s <= 0 ? 0 : out[Math.min(out.length - 1, Math.floor(s * 2000))]), tTo: (a) => { const k = out.findIndex((x) => x >= a); return k < 0 ? Infinity : k / 2000; }, wAt: () => 0 }; }
// plano 1: la cadena empieza de verdad. El dedo empuja la 1ª a 0,72 s.
const T_TOQUE = 0.72;
let tIni = T_TOQUE;
for (const f of fichas) {
  f.cv = curva(f.h, f.i === 0 ? 0.12 : 0.18, f.i === 0 ? 3 : 1.2 * Math.sqrt(G / f.h), 12);
  f.t0 = tIni; tIni = f.t0 + f.cv.tTo(f.thC);
}
// plano 2: el final, ya golpeando. Se ve desde el corte: la 16ª apoyada y la gigante empezando a caer.
const gig = fichas[N - 1], pen = fichas[N - 2];
const T_CORTE = 1.2;
const finGig = curva(gig.h, 0.06, 0.12, 6);
const T_SUELO = T_CORTE + finGig.tTo(Math.PI / 2 - 0.0005);

// escenario del final: nave, silo y tractor a su lado (la mitad de alto o menos)
const zG = gig.zAtras;
function caja(w, h, d, col, x, z, rotY = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 })); m.position.set(x, h / 2, z); m.rotation.y = rotY; m.castShadow = m.receiveShadow = true; scene.add(m); return m; }
caja(12, 4.6, 9, 0xb9573e, 16, zG - 4, 0.15);
const tejado = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 9.4, 3, 1), new THREE.MeshStandardMaterial({ color: 0x6f6f6f, roughness: 0.8 }));
tejado.rotation.set(0, 0.15, Math.PI / 2); tejado.rotation.order = 'YXZ'; tejado.scale.set(0.35, 1, 0.95); tejado.position.set(16, 5.6, zG - 4); tejado.castShadow = true; scene.add(tejado);
const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 6.2, 40), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.3 }));
silo.position.set(8.5, 3.1, zG - 10); silo.castShadow = true; scene.add(silo);
const tapa = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 40), silo.material); tapa.position.set(8.5, 6.75, zG - 10); scene.add(tapa);
const tractor = new THREE.Group(); tractor.position.set(-7.5, 0, zG + 4); tractor.rotation.y = 0.7; scene.add(tractor);
{ const verde = new THREE.MeshStandardMaterial({ color: 0x2f7d3a, roughness: 0.6 }), negro = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 3.4), verde); b.position.y = 1.4; tractor.add(b);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), new THREE.MeshStandardMaterial({ color: 0xbfd9e0, roughness: 0.2, transparent: true, opacity: 0.6 })); cab.position.set(0, 2.6, -0.6); tractor.add(cab);
  for (const [x, zz, r] of [[0.95, -1.0, 0.85], [-0.95, -1.0, 0.85], [0.9, 1.2, 0.5], [-0.9, 1.2, 0.5]]) { const rd = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.45, 28), negro); rd.rotation.z = Math.PI / 2; rd.position.set(x, r, zz); tractor.add(rd); }
  tractor.traverse((m) => { if (m.isMesh) m.castShadow = true; }); }
// filas de maíz en los lados del camino (siluetas de papel verde, baratas)
{ const r = mulberry32(9), mm = new THREE.MeshStandardMaterial({ color: 0x5f8a33, roughness: 0.9, side: THREE.DoubleSide });
  for (let k = 0; k < 260; k++) { const sx = r() > 0.5 ? 1 : -1, x = sx * (5 + r() * 30), zz = zG + 18 - r() * 60, hh = 1.8 + r() * 0.6;
    if ((x > 9 && x < 23 && zz < zG + 2 && zz > zG - 12) || zz > zG + 1) continue;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, hh), mm); p.position.set(x, hh / 2, zz); p.rotation.y = r() * 3; p.castShadow = true; scene.add(p); } }

// polvo al caer la gigante
const polvoTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(210,190,160,.85)'); gr.addColorStop(1, 'rgba(210,190,160,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const polvo = []; { const r = mulberry32(31); for (let k = 0; k < 40; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: polvoTex, transparent: true, depthWrite: false })); scene.add(s);
  polvo.push({ s, x: (r() - 0.5) * gig.w * 1.4, z: zG - r() * gig.h, vx: (r() - 0.5) * 6, vy: 1 + r() * 2.5, sz: 2 + r() * 3 }); } }

// el dedo (plastilina) que empuja la primera ficha
const dedo = new THREE.Group(); scene.add(dedo);
{ const piel = new THREE.MeshStandardMaterial({ color: 0xe0b394, roughness: 0.45 });
  const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.05, 8, 24), piel); c.rotation.x = -1.1; dedo.add(c);
  const u = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 20, 14), new THREE.MeshStandardMaterial({ color: 0xf2cdb8, roughness: 0.25 })); u.scale.set(1, 0.6, 1); u.position.set(0, 0.022, 0.012); dedo.add(u);
  dedo.traverse((m) => { if (m.isMesh) m.castShadow = true; }); }

function seek(t) {
  const corte = t >= T_CORTE;
  for (const f of fichas) {
    let th = 0;
    if (!corte) th = t >= f.t0 ? f.cv.at(t - f.t0) : 0;
    else if (f === gig) th = finGig.at(t - T_CORTE);
    else if (f === pen) th = Math.min(Math.PI / 2 - 0.2, f.thC + 0.0 + (finGig.at(t - T_CORTE)) * 0.9);   // apoyada en la gigante, cae con ella
    else th = f.i < N - 2 ? Math.PI / 2 - 0.25 + 0.0 : 0;                                                     // las de atrás ya están en el suelo, sobre la siguiente
    f.piv.rotation.x = -th;
  }
  // el dedo baja, empuja y se va
  const f0 = fichas[0];
  const baja = easeIO((t - 0.35) / 0.37), sube = easeIO((t - 0.85) / 0.3);
  dedo.visible = !corte;
  dedo.position.set(0.004, lerp(0.07, f0.h * 0.82, baja) + 0.06 * sube, f0.zFrente + lerp(0.05, 0.009, baja) + 0.03 * sube);
  // polvo
  for (const p of polvo) { const s = t - T_SUELO; p.s.visible = corte && s > 0; if (!p.s.visible) continue;
    p.s.position.set(p.x + p.vx * s * 0.5, 0.4 + p.vy * s - 0.6 * s * s, p.z); p.s.scale.setScalar(p.sz * (0.6 + s)); p.s.material.opacity = clamp(1 - s / 1.6) * 0.8; }
  // cámara
  if (!corte) { const k = t / T_CORTE; camera.position.set(lerp(0.075, 0.07, k), lerp(0.045, 0.05, k), lerp(0.11, 0.1, k)); camera.lookAt(-0.005, lerp(0.02, 0.03, k), -0.08); }
  else { const k = easeIO((t - T_CORTE) / (6 - T_CORTE)); const temb = t > T_SUELO ? Math.exp(-(t - T_SUELO) * 8) * 0.25 * Math.sin(t * 70) : 0;
    camera.position.set(lerp(26, 27.5, k), 1.6 + temb, zG + lerp(30, 31.5, k)); camera.lookAt(3, lerp(7.5, 5.5, k), zG - 4); }
}

function dibujar2d(g, t) {
  const corte = t >= T_CORTE;
  const tag = (f, texto, sub, dy = 0) => { const p = v3(0, f.h * 1.05, f.zFrente - f.d / 2); const [x, y, zz] = enPantalla(p); if (zz > 1 || x < 0 || x > W) return;
    etiqueta(g, clamp(x, 180, W - 180), clamp(y - 40 + dy, 300, 1280), texto, { tam: 38 }); if (sub) etiqueta(g, clamp(x, 180, W - 180), clamp(y + 18 + dy, 350, 1340), sub, { tam: 30, peso: 600, fondo: 'rgba(31,77,43,.9)', color: '#fff' }); };
  const D = datos(), T = D ? D.tags : ['1 riego bien calculado', '−10.000 m³ de agua', '−50 h de bomba', '−819 l de gasóleo'];
  if (!corte) { etiqueta(g, 300, 1200, '#1 · 2 cm', { tam: 40 }); etiqueta(g, 300, 1262, T[0], { tam: 32, peso: 600, fondo: 'rgba(31,77,43,.9)', color: '#fff' });
    tag(fichas[6], '#7 · 23 cm', T[1]); tag(fichas[11], '#12 · 1,7 m', T[2]); }
  else { tag(pen, '#16 · 8,8 m', T[3]); etiqueta(g, W / 2, 330, '#17 · 13 m', { tam: 46 }); etiqueta(g, W / 2, 395, '2 cm × 1,5¹⁶ ≈ 13 m', { tam: 30, peso: 600, fondo: 'rgba(0,0,0,.55)', color: '#fff' }); }
}

const ROT = [[0, 'UN RIEGO'], [0.5, 'BIEN CALCULADO'], [T_CORTE, 'ACABA EN'], [1.7, '≈1.264 €'], [3.0, 'EN TU BOLSILLO']];
registrar({ seek, dibujar2d, rotulos: () => (datos() ? datos().rotulos : ROT),
  nota: () => (datos() ? datos().nota : 'Ejemplo orientativo: 40 ha de maíz con pivot y un riego de 25 mm menos') });
await listo();
