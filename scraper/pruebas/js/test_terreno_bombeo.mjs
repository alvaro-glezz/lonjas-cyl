// Pruebas de bombeo y energía (panel/terreno/bombeo.js). Uso: node scraper/pruebas/js/test_terreno_bombeo.mjs
import assert from "assert";
import * as B from "../../../panel/terreno/bombeo.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Periodos de la Circular 3/2020 (Península) */
assert.strictEqual(B.periodo("2026-07-15", 10), 1, "julio, miércoles, 10 h: P1 (temporada alta)");
assert.strictEqual(B.periodo("2026-07-15", 19), 1); assert.strictEqual(B.periodo("2026-07-15", 16), 2); assert.strictEqual(B.periodo("2026-07-15", 8), 2);
assert.strictEqual(B.periodo("2026-07-15", 23), 2); assert.strictEqual(B.periodo("2026-07-15", 3), 6);
assert.strictEqual(B.periodo("2026-03-11", 10), 2, "marzo: media alta, P2 y P3"); assert.strictEqual(B.periodo("2026-03-11", 15), 3);
assert.strictEqual(B.periodo("2026-06-10", 12), 3, "junio: media, P3 y P4"); assert.strictEqual(B.periodo("2026-06-10", 15), 4);
assert.strictEqual(B.periodo("2026-05-13", 20), 4, "mayo: baja, P4 y P5"); assert.strictEqual(B.periodo("2026-05-13", 8), 5);
assert.strictEqual(B.periodo("2026-07-18", 12), 6, "sábado"); assert.strictEqual(B.periodo("2026-07-19", 12), 6, "domingo");
assert.strictEqual(B.periodo("2026-08-15", 12), 6, "15 de agosto, festivo nacional"); assert.strictEqual(B.periodo("2026-01-06", 12), 6, "6 de enero");
// horas de cada periodo en un día laborable de julio: P1 9 h, P2 7 h, P6 8 h
{ const c = [0, 0, 0, 0, 0, 0, 0]; for (let h = 0; h < 24; h++) c[B.periodo("2026-07-15", h)]++; assert.deepStrictEqual(c.slice(1), [9, 7, 0, 0, 0, 8]); }
// tarifa 2026: de más cara a más barata
for (let i = 1; i < 6; i++) assert.ok(B.TARIFA_61TD_2026.energia[i] < B.TARIFA_61TD_2026.energia[i - 1] && B.TARIFA_61TD_2026.potencia[i] < B.TARIFA_61TD_2026.potencia[i - 1]);
cerca(B.TARIFA_61TD_2026.potencia[0], 23.946498 + 5.648870, 1e-9, "P1 potencia = peaje + cargo");

/* Bomba */
const b = B.bombaPara(100, 60, 0.75);
cerca(b.H0, 72, 1e-12, "altura a válvula cerrada");
const dis = B.puntoTrabajo(b, 100, 60);
cerca(dis.H, 60, 1e-9, "en el punto de diseño da su altura"); cerca(dis.eta, 0.75, 1e-12, "y su mejor rendimiento");
cerca(dis.P, 9.81 * (100 / 3600) * 60 / (0.75 * 0.93), 1e-9, "P = ρgQH/η");
cerca(dis.kWhm3, 60 * 9.81 / 3600 / (0.75 * 0.93), 1e-12, "kWh/m³");
// a menos caudal la bomba fija da más altura de la que hace falta; con variador baja la velocidad y gasta menos
const fija = B.puntoTrabajo(b, 70, 45), vfd = B.puntoTrabajo(b, 70, 45, { variador: true });
assert.ok(fija.H > 60 && fija.sobra > 15, "velocidad fija: sobra presión");
cerca(vfd.H, 45, 1e-9, "variador: justo lo que pide"); assert.ok(vfd.n < 1 && vfd.n > 0.5);
assert.ok(vfd.P < fija.P * 0.85, `variador ahorra: ${vfd.P} / ${fija.P}`);
// leyes de semejanza: al punto semejante el rendimiento es el mismo
const sem = B.puntoTrabajo(b, 80, 0.8 * 0.8 * 60, { variador: true });
cerca(sem.n, 0.8, 1e-9, "n = Q/Qd en el punto semejante"); cerca(sem.eta, 0.75, 1e-9, "mismo rendimiento");

/* Análisis IDAE */
const sectores = [{ Q: 100, presionToma: 45, energiaReq: 100 * 40 }, { Q: 70, presionToma: 30, energiaReq: 70 * 28 }];
const a1 = B.analizarBombeo(sectores, 15), a2 = B.analizarBombeo(sectores, 15, { variador: true });
assert.strictEqual(a1.bomba.Qd, 100); assert.strictEqual(a1.bomba.Hd, 60);
assert.ok(a2.kWhm3 < a1.kWhm3 && a2.ESE > a1.ESE, "el variador mejora el suministro");
for (const a of [a1, a2]) {
  assert.ok(a.EEB > 0 && a.EEB <= 1 && a.ESE > 0 && a.ESE <= 1); cerca(a.EEG, a.EEB * a.ESE, 1e-12, "EEG = EEB·ESE");
  assert.ok(B.MOTORES.includes(a.motor) && a.motor >= 1.15 * a.Pmax);
}
assert.strictEqual(B.letraEEB(0.70), "A"); assert.strictEqual(B.letraEEB(0.62), "B"); assert.strictEqual(B.letraEEB(0.55), "C");
assert.strictEqual(B.letraEEB(0.46), "D"); assert.strictEqual(B.letraEEB(0.30), "E");
assert.strictEqual(B.letraEEG(0.55), "A"); assert.strictEqual(B.letraEEG(0.45), "B"); assert.strictEqual(B.letraEEG(0.35), "C");
assert.strictEqual(B.letraEEG(0.27), "D"); assert.strictEqual(B.letraEEG(0.2), "E");

/* Coste de campaña: 20 días de julio con 600 m³/día a 100 m³/h (6 h al día) */
const vol = {};
for (let d = 1; d <= 20; d++) vol[`2026-07-${String(d).padStart(2, "0")}`] = 600;
const barato = B.costeCampaña(vol, { Q: 100, kWhm3: 0.25, P: 30, horario: "barato" });
const continuo = B.costeCampaña(vol, { Q: 100, kWhm3: 0.25, P: 30, horario: "continuo" });
cerca(barato.kWhTotal, 20 * 600 * 0.25, 1e-6, "energía total"); cerca(continuo.kWhTotal, barato.kWhTotal, 1e-6, "la misma energía");
cerca(barato.kWh[5], barato.kWhTotal, 1e-6, "6 h/día caben en P6 (0–8 h y fines de semana)");
assert.deepStrictEqual(barato.contratada, [0, 0, 0, 0, 0, 30], "solo hace falta potencia en P6");
assert.deepStrictEqual(continuo.contratada, [30, 30, 30, 30, 30, 30], "a cualquier hora: potencia en todos");
assert.ok(barato.total < continuo.total * 0.6, `regar en horas baratas: ${barato.total} frente a ${continuo.total}`);
// más horas de las que caben en P6: pasa al siguiente más barato
const mucho = {}; for (let d = 1; d <= 10; d++) mucho[`2026-07-${String(d + 5).padStart(2, "0")}`] = 1400;
const c14 = B.costeCampaña(mucho, { Q: 100, kWhm3: 0.25, P: 30 });
assert.ok(c14.kWh[1] > 0 && c14.kWh[0] === 0, "14 h en laborable de julio: P6 y P2, nada de P1");
assert.deepStrictEqual(c14.contratada, [0, 30, 30, 30, 30, 30], "escalones crecientes desde P2");
const tope = B.costeCampaña({ "2026-07-15": 3000 }, { Q: 100, kWhm3: 0.25, P: 30, hMax: 22 });
cerca(tope.horasFaltan, 8, 1e-9, "30 h no caben en un día de 22");

/* Fotovoltaica */
const Ed = [2.74, 3.86, 4.36, 4.64, 4.98, 5.08, 5.46, 5.42, 4.96, 4.07, 3.04, 2.65];
const fv0 = B.fotovoltaica(vol, 0.25, Ed, 0), fv = B.fotovoltaica(vol, 0.25, Ed, 10), fvGrande = B.fotovoltaica(vol, 0.25, Ed, 1000);
assert.strictEqual(fv0.cubierta, 0); cerca(fv0.total, 3000, 1e-9, "energía de bombeo");
cerca(fv.cubierta, 20 * 10 * 5.46, 1e-9, "10 kWp cubren 54,6 kWh al día en julio");
cerca(fvGrande.fraccion, 1, 1e-12, "con mucha FV, todo");
cerca(fv.kWpNecesarios, 150 / 5.46, 1e-9, "kWp para el día medio del mes de más consumo");

console.log("bombeo: todo bien");
