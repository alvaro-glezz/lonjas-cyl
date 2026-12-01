/* Incertidumbre del balance y supuestos del simulador.

   - Monte Carlo del balance de la campaña: se repite con el agua útil del suelo, el Kc del cultivo y la eficiencia del
     riego variando según su incertidumbre típica (normal truncada; generador con semilla, así el resultado es reproducible)
     y se dan los percentiles 10, 50 y 90 de riego neto, riego bruto y merma. Desviaciones típicas por defecto: agua útil
     ±15 % (estimada con funciones de edafotransferencia: Saxton y Rawls dan ≈ 0,05 m³/m³ de error en CC y PM), Kc ±8 %
     (FAO-56: los Kc tabulados se ajustan ±10 % con clima y manejo), eficiencia ±4 puntos.
   - SUPUESTOS: lo que el simulador da por hecho en cada paso, con su fuente y cómo se ha comprobado. Se enseña en la
     herramienta y entra en la memoria. */

/** Generador pseudoaleatorio con semilla (mulberry32). */
export function generador(semilla = 1) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normal (Box-Muller) truncada a ±2,5 σ. */
export function normal(rnd, media, sd) {
  for (;;) {
    const u = 1 - rnd(), v = rnd();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    if (Math.abs(z) <= 2.5) return media + sd * z;
  }
}

export const percentil = (v, p) => {
  const o = [...v].sort((a, b) => a - b), i = (o.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return o[lo] + (o[hi] - o[lo]) * (i - lo);
};

/** Suelo con el agua útil multiplicada por f (CC se mueve, PM se queda); sirve para el suelo simple y para el perfil por capas. */
export function sueloEscalado(s, f) {
  const out = { ...s, cc: s.pm + (s.cc - s.pm) * f };
  if (s.capas) out.capas = s.capas.map(c => ({ ...c, cc: c.pm + (c.cc - c.pm) * f, au: c.au * f }));
  return out;
}

/**
 * Monte Carlo del balance. simular(cfg) → resultado de simularBalance; base = cfg del balance calculado.
 * o: { n (repeticiones), semilla, sdAU, sdKc, sdEa }.
 */
export function incertidumbreBalance(simular, base, o = {}) {
  const n = o.n ?? 60, rnd = generador(o.semilla ?? 12345);
  const sdAU = o.sdAU ?? 0.15, sdKc = o.sdKc ?? 0.08, sdEa = o.sdEa ?? 0.04;
  const filas = [];
  for (let i = 0; i < n; i++) {
    const fAU = Math.max(0.4, normal(rnd, 1, sdAU)), fKc = Math.max(0.6, normal(rnd, 1, sdKc));
    const ea0 = base.riego && base.riego.ea > 0 ? base.riego.ea : 1;
    const ea = Math.min(1, Math.max(0.3, normal(rnd, ea0, ea0 < 1 ? sdEa : 0)));
    const cfg = { ...base, suelo: sueloEscalado(base.suelo, fAU), factorKc: (base.factorKc || 1) * fKc, riego: { ...base.riego, ea } };
    const t = simular(cfg).totales;
    filas.push({ fAU, fKc, ea, neto: t.riegoNeto, bruto: t.riegoBruto, merma: t.mermaFases ?? t.mermaRendimiento ?? 0, volumen: t.volumen });
  }
  const res = k => ({ p10: percentil(filas.map(f => f[k]), 0.1), p50: percentil(filas.map(f => f[k]), 0.5), p90: percentil(filas.map(f => f[k]), 0.9) });
  // qué pesa más: correlación de cada factor con el riego bruto
  const corr = (k) => {
    const x = filas.map(f => f[k]), y = filas.map(f => f.bruto), mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
    const sxy = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0), sx = Math.sqrt(x.reduce((s, v) => s + (v - mx) ** 2, 0)), sy = Math.sqrt(y.reduce((s, v) => s + (v - my) ** 2, 0));
    return sx > 0 && sy > 0 ? sxy / (sx * sy) : 0;
  };
  return { n, neto: res("neto"), bruto: res("bruto"), merma: res("merma"), volumen: res("volumen"),
    influencia: { suelo: corr("fAU"), kc: corr("fKc"), eficiencia: corr("ea") }, filas };
}

/** Supuestos del simulador por paso: qué se da por hecho, con qué fuente y cómo se ha comprobado. */
export const SUPUESTOS = [
  { paso: "Relieve y parcela", supuestos: "MDT del IGN (MDT05 LiDAR PNOA, o MDT25 de reserva); la cota de la toma es la del terreno.",
    comprobado: "Pendiente por diferencias centradas y drenaje D8, los métodos habituales en SIG." },
  { paso: "Suelo", supuestos: "Dos capas (0–30 y 30–100 cm) con textura y materia orgánica; CC, PM y Ks por Saxton y Rawls (2006); infiltración Green-Ampt (Mein-Larson); grupo hidrológico USDA.",
    comprobado: "Saxton-Rawls contra su tabla 3; Green-Ampt contra la solución analítica; SoilGrids con su proyección nativa contra PROJ." },
  { paso: "Diseño agronómico", supuestos: "Punta con el percentil 80 de la ETc de 7 días de los años de clima; Kr con la media de los dos valores centrales de Aljibury, Decroix, Hoare y Keller (Pizarro); bulbo de tabla para 4 l/h escalado con √q.",
    comprobado: "Percentiles y Kr con casos de Pizarro (Riegos localizados de alta frecuencia)." },
  { paso: "Aspersión", supuestos: "Patrón radial según la presión del aspersor, o la tabla del fabricante (Rain Bird 48H); el viento acorta y desplaza; evaporación y arrastre calibrados con medias de cobertura fija del valle del Ebro; escorrentía con Green-Ampt si hay suelo de la parcela.",
    comprobado: "CU de Christiansen con casos de libro; caudal y alcance contra el catálogo." },
  { paso: "Goteo", supuestos: "Laterales resueltos emisor a emisor con Blasius y KD del fabricante; q = K·Hˣ; UE = (1 − 1,27·CV/√n)·q25/qmedio (Keller-Karmeli).",
    comprobado: "Longitud máxima de lateral frente a la tabla de Netafim (< 1 %); pérdida de fricción frente al factor de Christiansen." },
  { paso: "Pivot", supuestos: "Caudal de cada salida proporcional al radio; boquillas en 1/128\" con Cd 0,95; escorrentía de cada pase con el patrón elíptico frente a una infiltración de Horton y el encharcamiento según la pendiente.",
    comprobado: "Carta de boquillas: suma de caudales = caudal del pivot; CU Heermann-Hein (ISO 11545) con ejemplo a mano." },
  { paso: "Red de tuberías", supuestos: "Darcy-Weisbach con Colebrook-White y +10 % de piezas; PVC enterrado, PE o aluminio de enganche rápido (rugosidad equivalente a C = 120 de Hazen-Williams, con los acoples), y comparación de materiales por coste; velocidad ≤ 1,5 m/s; golpe de ariete de Joukowsky (cierre rápido) y Michaud (lento); ventosas en puntos altos y cada 500 m.",
    comprobado: "Factor de fricción contra Colebrook resuelto hasta convergencia (< 0,01 %); pérdidas en serie y ramificadas a mano." },
  { paso: "Balance de agua", supuestos: "FAO-56 con Kc único o dual, p ajustado a la ETc, raíces que crecen, lluvia efectiva por el número de curva; Ky por fases (FAO-33).",
    comprobado: "Cierre del balance (entradas = salidas + cambio de reserva); escorrentía CN contra tabla USDA; calibrable con sondas." },
  { paso: "Bombeo y energía", supuestos: "Curva de bomba parabólica H0 − aQ² y rendimiento cuadrático; variador por leyes de afinidad; peajes y cargos 6.1TD de 2026 (BOE); PVGIS para la fotovoltaica; motor de gasóleo con la recta de Willans (230 g/kWh a plena carga) y el precio del gasóleo B de la web.",
    comprobado: "Periodos tarifarios con la Circular 3/2020; letras EEB y EEG del IDAE." },
  { paso: "Calidad del agua", supuestos: "Ayers y Westcot (FAO-29) y Maas-Hoffman; fracción de lavado con extracción 40-30-20-10 %; obturación de Nakayama y Bucks; Langelier aproximado.",
    comprobado: "Umbrales del maíz contra la tabla 4 de FAO-29; CEe ≈ 1,5·CEa con FL 15 %." },
  { paso: "Economía", supuestos: "Precios unitarios orientativos de 2026 sin IVA; vida útil por partida; interés constante; precio de la cosecha de las lonjas de la web o de referencia.",
    comprobado: "Anualidad (FRC) contra tablas financieras." },
  { paso: "Incertidumbre", supuestos: "Agua útil ±15 %, Kc ±8 %, eficiencia ±4 puntos, independientes; 60 repeticiones con semilla fija.",
    comprobado: "Reproducible; el año de clima se valora aparte con «Años anteriores»." },
];
