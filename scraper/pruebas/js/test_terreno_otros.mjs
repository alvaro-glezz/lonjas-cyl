// Pruebas de otros sistemas de riego (panel/terreno/otros.js). Uso: node scraper/pruebas/js/test_terreno_otros.mjs
import assert from "assert";
import * as O from "../../../panel/terreno/otros.js";
import * as RG from "../../../panel/terreno/riego.js";
import * as DZ from "../../../panel/terreno/diseno.js";
import * as BL from "../../../panel/terreno/balance.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* Cañón: la uniformidad empeora al separar los pasillos más de lo recomendado */
{
  const base = { Q: 60, radio: 40, vel: 30, viento: 0 };
  const cu = f => O.canon({ ...base, sep: f * 80 }).cu;
  assert.ok(cu(0.75) > 88, `CU a 75 % del diámetro: ${cu(0.75)}`);
  assert.ok(cu(0.8) > 80, `CU a 80 %: ${cu(0.8)}`);
  assert.ok(cu(0.8) > cu(0.9) && cu(0.9) > cu(1), "CU baja al separar más de lo recomendado");
  const r = O.canon({ ...base, sep: 60, infil: 10 });
  cerca(r.dosis, 60 / (30 * 60) * 1000, 1e-9, "dosis = Q/(v·S)");
  cerca(r.horasPorHa, 1e4 / (30 * 60), 1e-9, "horas por hectárea");
  cerca(r.pluvMedia, 60 / (Math.PI * 1600 * 0.75) * 1000, 1e-9, "pluviometría media en 270°");
  assert.ok(r.avisos.some(a => a.includes("infiltración")), "avisa si echa más que la infiltración");
  // separación recomendada según el viento (NRCS)
  assert.strictEqual(O.separacionRecomendada(0), 0.8); assert.strictEqual(O.separacionRecomendada(2), 0.75);
  assert.strictEqual(O.separacionRecomendada(4), 0.7); assert.strictEqual(O.separacionRecomendada(6), 0.55);
  assert.ok(O.canon({ ...base, sep: 70, viento: 5 }).avisos.some(a => a.includes("Pasillos")), "avisa de pasillos demasiado separados con viento");
}

/* Lateral de avance: dosis = Q / (v·L) */
{
  const r = O.lateralAvance({ largoLateral: 400, largoCampo: 800, Q: 150, vel: 1, radio: 6 });
  cerca(r.dosis, 150 / (60 * 400) * 1000, 1e-9, "dosis");
  cerca(r.horasPasada, 800 / 60, 1e-9, "pasada"); cerca(r.ha, 32, 1e-9, "superficie");
  cerca(r.pluvPico, (4 / Math.PI) * (150 / 400) / 12 * 1000, 1e-9, "pluviometría pico elíptica");
}

/* Pivot con esquina: π/4 del cuadrado sin brazo; con el brazo en todas las esquinas, el cuadrado entero */
{
  const r = O.pivotEsquina(300, 0.85);
  cerca(r.pctSin, 78.54, 0.01, "círculo inscrito");
  cerca(r.cuadrado, 36, 1e-9, "cuadrado"); cerca(r.conEsquina, r.circulo + r.ganancia, 1e-9, "suma");
  cerca(O.pivotEsquina(300, 1).pctCon, 100, 1e-9, "esquinas enteras");
  cerca(O.pivotEsquina(300, 1).factorCaudalMax, 2, 1e-9, "radio √2·L: el doble de caudal");
}

/* VRI: sectores con escorrentía piden más velocidad, sin pasar de ×2; sin escorrentía, ×1 */
{
  const nx = 20, ny = 20, N = nx * ny, malla = { nx, ny, celda: 10, x0: -100, y1: 100, dentro: new Uint8Array(N).fill(1), lamina: new Float32Array(N).fill(20), escorre: new Float32Array(N) };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i >= 10 && j < 10) malla.escorre[j * nx + i] = 0.2;   // cuadrante NE
  const v = O.vriPivot(malla, 10);
  const ne = v.filter(x => x.hasta <= 90), so = v.filter(x => x.desde >= 180 && x.hasta <= 270);
  assert.ok(ne.every(x => Math.abs(x.velocidad - 1.25) < 1e-6), "20 % de escorrentía: ×1,25");
  assert.ok(so.every(x => x.velocidad === 1 && x.escorrentia === 0), "sin escorrentía: velocidad normal");
  cerca(v.reduce((s, x) => s + x.celdas, 0), N, 0, "todas las celdas en algún sector");
  malla.escorre.fill(0.9);
  assert.ok(O.vriPivot(malla).every(x => x.velocidad === 2), "tope ×2");
}

/* Kostiakov-Lewis ajustado a Green-Ampt: reproduce la infiltración acumulada en el rango de riego */
{
  const ks = 10, psiDt = 50, k = O.kostiakovDeGreenAmpt(ks, psiDt);
  assert.ok(k.a > 0.05 && k.a < 0.95);
  for (const min of [10, 30, 60, 120, 240]) {
    const Zk = (k.k * Math.pow(min, k.a) + k.f0 * min) * 1000, Zg = k.F(min / 60);
    assert.ok(Math.abs(Zk / Zg - 1) < 0.08, `${min} min: Kostiakov ${Zk.toFixed(1)} mm frente a Green-Ampt ${Zg.toFixed(1)} mm`);
  }
  // Green-Ampt: con el tiempo la tasa tiende a Ks
  const F = k.F, tasa = (F(10.01) - F(10)) / 0.01;
  assert.ok(tasa > ks && tasa < ks * 1.4 && tasa < (F(1.01) - F(1)) / 0.01, `tasa a 10 h ${tasa}`);
}

/* Surcos: balance de volumen cerrado y comportamiento físico */
{
  const kost = O.kostiakovDeGreenAmpt(10, 50);
  const base = { L: 200, S: 0.003, Q0: 1.2, sep: 0.75, n: 0.04, kost, tco: 240, zReq: 60 };
  const r = O.surcos(base);
  assert.ok(r.llega && r.tL > 0 && r.tL < base.tco, `avance ${r.tL}`);
  assert.ok(r.r > 0 && r.r < 1, `exponente del avance ${r.r}`);
  // lo aplicado = infiltrado + escorrentía
  cerca(r.media + r.escorrentia, r.aplicado, r.aplicado * 0.01, "balance de volumen");
  // almacenado + percolación = infiltrado
  cerca(r.almacenado + r.percolacion, r.media, 1e-6, "infiltrado = útil + percolación");
  assert.ok(r.Z[0] >= r.Z[r.Z.length - 1], "el principio recibe más que el final");
  // con el final cerrado no hay escorrentía y se conserva el volumen
  const c = O.surcos({ ...base, cerrado: true });
  assert.strictEqual(c.escorrentia, 0); cerca(c.media, c.aplicado, c.aplicado * 0.01, "cerrado: todo infiltra");
  // más caudal: avance más rápido
  assert.ok(O.surcos({ ...base, Q0: 2 }).tL < r.tL, "más caudal, avance más rápido");
  // con el corte recomendado, el final recibe la dosis
  const rec = O.surcos({ ...base, tco: Math.ceil(r.tcoRecomendado) + 1 });
  assert.ok(rec.adecuado, `corte recomendado ${r.tcoRecomendado}: mínimo ${rec.minimo}`);
  // sin caudal suficiente no llega
  assert.ok(!O.surcos({ ...base, Q0: 0.05, L: 800 }).llega, "caudal mínimo: no llega");
  // Manning: más caudal, más sección
  assert.ok(O.areaNormal(0.002, 0.003, 0.04) > O.areaNormal(0.001, 0.003, 0.04));
}

/* Microaspersión: moja un círculo del radio del emisor y entra en el diseño con su área */
{
  for (const k of ["micro40pc", "micro70", "microdif30"]) { const g = RG.GOTEROS[k]; assert.ok(g.micro && g.radio > 0 && g.qn > 20, k); }
  const clima = BL.climaVariable(5, new Date(Date.UTC(2026, 10, 30)));
  const base = { cultivo: BL.CULTIVOS.vina, suelo: "franco", tipo: "goteo", clima, ea: 0.9 };
  const m = DZ.disenar({ ...base, goteo: { q: 40, radio: 3, marco: { filas: 7, plantas: 6 }, sombra: 0.6 } });
  cerca(m.bulbo.diametro, 6, 1e-9, "diámetro mojado = 2·radio"); assert.ok(m.bulbo.micro);
  const g = DZ.disenar({ ...base, goteo: { q: 4, marco: { filas: 7, plantas: 6 }, sombra: 0.6 } });
  assert.ok(!g.bulbo.micro && g.bulbo.diametro < 2, "gotero: bulbo según suelo");
  assert.ok(m.goteo.emisoresPlanta < g.goteo.emisoresPlanta && m.P > g.P, "el microaspersor necesita menos emisores por árbol");
}

/* Regresiones (fuzzing del 30 nov) */
{
  // el avance «en 0 minutos»: Newton se escapaba y el surco infiltraba más agua de la aplicada
  for (const ks of [2, 10, 40]) {
    const kost = O.kostiakovDeGreenAmpt(ks, 60);
    for (const [L, S, Q0, tco] of [[416, 0.0286, 0.388, 683], [398, 0.0287, 0.12, 298], [100, 0.001, 2, 60]]) {
      const r = O.surcos({ L, S, Q0, sep: 0.72, n: 0.04, kost, tco, zReq: 60 });
      if (!r.llega) { assert.strictEqual(r.tL, Infinity); continue; }
      assert.ok(r.tL > 1, `avance ${r.tL}`);
      assert.ok(r.media <= r.aplicado * 1.001 + 1e-9 && r.ea <= 100.001 && r.du >= 0 && r.du <= 100.001, JSON.stringify({ L, S, Q0, tco, m: r.media, a: r.aplicado, ea: r.ea }));
      cerca(r.media + r.escorrentia, r.aplicado, r.aplicado * 0.01 + 1e-9, "balance");
    }
  }
  const no = O.surcos({ L: 800, S: 0.001, Q0: 0.05, sep: 0.75, n: 0.04, kost: O.kostiakovDeGreenAmpt(40, 60), tco: 240, zReq: 60 });
  assert.ok(!no.llega && !Object.values(no).some(v => Number.isNaN(v)), "no llega, sin NaN");
  // cañón con pasillos mucho más anchos que su alcance: CU acotado a 0 y aviso de franjas secas
  const c = O.canon({ Q: 80, radio: 16, sep: 90, vel: 48, viento: 4.5 });
  assert.strictEqual(c.cu, 0); assert.ok(c.avisos.some(x => x.includes("sin regar")));
}

console.log("otros sistemas: OK");
