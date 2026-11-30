/* Economía del riego: inversión, coste anual, comparación de sistemas y límites de la concesión.

   - Inversión por partidas con precios orientativos de 2026 (sin IVA), editables: red de tuberías (la que calcula el
     simulador), emisores y laterales, pivot, cabezal (filtros, fertirrigación, automatismo), bomba, fotovoltaica y obra.
   - Amortización con el factor de recuperación del capital, FRC = i(1+i)^n / ((1+i)^n − 1), cada partida con su vida útil.
   - Coste anual = amortización + mantenimiento (% de la inversión) + energía + agua + mano de obra + reposición (cinta).
   - Comparador: aspersión, pivot y goteo para la misma parcela y la misma necesidad neta de la campaña, con la eficiencia,
     la presión y el coste típicos de cada sistema; el sistema simulado entra con sus propios números.
   - Concesión: volumen anual (m³/ha) y caudal (l/s) concedidos frente a lo que pide el riego. */

/** Precios unitarios orientativos (€, 2026, sin IVA). */
export const PRECIOS = {
  aspersor: 30,                 // aspersor + elevador + parte de la tubería lateral enterrada, por aspersor
  goteroM: 0.13,                // tubería con gotero integrado de 16 mm, €/m
  cintaM: 0.035,                // cinta de goteo, €/m (se repone cada año)
  microEmisor: 1.6, microTuboM: 0.55,
  pivotFijo: 25000, pivotM: 165, // pivot: base + €/m de máquina
  filtrosBase: 3000, filtrosM3h: 55,   // goteo: arena/anillas con contralavado
  mallaBase: 1500, mallaM3h: 15,       // aspersión y pivot: filtro de malla de seguridad
  fertirrigacion: 2500,
  automatismoBase: 1500, sector: 350,
  bombaBase: 3000, bombaKW: 260, variadorKW: 90,
  dieselKW: 380,                // grupo motobomba de gasóleo (motor, acoplamiento, cuadro y depósito), €/kW
  fvKWp: 900,
  obra: 0.15,                   // instalación y obra civil, fracción de los materiales
};

/** Vida útil (años) y mantenimiento anual (fracción de la inversión) por partida. */
export const VIDA = {
  red: [30, 0.005], redAl: [20, 0.015], laterales: [15, 0.02], goteo: [10, 0.02], cinta: [1, 0], micro: [12, 0.02], pivot: [25, 0.015],
  cabezal: [15, 0.03], bomba: [15, 0.03], fv: [25, 0.01], obra: [30, 0],
};

/** Mano de obra (horas por hectárea y año) y valores típicos de cada sistema para el comparador. */
export const SISTEMAS = {
  aspersion: { nombre: "Aspersión de cobertura total", ea: 0.8, presion: 4.5, horas: 5, inversionHa: 3200 },
  pivot: { nombre: "Pivot", ea: 0.85, presion: 3, horas: 2, inversionHa: 2300 },
  goteo: { nombre: "Goteo superficial (tubo reutilizable)", ea: 0.92, presion: 2.5, horas: 8, inversionHa: 3000 },
  cinta: { nombre: "Cinta de goteo anual", ea: 0.9, presion: 1.8, horas: 10, inversionHa: 2000, reposicionHa: 550 },
};

/** Precio orientativo de la cosecha (€/t) si no hay cotización de lonja. */
export const PRECIO_COSECHA = { maiz: 240, trigo: 230, remolacha: 42, patata: 180, alfalfa: 220, girasol: 450, cebolla: 220, vina: 550 };

/** Factor de recuperación del capital. */
export const frc = (i, n) => (i <= 0 ? 1 / n : (i * (1 + i) ** n) / ((1 + i) ** n - 1));

/**
 * Inversión del sistema simulado. o: { tipo, ha, red (€ de tuberías de la red o null), aspersores, metrosLateral, gotero
 * {cinta, micro}, nEmisores, Lpivot, Q (m³/h), sectores, kW, variador, kWp, precios }.
 */
export function inversion(o) {
  const P = { ...PRECIOS, ...(o.precios || {}) }, partidas = [];
  const add = (clave, nombre, eur) => { if (eur > 0) partidas.push({ clave, nombre, eur }); };
  if (o.redMaterial === "aluminio") add("redAl", "Red de aluminio de enganche rápido (principal y terciarias)", o.red);
  else add("red", "Red de tuberías (principal y terciarias)", o.red ?? (o.tipo === "pivot" ? 0 : 600 * o.ha));
  if (o.tipo === "aspersion") add("laterales", "Aspersores y laterales", o.aspersores * P.aspersor);
  if (o.tipo === "goteo") {
    if (o.gotero && o.gotero.micro) add("micro", "Microaspersores y laterales", o.nEmisores * P.microEmisor + o.metrosLateral * P.microTuboM);
    else if (o.gotero && o.gotero.cinta) add("cinta", "Cinta de goteo (cada año)", o.metrosLateral * P.cintaM);
    else add("goteo", "Tubería con goteros", o.metrosLateral * P.goteroM);
  }
  if (o.tipo === "pivot") add("pivot", "Pivot", P.pivotFijo + P.pivotM * o.Lpivot);
  const cabezal = (o.tipo === "goteo" ? P.filtrosBase + P.filtrosM3h * o.Q : P.mallaBase + P.mallaM3h * o.Q) + (o.tipo === "goteo" ? P.fertirrigacion : 0) + (o.tipo === "pivot" ? 0 : P.automatismoBase + P.sector * Math.max(1, o.sectores));
  add("cabezal", "Cabezal: filtros, abonado y automatismo", cabezal);
  if (o.kW > 0 && o.diesel) add("bomba", "Grupo motobomba de gasóleo", P.bombaBase + P.dieselKW * o.kW);
  else if (o.kW > 0) add("bomba", "Grupo de bombeo eléctrico", P.bombaBase + P.bombaKW * o.kW + (o.variador ? P.variadorKW * o.kW : 0));
  if (o.kWp > 0) add("fv", "Fotovoltaica", P.fvKWp * o.kWp);
  const materiales = partidas.reduce((s, x) => s + x.eur, 0);
  add("obra", "Instalación y obra", P.obra * materiales);
  const total = partidas.reduce((s, x) => s + x.eur, 0);
  return { partidas, total, porHa: total / o.ha };
}

/**
 * Coste anual. o: { partidas, interes (fracción), energia (€/año), volumen (m³/año), precioAgua (€/m³), cuotaHa (€/ha·año),
 * ha, horasHa, precioHora (€/h) }.
 */
export function costeAnual(o) {
  const filas = o.partidas.map(p => {
    const [n, mant] = VIDA[p.clave] || [15, 0.02];
    return { ...p, vida: n, amortizacion: n <= 1 ? p.eur : p.eur * frc(o.interes, n), mantenimiento: p.eur * mant };
  });
  const amort = filas.reduce((s, x) => s + x.amortizacion, 0), mant = filas.reduce((s, x) => s + x.mantenimiento, 0);
  const agua = o.volumen * (o.precioAgua || 0) + (o.cuotaHa || 0) * o.ha;
  const mo = (o.horasHa || 0) * o.ha * (o.precioHora || 0);
  const total = amort + mant + (o.energia || 0) + agua + mo;
  return { filas, amortizacion: amort, mantenimiento: mant, energia: o.energia || 0, agua, manoObra: mo, total, porHa: total / o.ha,
    porM3: o.volumen > 0 ? total / o.volumen : null };
}

/** Energía de bombeo (kWh/m³) para una presión en la toma (bar) y una altura de aspiración (m), con rendimiento global η. */
export const kWhPorM3 = (bar, hAsp, eta = 0.6) => (bar * 10.2 + hAsp) * 9.81 / 3600 / eta;

/**
 * Comparador. o: { ha, netaMm (riego neto de la campaña), hAsp, precioKWh (medio), interes, precioAgua, cuotaHa, precioHora,
 * simulado { tipo, ea, costeAnual } (opcional), mermas { tipo: fracción } }.
 */
export function comparar(o) {
  return Object.entries(SISTEMAS).map(([clave, s]) => {
    const bruto = o.netaMm / s.ea, volumen = bruto * 10 * o.ha;
    const energia = volumen * kWhPorM3(s.presion, o.hAsp ?? 15) * (o.precioKWh ?? 0.15);
    const inv = s.inversionHa * o.ha, vida = clave === "pivot" ? 25 : clave === "aspersion" ? 25 : clave === "goteo" ? 12 : 20;
    const amort = inv * frc(o.interes, vida), mant = inv * 0.02, rep = (s.reposicionHa || 0) * o.ha;
    const agua = volumen * (o.precioAgua || 0) + (o.cuotaHa || 0) * o.ha, mo = s.horas * o.ha * (o.precioHora || 0);
    const total = amort + mant + rep + energia + agua + mo;
    return { clave, nombre: s.nombre, ea: s.ea, bruto, volumen, inversion: inv, energia, total, porHa: total / o.ha, porM3: volumen > 0 ? total / volumen : null,
      simulado: o.simulado && o.simulado.tipo === clave };
  });
}

/** Concesión: o: { volumenHa (m³/ha·año concedidos), caudalLs (l/s concedidos), volumenCampañaHa, caudalPuntaM3h }. */
export function concesion(o) {
  const avisos = [], usoVol = o.volumenHa > 0 ? o.volumenCampañaHa / o.volumenHa : null, caudalLs = o.caudalPuntaM3h / 3.6;
  const usoQ = o.caudalLs > 0 ? caudalLs / o.caudalLs : null;
  if (usoVol != null && usoVol > 1) avisos.push(`El riego de la campaña (${Math.round(o.volumenCampañaHa)} m³/ha) pasa del volumen concedido (${Math.round(o.volumenHa)} m³/ha): riego deficitario, otro cultivo o menos superficie.`);
  else if (usoVol != null && usoVol > 0.9) avisos.push(`La campaña usa el ${Math.round(usoVol * 100)} % del volumen concedido: en un año seco no llegaría.`);
  if (usoQ != null && usoQ > 1) avisos.push(`El sector más grande pide ${caudalLs.toFixed(1).replace(".", ",")} l/s y la concesión permite ${String(o.caudalLs).replace(".", ",")} l/s: más turnos o sectores más pequeños.`);
  return { usoVolumen: usoVol, usoCaudal: usoQ, caudalLs, avisos };
}

/** Precio de la cosecha a partir de las cotizaciones de la web (mediana de las lonjas con ese producto en €/t). */
export function precioDeLonjas(datos, clave) {
  const v = [];
  for (const l of (datos && datos.lonjas) || []) for (const p of l.precios || []) if (p.clave === clave && p.unidad === "€/t" && p.act > 0) v.push(p.act);
  if (!v.length) return null;
  v.sort((a, b) => a - b);
  const m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return { precio: m, n: v.length };
}
