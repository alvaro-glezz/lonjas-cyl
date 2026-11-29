/* Visor 3D del relieve y simulación de lluvia/escorrentía (three.js, vendorizado en ./vendor/three).
   crearVisor(contenedor, { rejilla, h, masc, textura: HTMLCanvasElement }) → { exageracion, lluvia, intensidad, velocidad,
   reiniciarCamara, vaciarAgua, destruir }. Las gotas caen, se posan sobre la malla y bajan siguiendo la pendiente;
   donde se paran se acumula agua (posibles encharcamientos). */
import * as THREE from "./vendor/three/three.module.min.js";
import { OrbitControls } from "./vendor/three/OrbitControls.js";
import { celdaM } from "./analisis.js";

export function webglDisponible() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

export function crearVisor(contenedor, { rejilla, h, masc, textura, riego = null }) {
  // riego: { peso: Float32Array (mm/h por celda), escorre: Float32Array (0–1), goteo: bool } → el agua sale del sistema de riego, no del cielo
  const { cols, rows } = rejilla, { dx, dy } = celdaM(rejilla);
  const ancho = dx * (cols - 1), alto = dy * (rows - 1);           // distancia entre los centros de las celdas de los bordes
  let min = Infinity, max = -Infinity;
  for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  const desnivel = Math.max(0.5, max - min), lado = Math.max(ancho, alto);
  const estado = { exag: Math.min(8, Math.max(1.5, lado / desnivel / 6)), lluvia: false, intensidad: 1500, velocidad: 1 };

  /* ── Escena ── */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x0f1714);
  contenedor.appendChild(renderer.domElement);
  const escena = new THREE.Scene();
  escena.fog = new THREE.Fog(0x0f1714, lado * 3, lado * 7);
  const camara = new THREE.PerspectiveCamera(45, 1, Math.max(0.5, lado / 2000), lado * 20);
  const controles = new OrbitControls(camara, renderer.domElement);
  controles.enableDamping = true; controles.maxPolarAngle = Math.PI * 0.48; controles.minDistance = lado * 0.08; controles.maxDistance = lado * 5;
  escena.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.6));
  const sol = new THREE.DirectionalLight(0xffffff, 1.6);
  sol.position.set(-lado, lado * 1.2, -lado * 0.6);
  escena.add(sol);

  /* ── Malla del terreno ── */
  const n = cols * rows, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), indices = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    pos[k * 3] = (i / (cols - 1) - 0.5) * ancho; pos[k * 3 + 2] = (j / (rows - 1) - 0.5) * alto;
    uv[k * 2] = i / (cols - 1); uv[k * 2 + 1] = 1 - j / (rows - 1);
    if (i < cols - 1 && j < rows - 1) indices.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const tex = new THREE.CanvasTexture(textura);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const matTerreno = new THREE.MeshLambertMaterial({ map: tex });
  const terreno = new THREE.Mesh(geo, matTerreno);
  escena.add(terreno);

  /* ── Lámina de agua acumulada (color por vértice con transparencia) ── */
  const agua = new Float32Array(n);
  const geoAgua = new THREE.BufferGeometry();
  const posAgua = new Float32Array(n * 3), colAgua = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) colAgua.set([0.25, 0.55, 1, 0], k * 4);
  geoAgua.setAttribute("position", new THREE.BufferAttribute(posAgua, 3));
  geoAgua.setAttribute("color", new THREE.BufferAttribute(colAgua, 4));
  geoAgua.setIndex(indices);
  const matAgua = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const lamina = new THREE.Mesh(geoAgua, matAgua);
  escena.add(lamina);

  const alturaEn = (x, z) => {                    // x, z en metros desde la esquina noroeste; altura real (m)
    const fi = Math.min(cols - 1.001, Math.max(0, x / ancho * (cols - 1))), fj = Math.min(rows - 1.001, Math.max(0, z / alto * (rows - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * cols + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + cols] * (1 - u) + h[k + cols + 1] * u) * v;
  };
  const yVisual = hr => (hr - min) * estado.exag;

  function aplicarExageracion() {
    for (let k = 0; k < n; k++) { pos[k * 3 + 1] = yVisual(h[k]); posAgua[k * 3] = pos[k * 3]; posAgua[k * 3 + 2] = pos[k * 3 + 2]; posAgua[k * 3 + 1] = pos[k * 3 + 1] + lado / 1500; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    geoAgua.attributes.position.needsUpdate = true; geoAgua.computeBoundingSphere();
  }
  aplicarExageracion();

  /* ── Gotas ── */
  const MAX = 6000;
  const px = new Float32Array(MAX), pz = new Float32Array(MAX), py = new Float32Array(MAX), vx = new Float32Array(MAX), vz = new Float32Array(MAX);
  const quieta = new Float32Array(MAX), cayendo = new Uint8Array(MAX), vida = new Float32Array(MAX);
  const segs = new Float32Array(MAX * 6);
  const geoGotas = new THREE.BufferGeometry();
  geoGotas.setAttribute("position", new THREE.BufferAttribute(segs, 3));
  geoGotas.setDrawRange(0, 0);
  const matGotas = new THREE.LineBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.9 });
  const gotas = new THREE.LineSegments(geoGotas, matGotas);
  gotas.frustumCulled = false;
  escena.add(gotas);

  const dentroIdx = []; for (let k = 0; k < n; k++) if (masc[k]) dentroIdx.push(k);
  let acumulado = null, celdasRiego = null;                       // reparto de gotas proporcional a la lámina aplicada
  if (riego) {
    celdasRiego = []; const pesos = [];
    for (let k = 0; k < n; k++) if (riego.peso[k] > 0) { celdasRiego.push(k); pesos.push(riego.peso[k]); }
    acumulado = new Float64Array(pesos.length);
    pesos.reduce((s, w, i) => (acumulado[i] = s + w), 0);
  }
  const elegirCelda = () => {
    if (celdasRiego && celdasRiego.length) {
      const r = Math.random() * acumulado[acumulado.length - 1];
      let lo = 0, hi = acumulado.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (acumulado[m] < r) lo = m + 1; else hi = m; }
      return celdasRiego[lo];
    }
    return dentroIdx.length ? dentroIdx[(Math.random() * dentroIdx.length) | 0] : (Math.random() * n) | 0;
  };
  const celdaDe = p => Math.min(rows - 1, Math.max(0, Math.round(pz[p] / alto * (rows - 1)))) * cols + Math.min(cols - 1, Math.max(0, Math.round(px[p] / ancho * (cols - 1))));
  const nacer = (p, arriba = true) => {
    const k = elegirCelda();
    if (riego && riego.goteo) arriba = false;
    px[p] = Math.min(ancho, Math.max(0, ((k % cols) + Math.random() - 0.5) / (cols - 1) * ancho));
    pz[p] = Math.min(alto, Math.max(0, (Math.floor(k / cols) + Math.random() - 0.5) / (rows - 1) * alto));
    py[p] = arriba ? desnivel * (1 + Math.random() * 1.5) : 0;
    vx[p] = vz[p] = 0; quieta[p] = 0; vida[p] = 0; cayendo[p] = arriba ? 1 : 0;
  };
  for (let p = 0; p < MAX; p++) nacer(p, true);

  function pasoGotas(dt) {
    const activos = Math.min(MAX, estado.intensidad), g = 9.8 * estado.velocidad, roce = Math.pow(0.12, dt);
    const caida = desnivel * 1.6 * estado.velocidad;
    for (let p = 0; p < activos; p++) {
      const k6 = p * 6;
      if (cayendo[p]) {
        py[p] -= caida * dt;
        if (py[p] <= 0) {
          py[p] = 0; cayendo[p] = 0;
          if (riego) {                                              // se infiltra donde cae salvo lo que excede la infiltración
            const kc = celdaDe(p);
            if (Math.random() >= riego.escorre[kc]) { agua[kc] += 0.05; nacer(p, true); segs.fill(0, k6, k6 + 6); continue; }
          }
        }
        const yb = yVisual(alturaEn(px[p], pz[p]));
        const x = px[p] - ancho / 2, z = pz[p] - alto / 2, y = yb + py[p] * estado.exag;
        segs.set([x, y + desnivel * 0.08 * estado.exag, z, x, y, z], k6);
        continue;
      }
      if (riego && riego.goteo) { const kc = celdaDe(p); agua[kc] += 0.03; nacer(p, false); segs.fill(0, k6, k6 + 6); continue; }
      const e = Math.max(dx, dy);
      const gx = (alturaEn(px[p] + e, pz[p]) - alturaEn(px[p] - e, pz[p])) / (2 * e);
      const gz = (alturaEn(px[p], pz[p] + e) - alturaEn(px[p], pz[p] - e)) / (2 * e);
      vx[p] = (vx[p] - gx * g * dt * 40) * roce; vz[p] = (vz[p] - gz * g * dt * 40) * roce;
      const vel = Math.hypot(vx[p], vz[p]);
      const ox = px[p], oz = pz[p];
      px[p] += vx[p] * dt * 4; pz[p] += vz[p] * dt * 4; vida[p] += dt;
      const i = Math.round(px[p] / ancho * (cols - 1)), j = Math.round(pz[p] / alto * (rows - 1)), kc = Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i));
      const fuera = px[p] < 0 || pz[p] < 0 || px[p] > ancho || pz[p] > alto;
      agua[kc] += 0.004;
      quieta[p] = vel < dx * 0.05 ? quieta[p] + dt : 0;
      if (fuera || quieta[p] > 0.6 || vida[p] > 25) { if (!fuera) agua[kc] += 0.5; nacer(p, true); segs.fill(0, k6, k6 + 6); continue; }
      const off = lado / 900;
      segs.set([ox - ancho / 2, yVisual(alturaEn(ox, oz)) + off, oz - alto / 2, px[p] - ancho / 2, yVisual(alturaEn(px[p], pz[p])) + off, pz[p] - alto / 2], k6);
    }
    geoGotas.setDrawRange(0, activos * 2);
    geoGotas.attributes.position.needsUpdate = true;
  }

  let cuadro = 0;
  function pintarAgua() {
    let tope = 0.0001;
    for (let k = 0; k < n; k++) { agua[k] *= 0.9985; if (agua[k] > tope) tope = agua[k]; }
    const escala = Math.max(1.5, tope * 0.6);
    for (let k = 0; k < n; k++) colAgua[k * 4 + 3] = Math.min(0.85, agua[k] / escala);
    geoAgua.attributes.color.needsUpdate = true;
  }

  /* ── Bucle, tamaño y cámara ── */
  function reiniciarCamara() {
    const medio = yVisual(min + desnivel / 2);
    camara.position.set(-lado * 0.15, medio + lado * 0.75, lado * 0.95);
    controles.target.set(0, medio, 0);
    controles.update();
  }
  function ajustar() {
    const w = Math.max(1, contenedor.clientWidth), hh = Math.max(1, contenedor.clientHeight);
    renderer.setSize(w, hh, false);
    camara.aspect = w / hh; camara.updateProjectionMatrix();
  }
  const observador = new ResizeObserver(ajustar);
  observador.observe(contenedor);
  ajustar(); reiniciarCamara();

  let raf = 0, antes = performance.now(), vivo = true;
  function bucle(t) {
    if (!vivo) return;
    raf = requestAnimationFrame(bucle);
    const dt = Math.min(0.05, (t - antes) / 1000); antes = t;
    if (estado.lluvia) pasoGotas(dt);
    if (estado.lluvia && ++cuadro % 6 === 0) pintarAgua();
    controles.update();
    renderer.render(escena, camara);
  }
  raf = requestAnimationFrame(bucle);
  const alVolverVisible = () => { antes = performance.now(); };
  document.addEventListener("visibilitychange", alVolverVisible);

  return {
    get exageracion() { return estado.exag; },
    set exageracion(v) { estado.exag = Math.min(20, Math.max(0.5, Number(v) || 1)); aplicarExageracion(); },
    set lluvia(v) { estado.lluvia = !!v; if (!v) geoGotas.setDrawRange(0, 0); },
    get lluvia() { return estado.lluvia; },
    set intensidad(v) { estado.intensidad = Math.min(MAX, Math.max(50, Number(v) || 1000)); },
    set velocidad(v) { estado.velocidad = Math.min(4, Math.max(0.1, Number(v) || 1)); },
    reiniciarCamara,
    vaciarAgua() { agua.fill(0); for (let p = 0; p < MAX; p++) nacer(p, true); pintarAgua(); },
    destruir() {
      vivo = false;
      cancelAnimationFrame(raf);
      observador.disconnect();
      document.removeEventListener("visibilitychange", alVolverVisible);
      controles.dispose();
      for (const o of [geo, geoAgua, geoGotas, matTerreno, matAgua, matGotas, tex]) o.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
