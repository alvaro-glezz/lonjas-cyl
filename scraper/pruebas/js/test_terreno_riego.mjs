// Pruebas del simulador de riego (panel/terreno/riego.js). Uso: node scraper/pruebas/js/test_terreno_riego.mjs
import assert from "assert";
import * as R from "../../../panel/terreno/riego.js";

const lat = 41.65, lon = -4.72, dLat = 300 / 110574, dLon = 300 / (111320 * Math.cos(lat * Math.PI / 180));
const anillo = [[lon, lat], [lon + dLon, lat], [lon + dLon, lat + dLat], [lon, lat + dLat]];
const caja = [lon - dLon * 0.05, lat - dLat * 0.05, lon + dLon * 1.05, lat + dLat * 1.05], cols = 66, rows = 66;
const relieve = pend => { const h = new Float32Array(cols * rows); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) h[j * cols + i] = 800 + pend * i / cols * 330; return h; };
const rejilla = { cols, rows, caja }, toma = [lon + dLon / 2, lat + dLat / 2];
const asp = (extra = {}, h = relieve(0)) => R.simularAspersion(anillo, rejilla, h, { aspersor: R.ASPERSORES.imp44, sepLaterales: 18, sepAspersores: 18,
  tresbolillo: false, angulo: 0, lMax: 108, alimentacion: "centro", tubo: R.TUBOS.aspersion.pe63, presion: 3.5, regulador: true, viento: 0, vientoHacia: 0,
  nocturno: true, suelo: R.SUELOS.franco, dosis: 20, toma, ...extra });
const got = (extra = {}, h = relieve(0)) => R.simularGoteo(anillo, rejilla, h, { gotero: R.GOTEROS.pc22, sepLineas: 1.5, sepGoteros: 0.5, angulo: 0, lMax: 100,
  alimentacion: "alto", tubo: R.TUBOS.goteo.g16, presion: 1.5, regulador: true, dosis: 5, toma, ...extra });

/* Hidráulica básica */
assert.ok(Math.abs(R.blasius(400, 13.8) * 100 - 6.5) < 0.2, "Blasius 16 mm, 400 l/h ≈ 6,5 m/100 m");
assert.ok(Math.abs(R.aspersorA(R.ASPERSORES.imp44, 3.5 * R.BAR).q - 1580) < 1);
assert.ok(Math.abs(R.aspersorA(R.ASPERSORES.imp44, 4 * 3.5 * R.BAR).q - 3160) < 1, "caudal ∝ √P");
assert.ok(R.goteroA(R.GOTEROS.pc22, 30) / R.goteroA(R.GOTEROS.pc22, 8) < 1.04, "autocompensante casi constante");
assert.ok(Math.abs(R.goteroA(R.GOTEROS.nc20, 40) / R.goteroA(R.GOTEROS.nc20, 10) - 2) < 1e-9, "no compensante x = 0,5");
assert.strictEqual(Math.round(R.cuChristiansen([1, 1, 1, 1])), 100);
assert.strictEqual(Math.round(R.cuChristiansen([0, 2])), 0);
assert.ok(R.pea(0, true) < R.pea(3, true) && R.pea(3, true) < R.pea(3, false));
assert.strictEqual(R.marcoMaximo(0, false), 65); assert.strictEqual(R.marcoMaximo(6, false), 45);

/* Un lateral sin pendiente pierde presión hacia el final; cuesta abajo la recupera */
const ctx = R.crearContexto(rejilla, relieve(0), toma);
const traz = R.trazar(anillo, ctx, { angulo: 0, sepLineas: 18, sepEmisor: 18, lMax: 300, alimentacion: "alto" });
const t0 = traz.tramos[Math.floor(traz.tramos.length / 2)];
const r0 = R.resolverTramo(t0, 35, 35.2, H => R.aspersorA(R.ASPERSORES.imp44, H).q);
for (let i = 1; i < r0.H.length; i++) assert.ok(r0.H[i] <= r0.H[i - 1] + 1e-9, "la presión baja a lo largo del lateral llano");
assert.ok(Math.abs(r0.Qin - r0.q.reduce((s, x) => s + x, 0)) < 1e-6);

/* Aspersión: pluviometría ≈ q/marco, la uniformidad empeora con marcos amplios, viento y presión baja */
const a18 = asp();
assert.ok(Math.abs(a18.metricas.pluviometria - 1580 * 0.98 / 324) < 0.4, `pluviometría ${a18.metricas.pluviometria}`);
assert.ok(a18.metricas.cu > 85, `CU 18×18 ${a18.metricas.cu}`);
assert.ok(asp({ sepLaterales: 12, sepAspersores: 12 }).metricas.cu > a18.metricas.cu);
const a24 = asp({ sepLaterales: 24, sepAspersores: 24 });
assert.ok(a24.metricas.cu < a18.metricas.cu - 5 && a24.avisos.some(t => /Marco amplio/.test(t)));
assert.ok(asp({ viento: 6 }).metricas.cu < a18.metricas.cu - 5);
const baja = asp({ presion: 1.6 });
assert.ok(baja.metricas.cu < 70 && baja.avisos.some(t => /fuera de su rango/.test(t)));
assert.ok(asp({ suelo: R.SUELOS.arcilloso }).avisos.some(t => /infiltración/.test(t)), "4,7 mm/h > 3 mm/h del arcilloso");
assert.ok(Math.abs(a18.metricas.tiempo - 20 / a18.metricas.pluviometria) < 1e-9);
/* Sin regulador y con pendiente, la presión depende de la cota respecto a la toma */
const sinReg = asp({ regulador: false, presion: 3.8 }, relieve(0.03));
assert.ok(sinReg.metricas.presionMax - sinReg.metricas.presionMin > 0.6, "10 m de desnivel ≈ 1 bar");

/* Goteo */
const g = got();
assert.ok(Math.abs(g.metricas.pluviometria - 2.2 / 0.75) < 0.1);
assert.ok(g.metricas.ue > 90 && g.metricas.variacionQ < 0.05, "autocompensante en llano: uniforme");
const nc = got({ gotero: R.GOTEROS.nc20 });
assert.ok(nc.metricas.variacionQ > g.metricas.variacionQ && nc.metricas.ue < g.metricas.ue);
const ncCorto = got({ gotero: R.GOTEROS.nc20, lMax: 50 });
assert.ok(ncCorto.metricas.variacionQ < nc.metricas.variacionQ, "laterales más cortos, menos variación");
const cuestaAbajo = got({ gotero: R.GOTEROS.nc20, alimentacion: "alto" }, relieve(0.02));
const cuestaArriba = got({ gotero: R.GOTEROS.nc20, alimentacion: "bajo" }, relieve(0.02));
assert.ok(cuestaAbajo.metricas.variacionQ < cuestaArriba.metricas.variacionQ, "alimentar desde arriba compensa las pérdidas");
assert.ok(got({ tubo: R.TUBOS.goteo.g16, lMax: 250, gotero: R.GOTEROS.pc40 }).avisos.some(t => /Velocidad/.test(t)));
assert.strictEqual(got({ sepLineas: 2000 }).metricas.laterales, 1, "con líneas muy separadas solo queda la que pasa por la toma");

/* Para el 3D: lámina por celda y escorrentía solo donde se supera la infiltración */
const rj = R.aRejilla(asp({ suelo: R.SUELOS.arcilloso }), rejilla, 3);
assert.ok(rj.peso.some(v => v > 0) && rj.escorre.some(v => v > 0) && rj.escorre.every(v => v >= 0 && v < 1));
const rjg = R.aRejilla(g, rejilla, 15, new Uint8Array(cols * rows).fill(1));
assert.ok(rjg.escorre.every(v => v === 0));
console.log("riego: todo bien");
