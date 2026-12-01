// Pruebas del clima de la campaña (bloque 3): unir archivo y previsión, recomendación semanal y varios años.
// Uso: node scraper/pruebas/js/test_terreno_clima.mjs
import assert from "assert";
import * as B from "../../../panel/terreno/balance.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Unir: el archivo manda hasta el corte; la previsión, después y en sus huecos */
const archivo = { fechas: ["2026-07-01", "2026-07-02", "2026-07-03"], et0: [6, null, 7], lluvia: [0, 1, 0] };
const prev = { fechas: ["2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05"], et0: [5.5, 9, 6.5, 6.6], lluvia: [3, 9, 0, 12] };
const u = B.unirClima(archivo, prev, "2026-07-03");
assert.deepStrictEqual(u.fechas, ["2026-07-01", "2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05"]);
assert.deepStrictEqual(u.et0, [6, 5.5, 7, 6.5, 6.6], "hueco del archivo con la previsión; 3 de julio, el archivo");
assert.deepStrictEqual(u.lluvia, [0, 1, 0, 0, 12]); assert.deepStrictEqual(u.previsto, [false, false, false, true, true]);
assert.deepStrictEqual(B.unirClima(null, prev, "2026-07-01").et0, prev.et0, "sin archivo, solo previsión");

/* Campaña cortada en una fecha: mismo balance que la completa hasta ese día */
const clima = B.climaTipico("2026-01-01", "2026-12-31");
const base = { cultivo: B.CULTIVOS.maiz, suelo: B.SUELOS_AGUA.franco, siembra: "2026-04-25", clima, riego: { estrategia: "rellenar", ea: 0.8, capacidadDia: 8, tasaNeta: 0.4 } };
const entera = B.simularBalance(base), cortada = B.simularBalance({ ...base, hasta: "2026-07-10" });
assert.strictEqual(cortada.dias.length, 77); assert.strictEqual(cortada.hasta, "2026-07-10");
cortada.dias.forEach((x, i) => { cerca(x.dr, entera.dias[i].dr, 1e-9, `día ${x.fecha}`); cerca(x.riego, entera.dias[i].riego, 1e-9, `riego ${x.fecha}`); });
cerca(cortada.totales.cierre, 0, 1e-6, "cierre");
assert.strictEqual(B.simularBalance({ ...base, hasta: "2027-01-01" }).dias.length, 150, "una fecha posterior no alarga la campaña");
assert.throws(() => B.simularBalance({ ...base, hasta: "2026-03-01" }), /anterior a la siembra/);

/* Recomendación semanal */
const rec = B.recomendacionSemana(cortada, "2026-07-03");
assert.strictEqual(rec.hoy, "2026-07-03"); assert.strictEqual(rec.dias, 7);
const dHoy = cortada.dias.find(x => x.fecha === "2026-07-03");
cerca(rec.aguaUtil, dHoy.adt - dHoy.dr, 1e-9, "agua útil hoy");
const futuros = cortada.dias.filter(x => x.fecha > "2026-07-03");
cerca(rec.riegos.reduce((a, r) => a + r.neto, 0), futuros.reduce((a, x) => a + x.riego, 0), 1e-9, "suma de riegos");
for (const r of rec.riegos) assert.ok(r.desde <= r.hasta && r.bruto >= r.neto);
// días seguidos regando = un solo riego
const seguidos = cortada.dias.filter(x => x.riego > 0 && x.fecha > "2026-07-03").map(x => x.fecha);
if (seguidos.length > 1) assert.ok(rec.riegos.length < seguidos.length);
const sinRiego = B.recomendacionSemana(B.simularBalance({ ...base, hasta: "2026-05-10", riego: { estrategia: "rellenar", ea: 0.8 } }), "2026-05-03");
assert.deepStrictEqual(sinRiego.riegos, [], "en mayo, con el suelo lleno, no se riega");

/* Varios años */
const cl = B.climaVariable(12, new Date(Date.UTC(2026, 10, 30)));
const v = B.variosAños(cl, { cultivo: B.CULTIVOS.maiz, suelo: B.SUELOS_AGUA.franco, riego: { estrategia: "rellenar", ea: 0.8 } }, "04-25");
assert.strictEqual(v.n, 12);
assert.ok(v.neto.min <= v.neto.media && v.neto.media <= v.neto.max && v.neto.p80 >= v.neto.media - 1e-9 && v.neto.p80 <= v.neto.max);
cerca(v.bruto.media, v.neto.media / 0.8, 1e-6, "bruto = neto / Ea");
const trigo = B.variosAños(cl, { cultivo: B.CULTIVOS.trigo, suelo: B.SUELOS_AGUA.franco, riego: { estrategia: "rellenar", ea: 0.8 } }, "11-01");
assert.strictEqual(trigo.n, 11, "siembra de otoño: el primer año no tiene el otoño anterior");
assert.ok(trigo.filas.every(f => f.año >= 2015));

console.log("clima: todo bien");
