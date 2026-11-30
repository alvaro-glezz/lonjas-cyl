// Pruebas de economía del riego (panel/terreno/economia.js). Uso: node scraper/pruebas/js/test_terreno_economia.mjs
import assert from "assert";
import * as C from "../../../panel/terreno/economia.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Factor de recuperación del capital: valores de tabla */
cerca(C.frc(0.05, 10), 0.129505, 1e-6, "5 %, 10 años");
cerca(C.frc(0.04, 25), 0.064012, 1e-6, "4 %, 25 años");
cerca(C.frc(0, 10), 0.1, 1e-12, "sin interés");
// la anualidad paga el préstamo: valor actual de n pagos = capital
{ const i = 0.06, n = 15, a = C.frc(i, n); let va = 0; for (let k = 1; k <= n; k++) va += a / (1 + i) ** k; cerca(va, 1, 1e-9, "valor actual"); }

/* Inversión: partidas y obra */
{
  const pv = C.inversion({ tipo: "pivot", ha: 50, red: null, Lpivot: 400, Q: 250, sectores: 1, kW: 90, variador: true, kWp: 0 });
  const piv = pv.partidas.find(x => x.clave === "pivot");
  cerca(piv.eur, C.PRECIOS.pivotFijo + 400 * C.PRECIOS.pivotM, 1e-9, "pivot");
  assert.ok(!pv.partidas.some(x => x.clave === "red"), "el pivot no lleva red de sectores");
  const mat = pv.partidas.filter(x => x.clave !== "obra").reduce((s, x) => s + x.eur, 0);
  cerca(pv.partidas.find(x => x.clave === "obra").eur, mat * C.PRECIOS.obra, 1e-6, "obra");
  assert.ok(pv.porHa > 1500 && pv.porHa < 3500, `pivot ${pv.porHa} €/ha`);
  const as = C.inversion({ tipo: "aspersion", ha: 10, red: 9000, aspersores: 370, Q: 100, sectores: 4, kW: 45 });
  assert.ok(as.porHa > 2500 && as.porHa < 6500, `aspersión ${as.porHa} €/ha`);
  const ci = C.inversion({ tipo: "goteo", ha: 10, red: 6000, metrosLateral: 66000, nEmisores: 132000, gotero: { cinta: true }, Q: 80, sectores: 3, kW: 22 });
  assert.ok(ci.partidas.some(x => x.clave === "cinta"));
}

/* Coste anual: la cinta se paga entera cada año; el resto amortizado */
{
  const partidas = [{ clave: "cinta", nombre: "cinta", eur: 2000 }, { clave: "red", nombre: "red", eur: 10000 }];
  const c = C.costeAnual({ partidas, interes: 0.04, energia: 1500, volumen: 50000, precioAgua: 0.02, cuotaHa: 50, ha: 10, horasHa: 8, precioHora: 15 });
  cerca(c.filas[0].amortizacion, 2000, 1e-9, "cinta anual");
  cerca(c.filas[1].amortizacion, 10000 * C.frc(0.04, 30), 1e-9, "red a 30 años");
  cerca(c.agua, 50000 * 0.02 + 500, 1e-9, "agua"); cerca(c.manoObra, 1200, 1e-9, "mano de obra");
  cerca(c.total, c.amortizacion + c.mantenimiento + 1500 + c.agua + 1200, 1e-9, "suma");
  cerca(c.porM3, c.total / 50000, 1e-12, "€/m³");
}

/* Energía por m³: 1 bar ≈ 10,2 m; 50 m con η 0,6 → 0,227 kWh/m³ */
cerca(C.kWhPorM3(0, 50, 0.6), 50 * 9.81 / 3600 / 0.6, 1e-12, "kWh/m³");

/* Comparador: misma necesidad neta, más agua bruta en el sistema menos eficiente */
{
  const cmp = C.comparar({ ha: 20, netaMm: 500, hAsp: 20, precioKWh: 0.15, interes: 0.04, precioAgua: 0.02, cuotaHa: 50, precioHora: 15, simulado: { tipo: "pivot" } });
  const by = k => cmp.find(x => x.clave === k);
  cerca(by("aspersion").bruto, 625, 1e-9, "500/0,8"); assert.ok(by("goteo").bruto < by("pivot").bruto);
  assert.ok(by("pivot").simulado && !by("goteo").simulado);
  assert.ok(by("aspersion").energia > by("goteo").energia, "aspersión gasta más energía");
  for (const x of cmp) assert.ok(x.porHa > 0 && Number.isFinite(x.porM3));
}

/* Concesión */
{
  const c = C.concesion({ volumenHa: 6000, caudalLs: 20, volumenCampañaHa: 6500, caudalPuntaM3h: 90 });
  cerca(c.caudalLs, 25, 1e-9, "l/s"); assert.ok(c.usoVolumen > 1 && c.usoCaudal > 1 && c.avisos.length === 2);
  assert.ok(C.concesion({ volumenHa: 6000, volumenCampañaHa: 5600, caudalPuntaM3h: 10 }).avisos[0].includes("año seco"));
}

/* Precio de las lonjas: mediana */
{
  const datos = { lonjas: [{ precios: [{ clave: "maiz", unidad: "€/t", act: 240 }] }, { precios: [{ clave: "maiz", unidad: "€/t", act: 250 }, { clave: "maiz", unidad: "€/kg", act: 1 }] }, { precios: [{ clave: "maiz", unidad: "€/t", act: 270 }] }] };
  assert.deepStrictEqual(C.precioDeLonjas(datos, "maiz"), { precio: 250, n: 3 });
  assert.strictEqual(C.precioDeLonjas(datos, "girasol"), null); assert.strictEqual(C.precioDeLonjas(null, "maiz"), null);
}

/* Regresión: sin riego neto, el €/m³ no existe (antes salía infinito) */
for (const x of C.comparar({ ha: 10, netaMm: 0, interes: 0.04 })) assert.strictEqual(x.porM3, null);

console.log("economía: OK");
