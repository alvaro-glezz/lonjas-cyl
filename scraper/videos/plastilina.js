// «Plastilina» (skill zack-d-films): ¿y si te bebes la jarra entera de golpe? Rayos X: el estómago se llena,
// lo que sobra lo filtran los riñones y acaba en la vejiga. «A tu cultivo le pasa igual: riega lo que cabe».
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, sstep, easeOut, easeIn, easeIO, backOut, mulberry32, v3, gradTex } from './base.js';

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
// la jarra (vidrio con agua) en la mano derecha
const jarra = new THREE.Group(); brazos[1].mano.add(jarra); jarra.position.set(0.0, -0.5, 0.5); jarra.scale.setScalar(1.25); jarra.rotation.set(0, 0, 0);
const vidrio = new THREE.MeshStandardMaterial({ color: 0xd8f0ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false });
mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.35, 40, 1, true), vidrio, [0, 0.35, 0], [1, 1, 1], [0, 0, 0], jarra);
mesh(new THREE.TorusGeometry(0.28, 0.055, 12, 30, Math.PI), vidrio, [0.42, 0.35, 0], [1, 1, 1], [0, 0, -Math.PI / 2], jarra);
const aguaJ = mesh(new THREE.CylinderGeometry(0.39, 0.35, 1, 40), M(0x3f98e6, 0.1, { emissive: 0x0d3f78, emissiveIntensity: 0.3 }), [0, 0, 0], [1, 1, 1], [0, 0, 0], jarra);
// chorro al beber (y gotas por el impacto)
const chorro = mesh(new THREE.CylinderGeometry(0.06, 0.09, 1, 16), M(0x6db6f0, 0.1, { transparent: true, opacity: 0.85 }), [0, 0, 0], [1, 1, 1], [0, 0, 0], scene);

// ---------- rayos X: piel translúcida verde azulada y órganos ----------
const capaXr = new THREE.ShaderMaterial({ uniforms: { uXr: { value: 0 } }, transparent: true, depthWrite: false,
  vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'uniform float uXr; varying vec3 vN; varying vec3 vV; void main(){ float fr = clamp(1.0-abs(dot(normalize(vN),normalize(vV))),0.,1.); vec3 c = mix(vec3(0.01,0.07,0.09), vec3(0.2,0.75,0.85), pow(fr,1.6)); gl_FragColor = vec4(c, uXr*(0.86+0.14*fr)); }' });
const torsoXr = new THREE.Mesh(torsoGeo, capaXr); torsoXr.position.copy(torso.position); torsoXr.scale.copy(torso.scale); torsoXr.renderOrder = 1; hombre.add(torsoXr);
const organo = (c, e = 0.35) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: e, transparent: true, opacity: 0, depthWrite: false });
const organos = new THREE.Group(); organos.position.set(0, 0, 0.25); hombre.add(organos);
const mEst = organo(0xf0b8a8), mRin = organo(0xd9876f), mVej = organo(0xf0c2b0), mAgua = organo(0x3fa2ff, 0.8), mHueso = organo(0xf6e3c2, 0.3);
const est = mesh(SPH, mEst, [-0.45, 3.15, 0.2], [0.85, 0.6, 0.45], [0, 0, -0.5], organos); est.renderOrder = 2;
const estAgua = mesh(SPH, mAgua, [-0.45, 3.15, 0.2], [0.8, 0.55, 0.42], [0, 0, -0.5], organos); estAgua.renderOrder = 3;
const rinones = [-1, 1].map((sx) => { const r = mesh(SPH, mRin, [sx * 0.85, 2.15, -0.25], [0.26, 0.42, 0.22], [0, 0, sx * 0.2], organos); r.renderOrder = 2; return r; });
const vejiga = mesh(SPH, mVej, [0, 0.75, 0.3], [0.48, 0.4, 0.38], [0, 0, 0], organos); vejiga.renderOrder = 2;
const vejAgua = mesh(SPH, mAgua, [0, 0.72, 0.3], [0.44, 0.36, 0.34], [0, 0, 0], organos); vejAgua.renderOrder = 3;
organos.traverse((o) => { o.castShadow = false; });
const columna = []; for (let i = 0; i < 12; i++) { const v = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 20), mHueso, [0, 0.6 + i * 0.32, -0.45], [1, 1, 1], [0, 0, 0], organos); v.renderOrder = 2; columna.push(v); }
const costillas = []; for (let i = 0; i < 5; i++) { const c = mesh(new THREE.TorusGeometry(1.35 - i * 0.04, 0.05, 8, 48, Math.PI * 1.25), mHueso, [0, 3.95 - i * 0.32, -0.2], [1, 1, 0.55], [Math.PI / 2 + 0.25, 0, -Math.PI * 0.12], organos); c.renderOrder = 2; costillas.push(c); }
// conductos con agua que corre: estómago → riñones → vejiga
const flujo = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 8; const g = c.getContext('2d'); for (let x = 0; x < 128; x++) { const k = 0.5 + 0.5 * Math.sin(x / 128 * Math.PI * 8); g.fillStyle = `rgb(${60 + 120 * k},${170 + 70 * k},255)`; g.fillRect(x, 0, 1, 8); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
const mFlujo = new THREE.MeshBasicMaterial({ map: flujo, transparent: true, opacity: 0, depthWrite: false });
const conductos = [[v3(-0.3, 2.7, 0.15), v3(-0.6, 2.4, -0.1), v3(-0.85, 2.3, -0.25)], [v3(-0.2, 2.75, 0.15), v3(0.4, 2.45, -0.1), v3(0.85, 2.3, -0.25)],
  [v3(-0.85, 1.85, -0.2), v3(-0.5, 1.2, 0.1), v3(-0.12, 0.95, 0.3)], [v3(0.85, 1.85, -0.2), v3(0.5, 1.2, 0.1), v3(0.12, 0.95, 0.3)]]
  .map((pts) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.06, 10), mFlujo); m.renderOrder = 4; organos.add(m); return m; });
// anillos rojos que estallan desde la vejiga
const anilloTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = 'rgba(255,40,60,1)'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 110, 0, 6.3); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const anillos = []; for (let k = 0; k < 4; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: anilloTex, transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 9; scene.add(s); anillos.push(s); }
// líneas de impacto al tragar (0,85 s)
const lineasImp = []; for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })); scene.add(m); lineasImp.push({ m, a: k / 7 * Math.PI * 2 }); }

const T_TRAGO = 0.85, T_CORTE = 1.2;
const _p = new THREE.Vector3();
function seek(t) {
  const corte = t >= T_CORTE;
  // brazo derecho: sube la jarra a la boca y bebe; después de la radiografía la baja
  const R = brazos[1], L = brazos[0];
  const sube = easeIO(t / 0.6) * (1 - easeIO((t - 3.6) / 0.6));
  R.hombro.rotation.order = 'YXZ'; R.hombro.rotation.set(-2.0 * sube, -0.8 * sube, 0.12 * (1 - sube)); R.codo.rotation.set(-1.45 * sube, 0, 0); R.mano.rotation.set(0.3 * sube, 0, 0);
  jarra.rotation.set(lerp(0, -0.2, sube) + (t > 0.6 && t < 3.6 ? -0.9 * easeOut((t - 0.6) / 0.3) : 0), 0, -Math.PI / 2 * sube * 0.0);
  L.hombro.rotation.set(0.05 * Math.sin(t * 2), 0, -0.12); L.codo.rotation.set(-0.25, 0, 0);
  const queda = clamp(1 - easeIn((t - 0.6) / 1.0)); aguaJ.scale.y = Math.max(0.02, queda * 1.2); aguaJ.position.y = -0.3 + 0.6 * queda;
  // cabeza: echa atrás al beber, ojos como platos con la radiografía, sonrisa al final
  cabezaPiv.rotation.x = -0.35 * sube * (t < 3.6 ? 1 : 0.5) + (t > T_TRAGO && t < 1.0 ? 0.06 * Math.sin(t * 60) : 0);
  const abre = t < 3.6 ? 0.6 + 0.4 * Math.sin(t * 9) * (t > 0.6 ? 1 : 0) : 0.2; bocaM.scale.set(0.15, 0.03 + 0.06 * abre * sube, 0.08);
  const sorpresa = sstep(T_CORTE, 1.45, t) * (1 - sstep(3.2, 3.6, t));
  for (const o of ojos) o.scale.setScalar(1 + 0.35 * sorpresa);
  for (const p of parpados) p.rotation.x = lerp(-0.55, -1.25, sorpresa) + (Math.abs(((t + 0.3) % 2.2) - 1.1) < 0.05 ? 1.0 : 0);
  cejas.forEach((c, i) => { c.position.y = 0.42 + 0.12 * sorpresa; c.rotation.z = Math.PI / 2 + (i ? -1 : 1) * 0.15 * (sstep(4.4, 4.8, t)); });
  hombre.rotation.y = 0.12 * Math.sin(t * 0.8);
  // chorro: de la jarra a la boca mientras bebe
  chorro.visible = !corte && t > 0.62;
  if (chorro.visible) { jarra.getWorldPosition(_p); const boca = new THREE.Vector3(); bocaM.getWorldPosition(boca); const mid = _p.clone().add(boca).multiplyScalar(0.5);
    chorro.position.copy(mid); chorro.lookAt(boca); chorro.rotateX(Math.PI / 2); chorro.scale.set(1, Math.max(0.05, _p.distanceTo(boca) * 0.8), 1); }
  // líneas de impacto alrededor de la cabeza al tragar
  const imp = clamp(1 - (t - T_TRAGO) / 0.25); const cab = new THREE.Vector3(); cabeza.getWorldPosition(cab);
  for (const l of lineasImp) { l.m.visible = !corte && t > T_TRAGO && imp > 0; const r = 1.4 + (1 - imp) * 0.5; l.m.position.set(cab.x + Math.cos(l.a) * r, cab.y + Math.sin(l.a) * r * 1.1, cab.z + 0.5); l.m.rotation.z = l.a - Math.PI / 2; l.m.material.opacity = imp; }
  // radiografía
  const xr = sstep(T_CORTE, T_CORTE + 0.08, t) * (1 - sstep(3.5, 4.1, t));
  capaXr.uniforms.uXr.value = xr; torso.visible = xr < 0.98;
  for (const m of [mEst, mRin, mVej, mHueso]) m.opacity = 0.85 * xr;
  mAgua.opacity = 0.9 * xr; mFlujo.opacity = xr * sstep(1.9, 2.2, t);
  const llena = easeOut((t - T_CORTE) / 0.6); estAgua.scale.set(0.8 * llena, 0.55 * llena, 0.42 * llena);
  flujo.offset.x = -t * 1.5;
  const vej = easeOut((t - 2.3) / 1.0); vejAgua.scale.set(0.44 * Math.max(0.05, vej), 0.36 * Math.max(0.05, vej), 0.34 * Math.max(0.05, vej));
  vejiga.scale.set(0.48 + 0.06 * vej, 0.4 + 0.05 * vej, 0.38);
  vejiga.getWorldPosition(_p);
  anillos.forEach((s, k) => { const u = t - 2.6 - k * 0.22; s.visible = xr > 0.1 && u > 0 && u < 0.9; s.position.copy(_p); s.position.z += 0.8; s.scale.setScalar(0.5 + u * 3.2); s.material.opacity = clamp(1 - u / 0.9) * xr; });
  // cámara: plano medio y, tras el corte, primer plano del tronco
  if (!corte) { const k = t / T_CORTE; camera.position.set(lerp(1.0, 0.75, k), 5.4, lerp(14, 13.2, k)); camera.lookAt(0, 4.5, 0.3);
    if (t >= T_TRAGO) { const s = Math.exp(-(t - T_TRAGO) * 16); camera.position.x += 0.1 * s * Math.sin(t * 90); camera.position.y += 0.07 * s * Math.cos(t * 77); } }
  else { const k = easeIO((t - T_CORTE) / (6 - T_CORTE)); camera.position.set(lerp(0.4, 0.8, k), lerp(4.2, 4.6, k), lerp(10.5, 11.8, k)); camera.lookAt(lerp(0.1, 0.2, k), lerp(3.0, 4.4, k), 0); }
}
registrar({ seek, rotulos: [[0, '¿TODA LA JARRA'], [0.6, 'DE GOLPE?'], [T_CORTE, 'NO CABE'], [1.9, 'LO QUE SOBRA'], [2.6, 'SE VA'], [3.6, 'A TU CULTIVO'], [4.3, 'LE PASA IGUAL'], [5.0, 'RIEGA LO QUE CABE']] });
organos.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
await listo();
