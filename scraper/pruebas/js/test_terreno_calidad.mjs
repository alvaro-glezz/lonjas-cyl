// Pruebas de calidad del agua, filtrado y fertirrigación (panel/terreno/calidad.js). Uso: node scraper/pruebas/js/test_terreno_calidad.mjs
import assert from "assert";
import * as C from "../../../panel/terreno/calidad.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Salinidad del suelo con la fracción de lavado (FAO-29): con FL 15–20 % la CEe ≈ 1,5·CEa */
cerca(C.ceeMedia(1, 0.15), 1.59, 0.01, "FL 15 %");
assert.ok(C.ceeMedia(1, 0.2) > 1.3 && C.ceeMedia(1, 0.2) < 1.5, "FL 20 %: ≈ 1,3–1,5");
cerca(C.ceeMedia(2, 1), 1, 1e-12, "sin concentrar: CEe = CEa/2");
for (let fl = 0.05; fl < 1; fl += 0.05) assert.ok(C.ceeMedia(1, fl) > C.ceeMedia(1, fl + 0.05), "más lavado, menos sal");
// la FL calculada devuelve exactamente el objetivo
{ const fl = C.fraccionLavado(1.2, 1.7); cerca(C.ceeMedia(1.2, fl), 1.7, 0.001, "FL para el umbral del maíz"); }
assert.strictEqual(C.fraccionLavado(5, 1.7), Infinity, "agua demasiado salina");
assert.strictEqual(C.salinidad(9, "maiz", { riego: "goteo" }).fl, Infinity, "goteo: tampoco se puede");

/* Maas-Hoffman: maíz 1,7 / 12 */
const maiz = C.TOLERANCIA.maiz;
assert.strictEqual(C.rendimientoSalino(maiz, 1.5), 100);
cerca(C.rendimientoSalino(maiz, 2.7), 88, 1e-9, "1 dS/m sobre el umbral: −12 %");
assert.strictEqual(C.rendimientoSalino(maiz, 20), 0);
cerca(C.ceeParaRendimiento(maiz, 0), 1.7 + 100 / 12, 1e-12, "CEe para rendimiento 0");
// FAO-29 tabla 4: maíz al 90 % con CEe 2,5 y al 50 % con 5,9 (redondeos de la tabla)
cerca(C.ceeParaRendimiento(maiz, 90), 2.5, 0.05, "maíz 90 %"); cerca(C.ceeParaRendimiento(maiz, 50), 5.9, 0.1, "maíz 50 %");
// goteo de alta frecuencia: RL = CEa / (2·CEe máx)
cerca(C.lavadoGoteo(1.2, maiz), 1.2 / (2 * (1.7 + 100 / 12)), 1e-12, "RL goteo");
{ const s = C.salinidad(1.2, "maiz", { flNatural: 0.1 }); assert.ok(s.fl > 0.1 && s.factorBruto > 1 && s.rendimientoNatural < 100); }
{ const s = C.salinidad(0.3, "remolacha"); assert.ok(s.fl <= 0.02 && s.rendimientoNatural === 100, "remolacha con agua buena"); }
assert.ok(Object.keys(C.TOLERANCIA).length >= 8);

/* Infiltración (tabla 1 de FAO-29) */
assert.strictEqual(C.riesgoInfiltracion(2, 1), 0); assert.strictEqual(C.riesgoInfiltracion(2, 0.5), 1); assert.strictEqual(C.riesgoInfiltracion(2, 0.1), 2);
assert.strictEqual(C.riesgoInfiltracion(15, 3), 0); assert.strictEqual(C.riesgoInfiltracion(15, 2), 1); assert.strictEqual(C.riesgoInfiltracion(15, 1), 2);
assert.strictEqual(C.riesgoInfiltracion(30, 4), 1);

/* Análisis completo: RAS, grados y obturación solo en goteo */
{
  const agua = { cea: 1.5, ph: 7.9, na: 6, ca: 3, mg: 2, cl: 5, hco3: 4, b: 0.5, no3n: 15, ss: 40, fe: 0.3, mn: 0.05, temp: 20 };
  const g = C.analizarAgua(agua, { riego: "goteo" });
  cerca(g.ras, 6 / Math.sqrt(2.5), 1e-12, "RAS");
  const tema = (r, t) => r.riesgos.find(x => x.tema === t);
  assert.strictEqual(tema(g, "Salinidad").nivel, 1); assert.strictEqual(tema(g, "Boro").nivel, 0); assert.strictEqual(tema(g, "Hierro").nivel, 1);
  assert.ok(tema(g, "Carbonato cálcico (Langelier)"));
  const a = C.analizarAgua(agua, { riego: "aspersion" });
  assert.ok(!tema(a, "Hierro") && tema(a, "Sodio en la hoja (aspersión)").nivel === 1, "aspersión: hoja sí, obturación no");
  assert.strictEqual(C.analizarAgua({ cea: 4 }).peor, 2, "CEa > 3: severo");
}

/* Langelier: agua dura y alcalina precipita; blanda y ácida no */
assert.ok(C.indiceLangelier(8, 4, 5, 700) > 0.3);
assert.ok(C.indiceLangelier(6.8, 1, 1, 200) < -1);

/* Filtrado */
assert.deepStrictEqual([C.mallaPara(0.9).mesh, C.mallaPara(0.9).micras], [140, 105], "gotero 0,9 mm → 120–140 mesh");
assert.strictEqual(C.mallaPara(1.4).mesh, 80, "paso 1,4 mm → 200 µm, 80 mesh");
{
  const f = C.filtrado({ Q: 120, origen: "superficie", algas: true, goteo: true });
  assert.ok(f.arena.n >= 2 && f.arena.velocidadReal <= 40 + 1e-9, "arena a ≤ 40 m³/h·m² con algas");
  const p = C.filtrado({ Q: 120, origen: "pozo", goteo: true });
  assert.strictEqual(p.arena, null, "pozo limpio: sin arena");
  assert.ok(C.filtrado({ Q: 50, origen: "pozo", arena: true, goteo: true }).equipos[0].tipo === "Hidrociclón");
}

/* Ácido: 1 meq/l en 1000 m³ = 1000 eq; nítrico 59 % ≈ 12,8 meq/ml → ≈ 78 l */
cerca(C.ACIDOS.nitrico.meqMl, 12.83, 0.01, "nítrico");
cerca(C.acidoPara(1.5).litrosPor1000m3, 1e6 / C.ACIDOS.nitrico.meqMl / 1000, 1e-9, "1 meq/l");
assert.strictEqual(C.acidoPara(0.3).meqL, 0);

/* Fertirrigación: los kilos dan las UF pedidas y el reparto suma el total */
{
  const uf = { n: 250, p: 100, k: 200 };
  const r = C.planFertirriego({ uf, aguaFases: [300, 1500, 2500, 1200], etcFases: [40, 150, 250, 120] });
  const sum = k => r.fases.reduce((s, f) => s + f[k], 0);
  cerca(sum("n"), 250, 1e-6, "N"); cerca(sum("p"), 100, 1e-6, "P2O5"); cerca(sum("k"), 200, 1e-6, "K2O");
  cerca(r.kilos.map, 100 / 0.61, 1e-9, "MAP"); cerca(r.kilos.nk, 200 / 0.46, 1e-9, "nitrato potásico");
  assert.ok(r.fases[0].p / r.fases[0].agua > r.fases[3].p / r.fases[3].agua, "el fósforo se adelanta");
  const conAgua = C.planFertirriego({ uf, aguaFases: [300, 1500, 2500, 1200], aportes: { n: 50 } });
  cerca(conAgua.fases.reduce((s, f) => s + f.n, 0), 200, 1e-6, "descuenta el N del agua");
  assert.ok(C.planFertirriego({ uf, aguaFases: [10, 20, 20, 10] }).avisos.some(a => a.includes("g/l")), "concentración excesiva");
  const sinInicial = C.planFertirriego({ uf, aguaFases: [0, 1500, 2500, 1200], etcFases: [40, 150, 250, 120] });
  assert.strictEqual(sinInicial.fases[0].total, 0, "sin riego no se abona en esa fase");
  cerca(sinInicial.fases.reduce((s, f) => s + f.k, 0), 200, 1e-6, "y el total se mantiene");
}
{ const u = C.ufPorCosecha("maiz", 10); assert.deepStrictEqual([u.n, u.p, u.k], [250, 75, 55]); assert.strictEqual(C.ufPorCosecha("alfalfa").n, 0); }

/* El goteo de alta frecuencia necesita menos lavado que el riego por superficie o aspersión (FAO-29, ec. 7) */
for (const cul of ["maiz", "vina", "cebolla"]) {
  const g = C.salinidad(1.2, cul, { riego: "goteo" }), a = C.salinidad(1.2, cul, { riego: "aspersion" });
  assert.ok(g.fl < a.fl, `${cul}: goteo ${g.fl} < aspersión ${a.fl}`);
  cerca(g.fl, C.lavadoGoteo(1.2, C.TOLERANCIA[cul]), 1e-12, "ecuación 7");
}

console.log("calidad del agua y fertirrigación: OK");
