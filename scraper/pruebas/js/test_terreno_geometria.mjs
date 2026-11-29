// Pruebas de la geometría y el análisis del terreno (panel/terreno). Uso: node scraper/pruebas/js/test_terreno_geometria.mjs
import assert from "assert";
import * as G from "../../../panel/terreno/geometria.js";
import * as A from "../../../panel/terreno/analisis.js";
import { ProveedorSimulado } from "../../../panel/terreno/proveedor.js";

/* Área: un cuadrado de ~100 × 100 m en Valladolid ≈ 1 ha */
const lat = 41.65, dLat = 100 / 110574, dLon = 100 / (111320 * Math.cos(lat * Math.PI / 180));
const cuadrado = [[-4.72, lat], [-4.72 + dLon, lat], [-4.72 + dLon, lat + dLat], [-4.72, lat + dLat]];
assert.ok(Math.abs(G.area(cuadrado) - 10000) < 150, `área ${G.area(cuadrado)}`);
assert.ok(Math.abs(G.perimetro(cuadrado) - 400) < 3);
assert.strictEqual(G.formatoArea(10000), "1 ha");
assert.strictEqual(G.formatoArea(950), "950 m²");

/* Validación */
assert.match(G.validar(cuadrado.slice(0, 2)), /al menos 3/);
assert.strictEqual(G.validar(cuadrado), "");
const pajarita = [cuadrado[0], cuadrado[2], cuadrado[1], cuadrado[3]];
assert.ok(G.autointersecta(pajarita)); assert.match(G.validar(pajarita), /se cruzan/);
assert.match(G.validar(cuadrado.map(([x, y]) => [-4.72 + (x + 4.72) / 20, lat + (y - lat) / 20])), /pequeña/);
assert.match(G.validar(cuadrado.map(([x, y]) => [-4.72 + (x + 4.72) * 60, lat + (y - lat) * 60])), /grande/);
assert.match(G.validar([[0, 0], [NaN, 1], [1, 1]]), /no válidas/);
assert.ok(G.dentro([-4.72 + dLon / 2, lat + dLat / 2], cuadrado)); assert.ok(!G.dentro([-4.71, lat], cuadrado));

/* Malla y análisis sobre el relieve simulado (determinista) */
const caja = G.caja(cuadrado, 0.06), { cols, rows } = G.tamanoMalla(caja);
assert.ok(cols >= 8 && cols <= 256 && rows >= 8 && rows <= 256);
const prov = new ProveedorSimulado();
const r1 = await prov.elevacion(caja, cols, rows), r2 = await prov.elevacion(caja, cols, rows);
assert.deepStrictEqual(r1.alturas, r2.alturas); assert.strictEqual(r1.simulado, true);
r1.alturas[3] = null;                                            // un hueco se rellena
const h = A.alturasLlenas(r1), masc = G.mascara(r1, cuadrado);
assert.ok(Number.isFinite(h[3]));
assert.ok(masc.some(Boolean) && !masc.every(Boolean));
const pend = A.pendientes(h, r1), st = A.estadisticas(r1, h, masc, pend);
assert.ok(st.min <= st.media && st.media <= st.max && st.desnivel >= 0 && st.pendienteMedia >= 0);
const paso = A.pasoCurvas(st.desnivel), cv = A.curvas(r1, h, masc, paso);
assert.ok(cv.menores.length + cv.mayores.length > 0);
for (const [[la1, lo1], [la2, lo2]] of cv.menores.slice(0, 50)) assert.ok([la1, lo1, la2, lo2].every(Number.isFinite));
const d = A.drenaje(r1, h, masc);
for (let k = 0; k < h.length; k++) if (d.baja[k] >= 0) assert.ok(h[d.baja[k]] < h[k]);   // el agua siempre baja
const totalDentro = masc.reduce((s, v) => s + v, 0);
assert.ok(Math.max(...d.acum) <= totalDentro);
assert.ok(Array.isArray(A.puntosBajos(r1, h, masc, d)));
assert.throws(() => A.alturasLlenas({ cols: 2, rows: 2, alturas: [null, null, null, null] }));
assert.deepStrictEqual(A.colorElevacion(0), [44, 123, 182]); assert.deepStrictEqual(A.colorElevacion(2), [165, 0, 38]);

/* Rampa en V: el agua debe juntarse en la vaguada central */
const v = { cols: 21, rows: 21, caja, alturas: [] };
for (let j = 0; j < 21; j++) for (let i = 0; i < 21; i++) v.alturas.push(100 + Math.abs(i - 10) * 2 + (20 - j) * 0.5);
const hv = A.alturasLlenas(v), mv = new Uint8Array(441).fill(1), dv = A.drenaje(v, hv, mv);
let mayor = 0; for (let k = 1; k < 441; k++) if (dv.acum[k] > dv.acum[mayor]) mayor = k;
assert.strictEqual(mayor % 21, 10);
console.log("terreno geometría: todo bien");

/* Simplificación: un rectángulo con 400 puntos alineados queda en 4 y conserva el área */
const lleno = [];
for (let k = 0; k < 100; k++) lleno.push([-4.72 + dLon * k / 100, lat]);
for (let k = 0; k < 100; k++) lleno.push([-4.72 + dLon, lat + dLat * k / 100]);
for (let k = 0; k < 100; k++) lleno.push([-4.72 + dLon * (1 - k / 100), lat + dLat]);
for (let k = 0; k < 100; k++) lleno.push([-4.72, lat + dLat * (1 - k / 100)]);
const simple = G.paraEditar(lleno);
assert.ok(simple.length <= 6, `quedan ${simple.length}`);
assert.ok(Math.abs(G.area(simple) - G.area(lleno)) < 20);
assert.ok(!G.autointersecta(simple));
console.log("simplificación: todo bien");
