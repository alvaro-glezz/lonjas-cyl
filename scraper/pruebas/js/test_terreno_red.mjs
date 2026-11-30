// Pruebas de la red por niveles (panel/terreno/red.js y su uso en riego.js). Uso: node scraper/pruebas/js/test_terreno_red.mjs
import assert from "assert";
import * as N from "../../../panel/terreno/red.js";
import * as R from "../../../panel/terreno/riego.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Fricción: Swamee-Jain frente a Colebrook-White resuelta por iteración */
const colebrook = (Re, rel) => { let f = 0.02; for (let i = 0; i < 100; i++) f = (-2 * Math.log10(rel / 3.7 + 2.51 / (Re * Math.sqrt(f)))) ** -2; return f; };
for (const [Re, rel] of [[1e4, 1e-5], [1e5, 1e-4], [5e5, 1e-5], [2e5, 5e-5], [1e6, 1e-3]]) {
  const sj = N.factorFriccion(Re, rel * 100, 100);
  cerca(sj / colebrook(Re, rel), 1, 0.02, `Swamee-Jain Re ${Re}`);
}
assert.strictEqual(N.factorFriccion(1000, 0.0015, 100), 0.064, "laminar");
// Darcy-Weisbach frente a Hazen-Williams C = 150 (PVC) en un caso típico: mismo orden (±10 %)
{
  const Q = 40, L = 100, di = 101.6, hf = N.perdidaDW(Q, L, di, 0.0015);
  const hw = 10.67 * (Q / 3600) ** 1.852 / (150 ** 1.852 * (di / 1000) ** 4.87) * L;
  cerca(hf / hw, 1, 0.1, "DW ≈ HW");
  cerca(N.velocidad(Q, di), Q / 3600 / (Math.PI * 0.1016 ** 2 / 4), 1e-12, "velocidad");
  assert.ok(N.perdidaDW(2 * Q, L, di, 0.0015) / hf > 3.4 && N.perdidaDW(2 * Q, L, di, 0.0015) / hf < 4, "≈ Q^1,8–2");
  assert.strictEqual(N.perdidaDW(0, L, di, 0.0015), 0);
}

/* Sectores */
const lat = Array.from({ length: 40 }, (_, i) => ({ pos: i * 18, Q: 5 + (i % 3) }));
const total = lat.reduce((a, l) => a + l.Q, 0);
for (const Qd of [30, 55, 80, 1000]) {
  const g = N.sectorizar(lat, Qd);
  assert.ok(g.length >= Math.ceil(total / Qd - 1e-9), `mínimo de sectores con ${Qd}`);
  assert.ok(g.every(x => x.reduce((a, i) => a + lat[i].Q, 0) <= Qd + 1e-9), "ninguno pasa del caudal");
  assert.strictEqual(g.flat().length, 40); assert.strictEqual(new Set(g.flat()).size, 40, "cada lateral en un sector");
  for (const x of g) { const p = x.map(i => lat[i].pos).sort((a, b) => a - b); assert.ok(p.every((v, k) => k === 0 || v - p[k - 1] === 18), "contiguos"); }
  if (Qd === 1000) assert.strictEqual(g.length, 1);
  const qs = g.map(x => x.reduce((a, i) => a + lat[i].Q, 0));
  if (g.length > 1) assert.ok(Math.max(...qs) - Math.min(...qs) <= 7 + 1e-9, "equilibrados (diferencia ≤ un lateral)");
}
assert.strictEqual(N.sectorizar([{ pos: 0, Q: 12 }, { pos: 10, Q: 3 }], 10).length, 2, "un lateral que no cabe va solo");

/* Terciaria: con n salidas iguales y entrada en un extremo la pérdida hasta el final es F·hf(Qin, L) (Christiansen; con
   Darcy-Weisbach el factor de fricción sube al bajar el caudal y el exponente efectivo es ≈ 1,85, el de la tabla clásica) */
{
  const n = 20, s = 10, salidas = Array.from({ length: n }, (_, i) => ({ pos: (i + 1) * s, Q: 2 }));
  const hf = N.perdidasTerciaria(salidas, 0, 66.0, 0.007, 1);
  const m = 1.852, F = 1 / (m + 1) + 1 / (2 * n) + Math.sqrt(m - 1) / (6 * n * n), total1 = N.perdidaDW(40, n * s, 66.0, 0.007);
  cerca(hf[n - 1] / (F * total1), 1, 0.02, "Christiansen");
  for (let i = 1; i < n; i++) assert.ok(hf[i] >= hf[i - 1]);
  // entrada en el centro: los dos lados pierden lo mismo y mucho menos que desde un extremo
  const centro = N.perdidasTerciaria(salidas.map(x => ({ ...x, pos: x.pos - 105 })), 0, 66.0, 0.007, 1);
  cerca(centro[0], centro[n - 1], 1e-9, "simétrica");
  assert.ok(centro[0] < hf[n - 1] / 4);
}

/* Tolerancias de subunidad */
cerca(N.toleranciaSubunidad({ x: 0.5, hn: 35 }), 7, 1e-12, "aspersión: 20 % de Hn");
cerca(N.toleranciaSubunidad(R.GOTEROS.uniram16), 0.8 * 3.5 * R.BAR, 1e-9, "autocompensante: su rango");
cerca(N.toleranciaSubunidad(R.GOTEROS.slx22), 0.2 * R.BAR, 1e-9, "no compensante x 0,45: Δq 10 % (tope 20 %)");

/* Golpe de ariete */
{
  const pvc = N.TUBERIAS.pvc, t110 = pvc.tubos.find(t => t.dn === 110);
  const a = N.celeridad(pvc, t110);
  cerca(a, 1425 / Math.sqrt(1 + 2.1e9 / 3e9 * 101.6 / 4.2), 1e-9, "Allievi");
  assert.ok(a > 300 && a < 400, `PVC ${a}`);
  const pe = N.TUBERIAS.pe, a2 = N.celeridad(pe, pe.tubos.find(t => t.dn === 90));
  assert.ok(a2 > 200 && a2 < 300 && a2 < a, `PE ${a2}`);
  const brusco = N.golpeAriete(pvc, t110, 600, 1.5, 0.5);
  cerca(brusco.sobrepresion, a * 1.5 / 9.81, 1e-9, "Joukowsky con cierre rápido");
  const lento = N.golpeAriete(pvc, t110, 600, 1.5, 30);
  cerca(lento.sobrepresion, 2 * 600 * 1.5 / (9.81 * 30), 1e-9, "Michaud con cierre lento");
  assert.ok(lento.sobrepresion < brusco.sobrepresion);
}

/* Ventosas en un perfil con una loma */
{
  const perfil = Array.from({ length: 121 }, (_, i) => ({ d: i * 10, z: 800 + 6 * Math.exp(-(((i * 10) - 400) ** 2) / (2 * 60 ** 2)) }));
  const v = N.ventosas(perfil);
  assert.ok(v.some(x => x.motivo === "punto alto" && Math.abs(x.d - 400) <= 10), "en la loma");
  assert.ok(v.some(x => x.motivo === "cada 500 m" && x.d === 1000), "y cada 500 m donde no hay otra");
  assert.ok(!v.some(x => x.motivo === "punto alto" && x.d > 600), "no en el llano");
}

/* Tubos */
assert.strictEqual(N.tuboPorVelocidad(N.TUBERIAS.pvc, 40).dn, 110, "40 m³/h ≤ 1,5 m/s → PVC 110");
assert.ok(N.TUBERIAS.pvc.tubos.every((t, i, a) => i === 0 || (t.di > a[i - 1].di && t.precio > a[i - 1].precio)));
assert.ok(N.TUBERIAS.pe.tubos.every(t => Math.abs(t.dn - 2 * t.e - t.di) < 0.2), "di = dn − 2e");

/* En el simulador: red con sectores, diámetros elegidos, golpe y ventosas */
const latg = 41.65, long = -4.72, dLat = 300 / 110574, dLon = 400 / (111320 * Math.cos(latg * Math.PI / 180));
const anillo = [[long, latg], [long + dLon, latg], [long + dLon, latg + dLat], [long, latg + dLat]];
const cols = 70, rows = 60, rejilla = { cols, rows, caja: [long - dLon * 0.05, latg - dLat * 0.05, long + dLon * 1.05, latg + dLat * 1.05] };
const h = new Float32Array(cols * rows);
for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) h[j * cols + i] = 800 + 4 * Math.exp(-((i - 35) ** 2) / 40);   // loma en el centro
const sim = extra => R.simularAspersion(anillo, rejilla, h, { aspersor: R.ASPERSORES.imp44, sepLaterales: 18, sepAspersores: 18, tresbolillo: false, angulo: 0,
  lMax: 108, alimentacion: "centro", tubo: R.TUBOS.aspersion.pe63, presion: 4.5, regulador: true, presionRegulada: 3.5, viento: 0, vientoHacia: 0,
  nocturno: true, suelo: R.SUELOS.franco, dosis: 20, toma: [long, latg + dLat / 2], ...extra });
const opt = sim({ red: { caudal: 80, optimizar: true, cabezal: 0.3 } });
const rr = opt.metricas.red;
assert.ok(opt.metricas.turnos >= 2 && rr.sectores.length === opt.metricas.turnos);
assert.ok(rr.principal && rr.principal.v <= 1.5 + 1e-9 && rr.sectores.every(x => x.vTerciaria <= 1.5 + 1e-9), "velocidades");
assert.ok(rr.costeTuberias > 0 && Math.abs(rr.costeTuberias - rr.principal.coste - rr.costeTerciarias) < 1e-6, "coste");
assert.ok(rr.golpe && rr.golpe.a > 200 && Number.isFinite(rr.golpe.sobrepresion));
assert.strictEqual(rr.cabezal, 0.3);
assert.ok(opt.metricas.presionMax <= 3.5 + 4 / R.BAR + 0.05, "reguladores a 3,5 bar (más lo que baje la loma)");
assert.ok(opt.metricas.red.optimizado, "ha tenido que agrandar tuberías");
assert.ok(opt.metricas.red.faltaFinal <= 0.01, "con 4,5 bar los reguladores reciben su presión");
const corto = sim({ presion: 3.9, red: { caudal: 80, optimizar: true, cabezal: 0.3 } });
assert.ok(corto.metricas.red.faltaFinal > 0 && corto.avisos.some(t => /Ni con las tuberías más grandes/.test(t)), "3,9 bar no dan para 3,5 + margen + cabezal");
const sinOpt = sim({ presion: 3.9, red: { caudal: 80, cabezal: 0.3 } });
assert.strictEqual(corto.metricas.red.principal.dn, sinOpt.metricas.red.principal.dn, "si es imposible, no compra tubería de más");
assert.ok(!corto.metricas.red.optimizado && corto.metricas.red.costeTuberias <= sinOpt.metricas.red.costeTuberias + 1e-6);
const holgado = sim({ presion: 5.5, red: { caudal: 80, optimizar: true, cabezal: 0.3 } });
assert.ok(holgado.metricas.red.faltaFinal <= 0.01);
assert.ok(holgado.metricas.red.costeTuberias <= opt.metricas.red.costeTuberias, "con más presión, tuberías iguales o más baratas");
// la toma da justo para los reguladores si las tuberías son grandes; con tuberías mínimas y sin optimizar baja la presión
const fino = sim({ red: { caudal: 80, di: 57, cabezal: 0.3 } });
assert.ok(fino.metricas.red.principal.dn === 63);
assert.ok(fino.metricas.presionMin <= opt.metricas.presionMin + 1e-9);

/* Lateral telescópico */
{
  const tramo = { entrada: { z: 800 }, emisores: Array.from({ length: 8 }, (_, i) => ({ d: (i + 1) * 18, z: 800 })) };
  const f = H => R.aspersorA(R.ASPERSORES.imp44, H).q, H0 = 3.5 * R.BAR, tol = 0.55 * 0.2 * 3.5 * R.BAR;
  const fino = R.TUBOS.aspersion.pe50.di, grueso = R.TUBOS.aspersion.pe63.di;
  const dH = di => { const r = R.resolverTramo(tramo, H0, di, f); return H0 - Math.min(...r.H); };
  assert.ok(dH(fino) > tol && dH(grueso) <= tol, `el caso tiene sentido: ${dH(fino)} / ${dH(grueso)} / ${tol}`);
  const t = R.lateralTelescopico(tramo, H0, grueso, fino, f, tol);
  assert.ok(t && t.cambio > 0 && t.cambio < 144, `cambio a ${t && t.cambio} m`);
  assert.ok(t.dH <= tol + 1e-6 && dH({ d1: grueso, d2: fino, cambio: t.cambio * 0.8 }) > tol, "es el tramo grueso más corto");
  assert.strictEqual(R.lateralTelescopico(tramo, H0, grueso, grueso, f, tol).todoFino, true);
  assert.strictEqual(R.lateralTelescopico(tramo, H0, fino, fino, f, tol / 10), null);
  // un lateral telescópico pierde menos que uno fino y más que uno grueso
  const tel = dH({ d1: grueso, d2: fino, cambio: 100 });
  assert.ok(tel < dH(fino) && tel > dH(grueso));
}

console.log("red: todo bien");
