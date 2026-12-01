/* Bombeo y energía.

   - Bomba centrífuga elegida para el sector más exigente: curva H(Q) = H0 − a·Q² con la altura a válvula cerrada un
     20 % por encima del punto de diseño, y rendimiento η(Q) = ηmax·(2r − r²), r = Q/Q(BEP), con el BEP en el caudal de
     diseño (selección habitual).
   - Velocidad fija: la bomba da su curva y lo que sobra lo pierden las válvulas y los reguladores. Con variador: leyes de
     semejanza (Q ∝ n, H ∝ n², η igual en puntos semejantes), velocidad justa para la presión que pide cada sector;
     rendimiento del variador 0,97.
   - Potencia absorbida P = ρ·g·Q·H / (ηbomba·ηmotor[·ηvariador]); motor normalizado el siguiente a 1,15·P.
   - Indicadores del protocolo de auditoría del IDAE (Abadía, Rocamora y Ruiz, 2008): EEB = energía hidráulica / eléctrica;
     ESE = energía requerida / suministrada; EEG = EEB·ESE, con su calificación A–E.
   - Tarifa 6.1TD: periodos de la Circular 3/2020 de la CNMC (BOE-A-2020-1066) para la Península y peajes + cargos de
     2026 (Resolución CNMC de 18-12-2025 y Orden TED/1524/2025). Energía de mercado: precio que da el usuario.
   - Fotovoltaica: producción diaria media por kWp y mes de PVGIS (JRC) con inclinación óptima y 14 % de pérdidas.
   - Motor de gasóleo acoplado a la bomba (sin motor eléctrico ni variador: el régimen se regula con el acelerador y siguen
     valiendo las leyes de semejanza). Consumo con la recta de Willans: g/h = c0·Pn + c1·P (Pn potencia continua del motor,
     P potencia en el eje), con c0 = 23 y c1 = 207 g/kWh: 230 g/kWh a plena carga, ≈ 10 % más a media carga y ≈ 30 % más
     al 25 % (motores agrícolas de inyección directa; los pequeños refrigerados por aire gastan más, ≈ 280 g/kWh).
     Motor elegido para trabajar en continuo al 85 % de su potencia. Gasóleo 0,84 kg/l y 2,68 kg de CO₂ por litro. */

const RHO_G = 9.81;                                                             // kN/m³ (kW = 9,81·Q[m³/s]·H[m])
export const MOTORES = [1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315, 355, 400];

/** Potencias continuas habituales de los grupos motobomba de gasóleo (kW). */
export const MOTORES_DIESEL = [7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 66, 75, 90, 110, 132, 160, 200, 250, 300, 350, 400];
export const DIESEL = { c0: 23, c1: 207, densidad: 0.84, co2: 2.68, cargaContinua: 0.85 };

/** Motor de gasóleo para una potencia en el eje (kW): el siguiente que la da al 85 % de su potencia continua. */
export const motorDiesel = Peje => MOTORES_DIESEL.find(m => m * DIESEL.cargaContinua >= Peje) || Math.ceil(Peje / DIESEL.cargaContinua);

/** Consumo específico (l por kWh en el eje) de un motor Pn trabajando a P kW. */
export const litrosPorKWh = (Pn, P) => (P > 0 ? (DIESEL.c0 * Pn + DIESEL.c1 * P) / P / 1000 / DIESEL.densidad : Infinity);

/**
 * Coste con motor de gasóleo. volumenes: { fecha: m³ }; Q (m³/h); kWhm3: energía en el eje por m³; Pn (kW del motor);
 * precioL (€/l); mantenimiento (€/kWh en el eje: aceite, filtros, revisiones); hMax (h/día).
 */
export function costeGasoleo(volumenes, { Q, kWhm3, Pn, precioL, mantenimiento = 0.015, hMax = 24 }) {
  let horas = 0, horasFaltan = 0, kWh = 0, gramos = 0;
  const P = Q * kWhm3;                                                          // kW en el eje mientras bombea
  for (const v of Object.values(volumenes)) {
    if (!(v > 0)) continue;
    let h = v / Q;
    if (h > hMax) { horasFaltan += h - hMax; h = hMax; }
    horas += h; kWh += P * h; gramos += (DIESEL.c0 * Pn + DIESEL.c1 * P) * h;
  }
  const litros = gramos / 1000 / DIESEL.densidad, combustible = litros * precioL, mant = kWh * mantenimiento;
  return { horas, horasFaltan, kWh, kWhTotal: kWh, litros, lPorKWh: kWh ? litros / kWh : 0, lPorHora: horas ? litros / horas : 0,
    carga: Pn ? P / Pn : 0, combustible, mantenimiento: mant, total: combustible + mant, co2: litros * DIESEL.co2, energia: [combustible] };
}

export const TARIFA_61TD_2026 = {
  potencia: [29.595368, 15.514709, 6.801881, 5.393829, 2.125113, 1.004181],   // €/kW·año (peajes + cargos)
  energia: [0.046274, 0.026717, 0.012928, 0.006678, 0.002619, 0.001588],      // €/kWh (peajes + cargos)
  fuente: "Peajes CNMC (Resolución 18-12-2025) y cargos (Orden TED/1524/2025), 6.1TD, sin impuestos",
};

/* ───────── Periodos de la Circular 3/2020 (Península) ───────── */
const TEMPORADA = ["A", "A", "B", "C", "C", "B1", "A", "B1", "B1", "C", "B", "A"];  // por mes (enero = 0)
const PAREJA = { A: [1, 2], B: [2, 3], B1: [3, 4], C: [4, 5] };                       // periodo «caro» y «medio» de cada temporada
const FESTIVOS_FIJOS = ["01-01", "01-06", "05-01", "08-15", "10-12", "11-01", "12-06", "12-08", "12-25"];   // nacionales de fecha fija

/** Periodo (1–6) de una hora (0–23) de una fecha AAAA-MM-DD. */
export function periodo(fecha, hora) {
  const d = new Date(`${fecha}T12:00:00Z`), dow = d.getUTCDay();
  if (dow === 0 || dow === 6 || FESTIVOS_FIJOS.includes(fecha.slice(5))) return 6;
  if (hora < 8) return 6;
  const [caro, medio] = PAREJA[TEMPORADA[d.getUTCMonth()]];
  return (hora >= 9 && hora < 14) || (hora >= 18 && hora < 22) ? caro : medio;
}

/* ───────── Bomba ───────── */

/** Bomba para el punto de diseño (Qd m³/h, Hd m). */
export function bombaPara(Qd, Hd, etaMax = 0.75) {
  const H0 = 1.2 * Hd;
  return { Qd, Hd, H0, a: (H0 - Hd) / (Qd * Qd), Qbep: Qd, etaMax };
}
const rendimiento = (b, Q) => { const r = Q / b.Qbep; return Math.max(0.05, b.etaMax * (2 * r - r * r)); };

/**
 * Punto de trabajo con caudal Q (m³/h) cuando la red pide Hneed (m). Velocidad fija: H de la curva. Con variador: la
 * velocidad n que da justo Hneed (sin bajar del 50 % ni pasar del 100 %).
 */
export function puntoTrabajo(b, Q, Hneed, { variador = false, etaMotor = 0.93, etaVariador = 0.97 } = {}) {
  let n = 1;
  if (variador) n = Math.min(1, Math.max(0.5, Math.sqrt((Hneed + b.a * Q * Q) / b.H0)));
  const H = n * n * b.H0 - b.a * Q * Q;                                          // curva a velocidad n
  const eta = rendimiento(b, Q / n);                                             // punto semejante a velocidad nominal
  const etaTotal = eta * etaMotor * (variador ? etaVariador : 1);
  const Phid = RHO_G * Q / 3600 * Math.max(0, H);                                // kW hidráulicos
  return { Q, H, n, eta, etaTotal, Phid, P: Phid / etaTotal, kWhm3: Math.max(0, H) * RHO_G / 3600 / etaTotal, sobra: Math.max(0, H - Hneed) };
}

const letra = (x, cortes) => (x > cortes[0] ? "A" : x >= cortes[1] ? "B" : x >= cortes[2] ? "C" : x >= cortes[3] ? "D" : "E");
export const letraEEB = x => letra(x * 100, [65, 60, 50, 45]);
export const letraEEG = x => letra(x * 100, [50, 40, 30, 25]);

/**
 * Análisis energético de los sectores. sectores: [{ Q (m³/h), presionToma (m), energiaReq (m³/h·m) }];
 * hAsp: altura de aspiración más pérdidas hasta la toma (m). Cada sector riega el mismo tiempo (misma dosis).
 */
export function analizarBombeo(sectores, hAsp, opt = {}) {
  const pide = sectores.map(s => ({ ...s, Hneed: s.presionToma + hAsp }));
  const dis = pide.reduce((m, s) => (s.Q * s.Hneed > m.Q * m.Hneed ? s : m), pide[0]);
  const Qd = Math.max(...pide.map(s => s.Q)), Hd = Math.max(...pide.map(s => s.Hneed));
  const b = bombaPara(Qd, Hd, opt.etaMax ?? 0.75);
  const puntos = pide.map(s => ({ ...puntoTrabajo(b, s.Q, s.Hneed, opt), Hneed: s.Hneed, energiaReq: s.energiaReq + s.Q * hAsp }));
  const vol = puntos.reduce((a, p) => a + p.Q, 0);                               // ∝ volumen (cada sector, el mismo tiempo)
  const eElec = puntos.reduce((a, p) => a + p.Q * p.kWhm3, 0);
  const eHid = puntos.reduce((a, p) => a + p.Q * Math.max(0, p.H) * RHO_G / 3600, 0);
  const eReq = puntos.reduce((a, p) => a + p.energiaReq * RHO_G / 3600, 0);
  const eSum = eHid;
  const EEB = eHid / eElec, ESE = Math.min(1, eReq / eSum), EEG = EEB * ESE;
  const Pmax = Math.max(...puntos.map(p => p.P));
  return { bomba: b, diseño: dis, puntos, kWhm3: eElec / vol, Pmax, motor: MOTORES.find(m => m >= 1.15 * Pmax) || Math.ceil(1.15 * Pmax),
    EEB, ESE, EEG, letraEEB: letraEEB(EEB), letraEEG: letraEEG(EEG) };
}

/* ───────── Coste con la tarifa ───────── */

/**
 * Coste de la energía de una campaña. volumenes: { "AAAA-MM-DD": m³ } (riego bruto diario); Q: caudal de bombeo (m³/h);
 * kWhm3; P: potencia absorbida (kW); horario: "barato" (las horas más baratas de cada día) o "continuo" (repartido en
 * las 24 h); precioMercado (€/kWh). Devuelve energía, potencia contratada (escalones crecientes) y coste por periodo.
 */
export function costeCampaña(volumenes, { Q, kWhm3, P, horario = "barato", precioMercado = 0.075, tarifa = TARIFA_61TD_2026, hMax = 24 }) {
  const kWh = [0, 0, 0, 0, 0, 0], usados = new Set();
  let horasFaltan = 0;
  for (const [fecha, v] of Object.entries(volumenes)) {
    if (!(v > 0)) continue;
    let horas = v / Q;
    if (horas > hMax) { horasFaltan += horas - hMax; horas = hMax; }
    const lista = Array.from({ length: 24 }, (_, h) => ({ h, p: periodo(fecha, h) }));
    if (horario === "barato") lista.sort((x, y) => tarifa.energia[x.p - 1] - tarifa.energia[y.p - 1] || x.h - y.h);
    // reparto: las primeras horas de la lista enteras y la última en fracción (en «continuo», proporcional a todas)
    if (horario === "barato") {
      let quedan = horas;
      for (const x of lista) { const f = Math.min(1, quedan); if (f <= 0) break; kWh[x.p - 1] += f * Q * kWhm3; usados.add(x.p); quedan -= f; }
    } else for (const x of lista) { kWh[x.p - 1] += horas / 24 * Q * kWhm3; usados.add(x.p); }
  }
  // potencia: escalones crecientes P1 ≤ … ≤ P6; desde el primer periodo usado, la potencia de la bomba
  const primero = usados.size ? Math.min(...usados) : 6;
  const contratada = [1, 2, 3, 4, 5, 6].map(p => (p >= primero ? P : 0));
  const energia = kWh.map((e, i) => e * (precioMercado + tarifa.energia[i]));
  const potencia = contratada.map((c, i) => c * tarifa.potencia[i]);
  const total = energia.reduce((a, x) => a + x, 0) + potencia.reduce((a, x) => a + x, 0);
  const kWhTotal = kWh.reduce((a, x) => a + x, 0);
  return { kWh, kWhTotal, energia, potencia, contratada, total, eurosKWh: kWhTotal ? total / kWhTotal : 0, horasFaltan };
}

/* ───────── Fotovoltaica ───────── */

/**
 * Cuánto bombeo cubre una fotovoltaica de kWp con la producción diaria media de PVGIS (E_d por kWp y mes), si la bomba
 * trabaja en las horas de sol. volumenes por día; kWhm3. Devuelve la energía cubierta, la que sigue de la red y los kWp
 * necesarios para cubrir el día medio del mes de más consumo.
 */
export function fotovoltaica(volumenes, kWhm3, Ed, kWp) {
  let cubierta = 0, total = 0;
  const porMes = Array(12).fill(0), dias = Array(12).fill(0);
  for (const [fecha, v] of Object.entries(volumenes)) {
    const m = Number(fecha.slice(5, 7)) - 1, e = v * kWhm3;
    total += e; porMes[m] += e; dias[m] += v > 0 ? 1 : 0;
    cubierta += Math.min(e, kWp * Ed[m]);
  }
  let kWpNecesarios = 0;
  porMes.forEach((e, m) => { if (dias[m]) kWpNecesarios = Math.max(kWpNecesarios, e / dias[m] / Ed[m]); });
  return { total, cubierta, red: total - cubierta, fraccion: total ? cubierta / total : 0, kWpNecesarios };
}
