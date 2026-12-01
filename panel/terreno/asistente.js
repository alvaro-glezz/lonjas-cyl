/* Asistente conversacional del simulador de riego.

   Motor de diálogo por reglas, sin IA externa: todo ocurre en el navegador, sin coste ni datos que salgan del equipo.
   - PREGUNTAS: una cada vez, con respuestas rápidas y «No lo sé» (con un valor razonable). Cada pregunta puede depender de
     las anteriores (`aplica`), y solo se hace lo que tiene sentido para ese caso.
   - responder(): interpreta un botón o lo que escribe el usuario (números con coma, el nombre de una opción sin acentos…).
   - configuracion(): traduce las respuestas a los campos de la herramienta y a los pasos que hay que calcular.
   - conclusiones(): explica los resultados en lenguaje llano con recomendaciones según la prioridad del usuario.
   Separado de la página para poder probarlo (y para poder cambiar las reglas por un modelo de IA más adelante). */

const sinAcentos = t => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const NOSE = "nose";
const num = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d).replace(".", ",") : "—");
const miles = v => Math.round(v).toLocaleString("es-ES");
const valor = (f, r, ctx) => (typeof f === "function" ? f(r, ctx) : f);
const ETIQUETA = { cultivo: "Cultivo", prioridad: "Prioridad", sistema: "Riego", estado: "Instalación", origen: "Agua", profundidad: "Pozo", energia: "Energía",
  caudal: "Caudal", presion: "Presión", material: "Tubería", suelo: "Tierra", horas: "Horas al día" };

/** Contexto que da la página: ha de la parcela y cultivos disponibles { clave: nombre }. */
export const LENOSOS = ["vina"];

export const PREGUNTAS = [
  { id: "cultivo", ayuda: "Cada cultivo gasta distinta agua según la fase (coeficiente Kc de la FAO) y aguanta distinto la sequía.", texto: "¿Qué vas a sembrar en esta parcela?", tipo: "opciones",
    opciones: ctx => Object.entries(ctx.cultivos).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
  { id: "prioridad", ayuda: "Sirve para recomendarte sistema, estrategia de riego y para ordenar la comparación entre sistemas.", texto: "¿Qué es lo que más te importa?", tipo: "opciones", opciones: () => [
    { valor: "agua", etiqueta: "Gastar menos agua" }, { valor: "inversion", etiqueta: "Gastar poco en la instalación" },
    { valor: "trabajo", etiqueta: "Trabajar menos" }, { valor: "cosecha", etiqueta: "Sacar la máxima cosecha" }] },
  { id: "sistema", ayuda: "Cambia todo: presiones, tuberías, eficiencia (aspersión ≈ 80 %, pivot ≈ 85 %, goteo ≈ 90 %), coste y trabajo.", texto: "¿Qué riego tienes o quieres poner?", tipo: "opciones", nose: "No lo sé: recomiéndame", opciones: () => [
    { valor: "aspersion", etiqueta: "Aspersión" }, { valor: "goteo", etiqueta: "Goteo" }, { valor: "pivot", etiqueta: "Pivot" }] },
  { id: "estado", ayuda: "Si ya la tienes, al final te propongo medirla en campo para que el simulador se ajuste a tu instalación real.", texto: "¿Es una instalación que ya tienes o una nueva?", tipo: "opciones", opciones: () => [
    { valor: "nueva", etiqueta: "Nueva (la estoy pensando)" }, { valor: "existente", etiqueta: "Ya la tengo" }] },
  { id: "origen", ayuda: "Decide si hace falta bomba y cuánta altura tiene que vencer.", texto: "¿De dónde sale el agua?", tipo: "opciones", opciones: () => [
    { valor: "pozo", etiqueta: "Pozo o sondeo" }, { valor: "superficie", etiqueta: "Balsa, canal o río (con bomba)" },
    { valor: "comunidad", etiqueta: "Hidrante de la comunidad (ya viene con presión)" }] },
  { id: "profundidad", ayuda: "Cada 10 m de profundidad suben el gasto de energía como un bar más de presión.", texto: "¿A cuántos metros está el agua en el pozo cuando bombea?", tipo: "numero", min: 0, max: 300, unidad: "m", nose: "No lo sé", porDefecto: 30,
    aplica: r => r.origen === "pozo", sugerencias: [10, 30, 60, 100] },
  { id: "energia", ayuda: "Electricidad y gasóleo tienen costes muy distintos; si no lo sabes, calculo los dos y los comparo.", texto: "¿Con qué mueves la bomba?", tipo: "opciones", nose: "No lo sé (los comparo)", aplica: r => r.origen !== "comunidad", opciones: () => [
    { valor: "electrico", etiqueta: "Electricidad de la red" }, { valor: "gasoleo", etiqueta: "Motor de gasóleo" }] },
  { id: "caudal", ayuda: "Con poco caudal hay que dividir la parcela en más sectores y regar más horas.", texto: "¿Cuánta agua da la toma, en metros cúbicos por hora?", tipo: "numero", min: 1, max: 5000, unidad: "m³/h", nose: "No lo sé",
    aplica: (r, ctx) => sistemaFinal(r, ctx) !== "pivot", porDefecto: (r, ctx) => Math.max(10, Math.round(ctx.ha * 3.6 / 5) * 5),
    sugerencias: (r, ctx) => [0.5, 1, 1.5].map(f => Math.max(10, Math.round(ctx.ha * 3.6 * f / 5) * 5)) },
  { id: "presion", ayuda: "Con poca presión los emisores echan poca agua y mal repartida; con mucha se gasta energía de más.", texto: r => (r.origen === "comunidad" ? "¿Qué presión tiene el hidrante, en bar?" : "¿Con qué presión quieres regar en la toma, en bar?"),
    tipo: "numero", min: 0.5, max: 10, unidad: "bar", nose: r => (r.origen === "comunidad" ? "No lo sé" : "La normal para mi sistema"), porDefecto: null,
    sugerencias: (r, ctx) => ({ aspersion: [3.5, 4.5, 5], goteo: [1.5, 2.5, 3], pivot: [1.5, 2, 3] }[sistemaFinal(r, ctx)]) },
  { id: "material", ayuda: "El PVC va enterrado y dura más; el aluminio es móvil y se reutiliza, pero pierde algo más de presión en los acoples.", texto: "¿Qué tubería general prefieres?", tipo: "opciones", aplica: (r, ctx) => sistemaFinal(r, ctx) !== "pivot", opciones: () => [
    { valor: "auto", etiqueta: "La que salga más barata a la larga" }, { valor: "pvc", etiqueta: "PVC enterrado" },
    { valor: "aluminio", etiqueta: "Aluminio de enganche rápido" }] },
  { id: "suelo", ayuda: "La tierra decide cuánta agua guarda (cada cuánto regar) y cuánta acepta sin encharcarse.", texto: "¿Cómo es la tierra?", tipo: "opciones", nose: "No lo sé", opciones: () => [
    { valor: "arenoso", etiqueta: "Arenosa (suelta, se seca pronto)" }, { valor: "franco", etiqueta: "Franca (normal)" },
    { valor: "arcilloso", etiqueta: "Arcillosa (pesada, se encharca)" }] },
  { id: "horas", ayuda: "Con pocas horas al día puede no dar tiempo a reponer el agua en julio y bajar la cosecha.", texto: "¿Cuántas horas al día puedes regar?", tipo: "numero", min: 1, max: 24, unidad: "h", sugerencias: [24, 20, 16, 12], nose: "No lo sé", porDefecto: 20 },
];

/** Respuesta típica de cada pregunta para el modo rápido (o «No lo sé» si la pregunta lo admite). */
const TIPICO = { prioridad: "cosecha", estado: "nueva", origen: "pozo", material: "auto", sistema: NOSE };

/** Completa lo que falte con valores típicos (modo rápido). Devuelve respuestas e ids rellenados. */
export function completarConTipicos(r, ctx) {
  let nuevo = { ...r }, p;
  const rellenadas = [];
  while ((p = siguiente(nuevo, ctx))) {
    const v = p.id in TIPICO ? TIPICO[p.id] : valor(p.nose, nuevo, ctx) ? NOSE : null;
    if (v == null) break;                                        // p. ej. el cultivo: no se puede suponer
    nuevo = { ...nuevo, [p.id]: v }; rellenadas.push(p.id);
  }
  return { respuestas: nuevo, rellenadas };
}

/* Palabras que reconoce en una frase libre */
const CULTIVOS_TXT = { maiz: ["maiz"], remolacha: ["remolacha"], patata: ["patata"], alfalfa: ["alfalfa"], trigo: ["trigo", "cereal", "cebada"],
  girasol: ["girasol"], cebolla: ["cebolla"], vina: ["vina", "vinedo", "vid", "uva"] };
const CLAVES = {
  sistema: { aspersion: ["aspersion", "aspersor", "cobertura"], goteo: ["goteo", "gotero", "cinta", "localizado"], pivot: ["pivot", "pivote"] },
  origen: { pozo: ["pozo", "sondeo"], superficie: ["balsa", "canal", "rio", "pantano", "acequia"], comunidad: ["comunidad", "hidrante"] },
  energia: { gasoleo: ["gasoleo", "gasoil", "diesel", "motor de gasoleo"], electrico: ["electric", "luz", "red electrica", "trifasic"] },
  prioridad: { agua: ["ahorrar agua", "poca agua", "menos agua", "falta agua", "escasez"], inversion: ["barato", "poco dinero", "invertir poco", "inversion", "gastar poco"],
    trabajo: ["trabajar menos", "menos trabajo", "comodo", "sin trabajo", "poco trabajo"], cosecha: ["cosecha", "producir", "rendimiento", "producion", "produccion"] },
  estado: { existente: ["ya tengo", "tengo instalad", "ya esta instalad", "existente", "la que tengo"], nueva: ["nueva", "nuevo", "quiero poner", "pensando", "montar"] },
  material: { aluminio: ["aluminio"], pvc: ["pvc"] },
  suelo: { arenoso: ["arenos", "suelta", "arena"], arcilloso: ["arcill", "pesada", "barro"], franco: ["franca", "franco"] },
};

/**
 * Extrae todas las respuestas que pueda de una frase libre («maíz con pivot, pozo a 40 m, 25 l/s y gasóleo»).
 * Devuelve { respuestas (solo lo reconocido), etiquetas [texto para confirmar] }.
 */
export function extraer(texto, ctx) {
  const t = " " + sinAcentos(texto).replace(/[.,;:!¿?()]/g, m => (m === "," ? " , " : " ")) + " ";
  const r = {}, etiquetas = [];
  const hay = w => t.includes(w.length <= 4 ? ` ${w}` : w);
  for (const [k, ws] of Object.entries(CULTIVOS_TXT)) if (ctx.cultivos[k] && ws.some(hay)) { r.cultivo = k; break; }
  for (const [campo, grupos] of Object.entries(CLAVES)) for (const [v, ws] of Object.entries(grupos)) if (!(campo in r) && ws.some(hay)) r[campo] = v;
  // números con unidad (admite coma decimal y punto de miles)
  const nums = [...sinAcentos(texto).replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2").matchAll(/(\d+(?:[.,]\d+)?)\s*(m3\/h|m³\/h|metros cubicos|l\/s|litros por segundo|bar|kg|atm|horas|hora|h\b|metros|m\b)/g)];
  for (const [, n, u] of nums) {
    const v = Number(n.replace(",", "."));
    if (/m3|m³|cubicos/.test(u)) { if (v >= 1 && v <= 5000) r.caudal = v; }
    else if (/l\/s|litros/.test(u)) { if (v * 3.6 >= 1 && v * 3.6 <= 5000) r.caudal = Math.round(v * 3.6 * 10) / 10; }
    else if (/bar|kg|atm/.test(u)) { if (v >= 0.5 && v <= 10) r.presion = v; }
    else if (/^h/.test(u)) { if (v >= 1 && v <= 24) r.horas = v; }
    else if (v >= 0 && v <= 300 && /pozo|sondeo|profund|nivel|agua a|agua esta|agua sale|bombea/.test(t)) r.profundidad = v;
  }
  if (r.profundidad != null && !r.origen) r.origen = "pozo";
  for (const [id, v] of Object.entries(r)) {
    const p = PREGUNTAS.find(q => q.id === id);
    const txt = p.tipo === "numero" ? `${num(v, v % 1 ? 1 : 0)} ${p.unidad}` : id === "cultivo" ? ctx.cultivos[v] : (p.opciones(ctx).find(o => o.valor === v) || {}).etiqueta;
    etiquetas.push(`${ETIQUETA[id]}: ${txt}`);
  }
  return { respuestas: r, etiquetas };
}

/**
 * Ordena los sistemas comparados según la prioridad. resultados: [{ sistema, volumen, porHa, inversionHa, merma, horasHa }].
 * Devuelve la lista ordenada (mejor primero) con el motivo.
 */
export function ordenarComparacion(resultados, prioridad) {
  const crit = {
    agua: [x => x.volumen, "menos agua"], inversion: [x => x.inversionHa, "menos inversión"], trabajo: [x => x.horasHa, "menos trabajo"],
    cosecha: [x => x.merma, "menos merma de cosecha"],
  }[prioridad] || [x => x.porHa, "menor coste"];
  const validos = resultados.filter(x => x && Number.isFinite(x.porHa));
  const orden = [...validos].sort((a, b) => (crit[0](a) - crit[0](b)) || (a.porHa - b.porHa));
  return { orden, criterio: crit[1] };
}

/** Sistema que se usará: el elegido o el recomendado. */
export function sistemaFinal(r, ctx) {
  return r.sistema && r.sistema !== NOSE ? r.sistema : recomendarSistema(r, ctx).sistema;
}

/** Recomendación de sistema según cultivo, prioridad y tamaño de la parcela (reglas de práctica en Castilla y León). */
export function recomendarSistema(r, ctx) {
  const ha = ctx.ha || 0, c = r.cultivo;
  if (LENOSOS.includes(c)) return { sistema: "goteo", porque: "en viña y frutales se riega por goteo: moja solo junto a la planta y permite el riego deficitario" };
  if (c === "cebolla") return { sistema: "goteo", porque: "la cebolla agradece riegos cortos y frecuentes, y el goteo evita enfermedades en la hoja" };
  if (r.prioridad === "agua") return { sistema: "goteo", porque: "es el que menos agua pierde (eficiencia ≈ 90 %)" };
  if (ha >= 15 && ["maiz", "alfalfa", "trigo", "remolacha", "girasol"].includes(c) && r.prioridad !== "inversion")
    return { sistema: "pivot", porque: `con ${num(ha, 0)} ha de un cultivo extensivo, el pivot da poco trabajo y buena uniformidad` };
  if (r.prioridad === "trabajo" && ha >= 8) return { sistema: "pivot", porque: "es el que menos mano de obra necesita" };
  return { sistema: "aspersion", porque: "la cobertura de aspersión sirve para casi todos los cultivos extensivos y para parcelas de cualquier forma" };
}


/** Pregunta siguiente (la primera que aplica y no está contestada) o null si ya están todas. */
export function siguiente(r, ctx) {
  return PREGUNTAS.find(p => !(p.id in r) && (!p.aplica || p.aplica(r, ctx))) || null;
}

/** Texto, opciones y botones de una pregunta ya resueltos para este caso. */
export function presentar(p, r, ctx) {
  const opciones = p.tipo === "opciones" ? p.opciones(ctx).map(o => ({ ...o })) : (valor(p.sugerencias, r, ctx) || []).map(v => ({ valor: v, etiqueta: `${num(v, Number.isInteger(v) ? 0 : 1)} ${p.unidad}` }));
  const nose = valor(p.nose, r, ctx);
  if (nose) opciones.push({ valor: NOSE, etiqueta: nose });
  const numero = PREGUNTAS.filter(q => !q.aplica || q.aplica(r, ctx)).indexOf(p) + 1, total = PREGUNTAS.filter(q => !q.aplica || q.aplica(r, ctx)).length;
  return { id: p.id, texto: valor(p.texto, r, ctx), opciones, libre: p.tipo === "numero", unidad: p.unidad, numero, total, ayuda: p.ayuda };
}

/**
 * Interpreta una respuesta (el valor de un botón o el texto escrito). Devuelve { ok, respuestas, eco } o { ok: false, error }.
 */
export function responder(r, p, entrada, ctx) {
  const txt = sinAcentos(entrada);
  const etiquetaNose = sinAcentos(valor(p.nose, r, ctx) || "");
  if (entrada === NOSE || ["nose", "ni idea", "?", "recomiendame", "recomienda"].includes(txt) || /^no (lo )?se\b/.test(txt) || (etiquetaNose && txt === etiquetaNose)) {
    if (!valor(p.nose, r, ctx)) return { ok: false, error: "Elige una de las opciones, por favor." };
    return { ok: true, respuestas: { ...r, [p.id]: NOSE }, eco: valor(p.nose, r, ctx) };
  }
  if (p.tipo === "numero") {
    const m = String(entrada).replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2").replace(",", ".").match(/-?\d+(\.\d+)?/);
    const v = m ? Number(m[0]) : NaN;
    if (!Number.isFinite(v)) return { ok: false, error: `Escribe un número${p.unidad ? ` en ${p.unidad}` : ""}, por ejemplo ${num(p.min + (p.max - p.min) / 10, 0)}.` };
    if (v < p.min || v > p.max) return { ok: false, error: `Tiene que estar entre ${num(p.min, p.min % 1 ? 1 : 0)} y ${num(p.max, 0)} ${p.unidad}.` };
    return { ok: true, respuestas: { ...r, [p.id]: v }, eco: `${num(v, v % 1 ? 1 : 0)} ${p.unidad}` };
  }
  const ops = p.opciones(ctx);
  const o = ops.find(x => x.valor === entrada) || ops.find(x => sinAcentos(x.valor) === txt) || ops.find(x => sinAcentos(x.etiqueta) === txt)
    || (txt.length >= 3 ? ops.find(x => sinAcentos(x.etiqueta).includes(txt) || txt.includes(sinAcentos(x.etiqueta).split(" ")[0])) : null);
  if (!o) return { ok: false, error: `No te he entendido. Puedes elegir: ${ops.map(x => x.etiqueta).join(", ")}.` };
  return { ok: true, respuestas: { ...r, [p.id]: o.valor }, eco: o.etiqueta };
}

/** Quita la última respuesta (para «Atrás»). orden: ids en el orden en que se contestaron. */
export function deshacer(r, orden) {
  if (!orden.length) return { respuestas: r, orden };
  const ult = orden[orden.length - 1], nuevo = { ...r };
  delete nuevo[ult];
  return { respuestas: nuevo, orden: orden.slice(0, -1) };
}

/** Respuestas → campos de la herramienta, pasos a calcular y notas para el usuario. */
export function configuracion(r, ctx) {
  const sistema = sistemaFinal(r, ctx), campos = {}, notas = [];
  if (r.sistema === NOSE) { const rec = recomendarSistema(r, ctx); notas.push(`Te propongo ${({ aspersion: "aspersión", goteo: "goteo", pivot: "pivot" })[sistema]}: ${rec.porque}.`); }
  campos["rg-tipo"] = sistema;                                  // primero el tipo: al cambiarlo se ponen sus valores por defecto
  campos["bl-cultivo"] = r.cultivo;
  campos["rg-suelo"] = r.suelo && r.suelo !== NOSE ? r.suelo : "franco";
  if (sistema !== "pivot") {
    if (r.caudal != null) campos["rg-qdisp"] = r.caudal === NOSE ? valor(PREGUNTAS.find(p => p.id === "caudal").porDefecto, r, ctx) : r.caudal;
    if (r.material) campos["rg-red-mat"] = r.material;
  }
  if (typeof r.presion === "number") campos["rg-presion"] = r.presion;
  campos["bl-horas"] = typeof r.horas === "number" ? r.horas : 20;
  // estrategia: con prioridad agua, riego deficitario controlado en los cultivos que lo admiten (fases con f < 1)
  campos["bl-estrategia"] = r.prioridad === "agua" && ctx.deficitario && ctx.deficitario.includes(r.cultivo) ? "deficitario" : "rellenar";
  if (campos["bl-estrategia"] === "deficitario") notas.push("Como quieres ahorrar agua, el balance usa riego deficitario controlado: se deja secar algo en las fases menos sensibles.");
  const bombea = r.origen !== "comunidad";
  if (bombea) {
    campos["ca-origen"] = r.origen === "pozo" ? "pozo" : "superficie";
    const prof = r.origen === "pozo" ? (typeof r.profundidad === "number" ? r.profundidad : 30) : 3;
    campos["bm-hasp"] = Math.round(prof + 5);                     // nivel del agua + pérdidas hasta la toma (≈ 5 m)
    campos["bm-motor"] = r.energia === "gasoleo" ? "gasoleo" : "electrico";
    if (r.origen === "pozo" && r.profundidad === NOSE) notas.push("He supuesto el agua a 30 m en el pozo; si lo sabes, cámbialo en «Bombeo».");
  } else notas.push("Con hidrante de comunidad no hace falta bomba: no calculo el bombeo.");
  if (r.caudal === NOSE && sistema !== "pivot") notas.push(`He supuesto ${num(campos["rg-qdisp"], 0)} m³/h en la toma (≈ 1 l/s por hectárea).`);
  if (r.presion === NOSE) notas.push(r.origen === "comunidad" ? "Sin saber la presión del hidrante uso la normal del sistema: pregúntala en la comunidad." : "Uso la presión normal para tu sistema.");
  const pasos = ["riego", "balance", ...(bombea ? ["bombeo"] : []), "economia"];
  return { sistema, campos, pasos, notas, bombea };
}

/** Resumen de lo contestado, para confirmar antes de calcular. */
export function resumen(r, ctx) {
  const lineas = [];
  for (const p of PREGUNTAS) {
    if (!(p.id in r) || (p.aplica && !p.aplica(r, ctx))) continue;
    let t;
    if (r[p.id] === NOSE) t = valor(p.nose, r, ctx);
    else if (p.tipo === "numero") t = `${num(r[p.id], r[p.id] % 1 ? 1 : 0)} ${p.unidad}`;
    else t = (p.opciones(ctx).find(o => o.valor === r[p.id]) || {}).etiqueta || r[p.id];
    lineas.push(`${valor(p.texto, r, ctx).replace(/^¿|\?$/g, "")}: ${t}`);
  }
  return lineas;
}

/**
 * Explica los resultados y recomienda. d: { sistema, m (métricas del riego), t (totales del balance), ha, cultivo (nombre),
 * bombeo { motor, electrico, diesel, Pn, kWmotor } | null, eco { porHa, inversionHa } | null }.
 */
export function conclusiones(r, d) {
  const msj = [], rec = [], m = d.m || {}, t = d.t;
  // instalación
  if (d.sistema === "aspersion") {
    msj.push(`Riego: ${miles(m.n)} aspersores en ${m.turnos || 1} sector${m.turnos > 1 ? "es" : ""}; uniformidad CU ${num(m.cu, 0)} % (${m.cu >= 84 ? "buena" : m.cu >= 75 ? "aceptable" : "baja"}).`);
    if (m.cu < 84) rec.push("La uniformidad es mejorable: acerca los aspersores, riega de noche (menos viento) o revisa la presión.");
  } else if (d.sistema === "goteo") {
    msj.push(`Riego: ${miles(m.goteros)} emisores en ${m.turnos || 1} sector${m.turnos > 1 ? "es" : ""}; uniformidad de emisión ${num(m.ue, 0)} % (${m.ue >= 90 ? "excelente" : m.ue >= 80 ? "buena" : "baja"}).`);
    if (m.ue < 90) rec.push("Para pasar del 90 % de uniformidad: reguladores en cada lateral, laterales más cortos o goteros autocompensantes.");
  } else {
    msj.push(`Riego: pivot de ${miles(d.L || 0)} m que riega ${num(m.dentro, 1)} ha; ${num(m.dosisVuelta, 1)} mm por vuelta, uniformidad CU ${num(m.cu, 0)} %.`);
    if (m.escorrentia > 0.05) rec.push("En parte del círculo escurre el agua: sube la velocidad del pivot (menos agua por vuelta) o usa emisores de más alcance.");
  }
  if (m.fueraRango > 0.1) rec.push(`El ${num(m.fueraRango * 100, 0)} % de los emisores trabaja fuera de su presión: ajusta la presión de la toma o pon reguladores.`);
  // campaña
  if (t) {
    msj.push(`Campaña de ${d.cultivo}: unos ${miles(t.riegoNeto)} mm de riego neto (${miles(t.volumen)} m³ en total, ${miles(t.volumen / Math.max(d.ha, 0.01))} m³/ha), en ${t.riegos} riegos.`);
    const merma = t.mermaFases ?? t.mermaRendimiento ?? 0;
    if (merma > 0.05) rec.push(`Se perdería ≈ ${num(merma * 100, 0)} % de cosecha por falta de agua: ${r.prioridad === "agua" ? "es el precio de ahorrar agua; si quieres menos merma, riega en las fases sensibles" : "necesitas más caudal o más horas de riego en la punta"}.`);
    else msj.push("Con estas horas y este caudal se cubre la necesidad del cultivo sin pérdidas apreciables de cosecha.");
  }
  // energía
  const b = d.bombeo;
  if (b) {
    const elegido = b.motor === "gasoleo" ? b.diesel.total : b.electrico, otro = b.motor === "gasoleo" ? b.electrico : b.diesel.total;
    msj.push(`Bombear la campaña costaría ≈ ${miles(elegido)} € con ${b.motor === "gasoleo" ? `motor de gasóleo (${miles(b.diesel.litros)} l)` : "electricidad"}.`);
    if (otro < elegido * 0.9) rec.push(`Con ${b.motor === "gasoleo" ? "electricidad de la red" : "motor de gasóleo"} serían ≈ ${miles(otro)} €: ${miles(elegido - otro)} € menos al año.`);
    if (b.motor !== "gasoleo" && r.prioridad !== "inversion") rec.push("Mira la fotovoltaica en «Bombeo»: si riegas de día, abarata mucho la energía.");
  }
  if (d.eco) msj.push(`Coste total del riego ≈ ${miles(d.eco.porHa)} €/ha al año (inversión de ≈ ${miles(d.eco.inversionHa)} €/ha).`);
  // según la prioridad
  if (r.prioridad === "agua" && d.sistema === "aspersion") rec.push("Si lo importante es el agua, compara con goteo: pierde menos por evaporación y viento.");
  if (r.prioridad === "trabajo" && d.sistema === "aspersion") rec.push("Para trabajar menos: cobertura enterrada con programador, o un pivot si la parcela lo permite.");
  if (r.prioridad === "inversion" && d.sistema === "goteo" && !LENOSOS.includes(r.cultivo)) rec.push("Para gastar poco en la instalación, el goteo en cultivos extensivos es caro: compara con aspersión.");
  if (r.estado === "existente") rec.push("Como ya tienes la instalación, haz un ensayo en «Evaluación en campo» (pluviómetros o goteros): el simulador se ajusta a lo que midas.");
  return { mensajes: msj, recomendaciones: rec.slice(0, 4) };
}
