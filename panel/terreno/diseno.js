/* Diseño agronómico: de las necesidades del cultivo a los datos con los que se dimensiona la instalación.

   Pasos (Pizarro, «Riegos localizados de alta frecuencia»; Keller y Bliesner, «Sprinkle and Trickle Irrigation»;
   NRCS NEH 623 cap. 7 y 11):
   1. Necesidad neta punta de diseño: la media móvil (de tantos días como el intervalo) de ETc − lluvia efectiva en el
      periodo más exigente de cada año; se diseña con la del año que solo se supera 1 de cada 5 (percentil 80).
   2. En riego localizado se reduce por localización Kr (media de los dos valores centrales de Aljibury, Decroix,
      Hoare y Keller, como propone Pizarro) según la fracción de suelo sombreado A.
   3. Suelo mojado: diámetro del bulbo por textura y caudal; porcentaje mojado P y número de emisores por planta.
   4. Dosis neta máxima = AFA (× P en goteo); intervalo máximo = dosis máx. / necesidad punta.
   5. Dosis bruta = neta / (Ea · (1 − RL)); caudal continuo ficticio y caudal necesario con las horas de riego. */

import { aguaUtilHasta } from "./suelo.js";
import { CULTIVOS, SUELOS_AGUA, kcDia, lluviaEfectiva, duracion, sumarDias, deFecha, pAjustado } from "./balance.js";

/** Diámetro mojado (m) por un gotero de 4 l/h en suelo homogéneo de unos 0,8 m (orden de magnitud de las tablas de
    Keller, 1978); crece con la raíz cuadrada del caudal. Orientativo: lo mejor es una calicata tras un riego. */
export const BULBO_4LH = { arenoso: 0.6, franco_arenoso: 0.9, franco: 1.1, franco_arcilloso: 1.25, arcilloso: 1.4 };
export const diametroBulbo = (suelo, q) => BULBO_4LH[suelo] * Math.sqrt(Math.max(0.5, q) / 4);

/** Porcentaje mínimo de suelo mojado recomendado (Keller y Bliesner): leñosos en clima árido 33 %, herbáceos en línea 50 %+. */
export const P_MINIMO = { lenoso: 33, herbaceo: 50 };

/** Coeficiente de localización (Pizarro): media de los dos valores centrales de cuatro fórmulas. A = fracción sombreada (0–1). */
export function coefLocalizacion(A) {
  A = Math.min(1, Math.max(0, A));
  const v = [1.34 * A, 0.1 + A, 0.5 + 0.5 * A, A + 0.15 * (1 - A)].map(x => Math.min(1, x)).sort((a, b) => a - b);
  return (v[1] + v[2]) / 2;
}

/** Percentil p (0–1) con interpolación lineal. */
export function percentil(lista, p) {
  const v = lista.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const k = (v.length - 1) * p, i = Math.floor(k);
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * (k - i) : v[i];
}

/**
 * Necesidad neta punta por año (mm/día): máximo de la media móvil de `ventana` días de (ETc − lluvia efectiva) en la campaña.
 * @param {{fechas:string[], et0:number[], lluvia:number[]}} clima  Serie diaria de varios años
 * @param {object} c  Cultivo (CULTIVOS)
 * @param {object} suelo  SUELOS_AGUA
 * @param {number} ventana  días (≥ 1)
 */
export function puntasPorAño(clima, c, suelo, ventana = 7) {
  const idx = new Map(clima.fechas.map((f, i) => [f, i]));
  const años = [...new Set(clima.fechas.map(f => Number(f.slice(0, 4))))];
  const n = duracion(c), res = [];
  for (const año of años) {
    const siembra = `${c.siembra.startsWith("11") || c.siembra.startsWith("10") ? año - 1 : año}-${c.siembra}`;
    if (!idx.has(siembra) || !idx.has(sumarDias(siembra, n - 1))) continue;
    const neta = [];
    for (let d = 0; d < n; d++) {
      const k = idx.get(sumarDias(siembra, d)), et0 = clima.et0[k] ?? 0, P = clima.lluvia[k] ?? 0;
      neta.push(kcDia(c, d) * et0 - lluviaEfectiva(P, et0, suelo.cn).efectiva);
    }
    let suma = 0, mejor = -Infinity, dia = 0;
    for (let d = 0; d < n; d++) {
      suma += neta[d];
      if (d >= ventana) suma -= neta[d - ventana];
      if (d >= ventana - 1 && suma / ventana > mejor) { mejor = suma / ventana; dia = d; }
    }
    res.push({ año: Number(siembra.slice(0, 4)), punta: Math.max(0, mejor), fecha: sumarDias(siembra, dia) });
  }
  return res;
}

/**
 * Diseño agronómico completo.
 * @param {object} o
 * @param {object} o.cultivo     CULTIVOS
 * @param {string|object} o.suelo  clave de SUELOS_AGUA o perfil de suelo.js
 * @param {"aspersion"|"pivot"|"goteo"} o.tipo
 * @param {{fechas,et0,lluvia}} o.clima  Varios años
 * @param {number} o.ea          Eficiencia de aplicación (0–1)
 * @param {number} [o.horas=20]  Horas de riego al día
 * @param {number} [o.rl=0]      Fracción de lavado de sales (0–0,5)
 * @param {number} [o.probabilidad=0.8]  Año de diseño
 * @param {object} [o.goteo]     { q (l/h), sepLineas (m), sepGoteros (m), marco: { filas, plantas } (m, leñosos), sombra (0–1) }
 */
export function disenar(o) {
  // suelo: clave del catálogo simple o perfil de la parcela (suelo.js), que trae su clave equivalente para el bulbo
  const s = typeof o.suelo === "string" ? SUELOS_AGUA[o.suelo] : o.suelo, claveSuelo = typeof o.suelo === "string" ? o.suelo : o.suelo.clave;
  const c = o.cultivo, horas = o.horas ?? 20, rl = Math.min(0.5, Math.max(0, o.rl ?? 0));
  const prob = o.probabilidad ?? 0.8, ea = Math.min(1, Math.max(0.3, o.ea));
  const adt = aguaUtilHasta(s, c.zr[1]);
  const avisos = [];
  // 1. punta: primero con 7 días; el intervalo resultante fija la ventana definitiva (más reserva → punta más suave)
  let ventana = 7, puntas = puntasPorAño(o.clima, c, s, ventana);
  if (puntas.length < 3) throw new Error("Hacen falta al menos 3 campañas completas de clima para el diseño");
  let netaPunta = percentil(puntas.map(x => x.punta), prob);
  // 2. localización y suelo mojado
  let kr = 1, P = 100, bulbo = null, emisoresPlanta = null, A = null;
  if (o.tipo === "goteo") {
    const g = o.goteo || {};
    // microaspersión: moja un círculo del radio del emisor; goteo: el bulbo según suelo y caudal
    const dw = g.radio ? 2 * g.radio : diametroBulbo(claveSuelo, g.q || 2.2);
    bulbo = { diametro: dw, area: Math.PI * dw * dw / 4, micro: !!g.radio };
    if (c.lenoso && g.marco) {
      const sup = g.marco.filas * g.marco.plantas;
      A = Math.min(1, Math.max(0.05, g.sombra ?? 0.5));
      const necesarios = P_MINIMO.lenoso / 100 * sup;
      // goteros por planta con solape del 20 % entre bulbos vecinos en la línea
      emisoresPlanta = Math.max(1, Math.ceil(necesarios / (bulbo.area * (g.radio ? 1 : 0.8))));
      P = Math.min(100, 100 * emisoresPlanta * bulbo.area * (g.radio ? 1 : 0.8) / sup);
    } else {
      // herbáceo en líneas: franja mojada continua si los goteros solapan
      const sg = g.sepGoteros || 0.5, sl = g.sepLineas || 1;
      const franja = Math.min(sl, sg <= dw * 0.8 ? dw : bulbo.area / sg);          // ancho mojado equivalente por metro de línea
      P = Math.min(100, 100 * franja / sl);
      A = Math.min(1, Math.max(0.3, g.sombra ?? 0.8));
      if (g.sepGoteros > dw * 0.8) avisos.push(`Goteros a ${g.sepGoteros} m con un bulbo de ${dw.toFixed(2)} m: no se solapan y la franja queda cortada. Acércalos a ≤ ${(dw * 0.8).toFixed(2)} m.`);
    }
    kr = coefLocalizacion(A);
    if (P < (c.lenoso ? P_MINIMO.lenoso : P_MINIMO.herbaceo)) avisos.push(`Solo se moja el ${P.toFixed(0)} % del suelo (mínimo recomendado ${c.lenoso ? P_MINIMO.lenoso : P_MINIMO.herbaceo} %).`);
  }
  const fraccion = P / 100;
  // 4. dosis neta máxima e intervalo
  const pMed = pAjustado(c.p, netaPunta);
  let dosisMax = pMed * adt * fraccion;
  const netaDiseno0 = netaPunta * kr;
  let intervaloMax = Math.max(1, Math.floor(dosisMax / Math.max(0.1, netaDiseno0)));
  if (o.tipo !== "goteo" && intervaloMax > 1) {
    // con reserva para varios días, la punta de diseño es la media de ese periodo (más suave que la de 7 días)
    ventana = Math.min(15, Math.max(3, intervaloMax));
    puntas = puntasPorAño(o.clima, c, s, ventana);
    netaPunta = percentil(puntas.map(x => x.punta), prob);
  }
  if (o.tipo === "goteo") {
    // alta frecuencia: se diseña con la punta de pocos días y riego casi diario
    ventana = 3; puntas = puntasPorAño(o.clima, c, s, ventana); netaPunta = percentil(puntas.map(x => x.punta), prob);
  }
  const netaDiseno = netaPunta * kr;
  intervaloMax = Math.max(1, Math.floor(dosisMax / Math.max(0.1, netaDiseno)));
  const intervalo = o.tipo === "goteo" ? 1 : Math.min(intervaloMax, o.tipo === "pivot" ? 3 : 7);
  const dosisNeta = netaDiseno * intervalo;
  const dosisBruta = dosisNeta / (ea * (1 - rl));
  const brutaDia = netaDiseno / (ea * (1 - rl));
  const caudalContinuo = brutaDia * 10 / 86.4;                                  // l/s·ha regando 24 h
  const caudalNecesario = caudalContinuo * 24 / horas;                          // l/s·ha con las horas disponibles
  if (horas > 22) avisos.push("Más de 22 horas al día no deja margen para averías ni para la tarifa eléctrica cara.");
  if (o.tipo === "pivot" && caudalNecesario > 1.2) avisos.push(`El pivot necesitaría ${caudalNecesario.toFixed(2)} l/s·ha: por encima de 1,2 la escorrentía suele ser un problema; plantea más horas o un emisor de más alcance.`);
  // emisores (goteo): caudal por planta o por metro
  let goteo = null;
  if (o.tipo === "goteo") {
    const g = o.goteo || {};
    const litrosDia = c.lenoso && g.marco ? brutaDia * g.marco.filas * g.marco.plantas : null;   // l/planta·día
    const pluv = c.lenoso && g.marco && emisoresPlanta ? emisoresPlanta * (g.q || 2.2) / (g.marco.filas * g.marco.plantas)
      : (g.q || 2.2) / ((g.sepLineas || 1) * (g.sepGoteros || 0.5));
    goteo = { litrosPlantaDia: litrosDia, emisoresPlanta, pluviometria: pluv, horasDia: brutaDia / pluv };
    if (goteo.horasDia > horas) avisos.push(`Con esos goteros hacen falta ${goteo.horasDia.toFixed(1)} h al día en punta: más que las ${horas} disponibles. Más goteros o más caudal.`);
  }
  return {
    años: puntas.length, puntas, ventana, netaPunta, kr, P, bulbo, A, adt, afa: pMed * adt, dosisMax, intervaloMax, intervalo,
    dosisNeta, dosisBruta, brutaDia, caudalContinuo, caudalNecesario, horas, ea, rl, goteo, avisos,
    tiempoRiego: o.pluviometria > 0 ? dosisBruta / o.pluviometria : null,
  };
}

export { CULTIVOS, SUELOS_AGUA, deFecha };
