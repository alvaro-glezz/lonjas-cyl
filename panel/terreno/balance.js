/* Balance hídrico diario del suelo según FAO-56 (Allen et al., 1998), método del Kc único.

   Agotamiento en la zona de raíces (mm por debajo de capacidad de campo):
     Dr(i) = Dr(i−1) − (P − RO)(i) − I(i) + ETa(i) + DP(i)          con 0 ≤ Dr ≤ ADT
   ADT (agua disponible total) = 1000 · (θCC − θPM) · Zr
   AFA (agua fácilmente aprovechable) = p · ADT,   p ajustado = p + 0,04 · (5 − ETc), entre 0,1 y 0,8
   Ks = (ADT − Dr) / (ADT − AFA) si Dr > AFA; si no, 1.          ETa = Ks · Kc · ET0
   Lluvia: lo que no llega a 0,2·ET0 se evapora del suelo sin contar; la escorrentía, por el número de curva (SCS).
   Rendimiento: 1 − Ya/Ym = Ky · (1 − ΣETa/ΣETc)  (FAO-33, para toda la campaña) y, más fino, producto por fases
   Ya/Ym = Π (1 − Ky,i · (1 − ETa,i/ETc,i))  (Rao et al., 1988), con el Ky de cada fase de la FAO-33.
   Kc dual (FAO-56 cap. 7): Kc = Ks·Kcb + Ke, con la evaporación del suelo calculada en una capa de 10 cm que se seca
   y que solo moja la fracción fw (1 en aspersión y lluvia; la del bulbo en goteo).

   El riego que entra en el balance es la dosis NETA (la que llega al cuarto más seco); la bruta es neta ÷ Ea
   con la eficiencia que da el simulador, y la diferencia son las pérdidas de aplicación. */

import { aguaUtilHasta } from "./suelo.js";

/** Cultivos (FAO-56 tablas 11, 12 y 22; ciclos para riego en la meseta norte). dias = [inicial, desarrollo, media, final]. */
export const CULTIVOS = {
  maiz: { nombre: "Maíz grano", kc: [0.3, 1.2, 0.35], dias: [30, 40, 50, 30], zr: [0.2, 1.0], p: 0.55, ky: 1.25, siembra: "04-25", cortaRiego: 15, kcb: [0.15, 1.15, 0.3], kyFases: [0.4, 0.4, 1.3, 0.2], altura: 2.0, rdc: [1, 0.8, 1, 0.5] },
  remolacha: { nombre: "Remolacha azucarera", kc: [0.35, 1.2, 0.7], dias: [25, 35, 50, 50], zr: [0.2, 1.0], p: 0.55, ky: 1.0, siembra: "03-20", cortaRiego: 20, kcb: [0.15, 1.15, 0.5], kyFases: [0.5, 0.8, 1.0, 0.6], altura: 0.5, rdc: [1, 0.8, 1, 0.6] },
  patata: { nombre: "Patata", kc: [0.5, 1.15, 0.75], dias: [25, 30, 45, 30], zr: [0.15, 0.5], p: 0.35, ky: 1.1, siembra: "04-15", cortaRiego: 10, kcb: [0.15, 1.1, 0.65], kyFases: [0.45, 0.8, 0.7, 0.2], altura: 0.6, rdc: [1, 1, 1, 0.6] },
  alfalfa: { nombre: "Alfalfa (media de cortes)", kc: [0.4, 0.95, 0.9], dias: [10, 20, 150, 20], zr: [1.2, 1.2], p: 0.55, ky: 1.1, siembra: "03-15", cortaRiego: 0, kcb: [0.3, 0.9, 0.85], kyFases: [1.1, 1.1, 1.1, 1.1], altura: 0.7, rdc: [1, 1, 0.8, 0.8] },
  trigo: { nombre: "Trigo de invierno (riego de apoyo)", kc: [0.7, 1.15, 0.25], dias: [30, 140, 40, 30], zr: [0.2, 1.3], p: 0.55, ky: 1.05, siembra: "11-01", cortaRiego: 20, kcb: [0.15, 1.1, 0.15], kyFases: [0.2, 0.2, 0.55, 0.1], altura: 1.0, rdc: [1, 0.7, 1, 0.3] },
  girasol: { nombre: "Girasol", kc: [0.35, 1.0, 0.35], dias: [25, 35, 45, 25], zr: [0.2, 1.0], p: 0.45, ky: 0.95, siembra: "04-20", cortaRiego: 15, kcb: [0.15, 0.95, 0.25], kyFases: [0.25, 0.25, 1.0, 0.8], altura: 2.0, rdc: [1, 0.7, 1, 0.6] },
  cebolla: { nombre: "Cebolla seca", kc: [0.7, 1.05, 0.75], dias: [15, 25, 70, 40], zr: [0.15, 0.4], p: 0.3, ky: 1.1, siembra: "03-15", cortaRiego: 15, kcb: [0.15, 0.95, 0.65], kyFases: [0.45, 0.45, 0.8, 0.3], altura: 0.4, rdc: [1, 1, 1, 0.6] },
  vina: { nombre: "Viña de vino", kc: [0.3, 0.7, 0.45], dias: [20, 50, 90, 20], zr: [1.0, 1.0], p: 0.45, ky: 0.85, siembra: "04-10", cortaRiego: 30, kcb: [0.15, 0.65, 0.4], kyFases: [0.5, 0.7, 0.85, 0.4], altura: 1.6, rdc: [1, 1, 0.7, 0.5], lenoso: true },
};

/** Agua del suelo (FAO-56 tabla 19, valores medios), número de curva para cultivo en hileras (grupos hidrológicos A–D)
    y agua fácilmente evaporable REW (mm, FAO-56 tabla 19). */
export const SUELOS_AGUA = {
  arenoso: { cc: 0.12, pm: 0.045, cn: 67, rew: 4 },
  franco_arenoso: { cc: 0.23, pm: 0.10, cn: 74, rew: 7 },
  franco: { cc: 0.27, pm: 0.12, cn: 78, rew: 9 },
  franco_arcilloso: { cc: 0.32, pm: 0.18, cn: 85, rew: 10 },
  arcilloso: { cc: 0.36, pm: 0.22, cn: 89, rew: 10 },
};

export const duracion = c => c.dias.reduce((s, d) => s + d, 0);

/** Kc el día d desde la siembra (0 = siembra); null fuera del ciclo. */
export function kcDia(c, d) {
  const [ini, des, med, fin] = c.dias, [kIni, kMed, kFin] = c.kc;
  if (d < 0 || d >= ini + des + med + fin) return null;
  if (d < ini) return kIni;
  if (d < ini + des) return kIni + (kMed - kIni) * (d - ini + 1) / des;
  if (d < ini + des + med) return kMed;
  return kMed + (kFin - kMed) * (d - ini - des - med + 1) / fin;
}

/** Fase (0 inicial, 1 desarrollo, 2 media, 3 final) del día d desde la siembra; -1 fuera del ciclo. */
export function faseDia(c, d) {
  let acum = 0;
  for (let i = 0; i < 4; i++) { acum += c.dias[i]; if (d < acum) return d < 0 ? -1 : i; }
  return -1;
}

/** Kcb (coeficiente basal, sin evaporación del suelo) el día d; misma forma que kcDia. */
export function kcbDia(c, d) { return kcDia({ ...c, kc: c.kcb }, d); }

/** Fracción del suelo cubierta por el cultivo (FAO-56 ec. 76), con Kc mín. 0,15 y máx. 1,2. */
export const coberturaDe = (kcb, altura) => Math.min(0.99, (Math.max(0, kcb - 0.15) / (1.2 - 0.15)) ** (1 + 0.5 * altura));   // base ≥ 0: con Kcb < 0,15 (Kc corregido) la potencia daba NaN

/** Rendimiento relativo con el Ky de cada fase (producto de Rao et al.). eta/etc: totales por fase. */
export function rendimientoFases(kyFases, eta, etc) {
  let r = 1;
  for (let i = 0; i < 4; i++) if (etc[i] > 0) r *= Math.max(0, 1 - kyFases[i] * (1 - Math.min(1, eta[i] / etc[i])));
  return r;
}

/** Profundidad de raíces (m): crece desde la siembra hasta el inicio de la fase media. */
export function zrDia(c, d) {
  const [zMin, zMax] = c.zr, hasta = c.dias[0] + c.dias[1];
  return d >= hasta ? zMax : zMin + (zMax - zMin) * Math.max(0, d) / hasta;
}

export const pAjustado = (p, etc) => Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - etc)));

/** Escorrentía diaria por número de curva (P en mm). */
export function escorrentiaCN(P, cn) {
  const S = 25400 / cn - 254, Ia = 0.2 * S;
  return P > Ia ? (P - Ia) ** 2 / (P + 0.8 * S) : 0;
}

/** Lluvia del día → { efectiva, escorrentia, evaporada } (mm). Siempre suman P. */
export function lluviaEfectiva(P, et0, cn) {
  if (!(P > 0)) return { efectiva: 0, escorrentia: 0, evaporada: 0 };
  if (P < 0.2 * et0) return { efectiva: 0, escorrentia: 0, evaporada: P };
  const ro = escorrentiaCN(P, cn);
  return { efectiva: P - ro, escorrentia: ro, evaporada: 0 };
}

/* ───────── Fechas ───────── */
const DIA = 864e5;
export const aFecha = t => new Date(t).toISOString().slice(0, 10);
export const deFecha = txt => Date.UTC(+txt.slice(0, 4), +txt.slice(5, 7) - 1, +txt.slice(8, 10));
export const sumarDias = (txt, n) => aFecha(deFecha(txt) + n * DIA);

/** Campaña de un cultivo: siembra y fin (fechas AAAA-MM-DD). */
export function campaña(c, siembra) { return { desde: siembra, hasta: sumarDias(siembra, duracion(c) - 1) }; }

/* Clima típico de la meseta norte (Valladolid, medias 1991–2020 aprox.): ET0 mm/día y lluvia mm/mes. Solo de reserva. */
const ET0_MES = [0.8, 1.4, 2.4, 3.2, 4.3, 5.6, 6.3, 5.6, 3.9, 2.2, 1.1, 0.7];
const LLUVIA_MES = [40, 30, 27, 40, 45, 25, 12, 15, 30, 50, 50, 50];

/** Serie diaria de reserva cuando no hay datos: ET0 suavizada entre meses y la lluvia del mes en episodios cada 5 días. */
export function climaTipico(desde, hasta) {
  const fechas = [], et0 = [], lluvia = [];
  for (let t = deFecha(desde); t <= deFecha(hasta); t += DIA) {
    const f = new Date(t), m = f.getUTCMonth(), dia = f.getUTCDate();
    const diasMes = new Date(Date.UTC(f.getUTCFullYear(), m + 1, 0)).getUTCDate();
    const pos = (dia - 0.5) / diasMes - 0.5, vecino = pos < 0 ? (m + 11) % 12 : (m + 1) % 12;
    fechas.push(aFecha(t));
    et0.push(Math.round((ET0_MES[m] + (ET0_MES[vecino] - ET0_MES[m]) * Math.abs(pos)) * 100) / 100);
    const episodios = Math.floor((diasMes - 3) / 5) + 1;
    lluvia.push(dia % 5 === 3 ? Math.round(LLUVIA_MES[m] / episodios * 10) / 10 : 0);
  }
  return { fechas, et0, lluvia, fuente: "Clima típico de la meseta (estimado, sin datos reales)", tipico: true };
}

/** Varios años inventados con variación entre años (para el modo simulado y las pruebas): determinista. */
export function climaVariable(anos, hasta = new Date()) {
  const ultimo = hasta.getUTCFullYear() - 1, desde = `${ultimo - anos + 1}-01-01`;
  const base = climaTipico(desde, `${ultimo}-12-31`);
  let semilla = 12345;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const fAño = new Map();
  for (let a = ultimo - anos + 1; a <= ultimo; a++) fAño.set(a, { et: 0.9 + 0.2 * azar(), ll: 0.4 + 1.2 * azar() });
  const et0 = base.et0.map((v, i) => { const f = fAño.get(Number(base.fechas[i].slice(0, 4))); return Math.round(v * f.et * (0.85 + 0.3 * azar()) * 100) / 100; });
  const lluvia = base.lluvia.map((v, i) => Math.round(v * fAño.get(Number(base.fechas[i].slice(0, 4))).ll * 10) / 10);
  return { fechas: base.fechas, et0, lluvia, fuente: "Clima inventado con variación entre años (modo simulado)", tipico: true, simulado: true };
}

/** Completa los huecos (null) de una serie real con el clima típico del mismo día. */
export function rellenarClima(clima) {
  const tipico = climaTipico(clima.fechas[0], clima.fechas.at(-1)), idx = new Map(tipico.fechas.map((f, i) => [f, i]));
  let rellenos = 0;
  const et0 = clima.et0.map((v, i) => (v == null ? (rellenos++, tipico.et0[idx.get(clima.fechas[i])]) : v));
  const lluvia = clima.lluvia.map((v, i) => (v == null ? (rellenos++, tipico.lluvia[idx.get(clima.fechas[i])]) : v));
  return { ...clima, et0, lluvia, rellenos };
}

/**
 * Balance diario de una campaña.
 * @param {object} cfg
 * @param {object} cfg.cultivo   Entrada de CULTIVOS
 * @param {object} cfg.suelo     Entrada de SUELOS_AGUA o perfil de suelo.js (capas y profundidad útil)
 * @param {string} cfg.siembra   AAAA-MM-DD
 * @param {{fechas:string[], et0:number[], lluvia:number[]}} cfg.clima  Debe cubrir la campaña
 * @param {object} cfg.riego     { estrategia: "secano"|"rellenar"|"fija", dosisNeta (mm), ea (0–1), capacidadDia (mm netos/día),
 *                                 tasaNeta (mm netos/hora en toda la parcela), umbral (fracción de AFA, 1 = regar al agotar el AFA) }
 * @param {number} [cfg.inicial=0]   Agotamiento inicial como fracción del ADT (0 = suelo a capacidad de campo)
 * @param {"unico"|"dual"} [cfg.metodo="unico"]  Kc único o Kc dual (Kcb + Ke)
 * @param {number} [cfg.fw=1]  Fracción de suelo que moja el riego en superficie (1 aspersión/pivot; 0,1–0,4 en goteo, FAO-56 tabla 20)
 * @param {boolean} [cfg.localizado=false]  Goteo: lo mojado queda bajo la copa y evapora menos (fw · (1 − 2/3·fc), FAO-56 ec. 75)
 *   cfg.riego.estrategia puede ser también "deficitario": en cada fase solo se repone la fracción cultivo.rdc[fase] del agotamiento.
 * @param {number} [cfg.superficie=1] ha, para el volumen
 * @param {string} [cfg.hasta]  AAAA-MM-DD: corta la campaña ese día (campaña en curso con previsión)
 * @param {number} [cfg.factorKc=1]  Corrige el Kc (o Kcb) del cultivo; sale de calibrar con sondas de humedad
 * @param {Object<string, number>} [cfg.riegosReales]  { "AAAA-MM-DD": mm brutos } medidos (caudalímetro, cuaderno): sustituyen
 *   al riego automático; el neto es bruto · ea
 */
export function simularBalance(cfg) {
  const c = cfg.cultivo, s = cfg.suelo, r = cfg.riego || { estrategia: "secano" };
  const camp = campaña(c, cfg.siembra), desde = camp.desde;
  const hasta = cfg.hasta && cfg.hasta < camp.hasta ? cfg.hasta : camp.hasta, n = Math.round((deFecha(hasta) - deFecha(desde)) / DIA) + 1;
  if (n < 1) throw new Error("La fecha final es anterior a la siembra");
  const idx = new Map(cfg.clima.fechas.map((f, i) => [f, i]));
  if (!idx.has(desde) || !idx.has(hasta)) throw new Error(`Faltan datos de clima entre ${desde} y ${hasta}`);
  const ea = r.ea > 0 ? Math.min(1, r.ea) : 1, umbral = r.umbral ?? 1, capacidad = r.capacidadDia > 0 ? r.capacidadDia : Infinity;
  const finRiego = duracion(c) - (c.cortaRiego || 0);
  const dual = cfg.metodo === "dual" && Array.isArray(c.kcb), fw = Math.min(1, Math.max(0.05, cfg.fw ?? 1));
  const tew = 1000 * (s.cc - 0.5 * s.pm) * 0.1, rew = Math.min(s.rew ?? 9, tew * 0.9);   // capa evaporable de 10 cm
  let de = 0;                                                                            // agotamiento de la capa evaporable
  const dias = [];
  let adt = aguaUtilHasta(s, zrDia(c, 0)), dr = Math.min(1, Math.max(0, cfg.inicial || 0)) * adt, pendiente = 0;
  const drInicial = dr;
  for (let d = 0; d < n; d++) {
    const fecha = sumarDias(desde, d), k = idx.get(fecha), et0 = Math.max(0, cfg.clima.et0[k] || 0), P = Math.max(0, cfg.clima.lluvia[k] || 0);
    const zr = zrDia(c, d), adtNuevo = aguaUtilHasta(s, zr);
    const aguaRaiz = adtNuevo - adt;                      // las raíces nuevas encuentran el suelo a capacidad de campo
    adt = adtNuevo;
    const fase = faseDia(c, d);
    const fk = cfg.factorKc > 0 ? cfg.factorKc : 1;
    let kc = kcDia(c, d) * fk, kcb = null, ke = 0, few = 1, kr = 1;
    if (dual) {
      kcb = kcbDia(c, d) * fk;
      const fc = coberturaDe(kcb, c.altura || 1);
      kr = de > rew ? Math.max(0, (tew - de) / (tew - rew)) : 1;
      few = Math.max(0.01, Math.min(1 - fc, cfg.localizado ? fw * (1 - 2 / 3 * fc) : fw));
      ke = Math.min(kr * Math.max(0, 1.2 - kcb), few * 1.2);
      kc = kcb + ke;
    }
    const etc = kc * et0, p = pAjustado(c.p, etc), afa = p * adt;
    const ll = lluviaEfectiva(P, et0, s.cn);
    const ks = dr > afa ? Math.max(0, (adt - dr) / (adt - afa)) : 1;
    let eta = dual ? (ks * kcb + ke) * et0 : ks * etc;
    // riego: se decide con el agotamiento que habría al final del día sin regar
    let riego = 0;
    if (cfg.riegosReales) riego = Math.max(0, cfg.riegosReales[fecha] || 0) * ea;
    else if (r.estrategia !== "secano" && d < finRiego) {
      const previsto = dr - ll.efectiva + eta;
      // deficitario: en las fases con f < 1 se deja secar hasta Ks = f y se vuelve solo hasta el AFA (Ks oscila entre f y 1)
      const f = r.estrategia === "deficitario" ? Math.min(1, Math.max(0, (r.rdc || c.rdc || [1, 1, 1, 1])[fase] ?? 1)) : 1;
      const disparo = f < 1 ? afa + (1 - f) * (adt - afa) : umbral * afa;
      if (pendiente <= 0 && previsto >= disparo && previsto > 0.5 && f > 0)
        pendiente = f < 1 ? previsto - afa : r.estrategia === "fija" && r.dosisNeta > 0 ? r.dosisNeta : previsto;
      if (pendiente > 0) { riego = Math.min(pendiente, capacidad); pendiente -= riego; }
    } else pendiente = 0;
    let nuevo = dr - ll.efectiva - riego + eta, dp = 0;
    if (nuevo < 0) { dp = -nuevo; nuevo = 0; }
    if (nuevo > adt) { eta -= nuevo - adt; nuevo = adt; }
    let evap = 0;
    if (dual) {
      // capa evaporable: la lluvia moja todo, el riego solo la fracción fw; lo que evapora sale de la fracción expuesta
      evap = Math.min(ke * et0, eta);
      const mojado = ll.efectiva + riego / fw;
      de = Math.min(tew, Math.max(0, de - mojado + evap / few));
    }
    dias.push({ fecha, dia: d, fase, et0, kc, kcb, ke, evap, kr, etc, eta, ks, p, zr, adt, afa, lluvia: P, efectiva: ll.efectiva, escorrentia: ll.escorrentia,
      evaporada: ll.evaporada, riego, riegoBruto: riego / ea, dp, drAntes: dr, dr: nuevo, aguaRaiz });
    dr = nuevo;
  }
  const suma = k => dias.reduce((a, x) => a + x[k], 0);
  const etc = suma("etc"), eta = suma("eta"), riegoNeto = suma("riego"), riegoBruto = suma("riegoBruto");
  let riegos = 0;
  for (let i = 0; i < dias.length; i++) if (dias[i].riego > 0 && (i === 0 || dias[i - 1].riego === 0)) riegos++;
  const totales = {
    et0: suma("et0"), etc, eta, lluvia: suma("lluvia"), efectiva: suma("efectiva"), escorrentia: suma("escorrentia"), evaporada: suma("evaporada"),
    riegoNeto, riegoBruto, perdidasRiego: riegoBruto - riegoNeto, dp: suma("dp"), aguaRaiz: suma("aguaRaiz"), riegos,
    diasRiego: dias.filter(x => x.riego > 0).length,                       // un riego largo con poca capacidad ocupa varios días
    diasEstres: dias.filter(x => x.ks < 0.999).length, drInicial, drFinal: dr,
    mermaRendimiento: etc > 0 ? Math.min(1, Math.max(0, c.ky * (1 - eta / etc))) : 0,
    evaporacion: suma("evap"),
    volumen: riegoBruto * 10 * (cfg.superficie || 1),                       // m³ (1 mm en 1 ha = 10 m³)
    horas: r.tasaNeta > 0 ? riegoNeto / r.tasaNeta : null,
  };
  const porFase = [0, 1, 2, 3].map(f => dias.filter(x => x.fase === f));
  totales.etcFases = porFase.map(l => l.reduce((a, x) => a + x.etc, 0));
  totales.etaFases = porFase.map(l => l.reduce((a, x) => a + x.eta, 0));
  totales.mermaFases = c.kyFases ? 1 - rendimientoFases(c.kyFases, totales.etaFases, totales.etcFases) : totales.mermaRendimiento;
  // cierre: el agotamiento final se explica entero por las entradas y salidas
  totales.cierre = (totales.drInicial - totales.drFinal) - (totales.efectiva + riegoNeto - eta - totales.dp);
  return { desde, hasta, dias, totales };
}

/* ───────── Campaña en curso: tiempo pasado + previsión ───────── */

/** Une el archivo (días ≤ corte) con la previsión (días posteriores, y huecos del archivo). */
export function unirClima(archivo, prevision, corte) {
  const mapa = new Map();
  if (prevision) prevision.fechas.forEach((f, i) => mapa.set(f, { et0: prevision.et0[i], lluvia: prevision.lluvia[i], prev: f > corte }));
  if (archivo) archivo.fechas.forEach((f, i) => {
    if (f > corte) return;
    const a = { et0: archivo.et0[i], lluvia: archivo.lluvia[i], prev: false }, p = mapa.get(f);
    mapa.set(f, { et0: a.et0 ?? (p && p.et0), lluvia: a.lluvia ?? (p && p.lluvia), prev: false });
  });
  const fechas = [...mapa.keys()].sort();
  return { fechas, et0: fechas.map(f => mapa.get(f).et0 ?? null), lluvia: fechas.map(f => mapa.get(f).lluvia ?? null), previsto: fechas.map(f => mapa.get(f).prev) };
}

/** Qué hacer desde `hoy`: estado del suelo hoy y riegos que el balance programa en los días siguientes. */
export function recomendacionSemana(res, hoy) {
  const iHoy = res.dias.findIndex(x => x.fecha === hoy);
  const actual = iHoy >= 0 ? res.dias[iHoy] : res.dias.at(-1);
  const futuros = res.dias.filter(x => x.fecha > (iHoy >= 0 ? hoy : actual.fecha));
  const riegos = [];
  for (const x of futuros) {
    if (!(x.riego > 0)) continue;
    const ultimo = riegos.at(-1);
    if (ultimo && Math.round((deFecha(x.fecha) - deFecha(ultimo.hasta)) / DIA) === 1) { ultimo.hasta = x.fecha; ultimo.neto += x.riego; ultimo.bruto += x.riegoBruto; }
    else riegos.push({ desde: x.fecha, hasta: x.fecha, neto: x.riego, bruto: x.riegoBruto });
  }
  return {
    hoy: actual.fecha, aguaUtil: actual.adt - actual.dr, adt: actual.adt, afa: actual.afa, agotamiento: actual.dr, estres: actual.ks < 0.999, ks: actual.ks,
    riegos, lluviaPrevista: futuros.reduce((a, x) => a + x.lluvia, 0), consumoPrevisto: futuros.reduce((a, x) => a + x.etc, 0), dias: futuros.length,
  };
}

/* ───────── La misma campaña en muchos años ───────── */

/** Simula la campaña con la siembra `mmdd` en cada año completo del clima. Devuelve una fila por año y la estadística. */
export function variosAños(clima, cfgBase, mmdd) {
  const años = [...new Set(clima.fechas.map(f => Number(f.slice(0, 4))))];
  const filas = [];
  for (const año of años) {
    const siembra = `${mmdd.startsWith("10") || mmdd.startsWith("11") || mmdd.startsWith("12") ? año - 1 : año}-${mmdd}`;
    try {
      const r = simularBalance({ ...cfgBase, siembra, clima });
      filas.push({ año: Number(r.hasta.slice(0, 4)), neto: r.totales.riegoNeto, bruto: r.totales.riegoBruto, lluvia: r.totales.lluvia,
        etc: r.totales.etc, merma: r.totales.mermaFases, estres: r.totales.diasEstres });
    } catch { /* campaña que no cabe en el clima disponible */ }
  }
  const pct = (k, p) => { const v = filas.map(f => f[k]).sort((a, b) => a - b); const x = (v.length - 1) * p, i = Math.floor(x); return v.length ? (i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * (x - i) : v[i]) : NaN; };
  const media = k => filas.reduce((a, f) => a + f[k], 0) / Math.max(1, filas.length);
  return { filas, n: filas.length, neto: { media: media("neto"), p80: pct("neto", 0.8), max: pct("neto", 1), min: pct("neto", 0) },
    bruto: { media: media("bruto"), p80: pct("bruto", 0.8) }, merma: { media: media("merma"), max: pct("merma", 1) } };
}
