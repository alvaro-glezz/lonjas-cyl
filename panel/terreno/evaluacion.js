/* Evaluación en campo y calibración del simulador con medidas reales.

   - Aspersión: ensayo de pluviómetros en malla (UNE-EN ISO 15886-3; Merriam y Keller, 1978): lámina de cada pluviómetro,
     coeficiente de Christiansen (CU), uniformidad de distribución del cuarto más bajo (DU) y pluviometría media.
   - Pivot: pluviómetros en uno o dos radios (ISO 11545): CU de Heermann y Hein, que pondera cada pluviómetro por su distancia
     al centro (cada uno representa un anillo de superficie proporcional a r).
   - Goteo: 16 emisores, 4 laterales (inicio, 1/3, 2/3 y final de la subunidad) × 4 posiciones (Merriam y Keller):
     UE de campo = 100 · q25 / qmedio; con las presiones se distingue un problema de presión de uno de obturación.
   - Caudalímetro: caudal real frente al de diseño y pluviometría real del sector.
   - Manómetros: diferencia entre la presión medida y la simulada en cada punto.
   - Sondas de humedad: con el contenido de agua medido se calcula el agotamiento real y se busca el factor de Kc que
     mejor reproduce las lecturas (mínimos cuadrados), para corregir el balance de la parcela. */

/** Número con coma decimal para los textos. */
const dec = (x, n) => x.toFixed(n).replace(".", ",");

const media = v => v.reduce((s, x) => s + x, 0) / v.length;
const cuarto = v => { const o = [...v].sort((a, b) => a - b), n = Math.max(1, Math.round(v.length / 4)); return media(o.slice(0, n)); };
export const christiansen = v => { const m = media(v); return m > 0 ? 100 * (1 - v.reduce((s, x) => s + Math.abs(x - m), 0) / (v.length * m)) : 0; };
export const du = v => { const m = media(v); return m > 0 ? 100 * cuarto(v) / m : 0; };

/** Números de un texto (separados por espacios, comas con espacio, punto y coma o saltos); admite coma decimal. */
export function leerNumeros(txt) {
  return String(txt || "").replace(/(\d),(\d)/g, "$1.$2").split(/[\s;]+|,\s+/).filter(Boolean).map(Number).filter(Number.isFinite);
}

/**
 * Ensayo de pluviómetros en aspersión. o: { lecturas (ml, o mm si enMm), diametro (mm de la boca), horas (duración), enMm }.
 */
export function pluviometrosAspersion(o) {
  if (!o.lecturas || o.lecturas.length < 4) throw new Error("Hacen falta al menos 4 pluviómetros (lo normal: una malla de 16 a 36).");
  const area = Math.PI * (o.diametro / 20) ** 2;                                     // cm²
  const mm = o.enMm ? o.lecturas : o.lecturas.map(v => v * 10 / area);
  const m = media(mm), cu = christiansen(mm), d = du(mm);
  const avisos = [];
  if (cu < 75) avisos.push(`CU ${dec(cu, 0)} %: mala uniformidad. Revisa presión en los aspersores, boquillas gastadas, marco y viento durante el ensayo.`);
  else if (cu < 84) avisos.push(`CU ${dec(cu, 0)} %: aceptable pero mejorable (en aspersión fija se busca ≥ 84 %).`);
  if (mm.some(x => x === 0)) avisos.push("Hay pluviómetros vacíos: zonas sin cubrir (marco demasiado abierto o aspersor parado).");
  return { mm, media: m, cu, du: d, pluviometria: o.horas > 0 ? m / o.horas : null, pelq: d, avisos };
}

/**
 * Ensayo del pivot (ISO 11545): o: { puntos [{ r (m al centro), v (ml o mm) }], diametro (mm), enMm, rMin (m, desde dónde contar) }.
 */
export function pluviometrosPivot(o) {
  const pts = (o.puntos || []).filter(p => p.r >= (o.rMin ?? 0));
  if (pts.length < 6) throw new Error("Hacen falta al menos 6 pluviómetros a lo largo del radio.");
  const area = Math.PI * (o.diametro / 20) ** 2;
  const mm = pts.map(p => (o.enMm ? p.v : p.v * 10 / area));
  const sR = pts.reduce((s, p) => s + p.r, 0), vp = pts.reduce((s, p, i) => s + mm[i] * p.r, 0) / sR;
  const cuHH = 100 * (1 - pts.reduce((s, p, i) => s + p.r * Math.abs(mm[i] - vp), 0) / pts.reduce((s, p, i) => s + mm[i] * p.r, 0));
  // tercio exterior frente a la media: el extremo del pivot suele quedar corto (cañón final, boquillas, presión)
  const rMax = Math.max(...pts.map(p => p.r)), ext = pts.map((p, i) => [p, mm[i]]).filter(([p]) => p.r > rMax * 2 / 3).map(x => x[1]);
  const avisos = [];
  if (cuHH < 85) avisos.push(`CU de Heermann-Hein ${dec(cuHH, 0)} %: en un pivot bien ajustado se pasa de 85–90 %. Compara la carta de boquillas con la instalada.`);
  if (ext.length && media(ext) < vp * 0.9) avisos.push(`El tercio exterior recibe un ${Math.round((1 - media(ext) / vp) * 100)} % menos que la media: boquillas del extremo pequeñas, falta presión o el cañón final no actúa.`);
  return { mm, mediaPonderada: vp, cuHH, cuSimple: christiansen(mm), exterior: ext.length ? media(ext) : null, avisos };
}

/**
 * Ensayo de goteo (Merriam y Keller): o: { volumenes (ml), minutos, presiones (bar, opcional, una por lateral o por emisor),
 * qn (l/h nominal), hmin (bar, mínimo del gotero), pc (autocompensante) }.
 */
export function ensayoGoteo(o) {
  if (!o.volumenes || o.volumenes.length < 8) throw new Error("Hacen falta al menos 8 emisores (lo normal son 16: 4 laterales × 4 posiciones).");
  const q = o.volumenes.map(v => v / 1000 / (o.minutos / 60));                   // l/h
  const qm = media(q), q25 = cuarto(q), ue = 100 * q25 / qm, cu = christiansen(q);
  const avisos = [];
  let diagnostico = "bien";
  if (o.qn && qm < 0.9 * o.qn) {
    const presionBaja = o.presiones && o.presiones.length && o.hmin != null && Math.min(...o.presiones) < o.hmin;
    diagnostico = presionBaja ? "presion" : "obturacion";
    avisos.push(presionBaja
      ? `Los goteros dan de media ${dec(qm, 2)} l/h frente a ${dec(o.qn, 2)} nominales y hay laterales por debajo de ${dec(o.hmin, 1)} bar: falta presión (reguladores, filtros sucios o tuberías).`
      : `Los goteros dan de media ${dec(qm, 2)} l/h frente a ${dec(o.qn, 2)} nominales con presión suficiente: obturación (limpieza con ácido o cloro, revisar filtrado).`);
  } else if (o.qn && qm > 1.1 * o.qn && !o.pc) avisos.push(`Caudal medio ${dec(qm, 2)} l/h, un ${Math.round((qm / o.qn - 1) * 100)} % sobre el nominal: presión alta en la subunidad.`);
  if (ue < 80) avisos.push(`UE de campo ${dec(ue, 0)} %: inaceptable (≥ 90 % excelente, 80–90 % buena, 70–80 % aceptable).`);
  else if (ue < 90) avisos.push(`UE de campo ${dec(ue, 0)} %: buena; con 90 % o más sería excelente.`);
  // si el peor cuarto está en las posiciones finales, apunta a pérdidas de carga
  if (o.volumenes.length === 16) {
    const porPos = [0, 1, 2, 3].map(j => media([0, 1, 2, 3].map(i => q[i * 4 + j])));
    if (porPos[3] < porPos[0] * 0.92) avisos.push("Los goteros del final de los laterales dan claramente menos que los del principio: pérdidas de carga (laterales largos o tubo estrecho).");
  }
  const clasificacion = ue >= 90 ? "excelente" : ue >= 80 ? "buena" : ue >= 70 ? "aceptable" : "inaceptable";
  return { q, qmedio: qm, q25, ue, cu, clasificacion, diagnostico, avisos };
}

/** Caudalímetro: o: { inicial, final (m³ del contador), horas, superficie (ha regadas a la vez), qDiseño (m³/h) }. */
export function caudalimetro(o) {
  if (!(o.final > o.inicial)) throw new Error("La lectura final del contador tiene que ser mayor que la inicial.");
  if (!(o.horas > 0)) throw new Error("Pon cuántas horas ha estado regando.");
  const vol = o.final - o.inicial, Q = vol / o.horas;
  const pluv = o.superficie > 0 ? Q / (o.superficie * 10) : null;                // mm/h
  const dif = o.qDiseño > 0 ? Q / o.qDiseño - 1 : null;
  const avisos = [];
  if (dif != null && Math.abs(dif) > 0.1) avisos.push(`El caudal real es un ${Math.round(Math.abs(dif) * 100)} % ${dif > 0 ? "mayor" : "menor"} que el simulado: ${dif > 0 ? "más presión de la prevista, boquillas gastadas o fugas" : "falta presión, filtros sucios, emisores obturados o la bomba rinde menos"}.`);
  return { volumen: vol, Q, pluviometria: pluv, diferencia: dif, avisos };
}

/** Manómetros: lista de { nombre, medido, simulado } (bar). Un desfase parecido en todos apunta a la presión de la toma. */
export function manometros(puntos) {
  const d = puntos.map(p => ({ ...p, dif: p.medido - p.simulado }));
  const md = d.length ? media(d.map(x => x.dif)) : 0, disp = d.length ? Math.max(...d.map(x => Math.abs(x.dif - md))) : 0;
  const avisos = [];
  if (d.length >= 2 && Math.abs(md) > 0.2 && disp < 0.15) avisos.push(`Todas las presiones están ${md > 0 ? "por encima" : "por debajo"} de lo simulado en ≈ ${dec(Math.abs(md), 2)} bar: corrige la presión de la toma en el simulador.`);
  else if (disp >= 0.3) avisos.push("Las diferencias cambian mucho de un punto a otro: hay pérdidas locales que el simulador no ve (válvulas, filtros, codos, un tramo más estrecho).");
  return { puntos: d, desfase: md, dispersion: disp, avisos };
}

/**
 * Agotamiento (mm) a partir del contenido de agua medido por una sonda (θ en % de volumen) en la zona de raíces.
 * cc en m³/m³, zr en m.
 */
export const agotamientoDeSonda = (theta, cc, zr) => Math.max(0, (cc - theta / 100) * zr * 1000);

/**
 * Calibra el balance con lecturas de sondas: busca el factor de Kc (0,6–1,4) que minimiza el error del agotamiento.
 * simular(factor) → resultado de simularBalance; lecturas [{ fecha, theta (%) }]; cc (m³/m³).
 */
export function calibrarConSondas(simular, lecturas, cc) {
  if (!lecturas.length) throw new Error("Escribe al menos una lectura de la sonda (fecha y humedad en %).");
  const error = res => {
    const porFecha = new Map(res.dias.map(d => [d.fecha, d]));
    const pares = lecturas.map(l => { const d = porFecha.get(l.fecha); return d ? { fecha: l.fecha, medido: agotamientoDeSonda(l.theta, cc, d.zr), simulado: d.dr } : null; }).filter(Boolean);
    if (!pares.length) return { rmse: Infinity, pares };
    return { rmse: Math.sqrt(media(pares.map(p => (p.medido - p.simulado) ** 2))), pares, sesgo: media(pares.map(p => p.medido - p.simulado)) };
  };
  const antes = error(simular(1));
  if (!antes.pares.length) throw new Error("Ninguna lectura cae dentro de la campaña calculada.");
  let mejor = { factor: 1, ...antes };
  for (let f = 0.6; f <= 1.4001; f += 0.02) {
    const e = error(simular(f));
    if (e.rmse < mejor.rmse - 1e-9) mejor = { factor: Math.round(f * 100) / 100, ...e };
  }
  return { antes, despues: mejor, factor: mejor.factor };
}

/** Lecturas de sonda de un texto: una por línea, «AAAA-MM-DD θ» (también DD/MM/AAAA). */
export function leerLecturas(txt) {
  return String(txt || "").split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})[\s;,]+(\d+(?:[.,]\d+)?)/);
    if (!m) throw new Error(`No entiendo la línea «${l}»: escribe la fecha y la humedad en %, por ejemplo 2025-07-10 24,5`);
    let f = m[1];
    if (f.includes("/")) { const [d, mm, a] = f.split("/"); f = `${a}-${mm.padStart(2, "0")}-${d.padStart(2, "0")}`; }
    return { fecha: f, theta: Number(m[2].replace(",", ".")) };
  });
}

/** Puntos de pivot de un texto: una línea por pluviómetro, «distancia lectura». */
export function leerPuntos(txt) {
  return String(txt || "").split(/\n+/).map(l => leerNumeros(l)).filter(v => v.length >= 2).map(([r, v]) => ({ r, v }));
}
