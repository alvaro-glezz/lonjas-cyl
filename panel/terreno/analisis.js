/* Capa de análisis/visualización: estadísticas, colores, curvas de nivel, pendientes y drenaje (D8) sobre la malla.
   La malla va por filas desde el norte: índice = fila * cols + columna. */
import { lados, centroCelda } from "./geometria.js";

/** Alturas sin huecos: rellena los «null» con la media de sus vecinos (o la media general). */
export function alturasLlenas(rejilla) {
  const { cols, rows, alturas } = rejilla;
  const h = new Float32Array(cols * rows);
  let suma = 0, n = 0;
  const hueco = new Uint8Array(h.length);
  alturas.forEach((v, i) => { if (v === null || !Number.isFinite(v)) hueco[i] = 1; else { h[i] = v; suma += v; n++; } });
  if (!n) throw new Error("La malla no tiene ninguna altura válida.");
  const media = suma / n;
  for (let pasada = 0; pasada < 6; pasada++) {
    let quedan = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      if (!hueco[k]) continue;
      let s = 0, c = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = i + di, y = j + dj;
        if (x >= 0 && y >= 0 && x < cols && y < rows && !hueco[y * cols + x]) { s += h[y * cols + x]; c++; }
      }
      if (c) { h[k] = s / c; hueco[k] = 0; } else quedan++;
    }
    if (!quedan) break;
  }
  hueco.forEach((v, k) => { if (v) h[k] = media; });
  return h;
}

/** Tamaño de celda en metros (dx, dy). */
export function celdaM(rejilla) {
  const { ancho, alto } = lados(rejilla.caja);
  return { dx: ancho / rejilla.cols, dy: alto / rejilla.rows };
}

/** Pendiente en % de cada celda (diferencias centradas). */
export function pendientes(h, rejilla) {
  const { cols, rows } = rejilla, { dx, dy } = celdaM(rejilla);
  const p = new Float32Array(cols * rows);
  const at = (i, j) => h[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * dx), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * dy);
    p[j * cols + i] = Math.hypot(gx, gy) * 100;
  }
  return p;
}

/** Mínimo, máximo, media y pendiente media dentro de la máscara. Las celdas sin dato real no cuentan. */
export function estadisticas(rejilla, h, masc, pend) {
  let min = Infinity, max = -Infinity, suma = 0, n = 0, sp = 0;
  for (let k = 0; k < h.length; k++) {
    if (!masc[k] || rejilla.alturas[k] === null) continue;
    const v = h[k];
    if (v < min) min = v; if (v > max) max = v;
    suma += v; sp += pend[k]; n++;
  }
  if (!n) return null;
  return { min, max, media: suma / n, desnivel: max - min, pendienteMedia: sp / n, celdas: n };
}

/* ───────── Colores ───────── */

const RAMPA_ELEV = [[0, [44, 123, 182]], [0.25, [0, 166, 202]], [0.45, [0, 204, 130]], [0.65, [244, 230, 66]], [0.82, [244, 109, 67]], [1, [165, 0, 38]]];
const RAMPA_PEND = [[0, [26, 152, 80]], [0.3, [166, 217, 106]], [0.5, [255, 255, 191]], [0.7, [253, 174, 97]], [1, [215, 25, 28]]];

function rampa(stops, t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (t - a) / (b - a || 1);
    return ca.map((c, k) => Math.round(c + (cb[k] - c) * f));
  }
  return stops.at(-1)[1];
}
export const colorElevacion = t => rampa(RAMPA_ELEV, t);
export const colorPendiente = t => rampa(RAMPA_PEND, t);
export const degradadoCss = modo => `linear-gradient(90deg, ${(modo === "pendiente" ? RAMPA_PEND : RAMPA_ELEV).map(([t, c]) => `rgb(${c}) ${t * 100}%`).join(", ")})`;

/** Lienzo (cols × rows) con los valores coloreados dentro de la máscara y transparente fuera. */
export function lienzoCalor(rejilla, valores, masc, min, max, color, nivel = null, h = null) {
  const c = document.createElement("canvas");
  c.width = rejilla.cols; c.height = rejilla.rows;
  const ctx = c.getContext("2d"), img = ctx.createImageData(c.width, c.height);
  const rango = max - min || 1;
  for (let k = 0; k < valores.length; k++) {
    if (!masc[k]) continue;
    let rgb = color((valores[k] - min) / rango);
    if (nivel !== null && h && h[k] <= nivel) rgb = [30, 90, 220];               // bajo el nivel de agua elegido
    img.data.set([...rgb, 255], k * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ───────── Curvas de nivel (marching squares) ───────── */

/** Paso «redondo» para que salgan entre ~8 y ~25 curvas. */
export function pasoCurvas(desnivel) {
  for (const p of [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50]) if (desnivel / p <= 25) return p;
  return 100;
}

/** Segmentos [[lat,lon],[lat,lon]] de cada curva; «mayores» = cada 5 pasos. */
export function curvas(rejilla, h, masc, paso) {
  const { cols, rows } = rejilla, menores = [], mayores = [];
  let min = Infinity, max = -Infinity;
  for (let k = 0; k < h.length; k++) if (masc[k]) { min = Math.min(min, h[k]); max = Math.max(max, h[k]); }
  if (!Number.isFinite(min) || paso <= 0) return { menores, mayores };
  const ll = (x, y) => { const [lon, lat] = centroCelda(rejilla, x, y); return [lat, lon]; };
  for (let nivel = Math.ceil(min / paso) * paso; nivel <= max; nivel += paso) {
    const destino = Math.abs(nivel / paso / 5 - Math.round(nivel / paso / 5)) < 1e-6 ? mayores : menores;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols + 1, d = a + cols;
      if (!(masc[a] && masc[b] && masc[c] && masc[d])) continue;
      const v = [h[a], h[b], h[c], h[d]];
      const caso = (v[0] > nivel ? 8 : 0) | (v[1] > nivel ? 4 : 0) | (v[2] > nivel ? 2 : 0) | (v[3] > nivel ? 1 : 0);
      if (caso === 0 || caso === 15) continue;
      const t = (p, q) => (nivel - p) / (q - p);
      const arriba = () => ll(i + t(v[0], v[1]), j), dcha = () => ll(i + 1, j + t(v[1], v[2]));
      const abajo = () => ll(i + t(v[3], v[2]), j + 1), izq = () => ll(i, j + t(v[0], v[3]));
      const pares = {
        1: [[izq, abajo]], 2: [[abajo, dcha]], 3: [[izq, dcha]], 4: [[arriba, dcha]], 5: [[izq, arriba], [abajo, dcha]], 6: [[arriba, abajo]],
        7: [[izq, arriba]], 8: [[izq, arriba]], 9: [[arriba, abajo]], 10: [[izq, abajo], [arriba, dcha]], 11: [[arriba, dcha]], 12: [[izq, dcha]],
        13: [[abajo, dcha]], 14: [[izq, abajo]],
      }[caso];
      for (const [p, q] of pares) destino.push([p(), q()]);
    }
  }
  return { menores, mayores };
}

/* ───────── Recorrido del agua por la superficie (D8) ─────────
   Ojo: es escorrentía superficial siguiendo la pendiente, NO el drenaje profundo del suelo (ese está en balance.js). */

const VEC = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Dirección de bajada (índice destino o -1) y área drenada (en celdas) de cada celda de la máscara. */
export function flujoSuperficial(rejilla, h, masc) {
  const { cols, rows } = rejilla, { dx, dy } = celdaM(rejilla);
  const n = cols * rows, baja = new Int32Array(n).fill(-1), acum = new Float32Array(n);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    if (!masc[k]) continue;
    let mejor = 0, dest = -1;
    for (const [di, dj] of VEC) {
      const x = i + di, y = j + dj;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const m = y * cols + x, dist = Math.hypot(di * dx, dj * dy), caida = (h[k] - h[m]) / dist;
      if (caida > mejor) { mejor = caida; dest = m; }
    }
    baja[k] = dest;
    acum[k] = 1;
  }
  const orden = [...Array(n).keys()].filter(k => masc[k]).sort((a, b) => h[b] - h[a]);
  for (const k of orden) if (baja[k] >= 0 && masc[baja[k]]) acum[baja[k]] += acum[k];
  return { baja, acum };
}

/** Tramos de escorrentía [[lat,lon],[lat,lon]] por clase de caudal (0 = pequeño … 2 = grande). */
export function tramosDrenaje(rejilla, d, masc) {
  const { cols } = rejilla, total = masc.reduce((s, v) => s + v, 0);
  const umbral = Math.max(10, total * 0.012), clases = [[], [], []];
  const ll = k => { const [lon, lat] = centroCelda(rejilla, k % cols, Math.floor(k / cols)); return [lat, lon]; };
  for (let k = 0; k < d.acum.length; k++) {
    if (!masc[k] || d.acum[k] < umbral || d.baja[k] < 0) continue;
    const c = d.acum[k] > umbral * 25 ? 2 : d.acum[k] > umbral * 5 ? 1 : 0;
    clases[c].push([ll(k), ll(d.baja[k])]);
  }
  return clases;
}

/** Celdas donde se para el agua (sin salida dentro de la parcela): posibles encharcamientos. */
export function puntosBajos(rejilla, h, masc, d) {
  const lista = [];
  for (let k = 0; k < h.length; k++) if (masc[k] && d.baja[k] < 0 && d.acum[k] >= 4) lista.push(k);
  return lista.sort((a, b) => d.acum[b] - d.acum[a]).slice(0, 12)
    .map(k => { const [lon, lat] = centroCelda(rejilla, k % rejilla.cols, Math.floor(k / rejilla.cols)); return { lat, lon, celdas: d.acum[k], altura: h[k] }; });
}

/** Nombre antiguo, se mantiene por compatibilidad. */
export const drenaje = flujoSuperficial;
