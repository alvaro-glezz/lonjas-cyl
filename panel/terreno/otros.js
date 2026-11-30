/* Otros sistemas de riego.

   - Cañón enrollador: la lámina a una distancia x del pasillo es la integral del patrón del cañón a lo largo del avance;
     se superponen los pasillos vecinos y se calcula el CU. Separación recomendada entre pasillos según el viento (NRCS
     NEH 623 cap. 11): 80 % del diámetro sin viento, 75 % hasta 2,2 m/s, 70 % hasta 4,5 m/s, 55 % con más.
   - Lateral de avance frontal: caudal repartido igual a lo largo del lateral; dosis = Q/(v·L); pluviometría pico con
     patrón elíptico, (4/π)·(Q/L)/(2·radio).
   - Pivot con brazo de esquina: superficie de un cuadrado de lado 2L que se riega y caudal máximo con el brazo extendido.
   - Riego de dosis variable (VRI) por velocidad en el pivot: por sectores de 10°, escorrentía media y velocidad propuesta.
   - Surcos y tablares (inundación): balance de volumen de Walker y Skogerboe (FAO, Riego y Drenaje 45), avance x = p·t^r
     por el método de los dos puntos, infiltración de Kostiakov-Lewis Z = k·τ^a + f0·τ ajustada a la Green-Ampt del suelo,
     sección del surco con Manning, recesión vertical en el corte (simplificación habitual en surcos con pendiente). */

/* ───────── Cañón enrollador ───────── */

/** Patrón radial del cañón (relativo, ρ = r/R): elíptico, como los de los cañones de gran caudal, con algo menos de agua junto al cañón. */
const patronCanon = rho => (rho >= 1 ? 0 : Math.sqrt(1 - rho * rho) * (0.8 + 0.2 * Math.min(1, rho / 0.2)));

/** Lámina relativa a una distancia x (m) del pasillo, integrando el patrón a lo largo del avance. */
function laminaPasillo(x, R) {
  if (Math.abs(x) >= R) return 0;
  const yMax = Math.sqrt(R * R - x * x), n = 60;
  let s = 0;
  for (let k = 0; k < n; k++) { const y = (k + 0.5) / n * yMax; s += patronCanon(Math.hypot(x, y) / R) * yMax / n; }
  return 2 * s;
}

export const separacionRecomendada = viento => (viento <= 0.5 ? 0.8 : viento <= 2.2 ? 0.75 : viento <= 4.5 ? 0.7 : 0.55);

/**
 * Cañón enrollador. o: { Q (m³/h), radio (m), sep (m entre pasillos), vel (m/h del carro), viento (m/s), sector (°, 270 típico),
 * infil (mm/h) }.
 */
export function canon(o) {
  // el viento estrecha la franja mojada (de forma orientativa: −6 % del radio por m/s)
  const R = o.radio * Math.max(0.6, 1 - 0.06 * (o.viento || 0)), S = o.sep;
  const N = 80, laminas = [];
  for (let k = 0; k < N; k++) {
    const x = (k + 0.5) / N * S;                                                  // entre dos pasillos
    let z = 0;
    for (let j = -4; j <= 4; j++) z += laminaPasillo(x - j * S, R);
    laminas.push(z);
  }
  const media = laminas.reduce((a, x) => a + x, 0) / N;
  // Christiansen puede salir negativo si quedan franjas secas: se acota a 0
  const cu = Math.max(0, 100 * (1 - laminas.reduce((a, x) => a + Math.abs(x - media), 0) / (N * media)));
  const ordenadas = [...laminas].sort((a, b) => a - b), du = 100 * ordenadas.slice(0, N / 4).reduce((a, x) => a + x, 0) / (N / 4) / media;
  const dosis = o.Q / (o.vel * S) * 1000;                                         // mm
  const sector = (o.sector || 270) / 360;
  const pluvMedia = o.Q / (Math.PI * o.radio * o.radio * sector) * 1000;          // mm/h en el área mojada
  const recomendada = separacionRecomendada(o.viento || 0) * 2 * o.radio;
  const avisos = [];
  const secas = laminas.filter(x => x <= 1e-9).length / N;
  if (secas > 0) avisos.push(`Pasillos a ${Math.round(S)} m con ${Math.round(R)} m de alcance${o.viento ? " con ese viento" : ""}: queda sin regar el ${Math.round(secas * 100)} % del terreno entre pasillos; lo recomendado es ≤ ${Math.round(recomendada)} m.`);
  else if (S > recomendada * 1.02) avisos.push(`Pasillos a ${Math.round(S)} m: con ese viento lo recomendado es ≤ ${Math.round(recomendada)} m (${Math.round(separacionRecomendada(o.viento || 0) * 100)} % del diámetro).`);
  if (o.infil && pluvMedia > o.infil) avisos.push(`El cañón echa ${pluvMedia.toFixed(0)} mm/h de media en su círculo, más que la infiltración del suelo (${o.infil} mm/h): escorrentía y costra.`);
  return { cu, du, dosis, pluvMedia, recomendada, horasPorHa: 1e4 / (o.vel * S), avisos };
}

/* ───────── Lateral de avance frontal ───────── */

/** o: { largoLateral (m), largoCampo (m), Q (m³/h), vel (m/min), radio (m del emisor) }. */
export function lateralAvance(o) {
  const v = o.vel * 60, dosis = o.Q / (v * o.largoLateral) * 1000;                // mm
  const lambda = o.Q / o.largoLateral;                                             // m³/h por m
  const pluvPico = (4 / Math.PI) * lambda / (2 * o.radio) * 1000;                  // mm/h
  return { dosis, pluvPico, horasPasada: o.largoCampo / v, tApp: 2 * o.radio / v, ha: o.largoLateral * o.largoCampo / 1e4,
    caudalEsp: o.Q / 3.6 / (o.largoLateral * o.largoCampo / 1e4) };
}

/* ───────── Pivot con esquina ───────── */

/** Cuadrado de lado 2L con pivot de brazo L; el brazo de esquina llega a una fracción f de las esquinas. */
export function pivotEsquina(L, f = 0.85) {
  const cuadrado = 4 * L * L, circulo = Math.PI * L * L, esquinas = cuadrado - circulo;
  const conEsquina = circulo + f * esquinas, Rmax = L + f * (Math.SQRT2 - 1) * L;
  return { cuadrado: cuadrado / 1e4, circulo: circulo / 1e4, conEsquina: conEsquina / 1e4, ganancia: f * esquinas / 1e4,
    pctSin: circulo / cuadrado * 100, pctCon: conEsquina / cuadrado * 100, factorCaudalMax: (Rmax / L) ** 2 };
}

/* ───────── Riego de dosis variable del pivot ───────── */

/** Por sectores de `paso` grados: dosis y escorrentía medias de las celdas regadas dentro del recinto, y velocidad propuesta. */
export function vriPivot(malla, paso = 10) {
  const n = Math.round(360 / paso), suma = Array.from({ length: n }, () => ({ agua: 0, esc: 0, celdas: 0 }));
  for (let j = 0; j < malla.ny; j++) for (let i = 0; i < malla.nx; i++) {
    const k = j * malla.nx + i;
    if (malla.dentro[k] !== 1) continue;
    const x = malla.x0 + (i + 0.5) * malla.celda, y = malla.y1 - (j + 0.5) * malla.celda;
    const rumbo = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360, s = Math.min(n - 1, Math.floor(rumbo / paso));
    suma[s].agua += malla.lamina[k]; suma[s].esc += malla.lamina[k] * malla.escorre[k]; suma[s].celdas++;
  }
  return suma.map((x, s) => {
    const esc = x.agua > 0 ? x.esc / x.agua : 0;
    // si escurre, ir más deprisa: la dosis por pasada baja y cabe en lo que infiltra (tope ×2)
    const factor = esc > 0.03 ? Math.min(2, 1 / (1 - esc)) : 1;
    return { desde: s * paso, hasta: (s + 1) * paso, celdas: x.celdas, dosis: x.celdas ? x.agua / x.celdas : 0, escorrentia: esc, velocidad: factor };
  }).filter(x => x.celdas > 0);
}

/* ───────── Surcos y tablares ───────── */

/** Ajusta Kostiakov-Lewis (Z en m, τ en min) a la infiltración acumulada de Green-Ampt encharcada (ks mm/h, psiDt mm). */
export function kostiakovDeGreenAmpt(ks, psiDt) {
  const F = t => {                                                                // mm infiltrados en t horas, encharcado desde el inicio
    let f = Math.max(ks * t, Math.sqrt(2 * ks * psiDt * t));
    for (let i = 0; i < 50; i++) { const g = f - psiDt * Math.log(1 + f / psiDt) - ks * t, d = f / (psiDt + f); f -= g / d; }
    return f;
  };
  const f0 = ks / 1000 / 60;                                                       // m/min
  const xs = [], ys = [];
  for (const min of [5, 10, 20, 40, 60, 120, 240, 480]) {
    const z = F(min / 60) / 1000 - f0 * min;
    if (z > 0) { xs.push(Math.log(min)); ys.push(Math.log(z)); }
  }
  const mx = xs.reduce((a, x) => a + x, 0) / xs.length, my = ys.reduce((a, y) => a + y, 0) / ys.length;
  const a = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  return { k: Math.exp(my - a * mx), a: Math.min(0.95, Math.max(0.05, a)), f0, F };
}

/** Área mojada (m²) del surco trapecial (base b, talud z:1) con caudal Q (m³/s), pendiente S y Manning n. */
export function areaNormal(Q, S, n, b = 0.1, z = 1) {
  if (S <= 0) S = 1e-5;
  let y = 0.05;
  for (let i = 0; i < 80; i++) {
    const A = (b + z * y) * y, P = b + 2 * y * Math.sqrt(1 + z * z), q = A * (A / P) ** (2 / 3) * Math.sqrt(S) / n;
    y *= (Q / q) ** 0.4;
  }
  return (b + z * y) * y;
}

/**
 * Surco o tablar. o: { L (m), S (pendiente m/m), Q0 (l/s), sep (m: separación entre surcos o anchura del tablar),
 * n (Manning), kost {k, a, f0} por m² (m, min), tco (min, corte), zReq (mm netos), cerrado (sin desagüe), b, talud }.
 */
export function surcos(o) {
  const Q = o.Q0 / 1000 * 60, A0 = areaNormal(o.Q0 / 1000, o.S, o.n, o.b ?? 0.1, o.talud ?? 1);   // m³/min, m²
  const K = { k: o.kost.k * o.sep, a: o.kost.a, f0: o.kost.f0 * o.sep };                         // por metro de surco (m³/m)
  const sy = 0.77;
  // dos puntos: tiempos para llegar a L/2 y a L con el balance de volumen; r se itera
  let r = 0.6, tL = 0, tM = 0;
  // g(t) = volumen que entra − superficie − infiltrado: empieza negativa, baja y luego sube si el caudal supera la infiltración
  // básica; la raíz se busca con horquilla y bisección (Newton se escapaba a tiempos negativos con poco caudal)
  const tiempo = x => {
    const sz = (K.a + r * (1 - K.a) + 1) / ((1 + K.a) * (1 + r));
    const g = t => Q * t - sy * A0 * x - sz * K.k * Math.pow(t, K.a) * x - K.f0 * t * x / (1 + r);
    let lo = 1e-6, hi = Math.max(1e-3, x * A0 / Q);
    while (g(hi) <= 0) { lo = hi; hi *= 2; if (hi > 1e6) return Infinity; }
    for (let i = 0; i < 100 && hi - lo > 1e-7 * hi; i++) { const m = (lo + hi) / 2; if (g(m) > 0) hi = m; else lo = m; }
    return hi;
  };
  for (let i = 0; i < 30; i++) { tM = tiempo(o.L / 2); tL = tiempo(o.L); const rn = Math.log(2) / Math.log(tL / tM); if (!Number.isFinite(rn) || rn <= 0) break; if (Math.abs(rn - r) < 1e-6) break; r = rn; }
  const llega = Number.isFinite(tL) && tL < 1e5;
  if (!llega) return { llega: false, tL: Infinity, r };
  const p = o.L / Math.pow(tL, r);
  const tAv = x => Math.pow(x / p, 1 / r);
  const Zx = tau => (tau > 0 ? K.k * Math.pow(tau, K.a) + K.f0 * tau : 0);
  // tiempo de oportunidad: corte (recesión vertical) − avance; con el surco cerrado, el agua que queda se reparte
  const N = 100, Z = [];
  for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * o.L; Z.push(Zx(o.tco - tAv(x))); }
  const vol = Q * o.tco;
  let infiltrado = Z.reduce((s, z) => s + z, 0) * o.L / N;
  // el ajuste potencial del avance es aproximado: no se puede infiltrar más agua de la que entra
  if (infiltrado > vol) { const f = vol / infiltrado; for (let i = 0; i < N; i++) Z[i] *= f; infiltrado = vol; }
  const alcanzado = o.tco >= tL;
  let escorrentia = alcanzado ? Math.max(0, vol - infiltrado) : 0;
  // cortado antes de llegar al final: el agua que quedaba en superficie se infiltra en el tramo mojado
  if (!alcanzado && vol > infiltrado) {
    const mojados = Z.map((z, i) => (z > 0 ? i : -1)).filter(i => i >= 0);
    if (mojados.length) { const extra = (vol - infiltrado) / (mojados.length * o.L / N); for (const i of mojados) Z[i] += extra; }
  }
  if (o.cerrado) { const extra = escorrentia / o.L; for (let i = 0; i < N; i++) Z[i] += extra; escorrentia = 0; }
  const prof = Z.map(z => z / o.sep * 1000);                                      // mm
  const req = o.zReq || 0, media = prof.reduce((s, z) => s + z, 0) / N;
  const cuarto = [...prof].sort((a, b) => a - b).slice(0, N / 4), du = media > 0 ? 100 * cuarto.reduce((s, z) => s + z, 0) / (N / 4) / media : 0;
  const almacenado = prof.reduce((s, z) => s + Math.min(z, req), 0) / N;          // mm útiles
  const aplicado = vol / (o.sep * o.L) * 1000;
  const percolacion = prof.reduce((s, z) => s + Math.max(0, z - req), 0) / N;
  // corte recomendado: que el final reciba lo pedido
  const tauReq = (() => { let a = 0, b = 1e4; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (Zx(m) / o.sep * 1000 < req) a = m; else b = m; } return b; })();
  return { llega, tL, r, p, A0, Z: prof, media, du, aplicado, escorrentia: escorrentia / (o.sep * o.L) * 1000, percolacion, almacenado,
    ea: aplicado > 0 ? 100 * almacenado / aplicado : 0, adecuado: Math.min(...prof) >= req * 0.98, tcoRecomendado: tL + tauReq,
    minimo: Math.min(...prof), K };
}
