// «Money-split» (skill money-split): lo que paga cada lonja por un camión de 25 t, en monedas que caen de un saco
// y se apilan en montones con su nombre. Cada moneda = 100 €; las de la diferencia (lo que paga de más la mejor lonja
// frente a la peor) son doradas y caen al final. Datos reales: los manda el robot en spec.datos.
// 0–1,2 s: el saco se vuelca sobre la mesa (plano general). Corte a 1,2: los montones de cerca, ya casi llenos.
// 1,9–6 s: caen las doradas sobre el montón de la que más paga y salen las cifras.
import { THREE, W, H, scene, camera, gl, registrar, listo, clamp, lerp, sstep, easeOut, easeIO, backOut, mulberry32, v3, gradTex, etiqueta, enPantalla, datos } from './base.js';

const D0 = { producto: 'TRIGO', filas: [['Salamanca', 6100], ['Segovia', 5850], ['León', 5825]], unidad: '€ por un camión de 25 t', nota: 'Precios publicados por cada lonja. Sin portes ni calidad.' };
const D = () => datos() || D0;
scene.background = gradTex([[0, '#3d4a44'], [0.5, '#6b7a70'], [1, '#c9b89a']]);
camera.fov = 34; camera.updateProjectionMatrix();
scene.add(new THREE.HemisphereLight(0xfff3e0, 0x4a3a2a, 1.1));
const sol = new THREE.DirectionalLight(0xfff1dc, 2.6); sol.position.set(-4, 7, 5); sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 30 }); sol.shadow.bias = -0.0004; scene.add(sol);

// mesa de madera
const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; { const g = cv.getContext('2d'); g.fillStyle = '#8a5f3a'; g.fillRect(0, 0, 512, 512);
  const r = mulberry32(4); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(60,35,18,${0.08 + r() * 0.18})`; g.lineWidth = 1 + r() * 3; g.beginPath(); const y = r() * 512; g.moveTo(0, y); g.bezierCurveTo(170, y + (r() - 0.5) * 30, 340, y + (r() - 0.5) * 30, 512, y + (r() - 0.5) * 20); g.stroke(); } }
const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(2, 2);
const mesa = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 5), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 })); mesa.position.y = -0.1; mesa.receiveShadow = true; scene.add(mesa);

// saco de arpillera con la boca hacia los montones
const saco = new THREE.Group(); saco.position.set(-2.0, 0, -1.1); scene.add(saco);
{ const arp = new THREE.MeshStandardMaterial({ color: 0xc8a96e, roughness: 1 });
  const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(0.6, 32, 24), arp); cuerpo.scale.set(1, 1.25, 0.9); cuerpo.position.y = 0.72; cuerpo.castShadow = true; saco.add(cuerpo);
  const boca = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.35, 24, 1, true), arp); boca.position.set(0, 1.55, 0); saco.add(boca);
  const cuerda = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 24), new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 })); cuerda.rotation.x = Math.PI / 2; cuerda.position.y = 1.45; saco.add(cuerda); }

// monedas: plata (100 € cada una) y oro (la diferencia)
const R = 0.15, GR = 0.036, VALOR = 200, ORO = 25, geo = new THREE.CylinderGeometry(R, R, GR, 40);
const plata = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.32, metalness: 0.3, emissive: 0x23272a }), oro = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3, metalness: 0.35, emissive: 0x3a2a00 });
const MAXM = 260, mPlata = new THREE.InstancedMesh(geo, plata, MAXM), mOro = new THREE.InstancedMesh(geo, oro, 80);
mPlata.frustumCulled = mOro.frustumCulled = false; mPlata.castShadow = mOro.castShadow = true; mPlata.receiveShadow = mOro.receiveShadow = true; scene.add(mPlata, mOro);
const X = [-0.42, 0.0, 0.42];
const miles = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
let plan = null;
function montar() {                                   // cuándo cae cada moneda y adónde (física: caída libre desde la boca del saco)
  const d = D(), filas = d.filas.slice(0, 3), minimo = Math.min(...filas.map(f => f[1]));
  const base = Math.floor(minimo / VALOR), r = mulberry32(7), lista = [];
  filas.forEach(([, total], k) => {
    const nPl = base, nOr = Math.round((total - minimo) / ORO);
    for (let i = 0; i < nPl; i++) lista.push({ k, i, oro: false, t0: 0.55 + (i / nPl) * 2.4 + k * 0.08 + r() * 0.05, rx: (r() - 0.5) * 0.02, rz: (r() - 0.5) * 0.02, gir: r() * 6 });
    for (let j = 0; j < nOr; j++) lista.push({ k, i: nPl + j, oro: true, t0: 3.1 + j * (2.2 / Math.max(nOr, 6)), rx: 0, rz: 0, gir: r() * 6 });
  });
  plan = { filas, lista, base };
}
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1);
const BOCA = v3(-1.6, 1.55, -1.1);
function seek(t) {
  if (!plan) montar();
  let np = 0, no = 0;
  for (const c of plan.lista) {
    const dest = v3(X[c.k] + c.rx, GR / 2 + c.i * GR * 0.98, c.rz), tc = t - c.t0;
    if (tc < 0) continue;
    const vuelo = 0.42, k = clamp(tc / vuelo);
    if (k < 1) {                                            // de la boca del saco al montón: parábola (gravedad) y giro
      p3.set(lerp(BOCA.x, dest.x, k), lerp(BOCA.y + 0.6, dest.y, k) + Math.sin(k * Math.PI) * 0.7 - 0.0, lerp(BOCA.z, dest.z, k));
      e.set(c.gir + tc * 9, 0, tc * 7);
    } else { p3.copy(dest); e.set(0, c.gir, 0); const rebote = Math.exp(-(tc - vuelo) * 14) * Math.sin((tc - vuelo) * 40) * 0.012; p3.y += Math.abs(rebote); }
    q.setFromEuler(e); m4.compose(p3, q, s3);
    if (c.oro) mOro.setMatrixAt(no++, m4); else mPlata.setMatrixAt(np++, m4);
  }
  mPlata.count = np; mOro.count = no; mPlata.instanceMatrix.needsUpdate = mOro.instanceMatrix.needsUpdate = true;
  saco.rotation.z = -easeIO((t - 0.2) / 0.5) * 1.15 + Math.sin(t * 3) * 0.02;
  // cámara: plano general hasta 1,2; corte a los montones, bajo y de cerca, que sube despacio
  if (t < 1.2) { camera.position.set(lerp(-0.2, 0.0, t / 1.2), 2.6, 5.6); camera.lookAt(-0.5, 0.7, -0.3); }
  else { const k = easeIO((t - 1.2) / 4.8); camera.position.set(lerp(1.1, 0.8, k), lerp(0.55, 0.9, k), lerp(3.2, 3.6, k)); camera.lookAt(0.05, lerp(0.55, 0.62, k), 0); }
}
function dibujar2d(g, t) {
  if (!plan) return;
  const d = D();
  if (t < 1.2) { etiqueta(g, W / 2, 1130, `UN CAMIÓN DE 25 t DE ${d.producto}`, { tam: 44 }); etiqueta(g, W / 2, 1200, 'Plata: 200 € · Oro: 25 €', { tam: 30, peso: 600, fondo: 'rgba(31,77,43,.9)', color: '#fff' }); return; }
  plan.filas.forEach(([lonja, total], k) => {
    const n = plan.lista.filter(c => c.k === k && t >= c.t0 + 0.42).length;
    const alto = v3(X[k], GR * (n + 2), 0), [x, y] = enPantalla(alto);
    const ent = backOut((t - 1.5 - k * 0.15) / 0.3, 1.4);
    if (ent <= 0) return;
    etiqueta(g, clamp(x, 150, W - 150), clamp(y - 70, 260, 1500), lonja.toUpperCase(), { tam: 40 * clamp(ent, 0, 1.1) });
    const cifra = t > 3.0 + k * 0.2 ? `${miles(total)} €` : '';
    if (cifra) etiqueta(g, clamp(x, 150, W - 150), clamp(y - 10, 320, 1560), cifra, { tam: 34, peso: 600, fondo: k === 0 ? 'rgba(181,118,44,.95)' : 'rgba(31,77,43,.9)', color: '#fff' });
  });
  if (t > 4.2) { const dif = plan.filas[0][1] - plan.filas[plan.filas.length - 1][1]; etiqueta(g, W / 2, 300, `+${miles(dif)} € EN ORO`, { tam: 48 * clamp(backOut((t - 4.2) / 0.3, 1.4), 0, 1.1), fondo: 'rgba(242,193,78,.96)' }); }
}
registrar({ seek, dibujar2d, rotulos: () => [[0, 'MISMO CAMIÓN'], [0.6, D().producto], [1.2, '¿QUIÉN PAGA MÁS?'], [3.2, 'LA DIFERENCIA'], [4.4, 'EN ORO']],
  nota: () => D().nota, altoRotulo: 1640, tamRotulo: 84 });
await listo();
