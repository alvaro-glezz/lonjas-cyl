/* Capa de geometría: polígonos en [lon, lat] (grados ETRS89/WGS84), área, perímetro, validación y máscara de la malla. */

const R = 6378137;
const rad = g => g * Math.PI / 180;

/** Área geodésica aproximada de un anillo [[lon,lat],…] en m² (misma fórmula que Leaflet.draw / Google). */
export function area(anillo) {
  if (!anillo || anillo.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < anillo.length; i++) {
    const [x1, y1] = anillo[i], [x2, y2] = anillo[(i + 1) % anillo.length];
    s += rad(x2 - x1) * (2 + Math.sin(rad(y1)) + Math.sin(rad(y2)));
  }
  return Math.abs(s * R * R / 2);
}

/** Distancia en metros entre dos puntos [lon, lat] (haversine). */
export function distancia([x1, y1], [x2, y2]) {
  const dLat = rad(y2 - y1), dLon = rad(x2 - x1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(y1)) * Math.cos(rad(y2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function perimetro(anillo) {
  let p = 0;
  for (let i = 0; i < anillo.length; i++) p += distancia(anillo[i], anillo[(i + 1) % anillo.length]);
  return p;
}

/** ¿Está el punto [x,y] dentro del anillo? (regla par-impar) */
export function dentro([x, y], anillo) {
  let d = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
  }
  return d;
}

function cortan(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** ¿Se cruzan dos lados no contiguos del anillo? */
export function autointersecta(anillo) {
  const n = anillo.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (cortan(anillo[i], anillo[(i + 1) % n], anillo[j], anillo[(j + 1) % n])) return true;
  }
  return false;
}

export const LIMITES = { minM2: 100, maxLadoM: 4000, maxVertices: 5000 };

/** Devuelve un texto de error o "" si el polígono se puede analizar. */
export function validar(anillo) {
  if (!Array.isArray(anillo) || anillo.length < 3) return "El polígono necesita al menos 3 puntos.";
  if (anillo.length > LIMITES.maxVertices) return "El polígono tiene demasiados vértices.";
  if (!anillo.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return "Hay coordenadas no válidas.";
  if (autointersecta(anillo)) return "Los lados del polígono se cruzan: mueve algún vértice.";
  const a = area(anillo);
  if (a < LIMITES.minM2) return `Zona demasiado pequeña (${Math.round(a)} m²; mínimo ${LIMITES.minM2} m²).`;
  const { ancho, alto } = lados(caja(anillo));
  if (ancho > LIMITES.maxLadoM || alto > LIMITES.maxLadoM) return `Zona demasiado grande: máximo ${LIMITES.maxLadoM / 1000} km de lado.`;
  return "";
}

/** Caja [w, s, e, n] del anillo con un margen relativo. */
export function caja(anillo, margen = 0) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of anillo) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  const mx = (e - w) * margen, my = (n - s) * margen;
  return [w - mx, s - my, e + mx, n + my];
}

/** Ancho y alto en metros de una caja. */
export function lados([w, s, e, n]) {
  const lat = rad((s + n) / 2);
  return { ancho: (e - w) * 111320 * Math.cos(lat), alto: (n - s) * 110574 };
}

/** Columnas y filas para la malla: celdas de 5 m o más, máximo 256 por lado. */
export function tamanoMalla(cj, celdaMin = 5, maxCeldas = 256) {
  const { ancho, alto } = lados(cj);
  const celda = Math.max(celdaMin, Math.max(ancho, alto) / maxCeldas);
  return { cols: Math.max(8, Math.min(maxCeldas, Math.round(ancho / celda))), rows: Math.max(8, Math.min(maxCeldas, Math.round(alto / celda))), celda };
}

/** Centro de la celda (i, j) en [lon, lat]; la fila 0 es la del norte. */
export function centroCelda(rejilla, i, j) {
  const [w, s, e, n] = rejilla.caja;
  return [w + (i + 0.5) * (e - w) / rejilla.cols, n - (j + 0.5) * (n - s) / rejilla.rows];
}

/** Uint8Array con 1 en las celdas cuyo centro cae dentro del anillo. */
export function mascara(rejilla, anillo) {
  const m = new Uint8Array(rejilla.cols * rejilla.rows);
  for (let j = 0; j < rejilla.rows; j++) for (let i = 0; i < rejilla.cols; i++)
    if (dentro(centroCelda(rejilla, i, j), anillo)) m[j * rejilla.cols + i] = 1;
  return m;
}

export const formatoArea = m2 => m2 >= 10000
  ? `${(m2 / 10000).toLocaleString("es-ES", { maximumFractionDigits: 2 })} ha`
  : `${Math.round(m2).toLocaleString("es-ES")} m²`;

/** Quita vértices sobrantes (Douglas-Peucker) con una tolerancia en metros. Los recintos SIGPAC traen cientos de puntos casi alineados. */
export function simplificar(anillo, tolM = 0.5) {
  if (!anillo || anillo.length <= 4) return anillo;
  const lat0 = anillo[0][1] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110574;
  const p = anillo.map(([x, y]) => [x * kx, y * ky]);
  const guardar = new Uint8Array(p.length);
  const dist = (q, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
  };
  // se parte en dos tramos por el vértice más lejano al primero, para que el anillo cerrado no degenere
  let lejos = 1;
  for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) > Math.hypot(p[lejos][0] - p[0][0], p[lejos][1] - p[0][1])) lejos = i;
  const pila = [[0, lejos], [lejos, p.length]];
  guardar[0] = guardar[lejos] = 1;
  while (pila.length) {
    const [a, b] = pila.pop(), pb = p[b % p.length];
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) { const d = dist(p[i], p[a], pb); if (d > max) { max = d; idx = i; } }
    if (idx >= 0 && max > tolM) { guardar[idx] = 1; pila.push([a, idx], [idx, b]); }
  }
  const r = anillo.filter((_, i) => guardar[i]);
  return r.length >= 3 ? r : anillo;
}

/** Simplifica lo justo para que el contorno se pueda editar a mano (≤ maxV vértices). */
export function paraEditar(anillo, maxV = 150) {
  let r = anillo;
  for (const tol of [0.25, 0.5, 1, 2]) {
    r = simplificar(anillo, tol);
    if (r.length <= maxV && !autointersecta(r)) return r;
  }
  return autointersecta(r) ? anillo : r;
}
