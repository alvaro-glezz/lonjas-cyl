// Pruebas del diseño agronómico (panel/terreno/diseno.js) y de las ampliaciones del balance (Kc dual, Ky por fases,
// riego deficitario). Uso: node scraper/pruebas/js/test_terreno_diseno.mjs
import assert from "assert";
import * as D from "../../../panel/terreno/diseno.js";
import * as B from "../../../panel/terreno/balance.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);
const clima = B.climaVariable(20, new Date(Date.UTC(2026, 10, 30)));

/* Utilidades */
cerca(D.percentil([1, 2, 3, 4, 5], 0.8), 4.2, 1e-12, "percentil 80");
assert.strictEqual(D.percentil([7], 0.8), 7); assert.ok(Number.isNaN(D.percentil([], 0.5)));
// coeficiente de localización (Pizarro): A = 0,5 → fórmulas 0,67 / 0,6 / 0,75 / 0,575 → media de las centrales (0,6 + 0,67)/2
cerca(D.coefLocalizacion(0.5), (0.6 + 0.67) / 2, 1e-12, "Kr A=0,5");
assert.strictEqual(D.coefLocalizacion(1), 1); assert.ok(D.coefLocalizacion(0.2) < D.coefLocalizacion(0.6));
for (let A = 0; A <= 1; A += 0.05) { const k = D.coefLocalizacion(A); assert.ok(k > 0 && k <= 1); }
cerca(D.diametroBulbo("franco", 4), 1.1, 1e-12, "bulbo 4 l/h franco"); cerca(D.diametroBulbo("franco", 16), 2.2, 1e-12, "bulbo ∝ √q");
assert.ok(D.diametroBulbo("arenoso", 4) < D.diametroBulbo("arcilloso", 4), "en arena el bulbo es más estrecho");

/* Puntas por año: una serie con un pico conocido */
const plano = { fechas: [], et0: [], lluvia: [] };
for (let t = B.deFecha("2020-01-01"); t <= B.deFecha("2024-12-31"); t += 864e5) {
  const f = new Date(t).toISOString().slice(0, 10);
  plano.fechas.push(f); plano.et0.push(f.slice(5) >= "07-10" && f.slice(5) <= "07-16" ? 9 : 5); plano.lluvia.push(0);
}
const pp = D.puntasPorAño(plano, B.CULTIVOS.maiz, B.SUELOS_AGUA.franco, 7);
assert.strictEqual(pp.length, 5);
for (const x of pp) { cerca(x.punta, 9 * 1.2, 1e-9, `punta ${x.año}`); assert.strictEqual(x.fecha.slice(5), "07-16"); }

/* Diseño: coherencia interna en los tres sistemas */
const casos = [
  ["aspersion", "maiz", { ea: 0.8 }],
  ["pivot", "maiz", { ea: 0.85 }],
  ["goteo", "cebolla", { ea: 0.92, goteo: { q: 2.2, sepLineas: 1.5, sepGoteros: 0.5 } }],
  ["goteo", "vina", { ea: 0.92, goteo: { q: 4, marco: { filas: 2.8, plantas: 1.2 }, sombra: 0.4 } }],
];
for (const [tipo, cult, extra] of casos) {
  const r = D.disenar({ cultivo: B.CULTIVOS[cult], suelo: "franco", tipo, clima, horas: 20, ...extra });
  const txt = `${tipo}/${cult}`;
  assert.strictEqual(r.años, 20, txt);
  cerca(r.netaPunta, D.percentil(r.puntas.map(x => x.punta), 0.8), 1e-9, `${txt} percentil 80`);
  assert.ok(r.dosisNeta <= r.dosisMax + 1e-9, `${txt}: la dosis no pasa del agua fácil`);
  assert.ok(r.intervalo >= 1 && r.intervalo <= r.intervaloMax);
  cerca(r.dosisNeta, r.netaPunta * r.kr * r.intervalo, 1e-9, `${txt} dosis = punta·Kr·intervalo`);
  cerca(r.dosisBruta, r.dosisNeta / r.ea, 1e-9, `${txt} bruta`);
  cerca(r.caudalContinuo, r.brutaDia * 10000 / 86400, 1e-9, `${txt} l/s·ha`);
  cerca(r.caudalNecesario, r.caudalContinuo * 24 / 20, 1e-9, `${txt} con 20 h`);
  assert.ok(r.netaPunta > 3 && r.netaPunta < 12, `${txt}: punta ${r.netaPunta} mm/día`);
}
const g = D.disenar({ cultivo: B.CULTIVOS.vina, suelo: "franco", tipo: "goteo", clima, ea: 0.92, goteo: { q: 4, marco: { filas: 2.8, plantas: 1.2 }, sombra: 0.4 } });
assert.ok(g.kr < 0.7 && g.P >= D.P_MINIMO.lenoso, `viña: Kr ${g.kr}, P ${g.P}`);
cerca(g.goteo.litrosPlantaDia, g.brutaDia * 2.8 * 1.2, 1e-9, "litros por cepa");
cerca(g.goteo.horasDia, g.brutaDia / g.goteo.pluviometria, 1e-9, "horas de goteo");
// más lavado de sales → más agua bruta; menos horas → más caudal; probabilidad más alta → punta mayor o igual
const base = { cultivo: B.CULTIVOS.maiz, suelo: "franco", tipo: "aspersion", clima, ea: 0.8 };
const a0 = D.disenar(base), aL = D.disenar({ ...base, rl: 0.15 }), a12 = D.disenar({ ...base, horas: 12 }), a95 = D.disenar({ ...base, probabilidad: 0.95 });
cerca(aL.dosisBruta, a0.dosisBruta / 0.85, 1e-9, "lavado");
assert.ok(a12.caudalNecesario > a0.caudalNecesario && a95.netaPunta >= a0.netaPunta);
// goteros separados que no solapan → aviso
assert.ok(D.disenar({ ...base, cultivo: B.CULTIVOS.cebolla, tipo: "goteo", ea: 0.9, goteo: { q: 1.6, sepLineas: 1.5, sepGoteros: 1.2 } }).avisos.some(t => /no se solapan/.test(t)));
assert.throws(() => D.disenar({ ...base, clima: { fechas: plano.fechas.slice(0, 400), et0: plano.et0, lluvia: plano.lluvia } }), /al menos 3 campañas/);

/* Balance con Kc dual, Ky por fases y riego deficitario */
const año = B.climaTipico("2025-01-01", "2025-12-31");
const comprobar = (res, txt) => {
  for (const x of res.dias) {
    cerca(x.drAntes - x.dr, x.efectiva + x.riego - x.eta - x.dp, 1e-9, `${txt} ${x.fecha} cierre`);
    assert.ok(x.dr >= -1e-12 && x.dr <= x.adt + 1e-9 && x.eta >= -1e-12 && x.eta <= x.etc + 1e-9, `${txt} ${x.fecha}`);
  }
  cerca(res.totales.cierre, 0, 1e-6, `${txt} cierre total`);
};
const bb = { cultivo: B.CULTIVOS.maiz, suelo: B.SUELOS_AGUA.franco, siembra: "2025-04-25", clima: año };
const unico = B.simularBalance({ ...bb, riego: { estrategia: "rellenar", ea: 0.8 } });
const dual = B.simularBalance({ ...bb, metodo: "dual", riego: { estrategia: "rellenar", ea: 0.8 } });
const dualGoteo = B.simularBalance({ ...bb, metodo: "dual", fw: 0.3, localizado: true, riego: { estrategia: "rellenar", ea: 0.9 } });
comprobar(dual, "dual"); comprobar(dualGoteo, "dual goteo");
assert.ok(Math.abs(dual.totales.etc / unico.totales.etc - 1) < 0.15, `dual ≈ único en la campaña: ${dual.totales.etc} / ${unico.totales.etc}`);
assert.ok(dualGoteo.totales.evaporacion < dual.totales.evaporacion, "en goteo se evapora menos suelo");
assert.ok(dual.dias.every(x => x.kr >= 0 && x.kr <= 1 && x.ke >= 0 && x.kcb >= 0));
// pleno: la evaporación cae casi a cero con el cultivo cubriendo el suelo
const julio = dual.dias.filter(x => x.fecha.startsWith("2025-07"));
assert.ok(julio.every(x => x.ke < 0.15), "con el maíz cerrado apenas hay evaporación");
assert.ok(B.coberturaDe(0.15, 2) === 0 && B.coberturaDe(1.2, 2) > 0.98);
// Ky por fases: sin estrés no hay merma; estrés solo en floración pesa más que en la fase inicial
assert.ok(unico.totales.mermaFases < 0.01);
const etc = [100, 100, 100, 100];
assert.ok(1 - B.rendimientoFases(B.CULTIVOS.maiz.kyFases, [100, 100, 70, 100], etc) > 1 - B.rendimientoFases(B.CULTIVOS.maiz.kyFases, [70, 100, 100, 100], etc));
cerca(B.rendimientoFases([1, 1, 1, 1], [50, 100, 100, 100], etc), 0.5, 1e-12, "Ky 1, mitad de agua en una fase");
assert.strictEqual(B.faseDia(B.CULTIVOS.maiz, 0), 0); assert.strictEqual(B.faseDia(B.CULTIVOS.maiz, 30), 1); assert.strictEqual(B.faseDia(B.CULTIVOS.maiz, 70), 2);
assert.strictEqual(B.faseDia(B.CULTIVOS.maiz, 149), 3); assert.strictEqual(B.faseDia(B.CULTIVOS.maiz, 150), -1);
// deficitario en viña: menos agua y estrés buscado, pero el balance sigue cerrando
const vb = { cultivo: B.CULTIVOS.vina, suelo: B.SUELOS_AGUA.franco, siembra: "2025-04-10", clima: año, metodo: "dual", fw: 0.3, localizado: true };
const vPleno = B.simularBalance({ ...vb, riego: { estrategia: "rellenar", ea: 0.92 } });
const vRdc = B.simularBalance({ ...vb, riego: { estrategia: "deficitario", ea: 0.92 } });
comprobar(vRdc, "rdc");
assert.ok(vRdc.totales.riegoNeto < 0.85 * vPleno.totales.riegoNeto && vRdc.totales.diasEstres > vPleno.totales.diasEstres,
  `RDC ${vRdc.totales.riegoNeto} vs ${vPleno.totales.riegoNeto}`);
assert.ok(vRdc.totales.mermaFases < 0.35, "estrés moderado");

console.log("diseño: todo bien");
// goteo en viña: la evaporación del suelo es una parte pequeña del consumo
assert.ok(vPleno.totales.evaporacion < 0.3 * vPleno.totales.eta, `evaporación viña ${vPleno.totales.evaporacion} de ${vPleno.totales.eta}`);
console.log("diseño (goteo): todo bien");
