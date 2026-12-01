// Pruebas del catálogo de emisores con datos de fabricante (bloque 4). Uso: node scraper/pruebas/js/test_terreno_emisores.mjs
import assert from "assert";
import * as R from "../../../panel/terreno/riego.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Aspersores con tabla de Rain Bird 48H */
const a437 = R.ASPERSORES.rb48_437;
assert.ok(a437 && a437.tabla.length === 10);
for (const [bar, q, r] of a437.tabla) { const x = R.aspersorA(a437, bar * R.BAR); cerca(x.q, q, 1e-9, `48H 4,37 q ${bar}`); cerca(x.r, r, 1e-9, `48H 4,37 r ${bar}`); }
cerca(R.aspersorA(a437, 3.25 * R.BAR).q, (1630 + 1720) / 2, 1e-6, "interpolación a media presión");
for (const [k, a] of Object.entries(R.ASPERSORES).filter(([k]) => k.startsWith("rb48_"))) {
  for (let i = 1; i < a.tabla.length; i++) assert.ok(a.tabla[i][0] > a.tabla[i - 1][0] && a.tabla[i][1] > a.tabla[i - 1][1] && a.tabla[i][2] >= a.tabla[i - 1][2], `${k} creciente`);
  // fuera de la tabla sigue creciendo de forma continua
  const bajo = R.aspersorA(a, (a.tabla[0][0] - 0.3) * R.BAR), borde = R.aspersorA(a, a.tabla[0][0] * R.BAR);
  assert.ok(bajo.q < borde.q && bajo.r <= borde.r);
  cerca(R.aspersorA(a, a.tabla.at(-1)[0] * R.BAR).q, a.tabla.at(-1)[1], 1e-9, `${k} extremo`);
  assert.strictEqual(a.pmax, 5.5); assert.ok(a.fuente);
}
// más boquilla, más caudal a la misma presión
assert.ok(R.aspersorA(R.ASPERSORES.rb48_397, 3.4 * R.BAR).q < R.aspersorA(R.ASPERSORES.rb48_556, 3.4 * R.BAR).q);
// los genéricos siguen con sus leyes
cerca(R.aspersorA(R.ASPERSORES.imp44, 3.5 * R.BAR).q, 1580, 1e-9, "genérico");

/* Goteros con K y x de ficha */
const u16 = R.GOTEROS.uniram16;
for (const bar of [0.5, 1, 2, 4]) cerca(R.goteroA(u16, bar * R.BAR), 1.6, 1e-12, `UniRam autocompensante a ${bar} bar`);
assert.ok(R.goteroA(u16, 0.3 * R.BAR) < 1.6, "por debajo de 0,5 bar ya no compensa");
cerca(R.goteroA(R.GOTEROS.slx22, R.BAR), 0.780 * R.BAR ** 0.45, 1e-9, "Streamline X: q = K·H^x");
cerca(R.goteroA(R.GOTEROS.slx22, R.BAR), 2.2, 0.03, "Streamline X 2,2 l/h a 1 bar");
cerca(R.goteroA(R.GOTEROS.slx28, R.BAR), 2.8, 0.03, "Streamline X 2,8 l/h a 1 bar");
// T-Tape: x = 0,5; un emisor de 1,35 l/h a 1 bar da ≈ 1,0 l/h a 0,55 bar → 30 cm: ≈ 340 l/h por 100 m (referencia 508-30-340)
const tt = { ...R.GOTEROS.ttape10, qn: 1.35 };
cerca(R.goteroA(tt, 0.55 * R.BAR) * 100 / 0.3, 340, 340 * 0.03, "T-Tape 508-30-340");
for (const g of Object.values(R.GOTEROS)) assert.ok(g.hmin < g.hmax && g.cv > 0 && g.cv < 0.1 && g.qn > 0);

/* Pérdidas locales (KD) y validación contra la tabla de longitudes máximas de Netafim (UniRam AS, 16009, 0,5 m, llano):
   la longitud a la que el último gotero baja a 0,5 bar coincide con la del fabricante con menos de un 2 % de diferencia */
const tubo = R.TUBOS.goteo.n16009;
const tramo = L => ({ entrada: { z: 0 }, emisores: Array.from({ length: Math.round(L / 0.5) }, (_, i) => ({ d: (i + 1) * 0.5, z: 0 })) });
function longitudMaxima(entradaBar, gotero) {
  let a = 10, b = 800;
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2, r = R.resolverTramo(tramo(m), entradaBar * R.BAR, tubo.di, H => R.goteroA(gotero, H), 1.15, 400, 1e-6, { kd: tubo.kd });
    if (Math.min(...r.H) >= 0.5 * R.BAR) a = m; else b = m;
  }
  return a;
}
for (const [bar, l16, l23] of [[1.0, 124, 98], [2.0, 181, 143], [3.0, 216, 171], [4.0, 243, 192]]) {
  cerca(longitudMaxima(bar, R.GOTEROS.uniram16) / l16, 1, 0.02, `1,6 l/h a ${bar} bar`);
  cerca(longitudMaxima(bar, R.GOTEROS.uniram23) / l23, 1, 0.02, `2,3 l/h a ${bar} bar`);
}
// el KD cuenta: sin él (y sin mayorar) el lateral llegaría más lejos
{
  const t = tramo(150), f = H => R.goteroA(u16, H);
  const con = R.resolverTramo(t, R.BAR, tubo.di, f, 1.15, 400, 1e-6, { kd: 1.3 }), sin = R.resolverTramo(t, R.BAR, tubo.di, f, 1, 400, 1e-6);
  assert.ok(Math.min(...con.H) < Math.min(...sin.H));
  const agrupado = R.resolverTramo({ entrada: { z: 0 }, emisores: Array.from({ length: 150 }, (_, i) => ({ d: (i + 1), z: 0 })) }, R.BAR, tubo.di, H => 2 * f(H), 1.15, 400, 1e-6, { kd: 1.3, porEmisor: 2 });
  cerca(Math.min(...agrupado.H), Math.min(...con.H), 0.15, "agrupar de 2 en 2 da casi lo mismo");
}

/* Carta de boquillas del pivot */
const H = 1.4 * R.BAR;
cerca(R.caudalBoquilla(36, H), 2294, 5, "#36 a 1,4 bar (≈ 10 gpm)");
cerca(R.numeroBoquilla(R.caudalBoquilla(27.3, H), H), 27.3, 1e-9, "número de boquilla inverso");
assert.ok(Math.abs(R.caudalBoquilla(20, 4 * H) / R.caudalBoquilla(20, H) - 2) < 1e-12, "caudal ∝ √H");
const L = 400, Rr = 405, Q = 0.9 * Math.PI * Rr * Rr / 1e4 * 3.6;
const c = R.cartaBoquillas(L, Rr, Q, H, 3, 14);
cerca(c.qNecesario, Q * (L * L) / (Rr * Rr), 1e-6, "lo necesario es el caudal del brazo sin el cañón");
assert.ok(c.salidas.every(x => x.n >= 14 && x.n <= 50 && Number.isInteger(x.n)));
assert.ok(c.salidas[1].r - c.salidas[0].r > 3 && c.salidas.at(-1).r - c.salidas.at(-2).r === 3, "cerca del centro las salidas se separan; en el extremo, cada 3 m");
assert.ok(c.errorMax < 0.08, `redondeo ${c.errorMax}`);
for (let i = 1; i < c.salidas.length; i++) assert.ok(c.salidas[i].r > c.salidas[i - 1].r);
cerca(c.qReal / c.qNecesario, 1, 0.01, "la carta entrega en conjunto lo necesario");
// boquillas mayores que #50: aviso
assert.ok(R.cartaBoquillas(L, Rr, Q * 4, 0.7 * R.BAR, 6, 10).sobreMax > 0);
// factor de la carta: media 1 pesada por superficie y cerca de 1 en el brazo
const f = R.factorCarta(c, L, 10.7, Rr);
let s = 0, p = 0; f.forEach((x, k) => { const r = k / (f.length - 1) * L; s += x * r; p += r; });
cerca(s / p, 1, 1e-9, "media pesada");
assert.ok(f.slice(10).every(x => x > 0.85 && x < 1.15), "fuera del centro, ±15 %");

/* El pivot lleva la carta en sus resultados */
const lat = 41.65, lon = -4.72, dLat = 900 / 110574, dLon = 900 / (111320 * Math.cos(lat * Math.PI / 180));
const anillo = [[lon, lat], [lon + dLon, lat], [lon + dLon, lat + dLat], [lon, lat + dLat]];
const rejilla = { cols: 60, rows: 60, caja: [lon - dLon * 0.05, lat - dLat * 0.05, lon + dLon * 1.05, lat + dLat * 1.05] };
const h = new Float32Array(3600).fill(800), pend = new Float32Array(3600).fill(1);
const piv = R.simularPivot(anillo, rejilla, h, pend, { emisor: R.EMISORES_PIVOT.rotator, longitud: 400, canon: false, sectorDesde: 0, sectorHasta: 0,
  caudalEsp: 0.9, velocidad: 2.7, temporizador: 50, tubo: R.TUBOS_PIVOT.t8, presion: 3.0, regulador: true, viento: 0, nocturno: true,
  suelo: R.SUELOS.franco, dosis: 20, toma: [lon + dLon / 2, lat + dLat / 2], sepSalidas: 3 });
assert.ok(piv.metricas.carta.salidas > 100 && piv.metricas.carta.nMin >= 14 && piv.metricas.cu > 80, `CU ${piv.metricas.cu}`);
for (const e of Object.values(R.EMISORES_PIVOT)) assert.ok(e.boquillaMin >= 10 && e.radio > 0 && e.preg > 0);

console.log("emisores: todo bien");
