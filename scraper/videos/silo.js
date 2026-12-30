// «Silo» (skill cross-section): un silo de chapa en el corral; una línea de corte lo abre y se ve lo de dentro:
// 100 t de grano en cuatro capas de 25 t (un camión cada una), el sinfín que gira y saca el grano hacia el remolque
// y el aire de la aireación que sube entre el grano. Las etiquetas dicen lo que vale ese mismo silo en la lonja que
// más paga y en la que menos (precios reales: los manda el robot en spec.datos).
// 0–1,2 s: el corral, una furgoneta que pasa, el grano que cae al remolque y la línea de corte que baja por el silo.
// Corte a 1,2: el silo abierto de frente. 1,9–6 s: gira el sinfín, sube el aire, cae el grano y salen las cifras.
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, easeOut, easeIO, backOut, mulberry32, v3, gradTex, etiqueta, enPantalla, datos } from './base.js';

const D0 = { producto: 'TRIGO', toneladas: 100, filas: [['Salamanca', 244], ['León', 233]],
  nota: 'Silo de ejemplo con 100 t. Precios publicados por cada lonja, sin portes ni calidad.' };
const D = () => datos() || D0;
const miles = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

scene.background = gradTex([[0, '#76aede'], [0.55, '#cde2ef'], [1, '#efe3c8']]);
gl.shadowMap.type = THREE.PCFSoftShadowMap;
scene.add(new THREE.HemisphereLight(0xe8f3ff, 0x8a7356, 1.2));
const sol = new THREE.DirectionalLight(0xfff0da, 2.4); sol.position.set(-9, 16, 12); sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 }); sol.shadow.bias = -0.0005; scene.add(sol);

function ruidoTex(base, mota, n, seed, rep, tam = 4) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  const r = mulberry32(seed); for (let i = 0; i < n; i++) { g.fillStyle = mota; g.globalAlpha = 0.15 + r() * 0.45; const s = 1 + r() * tam; g.beginPath(); g.ellipse(r() * 256, r() * 256, s, s * 0.6, r() * 3, 0, 6.3); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.colorSpace = THREE.SRGBColorSpace; return t; }
const chapaTex = (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d');
  for (let y = 0; y < 128; y++) { const k = 0.5 + 0.5 * Math.sin(y / 128 * Math.PI * 2 * 4); const v = Math.round(150 + 95 * k); g.fillStyle = `rgb(${v},${v + 3},${v + 6})`; g.fillRect(0, y, 16, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 9); t.colorSpace = THREE.SRGBColorSpace; return t; })();

// ---------------------------------------------------------------- el corral
const suelo = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: ruidoTex('#a08a68', '#6e5a40', 1400, 3, [18, 18]), roughness: 1 }));
suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; scene.add(suelo);
const camino = new THREE.Mesh(new THREE.PlaneGeometry(90, 3.4), new THREE.MeshStandardMaterial({ map: ruidoTex('#b9a98c', '#8a7a5e', 900, 9, [20, 1]), roughness: 1 }));
camino.rotation.x = -Math.PI / 2; camino.position.set(0, 0.01, -5.2); camino.receiveShadow = true; scene.add(camino);
for (const [x, z, s, c] of [[-26, -42, 16, 0x9aa86a], [6, -48, 22, 0xa8b070], [32, -40, 15, 0x8f9e60]]) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(s, 32, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 1 })); m.scale.y = 0.28; m.position.set(x, 0, z); scene.add(m); }
{ const mad = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });                 // valla del fondo
  for (let x = -14; x <= 14; x += 1.6) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), mad); p.position.set(x, 0.55, -7); p.castShadow = true; scene.add(p); }
  for (const y of [0.45, 0.9]) { const tb = new THREE.Mesh(new THREE.BoxGeometry(28, 0.08, 0.05), mad); tb.position.set(0, y, -7); scene.add(tb); } }

// ---------------------------------------------------------------- el silo (entero y cortado)
const XS = -1.0, R = 2.6, Y0 = 0.25, HW = 6.4, HR = 1.7, YT = Y0 + HW;
const chapa = new THREE.MeshStandardMaterial({ map: chapaTex, color: 0xe3e7ea, metalness: 0.5, roughness: 0.38, side: THREE.DoubleSide });
const losa = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.45, Y0, 64), new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.95 }));
losa.position.set(XS, Y0 / 2, 0); losa.receiveShadow = true; losa.castShadow = true; scene.add(losa);
function silo(medio) {
  const g = new THREE.Group(); g.position.set(XS, 0, 0); scene.add(g);
  const a0 = medio ? Math.PI / 2 : 0, a = medio ? Math.PI : Math.PI * 2;
  const pared = new THREE.Mesh(new THREE.CylinderGeometry(R, R, HW, 96, 1, true, a0, a), chapa); pared.position.y = Y0 + HW / 2; g.add(pared);
  const techo = new THREE.Mesh(new THREE.ConeGeometry(R + 0.14, HR, 96, 1, true, a0, a), chapa); techo.position.y = YT + HR / 2; g.add(techo);
  const aro = new THREE.MeshStandardMaterial({ color: 0xb8bfc4, metalness: 0.6, roughness: 0.35 });
  for (const y of [Y0 + 0.05, Y0 + HW * 0.34, Y0 + HW * 0.67, YT - 0.02]) { const m = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.045, 8, 96, a), aro);
    m.rotation.x = medio ? -Math.PI / 2 : Math.PI / 2; m.position.y = y; g.add(m); }
  const tapa = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.3, 24, 1, false, a0, a), aro); tapa.position.y = YT + HR + 0.05; g.add(tapa);
  // escalera por el lado izquierdo
  const esc = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: 0.5, roughness: 0.4 });
  for (const dz of [-0.25, 0.25]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, HW + 0.6, 0.05), esc); l.position.set(-R - 0.16, Y0 + (HW + 0.6) / 2, dz); g.add(l); }
  for (let y = Y0 + 0.3; y < YT + 0.5; y += 0.35) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.5), esc); p.position.set(-R - 0.16, y, 0); g.add(p); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
const entero = silo(false), cortado = silo(true);
// bordes del corte, en naranja (como se dibujan los cortes)
const filo = new THREE.MeshStandardMaterial({ color: 0xd97757, emissive: 0x7a2c10, roughness: 0.5 });
const bordes = new THREE.Group(); cortado.add(bordes);
for (const s of [-1, 1]) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, HW, 0.09), filo); b.position.set(s * R, Y0 + HW / 2, 0); bordes.add(b);
  const lt = Math.hypot(R + 0.14, HR), bt = new THREE.Mesh(new THREE.BoxGeometry(0.09, lt, 0.09), filo);
  bt.position.set(s * (R + 0.14) / 2, YT + HR / 2, 0); bt.rotation.z = s * Math.atan2(R + 0.14, HR); bordes.add(bt);
}

// ---------------------------------------------------------------- el grano por dentro: 4 capas de 25 t
const NC = 4, HB = 1.3, HG = NC * HB, RG = R - 0.05;
const granoTex = (col) => ruidoTex(col, '#7a5420', 2600, 31, [3, 3], 2.2);
const granoMat = new THREE.MeshStandardMaterial({ map: granoTex('#d9a845'), roughness: 0.95 });
const dentro = new THREE.Group(); dentro.position.set(XS, 0, 0); scene.add(dentro);
{ const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(RG, RG, HG, 96, 1, false, Math.PI / 2, Math.PI), granoMat); cuerpo.position.y = Y0 + HG / 2; dentro.add(cuerpo);
  const monton = new THREE.Mesh(new THREE.ConeGeometry(RG, 0.75, 96, 1, false, Math.PI / 2, Math.PI), granoMat); monton.position.y = Y0 + HG + 0.375; dentro.add(monton);
  const cols = ['#d4a03e', '#e3b552', '#d4a03e', '#e3b552'];
  for (let i = 0; i < NC; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(RG * 2, HB), new THREE.MeshStandardMaterial({ map: granoTex(cols[i]), roughness: 0.95 }));
    p.position.set(0, Y0 + HB * (i + 0.5), 0.004); p.receiveShadow = true; dentro.add(p);
    if (i) { const l = new THREE.Mesh(new THREE.PlaneGeometry(RG * 2, 0.035), new THREE.MeshBasicMaterial({ color: 0x6e4a1c, transparent: true, opacity: 0.55 })); l.position.set(0, Y0 + HB * i, 0.008); dentro.add(l); } }
  const tri = new THREE.Shape(); tri.moveTo(-RG, 0); tri.lineTo(RG, 0); tri.lineTo(0, 0.75); tri.closePath();
  const cara = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshStandardMaterial({ map: granoTex('#e3b552'), roughness: 0.95 })); cara.position.set(0, Y0 + HG, 0.004); dentro.add(cara);
  dentro.traverse(o => { if (o.isMesh) o.receiveShadow = true; }); }
// aire de la aireación: burbujas que suben entre el grano, pegadas a la cara del corte
const aire = []; { const r = mulberry32(61), m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 22; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.035 + r() * 0.025, 10, 8), m); b.visible = false; dentro.add(b); aire.push({ b, x: (r() - 0.5) * 2 * (RG - 0.3), off: r(), v: 0.18 + r() * 0.12 }); } }

// ---------------------------------------------------------------- el sinfín: dentro, por el suelo (medio tubo, se ve la hélice); fuera, sube al remolque
const YS = Y0 + 0.32, RS = 0.2;
const tuboMat = new THREE.MeshStandardMaterial({ color: 0xc9d0d4, metalness: 0.55, roughness: 0.32, side: THREE.DoubleSide });
const medioTubo = new THREE.Mesh(new THREE.CylinderGeometry(RS, RS, R, 32, 1, true, Math.PI / 2, Math.PI), tuboMat);
medioTubo.rotation.z = Math.PI / 2; medioTubo.position.set(XS + R / 2, YS, 0); scene.add(medioTubo);
const helice = new THREE.Group(); helice.position.set(XS, YS, 0); scene.add(helice);
{ const pts = []; for (let i = 0; i <= 220; i++) { const x = i / 220 * (R + 0.05), f = x / 0.34 * Math.PI * 2; pts.push(v3(x, Math.cos(f) * 0.15, Math.sin(f) * 0.15)); }
  const hm = new THREE.MeshStandardMaterial({ color: 0x8e979c, metalness: 0.7, roughness: 0.3 });
  helice.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 440, 0.03, 6), hm));
  const eje = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, R + 0.05, 12), hm); eje.rotation.z = Math.PI / 2; eje.position.x = (R + 0.05) / 2; helice.add(eje); }
const boca = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.3, 32, 1, true, Math.PI / 2, Math.PI), tuboMat); boca.position.set(XS + 0.05, YS + 0.28, 0); scene.add(boca);
const A = v3(XS + R + 0.15, YS, 0), Bp = v3(XS + R + 2.7, 4.7, -1.7);
const fuera = new THREE.Group(); scene.add(fuera);
{ const dir = Bp.clone().sub(A), largo = dir.length();
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(RS, RS, largo, 32), tuboMat); t1.position.copy(A).addScaledVector(dir, 0.5);
  t1.quaternion.setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize()); fuera.add(t1);
  const t0 = new THREE.Mesh(new THREE.CylinderGeometry(RS, RS, 0.4, 32), tuboMat); t0.rotation.z = Math.PI / 2; t0.position.set(XS + R + 0.05, YS, 0); fuera.add(t0);
  const motor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: 0x2f6f4a, roughness: 0.6 })); motor.position.set(A.x + 0.35, YS - 0.02, 0.45); fuera.add(motor);
  const caida = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 24), tuboMat); caida.position.set(Bp.x, Bp.y - 0.3, Bp.z); fuera.add(caida);
  const pata = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), new THREE.MeshStandardMaterial({ color: 0x7d8589, metalness: 0.4, roughness: 0.5 })); pata.position.set(A.x + dir.x * 0.55, 1.3, A.z + dir.z * 0.55); fuera.add(pata);
  fuera.traverse(o => { if (o.isMesh) o.castShadow = true; }); }
// el remolque bajo la boca, con su montón de grano que crece
const XR = Bp.x, ZR = Bp.z, YR = 0.95;
const remolque = new THREE.Group(); remolque.position.set(XR, 0, ZR); scene.add(remolque);
{ const rojo = new THREE.MeshStandardMaterial({ color: 0xb8432f, roughness: 0.6 }), neg = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
  const caja = [[0, YR, 0, 3.0, 0.12, 2.0], [0, YR + 0.6, 1.0, 3.0, 1.2, 0.08], [0, YR + 0.6, -1.0, 3.0, 1.2, 0.08], [1.5, YR + 0.6, 0, 0.08, 1.2, 2.0], [-1.5, YR + 0.6, 0, 0.08, 1.2, 2.0]];
  for (const [x, y, z, w, h, d] of caja) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rojo); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; remolque.add(m); }
  for (const [x, z] of [[-0.7, 1.1], [0.7, 1.1], [-0.7, -1.1], [0.7, -1.1]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 24), neg); r.rotation.x = Math.PI / 2; r.position.set(x, 0.48, z); remolque.add(r); }
  const lanza = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.1), rojo); lanza.position.set(-2.1, 0.75, 0); remolque.add(lanza); }
const montonR = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1, 48), new THREE.MeshStandardMaterial({ map: granoTex('#dcae4c'), roughness: 0.95 }));
montonR.position.set(XR, YR + 0.06, ZR); montonR.geometry.translate(0, 0.5, 0); montonR.castShadow = true; scene.add(montonR);
const chorro = []; { const r = mulberry32(17), gm = new THREE.MeshStandardMaterial({ color: 0xd9a845, roughness: 0.8 }), gg = new THREE.SphereGeometry(0.05, 6, 5);
  for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(gg, gm); scene.add(m); chorro.push({ m, off: i / 70, dx: (r() - 0.5) * 0.14, dz: (r() - 0.5) * 0.14 }); } }

// una furgoneta que pasa por el camino (plano general)
const furgo = new THREE.Group(); scene.add(furgo);
{ const bl = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }), ve = new THREE.MeshStandardMaterial({ color: 0x2f6f4a, roughness: 0.5 }), cr = new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.2, metalness: 0.3 }), ng = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.8 });
  const caja = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 1.6), bl); caja.position.set(-0.4, 1.15, 0); furgo.add(caja);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 1.6), bl); cab.position.set(1.4, 0.98, 0); furgo.add(cab);
  const luna = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 1.4), cr); luna.position.set(1.96, 1.25, 0); luna.rotation.z = -0.25; furgo.add(luna);
  const franja = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.18, 1.62), ve); franja.position.set(-0.4, 0.95, 0); furgo.add(franja);
  for (const [x, z] of [[-1.2, 0.82], [1.3, 0.82], [-1.2, -0.82], [1.3, -0.82]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 20), ng); r.rotation.x = Math.PI / 2; r.position.set(x, 0.36, z); furgo.add(r); }
  furgo.traverse(o => { if (o.isMesh) o.castShadow = true; }); }

// línea de corte brillante: baja por la pendiente del techo y después por la pared, por el frente del silo
const LT = Math.hypot(R + 0.16, HR), ANG = Math.atan2(R + 0.16, HR);
const tramo = (ancho, col, op) => { const m = new THREE.Mesh(new THREE.BoxGeometry(ancho, 1, ancho), new THREE.MeshBasicMaterial({ color: col, transparent: op < 1, opacity: op })); m.geometry.translate(0, -0.5, 0); scene.add(m); return m; };
const lineas = [[tramo(0.05, 0xffe066, 1), tramo(0.16, 0xfff2a8, 0.35)], [tramo(0.05, 0xffe066, 1), tramo(0.16, 0xfff2a8, 0.35)]];
function lineaCorte(t, corte) {
  const k = easeIO((t - 0.4) / 0.65), hecho = (LT + HW) * k;
  const [techoL, paredL] = lineas;
  for (const m of techoL) { m.visible = !corte && k > 0; m.position.set(XS, YT + HR + 0.03, 0); m.rotation.x = -ANG; m.scale.y = Math.max(0.001, Math.min(hecho, LT)); }
  for (const m of paredL) { m.visible = !corte && hecho > LT; m.position.set(XS, YT, R + 0.08); m.rotation.x = 0; m.scale.y = Math.max(0.001, Math.min(hecho - LT, HW)); }
  techoL[1].material.opacity = paredL[1].material.opacity = 0.3 + 0.2 * Math.sin(t * 22);
}

const T_CORTE = 1.2;
const relleno = new THREE.PointLight(0xfff0d8, 40, 16, 1.6); relleno.position.set(XS + 0.5, YT - 0.6, 3.2); scene.add(relleno);   // luz del tajo, para ver dentro
function seek(t) {
  const corte = t >= T_CORTE;
  relleno.visible = corte; entero.visible = !corte; cortado.visible = dentro.visible = helice.visible = medioTubo.visible = boca.visible = corte;
  lineaCorte(t, corte);
  // el sinfín gira; sube el aire; cae el grano al remolque y el montón crece
  helice.rotation.x = -t * 9;
  for (const a of aire) { const s = (t * a.v + a.off) % 1; a.b.visible = corte; a.b.position.set(a.x + Math.sin(s * 9 + a.x) * 0.05, Y0 + 0.4 + s * (HG - 0.6), 0.03); }
  const TF = Math.sqrt(2 * (Bp.y - 0.65 - (YR + 0.9)) / 9.8);
  for (const c of chorro) { const s = ((t / TF + c.off) % 1) * TF; c.m.position.set(XR + c.dx * (1 + s * 3), Bp.y - 0.65 - 4.9 * s * s, ZR + c.dz * (1 + s * 3)); }
  const lleno = 0.55 + t * 0.06; montonR.scale.set(lleno * 1.2, lleno, lleno * 0.9);
  // furgoneta: pasa de izquierda a derecha por el camino
  furgo.position.set(lerp(-11, 9, t / 2.4), 0, -5.2); furgo.visible = !corte;
  // cámara: plano general del corral; tras el corte, de frente al silo abierto, acercándose despacio
  if (!corte) { const u = t / T_CORTE; camera.fov = 38; camera.position.set(lerp(0.6, 0.4, u), lerp(5.0, 4.8, u), lerp(28.5, 27.6, u)); camera.lookAt(0.4, 4.1, 0); }
  else { const u = easeIO((t - T_CORTE) / (6 - T_CORTE)); camera.fov = 40; camera.position.set(lerp(XS + 0.9, XS + 0.4, u), lerp(2.9, 3.2, u), lerp(14.2, 13.2, u)); camera.lookAt(XS + 0.2, 3.75, 0); }
  camera.updateProjectionMatrix();
}
function dibujar2d(g, t) {
  if (t < T_CORTE) return;
  const d = D(), f = d.filas, [la, pa] = f[0], [lb, pb] = f[f.length - 1], tn = d.toneladas || 100;
  const lab = (y, texto, o = {}, x = XS) => { const [px, py] = enPantalla(v3(x, y, 0)); etiqueta(g, clamp(px, 230, W - 230), py, texto, o); };
  const ent = (t0) => clamp(backOut((t - t0) / 0.3, 1.5), 0, 1.15);
  if (ent(1.3) > 0) lab(Y0 + HG + 1.05, `${tn} t DE ${d.producto}`, { tam: 52 * ent(1.3), fondo: 'rgba(255,248,230,.96)' });
  if (ent(1.65) > 0) lab(Y0 + HB * 0.5, `25 t = 1 CAMIÓN`, { tam: 36 * ent(1.65), peso: 600, fondo: 'rgba(31,26,20,.75)', color: '#fff6e3' }, XS - 0.9);
  const cuenta = (t0) => easeOut((t - t0) / 0.9);
  if (t > 2.2) lab(Y0 + HB * 3.5, `EN ${la.toUpperCase()}: ${miles(pa * tn * cuenta(2.2))} €`, { tam: 46 * ent(2.2), fondo: 'rgba(181,118,44,.96)', color: '#fff' });
  if (t > 2.9) lab(Y0 + HB * 2.5, `EN ${lb.toUpperCase()}: ${miles(pb * tn * cuenta(2.9))} €`, { tam: 46 * ent(2.9), fondo: 'rgba(60,64,70,.92)', color: '#fff' });
  if (t > 4.2) { lab(Y0 + HB * 1.5, `+${miles((pa - pb) * tn)} €`, { tam: 82 * ent(4.2), fondo: 'rgba(217,119,87,.98)', color: '#fff' });
    lab(Y0 + HB * 1.5 - 0.62, 'EL MISMO SILO', { tam: 34 * ent(4.35), peso: 600, fondo: 'rgba(31,26,20,.75)', color: '#fff6e3' }); }
  if (ent(1.9) > 0) { const [px, py] = enPantalla(v3(XS + R * 0.55, YS + 0.05, 0.2)); etiqueta(g, clamp(px, 140, W - 140), py + 46, 'SINFÍN', { tam: 30 * ent(1.9), peso: 600 }); }
}
registrar({ seek, dibujar2d, altoRotulo: 1700, tamRotulo: 84,
  rotulos: () => { const d = D(), f = d.filas, dif = (f[0][1] - f[f.length - 1][1]) * (d.toneladas || 100);
    return [[0, '¿QUÉ HAY'], [0.5, 'EN TU SILO?'], [T_CORTE, `${d.toneladas || 100} t DE ${d.producto}`], [2.2, 'CADA LONJA'], [2.9, 'LO PAGA DISTINTO'], [4.2, `+${miles(dif)} €`], [5.0, 'COMPARA GRATIS']]; },
  nota: () => D().nota });
await listo();
