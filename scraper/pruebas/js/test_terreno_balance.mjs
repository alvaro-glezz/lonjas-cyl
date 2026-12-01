// Pruebas del balance hídrico FAO-56 (panel/terreno/balance.js). Uso: node scraper/pruebas/js/test_terreno_balance.mjs
import assert from "assert";
import * as B from "../../../panel/terreno/balance.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Curva de Kc y raíces */
const maiz = B.CULTIVOS.maiz;
assert.strictEqual(B.duracion(maiz), 150);
assert.strictEqual(B.kcDia(maiz, 0), 0.3); assert.strictEqual(B.kcDia(maiz, 29), 0.3);
cerca(B.kcDia(maiz, 69), 1.2, 1e-12, "fin del desarrollo"); assert.strictEqual(B.kcDia(maiz, 100), 1.2);
cerca(B.kcDia(maiz, 149), 0.35, 1e-12, "último día"); assert.strictEqual(B.kcDia(maiz, 150), null); assert.strictEqual(B.kcDia(maiz, -1), null);
for (let d = 1; d < 150; d++) assert.ok(Math.abs(B.kcDia(maiz, d) - B.kcDia(maiz, d - 1)) < 0.03, "Kc sin saltos");
assert.strictEqual(B.zrDia(maiz, 0), 0.2); assert.strictEqual(B.zrDia(maiz, 70), 1.0); assert.strictEqual(B.zrDia(B.CULTIVOS.alfalfa, 0), 1.2);
assert.strictEqual(B.pAjustado(0.55, 5), 0.55); cerca(B.pAjustado(0.55, 8), 0.43, 1e-12, "p con ETc alta"); assert.strictEqual(B.pAjustado(0.3, 20), 0.1);
// ejemplo FAO-56: ADT de un franco con Zr 1 m ≈ 150 mm
cerca(1000 * (B.SUELOS_AGUA.franco.cc - B.SUELOS_AGUA.franco.pm), 150, 1e-9, "ADT franco");

/* Lluvia: suma siempre P; poca lluvia se evapora; más arcilla, más escorrentía */
for (const P of [0, 0.5, 3, 12, 40, 90]) for (const k of Object.keys(B.SUELOS_AGUA)) {
  const l = B.lluviaEfectiva(P, 5, B.SUELOS_AGUA[k].cn);
  cerca(l.efectiva + l.escorrentia + l.evaporada, P, 1e-9, "lluvia conservada");
  assert.ok(l.efectiva >= 0 && l.escorrentia >= 0);
}
assert.strictEqual(B.lluviaEfectiva(0.8, 5, 78).evaporada, 0.8);
assert.ok(B.escorrentiaCN(50, 89) > B.escorrentiaCN(50, 67) && B.escorrentiaCN(5, 78) === 0);
cerca(B.escorrentiaCN(100, 78), 46.7, 0.1, "CN 78 con 100 mm: S = 71,6 mm, Ia = 14,3 mm");

/* Fechas y clima de reserva */
assert.strictEqual(B.sumarDias("2025-02-27", 2), "2025-03-01"); assert.strictEqual(B.sumarDias("2024-02-27", 2), "2024-02-29");
const tip = B.climaTipico("2025-01-01", "2025-12-31");
assert.strictEqual(tip.fechas.length, 365);
const mes = m => tip.lluvia.filter((_, i) => tip.fechas[i].slice(5, 7) === m).reduce((a, b) => a + b, 0);
cerca(mes("07"), 12, 0.3, "lluvia de julio"); cerca(mes("10"), 50, 0.3, "lluvia de octubre");
const et0Año = tip.et0.reduce((a, b) => a + b, 0);
assert.ok(et0Año > 1100 && et0Año < 1300, `ET0 anual ${et0Año}`);
for (let i = 1; i < 365; i++) assert.ok(Math.abs(tip.et0[i] - tip.et0[i - 1]) < 0.15, "ET0 típica sin escalones");
const hueco = B.rellenarClima({ fechas: ["2025-07-01", "2025-07-02"], et0: [6, null], lluvia: [null, 0] });
assert.strictEqual(hueco.rellenos, 2); assert.ok(hueco.et0[1] > 5);

/* Balance: cierra al milímetro cada día y no se sale de [0, ADT] */
const clima = B.climaTipico("2025-01-01", "2025-12-31");
const comprobar = (res, txt) => {
  for (const x of res.dias) {
    cerca(x.drAntes - x.dr, x.efectiva + x.riego - x.eta - x.dp, 1e-9, `${txt} ${x.fecha} cierre`);
    assert.ok(x.dr >= -1e-12 && x.dr <= x.adt + 1e-9, `${txt} ${x.fecha} fuera de [0, ADT]`);
    assert.ok(x.eta >= -1e-12 && x.eta <= x.etc + 1e-12 && x.ks >= 0 && x.ks <= 1 && x.dp >= 0);
  }
  cerca(res.totales.cierre, 0, 1e-6, `${txt} cierre total`);
  for (let i = 1; i < res.dias.length; i++) assert.strictEqual(res.dias[i].drAntes, res.dias[i - 1].dr, "continuidad");
};
const base = { cultivo: maiz, suelo: B.SUELOS_AGUA.franco, siembra: "2025-04-25", clima };
const secano = B.simularBalance({ ...base, riego: { estrategia: "secano" } });
comprobar(secano, "secano");
assert.strictEqual(secano.dias.length, 150); assert.strictEqual(secano.hasta, "2025-09-21");
assert.strictEqual(secano.totales.riegoNeto, 0);
assert.ok(secano.totales.eta < 0.75 * secano.totales.etc && secano.totales.mermaRendimiento > 0.3, `maíz de secano en la meseta: merma ${secano.totales.mermaRendimiento}`);
const auto = B.simularBalance({ ...base, riego: { estrategia: "rellenar", ea: 0.8 } });
comprobar(auto, "rellenar");
assert.ok(auto.totales.diasEstres <= 2 && auto.totales.mermaRendimiento < 0.01, `con riego sin estrés: ${auto.totales.diasEstres} días`);
assert.ok(auto.totales.riegoNeto > 400 && auto.totales.riegoNeto < 750, `maíz: ${auto.totales.riegoNeto} mm netos`);
cerca(auto.totales.riegoBruto, auto.totales.riegoNeto / 0.8, 1e-6, "bruto = neto / Ea");
cerca(auto.totales.volumen, auto.totales.riegoBruto * 10, 1e-6, "m³/ha");
assert.ok(auto.dias.slice(-15).every(x => x.riego === 0), "no se riega los últimos 15 días");
// dosis fija y capacidad limitada: la dosis se reparte en varios días y nunca se pasa de la capacidad
const fija = B.simularBalance({ ...base, riego: { estrategia: "fija", dosisNeta: 30, ea: 0.85, capacidadDia: 12, tasaNeta: 1 } });
comprobar(fija, "fija");
assert.ok(fija.dias.every(x => x.riego <= 12 + 1e-9) && fija.totales.riegos > 5 && fija.totales.diasRiego >= 3 * fija.totales.riegos - 1, "30 mm a 12 mm/día = 3 días por riego");
cerca(fija.totales.horas, fija.totales.riegoNeto, 1e-9, "horas = neto / tasa");
const corta = B.simularBalance({ ...base, riego: { estrategia: "rellenar", ea: 0.8, capacidadDia: 3 } });
comprobar(corta, "capacidad corta");
assert.ok(corta.totales.diasEstres > auto.totales.diasEstres, "con poca capacidad aparece estrés en pleno verano");
// suelo arenoso: menos reserva → más riegos y más pequeños; empezar seco → estrés temprano
const arena = B.simularBalance({ ...base, suelo: B.SUELOS_AGUA.arenoso, riego: { estrategia: "rellenar", ea: 0.8 } });
comprobar(arena, "arena");
assert.ok(arena.totales.riegos > auto.totales.riegos);
const seco = B.simularBalance({ ...base, inicial: 1, riego: { estrategia: "secano" } });
comprobar(seco, "inicio seco");
assert.ok(seco.dias[0].ks === 0 && seco.totales.eta < secano.totales.eta);
// lluvia fuerte sobre suelo a capacidad → drenaje profundo
const charco = { fechas: clima.fechas, et0: clima.et0, lluvia: clima.fechas.map(f => (f === "2025-05-10" ? 80 : 0)) };
const dren = B.simularBalance({ ...base, clima: charco, riego: { estrategia: "secano" } });
comprobar(dren, "tormenta");
assert.ok(dren.dias.find(x => x.fecha === "2025-05-10").dp > 10);
// todos los cultivos cierran con riego automático
for (const [k, c] of Object.entries(B.CULTIVOS)) {
  const año = c.siembra.startsWith("11") ? 2024 : 2025;
  const cl = B.climaTipico(`${año}-01-01`, `${año + 1}-12-31`);
  comprobar(B.simularBalance({ cultivo: c, suelo: B.SUELOS_AGUA.franco_arcilloso, siembra: `${año}-${c.siembra}`, clima: cl, riego: { estrategia: "rellenar", ea: 0.9 } }), k);
}
assert.throws(() => B.simularBalance({ ...base, siembra: "2025-11-01", riego: { estrategia: "secano" } }), /Faltan datos/);

console.log("balance: todo bien");
