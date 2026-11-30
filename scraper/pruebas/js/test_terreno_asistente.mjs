// Pruebas del asistente conversacional (panel/terreno/asistente.js). Uso: node scraper/pruebas/js/test_terreno_asistente.mjs
import assert from "assert";
import * as AS from "../../../panel/terreno/asistente.js";
import * as BL from "../../../panel/terreno/balance.js";

const ctx = (ha = 10) => ({ ha, cultivos: Object.fromEntries(Object.entries(BL.CULTIVOS).map(([k, c]) => [k, c.nombre])),
  deficitario: Object.keys(BL.CULTIVOS).filter(k => BL.CULTIVOS[k].rdc && BL.CULTIVOS[k].rdc.some(f => f < 1)) });

/** Contesta todas las preguntas con un guion { id: entrada } y devuelve respuestas y preguntas hechas. */
function conversar(guion, c = ctx()) {
  let r = {}, hechas = [], p;
  while ((p = AS.siguiente(r, c))) {
    assert.ok(p.id in guion, `falta respuesta para «${p.id}»`);
    const v = AS.presentar(p, r, c);
    assert.ok(v.texto && v.numero >= 1 && v.numero <= v.total, "pregunta presentada");
    const res = AS.responder(r, p, guion[p.id], c);
    assert.ok(res.ok, `${p.id}: ${res.error}`);
    r = res.respuestas; hechas.push(p.id);
    assert.ok(hechas.length < 30, "no se queda en bucle");
  }
  return { r, hechas };
}

/* Conversación completa con pozo y electricidad */
{
  const { r, hechas } = conversar({ cultivo: "maiz", prioridad: "cosecha", sistema: "aspersion", estado: "nueva", origen: "pozo", profundidad: "40",
    energia: "electrico", caudal: "120", presion: "4,5", material: "auto", suelo: "franco", horas: "20" });
  assert.deepStrictEqual(hechas, ["cultivo", "prioridad", "sistema", "estado", "origen", "profundidad", "energia", "caudal", "presion", "material", "suelo", "horas"]);
  const cfg = AS.configuracion(r, ctx());
  assert.strictEqual(cfg.sistema, "aspersion");
  assert.deepStrictEqual(cfg.pasos, ["riego", "balance", "bombeo", "economia"]);
  assert.strictEqual(cfg.campos["rg-qdisp"], 120); assert.strictEqual(cfg.campos["rg-presion"], 4.5);
  assert.strictEqual(cfg.campos["bm-hasp"], 45, "nivel + 5 m de pérdidas"); assert.strictEqual(cfg.campos["ca-origen"], "pozo");
  assert.strictEqual(cfg.campos["bl-estrategia"], "rellenar"); assert.strictEqual(cfg.campos["rg-red-mat"], "auto");
  assert.ok(AS.resumen(r, ctx()).length === hechas.length);
}

/* Hidrante de comunidad: no pregunta pozo ni energía ni calcula bombeo */
{
  const { hechas, r } = conversar({ cultivo: "patata", prioridad: "inversion", sistema: "aspersion", estado: "existente", origen: "comunidad", caudal: "No lo sé", presion: "nose", material: "pvc", suelo: "nose", horas: "nose" });
  assert.ok(!hechas.includes("profundidad") && !hechas.includes("energia"));
  const cfg = AS.configuracion(r, ctx());
  assert.ok(!cfg.pasos.includes("bombeo") && !cfg.bombea);
  assert.strictEqual(cfg.campos["rg-qdisp"], 35, "≈ 1 l/s·ha redondeado a 5"); assert.ok(!("rg-presion" in cfg.campos), "presión por defecto del sistema");
  assert.strictEqual(cfg.campos["rg-suelo"], "franco"); assert.strictEqual(cfg.campos["bl-horas"], 20);
  assert.ok(cfg.notas.some(n => n.includes("hidrante")));
}

/* Pivot: no pregunta caudal ni tubería */
{
  const { hechas } = conversar({ cultivo: "maiz", prioridad: "trabajo", sistema: "pivot", estado: "nueva", origen: "superficie", energia: "gasoleo", presion: "nose", suelo: "franco", horas: "24" });
  assert.ok(!hechas.includes("caudal") && !hechas.includes("material"));
}

/* Recomendación del sistema */
{
  const rec = (r, ha) => AS.recomendarSistema(r, ctx(ha)).sistema;
  assert.strictEqual(rec({ cultivo: "vina" }, 50), "goteo");
  assert.strictEqual(rec({ cultivo: "cebolla" }, 5), "goteo");
  assert.strictEqual(rec({ cultivo: "maiz", prioridad: "agua" }, 30), "goteo");
  assert.strictEqual(rec({ cultivo: "maiz", prioridad: "cosecha" }, 40), "pivot");
  assert.strictEqual(rec({ cultivo: "maiz", prioridad: "inversion" }, 40), "aspersion");
  assert.strictEqual(rec({ cultivo: "patata", prioridad: "cosecha" }, 6), "aspersion");
  const { r } = conversar({ cultivo: "maiz", prioridad: "cosecha", sistema: "No lo sé: recomiéndame", estado: "nueva", origen: "pozo", profundidad: "nose", energia: "nose", presion: "nose", suelo: "franco", horas: "20" }, ctx(40));
  const cfg = AS.configuracion(r, ctx(40));
  assert.strictEqual(cfg.sistema, "pivot"); assert.ok(cfg.notas[0].startsWith("Te propongo pivot"));
  assert.strictEqual(cfg.campos["bm-motor"], "electrico"); assert.strictEqual(cfg.campos["bm-hasp"], 35);
}

/* Interpretación de lo que se escribe */
{
  const c = ctx(), p = AS.PREGUNTAS.find(x => x.id === "cultivo"), pn = AS.PREGUNTAS.find(x => x.id === "horas"), pc = AS.PREGUNTAS.find(x => x.id === "caudal");
  assert.strictEqual(AS.responder({}, p, "Maíz grano", c).respuestas.cultivo, "maiz", "por la etiqueta, con acentos");
  assert.strictEqual(AS.responder({}, p, "remolacha", c).respuestas.cultivo, "remolacha", "por una palabra");
  assert.ok(!AS.responder({}, p, "plátanos", c).ok, "cultivo que no está");
  assert.strictEqual(AS.responder({}, pn, "unas 16 horas", c).respuestas.horas, 16);
  assert.ok(!AS.responder({}, pn, "30", c).ok, "fuera de rango"); assert.ok(!AS.responder({}, pn, "muchas", c).ok, "sin número");
  assert.strictEqual(AS.responder({}, pc, "1.200 m3/h", c).respuestas.caudal, 1200, "punto de miles");
  assert.strictEqual(AS.responder({}, AS.PREGUNTAS.find(x => x.id === "presion"), "2,5", c).respuestas.presion, 2.5, "coma decimal");
  assert.strictEqual(AS.responder({}, pn, "no sé", c).respuestas.horas, "nose");
  assert.ok(!AS.responder({}, AS.PREGUNTAS.find(x => x.id === "estado"), "no sé", c).ok, "sin «No lo sé» en esa pregunta");
}

/* Atrás */
{
  const c = ctx();
  let r = AS.responder({}, AS.siguiente({}, c), "maiz", c).respuestas, orden = ["cultivo"];
  r = AS.responder(r, AS.siguiente(r, c), "agua", c).respuestas; orden.push("prioridad");
  ({ respuestas: r, orden } = AS.deshacer(r, orden));
  assert.deepStrictEqual(r, { cultivo: "maiz" }); assert.strictEqual(AS.siguiente(r, c).id, "prioridad");
  assert.deepStrictEqual(AS.deshacer({}, []).orden, []);
}

/* Prioridad agua: riego deficitario solo en cultivos que lo admiten */
{
  const c = ctx();
  const base = { prioridad: "agua", sistema: "goteo", origen: "comunidad", suelo: "franco", horas: 20 };
  const def = c.deficitario[0];
  if (def) assert.strictEqual(AS.configuracion({ ...base, cultivo: def }, c).campos["bl-estrategia"], "deficitario");
  const no = Object.keys(c.cultivos).find(k => !c.deficitario.includes(k));
  if (no) assert.strictEqual(AS.configuracion({ ...base, cultivo: no }, c).campos["bl-estrategia"], "rellenar");
}

/* Conclusiones: mensajes y recomendaciones según resultados y prioridad */
{
  const r = { cultivo: "maiz", prioridad: "agua", estado: "existente" };
  const d = { sistema: "aspersion", m: { n: 313, turnos: 5, cu: 78, fueraRango: 0.3 }, t: { riegoNeto: 520, volumen: 54000, riegos: 30, mermaFases: 0.08 }, ha: 10, cultivo: "Maíz",
    bombeo: { motor: "gasoleo", electrico: 2300, diesel: { total: 5600, litros: 3500 } }, eco: { porHa: 900, inversionHa: 4500 } };
  const c = AS.conclusiones(r, d);
  assert.ok(c.mensajes.some(x => x.includes("313 aspersores")) && c.mensajes.some(x => x.includes("5400 m³/ha") || x.includes("5.400 m³/ha")));
  assert.ok(c.recomendaciones.length <= 4 && c.recomendaciones.length >= 3);
  assert.ok(c.recomendaciones.some(x => x.includes("electricidad")), "gasóleo más caro: propone la red");
  assert.ok(c.recomendaciones.some(x => x.includes("uniformidad")));
  const bien = AS.conclusiones({ cultivo: "maiz", prioridad: "cosecha", estado: "nueva" }, { ...d, m: { n: 300, turnos: 5, cu: 90, fueraRango: 0 }, t: { ...d.t, mermaFases: 0 }, bombeo: null });
  assert.ok(bien.mensajes.some(x => x.includes("sin pérdidas")));
  assert.ok(!bien.recomendaciones.some(x => x.includes("uniformidad")));
  for (const x of [...c.mensajes, ...c.recomendaciones, ...bien.mensajes]) assert.ok(!/NaN|undefined|Infinity/.test(x), x);
}

console.log("asistente: OK");
