// «Cartera» (skill zack-d-films): ¿y si vendes en la lonja que más paga? El agricultor mira los precios en el móvil
// (0,85 s: se le abren los ojos, líneas de impacto y un pequeño temblor). Corte a 1,2: rayos X del pecho; en el bolsillo
// de la camisa, la cartera con el dinero de un camión y el fajo de más, que brilla, con los anillos rojos.
// 1,9–6 s: vuelve la camisa, sonríe. Precios reales en spec.datos (los manda el robot).
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, sstep, easeOut, easeIn, easeIO, backOut, mulberry32, v3, gradTex, etiqueta, enPantalla, datos, FUENTE } from './base.js';

scene.background = gradTex([[0, '#4f8199'], [0.2, '#6c9cb5'], [0.45, '#a3c1cf'], [1, '#c4d6df']]);
gl.shadowMap.type = THREE.PCFSoftShadowMap;
const key = new THREE.DirectionalLight(0xfff7ef, 2.6); key.position.set(-7, 9, 7); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 10, bottom: -3, near: 1, far: 30 }); scene.add(key);
const fill = new THREE.DirectionalLight(0xd8e8ff, 0.5); fill.position.set(7, 3, 6); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, 0.9); rim.position.set(2, 7, -8); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xd2e6f4, 0x8f7a6a, 0.55));

const M = (c, r = 0.45, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o });
const piel = M(0xdcb094, 0.44), mejilla = M(0xebc1a4, 0.4), labio = M(0xc97a74, 0.36), boca = M(0x2a0f10, 0.7), blanco = M(0xf6f3ef, 0.16),
  iris = M(0x3e2618, 0.3), negro = M(0x0c0806, 0.2), ceja = M(0x2b1b12, 0.6), camisa = M(0x1b8e8a, 0.62), camisaO = M(0x167c79, 0.6),
  gorra = M(0x2f6b3a, 0.55), pelo = M(0x3a2619, 0.55);
const SPH = new THREE.SphereGeometry(1, 64, 48);
function mesh(geo, mat, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], parent = scene) { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.rotation.set(...r); parent.add(m); m.castShadow = m.receiveShadow = true; return m; }

// ---------- el agricultor ----------
const hombre = new THREE.Group(); scene.add(hombre);
const perfil = [[0.0, 4.55], [0.55, 4.52], [1.2, 4.42], [1.75, 4.18], [2.06, 3.78], [2.1, 3.3], [1.98, 2.6], [1.83, 1.6], [1.76, 0.6], [1.75, 0.05], [0.0, 0.0]].map(([r, y]) => new THREE.Vector2(r, y));
const torsoGeo = new THREE.LatheGeometry(new THREE.SplineCurve(perfil.slice().reverse()).getPoints(90), 96);
const torso = mesh(torsoGeo, camisa, [0, 0, -0.1], [1, 1, 0.62], [0, 0, 0], hombre);
mesh(new THREE.TorusGeometry(0.47, 0.075, 20, 64), camisaO, [0, 4.5, -0.12], [1, 1, 0.9], [Math.PI / 2 + 0.12, 0, 0], hombre);
mesh(new THREE.CylinderGeometry(0.4, 0.46, 1.8, 48, 1, true), piel, [0, 5.1, -0.12], [1, 1, 1], [0, 0, 0], hombre);
const cabezaPiv = new THREE.Group(); cabezaPiv.position.set(0, 5.15, -0.1); hombre.add(cabezaPiv);
const cabeza = new THREE.Group(); cabeza.position.set(0, 1.15, 0.1); cabezaPiv.add(cabeza);
mesh(SPH, piel, [0, 0.1, 0], [0.82, 1.1, 0.9], [0, 0, 0], cabeza);
mesh(SPH, piel, [0, -0.42, 0.04], [0.76, 0.62, 0.8], [0, 0, 0], cabeza);
mesh(new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, 1.25), gorra, [0, 0.42, -0.02], [0.9, 0.9, 0.95], [-0.12, 0, 0], cabeza);   // gorra
mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 48), gorra, [0, 0.62, 0.62], [1, 1, 0.75], [0.12, 0, 0], cabeza);                    // visera
for (const sx of [-1, 1]) { mesh(SPH, piel, [sx * 0.82, 0.02, -0.05], [0.15, 0.27, 0.19], [0, sx * 0.3, 0], cabeza); mesh(new THREE.CapsuleGeometry(0.07, 0.25, 8, 20), pelo, [sx * 0.78, 0.33, 0.12], [1, 1, 0.7], [0.12, 0, sx * 0.1], cabeza); }
const ojos = [], parpados = [];
for (const sx of [-1, 1]) {
  const eg = new THREE.Group(); eg.position.set(sx * 0.29, 0.14, 0.74); eg.rotation.y = sx * 0.22; cabeza.add(eg);
  mesh(SPH, blanco, [0, 0, 0], [0.16, 0.155, 0.15], [0, 0, 0], eg);
  const d = new THREE.Group(); d.position.z = 0.149; eg.add(d);
  mesh(new THREE.CircleGeometry(0.075, 40), iris, [0, 0, 0], [1, 1, 1], [0, 0, 0], d); mesh(new THREE.CircleGeometry(0.038, 32), negro, [0, 0, 0.0015], [1, 1, 1], [0, 0, 0], d);
  mesh(new THREE.CircleGeometry(0.017, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }), [-0.024, 0.026, 0.003], [1, 1, 1], [0, 0, 0], d);
  const lg = new THREE.Group(); eg.add(lg); mesh(new THREE.SphereGeometry(0.168, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), piel, [0, 0, 0], [1.02, 1, 1], [0, 0, 0], lg);
  ojos.push(eg); parpados.push(lg);
}
const cejas = []; for (const sx of [-1, 1]) cejas.push(mesh(new THREE.CapsuleGeometry(0.058, 0.3, 8, 24), ceja, [sx * 0.3, 0.42, 0.8], [1, 1, 0.7], [0, 0, Math.PI / 2], cabeza));
mesh(new THREE.CapsuleGeometry(0.1, 0.45, 12, 32), piel, [0, -0.02, 0.9], [1, 1, 0.95], [-0.32, 0, 0], cabeza);
mesh(SPH, piel, [0, -0.27, 1.03], [0.16, 0.15, 0.15], [0, 0, 0], cabeza);
for (const sx of [-1, 1]) mesh(SPH, mejilla, [sx * 0.37, -0.22, 0.66], [0.2, 0.17, 0.2], [0, 0, 0], cabeza);
mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.028, 40), labio, [0, -0.52, 0.94], [1.15, 1, 0.5], [0.12, 0, 0], cabeza);
const bocaM = mesh(SPH, boca, [0, -0.58, 0.93], [0.15, 0.03, 0.08], [0, 0, 0], cabeza);
const labioInf = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.028, 40), labio, [0, -0.62, 0.93], [1.05, 1, 0.5], [-0.12, 0, 0], cabeza);
// brazos: el izquierdo cuelga; el derecho sube la jarra a la boca
const brazos = [];
for (const sx of [-1, 1]) {
  const hombro = new THREE.Group(); hombro.position.set(sx * 1.72, 3.9, -0.1); hombre.add(hombro);
  mesh(new THREE.CylinderGeometry(0.5, 0.44, 1.0, 40), camisa, [0, -0.38, 0], [1, 1, 1], [0, 0, 0], hombro);
  mesh(new THREE.CapsuleGeometry(0.3, 1.45, 10, 28), piel, [0, -0.9, 0], [1, 1, 1], [0, 0, 0], hombro);
  const codo = new THREE.Group(); codo.position.y = -1.75; hombro.add(codo);
  mesh(new THREE.CapsuleGeometry(0.26, 1.4, 10, 28), piel, [0, -0.8, 0], [1, 1, 1], [0, 0, 0], codo);
  const mano = new THREE.Group(); mano.position.y = -1.65; codo.add(mano);
  mesh(SPH, piel, [0, -0.1, 0], [0.36, 0.42, 0.28], [0, 0, 0], mano);
  for (let k = 0; k < 4; k++) mesh(new THREE.CapsuleGeometry(0.085, 0.28, 8, 20), piel, [(k - 1.5) * 0.17 * -sx, -0.5, 0.06], [1, 1, 1], [0.2, 0, 0], mano);
  mesh(new THREE.CapsuleGeometry(0.1, 0.26, 8, 20), piel, [sx * -0.3, -0.18, 0.18], [1, 1, 1], [0.4, 0, sx * 0.9], mano);
  brazos.push({ sx, hombro, codo, mano });
}

const D0 = { producto: 'CEBADA', filas: [['Salamanca', 239], ['León', 228]], camion: 275,
  nota: 'Un camión de 25 t. Precios publicados por cada lonja, sin portes ni calidad.' };
const D = () => datos() || D0;
const miles = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const num = (x) => (Math.round(x * 100) / 100).toString().replace('.', ',');

// ---------- el móvil en la mano derecha, con los precios en la pantalla ----------
const pantallaCv = document.createElement('canvas'); pantallaCv.width = 256; pantallaCv.height = 480;
const pantallaTx = new THREE.CanvasTexture(pantallaCv); pantallaTx.colorSpace = THREE.SRGBColorSpace;
let pintada = '';
function pintarPantalla() {
  const d = D(), clave = JSON.stringify(d); if (clave === pintada) return; pintada = clave;
  const g = pantallaCv.getContext('2d'); g.fillStyle = '#f6f1e4'; g.fillRect(0, 0, 256, 480);
  g.fillStyle = '#1f4d2b'; g.fillRect(0, 0, 256, 92); g.fillStyle = '#fbf5e8'; g.font = `700 40px ${FUENTE}`; g.textAlign = 'center'; g.fillText('LONJAS CyL', 128, 60);
  g.fillStyle = '#2b2116'; g.font = `700 38px ${FUENTE}`; g.fillText(d.producto, 128, 150);
  d.filas.forEach(([l, p], i) => { const y = 200 + i * 110; g.fillStyle = i === 0 ? '#f2c14e' : '#dcd6c8'; g.fillRect(16, y, 224, 92);
    g.fillStyle = '#2b2116'; g.font = `600 30px ${FUENTE}`; g.fillText(l, 128, y + 36); g.font = `700 40px ${FUENTE}`; g.fillText(`${num(p)} €/t`, 128, y + 78); });
  pantallaTx.needsUpdate = true;
}
const movil = new THREE.Group(); brazos[1].mano.add(movil); movil.position.set(-0.05, -0.62, 0.3); movil.rotation.set(0, 0.5, 0);
mesh(new THREE.BoxGeometry(0.7, 1.3, 0.09), M(0x1d1f24, 0.3), [0, 0, 0], [1, 1, 1], [0, 0, 0], movil);
const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.13), new THREE.MeshBasicMaterial({ map: pantallaTx })); pantalla.position.z = 0.047; movil.add(pantalla);

// ---------- bolsillo del pecho (camisa) y, dentro, la cartera ----------
const PB = v3(-0.86, 3.2, 1.08), RB = -0.36;
const bolsilloMat = M(0x167c79, 0.6, { transparent: true, opacity: 1 });
const bolsillo = new THREE.Group(); bolsillo.position.copy(PB); bolsillo.rotation.y = RB; hombre.add(bolsillo);
mesh(new THREE.BoxGeometry(0.98, 1.0, 0.05), bolsilloMat, [0, 0, 0.03], [1, 1, 1], [0, 0, 0], bolsillo);
mesh(new THREE.BoxGeometry(1.04, 0.3, 0.07), bolsilloMat, [0, 0.5, 0.06], [1, 1, 1], [-0.12, 0, 0], bolsillo);
const boton = mesh(new THREE.SphereGeometry(0.05, 16, 12), M(0xe8e2d0, 0.4, { transparent: true }), [0, 0.42, 0.11], [1, 1, 0.6], [0, 0, 0], bolsillo);
const xrMat = (c, e = 0.35) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: e, transparent: true, opacity: 0, depthWrite: false });
const dentro = new THREE.Group(); dentro.position.set(0, -0.05, -0.06); bolsillo.add(dentro);
const mCartera = xrMat(0x8a5a3a, 0.45), mBillete = xrMat(0x9fc2a0, 0.45), mExtra = xrMat(0xf2a54a, 0.9), mHueso = xrMat(0xf6e3c2, 0.3);
const cartera = mesh(new THREE.BoxGeometry(0.8, 0.72, 0.13), mCartera, [0, -0.08, 0], [1, 1, 1], [0, 0, 0], dentro); cartera.renderOrder = 3;
const billetes = []; for (let i = 0; i < 12; i++) { const b = mesh(new THREE.BoxGeometry(0.66, 0.34, 0.012), mBillete, [0.02 * Math.sin(i), 0.2 + i * 0.012, 0.0], [1, 1, 1], [0, 0, 0.03 * Math.cos(i * 1.7)], dentro); b.renderOrder = 4; billetes.push(b); }
const extra = []; for (let i = 0; i < 3; i++) { const b = mesh(new THREE.BoxGeometry(0.66, 0.34, 0.014), mExtra, [0.03 * Math.cos(i), 0.4 + i * 0.016, 0.03], [1, 1, 1], [0, 0, -0.04 * Math.sin(i * 2)], dentro); b.renderOrder = 5; extra.push(b); }
// rayos X: la camisa se vuelve translúcida y se ven las costillas y el esternón
const capaXr = new THREE.ShaderMaterial({ uniforms: { uXr: { value: 0 } }, transparent: true, depthWrite: false,
  vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'uniform float uXr; varying vec3 vN; varying vec3 vV; void main(){ float fr = clamp(1.0-abs(dot(normalize(vN),normalize(vV))),0.,1.); vec3 c = mix(vec3(0.01,0.07,0.09), vec3(0.2,0.75,0.85), pow(fr,1.6)); gl_FragColor = vec4(c, uXr*(0.82+0.18*fr)); }' });
const torsoXr = new THREE.Mesh(torsoGeo, capaXr); torsoXr.position.copy(torso.position); torsoXr.scale.copy(torso.scale); torsoXr.renderOrder = 1; hombre.add(torsoXr);
const huesos = new THREE.Group(); huesos.position.set(0, 0, 0.25); hombre.add(huesos);
for (let i = 0; i < 6; i++) { const c = mesh(new THREE.TorusGeometry(1.35 - i * 0.05, 0.05, 8, 48, Math.PI * 1.25), mHueso, [0, 4.05 - i * 0.34, -0.25], [1, 1, 0.55], [Math.PI / 2 + 0.25, 0, -Math.PI * 0.12], huesos); c.renderOrder = 2; }
const esternon = mesh(new THREE.CapsuleGeometry(0.1, 1.5, 8, 20), mHueso, [0, 3.35, 0.62], [1, 1, 0.6], [0, 0, 0], huesos); esternon.renderOrder = 2;
for (let i = 0; i < 9; i++) { const v = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 20), mHueso, [0, 1.4 + i * 0.36, -0.5], [1, 1, 1], [0, 0, 0], huesos); v.renderOrder = 2; }
huesos.traverse((o) => { o.castShadow = false; o.receiveShadow = false; }); dentro.traverse((o) => { o.castShadow = false; });
// anillos rojos que estallan desde el fajo de más
const anilloTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = 'rgba(255,40,60,1)'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 110, 0, 6.3); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const anillos = []; for (let k = 0; k < 4; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: anilloTex, transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 9; scene.add(s); anillos.push(s); }
const lineasImp = []; for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })); scene.add(m); lineasImp.push({ m, a: k / 7 * Math.PI * 2 }); }

// sonrisa del final: un arco en U (la boca abierta se esconde)
const sonrisa = mesh(new THREE.TorusGeometry(0.17, 0.035, 10, 32, Math.PI), boca, [0, -0.5, 0.95], [1.25, 0.85, 1], [0.1, 0, Math.PI], cabeza); sonrisa.visible = false;
const T_OJOS = 0.85, T_CORTE = 1.2, _p = new THREE.Vector3();
function seek(t) {
  pintarPantalla();
  const corte = t >= T_CORTE, R = brazos[1], L = brazos[0];
  // brazo derecho: el móvil delante del pecho, mirando la pantalla; al final lo baja
  const sube = easeIO(t / 0.35) * (1 - easeIO((t - 4.3) / 0.6));
  R.hombro.rotation.order = 'YXZ'; R.hombro.rotation.set(-0.6 * sube, -0.5 * sube, 0.12 * (1 - sube)); R.codo.rotation.set(-2.0 * sube, 0, 0); R.mano.rotation.set(2.25 * sube, 0, 0);
  // brazo izquierdo: cuelga; con la sorpresa, la mano se abre un poco
  L.hombro.rotation.set(0.05 * Math.sin(t * 2), 0, -0.12 - 0.15 * sstep(4.6, 5.0, t)); L.codo.rotation.set(-0.25 - 0.9 * sstep(4.6, 5.0, t), 0, 0);
  // cabeza: mira el móvil; a los 0,85 s levanta la vista con los ojos como platos; al final, sonrisa
  const mira = 1 - sstep(T_OJOS, T_OJOS + 0.12, t);
  cabezaPiv.rotation.x = 0.3 * mira * sube + (t > T_OJOS && t < 1.0 ? 0.05 * Math.sin(t * 60) : 0);
  cabezaPiv.rotation.y = 0.18 * mira * sube - 0.05 * sstep(4.6, 5, t);
  const sorpresa = sstep(T_OJOS, T_OJOS + 0.1, t) * (1 - sstep(3.2, 3.6, t));
  for (const o of ojos) o.scale.setScalar(1 + 0.4 * sorpresa);
  for (const p of parpados) p.rotation.x = lerp(-0.55, -1.25, sorpresa) + (Math.abs(((t + 0.3) % 2.2) - 1.1) < 0.05 ? 1.0 : 0);
  cejas.forEach((c, i) => { c.position.y = 0.42 + 0.13 * sorpresa + 0.05 * sstep(4.4, 4.8, t); c.rotation.z = Math.PI / 2 + (i ? -1 : 1) * 0.12 * sstep(4.4, 4.8, t); });
  const risa = sstep(3.7, 4.2, t); bocaM.scale.set(0.15, 0.03 + 0.05 * sorpresa, 0.08); bocaM.visible = risa < 0.5; sonrisa.visible = !bocaM.visible;
  for (const c of [labioInf]) c.visible = risa < 0.5;
  hombre.rotation.y = 0.1 * Math.sin(t * 0.8) + 0.05 * risa * Math.sin(t * 5);
  // líneas de impacto alrededor de la cabeza al ver el precio
  const imp = clamp(1 - (t - T_OJOS) / 0.25); const cab = new THREE.Vector3(); cabeza.getWorldPosition(cab);
  for (const l of lineasImp) { l.m.visible = !corte && t > T_OJOS && imp > 0; const r = 1.4 + (1 - imp) * 0.5; l.m.position.set(cab.x + Math.cos(l.a) * r, cab.y + Math.sin(l.a) * r * 1.1, cab.z + 0.5); l.m.rotation.z = l.a - Math.PI / 2; l.m.material.opacity = imp; }
  // rayos X en el sitio: camisa translúcida, costillas y la cartera con el fajo de más
  const xr = sstep(T_CORTE, T_CORTE + 0.08, t) * (1 - sstep(3.4, 4.0, t));
  capaXr.uniforms.uXr.value = xr; torso.visible = xr < 0.98;
  bolsilloMat.opacity = 1 - 0.85 * xr; boton.material.opacity = 1 - 0.85 * xr; bolsilloMat.depthWrite = boton.material.depthWrite = xr < 0.3;
  for (const m of [mCartera, mBillete, mHueso]) m.opacity = 0.9 * xr;
  mExtra.opacity = 0.95 * xr; mExtra.emissiveIntensity = 0.7 + 0.5 * (0.5 + 0.5 * Math.sin(t * 9));
  extra.forEach((b, i) => { b.position.y = 0.4 + i * 0.016 + 0.03 * Math.sin(t * 6 + i) * xr; });
  extra[1].getWorldPosition(_p);
  anillos.forEach((s, k) => { const u = t - 1.35 - k * 0.22; s.visible = xr > 0.1 && u > 0 && u < 0.9; s.position.copy(_p); s.position.z += 0.4; s.scale.setScalar(0.3 + u * 2.6); s.material.opacity = clamp(1 - u / 0.9) * xr; });
  // cámara: plano medio; tras el corte, primer plano del bolsillo
  if (!corte) { const k = t / T_CORTE; camera.position.set(lerp(1.0, 0.75, k), 5.2, lerp(14, 13.2, k)); camera.lookAt(0, 4.4, 0.3);
    if (t >= T_OJOS) { const s = Math.exp(-(t - T_OJOS) * 16); camera.position.x += 0.1 * s * Math.sin(t * 90); camera.position.y += 0.07 * s * Math.cos(t * 77); } }
  else { const k = easeIO((t - 3.3) / 1.4), c = easeIO((t - T_CORTE) / 2.1) * 0.25; camera.position.set(lerp(-0.55 + c, 0.6, k), lerp(3.45, 5.1, k), lerp(5.5 - c, 12.8, k)); camera.lookAt(lerp(-0.78, 0.0, k), lerp(3.18, 4.75, k), lerp(1.0, 0.3, k)); }
}
function dibujar2d(g, t) {
  if (t < T_CORTE) return;
  const d = D(), [la, pa] = d.filas[0], [lb, pb] = d.filas[d.filas.length - 1];
  const xr = sstep(T_CORTE, T_CORTE + 0.08, t) * (1 - sstep(3.4, 4.0, t)); if (xr < 0.5) return;
  extra[1].getWorldPosition(_p); const [x, y] = enPantalla(_p.clone());
  const ent = (t0) => clamp(backOut((t - t0) / 0.3, 1.5), 0, 1.15);
  etiqueta(g, clamp(x + 260, 260, W - 260), y - 120, `+${miles(d.camion)} €`, { tam: 76 * ent(1.3), fondo: 'rgba(217,119,87,.98)', color: '#fff' });
  if (t > 1.9) etiqueta(g, clamp(x + 260, 260, W - 260), y - 40, `${la}: ${miles(pa * 25)} €`, { tam: 38 * ent(1.9), fondo: 'rgba(181,118,44,.96)', color: '#fff' });
  if (t > 2.3) etiqueta(g, clamp(x + 260, 260, W - 260), y + 28, `${lb}: ${miles(pb * 25)} €`, { tam: 38 * ent(2.3), fondo: 'rgba(60,64,70,.92)', color: '#fff' });
  if (t > 2.7) etiqueta(g, clamp(x + 260, 260, W - 260), y + 96, 'UN CAMIÓN DE 25 t', { tam: 30 * ent(2.7), peso: 600 });
}
registrar({ seek, dibujar2d, altoRotulo: 1640, tamRotulo: 86,
  rotulos: () => { const d = D(); return [[0, '¿Y SI VENDES'], [0.6, 'DONDE MÁS PAGAN?'], [T_CORTE, `+${miles(d.camion)} €`], [1.9, 'EN TU CARTERA'],
    [3.1, 'MISMO CAMIÓN'], [3.8, 'OTRA LONJA'], [4.6, 'COMPARA GRATIS']]; },
  nota: () => D().nota });
await listo();
