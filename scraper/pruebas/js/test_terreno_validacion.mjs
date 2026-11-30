// Validación del simulador con casos de libro y soluciones independientes. Uso: node scraper/pruebas/js/test_terreno_validacion.mjs
import assert from "assert";
import * as RED from "../../../panel/terreno/red.js";
import * as RG from "../../../panel/terreno/riego.js";
import * as BL from "../../../panel/terreno/balance.js";
import * as IN from "../../../panel/terreno/incertidumbre.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);
const rel = (a, b) => Math.abs(a / b - 1);

/* 1. Factor de fricción: Swamee-Jain frente a Colebrook-White resuelto por iteración (Swamee-Jain llegaba al 2,4 % con Re bajo; ahora < 0,01 %) */
const colebrook = (Re, eD) => { let f = 0.02; for (let i = 0; i < 100; i++) f = (-2 * Math.log10(eD / 3.7 + 2.51 / (Re * Math.sqrt(f)))) ** -2; return f; };
for (const Re of [5e3, 2e4, 1e5, 5e5, 2e6]) for (const eD of [1e-6, 1e-5, 1e-4, 1e-3, 5e-3]) {
  const sj = RED.factorFriccion(Re, eD * 100, 100);
  assert.ok(rel(sj, colebrook(Re, eD)) < 1e-4, `Re ${Re}, ε/D ${eD}: ${sj} frente a ${colebrook(Re, eD)}`);
}
assert.strictEqual(RED.factorFriccion(1000, 0.0015, 100), 0.064, "laminar 64/Re");

/* 2. Pérdida en una tubería: Darcy-Weisbach a mano (PVC 100 mm, 50 m³/h, 1 km) */
{
  const D = 0.1, v = 50 / 3600 / (Math.PI * D * D / 4), Re = v * D / 1.01e-6, f = colebrook(Re, 0.0015 / 100);
  const hf = f * 1000 / D * v * v / (2 * 9.81);
  assert.ok(rel(RED.perdidaDW(50, 1000, 100, 0.0015), hf) < 0.01, `hf ${RED.perdidaDW(50, 1000, 100, 0.0015)} frente a ${hf}`);
  // en serie se suman; con el doble de caudal, ≈ ×3,5 (exponente ≈ 1,8 en turbulento liso)
  cerca(RED.perdidaDW(50, 400, 100, 0.0015) + RED.perdidaDW(50, 600, 100, 0.0015), RED.perdidaDW(50, 1000, 100, 0.0015), 1e-9, "serie");
  const r = RED.perdidaDW(100, 1000, 100, 0.0015) / RED.perdidaDW(50, 1000, 100, 0.0015);
  assert.ok(r > 3.3 && r < 3.7, `exponente del caudal: ×${r}`);
}

/* 3. Lateral con emisores iguales: la pérdida al final es la de todo el caudal por el factor de Christiansen
      (Keller y Bliesner; m = 1,75 de Blasius, primera salida a una separación de la entrada) */
for (const N of [20, 100, 300]) {
  const S = 0.5, q = 2, di = 13.8, m = 1.75;
  const tramo = { entrada: { z: 0 }, emisores: Array.from({ length: N }, (_, i) => ({ d: (i + 1) * S, z: 0 })) };
  const r = RG.resolverTramo(tramo, 20, di, () => q, 1, 400, 1e-9);
  const F = 1 / (m + 1) + 1 / (2 * N) + Math.sqrt(m - 1) / (6 * N * N);
  const esperado = RG.blasius(N * q, di) * N * S * F;
  assert.ok(rel(20 - r.H[N - 1], esperado) < 0.005, `N ${N}: ${20 - r.H[N - 1]} frente a ${esperado}`);
}

/* 4. Golpe de ariete: Joukowsky ΔH = a·Δv/g y celeridad en PVC del orden de 300–500 m/s */
{
  const t = RED.TUBERIAS.pvc.tubos.find(x => x.dn === 110) || RED.TUBERIAS.pvc.tubos[2];
  const a = RED.celeridad(RED.TUBERIAS.pvc, t);
  assert.ok(a > 300 && a < 500, `celeridad PVC ${a}`);
  const g = RED.golpeAriete(RED.TUBERIAS.pvc, t, 500, 1.5, 0.5);
  cerca(g.brusco, a * 1.5 / 9.81, 1e-9, "Joukowsky");
  assert.strictEqual(g.sobrepresion, g.brusco, "cierre más rápido que 2L/a: brusco");
  const lento = RED.golpeAriete(RED.TUBERIAS.pvc, t, 500, 1.5, 30);
  cerca(lento.sobrepresion, 2 * 500 * 1.5 / (9.81 * 30), 1e-9, "Michaud");
}

/* 5. Número de curva (USDA TR-55, tabla 2-1): P = 2 in (50,8 mm), CN 80 → Q = 0,56 in (14,2 mm); CN 70 → 0,23 in */
cerca(BL.escorrentiaCN(50.8, 80), 14.2, 0.3, "CN 80");
cerca(BL.escorrentiaCN(50.8, 70), 0.23 * 25.4, 0.3, "CN 70");
assert.strictEqual(BL.escorrentiaCN(10, 70), 0, "por debajo de la abstracción inicial");

/* 6. Cierre del balance: cambio de agotamiento = ETa − lluvia efectiva − riego + percolación */
for (const estrategia of ["rellenar", "fija", "deficitario", "secano"]) for (const metodo of ["unico", "dual"]) {
  const c = BL.CULTIVOS.maiz, clima = BL.climaVariable(3, new Date(Date.UTC(2026, 10, 30)));
  const r = BL.simularBalance({ cultivo: c, suelo: BL.SUELOS_AGUA.franco, siembra: "2024-04-25", clima, metodo, inicial: 0.3,
    riego: { estrategia, ea: 0.85, dosisNeta: 25, capacidadDia: 8 } });
  const d0 = r.dias[0].drAntes, d1 = r.dias.at(-1).dr, s = k => r.dias.reduce((a, d) => a + d[k], 0);
  cerca(d1 - d0, s("eta") - s("efectiva") - s("riego") + s("dp"), 1e-6, `cierre ${estrategia} ${metodo}`);
  for (const d of r.dias) assert.ok(d.dr >= -1e-9 && d.dr <= d.adt + 1e-9, "0 ≤ agotamiento ≤ ADT");
  cerca(r.totales.lluvia, r.totales.efectiva + r.totales.escorrentia + r.totales.evaporada, 1e-6, "la lluvia se reparte entera");
}

/* 7. Incertidumbre: reproducible, ordenada y sensible a lo que debe */
{
  const c = BL.CULTIVOS.maiz, clima = BL.climaTipico("2025-04-20", "2025-10-31");
  const base = { cultivo: c, suelo: BL.SUELOS_AGUA.franco, siembra: "2025-04-25", clima, riego: { estrategia: "rellenar", ea: 0.85 } };
  const a = IN.incertidumbreBalance(BL.simularBalance, base, { n: 40 }), b = IN.incertidumbreBalance(BL.simularBalance, base, { n: 40 });
  assert.deepStrictEqual(a.bruto, b.bruto, "misma semilla, mismo resultado");
  assert.ok(a.bruto.p10 <= a.bruto.p50 && a.bruto.p50 <= a.bruto.p90 && a.bruto.p90 > a.bruto.p10);
  const central = BL.simularBalance(base).totales.riegoBruto;
  assert.ok(central > a.bruto.p10 && central < a.bruto.p90, "el caso central cae dentro del rango");
  assert.ok(a.influencia.kc > 0.3, `más Kc, más riego (${a.influencia.kc})`);
  const soloEa = IN.incertidumbreBalance(BL.simularBalance, base, { n: 30, sdAU: 0, sdKc: 0 });
  assert.ok(soloEa.influencia.eficiencia < -0.95, `más eficiencia, menos riego bruto (${soloEa.influencia.eficiencia})`);
  cerca(soloEa.neto.p10, soloEa.neto.p90, 1e-9, "la eficiencia no cambia el riego neto");
  const soloSuelo = IN.incertidumbreBalance(BL.simularBalance, base, { n: 30, sdKc: 0, sdEa: 0 });
  assert.ok(soloSuelo.influencia.suelo < 0, "con más agua útil el riego de reposición total no sube");
  // el suelo escalado conserva el punto de marchitez y escala el agua útil
  const p = { cc: 0.3, pm: 0.1, capas: [{ desde: 0, hasta: 100, cc: 0.3, pm: 0.1, au: 200 }] }, e = IN.sueloEscalado(p, 1.2);
  cerca(e.cc, 0.34, 1e-12, "cc"); assert.strictEqual(e.pm, 0.1); cerca(e.capas[0].au, 240, 1e-12, "au");
  // normal truncada: media y dispersión razonables
  const rnd = IN.generador(7), v = Array.from({ length: 4000 }, () => IN.normal(rnd, 10, 2));
  const m = v.reduce((x, y) => x + y, 0) / v.length, sd = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length);
  cerca(m, 10, 0.12, "media"); assert.ok(sd > 1.8 && sd < 2.05, `σ ${sd}`); assert.ok(v.every(x => Math.abs(x - 10) <= 5));
  cerca(IN.percentil([1, 2, 3, 4, 5], 0.5), 3, 1e-12, "mediana");
}

/* 9. Regresiones encontradas con fuzzing (30 nov) */
{
  // Kc dual con el Kc corregido por debajo de 1: la cobertura elevaba un número negativo a una potencia (NaN)
  const clima = BL.climaTipico("2024-01-01", "2025-12-31");
  for (const cul of Object.keys(BL.CULTIVOS)) {
    const c = BL.CULTIVOS[cul];
    const r = BL.simularBalance({ cultivo: c, suelo: BL.SUELOS_AGUA.franco, siembra: `2024-${c.siembra || "04-20"}`, clima, metodo: "dual", factorKc: 0.6, localizado: true, fw: 0.3,
      riego: { estrategia: "fija", ea: 0.9, dosisNeta: 20, capacidadDia: 8 } });
    assert.ok(r.dias.every(d => Number.isFinite(d.kc) && Number.isFinite(d.dr)), `dual ×0,6 sin NaN (${cul})`);
  }
  assert.strictEqual(BL.coberturaDe(0.1, 1), 0);
}
console.log("regresiones: OK");

/* 8. Los supuestos cubren todos los pasos y citan cómo se han comprobado */
for (const s of IN.SUPUESTOS) assert.ok(s.paso && s.supuestos.length > 40 && s.comprobado.length > 10, s.paso);

console.log("validación con casos de libro: OK");
