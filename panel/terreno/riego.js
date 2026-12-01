/* Simulador de riego — fase 1: aspersión en cobertura y goteo (EN PRUEBAS).
   Puro (sin DOM): recibe el polígono, el relieve y la configuración, y devuelve emisores, presiones, caudales,
   lámina aplicada y métricas. Fundamentos y fuentes: documento «riego-investigacion» del proyecto.
   Unidades internas: metros, mca (1 bar = 10,2 mca), l/h y mm/h (1 l/m² = 1 mm). */
import { dentro } from "./geometria.js";

export const BAR = 10.2;                       // mca por bar

/**
 * @typedef {{ t: number, x: number, y: number, lon: number, lat: number, z: number, d: number }} Emisor
 * @typedef {{ t: number, lon: number, lat: number, z: number, dRed?: number }} Entrada
 * @typedef {{ entrada: Entrada, emisores: Emisor[], linea: number, H0?: number, Qin?: number, res?: number[] }} Tramo
 */

const fmtHa = m2 => `${(m2 / 10000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} ha`;
const fmtB = b => b.toLocaleString("es-ES", { maximumFractionDigits: 2 });

/* ───────── Catálogos orientativos (valores típicos de catálogo; el usuario puede usar «personalizado») ───────── */

import { escorrentiaGreenAmpt } from "./suelo.js";
import * as RED from "./red.js";

/** Número con coma decimal para los avisos. */
const coma = x => String(x).replace(".", ",");

export const SUELOS = {
  arenoso: { nombre: "Arenoso", infil: 35 },
  franco_arenoso: { nombre: "Franco arenoso", infil: 25 },
  franco: { nombre: "Franco", infil: 15 },
  franco_arcilloso: { nombre: "Franco arcilloso", infil: 7 },
  arcilloso: { nombre: "Arcilloso", infil: 3 },
};

/** Aspersores: caudal qn (l/h) y radio Rn (m) a la presión nominal pn (bar); rango recomendado [pmin, pmax] (bar). */
export const ASPERSORES = {
  imp44: { nombre: "Impacto 4,4 + 2,4 mm (cobertura típica)", pn: 3.5, qn: 1580, rn: 15.5, pmin: 2.5, pmax: 4.5 },
  imp40: { nombre: "Impacto 4,0 + 2,4 mm", pn: 3.5, qn: 1350, rn: 14.5, pmin: 2.5, pmax: 4.5 },
  imp48: { nombre: "Impacto 4,8 + 2,4 mm", pn: 3.5, qn: 1850, rn: 16.5, pmin: 2.5, pmax: 4.5 },
  imp63: { nombre: "Impacto grande 6,35 mm (marcos amplios)", pn: 3.45, qn: 2790, rn: 18.6, pmin: 2.75, pmax: 4.85 },
  baja44: { nombre: "Baja presión 4,4 + 2,4 mm con deflector", pn: 2.5, qn: 1330, rn: 14.0, pmin: 2.0, pmax: 3.0 },
};

/* Rain Bird 48H, boquilla de plástico con difusor de 2,38 mm, 23°: tabla métrica del fabricante (Charts_48H, rainbird.com),
   [presión en boquilla (bar), caudal (l/h), radio (m)], viento nulo. Rango de trabajo 2,1–5,5 bar. */
const RB48 = {
  "3,97": [[2.4, 1230, 13.4], [2.8, 1310, 14.0], [3.1, 1400, 14.0], [3.4, 1490, 14.3], [3.8, 1550, 14.3], [4.1, 1630, 14.6], [4.5, 1690, 14.9], [4.8, 1750, 15.2], [5.2, 1810, 15.5], [5.5, 1880, 15.5]],
  "4,37": [[2.4, 1420, 13.4], [2.8, 1520, 14.0], [3.1, 1630, 14.6], [3.4, 1720, 14.9], [3.8, 1800, 15.2], [4.1, 1880, 15.2], [4.5, 1960, 15.5], [4.8, 2040, 15.8], [5.2, 2080, 16.2], [5.5, 2160, 16.5]],
  "4,76": [[2.1, 1450, 13.4], [2.4, 1590, 13.7], [2.8, 1710, 14.3], [3.1, 1810, 14.9], [3.4, 1920, 15.2], [3.8, 2030, 15.8], [4.1, 2100, 16.2], [4.5, 2200, 16.5], [4.8, 2290, 16.5], [5.2, 2350, 17.1], [5.5, 2430, 17.1]],
  "5,16": [[2.1, 1650, 14.0], [2.4, 1790, 14.6], [2.8, 1910, 15.2], [3.1, 2040, 15.5], [3.4, 2150, 15.8], [3.8, 2260, 16.2], [4.1, 2330, 16.5], [4.5, 2460, 16.5], [4.8, 2550, 17.1], [5.2, 2650, 17.1], [5.5, 2730, 17.4]],
  "5,56": [[2.1, 1870, 14.3], [2.4, 2020, 14.9], [2.8, 2160, 15.5], [3.1, 2310, 15.8], [3.4, 2430, 16.5], [3.8, 2540, 16.5], [4.1, 2680, 17.1], [4.5, 2750, 17.7], [4.8, 2890, 18.0], [5.2, 2940, 18.3], [5.5, 3080, 18.3]],
};
for (const [d, tabla] of Object.entries(RB48)) {
  const n = tabla.find(f => f[0] === 3.4);
  ASPERSORES[`rb48_${d.replace(",", "")}`] = { nombre: `Rain Bird 48H, boquilla ${d} + 2,38 mm (tabla del fabricante)`, pn: 3.4, qn: n[1], rn: n[2],
    pmin: tabla[0][0], pmax: 5.5, tabla, fuente: "Rain Bird, tabla métrica del 48H (viento nulo)" };
}

/** Goteros: caudal nominal qn (l/h) a hn (mca); x = exponente; rango [hmin, hmax] mca; cv de fabricación.
    Autocompensantes: regulan entre 0,8 y 4 bar (rango documentado en la investigación). */
export const GOTEROS = {
  pc16: { nombre: "Autocompensante 1,6 l/h", qn: 1.6, x: 0.02, hn: BAR, hmin: 0.8 * BAR, hmax: 4 * BAR, cv: 0.035, pc: true },
  pc22: { nombre: "Autocompensante 2,2 l/h", qn: 2.2, x: 0.02, hn: BAR, hmin: 0.8 * BAR, hmax: 4 * BAR, cv: 0.035, pc: true },
  pc40: { nombre: "Autocompensante 4 l/h", qn: 4.0, x: 0.02, hn: BAR, hmin: 0.8 * BAR, hmax: 4 * BAR, cv: 0.035, pc: true },
  pc80: { nombre: "Autocompensante 8 l/h", qn: 8.0, x: 0.02, hn: BAR, hmin: 0.8 * BAR, hmax: 4 * BAR, cv: 0.04, pc: true },
  nc20: { nombre: "No compensante 2 l/h", qn: 2.0, x: 0.5, hn: BAR, hmin: 0.5 * BAR, hmax: 2.5 * BAR, cv: 0.05, pc: false },
  nc40: { nombre: "No compensante 4 l/h", qn: 4.0, x: 0.5, hn: BAR, hmin: 0.5 * BAR, hmax: 2.5 * BAR, cv: 0.05, pc: false },
};
/* Modelos con ficha técnica: q = K·H^x (H en m), K y x declarados por el fabricante según ISO 9261.
   - Netafim UniRam AS: autocompensante 0,5–4 bar, K = caudal y x = 0. El CV no se publica («muy bajo»): se supone 3 %.
   - Netafim Streamline X (gotero integrado no compensante, pared fina): K 0,780 / 0,993 con x 0,45 (2,2 y 2,8 l/h a 1 bar).
   - Rivulis T-Tape (cinta): exponente 0,50; 1,00 l/h por emisor a 1,0 bar (nominal a 0,55 bar). CV no publicado: 4 % supuesto. */
const kx = (K, x) => K * Math.pow(BAR, x);                                      // caudal a 1 bar
for (const q of [1.0, 1.6, 2.3, 3.5]) {
  GOTEROS[`uniram${String(q).replace(".", "")}`] = { nombre: `Netafim UniRam AS ${String(q).replace(".", ",")} l/h (autocompensante)`, qn: q, x: 0, hn: BAR,
    hmin: 0.5 * BAR, hmax: 4 * BAR, cv: 0.03, pc: true, fuente: "Netafim, ficha UniRam AS (K y x; CV supuesto 3 %)" };
}
GOTEROS.slx22 = { nombre: "Netafim Streamline X 2,2 l/h (no compensante)", qn: kx(0.780, 0.45), x: 0.45, hn: BAR, hmin: 0.3 * BAR, hmax: 1.0 * BAR, cv: 0.04, pc: false, fuente: "Netafim, ficha Streamline X (K 0,780, x 0,45; CV supuesto 4 %)" };
GOTEROS.slx28 = { nombre: "Netafim Streamline X 2,8 l/h (no compensante)", qn: kx(0.993, 0.45), x: 0.45, hn: BAR, hmin: 0.3 * BAR, hmax: 1.0 * BAR, cv: 0.04, pc: false, fuente: "Netafim, ficha Streamline X (K 0,993, x 0,45; CV supuesto 4 %)" };
/* Microaspersión (frutales): emisores genéricos de catálogo; radio mojado para el diseño (suelo mojado y pluviometría). */
GOTEROS.micro40pc = { nombre: "Microaspersor 40 l/h autocompensante (radio 3 m)", qn: 40, x: 0, hn: 2 * BAR, hmin: 1.5 * BAR, hmax: 3.5 * BAR, cv: 0.05, pc: true, micro: true, radio: 3, fuente: "Microaspersor genérico (valores típicos de catálogo)" };
GOTEROS.micro70 = { nombre: "Microaspersor 70 l/h (radio 3,5 m)", qn: 70, x: 0.5, hn: 2 * BAR, hmin: 1.5 * BAR, hmax: 3 * BAR, cv: 0.05, pc: false, micro: true, radio: 3.5, fuente: "Microaspersor genérico (valores típicos de catálogo)" };
GOTEROS.microdif30 = { nombre: "Microdifusor 30 l/h (radio 1,5 m)", qn: 30, x: 0.5, hn: 1.5 * BAR, hmin: 1 * BAR, hmax: 2.5 * BAR, cv: 0.05, pc: false, micro: true, radio: 1.5, fuente: "Microdifusor genérico (valores típicos de catálogo)" };
GOTEROS.ttape10 = { nombre: "Cinta Rivulis T-Tape 1,0 l/h a 1 bar", qn: 1.0, x: 0.5, hn: BAR, hmin: 0.3 * BAR, hmax: 0.7 * BAR, cv: 0.04, pc: false, cinta: true, fuente: "Rivulis T-Tape (x 0,50; CV supuesto 4 %)" };

/** Diámetro interior (mm) de las tuberías de los laterales. */
export const TUBOS = {
  aspersion: { pe32: { nombre: "PE 32 mm", di: 28.0 }, pe40: { nombre: "PE 40 mm", di: 35.2 }, pe50: { nombre: "PE 50 mm", di: 44.0 }, pe63: { nombre: "PE 63 mm", di: 55.4 },
    // aluminio de enganche rápido: las pérdidas se calculan con Darcy-Weisbach y la rugosidad equivalente (C = 120 con acoples)
    al50: { nombre: "Aluminio 50 mm (enganche rápido)", di: 46.6, rugosidad: 0.2 }, al70: { nombre: "Aluminio 70 mm (enganche rápido)", di: 66.6, rugosidad: 0.2 } },
  goteo: { g16: { nombre: "16 mm", di: 13.8 }, g20: { nombre: "20 mm", di: 17.4 },
    pe25: { nombre: "PE 25 mm PN6 (Ø int. 21 mm, microaspersión)", di: 21, pn: 6 }, pe32: { nombre: "PE 32 mm PN6 (Ø int. 28 mm, microaspersión)", di: 28, pn: 6 },
    // tuberías de goteo integrado con el diámetro interior y el KD (pérdida local por gotero, h = KD·v²/2g) de la ficha
    n16009: { nombre: "Netafim 16009 (Ø int. 14,2 mm, KD 1,3, máx. 3 bar)", di: 14.2, kd: 1.3, pn: 3.0 },
    n17012: { nombre: "Netafim 17012 (Ø int. 14,6 mm, KD 1,1, máx. 4 bar)", di: 14.6, kd: 1.1, pn: 4.0 },
    n20010: { nombre: "Netafim 20010 (Ø int. 17,5 mm, KD 0,4, máx. 3,5 bar)", di: 17.5, kd: 0.4, pn: 3.5 },
    n23010: { nombre: "Netafim 23010 (Ø int. 20,8 mm, KD 0,3, máx. 3 bar)", di: 20.8, kd: 0.3, pn: 3.0 },
    slx12060: { nombre: "Streamline X 12060 (Ø int. 11,8 mm, KD 0,15)", di: 11.8, kd: 0.15, pn: 1.0 },
    cinta16: { nombre: "Cinta de 16 mm, 8 mil (Ø int. ≈ 16 mm)", di: 16.0, kd: 0.1, pn: 0.7 } },
  /** Tubería principal de PVC PN10: diámetro interior (mm). */
  red: { p90: { nombre: "PVC 90 mm", di: 84.6 }, p110: { nombre: "PVC 110 mm", di: 103.6 }, p125: { nombre: "PVC 125 mm", di: 117.6 },
    p160: { nombre: "PVC 160 mm", di: 150.6 }, p200: { nombre: "PVC 200 mm", di: 188.2 }, p250: { nombre: "PVC 250 mm", di: 235.4 } },
};

/* ───────── Relieve y coordenadas locales ───────── */

/** Proyección local (m) centrada en un punto y lectura de la cota del MDT. */
export function crearContexto(rejilla, h, origen) {
  const [w, s, e, n] = rejilla.caja, lat0 = origen[1] * Math.PI / 180;
  const kx = 111320 * Math.cos(lat0), ky = 110574;
  const aLocal = ([lon, lat]) => [(lon - origen[0]) * kx, (lat - origen[1]) * ky];
  const aGeo = ([x, y]) => [origen[0] + x / kx, origen[1] + y / ky];
  const cota = (lon, lat) => {
    const fi = Math.min(rejilla.cols - 1.001, Math.max(0, (lon - w) / (e - w) * rejilla.cols - 0.5));
    const fj = Math.min(rejilla.rows - 1.001, Math.max(0, (n - lat) / (n - s) * rejilla.rows - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, c = rejilla.cols, k = j * c + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + c] * (1 - u) + h[k + c + 1] * u) * v;
  };
  return { aLocal, aGeo, cota, kx, ky };
}

/* ───────── Trazado de laterales ───────── */

/** Tramos donde la recta p + t·u corta al polígono (en local). Devuelve [[t0, t1], …]. */
function cortes(poly, p, u) {
  const ts = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den;
    const s = ((a[0] - p[0]) * u[1] - (a[1] - p[1]) * u[0]) / den;
    if (s >= 0 && s < 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const r = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 0.5) r.push([ts[i], ts[i + 1]]);
  return r;
}

/**
 * Coloca laterales paralelos (dirección «angulo», grados desde el este, antihorario) cada «sepLineas» m y emisores cada «sepEmisor» m,
 * los parte en tramos de como mucho «lMax» m y decide por dónde entra el agua («alto», «bajo» o «centro»).
 * Devuelve tramos [{ emisores: [{x, y, lon, lat, z, d}], entrada: {lon, lat, z} }] con los emisores ordenados desde la entrada.
 */
export function trazar(anilloGeo, ctx, { angulo = 0, sepLineas, sepEmisor, lMax = 100, tresbolillo = false, alimentacion = "alto", maxEmisores = 200000, agrupar = 1 }) {
  for (const [nombre, v] of [["separación entre líneas", sepLineas], ["separación entre emisores", sepEmisor], ["longitud del lateral", lMax], ["agrupación", agrupar]])
    if (!(Number.isFinite(v) && v > 0)) throw new Error(`Valor no válido: ${nombre}.`);     // evita bucles sin fin con valores raros
  const poly = anilloGeo.map(ctx.aLocal);
  const a = angulo * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)];
  let vmin = Infinity, vmax = -Infinity;
  for (const p of poly) { const pv = p[0] * v[0] + p[1] * v[1]; vmin = Math.min(vmin, pv); vmax = Math.max(vmax, pv); }
  const j0 = Math.ceil((vmin - sepLineas / 2) / sepLineas), j1 = Math.floor((vmax + sepLineas / 2) / sepLineas);
  const lineas = [];
  for (let j = j0; j <= j1; j++) lineas.push(j);
  // muestreo de laterales si hay demasiados emisores (la estadística no cambia y el navegador no se atasca)
  let paso = 1;
  const estimados = lineas.length * (Math.max(...poly.map(p => Math.hypot(...p))) * 2 / (sepEmisor * agrupar));
  if (estimados > maxEmisores) paso = Math.ceil(estimados / maxEmisores);
  const tramos = [];
  let simulados = 0, totalLineas = 0, longitudTotal = 0;
  for (let n = 0; n < lineas.length; n++) {
    const j = lineas[n], off = j * sepLineas, p = [v[0] * off, v[1] * off];
    const shift = tresbolillo && (j & 1) ? 0.5 : 0;
    for (const [t0, t1] of cortes(poly, p, u)) {
      totalLineas++;
      longitudTotal += t1 - t0;
      if (n % paso) continue;
      const len = t1 - t0, m = Math.max(1, Math.ceil(len / lMax)), lt = len / m;
      for (let k = 0; k < m; k++) {
        const a0 = t0 + k * lt, a1 = a0 + lt, emis = [];
        for (let q = Math.ceil(a0 / sepEmisor - shift); ; q += agrupar) {
          const t = (q + shift) * sepEmisor;
          if (t > a1 || (k < m - 1 && t >= a1)) break;           // intervalos semiabiertos: sin goteros repetidos en la unión
          if (t < a0) continue;
          const xy = [p[0] + u[0] * t, p[1] + u[1] * t], ll = ctx.aGeo(xy);
          if (!dentro(xy, poly)) continue;
          emis.push({ t, x: xy[0], y: xy[1], lon: ll[0], lat: ll[1], z: ctx.cota(ll[0], ll[1]) });
        }
        if (!emis.length) continue;
        const extremo = t => { const xy = [p[0] + u[0] * t, p[1] + u[1] * t], ll = ctx.aGeo(xy); return { t, lon: ll[0], lat: ll[1], z: ctx.cota(ll[0], ll[1]) }; };
        const A = extremo(a0), B = extremo(a1);
        const ordenar = (desde, lista) => lista.map(e => ({ ...e, d: Math.abs(e.t - desde.t) })).sort((x, y) => x.d - y.d);
        if (alimentacion === "centro" && emis.length > 1) {
          const C = extremo((a0 + a1) / 2);
          const izq = emis.filter(e => e.t < C.t), der = emis.filter(e => e.t >= C.t);
          for (const lado of [izq, der]) if (lado.length) tramos.push({ entrada: C, emisores: ordenar(C, lado), linea: n });
        } else {
          const entra = alimentacion === "bajo" ? (A.z <= B.z ? A : B) : (A.z >= B.z ? A : B);
          tramos.push({ entrada: entra, emisores: ordenar(entra, emis), linea: n });
        }
        simulados += emis.length;
      }
    }
  }
  return { tramos, paso, totalLineas, longitudTotal, simulados, u, v };
}

/* ───────── Hidráulica de un tramo ───────── */

/** Pérdida de carga unitaria (m/m) en tubería de plástico, Blasius: Q en l/h, D en mm. */
export const blasius = (Q, D) => 0.473 * Math.pow(Math.max(Q, 0), 1.75) * Math.pow(D, -4.75);

/**
 * Presión (mca) y caudal (l/h) de cada emisor de un tramo, de la entrada hacia el final.
 * emisor(H) → caudal; H0 = presión en la entrada (mca); di = diámetro interior (mm); mayorar = pérdidas singulares.
 */
export function resolverTramo(tramo, H0, di, emisor, mayorar = 1.15, iterMax = 200, tolerancia = 1e-5, local = null) {
  const e = tramo.emisores, n = e.length, H = new Float64Array(n), q = new Float64Array(n);
  // Pérdidas locales: con el KD del fabricante (tubería de goteo integrado) se calcula cada inserción, h = KD·v²/2g,
  // y no se mayora; sin él, +15 % sobre la pérdida por fricción.
  const kd = local && local.kd > 0 ? local.kd : 0, porEmisor = (local && local.porEmisor) || 1;
  // aluminio de enganche rápido: Darcy-Weisbach con la rugosidad equivalente, que ya incluye los acoples (sin mayorar)
  const rug = local && local.rugosidad > 0 ? local.rugosidad : 0, mayor = kd || rug ? 1 : mayorar;
  const friccion = (Qlh, d, L) => (rug ? RED.perdidaDW(Qlh / 1000, L, d, rug) : blasius(Qlh, d) * L);
  // lateral telescópico: di = { d1, d2, cambio } → d1 hasta `cambio` metros desde la entrada y d2 después
  const diEn = d => (typeof di === "number" ? di : d <= di.cambio ? di.d1 : di.d2);
  const perdidaLocal = (Qlh, d) => (kd ? kd * porEmisor * (Qlh / 3.6e6 / (Math.PI * (diEn(d) / 1000) ** 2 / 4)) ** 2 / (2 * 9.81) : 0);
  for (let i = 0; i < n; i++) q[i] = emisor(H0);
  let iteraciones = 0, convergido = false, w = 0.5, cambioAntes = Infinity;
  for (let it = 0; it < iterMax; it++) {
    iteraciones = it + 1;
    let Q = 0;
    const Qtramo = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) { Q += q[i]; Qtramo[i] = Q; }
    let Hp = H0, zp = tramo.entrada.z, dp = 0;
    for (let i = 0; i < n; i++) {
      const L = e[i].d - dp;
      Hp = Hp - mayor * friccion(Qtramo[i], diEn(e[i].d), L) - perdidaLocal(Qtramo[i], e[i].d) - (e[i].z - zp);
      H[i] = Hp; zp = e[i].z; dp = e[i].d;
    }
    let cambio = 0;
    for (let i = 0; i < n; i++) {
      const objetivo = emisor(H[i]);
      cambio = Math.max(cambio, Math.abs(objetivo - q[i]) / Math.max(1e-9, Math.abs(objetivo)));   // residuo, no el paso: no engaña al acortar w
      q[i] = (1 - w) * q[i] + w * objetivo;                                        // relajación: converge sin oscilar
    }
    if (cambio > cambioAntes * 0.98) w = Math.max(0.05, w * 0.6);                    // oscila o se estanca: pasos más cortos
    cambioAntes = cambio;
    if (cambio < tolerancia) { convergido = true; break; }
  }
  // presiones finales coherentes con los caudales finales
  let Q = 0;
  const Qtramo = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { Q += q[i]; Qtramo[i] = Q; }
  let Hp = H0, zp = tramo.entrada.z, dp = 0;
  for (let i = 0; i < n; i++) { Hp = Hp - mayor * friccion(Qtramo[i], diEn(e[i].d), e[i].d - dp) - perdidaLocal(Qtramo[i], e[i].d) - (e[i].z - zp); H[i] = Hp; zp = e[i].z; dp = e[i].d; }
  const Qin = Q;
  const vel = Qin / 3.6e6 / (Math.PI * (diEn(0) / 1000) ** 2 / 4);                  // m/s en la entrada
  return { H, q, Qin, vel, iteraciones, convergido };
}

/**
 * Lateral telescópico: el tramo más corto de tubo grueso (d1) al principio, y el resto con el fino (d2), con el que la
 * variación de presión dentro del lateral no pasa de `tolerancia` (m). Null si ni todo grueso cumple.
 */
export function lateralTelescopico(tramo, H0, d1, d2, emisor, tolerancia, local = null) {
  const dH = di => { const r = resolverTramo(tramo, H0, di, emisor, 1.15, 200, 1e-5, local); return Math.max(...r.H, H0) - Math.min(...r.H); };
  if (dH(d2) <= tolerancia) return { cambio: 0, todoFino: true };
  const largo = tramo.emisores.at(-1).d;
  if (dH(d1) > tolerancia) return null;
  let a = 0, b = largo;
  for (let k = 0; k < 25; k++) { const m = (a + b) / 2; if (dH({ d1, d2, cambio: m }) <= tolerancia) b = m; else a = m; }
  return { cambio: b, largo, dH: dH({ d1, d2, cambio: b }) };
}

/**
 * Pérdida de carga (m) en la tubería principal desde la toma hasta una distancia d, con el caudal del turno repartido
 * uniformemente a lo largo de una red de longitud dMax: Q(s) = Qred·(1 − s/dMax) → h(d) = J(Qred)·dMax/2,75·[1 − (1 − d/dMax)^2,75].
 */
export function perdidaRed(d, dMax, Qred, di) {
  if (!(dMax > 0) || !(Qred > 0) || !(d > 0)) return 0;
  const x = Math.min(1, d / dMax);
  return 1.15 * blasius(Qred, di) * dMax / 2.75 * (1 - Math.pow(1 - x, 2.75));
}

/** Margen de presión (mca) que necesita un regulador por encima de su consigna para regular. */
export const MARGEN_REGULADOR = 0.35 * BAR;

/**
 * Presión de entrada (mca) de un tramo. Disponible = presión en la toma − desnivel − pérdidas de la red principal.
 * Con regulador: la consigna, salvo que no haya presión suficiente (entonces lo disponible menos el margen del regulador).
 */
export function presionEntrada(tramo, cfg, toma, hfRed = 0) {
  const disponible = cfg.presion * BAR - (tramo.entrada.z - toma.z) - hfRed;
  if (!cfg.regulador) return disponible;
  const consigna = (cfg.presionRegulada ?? cfg.presion) * BAR;
  return disponible >= consigna + MARGEN_REGULADOR ? consigna : disponible - MARGEN_REGULADOR;
}

/**
 * Resuelve todos los tramos con la red principal: el caudal del turno sale de la suma de los laterales,
 * los turnos del caudal disponible en la toma y las pérdidas de la red de la distancia (por la malla de líneas) a cada entrada.
 */
/**
 * Red por niveles (red.js): cabezal → principal (solo el sector que riega) → terciaria del sector → laterales.
 * Sin caudal disponible (cfg.red) se riega todo a la vez sin pérdidas aguas arriba de los laterales, como antes.
 * info: { tolerancia (m), Hreq (m, presión mínima del emisor) } para comprobar subunidades y elegir diámetros.
 */
function resolverRed(tramos, cfg, toma, ctx, emisor, di, u, v, factorMuestreo = 1, local = null, info = {}) {
  // «auto»: se diseña la red con cada material y se queda la más barata que cumple (presión y golpe de ariete)
  if (cfg.red && cfg.red.material === "auto") {
    const opciones = ["pvc", "aluminio"].map(m => ({ m, r: resolverRedMaterial(tramos, { ...cfg, red: { ...cfg.red, material: m, di: null } }, toma, ctx, emisor, di, u, v, factorMuestreo, local, info) }));
    const valida = o => (o.r.faltaFinal ?? 0) <= 0.1 && (!o.r.golpe || o.r.golpe.cumple);
    // criterio: cumple y, entre las que cumplen, la de menor coste anual (amortización de la tubería + energía de fricción)
    const anual = o => (o.r.economico ? o.r.economico.costeAnual : o.r.costeTuberias);
    const orden = [...opciones].sort((a, b) => (valida(b) - valida(a)) || anual(a) - anual(b));
    const elegida = orden[0].r;
    elegida.comparacion = opciones.map(o => ({ material: RED.TUBERIAS[o.m].nombre, clave: o.m, coste: o.r.costeTuberias, anual: o.r.economico ? o.r.economico.costeAnual : null,
      cumple: valida(o), principal: o.r.principal && o.r.principal.dn }));
    return elegida;
  }
  return resolverRedMaterial(tramos, cfg, toma, ctx, emisor, di, u, v, factorMuestreo, local, info);
}

function resolverRedMaterial(tramos, cfg, toma, ctx, emisor, di, u, v, factorMuestreo = 1, local = null, info = {}) {
  const red = cfg.red || null, clave = (red && red.material) || "pvc", mat = RED.TUBERIAS[clave];
  // terciarias: PE enterrado con PVC; con aluminio (cobertura móvil) también de aluminio
  const matT = mat.movil ? mat : RED.TUBERIAS.pe;
  const tomaXY = ctx.aLocal(cfg.toma), cabezal = red ? (red.cabezal || 0) * BAR : 0;
  const lat = tramos.map(t => {
    const p = ctx.aLocal([t.entrada.lon, t.entrada.lat]), dx = p[0] - tomaXY[0], dy = p[1] - tomaXY[1];
    const Hest = (cfg.regulador && cfg.presionRegulada ? cfg.presionRegulada : cfg.presion) * BAR;   // con reguladores, a la presión regulada
    return { t, pos: dx * v[0] + dy * v[1], du: dx * u[0] + dy * u[1], Q: t.emisores.length * emisor(Hest) * factorMuestreo / 1000 };
  });
  const Qdisp = red && red.caudal > 0 ? red.caudal : 0;
  const grupos = red ? RED.sectorizar(lat, Qdisp) : [lat.map((x, i) => i)];
  const Qsector = g => g.reduce((a, i) => a + lat[i].Q, 0);
  // tuberías: principal (la elegida o la mínima por velocidad) y terciaria de cada sector por velocidad
  const QmaxSector = Math.max(...grupos.map(Qsector));
  let principal = red ? (red.di ? mat.tubos.reduce((m, t) => (Math.abs(t.di - red.di) < Math.abs(m.di - red.di) ? t : m), mat.tubos[0]) : RED.tuboPorVelocidad(mat, QmaxSector)) : null;
  const terciarias = grupos.map(g => (red ? RED.tuboPorVelocidad(matT, Qsector(g)) : null));
  const geometria = grupos.map(g => {
    const entrada = g.reduce((m, i) => (Math.abs(lat[i].pos) < Math.abs(lat[m].pos) ? i : m), g[0]);
    const posE = lat[entrada].pos, duE = lat[entrada].du;
    return { entrada, posE, duE, Lprincipal: Math.abs(duE) + Math.abs(posE), Lterciaria: Math.max(...g.map(i => lat[i].pos)) - Math.min(...g.map(i => lat[i].pos)) };
  });
  // pérdidas aguas arriba de cada lateral con las tuberías actuales
  const perdidas = () => {
    const hf = new Float64Array(lat.length), hp = new Float64Array(grupos.length);
    grupos.forEach((g, s) => {
      if (!red) return;
      const Q = Qsector(g), geo = geometria[s];
      hp[s] = 1.1 * RED.perdidaDW(Q, geo.Lprincipal, principal.di, mat.rugosidad);
      const ht = RED.perdidasTerciaria(g.map(i => ({ pos: lat[i].pos, Q: lat[i].Q })), geo.posE, terciarias[s].di, matT.rugosidad);
      g.forEach((i, k) => { hf[i] = cabezal + hp[s] + ht[k]; });
    });
    return { hf, hp };
  };
  const resolver = () => {
    const { hf, hp } = perdidas();
    const res = lat.map((x, i) => {
      const H0 = presionEntrada(x.t, cfg, toma, hf[i]);
      return { t: x.t, hf: hf[i], H0, r: resolverTramo(x.t, H0, di, emisor, 1.15, 200, 1e-5, local) };
    });
    return { res, hp };
  };
  let { res: resultados, hp } = resolver();
  for (let pasada = 0; pasada < 2; pasada++) {                                  // caudales reales → pérdidas → otra vez
    resultados.forEach((x, i) => { lat[i].Q = x.r.Qin * factorMuestreo / 1000; });
    if (red && pasada === 0) {                                                    // con los caudales reales, otra vez los diámetros por velocidad
      if (!red.di) principal = RED.tuboPorVelocidad(mat, Math.max(...grupos.map(Qsector)));
      grupos.forEach((g, s2) => { terciarias[s2] = RED.tuboPorVelocidad(matT, Qsector(g)); });
    }
    ({ res: resultados, hp } = resolver());
  }
  // elegir diámetros: el más barato que cumple (velocidad, tolerancia de la subunidad y presión mínima en los emisores)
  let optimizado = false, faltaFinal = 0;
  if (red && red.optimizar) {
    const iniciales = { principal, terciarias: [...terciarias] };
    const deficit = () => {
      const { hf } = perdidas();
      let peor = 0, peorSector = -1, peorTol = 0, sectorTol = -1;
      grupos.forEach((g, s) => {
        let hmin = Infinity, hmax = -Infinity;
        for (const i of g) {
          const x = resultados[i], dLat = x.H0 - Math.min(...x.r.H), H0 = presionEntrada(x.t, cfg, toma, hf[i]);
          let falta = (info.Hreq || 0) - (H0 - dLat);
          if (cfg.regulador) {                                                    // al regulador le tiene que llegar su consigna + margen
            const consigna = (cfg.presionRegulada ?? cfg.presion) * BAR, dispo = cfg.presion * BAR - (x.t.entrada.z - toma.z) - hf[i];
            falta = Math.max(falta, consigna + MARGEN_REGULADOR - dispo);
          }
          if (falta > peor) { peor = falta; peorSector = s; }
          hmin = Math.min(hmin, H0 - dLat); hmax = Math.max(hmax, H0);
        }
        const exceso = (hmax - hmin) - (info.tolerancia ?? Infinity);
        if (exceso > peorTol) { peorTol = exceso; sectorTol = s; }
      });
      return { peor, peorSector, peorTol, sectorTol };
    };
    for (let it = 0; it < 30; it++) {
      const d = deficit();
      if (d.peorTol > 0.05 && RED.siguienteTubo(matT, terciarias[d.sectorTol])) { terciarias[d.sectorTol] = RED.siguienteTubo(matT, terciarias[d.sectorTol]); optimizado = true; continue; }
      if (d.peor <= 0.05) break;
      const s = d.peorSector, sigP = RED.siguienteTubo(mat, principal), sigT = RED.siguienteTubo(matT, terciarias[s]);
      if (!sigP && !sigT) break;
      // la que más presión gana por euro
      const { hp: hpAhora } = perdidas(), costeP = sigP ? (sigP.precio - principal.precio) * Math.max(...geometria.map(g => g.Lprincipal)) : Infinity;
      const ganP = sigP ? hpAhora[s] * (1 - (principal.di / sigP.di) ** 4.8) : 0;
      const htAhora = RED.perdidasTerciaria(grupos[s].map(i => ({ pos: lat[i].pos, Q: lat[i].Q })), geometria[s].posE, terciarias[s].di, matT.rugosidad);
      const costeT = sigT ? (sigT.precio - terciarias[s].precio) * Math.max(1, geometria[s].Lterciaria) : Infinity;
      const ganT = sigT ? Math.max(...htAhora) * (1 - (terciarias[s].di / sigT.di) ** 4.8) : 0;
      if (ganP / costeP >= ganT / costeT && sigP) principal = sigP; else if (sigT) terciarias[s] = sigT; else principal = sigP;
      optimizado = true;
    }
    if (optimizado) ({ res: resultados, hp } = resolver());
    faltaFinal = deficit().peor;
    if (faltaFinal > 0.1 && optimizado) {
      // ni lo más grande llega: no tiene sentido comprar tubería de más; vuelta a los diámetros por velocidad
      principal = iniciales.principal; iniciales.terciarias.forEach((t, k) => { terciarias[k] = t; });
      ({ res: resultados, hp } = resolver());
      optimizado = false;
    }
  }
  // diámetro económico: con la red ya válida, se agranda la tubería que más ahorra mientras baje el coste anual
  // (amortización del tubo + energía que se pierde en fricción en las horas de bombeo del año)
  let economico = null;
  const Lprin = () => Math.max(...geometria.map(g => Math.abs(g.duE))) + Math.max(0, ...geometria.map(g => g.posE)) - Math.min(0, ...geometria.map(g => g.posE));
  if (red && red.optimizar && faltaFinal <= 0.1) {
    const eco = red.economico || {}, horas = eco.horas ?? 1000, precioE = eco.precioKWh ?? 0.12, eta = eco.eta ?? 0.65, interes = eco.interes ?? 0.04;
    const frcP = RED.frc(interes, mat.vida || 30), frcT = RED.frc(interes, matT.vida || 30), Lp = Lprin();
    const costes = () => {
      const { hf } = perdidas();
      let kWh = 0;
      grupos.forEach((g, s2) => { const hmax = Math.max(...g.map(i => hf[i])) - cabezal; kWh += 9.81 * Qsector(g) / 3600 * hmax / eta * horas / grupos.length; });
      const tubo = Lp * principal.precio * frcP + grupos.reduce((a, g, s2) => a + Math.max(1, geometria[s2].Lterciaria) * terciarias[s2].precio * frcT, 0);
      return { tubo, energia: kWh * precioE, kWh, total: tubo + kWh * precioE };
    };
    const inicio = costes();
    let actual = inicio, cambios = 0;
    for (let it = 0; it < 60; it++) {
      /** @type {any} */
      let mejor = null;
      const probar = (aplicar, deshacer, que) => { aplicar(); const c = costes(); deshacer(); if (c.total < actual.total - 0.5 && (!mejor || c.total < mejor.c.total)) mejor = { c, aplicar, que }; };
      const sigP = RED.siguienteTubo(mat, principal);
      if (sigP && RED.velocidad(QmaxSector, sigP.di) >= 0.3) { const antes = principal; probar(() => { principal = sigP; }, () => { principal = antes; }, "principal"); }
      terciarias.forEach((t, s2) => {
        const sig = RED.siguienteTubo(matT, t);
        if (sig && RED.velocidad(Qsector(grupos[s2]), sig.di) >= 0.3) probar(() => { terciarias[s2] = sig; }, () => { terciarias[s2] = t; }, `terciaria ${s2 + 1}`);
      });
      if (!mejor) break;
      mejor.aplicar(); actual = mejor.c; cambios++;
    }
    if (cambios) ({ res: resultados, hp } = resolver());
    economico = { horas, precioKWh: precioE, interes, cambios, ahorro: inicio.total - actual.total, costeAnual: actual.total, energiaAnual: actual.energia, kWh: actual.kWh, amortizacion: actual.tubo };
  }
  const Qtotal = resultados.reduce((a, x) => a + x.r.Qin, 0) * factorMuestreo;           // l/h
  // sectores: caudal, pérdidas, tolerancia
  const sectores = grupos.map((g, s) => {
    const Q = g.reduce((a, i) => a + resultados[i].r.Qin, 0) * factorMuestreo / 1000;
    let hmin = Infinity, hmax = -Infinity, hfMax = 0, presionToma = 0, energiaReq = 0;
    for (const i of g) {
      const x = resultados[i];
      for (const H of x.r.H) { hmin = Math.min(hmin, H); hmax = Math.max(hmax, H); }
      hfMax = Math.max(hfMax, x.hf);
      // presión que de verdad necesita este lateral en su entrada (la justa para su emisor más bajo) y, sumando pérdidas
      // y desnivel, en la toma; la energía mínima requerida (IDAE) es Σ Q·H con la que necesita cada lateral
      const necesaria = info.Hreq ? Math.max(0, x.H0 - (Math.min(...x.r.H) - info.Hreq)) : x.H0;
      const enToma = necesaria + x.hf + (x.t.entrada.z - toma.z);
      presionToma = Math.max(presionToma, enToma);
      energiaReq += x.r.Qin * factorMuestreo / 1000 * Math.max(0, necesaria + (x.t.entrada.z - toma.z));
    }
    const t = terciarias[s];
    return { laterales: g.length, Q, dH: hmax - hmin, presionToma, energiaReq, cumple: hmax - hmin <= (info.tolerancia ?? Infinity) + 0.01, hfPrincipal: hp[s], hfMax,
      terciaria: t, vTerciaria: t ? RED.velocidad(Q, t.di) : 0, Lterciaria: geometria[s].Lterciaria, Lprincipal: geometria[s].Lprincipal,
      entrada: resultados[geometria[s].entrada].t.entrada, extremos: g.map(i => lat[i].pos), tramos: g,
      // la terciaria: recta, perpendicular a los laterales, a la altura de la entrada del sector
      linea: [Math.min(...g.map(i => lat[i].pos)), Math.max(...g.map(i => lat[i].pos))].map(pv => {
        const [lo, la] = ctx.aGeo([tomaXY[0] + u[0] * geometria[s].duE + v[0] * pv, tomaXY[1] + u[1] * geometria[s].duE + v[1] * pv]);
        return [la, lo];
      }) };
  });
  const Qred = Math.max(...sectores.map(x => x.Q)) * 1000;
  const velRed = red ? RED.velocidad(Qred / 1000, principal.di) : 0;
  /** @type {any} */
  let extra = {};
  if (red) {
    const Lp = Lprin();
    const costeP = Lp * principal.precio, costeT = sectores.reduce((a, x) => a + x.Lterciaria * x.terciaria.precio, 0);
    // perfil de la principal hasta la entrada de sector más lejana: primero a lo largo de u y luego de v
    const lejos = geometria.reduce((m, g) => (g.Lprincipal > m.Lprincipal ? g : m), geometria[0]);
    const perfil = [];
    const paso = 10, n1 = Math.ceil(Math.abs(lejos.duE) / paso), n2 = Math.ceil(Math.abs(lejos.posE) / paso);
    for (let k = 0; k <= n1; k++) { const f = n1 ? k / n1 : 0, x = tomaXY[0] + u[0] * lejos.duE * f, y = tomaXY[1] + u[1] * lejos.duE * f; const [lo, la] = ctx.aGeo([x, y]); perfil.push({ d: Math.abs(lejos.duE) * f, z: ctx.cota(lo, la), lon: lo, lat: la }); }
    for (let k = 1; k <= n2; k++) { const f = k / n2, x = tomaXY[0] + u[0] * lejos.duE + v[0] * lejos.posE * f, y = tomaXY[1] + u[1] * lejos.duE + v[1] * lejos.posE * f; const [lo, la] = ctx.aGeo([x, y]); perfil.push({ d: Math.abs(lejos.duE) + Math.abs(lejos.posE) * f, z: ctx.cota(lo, la), lon: lo, lat: la }); }
    const zMin = Math.min(...perfil.map(p => p.z));
    const cierre = red.cierre || 5;
    const golpe = RED.golpeAriete(mat, principal, Math.max(1, lejos.Lprincipal), velRed, cierre);
    const hEstMax = cfg.presion * BAR + (toma.z - zMin);                           // presión estática máxima en la principal
    extra = { principal: { ...principal, material: mat.nombre, clave, L: Lp, coste: costeP, v: velRed }, materialTerciaria: matT.nombre, economico,
      costeTerciarias: costeT, costeTuberias: costeP + costeT, golpe: { ...golpe, cierre, hEstMax, pn: mat.pn * BAR, cumple: hEstMax + golpe.sobrepresion <= mat.pn * BAR },
      ventosas: perfil.length > 2 ? RED.ventosas(perfil) : [], perfil, optimizado, cabezal, faltaFinal };
  }
  return { resultados, turnos: sectores.length, Qtotal, Qred, velRed, sectores, ...extra,
    perdidaRedMax: resultados.reduce((m, x) => Math.max(m, x.hf - cabezal), 0),
    sinConverger: resultados.filter(x => !x.r.convergido).length };
}

/** Lo que la interfaz necesita de la red (sin los resultados de cada lateral). */
function resumenRed(red) {
  return { sectores: red.sectores.map(({ extremos, ...x }) => x), principal: red.principal || null, costeTuberias: red.costeTuberias || 0,
    costeTerciarias: red.costeTerciarias || 0, golpe: red.golpe || null, ventosas: red.ventosas || [], perfil: red.perfil || null,
    optimizado: !!red.optimizado, cabezal: (red.cabezal || 0) / BAR, faltaFinal: (red.faltaFinal || 0) / BAR,
    materialTerciaria: red.materialTerciaria || RED.TUBERIAS.pe.nombre, comparacion: red.comparacion || null, economico: red.economico || null };
}

/** Avisos comunes de la red principal y del cálculo hidráulico. */
function avisosRed(avisos, red, cfg) {
  if (red.velRed > 2) avisos.push(`El agua va a ${red.velRed.toLocaleString("es-ES", { maximumFractionDigits: 1 })} m/s por la tubería principal (≈ 1,5–2 m/s como mucho): sube su diámetro o reduce el caudal por turno.`);
  if (red.perdidaRedMax > 0.15 * cfg.presion * BAR) avisos.push(`La red principal pierde hasta ${fmtB(red.perdidaRedMax / BAR)} bar hasta la entrada más lejana.`);
  if (red.turnos > 1) avisos.push(`Con ${fmtB(cfg.red.caudal)} m³/h en la toma hay que regar en ${red.turnos} sectores (turnos).`);
  if (cfg.red && cfg.red.caudal > 0 && red.sectores.some(x => x.laterales === 1 && x.Q > cfg.red.caudal * 1.001))
    avisos.push("Hay laterales que piden por sí solos más caudal del que da la toma: acórtalos o usa emisores de menos caudal.");
  const fuera = red.sectores ? red.sectores.filter(x => !x.cumple) : [];
  if (fuera.length) avisos.push(`${fuera.length} sector${fuera.length > 1 ? "es pasan" : " pasa"} de la tolerancia de presiones de la subunidad (variación de caudal > 10 %): terciaria mayor, reguladores o laterales más cortos.`);
  if (red.sectores && red.sectores.some(x => x.vTerciaria > 2)) avisos.push("Alguna terciaria lleva más de 2 m/s: sube su diámetro.");
  if (red.golpe && !red.golpe.cumple) avisos.push(`Golpe de ariete: con un cierre de ${red.golpe.cierre} s la principal podría llegar a ${fmtB((red.golpe.hEstMax + red.golpe.sobrepresion) / BAR)} bar, más que su PN ${fmtB(red.golpe.pn / BAR)}: cierres más lentos (> ${fmtB(red.golpe.tCritico * 3)} s), ventosas y válvula de alivio.`);
  if (red.faltaFinal > 0.1) avisos.push(`Ni con las tuberías más grandes llega la presión: faltan unos ${fmtB(red.faltaFinal / BAR)} bar en el peor lateral. Sube la presión de la toma (grupo de bombeo), baja la presión regulada o reduce el cabezal.`);
  if (red.sinConverger) avisos.push(`El cálculo hidráulico no llegó a estabilizarse en ${red.sinConverger} laterales: los valores de esos laterales son aproximados.`);
}

/* ───────── Estadística ───────── */

export function cuChristiansen(v) {
  if (!v.length) return NaN;
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  if (m <= 0) return 0;
  return 100 * (1 - v.reduce((s, x) => s + Math.abs(x - m), 0) / (v.length * m));
}
/** Media del cuarto más bajo / media (×100). */
export function duCuarto(v) {
  if (!v.length) return NaN;
  const o = [...v].sort((a, b) => a - b), k = Math.max(1, Math.floor(o.length / 4));
  const m = o.reduce((s, x) => s + x, 0) / o.length;
  return m > 0 ? 100 * (o.slice(0, k).reduce((s, x) => s + x, 0) / k) / m : 0;
}
const minimo = v => v.reduce((m, x) => (x < m ? x : m), Infinity);
const maximo = v => v.reduce((m, x) => (x > m ? x : m), -Infinity);
const percentil = (v, p) => { const o = [...v].sort((a, b) => a - b); return o[Math.min(o.length - 1, Math.max(0, Math.round((o.length - 1) * p)))]; };

/* ───────── Aspersión en cobertura ───────── */

/** Patrón radial normalizado del aspersor según su presión (ρ = r/R entre 0 y 1). */
export function patron(rho, H, asp) {
  if (rho >= 1) return 0;
  const elip = Math.sqrt(1 - rho * rho), tri = 1 - rho;
  const base = 0.55 * elip + 0.45 * tri;
  const hmin = asp.pmin * BAR, hmax = asp.pmax * BAR;
  if (H < hmin) { const s = Math.min(1, (hmin - H) / (0.35 * hmin)); return (1 - s) * base + s * (0.3 * elip + Math.exp(-(((rho - 0.75) / 0.13) ** 2))); }
  if (H > hmax) { const s = Math.min(1, (H - hmax) / (0.35 * hmax)); return (1 - s) * base + s * Math.pow(tri, 1.6); }
  return base;
}
function integralPatron(H, asp) {
  let s = 0;
  const N = 64;
  for (let k = 0; k < N; k++) { const r = (k + 0.5) / N; s += patron(r, H, asp) * 2 * Math.PI * r / N; }
  return s;
}

/** Interpola en la tabla del fabricante [[bar, l/h, m], ...] ordenada por presión. Fuera de la tabla, leyes √H y H^0,17
    desde el extremo más cercano. */
export function tablaAspersor(tabla, bar) {
  const n = tabla.length;
  if (bar <= tabla[0][0]) { const [p, q, r] = tabla[0]; const f = Math.max(0, bar) / p; return { q: q * Math.sqrt(f), r: r * Math.pow(Math.max(f, 0.2), 0.17) }; }
  if (bar >= tabla[n - 1][0]) { const [p, q, r] = tabla[n - 1]; const f = bar / p; return { q: q * Math.sqrt(f), r: r * Math.pow(f, 0.17) }; }
  let i = 0;
  while (tabla[i + 1][0] < bar) i++;
  const [p0, q0, r0] = tabla[i], [p1, q1, r1] = tabla[i + 1], t = (bar - p0) / (p1 - p0);
  return { q: q0 + (q1 - q0) * t, r: r0 + (r1 - r0) * t };
}

/** Caudal (l/h) y radio (m) de un aspersor a una presión H (mca). Con tabla del fabricante, la tabla; si no, leyes genéricas. */
export function aspersorA(asp, H) {
  if (asp.tabla) {
    const { q, r } = tablaAspersor(asp.tabla, Math.max(0, H) / BAR);
    return { q, r: H > asp.pmax * BAR ? r * (1 - 0.12 * Math.min(1, (H - asp.pmax * BAR) / (0.35 * asp.pmax * BAR))) : r };
  }
  const hn = asp.pn * BAR, Hp = Math.max(0, H);
  const q = asp.qn * Math.sqrt(Hp / hn);
  let r = asp.rn * Math.pow(Math.max(Hp, 0.2 * hn) / hn, 0.17);
  if (Hp > asp.pmax * BAR) r *= 1 - 0.12 * Math.min(1, (Hp - asp.pmax * BAR) / (0.35 * asp.pmax * BAR));
  return { q, r };
}

/** Pérdidas por evaporación y arrastre (%) — calibradas con las medias de cobertura fija del valle del Ebro. */
export const pea = (viento, nocturno) => Math.min(35, nocturno ? 2 + 1.0 * viento : 5 + 2.2 * viento);

/** Separación máxima recomendada (% del diámetro mojado) según viento (guía USDA NRCS 442). */
export function marcoMaximo(viento, tresbolillo) {
  const mph = viento * 2.237;
  const pct = mph <= 1 ? 65 : mph <= 5 ? 60 : mph <= 10 ? 50 : 45;
  return tresbolillo ? pct + 5 : pct;
}

/**
 * Simula una cobertura de aspersión sobre el polígono.
 * cfg: { aspersor, sepLaterales, sepAspersores, tresbolillo, angulo, lMax, alimentacion, tubo, presion (bar), regulador,
 *        viento (m/s), vientoHacia (grados brújula), nocturno, suelo, dosis (mm), toma: [lon, lat] }
 */
export function simularAspersion(anillo, rejilla, h, cfg) {
  const asp = cfg.aspersor, ctx = crearContexto(rejilla, h, cfg.toma);
  const toma = { z: ctx.cota(cfg.toma[0], cfg.toma[1]) };
  const traz = trazar(anillo, ctx, { angulo: cfg.angulo, sepLineas: cfg.sepLaterales, sepEmisor: cfg.sepAspersores, lMax: cfg.lMax,
    tresbolillo: cfg.tresbolillo, alimentacion: cfg.alimentacion, maxEmisores: 20000 });
  if (!traz.tramos.length) throw new Error("No cabe ningún aspersor con ese marco dentro de la zona.");
  const emisor = H => aspersorA(asp, H).q;
  const aspersores = [], avisos = [];
  let peorVariacion = 0, velMax = 0;
  const red = resolverRed(traz.tramos, cfg, toma, ctx, emisor, cfg.tubo.di, traz.u, traz.v, 1, cfg.tubo.rugosidad ? { rugosidad: cfg.tubo.rugosidad } : null,
    { tolerancia: RED.toleranciaSubunidad({ x: 0.5, hn: asp.pn * BAR }), Hreq: asp.pmin * BAR });
  for (const { t, H0, r } of red.resultados) {
    let hmin = Infinity, hmax = -Infinity;
    t.emisores.forEach((e, i) => {
      const { r: R } = aspersorA(asp, r.H[i]);
      aspersores.push({ lon: e.lon, lat: e.lat, x: e.x, y: e.y, z: e.z, H: r.H[i], q: r.q[i], R });
      hmin = Math.min(hmin, r.H[i]); hmax = Math.max(hmax, r.H[i]);
    });
    if (hmax > 0) peorVariacion = Math.max(peorVariacion, (hmax - hmin) / hmax);
    velMax = Math.max(velMax, r.vel);
    t.H0 = H0; t.Qin = r.Qin;
  }
  // lámina aplicada: superposición en una malla fina alineada con el norte
  const poly = anillo.map(ctx.aLocal);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const celda = Math.max(1.5, Math.sqrt((x1 - x0) * (y1 - y0) / 120000));
  const nx = Math.max(2, Math.ceil((x1 - x0) / celda)), ny = Math.max(2, Math.ceil((y1 - y0) / celda));
  const lamina = new Float32Array(nx * ny), dentroM = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (dentro([x0 + (i + 0.5) * celda, y1 - (j + 0.5) * celda], poly)) dentroM[j * nx + i] = 1;
  const V = Math.max(0, cfg.viento || 0), ang = (cfg.vientoHacia || 0) * Math.PI / 180, wv = [Math.sin(ang), Math.cos(ang)];
  const perdida = pea(V, cfg.nocturno) / 100;
  for (const s of aspersores) {
    if (s.q <= 0 || s.R <= 0.5) continue;
    const I = integralPatron(s.H, asp);
    const Rd = s.R * (1 + 0.04 * V), Ru = s.R * Math.max(0.5, 1 - 0.08 * V), Rc = s.R * Math.max(0.6, 1 - 0.05 * V);
    const cx = s.x + wv[0] * 0.07 * V * s.R, cy = s.y + wv[1] * 0.07 * V * s.R;
    const area = ((Rd + Ru) / 2) * Rc, k = s.q * (1 - perdida) / (I * area);
    const Rm = Math.max(Rd, Rc);
    const ia = Math.max(0, Math.floor((cx - Rm - x0) / celda)), ib = Math.min(nx - 1, Math.ceil((cx + Rm - x0) / celda));
    const ja = Math.max(0, Math.floor((y1 - (cy + Rm)) / celda)), jb = Math.min(ny - 1, Math.ceil((y1 - (cy - Rm)) / celda));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const dx = x0 + (i + 0.5) * celda - cx, dy = y1 - (j + 0.5) * celda - cy;
      const a = dx * wv[0] + dy * wv[1], c = -dx * wv[1] + dy * wv[0];
      const rho = Math.hypot(a / (a > 0 ? Rd : Ru), c / Rc);
      if (rho < 1) lamina[j * nx + i] += k * patron(rho, s.H, asp);
    }
  }
  // interior: puntos a más de un marco del borde (en los bordes irían aspersores sectoriales, que no se modelan)
  const borde = Math.max(cfg.sepLaterales, cfg.sepAspersores);
  const distBorde = (x, y) => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey;
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * ex, y - ay - t * ey));
    }
    return d;
  };
  const todos = [], interior = [];
  const pasoMuestra = Math.max(1, Math.round(Math.sqrt(nx * ny / 40000)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!dentroM[k]) continue;
    todos.push(lamina[k]);
    if (i % pasoMuestra === 0 && j % pasoMuestra === 0 && distBorde(x0 + (i + 0.5) * celda, y1 - (j + 0.5) * celda) >= borde) interior.push(lamina[k]);
  }
  const ref = interior.length >= 20 ? interior : todos;
  const media = ref.reduce((s, x) => s + x, 0) / ref.length;                        // mm/h que llegan al suelo (ya sin evaporación ni arrastre)
  const infil = cfg.suelo.infil;
  const sobra = todos.filter(x => x > infil).length / todos.length;
  // escorrentía en régimen permanente: lo que excede la infiltración básica en cada punto
  const sumaTodos = todos.reduce((s2, x) => s2 + x, 0);
  let escorrentia = sumaTodos > 0 ? todos.reduce((s2, x) => s2 + Math.max(0, x - infil), 0) / sumaTodos : 0;
  if (cfg.suelo.ga && sumaTodos > 0) {
    // con el suelo de la parcela: Green-Ampt durante el tiempo real de riego (el suelo empieza absorbiendo más y
    // encharca después). El tiempo depende de la eficiencia, que depende de la escorrentía: dos pasadas bastan.
    const perdidaAire = perdida, duRef = duCuarto(ref) / 100, pluvB = media / (1 - perdidaAire), cache = new Map();
    for (let it = 0; it < 3; it++) {
      const eaIt = Math.max(0.05, (1 - perdidaAire) * (1 - escorrentia) * duRef);
      const T = cfg.dosis / eaIt / Math.max(0.01, pluvB);
      let esc = 0;
      for (const x of todos) {
        const clave = Math.round(x * 4) / 4;
        if (!cache.has(clave)) cache.set(clave, x > 0 ? escorrentiaGreenAmpt(clave, T, cfg.suelo.ga.ks, cfg.suelo.ga.psiDt) / (clave * T) : 0);
        esc += x * cache.get(clave);
      }
      escorrentia = esc / sumaTodos; cache.clear();
    }
  }
  const H = aspersores.map(s => s.H), Q = aspersores.reduce((s, a) => s + a.q, 0);
  const fuera = aspersores.filter(s => s.H < asp.pmin * BAR || s.H > asp.pmax * BAR).length / aspersores.length;
  const diam = 2 * aspersorA(asp, asp.pn * BAR).r, maxPct = marcoMaximo(V, cfg.tresbolillo);
  const pctMarco = 100 * Math.max(cfg.sepLaterales, cfg.sepAspersores) / diam;
  const cu = cuChristiansen(ref), du = duCuarto(ref);
  // eficiencia de aplicación referida al cuarto más seco: Ea = (1 − PEA)·(1 − escorrentía)·DU
  const ea = (1 - perdida) * (1 - escorrentia) * du / 100;
  const pluvBruta = media / (1 - perdida);                                          // mm/h que salen de los aspersores
  const dosisBruta = ea > 0 ? cfg.dosis / ea : Infinity;
  const tiempoTurno = pluvBruta > 0 ? dosisBruta / pluvBruta : Infinity;
  if (pctMarco > maxPct) avisos.push(`Marco amplio para ese viento: el lado mayor es el ${Math.round(pctMarco)} % del diámetro mojado (máximo recomendado ${maxPct} %).`);
  if (fuera > 0.02) avisos.push(`${Math.round(fuera * 100)} % de los aspersores trabaja fuera de su rango de presión (${coma(asp.pmin)}–${coma(asp.pmax)} bar).`);
  if (peorVariacion > 0.2) avisos.push(`En algún lateral la presión varía un ${Math.round(peorVariacion * 100)} % (criterio de diseño: ≤ 20 %). Acorta los laterales, sube el diámetro o cambia por dónde entra el agua.`);
  if (sobra > 0.05) avisos.push(`La pluviometría supera la infiltración del suelo (${coma(infil)} mm/h) en el ${Math.round(sobra * 100)} % de la parcela: habrá encharcamientos y escorrentía.`);
  if (cu < 75) avisos.push(`Uniformidad baja (CU ${Math.round(cu)} %). Mínimos de referencia: 75 % en cultivos extensivos, 85 % en hortícolas o de alto valor.`);
  if (V > 4) avisos.push("Con más de 4 m/s de viento la uniformidad cae mucho: mejor regar de noche o con menos viento.");
  if (aspersores.some(a => a.H <= 0)) avisos.push("En algunos aspersores no llega presión (están demasiado altos respecto a la toma): sube la presión o pon la toma más arriba.");
  // laterales que se comen más de su parte (55 %) de la tolerancia de la subunidad: ¿bastaría con empezar en tubo más grueso?
  {
    const tol = 0.55 * RED.toleranciaSubunidad({ x: 0.5, hn: asp.pn * BAR });
    const peor = red.resultados.reduce((m, x) => { const d = Math.max(...x.r.H, x.H0) - Math.min(...x.r.H); return d > m.d ? { d, x } : m; }, { d: 0, x: null });
    const lista = Object.values(TUBOS.aspersion), sig = lista[lista.findIndex(t => t.di === cfg.tubo.di) + 1];
    if (peor.x && peor.d > tol && sig) {
      const rec = lateralTelescopico(peor.x.t, peor.x.H0, sig.di, cfg.tubo.di, emisor, tol);
      if (rec && !rec.todoFino) avisos.push(`El lateral peor pierde ${fmtB(peor.d / BAR)} bar dentro de él: con los primeros ${Math.ceil(rec.cambio)} m en ${sig.nombre} y el resto en ${cfg.tubo.nombre} cumpliría (lateral telescópico).`);
      else if (!rec) avisos.push(`El lateral peor pierde ${fmtB(peor.d / BAR)} bar dentro de él y ni todo en ${sig.nombre} cumpliría: acórtalo o aliméntalo por el centro.`);
    }
  }
  avisosRed(avisos, red, cfg);
  return {
    tipo: "aspersion", aspersores, tramos: traz.tramos, avisos,
    malla: { x0, y1, celda, nx, ny, lamina, dentro: dentroM }, ctx,
    metricas: {
      n: aspersores.length, laterales: traz.totalLineas, tramos: traz.tramos.length, caudalTotal: Q / 1000,
      presionMin: minimo(H) / BAR, presionMax: maximo(H) / BAR, presionMedia: H.reduce((s, x) => s + x, 0) / H.length / BAR,
      fueraRango: fuera, variacionMax: peorVariacion, velMax, pluviometria: media, pluvMax: percentil(todos, 0.98),
      cu, du, pea: perdida * 100, infil, sobreInfil: sobra, escorrentia, ea, pluvBruta, dosisNeta: cfg.dosis, dosisBruta,
      tiempo: tiempoTurno, tiempoTotal: tiempoTurno * red.turnos, turnos: red.turnos, caudalTurno: red.Qred / 1000,
      perdidaRed: red.perdidaRedMax / BAR, velRed: red.velRed, pctMarco, maxPct, interior: ref === interior, red: resumenRed(red),
    },
  };
}

/* ───────── Goteo ───────── */

/** Caudal (l/h) de un gotero a la presión H (mca). */
export function goteroA(g, H) {
  if (H <= 0) return 0;
  if (g.pc) return H >= g.hmin ? g.qn * Math.pow(H / g.hn, g.x) : g.qn * Math.pow(g.hmin / g.hn, g.x) * Math.sqrt(H / g.hmin);
  return g.qn * Math.pow(H / g.hn, g.x);
}

/**
 * Simula laterales de goteo sobre el polígono.
 * cfg: { gotero, sepLineas, sepGoteros, angulo, lMax, alimentacion, tubo, presion (bar), regulador, dosis, toma, porPlanta }
 */
export function simularGoteo(anillo, rejilla, h, cfg) {
  const g = cfg.gotero, ctx = crearContexto(rejilla, h, cfg.toma);
  const toma = { z: ctx.cota(cfg.toma[0], cfg.toma[1]) };
  const porLinea = 2 * cfg.lMax / cfg.sepGoteros;
  const agrupar = Math.max(1, Math.ceil(porLinea / 600));                       // tramos muy largos: grupos de goteros contiguos
  const traz = trazar(anillo, ctx, { angulo: cfg.angulo, sepLineas: cfg.sepLineas, sepEmisor: cfg.sepGoteros, lMax: cfg.lMax,
    alimentacion: cfg.alimentacion, maxEmisores: 60000, agrupar });
  if (!traz.tramos.length) throw new Error("No cabe ningún lateral con esa separación dentro de la zona.");
  const emisor = H => goteroA(g, H) * agrupar;
  const avisos = [], caudales = [], presiones = [];
  let peorVarP = 0, peorVarQ = 0, velMax = 0, fuera = 0, total = 0;
  const factorMuestreo = traz.simulados > 0 ? traz.longitudTotal / cfg.sepGoteros / traz.simulados : 1;   // goteros reales / simulados
  const red = resolverRed(traz.tramos, cfg, toma, ctx, emisor, cfg.tubo.di, traz.u, traz.v, factorMuestreo / agrupar, { kd: cfg.tubo.kd, porEmisor: agrupar },
    { tolerancia: RED.toleranciaSubunidad(g), Hreq: g.pc ? g.hmin : g.hn * 0.9 });
  for (const { t, H0, r } of red.resultados) {
    let hmin = Infinity, hmax = -Infinity, qmin = Infinity, qmax = -Infinity;
    t.res = [];
    t.emisores.forEach((e, i) => {
      const q1 = r.q[i] / agrupar;
      caudales.push(q1); presiones.push(r.H[i]); t.res.push(q1);
      hmin = Math.min(hmin, r.H[i]); hmax = Math.max(hmax, r.H[i]); qmin = Math.min(qmin, q1); qmax = Math.max(qmax, q1);
      if (r.H[i] < g.hmin || r.H[i] > g.hmax) fuera++;
      total++;
    });
    if (hmax > 0) peorVarP = Math.max(peorVarP, (hmax - hmin) / hmax);
    if (qmax > 0) peorVarQ = Math.max(peorVarQ, (qmax - qmin) / qmax);
    velMax = Math.max(velMax, r.vel);
    t.H0 = H0; t.Qin = r.Qin;
  }
  const qmed = caudales.reduce((s, x) => s + x, 0) / caudales.length;
  const o = [...caudales].sort((a, b) => a - b), q25 = o.slice(0, Math.max(1, Math.floor(o.length / 4))).reduce((s, x) => s + x, 0) / Math.max(1, Math.floor(o.length / 4));
  const n = Math.max(1, cfg.porPlanta || 1);
  const ue = 100 * (1 - 1.27 * g.cv / Math.sqrt(n)) * q25 / qmed;
  const goterosReales = traz.longitudTotal / cfg.sepGoteros;
  const pluv = qmed / (cfg.sepLineas * cfg.sepGoteros);
  const ea = Math.max(0, ue) / 100;                                                  // en goteo no hay evaporación en vuelo ni escorrentía
  const dosisBruta = ea > 0 ? cfg.dosis / ea : Infinity, tiempoTurno = pluv > 0 ? dosisBruta / pluv : Infinity;
  if (peorVarQ > 0.1) avisos.push(`El caudal varía hasta un ${Math.round(peorVarQ * 100)} % dentro de un lateral (criterio de diseño: ≤ 10 %).`);
  if (!g.pc && peorVarP > 0.2) avisos.push(`La presión varía hasta un ${Math.round(peorVarP * 100)} % en un lateral (≤ 20 % con goteros no compensantes).`);
  if (fuera / total > 0.02) avisos.push(`${Math.round(fuera / total * 100)} % de los emisores está fuera de su rango de presión (${coma((g.hmin / BAR).toFixed(1))}–${coma((g.hmax / BAR).toFixed(1))} bar).`);
  if (velMax > 1.5) avisos.push(`Velocidad de ${velMax.toFixed(1)} m/s a la entrada de algún lateral (máximo recomendado 1,5 m/s): acorta laterales o usa tubo de 20 mm.`);
  if (ue < 90) avisos.push(`Uniformidad de emisión ${Math.round(ue)} %: en goteo se busca ≥ 90 %.`);
  if (g.micro && cfg.sepGoteros < g.radio) avisos.push(`Microaspersores a ${coma(cfg.sepGoteros)} m con ${coma(g.radio)} m de radio: se solapan de más; lo normal es uno o dos por árbol, a la distancia del marco.`);
  if (g.micro && cfg.sepLineas > 2 * g.radio * 1.3) avisos.push(`Entre líneas ${coma(cfg.sepLineas)} m y el microaspersor moja ${coma(2 * g.radio)} m: queda una calle seca (normal en frutales, no en cultivos de cobertura total).`);
  avisosRed(avisos, red, cfg);
  if (cfg.tubo.pn && red.resultados.some(x => x.H0 > cfg.tubo.pn * BAR + 0.01)) avisos.push(`La presión a la entrada de algún lateral pasa de ${coma(cfg.tubo.pn)} bar, el máximo de esa tubería: pon reguladores o una de pared más gruesa.`);
  if (g.cinta && red.resultados.some(x => x.H0 > g.hmax + 0.01)) avisos.push("La cinta trabaja por encima de su presión recomendada: riesgo de reventones.");
  return {
    tipo: "goteo", tramos: traz.tramos, avisos, ctx, agrupar,
    metricas: {
      goteros: Math.round(goterosReales), simulados: total, laterales: traz.totalLineas, tramos: traz.tramos.length, muestreo: traz.paso,
      caudalTotal: red.Qtotal / 1000, qmed, qmin: o[0], qmax: o[o.length - 1], ue, cv: g.cv * 100,
      variacionQ: peorVarQ, variacionP: peorVarP, velMax, presionMin: minimo(presiones) / BAR, presionMax: maximo(presiones) / BAR,
      fueraRango: fuera / total, pluviometria: pluv, longitud: traz.longitudTotal, ea, dosisNeta: cfg.dosis, dosisBruta,
      tiempo: tiempoTurno, tiempoTotal: tiempoTurno * red.turnos, turnos: red.turnos, caudalTurno: red.Qred / 1000,
      perdidaRed: red.perdidaRedMax / BAR, velRed: red.velRed, red: resumenRed(red),
    },
  };
}

/* ───────── Pivot (fase 2) ───────── */

/** Emisores de pivot: radio mojado típico (m), presión del regulador (bar) y uniformidad de solape de referencia (%). */
/* Emisores de pivot. Alcances con boquilla #36 según los folletos de Nelson: difusor fijo 12,2 m de diámetro a 0,7 bar;
   Rotator R3000 (placa naranja) 21,3 m a 1,4 bar, trabaja a 1,0–2,0 bar; Spinner S3000 13,4 m a 1,0 bar y 1,8 m de altura;
   Accelerator 9,1–16,8 m a 0,4–1,0 bar. Boquillas numeradas en 1/128" (#10 a #50). */
export const EMISORES_PIVOT = {
  spray: { nombre: "Difusor fijo (spray, 0,7 bar)", radio: 6.1, preg: 0.7, cuBase: 90, pea: 0.6, boquillaMin: 10 },
  spinner: { nombre: "Spinner (1,0 bar)", radio: 6.7, preg: 1.0, cuBase: 91, pea: 0.65, boquillaMin: 10 },
  accelerator: { nombre: "Accelerator (0,7 bar)", radio: 6.5, preg: 0.7, cuBase: 91, pea: 0.65, boquillaMin: 12 },
  rotator: { nombre: "Rotator (1,4 bar)", radio: 10.7, preg: 1.4, cuBase: 92, pea: 0.7, boquillaMin: 14 },
  impacto: { nombre: "Aspersor de impacto (media presión)", radio: 13, preg: 2.8, cuBase: 88, pea: 1.0, boquillaMin: 10 },
};

/* ───────── Carta de boquillas del pivot ───────── */
const PULGADA_128 = 25.4 / 128;                                                  // mm por número de boquilla
const CD_BOQUILLA = 0.95;                                                        // coeficiente de descarga supuesto (orificio afilado)
/** Caudal (l/h) de una boquilla número n (1/128") a la presión H (mca). */
export const caudalBoquilla = (n, H) => CD_BOQUILLA * Math.PI * (n * PULGADA_128 / 1000) ** 2 / 4 * Math.sqrt(2 * 9.81 * Math.max(0, H)) * 3.6e6;
/** Número de boquilla exacto para un caudal (l/h) a la presión H (mca). */
export const numeroBoquilla = (q, H) => Math.sqrt(q / caudalBoquilla(1, H));

/**
 * Carta de boquillas: una salida cada `sep` m a lo largo del brazo de longitud L; cada una debe dar el caudal de su anillo
 * (Q·2r·Δr/R², con R el radio regado). Las boquillas van de una en una en números enteros entre el mínimo del emisor y #50;
 * cerca del centro, donde el caudal no llega a la boquilla mínima, se acumula hasta la salida siguiente (menos salidas).
 */
export function cartaBoquillas(L, R, Q, H, sep, boquillaMin = 10, boquillaMax = 50) {
  const salidas = [], qMin = caudalBoquilla(boquillaMin, H);
  let acumulado = 0, desde = 0;
  for (let r = sep; r <= L + 1e-9; r += sep) {
    const a = r - sep < 1e-9 ? 0 : r - sep / 2, b = r + sep > L + 1e-9 ? L : r + sep / 2;   // la primera y la última cubren hasta 0 y L
    acumulado += Q * 1000 * (b * b - a * a) / (R * R);                           // l/h de este tramo
    if (acumulado < qMin && r + sep <= L + 1e-9) continue;
    const exacto = numeroBoquilla(acumulado, H), n = Math.min(boquillaMax, Math.max(boquillaMin, Math.round(exacto)));
    salidas.push({ r, desde, qNecesario: acumulado, exacto, n, qReal: caudalBoquilla(n, H) });
    acumulado = 0; desde = r;
  }
  const errores = salidas.map(x => x.qReal / x.qNecesario - 1);
  return { salidas, errorMax: Math.max(...errores.map(Math.abs)), sobreMax: salidas.filter(x => x.exacto > boquillaMax + 0.5).length,
    qReal: salidas.reduce((a, x) => a + x.qReal, 0) / 1000, qNecesario: salidas.reduce((a, x) => a + x.qNecesario, 0) / 1000 };
}

/** Factor de la carta a lo largo del brazo: agua real / necesaria, ambas suavizadas igual con el ancho mojado de cada emisor
    (un triángulo de ±radio). Media 1 pesada por superficie: el caudal total lo fija la bomba, la carta solo lo reparte. */
export function factorCarta(carta, L, radioMojado, R = L, n = 120) {
  const w = Math.max(radioMojado, 1), tri = d => Math.max(0, 1 - Math.abs(d) / w);
  const finos = [];                                                               // lo necesario, en trocitos de 0,5 m
  for (let r = 0.25; r < L; r += 0.5) finos.push([r, 2 * r * 0.5 / (R * R)]);
  const f = new Float64Array(n + 1);
  for (let k = 0; k <= n; k++) {
    const r = k / n * L;
    let real = 0, nec = 0;
    for (const x of carta.salidas) real += x.qReal * tri(x.r - r);
    for (const [rf, peso] of finos) nec += peso * tri(rf - r);
    f[k] = nec > 0 ? real / nec : 1;
  }
  let suma = 0, pesos = 0;
  for (let k = 0; k <= n; k++) { const r = k / n * L; suma += f[k] * r; pesos += r; }
  const media = suma / pesos;
  return f.map(x => x / media);
}
/** Tubería del pivot (acero galvanizado): diámetro interior (mm). */
export const TUBOS_PIVOT = {
  t6: { nombre: '6 5/8" (168 mm)', di: 162 },
  t8: { nombre: '8 5/8" (219 mm)', di: 213 },
  t10: { nombre: '10" (254 mm)', di: 248 },
};
/** Tubería más pequeña del catálogo en la que el agua no pasa de 2,5 m/s (o la mayor). */
export function tuboPivotPara(Q) {
  const lista = Object.entries(TUBOS_PIVOT);
  for (const [k, t] of lista) if (Q / 3600 / (Math.PI * (t.di / 1000) ** 2 / 4) <= 2.5) return k;
  return lista[lista.length - 1][0];
}
/** Pérdida de carga unitaria (m/m), Hazen-Williams: Q en m³/h, D en mm, C = 130 (acero galvanizado). */
export const hazenWilliams = (Q, D, C = 130) => 10.67 * Math.pow(Math.max(Q, 0) / 3600, 1.852) / (Math.pow(C, 1.852) * Math.pow(D / 1000, 4.87));

/** Fracción del agua que escurre al pasar el brazo (elipse en el tiempo frente a infiltración de Horton y almacenamiento en superficie). */
export function escorrentiaPase(Ipico, tApp, dosis, fc, pendientePct) {
  if (!(Ipico > 0 && tApp > 0 && dosis > 0)) return 0;
  const f0 = 3 * fc, k = 2;                                      // h⁻¹; suelo con algo de humedad al empezar el pase
  const S = Math.max(0.5, 3 * (1 - Math.min(1, pendientePct / 8)));   // mm retenidos en charquitos; menos cuanto más pendiente
  let exceso = 0;
  const N = 40, dt = tApp / N;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) * dt, x = (t - tApp / 2) / (tApp / 2);
    const I = Ipico * Math.sqrt(Math.max(0, 1 - x * x)), f = fc + (f0 - fc) * Math.exp(-k * t);
    exceso += Math.max(0, I - f) * dt;
  }
  return Math.min(1, Math.max(0, exceso - S) / dosis);
}

/** Ángulo de brújula (0 = norte, 90 = este) del punto (x, y) local. */
const rumbo = (x, y) => (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
/** ¿Está el rumbo dentro del sector [desde, hasta] (en sentido horario)? */
export function enSector(a, desde, hasta) {
  if (desde === hasta || Math.abs(hasta - desde) >= 360) return true;
  const d = ((a - desde) % 360 + 360) % 360, ancho = ((hasta - desde) % 360 + 360) % 360;
  return d <= ancho;
}

/** Punto más alejado de los bordes (polo de inaccesibilidad aproximado) y su distancia al borde (m). */
export function mejorCentro(anillo, rejilla, h) {
  const c0 = anillo.reduce((s, p) => [s[0] + p[0] / anillo.length, s[1] + p[1] / anillo.length], [0, 0]);
  const ctx = crearContexto(rejilla, h, c0), poly = anillo.map(ctx.aLocal);
  const dist = (x, y) => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey;
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * ex, y - ay - t * ey));
    }
    return dentro([x, y], poly) ? d : -d;
  };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let mejor = [0, 0], dm = -Infinity, paso = Math.max(x1 - x0, y1 - y0) / 24;
  if (!(paso > 0)) return { centro: c0, distancia: 0 };                         // polígono degenerado: sin bucle infinito
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, radio = Math.max(x1 - x0, y1 - y0) / 2;
  for (let ronda = 0; ronda < 6; ronda++) {                     // rejilla cada vez más fina alrededor del mejor punto
    for (let x = cx - radio; x <= cx + radio; x += paso) for (let y = cy - radio; y <= cy + radio; y += paso) {
      const d = dist(x, y);
      if (d > dm) { dm = d; mejor = [x, y]; }
    }
    cx = mejor[0]; cy = mejor[1]; radio = paso * 2; paso /= 4;
  }
  return { centro: ctx.aGeo(mejor), distancia: Math.max(0, dm) };
}

/**
 * Simula un pivot sobre el recinto.
 * cfg: { emisor, longitud (m), canon (bool), sectorDesde, sectorHasta (rumbos), caudalEsp (l/s/ha), velocidad (m/min de la última torre),
 *        temporizador (%), tubo, presion (bar en el punto pivot), regulador, viento, nocturno, suelo, dosis (mm), toma (= punto pivot) }
 * pend: pendiente (%) por celda del MDT, para la escorrentía y las rodadas.
 */
export function simularPivot(anillo, rejilla, h, pend, cfg) {
  const em = cfg.emisor, ctx = crearContexto(rejilla, h, cfg.toma), z0 = ctx.cota(cfg.toma[0], cfg.toma[1]);
  const L = cfg.longitud, canon = cfg.canon ? 18 : 0, R = L + canon + em.radio * 0.5;   // radio regado (m)
  const sectorCompleto = cfg.sectorDesde === cfg.sectorHasta;
  const fraccion = sectorCompleto ? 1 : (((cfg.sectorHasta - cfg.sectorDesde) % 360 + 360) % 360) / 360;
  const areaRegada = Math.PI * R * R * fraccion;                                  // m²
  const Q = cfg.caudalEsp * areaRegada / 10000 * 3.6;                             // m³/h
  const vel = cfg.velocidad * 60 * (cfg.temporizador / 100);                       // m/h de la última torre
  const T = 2 * Math.PI * L * fraccion / vel;                                       // h por vuelta (o por pasada del sector)
  const dosisVuelta = Q * T / areaRegada * 1000;                                    // mm
  const perdida = Math.min(0.3, pea(cfg.viento || 0, cfg.nocturno) / 100 * em.pea);
  const [w, s, e, n] = rejilla.caja, celdaDe = (lon, lat) => {
    const i = Math.floor((lon - w) / (e - w) * rejilla.cols), j = Math.floor((n - lat) / (n - s) * rejilla.rows);
    return Math.min(rejilla.rows - 1, Math.max(0, j)) * rejilla.cols + Math.min(rejilla.cols - 1, Math.max(0, i));
  };
  // hidráulica a lo largo del brazo: Q(r) = Q·(1 − r²/R²), pérdidas con Hazen-Williams
  const NR = 60, hf = new Float64Array(NR + 1);
  for (let k = 1; k <= NR; k++) {
    const r = (k - 0.5) / NR * L, Qr = Q * (1 - (r * r) / (R * R));
    hf[k] = hf[k - 1] + hazenWilliams(Qr, cfg.tubo.di) * L / NR;
  }
  const Hp = cfg.presion * BAR, Hreg = em.preg * BAR, margenReg = 0.35 * BAR;
  // carta de boquillas calculada para la presión de diseño del emisor
  const carta = cartaBoquillas(L, R, Q, Hreg, cfg.sepSalidas || 3, em.boquillaMin || 10);
  const fCarta = factorCarta(carta, L, em.radio, R), NC = fCarta.length - 1;
  const cartaEn = r => (r > L ? 1 : fCarta[Math.min(NC, Math.round(r / L * NC))]);
  const hfEn = r => hf[Math.min(NR, Math.round(r / L * NR))];
  // Las boquillas están calculadas para la presión nominal del emisor (con o sin reguladores).
  const presionEmisor = (r, z) => {
    const H = Hp - hfEn(Math.min(r, L)) - (z - z0);
    if (!cfg.regulador) return { H, diseño: Hreg };
    return { H: H >= Hreg + margenReg ? Hreg : Math.max(0, H - margenReg), diseño: Hreg };
  };
  /** Caudal relativo del emisor frente al nominal: √(H/Hn); por debajo de la mitad de la nominal el emisor no reparte bien y cae a 0. */
  const factorCaudal = (H, Hn) => {
    if (!(H > 0) || !(Hn > 0)) return 0;
    return H >= 0.5 * Hn ? Math.sqrt(H / Hn) : Math.sqrt(0.5) * (H / (0.5 * Hn));
  };
  // muestreo en una malla local que cubre el recinto y el círculo
  const poly = anillo.map(ctx.aLocal);
  let x0 = -R, y0 = -R, x1 = R, y1 = R;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const celda = Math.max(2, Math.sqrt((x1 - x0) * (y1 - y0) / 90000));
  const nx = Math.ceil((x1 - x0) / celda), ny = Math.ceil((y1 - y0) / celda);
  const lamina = new Float32Array(nx * ny), escorre = new Float32Array(nx * ny), clase = new Uint8Array(nx * ny);   // 1 regado dentro · 2 regado fuera · 3 sin regar
  let aDentro = 0, aFuera = 0, aSin = 0, aRecinto = 0, sumaEsc = 0, sumaAgua = 0, escExt = 0, aguaExt = 0, sumaFactor = 0, areaFactor = 0;
  const muestras = [], pesos = [], presiones = [];
  let pendMaxRodada = 0, Hmin = Infinity, Hmax = -Infinity;
  const torres = Math.max(1, Math.round(L / 54)), radiosTorre = Array.from({ length: torres }, (_, i) => (i + 1) * L / torres);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * celda, y = y1 - (j + 0.5) * celda, k = j * nx + i;
    const r = Math.hypot(x, y), enRecinto = dentro([x, y], poly);
    const regado = r <= R && enSector(rumbo(x, y), cfg.sectorDesde, cfg.sectorHasta);
    const a = celda * celda;
    if (enRecinto) aRecinto += a;
    if (!regado) { if (enRecinto) { aSin += a; clase[k] = 3; } continue; }
    clase[k] = enRecinto ? 1 : 2;
    if (enRecinto) aDentro += a; else aFuera += a;
    const [lon, lat] = ctx.aGeo([x, y]), z = ctx.cota(lon, lat), c = celdaDe(lon, lat);
    const rr = Math.max(r, 1);
    const { H, diseño } = presionEmisor(rr, z);
    const factor = factorCaudal(H, diseño);
    sumaFactor += factor * a; areaFactor += a;
    const d = dosisVuelta * factor * (1 - perdida) * cartaEn(rr);
    // pluviometría pico y tiempo de paso a esa distancia
    const lambda = 2 * rr * Q / (R * R);                                            // m³/h por metro de brazo
    const Ipico = (4 / Math.PI) * lambda / (2 * em.radio) * 1000;                  // mm/h (patrón elíptico)
    const tApp = 2 * em.radio / (2 * Math.PI * rr / (T / fraccion));               // h que tarda en pasar el brazo
    const fr = escorrentiaPase(Ipico * factor * (1 - perdida), tApp, d, cfg.suelo.infil, pend[c] || 0);   // la lluvia que llega al suelo
    lamina[k] = d; escorre[k] = fr;
    if (enRecinto) {
      muestras.push(d); pesos.push(a);
      sumaEsc += fr * d * a; sumaAgua += d * a;
      if (r > (2 / 3) * R) { escExt += fr * d * a; aguaExt += d * a; }
      if (r <= L) { Hmin = Math.min(Hmin, H); Hmax = Math.max(Hmax, H); presiones.push(H); }
    }
  }
  // rodadas: pendiente máxima bajo cada torre
  for (const rt of radiosTorre) for (let g = 0; g < 360; g += 3) {
    if (!enSector(g, cfg.sectorDesde, cfg.sectorHasta)) continue;
    const x = rt * Math.sin(g * Math.PI / 180), y = rt * Math.cos(g * Math.PI / 180), [lon, lat] = ctx.aGeo([x, y]);
    pendMaxRodada = Math.max(pendMaxRodada, pend[celdaDe(lon, lat)] || 0);
  }
  // uniformidad: la debida a presión y cota (ponderada por superficie) combinada con la de solape de los emisores
  let m = 0, pt = 0;
  muestras.forEach((v, i) => { m += v * pesos[i]; pt += pesos[i]; });
  m = pt ? m / pt : 0;
  let dev = 0;
  muestras.forEach((v, i) => { dev += Math.abs(v - m) * pesos[i]; });
  const hayMuestras = pt > 0;
  const cuPresion = hayMuestras && m > 0 ? 100 * (1 - dev / (pt * m)) : NaN;
  const cu = hayMuestras ? Math.max(0, Math.min(100, 100 - Math.hypot(100 - Math.max(0, cuPresion), 100 - em.cuBase))) : NaN;
  const du = Number.isFinite(cu) ? Math.max(0, 100 - (100 - cu) / 0.63) : NaN;   // relación habitual CU ≈ 100 − 0,63·(100 − DU)
  // presión necesaria en el punto pivot para que todo el círculo trabaje bien, y velocidad del agua al entrar al brazo
  let hNecesaria = 0;
  for (let k = 1; k <= 12; k++) {
    const r = k / 12 * L;
    for (let g = 0; g < 360; g += 10) {
      if (!enSector(g, cfg.sectorDesde, cfg.sectorHasta)) continue;
      const z = ctx.cota(...ctx.aGeo([r * Math.sin(g * Math.PI / 180), r * Math.cos(g * Math.PI / 180)]));
      const minimo = cfg.regulador ? Hreg + margenReg : em.preg * BAR;
      hNecesaria = Math.max(hNecesaria, minimo + hfEn(r) + (z - z0));
    }
  }
  const velTubo = Q / 3600 / (Math.PI * (cfg.tubo.di / 1000) ** 2 / 4);
  const IpicoExt = (4 / Math.PI) * (2 * L * Q / (R * R)) / (2 * em.radio) * 1000;
  const fraccionEsc = sumaAgua ? sumaEsc / sumaAgua : 0, escExterior = aguaExt ? escExt / aguaExt : 0;
  // caudal y dosis reales: las boquillas sin presión suficiente dan menos agua que la de diseño
  const factorMedio = areaFactor > 0 ? sumaFactor / areaFactor : 1;
  const Qreal = Q * factorMedio, brutaVuelta = dosisVuelta * factorMedio;
  const ea = Number.isFinite(du) ? (1 - perdida) * (1 - fraccionEsc) * du / 100 : 0;
  const netaVuelta = brutaVuelta * ea;
  // temporizador para la dosis neta pedida: la dosis por vuelta es inversamente proporcional al temporizador
  const tempNecesario = netaVuelta > 0 ? cfg.temporizador * netaVuelta / cfg.dosis : Infinity;
  let recomendacion;
  if (!(netaVuelta > 0)) recomendacion = { tipo: "imposible" };
  else if (tempNecesario > 100) recomendacion = { tipo: "maximo", netaAl100: netaVuelta * cfg.temporizador / 100 };
  else if (tempNecesario < 5) recomendacion = { tipo: "vueltas", vueltas: Math.ceil(cfg.dosis / (netaVuelta * cfg.temporizador / 5)), temporizador: 5 };
  else recomendacion = { tipo: "temporizador", temporizador: tempNecesario };
  let zExtremo = -Infinity;                                       // punto más alto que recorre el extremo del brazo
  for (let g = 0; g < 360; g += 5) if (enSector(g, cfg.sectorDesde, cfg.sectorHasta)) zExtremo = Math.max(zExtremo, ctx.cota(...ctx.aGeo([L * Math.sin(g * Math.PI / 180), L * Math.cos(g * Math.PI / 180)])));
  const hEnd = Hp - hfEn(L) - (zExtremo - z0);
  const avisos = [];
  if (velTubo > 3) avisos.push(`El agua va a ${velTubo.toLocaleString("es-ES", { maximumFractionDigits: 1 })} m/s por la tubería del brazo (≈ 2,5–3 m/s como mucho): con este caudal hace falta más diámetro.`);
  if (hfEn(L) > 0.3 * Hp) avisos.push(`Se pierden ${fmtB(hfEn(L) / BAR)} bar a lo largo del brazo, demasiado para ${fmtB(cfg.presion)} bar en el punto pivot: sube el diámetro o la presión.`);
  if (cfg.presion * BAR < hNecesaria - 0.5) avisos.push(`Para que todo el círculo riegue bien harían falta ≈ ${fmtB(hNecesaria / BAR)} bar en el punto pivot.`);
  if (aRecinto && aSin / aRecinto > 0.25) avisos.push(`Queda sin regar el ${Math.round(aSin / aRecinto * 100)} % del recinto (esquinas). Un sector, un cañón final o completar con cobertura lo reducen.`);
  if (aFuera > 0.02 * areaRegada) avisos.push(`El pivot riega ${fmtHa(aFuera)} fuera del recinto: acorta el brazo, muévelo o usa un sector.`);
  if (carta.sobreMax) avisos.push(`${carta.sobreMax} salidas del extremo necesitarían boquillas mayores que la #50: acerca las salidas o baja el caudal.`);
  if (escExterior > 0.1) avisos.push(`Riesgo de escorrentía en el tercio exterior (≈ ${Math.round(escExterior * 100)} % del agua): pluviometría pico de ${Math.round(IpicoExt)} mm/h frente a ≈ ${coma(cfg.suelo.infil)} mm/h de infiltración. Usa emisores de más alcance, sube la velocidad o reduce la dosis por vuelta.`);
  if (pendMaxRodada > 15) avisos.push(`Pendiente de hasta ${Math.round(pendMaxRodada)} % bajo las torres: por encima de ≈ 15 % hay riesgo de patinaje y roderas profundas.`);
  if (cfg.regulador && Hmin < Hreg - 0.1) avisos.push(`En parte del círculo la presión no llega a la de los reguladores (${fmtB(em.preg)} bar + ${fmtB(margenReg / BAR)} de margen): sube la presión en el punto pivot.`);
  if (!cfg.regulador && Hmax > 0 && (Hmax - Hmin) / Hmax > 0.2) avisos.push(`Sin reguladores, la presión de los emisores varía un ${Math.round((Hmax - Hmin) / Hmax * 100)} % por la cota: con este relieve conviene ponerlos.`);
  if (cfg.canon && hEnd < 2 * BAR) avisos.push("El cañón final necesita ≈ 2–3 bar en el extremo: con esta presión haría falta una bomba de refuerzo.");
  if (brutaVuelta > 25) avisos.push(`Dosis por vuelta alta (${Math.round(brutaVuelta)} mm): en pivot se suelen dar dosis pequeñas y frecuentes para no encharcar.`);
  if (L > 800) avisos.push("Más de 800 m de brazo es poco habitual.");
  if (!hayMuestras) avisos.push("El círculo del pivot no toca el recinto: muévelo o pulsa «Ajustar al recinto».");
  else if (cu < 85) avisos.push(`Uniformidad estimada ${Math.round(cu)} %: en pivot se busca ≥ 85 %.`);
  if (factorMedio < 0.97) avisos.push(`Por falta de presión, el pivot da un ${Math.round((1 - factorMedio) * 100)} % menos de agua que la de diseño.`);
  if (recomendacion.tipo === "maximo") avisos.push(`Ni al 100 % baja de ${fmtB(recomendacion.netaAl100)} mm netos por vuelta: más que los ${fmtB(cfg.dosis)} mm pedidos.`);
  return {
    tipo: "pivot", ctx, R, L, torres: radiosTorre, malla: { x0, y1, celda, nx, ny, lamina, dentro: clase, escorre },
    avisos,
    metricas: {
      areaRegada: areaRegada / 10000, dentro: aDentro / 10000, fuera: aFuera / 10000, sinRegar: aSin / 10000, recinto: aRecinto / 10000,
      caudal: Qreal, caudalDiseño: Q, caudalEsp: cfg.caudalEsp, tiempoVuelta: T, dosisVuelta: brutaVuelta, dosisNeta: netaVuelta, ea, du,
      factorMedio, pea: perdida * 100, pluvPico: IpicoExt, escorrentia: fraccionEsc, escorrentiaExterior: escExterior, cu, cuPresion, recomendacion,
      presionMin: Number.isFinite(Hmin) ? Hmin / BAR : NaN, presionMax: Number.isFinite(Hmax) ? Hmax / BAR : NaN, torres,
      pendMaxRodada,
      velocidadExtremo: vel / 60, presionNecesaria: hNecesaria / BAR, velTubo, perdidaBrazo: hfEn(L) / BAR,
      carta: { salidas: carta.salidas.length, nMin: Math.min(...carta.salidas.map(x => x.n)), nMax: Math.max(...carta.salidas.map(x => x.n)),
        errorMax: carta.errorMax, sobreMax: carta.sobreMax, lista: carta.salidas, sep: cfg.sepSalidas || 3 },
    },
  };
}
/* ───────── Para la vista 3D: agua por celda del MDT ───────── */

/** Lámina (mm/h) media en cada celda de la rejilla del relieve y fracción que escurre por exceder la infiltración. */
export function aRejilla(res, rejilla, infil, mascara = null) {
  const n = rejilla.cols * rejilla.rows, suma = new Float32Array(n), cuenta = new Uint16Array(n);
  const [w, s, e, nn] = rejilla.caja;
  const celdaDe = (lon, lat) => {
    const i = Math.floor((lon - w) / (e - w) * rejilla.cols), j = Math.floor((nn - lat) / (nn - s) * rejilla.rows);
    return i >= 0 && j >= 0 && i < rejilla.cols && j < rejilla.rows ? j * rejilla.cols + i : -1;
  };
  const escSuma = res.tipo === "pivot" ? new Float32Array(n) : null;
  if (res.tipo === "aspersion" || res.tipo === "pivot") {
    const m = res.malla;
    for (let j = 0; j < m.ny; j++) for (let i = 0; i < m.nx; i++) {
      const k = j * m.nx + i;
      if (!m.dentro[k]) continue;
      const [lon, lat] = res.ctx.aGeo([m.x0 + (i + 0.5) * m.celda, m.y1 - (j + 0.5) * m.celda]);
      const c = celdaDe(lon, lat);
      if (c >= 0) { suma[c] += m.lamina[k]; cuenta[c]++; if (escSuma) escSuma[c] += m.escorre[k]; }
    }
  } else {
    for (const t of res.tramos) t.emisores.forEach((e, i) => { const c = celdaDe(e.lon, e.lat); if (c >= 0) { suma[c] += t.res[i]; cuenta[c]++; } });
  }
  const peso = new Float32Array(n), escorre = new Float32Array(n);
  for (let k = 0; k < n; k++) if (cuenta[k]) peso[k] = suma[k] / cuenta[k];
  if (res.tipo === "goteo" && mascara) {
    // en goteo solo se simulan algunas líneas: se reparte su caudal a las celdas vecinas de la parcela
    const c = rejilla.cols;
    for (let pasada = 0; pasada < 8; pasada++) {
      const prev = peso.slice();
      for (let k = 0; k < n; k++) {
        if (prev[k] > 0 || !mascara[k]) continue;
        let s2 = 0, m2 = 0;
        const col = k % c;
        for (const d of [1, -1, c, -c]) {
          if ((d === 1 && col === c - 1) || (d === -1 && col === 0) || k + d < 0 || k + d >= n) continue;   // sin saltar de fila
          const v2 = prev[k + d]; if (v2 > 0) { s2 += v2; m2++; }
        }
        if (m2) peso[k] = s2 / m2;
      }
    }
  }
  for (let k = 0; k < n; k++) {
    if (res.tipo === "pivot") escorre[k] = cuenta[k] ? escSuma[k] / cuenta[k] : 0;
    else escorre[k] = res.tipo === "aspersion" && peso[k] > infil ? (peso[k] - infil) / peso[k] : 0;
  }
  return { peso, escorre };
}
