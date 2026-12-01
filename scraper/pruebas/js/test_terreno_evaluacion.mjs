// Pruebas de evaluación en campo y calibración (panel/terreno/evaluacion.js). Uso: node scraper/pruebas/js/test_terreno_evaluacion.mjs
import assert from "assert";
import * as V from "../../../panel/terreno/evaluacion.js";
import * as B from "../../../panel/terreno/balance.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Lectura de números con coma decimal */
assert.deepStrictEqual(V.leerNumeros("1,5 2,25; 3\n4"), [1.5, 2.25, 3, 4]);
assert.deepStrictEqual(V.leerNumeros("10, 12, 14"), [10, 12, 14]);
assert.deepStrictEqual(V.leerLecturas("2025-07-01 28,5\n8/7/2025 24"), [{ fecha: "2025-07-01", theta: 28.5 }, { fecha: "2025-07-08", theta: 24 }]);
assert.throws(() => V.leerLecturas("ayer 20"), /No entiendo/);
assert.deepStrictEqual(V.leerPuntos("30 41\n45 44,5"), [{ r: 30, v: 41 }, { r: 45, v: 44.5 }]);

/* Christiansen y DU: casos de libro */
assert.strictEqual(V.christiansen([5, 5, 5, 5]), 100);
cerca(V.christiansen([4, 6, 4, 6]), 80, 1e-9, "CU 4-6");
cerca(V.du([2, 4, 6, 8]), 40, 1e-9, "DU: el cuarto más bajo / media");

/* Pluviómetros: ml → mm con la boca del pluviómetro (100 mm: 78,54 cm², 1 mm = 7,854 ml) */
{
  const e = V.pluviometrosAspersion({ lecturas: [78.54, 78.54, 78.54, 78.54], diametro: 100, horas: 2 });
  cerca(e.media, 10, 1e-3, "lámina"); cerca(e.pluviometria, 5, 1e-3, "mm/h"); assert.strictEqual(e.cu, 100);
  assert.ok(V.pluviometrosAspersion({ lecturas: [1, 10, 2, 9, 0, 8], enMm: true, diametro: 100, horas: 1 }).avisos.length >= 2, "mala uniformidad y vacíos");
  assert.throws(() => V.pluviometrosAspersion({ lecturas: [1, 2], diametro: 100 }));
}

/* Pivot: Heermann-Hein pondera por la distancia */
{
  // lámina uniforme → 100 %
  const pts = [10, 20, 30, 40, 50, 60].map(r => ({ r, v: 20 }));
  assert.strictEqual(V.pluviometrosPivot({ puntos: pts, enMm: true }).cuHH, 100);
  // el mismo error pesa más lejos del centro
  const cercaMal = [10, 20, 30, 40, 50, 60].map(r => ({ r, v: r === 10 ? 10 : 20 }));
  const lejosMal = [10, 20, 30, 40, 50, 60].map(r => ({ r, v: r === 60 ? 10 : 20 }));
  const a = V.pluviometrosPivot({ puntos: cercaMal, enMm: true }), b = V.pluviometrosPivot({ puntos: lejosMal, enMm: true });
  assert.ok(a.cuHH > b.cuHH, "el fallo en el extremo baja más el CU");
  cerca(a.cuSimple, b.cuSimple, 1e-9, "sin ponderar son iguales");
  assert.ok(b.avisos.some(x => x.includes("tercio exterior")));
  // fórmula a mano: v = [10,20] en r = [1,3]: vp = (10+60)/4 = 17,5; Σ r|v−vp| = 7,5 + 7,5 = 15; Σ v·r = 70 → 78,57 %
  const c = V.pluviometrosPivot({ puntos: [1, 3, 3, 3, 3, 3].map((r, i) => ({ r, v: i === 0 ? 10 : 20 })), enMm: true });
  const vp = (10 * 1 + 20 * 15) / 16, num = 1 * Math.abs(10 - vp) + 15 * Math.abs(20 - vp), den = 10 + 20 * 15;
  cerca(c.cuHH, 100 * (1 - num / den), 1e-9, "Heermann-Hein a mano");
}

/* Goteo: UE de campo y diagnóstico */
{
  const v = [110, 108, 105, 101, 112, 107, 104, 99, 109, 106, 102, 97, 108, 104, 100, 95];
  const e = V.ensayoGoteo({ volumenes: v, minutos: 3, qn: 2.2 });
  const q = v.map(x => x / 1000 * 20);
  cerca(e.qmedio, q.reduce((s, x) => s + x, 0) / 16, 1e-9, "caudal medio");
  const q25 = [...q].sort((a, b) => a - b).slice(0, 4).reduce((s, x) => s + x, 0) / 4;
  cerca(e.ue, 100 * q25 / e.qmedio, 1e-9, "UE = q25/qmedio");
  assert.strictEqual(e.clasificacion, "excelente"); assert.strictEqual(e.diagnostico, "bien");
  const obt = V.ensayoGoteo({ volumenes: v.map(x => x * 0.7), minutos: 3, qn: 2.2, presiones: [1.2, 1.1, 1.0, 0.9], hmin: 0.5 });
  assert.strictEqual(obt.diagnostico, "obturacion");
  const pre = V.ensayoGoteo({ volumenes: v.map(x => x * 0.7), minutos: 3, qn: 2.2, presiones: [0.6, 0.4], hmin: 0.5 });
  assert.strictEqual(pre.diagnostico, "presion");
  const finalBajo = V.ensayoGoteo({ volumenes: [0, 1, 2, 3].flatMap(() => [110, 105, 100, 90]), minutos: 3 });
  assert.ok(finalBajo.avisos.some(x => x.includes("final de los laterales")));
}

/* Contador y manómetros */
{
  const c = V.caudalimetro({ inicial: 1000, final: 1120, horas: 2, superficie: 4, qDiseño: 50 });
  cerca(c.Q, 60, 1e-9, "caudal"); cerca(c.pluviometria, 1.5, 1e-9, "mm/h"); cerca(c.diferencia, 0.2, 1e-9, "+20 %");
  assert.ok(c.avisos.length === 1);
  assert.throws(() => V.caudalimetro({ inicial: 10, final: 5, horas: 1 }));
  const m = V.manometros([{ nombre: "a", medido: 3.4, simulado: 3 }, { nombre: "b", medido: 2.5, simulado: 2.1 }]);
  cerca(m.desfase, 0.4, 1e-9, "desfase"); assert.ok(m.avisos[0].includes("por encima"));
}

/* Sondas: si el «cultivo real» gasta un 20 % más, la calibración encuentra ≈ 1,2 */
{
  const c = B.CULTIVOS.maiz, s = B.SUELOS_AGUA.franco;
  const clima = B.climaTipico("2025-04-20", "2025-10-31");
  const base = { cultivo: c, suelo: s, siembra: "2025-04-25", clima, riego: { estrategia: "secano" } };
  const real = B.simularBalance({ ...base, factorKc: 1.2 });
  // lecturas: θ = cc − Dr / (zr·1000), en días de la fase media antes de llegar al agotamiento total
  const lect = real.dias.filter((d, i) => i % 7 === 0 && i > 20 && i < 80 && d.dr < d.adt * 0.95)
    .map(d => ({ fecha: d.fecha, theta: (s.cc - d.dr / (d.zr * 1000)) * 100 }));
  assert.ok(lect.length >= 4);
  for (const l of lect) cerca(V.agotamientoDeSonda(l.theta, s.cc, real.dias.find(d => d.fecha === l.fecha).zr), real.dias.find(d => d.fecha === l.fecha).dr, 1e-6, "agotamiento");
  const cal = V.calibrarConSondas(f => B.simularBalance({ ...base, factorKc: f }), lect, s.cc);
  cerca(cal.factor, 1.2, 0.041, "factor recuperado");
  assert.ok(cal.despues.rmse < cal.antes.rmse / 3, `error ${cal.antes.rmse} → ${cal.despues.rmse}`);
  assert.throws(() => V.calibrarConSondas(f => B.simularBalance({ ...base, factorKc: f }), [{ fecha: "2019-01-01", theta: 20 }], s.cc), /campaña/);
}

/* Riegos medidos sustituyen al automático */
{
  const c = B.CULTIVOS.maiz, s = B.SUELOS_AGUA.franco, clima = B.climaTipico("2025-04-20", "2025-10-31");
  const r = B.simularBalance({ cultivo: c, suelo: s, siembra: "2025-04-25", clima, riego: { estrategia: "rellenar", ea: 0.8 }, riegosReales: { "2025-07-01": 50, "2025-07-08": 50 } });
  cerca(r.totales.riegoNeto, 80, 1e-9, "neto = bruto · ea"); cerca(r.totales.riegoBruto, 100, 1e-9, "bruto");
}

console.log("evaluación en campo: OK");
