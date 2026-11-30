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
assert.ok(r0.convergido && r0.iteraciones < 200, "el lateral converge");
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
// dosis neta → bruta con la eficiencia de aplicación; el tiempo sale de la bruta y de lo que sale de los aspersores
const m18 = a18.metricas;
assert.ok(m18.ea > 0.5 && m18.ea < 1, `Ea ${m18.ea}`);
assert.ok(Math.abs(m18.dosisBruta - 20 / m18.ea) < 1e-9 && Math.abs(m18.tiempo - m18.dosisBruta / m18.pluvBruta) < 1e-9);
assert.ok(m18.pluvBruta > m18.pluviometria, "parte del agua se evapora en el aire");
assert.ok(Math.abs(m18.ea - (1 - m18.pea / 100) * (1 - m18.escorrentia) * m18.du / 100) < 1e-9, "Ea = (1 − evap.)(1 − escorrentía)·DU");
assert.strictEqual(m18.turnos, 1); assert.strictEqual(m18.tiempoTotal, m18.tiempo);
// red principal: poco caudal disponible → turnos; tubo estrecho → pérdida que baja la presión
const conRed = asp({ red: { caudal: 40, di: 141 } });
const minimo = Math.ceil(m18.caudalTotal / 40 - 1e-9);
assert.ok(conRed.metricas.turnos >= minimo && conRed.metricas.turnos <= minimo + 2 && conRed.metricas.turnos > 1, `turnos ${conRed.metricas.turnos} (mínimo ${minimo})`);
assert.ok(conRed.metricas.red.sectores.every(x => x.Q <= 40 * 1.001), "ningún sector pasa del caudal de la toma");
assert.ok(Math.abs(conRed.metricas.red.sectores.reduce((a, x) => a + x.Q, 0) - conRed.metricas.caudalTotal) < 1e-6, "los sectores suman el caudal total");
assert.ok(Math.abs(conRed.metricas.tiempoTotal - conRed.metricas.tiempo * conRed.metricas.turnos) < 1e-9);
const redFina = asp({ regulador: false, presion: 3.8, red: { caudal: 500, di: 50 } });
assert.ok(redFina.metricas.perdidaRed > 0.3 && redFina.metricas.presionMedia < asp({ regulador: false, presion: 3.8 }).metricas.presionMedia);
assert.ok(R.perdidaRed(0, 300, 50000, 141) === 0 && R.perdidaRed(300, 300, 50000, 141) > R.perdidaRed(150, 300, 50000, 141));
// regulador: la presión en la toma es la de la red y la regulada es otra; si no llega, el regulador no puede subirla
const reg = asp({ presion: 4.5, presionRegulada: 3.5 });
assert.ok(Math.abs(reg.metricas.presionMax - 3.5) < 0.05, `regulada ${reg.metricas.presionMax}`);
const tramoX = { entrada: { z: 800 } }, tomaX = { z: 800 };
assert.strictEqual(R.presionEntrada(tramoX, { presion: 4.5, presionRegulada: 3.5, regulador: true }, tomaX), 3.5 * R.BAR);
assert.ok(R.presionEntrada(tramoX, { presion: 3.6, presionRegulada: 3.5, regulador: true }, tomaX) < 3.5 * R.BAR, "sin margen el regulador no llega a la consigna");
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
assert.ok(got({ tubo: R.TUBOS.goteo.g16, lMax: 250, gotero: R.GOTEROS.pc40 }).avisos.some(t => /Velocidad|varía/.test(t)), "250 m de 16 mm con goteros de 4 l/h: avisa");
assert.strictEqual(got({ sepLineas: 2000 }).metricas.laterales, 1, "con líneas muy separadas solo queda la que pasa por la toma");

/* Para el 3D: lámina por celda y escorrentía solo donde se supera la infiltración */
const rj = R.aRejilla(asp({ suelo: R.SUELOS.arcilloso }), rejilla, 3);
assert.ok(rj.peso.some(v => v > 0) && rj.escorre.some(v => v > 0) && rj.escorre.every(v => v >= 0 && v < 1));
const rjg = R.aRejilla(g, rejilla, 15, new Uint8Array(cols * rows).fill(1));
assert.ok(rjg.escorre.every(v => v === 0));
/* Goteros sin repetir en la unión de tramos */
const t2 = R.trazar(anillo, ctx, { angulo: 0, sepLineas: 18, sepEmisor: 1, lMax: 50, alimentacion: "alto" });
for (const linea of new Set(t2.tramos.map(t => t.linea))) {
  const ts = t2.tramos.filter(t => t.linea === linea).flatMap(t => t.emisores.map(e => Math.round(e.t * 1000)));
  assert.strictEqual(new Set(ts).size, ts.length, "ningún emisor repetido entre tramos");
}

/* Pivot (parcela de 300 m: brazo de 140 m) */
const pend0 = new Float32Array(cols * rows);
const piv = (extra = {}, h = relieve(0), p = pend0) => R.simularPivot(anillo, rejilla, h, p, { emisor: R.EMISORES_PIVOT.spray, longitud: 140, canon: false,
  sectorDesde: 0, sectorHasta: 0, caudalEsp: 1, velocidad: 2.7, temporizador: 50, tubo: R.TUBOS_PIVOT.t6, presion: 2, regulador: true, viento: 0,
  nocturno: true, suelo: R.SUELOS.franco, dosis: 20, toma, ...extra });
const p1 = piv();
const Rr = 140 + 5.5 * 0.5;
assert.ok(Math.abs(p1.metricas.caudal - Math.PI * Rr * Rr / 1e4 * 3.6) < 0.5, "Q = l/s·ha × superficie");
assert.ok(Math.abs(p1.metricas.dosisVuelta - 1 * 0.36 * p1.metricas.tiempoVuelta) < 0.05, "dosis = q·0,36·T");
assert.ok(Math.abs(p1.metricas.tiempoVuelta - 2 * Math.PI * 140 / (2.7 * 60 * 0.5)) < 1e-6);
assert.ok(Math.abs(p1.metricas.dentro - Math.PI * Rr * Rr / 1e4) < 0.15, `superficie regada ${p1.metricas.dentro}`);
assert.ok(p1.metricas.sinRegar > 1.5 && p1.metricas.fuera < 0.05, "esquinas sin regar, nada fuera");
assert.ok(Math.abs(R.hazenWilliams(180, 213) * 100 - 0.94) < 0.05, "Hazen-Williams 8\" a 180 m³/h");
// difusor giratorio (más alcance) → pico más bajo y menos escorrentía; suelo arcilloso → más escorrentía
const lento = piv({ temporizador: 15, suelo: R.SUELOS.franco_arcilloso }), pRot = piv({ temporizador: 15, suelo: R.SUELOS.franco_arcilloso, emisor: R.EMISORES_PIVOT.rotator });
assert.ok(pRot.metricas.pluvPico < lento.metricas.pluvPico && pRot.metricas.escorrentia < lento.metricas.escorrentia, `rotator ${pRot.metricas.escorrentia} spray ${lento.metricas.escorrentia}`);
assert.ok(piv({ temporizador: 15, suelo: R.SUELOS.arcilloso }).metricas.escorrentia > lento.metricas.escorrentia);
assert.ok(piv({ temporizador: 100 }).metricas.dosisVuelta < p1.metricas.dosisVuelta);
// recomendación del temporizador para la dosis neta pedida
const rc = p1.metricas.recomendacion;
assert.ok(["temporizador", "vueltas", "maximo"].includes(rc.tipo));
if (rc.tipo === "temporizador") assert.ok(Math.abs(piv({ temporizador: rc.temporizador }).metricas.dosisNeta - 20) < 0.3, "al temporizador recomendado salen 20 mm netos");
assert.strictEqual(piv({ dosis: 1 }).metricas.recomendacion.tipo, "maximo", "1 mm neto no se consigue ni al 100 %");
assert.strictEqual(piv({ dosis: 200 }).metricas.recomendacion.tipo, "vueltas");
assert.ok(p1.metricas.dosisNeta < p1.metricas.dosisVuelta && Math.abs(p1.metricas.dosisNeta - p1.metricas.dosisVuelta * p1.metricas.ea) < 1e-6);
// brazo demasiado largo → riega fuera; sector → menos superficie
assert.ok(piv({ longitud: 220 }).avisos.some(t => /fuera del recinto/.test(t)));
const sec = piv({ sectorDesde: 0, sectorHasta: 180 });
assert.ok(Math.abs(sec.metricas.dentro - p1.metricas.dentro / 2) < 0.2);
assert.ok(R.enSector(90, 0, 180) && !R.enSector(270, 0, 180) && R.enSector(10, 300, 60) && R.enSector(123, 0, 0));
// pendiente sin reguladores → presiones dispares y peor uniformidad
const rel = relieve(0.05), pend5 = new Float32Array(cols * rows).fill(5);
const pSinReg = piv({ regulador: false, presion: 2.5 }, rel, pend5), conReg = piv({ presion: 3 }, rel, pend5);
assert.ok(pSinReg.metricas.cuPresion < conReg.metricas.cuPresion);
assert.ok(R.escorrentiaPase(100, 0.1, 10, 15, 0) > R.escorrentiaPase(100, 0.1, 10, 35, 0));
assert.strictEqual(R.escorrentiaPase(10, 0.5, 5, 15, 0), 0, "lluvia por debajo de la infiltración no escurre");
const mc = R.mejorCentro(anillo, rejilla, relieve(0));
assert.ok(Math.abs(mc.distancia - 150) < 2, `mejor centro a ${mc.distancia} m del borde`);
const rjp = R.aRejilla(piv({ temporizador: 15, suelo: R.SUELOS.arcilloso }), rejilla, 3);
assert.ok(rjp.peso.some(v => v > 0) && rjp.escorre.some(v => v > 0) && rjp.escorre.every(v => v >= 0 && v <= 1));

console.log("riego: todo bien");
