// Pruebas del suelo de la parcela (panel/terreno/suelo.js). Uso: node scraper/pruebas/js/test_terreno_suelo.mjs
import assert from "assert";
import * as S from "../../../panel/terreno/suelo.js";
import * as B from "../../../panel/terreno/balance.js";
import * as D from "../../../panel/terreno/diseno.js";
import * as R from "../../../panel/terreno/riego.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Saxton y Rawls (2006), tabla 3 con 2,5 % de materia orgánica: marchitez, capacidad de campo, saturación (%) y Ks (mm/h) */
const TABLA3 = [
  ["arena", 88, 5, 5, 10, 46, 108.1], ["franco arenosa", 65, 10, 8, 18, 45, 50.3], ["franca", 40, 20, 14, 28, 46, 15.5],
  ["franco arcillosa", 30, 35, 22, 36, 48, 4.3], ["arcillosa", 25, 50, 30, 42, 50, 1.1], ["franco limosa", 20, 15, 11, 31, 48, 16.1],
];
for (const [n, arena, arcilla, pm, cc, sat, ks] of TABLA3) {
  const r = S.saxtonRawls(arena / 100, arcilla / 100, 2.5);
  cerca(r.pm * 100, pm, 0.5, `${n} marchitez`); cerca(r.cc * 100, cc, 0.5, `${n} capacidad de campo`);
  cerca(r.sat * 100, sat, 0.5, `${n} saturación`); cerca(r.ks, ks, 0.15, `${n} Ks`);
}
// más materia orgánica → más agua útil en un franco; compactación → menos capacidad de campo
const f1 = S.saxtonRawls(0.4, 0.2, 1), f4 = S.saxtonRawls(0.4, 0.2, 4);
assert.ok(f4.cc - f4.pm > f1.cc - f1.pm);
assert.ok(S.saxtonRawls(0.4, 0.2, 2.5, 1.2).cc < S.saxtonRawls(0.4, 0.2, 2.5).cc);

/* Clase textural USDA */
const clases = [[88, 7, 5, "arenosa"], [80, 12, 8, "arenoso franca"], [65, 25, 10, "franco arenosa"], [40, 40, 20, "franca"],
  [20, 65, 15, "franco limosa"], [5, 88, 7, "limosa"], [60, 15, 25, "franco arcillo arenosa"], [30, 35, 35, "franco arcillosa"],
  [10, 55, 35, "franco arcillo limosa"], [50, 10, 40, "arcillo arenosa"], [5, 50, 45, "arcillo limosa"], [20, 20, 60, "arcillosa"]];
for (const [a, l, c, esperada] of clases) assert.strictEqual(S.claseTextural(a, l, c), esperada, `${a}/${l}/${c}`);
// todo el triángulo cae en alguna clase conocida
for (let a = 0; a <= 100; a += 5) for (let c = 0; c <= 100 - a; c += 5) assert.ok(S.CLASES[S.claseTextural(a, 100 - a - c, c)], `${a}/${c}`);

/* Grupo hidrológico */
assert.strictEqual(S.grupoHidrologico(200).grupo, "A"); assert.strictEqual(S.grupoHidrologico(50).cn, 78);
assert.strictEqual(S.grupoHidrologico(10).grupo, "C"); assert.strictEqual(S.grupoHidrologico(1).cn, 89);

/* Green-Ampt */
assert.strictEqual(S.escorrentiaGreenAmpt(5, 3, 10, 20), 0, "lluvia menor que Ks: nada escurre");
assert.strictEqual(S.escorrentiaGreenAmpt(20, 0.5, 10, 50), 0, "acaba antes de encharcar");
const ga = S.escorrentiaGreenAmpt(20, 2, 10, 17.8);
assert.ok(ga > 0 && ga < 40 * 0.5, `escorre una parte: ${ga}`);
// cierre: lo infiltrado cumple la ecuación de Green-Ampt tras el encharcamiento
{
  const r = 20, T = 2, ks = 10, pd = 17.8, F = r * T - ga, Fp = ks * pd / (r - ks), tp = Fp / r, G = x => x - pd * Math.log(1 + x / pd);
  cerca(ks * (T - tp), G(F) - G(Fp), 1e-6, "Green-Ampt implícita");
}
assert.ok(S.escorrentiaGreenAmpt(30, 2, 10, 20) > S.escorrentiaGreenAmpt(20, 2, 10, 20), "más intensidad, más escorrentía");
assert.ok(S.escorrentiaGreenAmpt(20, 2, 10, 80) < S.escorrentiaGreenAmpt(20, 2, 10, 20), "suelo seco (más succión) absorbe más");

/* Perfil por capas */
const capas = S.PROFUNDIDADES.map(([desde, hasta]) => ({ desde, hasta, arena: 40, arcilla: 20, mo: 2.5, grava: 0 }));
const p = S.perfil(capas, { profundidad: 1.5 });
cerca(S.aguaUtilHasta(p, 1), 1000 * (p.capas[0].cc - p.capas[0].pm), 1e-9, "homogéneo: agua útil = (cc − pm)·z");
cerca(S.aguaUtilHasta(p, 1.4), 1.4 * p.capas[0].au, 1e-9, "por debajo de 1 m se repite la última capa");
assert.strictEqual(p.clase, "franca"); assert.strictEqual(p.clave, "franco"); assert.strictEqual(p.grupo, "C");
cerca(p.infil, p.capas[0].ks, 0.06, "infiltración básica ≈ Ks");
// piedras y profundidad útil
const conPiedras = S.perfil(capas.map(c => ({ ...c, grava: 30 })));
cerca(S.aguaUtilHasta(conPiedras, 1), 0.7 * S.aguaUtilHasta(p, 1), 1e-9, "30 % de piedras = 30 % menos agua");
const somero = S.perfil(capas, { profundidad: 0.4 });
cerca(S.aguaUtilHasta(somero, 1), S.aguaUtilHasta(p, 0.4), 1e-9, "roca a 40 cm: las raíces no pasan");
assert.ok(S.perfil(capas, { costra: true }).infil < p.infil, "costra: infiltra menos");
// perfil con capa arcillosa en profundidad: grupo hidrológico por la capa menos permeable
const estratificado = S.perfil(capas.map(c => (c.desde >= 30 ? { ...c, arena: 15, arcilla: 55 } : c)));
assert.strictEqual(estratificado.grupo, "D"); assert.strictEqual(estratificado.clase, "franca");
assert.ok(S.aguaUtilHasta(estratificado, 1) !== S.aguaUtilHasta(p, 1));

/* El perfil entra en balance, diseño y simulador */
const clima = B.climaTipico("2025-01-01", "2025-12-31");
const res = B.simularBalance({ cultivo: B.CULTIVOS.maiz, suelo: somero, siembra: "2025-04-25", clima, riego: { estrategia: "rellenar", ea: 0.8 } });
for (const x of res.dias) {
  cerca(x.drAntes - x.dr, x.efectiva + x.riego - x.eta - x.dp, 1e-9, `cierre ${x.fecha}`);
  assert.ok(x.adt <= S.aguaUtilHasta(somero, 0.4) + 1e-9);
}
const profundo = B.simularBalance({ cultivo: B.CULTIVOS.maiz, suelo: p, siembra: "2025-04-25", clima, riego: { estrategia: "rellenar", ea: 0.8 } });
assert.ok(res.totales.riegos > profundo.totales.riegos, "suelo somero: riegos más frecuentes");
const dz = D.disenar({ cultivo: B.CULTIVOS.maiz, suelo: somero, tipo: "aspersion", clima: B.climaVariable(10, new Date(Date.UTC(2026, 10, 30))), ea: 0.8 });
cerca(dz.adt, S.aguaUtilHasta(somero, 1.0), 1e-9, "diseño con el perfil");
assert.ok(dz.intervaloMax < D.disenar({ cultivo: B.CULTIVOS.maiz, suelo: p, tipo: "aspersion", clima: B.climaVariable(10, new Date(Date.UTC(2026, 10, 30))), ea: 0.8 }).intervaloMax);
const dzG = D.disenar({ cultivo: B.CULTIVOS.cebolla, suelo: p, tipo: "goteo", clima: B.climaVariable(10, new Date(Date.UTC(2026, 10, 30))), ea: 0.9, goteo: { q: 2.2, sepLineas: 1.5, sepGoteros: 0.5 } });
cerca(dzG.bulbo.diametro, D.diametroBulbo("franco", 2.2), 1e-9, "bulbo por la clave equivalente");

/* Simulador: con Green-Ampt la escorrentía crece con la dosis (más tiempo regando) */
const lat = 41.65, lon = -4.72, dLat = 200 / 110574, dLon = 200 / (111320 * Math.cos(lat * Math.PI / 180));
const anillo = [[lon, lat], [lon + dLon, lat], [lon + dLon, lat + dLat], [lon, lat + dLat]];
const caja = [lon - dLon * 0.05, lat - dLat * 0.05, lon + dLon * 1.05, lat + dLat * 1.05];
const rejilla = { cols: 60, rows: 60, caja }, h = new Float32Array(3600).fill(800);
const arcilla = S.perfil(capas.map(c => ({ ...c, arena: 25, arcilla: 50 })), { costra: true });
const simular = dosis => R.simularAspersion(anillo, rejilla, h, { aspersor: R.ASPERSORES.imp44, sepLaterales: 18, sepAspersores: 18,
  tresbolillo: false, angulo: 0, lMax: 200, alimentacion: "centro", tubo: R.TUBOS.aspersion.pe63, presion: 3.5, regulador: true, viento: 0, vientoHacia: 0,
  nocturno: true, suelo: arcilla, dosis, toma: [lon + dLon / 2, lat + dLat / 2] });
const e10 = simular(10).metricas.escorrentia, e40 = simular(40).metricas.escorrentia;
assert.ok(e40 > e10 && e40 > 0, `escorrentía 10 mm ${e10}, 40 mm ${e40}`);
const franco = simular.call(null, 20);
assert.ok(Number.isFinite(franco.metricas.ea) && franco.metricas.ea > 0);

console.log("suelo: todo bien");

// regresión: arena casi pura con poca materia orgánica (fuera del ajuste de Saxton-Rawls) daba marchitez negativa y NaN
{
  const sr = S.saxtonRawls(0.97, 0.001, 0.1);
  assert.ok(sr.pm > 0 && sr.cc > sr.pm && sr.sat > sr.cc && Number.isFinite(sr.ks) && sr.ks > 0, JSON.stringify(sr));
  const p = S.perfil([{ desde: 0, hasta: 30, arena: 97, arcilla: 0.1, mo: 0.1 }, { desde: 30, hasta: 100, arena: 3, arcilla: 21, mo: 5, grava: 35 }], { profundidad: 1 });
  assert.ok(Number.isFinite(p.infil) && Number.isFinite(p.ga.ks) && p.cc > p.pm, "perfil sin NaN");
  console.log("suelo, regresión arenas: OK");
}
