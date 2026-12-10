// «Corte» (skill cross-section): un campo de maíz con su pozo, un tajo lo abre y se ve lo de dentro:
// la capa de raíces, el agua del riego que baja y lo que sobra, que pasa de largo hacia el acuífero.
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, sstep, easeOut, easeIO, backOut, mulberry32, v3, gradTex, etiqueta, enPantalla } from './base.js';

scene.background = gradTex([[0, '#8dbbe0'], [0.5, '#cfe2ee'], [1, '#efe6d2']]);
gl.shadowMap.type = THREE.PCFSoftShadowMap;
scene.add(new THREE.HemisphereLight(0xe6f1ff, 0x7a6248, 1.15));
const sol = new THREE.DirectionalLight(0xfff0dc, 2.3); sol.position.set(-8, 14, 10); sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 50 }); sol.shadow.bias = -0.0005; scene.add(sol);

const X0 = -5.5, X1 = 5.5, ZB = -7, ZDELANTE = 4.5, ZCORTE = 1.0;
function ruidoTex(base, mota, n, seed, rep) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  const r = mulberry32(seed); for (let i = 0; i < n; i++) { g.fillStyle = mota; g.globalAlpha = 0.15 + r() * 0.35; const s = 1 + r() * 4; g.beginPath(); g.ellipse(r() * 256, r() * 256, s, s * 0.7, r() * 3, 0, 6.3); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.colorSpace = THREE.SRGBColorSpace; return t; }
// capas: [techo, suelo, color, mota, nombre]
const CAPAS = [[0, -1.3, '#5b3b26', '#2e1d12', 'suelo'], [-1.3, -3.1, '#b27f4a', '#7a5230', 'subsuelo'], [-3.1, -5.4, '#8c949a', '#4f5960', 'gravas'], [-5.4, -6.6, '#77695c', '#4a4038', 'arcilla']];
const capas = CAPAS.map(([y0, y1, col, mota], i) => {
  const geo = new THREE.BoxGeometry(X1 - X0, y0 - y1, 1); geo.translate(0, (y0 + y1) / 2, -0.5);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ruidoTex(col, mota, 700, 11 + i, [3, 1]), roughness: 0.95 }));
  m.receiveShadow = true; scene.add(m); return m;
});
// agua en las gravas (acuífero): un brillo azul que ondula dentro del corte
const aguaAcu = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 1.6), new THREE.MeshBasicMaterial({ color: 0x3f8fd8, transparent: true, opacity: 0.45 }));
aguaAcu.position.set(0, -4.6, ZCORTE + 0.004); scene.add(aguaAcu);
// el campo: superficie verde y maíz
const sup = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ map: ruidoTex('#7a5a3a', '#4c331f', 900, 4, [8, 6]), roughness: 1 }));
sup.rotation.x = -Math.PI / 2; sup.position.set(0, -0.001, -6); sup.receiveShadow = true; scene.add(sup);
const verde = new THREE.MeshStandardMaterial({ color: 0x5f9a3a, roughness: 0.75, side: THREE.DoubleSide }), tallo = new THREE.MeshStandardMaterial({ color: 0x7aa84a, roughness: 0.7 });
const mazorca = new THREE.MeshStandardMaterial({ color: 0xe2c060, roughness: 0.6 });
const maices = [];
{ const r = mulberry32(21), hoja = new THREE.PlaneGeometry(0.16, 0.9); hoja.translate(0, 0.45, 0);
  for (let fx = -5; fx <= 5; fx += 0.85) for (let fz = 4; fz >= -9; fz -= 0.9) {
    const g = new THREE.Group(); const x = fx + (r() - 0.5) * 0.2, z = fz + (r() - 0.5) * 0.2, h = 1.7 + r() * 0.4; g.position.set(x, 0, z);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, h, 8), tallo); c.position.y = h / 2; g.add(c);
    for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(hoja, verde); l.position.y = 0.4 + k * 0.32; l.rotation.set(0.9 + r() * 0.3, k * 2.1 + r(), 0); g.add(l); }
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.18, 6, 10), mazorca); m.position.set(0.07, h * 0.55, 0); m.rotation.z = -0.4; g.add(m);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(g); maices.push({ g, z, ph: r() * 6.28 }); } }
// caseta del pozo y la tubería que baja hasta el acuífero (tubo de verdad, detrás del corte)
const XP = 1.5, ZP = ZCORTE;
const caseta = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.8 })); caseta.position.set(XP, 0.55, ZP - 0.2); caseta.castShadow = true; scene.add(caseta);
const techo = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.5, 4), new THREE.MeshStandardMaterial({ color: 0xa3442e, roughness: 0.8 })); techo.position.set(XP, 1.35, ZP - 0.2); techo.rotation.y = Math.PI / 4; scene.add(techo);
const tubo = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 5.2, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
tubo.position.set(XP, -2.6, ZP); scene.add(tubo);
const flujoTex = (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d'); for (let y = 0; y < 128; y++) { const k = 0.5 + 0.5 * Math.sin(y / 128 * Math.PI * 6); g.fillStyle = `rgb(${40 + 60 * k},${120 + 80 * k},${210 + 40 * k})`; g.fillRect(0, y, 16, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const agua = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5.1, 24), new THREE.MeshBasicMaterial({ map: flujoTex })); agua.position.set(XP, -2.6, ZP); scene.add(agua);
// aspersor que riega (gotas en parábola, deterministas)
const XA = -0.9, ZA = 0.4;
const elevador = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 10), new THREE.MeshStandardMaterial({ color: 0x8a8f93, metalness: 0.4, roughness: 0.4 })); elevador.position.set(XA, 1.2, ZA); scene.add(elevador);
const gotaGeo = new THREE.SphereGeometry(0.035, 8, 6), gotaMat = new THREE.MeshStandardMaterial({ color: 0x5aa9ef, roughness: 0.2, emissive: 0x1d5a99, emissiveIntensity: 0.4 });
const gotas = []; { const r = mulberry32(55); for (let k = 0; k < 140; k++) { const m = new THREE.Mesh(gotaGeo, gotaMat); scene.add(m);
  const a = r() * Math.PI * 2, v = 2.2 + r() * 1.6; gotas.push({ m, vx: Math.cos(a) * v * 0.8, vz: Math.sin(a) * v * 0.8 * 0.6, vy: 2.0 + r() * 1.2, off: r() }); } }
// raíces en la cara del corte (crema), solo hasta el fondo de la capa de suelo
const raizMat = new THREE.MeshStandardMaterial({ color: 0xeadfc4, roughness: 0.6 });
const raices = new THREE.Group(); raices.visible = false; scene.add(raices);
{ const r = mulberry32(8); for (let fx = -5; fx <= 5; fx += 0.85) for (let k = 0; k < 5; k++) {
  const pts = [v3(fx, 0, ZCORTE + 0.01)]; let x = fx, y = 0; const dir = (r() - 0.5) * 0.9;
  for (let s = 0; s < 6; s++) { x += dir * 0.18 + (r() - 0.5) * 0.12; y -= 0.2 + r() * 0.03; pts.push(v3(x, Math.max(y, -1.25), ZCORTE + 0.01)); }
  raices.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.018 - k * 0.002, 6), raizMat)); } }
// frente de mojado (agua del riego que baja por el corte) y lo que sobra, que se escapa por debajo de las raíces
const frente = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 1), new THREE.MeshBasicMaterial({ color: 0x3c8fe0, transparent: true, opacity: 0.42, depthWrite: false }));
frente.geometry.translate(0, -0.5, 0); frente.position.set(0, 0, ZCORTE + 0.006); frente.visible = false; scene.add(frente);
const perdida = []; { const r = mulberry32(77); for (let k = 0; k < 46; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3c8fe0, transparent: true, opacity: 0.9 }));
  m.visible = false; scene.add(m); perdida.push({ m, x: X0 + 0.4 + r() * (X1 - X0 - 0.8), t0: 3.3 + r() * 1.6, v: 1.4 + r() * 0.8 }); } }
// línea de corte brillante
const linea = new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0xffe066 })); linea.position.set(0, 0.03, ZCORTE); scene.add(linea);
const lineaGlow = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.35 })); lineaGlow.position.copy(linea.position); scene.add(lineaGlow);

const T_CORTE = 1.2;
function seek(t) {
  const corte = t >= T_CORTE;
  const zF = corte ? ZCORTE : ZDELANTE;
  for (const m of capas) { m.scale.z = zF - ZB; m.position.z = zF; }
  sup.scale.y = (zF + 21) / 30; sup.position.z = (zF - 21) / 2;
  aguaAcu.visible = corte; aguaAcu.material.opacity = 0.38 + 0.08 * Math.sin(t * 3);
  for (const c of maices) { c.g.visible = !corte || c.z < ZCORTE - 0.15; c.g.rotation.z = 0.04 * Math.sin(t * 1.7 + c.ph); }
  raices.visible = corte;
  // línea de corte: se dibuja de izquierda a derecha antes del corte
  const k = easeIO((t - 0.45) / 0.6); linea.visible = lineaGlow.visible = !corte && k > 0;
  const largo = (X1 - X0) * Math.max(0.001, k); linea.scale.x = lineaGlow.scale.x = largo; linea.position.x = lineaGlow.position.x = X0 + largo / 2;
  lineaGlow.material.opacity = 0.3 + 0.2 * Math.sin(t * 20);
  // agua por el tubo, hacia arriba
  flujoTex.offset.y = -t * 1.6; agua.visible = tubo.visible = corte;
  // aspersor: gotas en parábola que caen sobre el campo (ciclo de 1,1 s)
  for (const d of gotas) { const s = ((t / 1.1 + d.off) % 1) * 1.1; const y = 2.4 + d.vy * s - 4.9 * s * s; d.m.visible = y > 0.02 && (!corte || ZA + d.vz * s < ZCORTE);
    d.m.position.set(XA + d.vx * s, Math.max(0.02, y), ZA + d.vz * s); }
  // frente de mojado: llena la zona de raíces (1,9–3,1 s) y luego se pasa de largo (riego de más)
  const prof = corte ? lerp(0, 1.25, easeOut((t - 1.9) / 1.2)) + lerp(0, 1.4, easeIO((t - 3.2) / 1.6)) : 0;
  frente.visible = prof > 0.01; frente.scale.y = Math.max(0.001, prof);
  frente.material.color.set(prof > 1.3 ? 0x5a9ae6 : 0x3c8fe0);
  for (const p of perdida) { const s = t - p.t0; p.m.visible = corte && s > 0; if (!p.m.visible) continue;
    const y = -1.3 - p.v * s * s * 0.8 - s * 0.6; p.m.position.set(p.x + 0.05 * Math.sin(s * 6 + p.x), Math.max(y, -4.0), ZCORTE + 0.03); p.m.material.opacity = y < -3.9 ? 0.3 : 0.9; }
  // cámara: vista normal y, tras el corte, de frente al tajo
  if (!corte) { const u = t / T_CORTE; camera.position.set(lerp(-1.5, -1.0, u), lerp(7.5, 7.0, u), lerp(15, 14.2, u)); camera.lookAt(0, lerp(0.2, 0, u), -1); }
  else { const u = easeIO((t - T_CORTE) / (6 - T_CORTE)); camera.position.set(lerp(1.4, 0.2, u), lerp(0.6, 0.2, u), lerp(12.8, 12.2, u)); camera.lookAt(0, -2.4, 0); }
}
function dibujar2d(g, t) {
  if (t < T_CORTE) return;
  const lab = (x, y, texto, sub, o = {}) => { const [px, py] = enPantalla(v3(x, y, ZCORTE)); etiqueta(g, clamp(px, 200, W - 200), py, texto, { tam: 38, ...o }); if (sub) etiqueta(g, clamp(px, 200, W - 200), py + 52, sub, { tam: 28, peso: 600, fondo: 'rgba(0,0,0,.55)', color: '#fff' }); };
  lab(-0.6, -0.6, 'RAÍCES DEL MAÍZ', '1 a 1,7 m');
  lab(XP, -1.9, 'POZO', null, { tam: 34 });
  lab(0, -4.55, 'ACUÍFERO', null, { tam: 36, fondo: 'rgba(225,240,255,.95)' });
  if (t > 3.4) lab(-0.4, -2.3, 'AGUA QUE SE PIERDE', 'por debajo de las raíces', { fondo: 'rgba(255,236,236,.96)', color: '#8a1f1f' });
}
registrar({ seek, dibujar2d, altoRotulo: 330, rotulos: [[0, '¿QUÉ HAY'], [0.5, 'BAJO TU PARCELA?'], [T_CORTE, 'LAS RAÍCES'], [1.9, 'Y EL AGUA'], [3.2, 'SI RIEGAS DE MÁS'], [4.1, 'SE PIERDE'], [5.0, 'CALCULA LO QUE CABE']] });
await listo();
