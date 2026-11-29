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
