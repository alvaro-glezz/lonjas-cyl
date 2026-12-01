/* Calidad del agua de riego, obturación, filtrado y fertirrigación.

   - Salinidad (Ayers y Westcot, FAO Riego y Drenaje 29 rev. 1, 1985): tolerancia de Maas y Hoffman Yr = 100 − b·(CEe − a);
     CEe media de la zona de raíces con el reparto de extracción 40-30-20-10 % por cuartos y la fracción de lavado (FL):
     el agua del suelo de cada cuarto se concentra CEa/f, y CEe ≈ CEas/2. Necesidad de lavado: la FL que deja CEe en el umbral
     (o en el rendimiento elegido). Con goteo de alta frecuencia, FAO-29 usa la CEe máxima (CEe para rendimiento 0): RL = CEa/(2·CEe máx).
   - Infiltración (sodicidad): RAS = Na/√((Ca+Mg)/2) en meq/l y la tabla 1 de FAO-29 que la combina con la CEa.
   - Toxicidad: sodio, cloruro, boro (tabla 1 de FAO-29), y en aspersión sodio y cloruro absorbidos por la hoja y bicarbonato.
   - Obturación de goteros (Nakayama y Bucks, 1986): sólidos en suspensión, pH, sales disueltas, hierro, manganeso, sulfhídrico, bacterias.
     Tendencia a precipitar carbonato cálcico: índice de Langelier (pHs con la aproximación de Carrier).
   - Filtrado: malla que retiene partículas mayores de 1/7 del paso del emisor (criterio habitual de los fabricantes) y
     filtros de arena a 60 m³/h·m² (40 si el agua trae algas o mucha materia orgánica).
   - Acidificación: neutralizar bicarbonato hasta dejar ≈ 0,5 meq/l (pH ≈ 6,5) con ácido nítrico o fosfórico comerciales.
   - Fertirrigación: unidades fertilizantes (UF) → kilos de abono por hectárea, reparto por fases según la ETc y concentración
     en el agua; la CE que añade el abono ≈ 1 dS/m por g/l (orientativo; varía con el abono). */

/** Número con coma decimal para los textos. */
const dec = (x, n) => x.toFixed(n).replace(".", ",");

/** Tolerancia a la salinidad (Maas y Hoffman; FAO-29 tabla 4 y FAO-56 tabla 23): a = umbral de CEe (dS/m), b = % por dS/m. */
export const TOLERANCIA = {
  maiz: { a: 1.7, b: 12 }, remolacha: { a: 7.0, b: 5.9 }, patata: { a: 1.7, b: 12 }, alfalfa: { a: 2.0, b: 7.3 },
  trigo: { a: 6.0, b: 7.1 }, cebolla: { a: 1.2, b: 16 }, vina: { a: 1.5, b: 9.6 },
  // girasol: USDA lo clasifica moderadamente sensible sin umbral medido; se usan valores de esa clase (aproximado)
  girasol: { a: 2.0, b: 8, aproximado: true },
};

/** Rendimiento relativo (%) con una salinidad media del suelo CEe (dS/m). */
export const rendimientoSalino = (t, ece) => Math.max(0, Math.min(100, 100 - t.b * Math.max(0, ece - t.a)));

/** CEe a la que el rendimiento cae a `yr` %. */
export const ceeParaRendimiento = (t, yr = 100) => t.a + (100 - yr) / t.b;

/** CEe media de la zona de raíces (dS/m) con agua de CEa y fracción de lavado FL (40-30-20-10, FAO-29). */
export function ceeMedia(cea, fl) {
  fl = Math.min(1, Math.max(0.01, fl));
  const f = [1, 1 - 0.4 * (1 - fl), 1 - 0.7 * (1 - fl), 1 - 0.9 * (1 - fl), fl];
  return f.reduce((s, x) => s + cea / x, 0) / f.length / 2;
}

/** Fracción de lavado que deja la CEe media en `objetivo` (bisección sobre ceeMedia, que baja al subir FL). */
export function fraccionLavado(cea, objetivo) {
  if (ceeMedia(cea, 1) > objetivo) return Infinity;                             // ni lavando todo
  let a = 0.01, b = 1;
  if (ceeMedia(cea, a) <= objetivo) return a;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (ceeMedia(cea, m) > objetivo) a = m; else b = m; }
  return b;
}

/** Necesidad de lavado con goteo de alta frecuencia (FAO-29, ec. 7): RL = CEa / (2·CEe máx), CEe máx = rendimiento 0. */
export const lavadoGoteo = (cea, t) => cea / (2 * ceeParaRendimiento(t, 0));

const grado = (v, a, b) => (v < a ? 0 : v <= b ? 1 : 2);                         // 0 ninguno, 1 ligero a moderado, 2 severo
const GRADOS = ["sin problema", "ligero a moderado", "severo"];

/** Reducción de la infiltración por la RAS y la CEa (FAO-29 tabla 1). */
export function riesgoInfiltracion(ras, cea) {
  const filas = [[3, 0.7, 0.2], [6, 1.2, 0.3], [12, 1.9, 0.5], [20, 2.9, 1.3], [40, 5.0, 2.9]];
  const f = filas.find(x => ras <= x[0]) || filas[filas.length - 1];
  return cea >= f[1] ? 0 : cea >= f[2] ? 1 : 2;
}

/**
 * Análisis del agua. a: { cea (dS/m), ph, na, ca, mg, cl, hco3 (meq/l), b (mg/l), no3n (mg/l), ss (mg/l sólidos en suspensión),
 * fe, mn, h2s (mg/l), bacterias (n.º/ml), temp (°C) }. o: { cultivo (clave), riego ("goteo" | "aspersion" | "pivot" | "superficie") }
 */
export function analizarAgua(a, o = {}) {
  const riesgos = [], aspersion = o.riego === "aspersion" || o.riego === "pivot", goteo = o.riego === "goteo";
  const ras = a.na != null && a.ca != null && a.mg != null && a.ca + a.mg > 0 ? a.na / Math.sqrt((a.ca + a.mg) / 2) : null;
  const sdt = 640 * a.cea;                                                         // mg/l de sales disueltas (aprox.)
  const add = (tema, nivel, txt) => riesgos.push({ tema, nivel, grado: GRADOS[nivel], txt });
  // salinidad (tabla 1): < 0,7 ninguno, 0,7–3 ligero a moderado, > 3 severo
  add("Salinidad", grado(a.cea, 0.7, 3), `CEa ${dec(a.cea, 2)} dS/m (≈ ${Math.round(sdt)} mg/l de sales)`);
  if (ras != null) add("Infiltración (sodio)", riesgoInfiltracion(ras, a.cea), `RAS ${dec(ras, 1)} con CEa ${dec(a.cea, 2)} dS/m`);
  // toxicidad
  if (ras != null) add("Sodio en el suelo", grado(ras, 3, 9), `RAS ${dec(ras, 1)} (cultivos sensibles: frutales, viña)`);
  if (a.cl != null) add("Cloruro en el suelo", grado(a.cl, 4, 10), `${a.cl} meq/l`);
  if (a.b != null) add("Boro", grado(a.b, 0.7, 3), `${a.b} mg/l`);
  if (aspersion && a.na != null) add("Sodio en la hoja (aspersión)", a.na > 3 ? 1 : 0, `${a.na} meq/l (> 3 quema hojas mojadas; riega de noche)`);
  if (aspersion && a.cl != null) add("Cloruro en la hoja (aspersión)", a.cl > 3 ? 1 : 0, `${a.cl} meq/l`);
  if (aspersion && a.hco3 != null) add("Bicarbonato (manchas en la hoja)", grado(a.hco3, 1.5, 8.5), `${a.hco3} meq/l`);
  if (a.no3n != null) add("Nitrógeno nítrico", grado(a.no3n, 5, 30), `${a.no3n} mg/l de N: aporta ${a.no3n} kg de N por cada 1000 m³ regados`);
  if (a.ph != null && (a.ph < 6.5 || a.ph > 8.4)) add("pH", 1, `pH ${a.ph}: fuera del intervalo normal 6,5–8,4`);
  // obturación (Nakayama y Bucks), solo para goteo y microaspersión
  let langelier = null;
  if (goteo) {
    if (a.ss != null) add("Obturación física (sólidos)", grado(a.ss, 50, 100), `${a.ss} mg/l en suspensión`);
    if (a.ph != null) add("Obturación química (pH)", grado(a.ph, 7, 8), `pH ${a.ph}`);
    add("Obturación química (sales)", grado(sdt, 500, 2000), `${Math.round(sdt)} mg/l disueltos`);
    if (a.fe != null) add("Hierro", grado(a.fe, 0.1, 1.5), `${a.fe} mg/l: precipita al airearse (oxidar y filtrar)`);
    if (a.mn != null) add("Manganeso", grado(a.mn, 0.1, 1.5), `${a.mn} mg/l`);
    if (a.h2s != null) add("Sulfhídrico", grado(a.h2s, 0.5, 2), `${a.h2s} mg/l`);
    if (a.bacterias != null) add("Obturación biológica", grado(a.bacterias, 1e4, 5e4), `${a.bacterias} bacterias/ml`);
    if (a.ph != null && a.ca != null && a.hco3 != null) {
      langelier = indiceLangelier(a.ph, a.ca, a.hco3, sdt, a.temp ?? 20);
      add("Carbonato cálcico (Langelier)", langelier > 0.5 ? 2 : langelier > 0 ? 1 : 0, `IL ${dec(langelier, 2)}: ${langelier > 0 ? "tiende a precipitar en los goteros" : "no precipita"}`);
    }
  }
  return { ras, sdt, langelier, riesgos, peor: Math.max(0, ...riesgos.map(r => r.nivel)) };
}

/** Índice de saturación de Langelier: pH − pHs, pHs = (9,3 + A + B) − (C + D) (aproximación de Carrier). Ca y HCO3 en meq/l. */
export function indiceLangelier(ph, ca, hco3, sdt, temp = 20) {
  const A = (Math.log10(Math.max(1, sdt)) - 1) / 10, B = -13.12 * Math.log10(temp + 273) + 34.55;
  const C = Math.log10(Math.max(0.01, ca * 50)) - 0.4, D = Math.log10(Math.max(0.01, hco3 * 50));
  return ph - ((9.3 + A + B) - (C + D));
}

/** Salinidad y lavado para un cultivo. Devuelve CEe esperada sin lavado extra, FL necesaria y rendimiento. */
export function salinidad(cea, cultivo, o = {}) {
  const t = TOLERANCIA[cultivo];
  if (!t) return null;
  const objetivo = ceeParaRendimiento(t, o.rendimiento ?? 100);
  const flNat = o.flNatural ?? 0.1;                                               // lo que ya percola con la eficiencia del riego
  const ceeNat = ceeMedia(cea, flNat);
  const flSuelo = fraccionLavado(cea, objetivo);
  // goteo de alta frecuencia: el suelo se mantiene cerca del agua de riego y basta la ecuación 7 de FAO-29 (menos lavado)
  const fl = !Number.isFinite(flSuelo) ? Infinity : o.riego === "goteo" ? lavadoGoteo(cea, t) : flSuelo;
  return { tolerancia: t, objetivo, ceeNatural: ceeNat, rendimientoNatural: rendimientoSalino(t, ceeNat), fl,
    factorBruto: Number.isFinite(fl) && fl < 1 ? 1 / (1 - fl) : Infinity, ceeConLavado: Number.isFinite(fl) ? ceeMedia(cea, fl) : null };
}

/* ───────── Filtrado ───────── */

/** Mallas: número de mesh y luz (µm). */
export const MALLAS = [[20, 840], [40, 400], [80, 200], [100, 150], [120, 130], [140, 105], [155, 100], [200, 75]];

/** Paso de agua típico (mm) por tipo de emisor, si la ficha no lo da. */
export const PASO_EMISOR = { gotero: 0.9, cinta: 0.6, micro: 1.2, aspersor: 4 };

/** Malla recomendada: retener partículas mayores de 1/7 del paso del emisor. */
export function mallaPara(pasoMm) {
  const um = pasoMm * 1000 / 7;
  const m = MALLAS.find(([, luz]) => luz <= um) || MALLAS[MALLAS.length - 1];
  return { mesh: m[0], micras: m[1], objetivo: um };
}

/** Tamaños comerciales de filtros de arena (diámetro del depósito, mm). */
const ARENA = [500, 600, 750, 900, 1200];

/**
 * Cabezal de filtrado. o: { Q (m³/h), origen ("pozo" | "superficie"), algas (bool), arena (bool, el pozo arrastra arena),
 * paso (mm), goteo (bool) }.
 */
export function filtrado(o) {
  const malla = o.goteo ? mallaPara(o.paso ?? PASO_EMISOR.gotero) : mallaPara(o.paso ?? PASO_EMISOR.aspersor);
  const equipos = [], avisos = [];
  if (o.arena) equipos.push({ tipo: "Hidrociclón", detalle: "antes del resto, para la arena del pozo" });
  let arena = null;
  if (o.origen === "superficie" || o.algas) {
    const v = o.algas ? 40 : 60, area = o.Q / v;
    // el menor número de depósitos iguales (mínimo 2 para poder contralavar uno con el agua de los otros)
    let mejor = null;
    for (const d of ARENA) {
      const a1 = Math.PI * (d / 1000) ** 2 / 4, n = Math.max(2, Math.ceil(area / a1));
      if (!mejor || n < mejor.n || (n === mejor.n && d < mejor.d)) mejor = { d, n, a1 };
      if (n <= 4) { mejor = { d, n, a1 }; break; }
    }
    arena = { velocidad: v, area, deposito: mejor.d, n: mejor.n, velocidadReal: o.Q / (mejor.n * mejor.a1) };
    equipos.push({ tipo: "Filtros de arena", detalle: `${mejor.n} × ${mejor.d} mm (${dec((arena.velocidadReal), 0)} m³/h·m²)` });
  }
  if (o.goteo || o.origen === "superficie") equipos.push({ tipo: o.algas || o.origen === "superficie" ? "Filtro de anillas" : "Filtro de malla o anillas", detalle: `${malla.mesh} mesh (${malla.micras} µm)` });
  else equipos.push({ tipo: "Filtro de malla", detalle: `${malla.mesh} mesh de seguridad` });
  if (o.origen === "superficie" && !o.algas) avisos.push("El agua de balsa o canal suele traer algas en verano: dimensiona la arena para 40 m³/h·m² si las hay.");
  if (o.goteo) avisos.push("Contralavado automático por presión diferencial (≈ 0,5 bar) o por tiempo; pérdida con el filtro limpio ≈ 0,2–0,3 bar, sucio hasta 0,5.");
  return { malla, arena, equipos, perdidaLimpio: 0.25, perdidaSucio: 0.5, avisos };
}

/* ───────── Acidificación ───────── */

/** Ácidos comerciales: meq de H⁺ por ml (densidad · riqueza / peso equivalente). */
export const ACIDOS = {
  nitrico: { nombre: "Ácido nítrico 59 %", meqMl: 1.37 * 0.59 / 63 * 1000, n: 0.59 * 14 / 63, p: 0 },
  fosforico: { nombre: "Ácido fosfórico 75 %", meqMl: 1.58 * 0.75 / 98 * 1000, n: 0, p: 0.75 * 141.9 / 196 },   // P2O5 por kg de producto
};

/** Ácido para dejar ≈ 0,5 meq/l de bicarbonato (pH ≈ 6,5): litros por 1000 m³ de agua. */
export function acidoPara(hco3, acido = "nitrico", residual = 0.5) {
  const neutralizar = Math.max(0, hco3 - residual), A = ACIDOS[acido];
  return { meqL: neutralizar, litrosPor1000m3: neutralizar * 1e6 / A.meqMl / 1000 };
}

/* ───────── Fertirrigación ───────── */

/** Abonos solubles: riqueza (fracción) en N, P2O5, K2O. */
export const ABONOS = {
  urea: { nombre: "Urea 46 %", n: 0.46, p: 0, k: 0 },
  n32: { nombre: "Solución nitrogenada N-32", n: 0.32, p: 0, k: 0 },
  map: { nombre: "Fosfato monoamónico 12-61-0", n: 0.12, p: 0.61, k: 0 },
  nk: { nombre: "Nitrato potásico 13-0-46", n: 0.13, p: 0, k: 0.46 },
  sop: { nombre: "Sulfato potásico 0-0-50", n: 0, p: 0, k: 0.5 },
};

/**
 * Necesidades orientativas por tonelada de cosecha (kg/t) y cosecha de referencia (t/ha): N = extracción total del cultivo;
 * P2O5 y K2O = lo que se lleva la cosecha (abonado de mantenimiento con niveles normales en el suelo; con niveles bajos, más).
 */
export const EXTRACCION = {
  maiz: { n: 25, p: 7.5, k: 5.5, t: 13 }, remolacha: { n: 4, p: 1, k: 2.5, t: 100 }, patata: { n: 4.5, p: 1.5, k: 6, t: 50 },
  alfalfa: { n: 0, p: 6, k: 25, t: 15 }, trigo: { n: 28, p: 8, k: 5.5, t: 7 }, girasol: { n: 40, p: 13, k: 8, t: 3.5 },
  cebolla: { n: 3, p: 1.2, k: 3, t: 70 }, vina: { n: 6, p: 2, k: 7, t: 10 },
};

/**
 * Plan de fertirrigación. o: { uf {n, p, k} (kg/ha), aguaFases [m³/ha por fase], etcFases [mm por fase] (para repartir),
 * reparto {n:[...], p:[...], k:[...]} fracciones por fase (opcional), aportes {n, p, k} (del agua y el suelo, kg/ha) }.
 * Elige: fósforo con MAP, potasio con nitrato potásico, el resto de N con urea (o N-32).
 */
export function planFertirriego(o) {
  const nec = { n: Math.max(0, o.uf.n - (o.aportes?.n || 0)), p: Math.max(0, o.uf.p - (o.aportes?.p || 0)), k: Math.max(0, o.uf.k - (o.aportes?.k || 0)) };
  const map = nec.p / ABONOS.map.p, nk = nec.k / ABONOS.nk.k;
  const nRestante = Math.max(0, nec.n - map * ABONOS.map.n - nk * ABONOS.nk.n);
  const nitro = o.liquido ? "n32" : "urea", nKg = nRestante / ABONOS[nitro].n;
  const kilos = { map, nk, [nitro]: nKg };
  const nf = o.aguaFases.length;
  // reparto por fase: por defecto proporcional a la ETc (N y K) y adelantado para el P (raíz)
  // solo en las fases con riego: el abono va con el agua
  const conRiego = o.aguaFases.some(x => x > 0);
  const pesos = (o.etcFases && o.etcFases.some(x => x > 0) ? o.etcFases : o.aguaFases).map((x, i) => (!conRiego || o.aguaFases[i] > 0 ? x : 0));
  const suma = pesos.reduce((s, x) => s + x, 0) || 1;
  const base = pesos.map(x => x / suma);
  const adelantado = (() => { const w = base.map((x, i) => x * (nf - i)); const s = w.reduce((a, b) => a + b, 0) || 1; return w.map(x => x / s); })();
  const rep = { n: o.reparto?.n || base, p: o.reparto?.p || adelantado, k: o.reparto?.k || base };
  const fases = o.aguaFases.map((agua, i) => {
    const kg = { map: map * rep.p[i], nk: nk * rep.k[i], [nitro]: nKg * rep.n[i] };
    const total = Object.values(kg).reduce((s, x) => s + x, 0);
    const conc = agua > 0 ? total / agua : Infinity;                              // kg/m³ = g/l
    return { agua, kg, total, gL: conc, ceExtra: conc * 1.0, n: kg.map * ABONOS.map.n + kg.nk * ABONOS.nk.n + kg[nitro] * ABONOS[nitro].n,
      p: kg.map * ABONOS.map.p, k: kg.nk * ABONOS.nk.k };
  });
  const avisos = [];
  const peor = Math.max(...fases.map(f => (Number.isFinite(f.gL) ? f.gL : 0)));
  if (peor > 1) avisos.push(`En alguna fase el agua llevaría ${dec(peor, 1)} g/l de abono (≈ +${dec(peor, 1)} dS/m): reparte en más riegos o súbelo a ≤ 1 g/l.`);
  if (fases.some(f => f.total > 0 && f.agua === 0)) avisos.push("Hay fases con abono previsto y sin riego: ese abono habría que echarlo en fondo o en otra fase.");
  if (map * 0.12 + nk * 0.13 > nec.n * 1.02 && nec.n >= 0) avisos.push("El fósforo y el potasio ya traen más nitrógeno del pedido.");
  return { necesidades: nec, kilos, fases, nitro, avisos };
}

/** UF orientativas para una cosecha esperada (t/ha): extracción × cosecha. La alfalfa fija su nitrógeno. */
export function ufPorCosecha(cultivo, t) {
  const e = EXTRACCION[cultivo];
  if (!e) return null;
  const c = t ?? e.t;
  return { n: Math.round(e.n * c), p: Math.round(e.p * c), k: Math.round(e.k * c), cosecha: c };
}
