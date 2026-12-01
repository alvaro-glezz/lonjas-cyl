// Pruebas de entregables (panel/terreno/entregables.js). Uso: node scraper/pruebas/js/test_terreno_entregables.mjs
import assert from "assert";
import * as N from "../../../panel/terreno/entregables.js";

const cerca = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} ≠ ${b}`);

/* UTM ETRS89: valores de PROJ (pyproj 3.8, EPSG:4258 → 258zz) */
for (const [lon, lat, zona, x, y] of [
  [-3.7038, 40.4168, 30, 440290.4581, 4474257.3819], [-5.6635, 40.9701, 30, 275882.9031, 4538854.7355],
  [-8.5, 42.88, 29, 540833.4343, 4747610.38], [2.17, 41.39, 31, 430608.4966, 4582384.5609], [-4.7, 41.65, 30, 358438.7156, 4612313.2163]]) {
  const u = N.utm(lon, lat);
  assert.strictEqual(u.zona, zona); cerca(u.x, x, 0.001, `X ${lon},${lat}`); cerca(u.y, y, 0.001, `Y ${lon},${lat}`);
}
cerca(N.utm(-8.5, 42.88, 30).x, 50781.224, 0.001, "huso forzado");

const capas = {
  parcela: [[-4.70, 41.65], [-4.69, 41.65], [-4.69, 41.66], [-4.70, 41.66]], toma: [-4.695, 41.655],
  puntos: [{ lon: -4.696, lat: 41.654, capa: "aspersor", props: { presion_bar: 3.5 } }, { lon: -4.694, lat: 41.656, capa: "ventosa", props: { motivo: "punto alto" } }],
  lineas: [{ coords: [[-4.695, 41.655], [-4.693, 41.655]], capa: "sector1", props: { nombre: "Terciaria <1>" } }, { coords: [[-4.695, 41.655]], capa: "sector2", props: {} }],
  poligonos: [],
};

/* GeoJSON: polígono cerrado y líneas de un solo punto descartadas */
{
  const g = N.geojson(capas, { nombre: "Prueba" });
  assert.strictEqual(g.type, "FeatureCollection");
  const pol = g.features.find(f => f.properties.capa === "parcela").geometry.coordinates[0];
  assert.deepStrictEqual(pol[0], pol[pol.length - 1], "anillo cerrado");
  assert.strictEqual(pol.length, 5);
  assert.strictEqual(g.features.filter(f => f.geometry.type === "LineString").length, 1, "línea de un punto fuera");
  assert.strictEqual(g.features.filter(f => f.geometry.type === "Point").length, 3, "toma y dos puntos");
  JSON.parse(JSON.stringify(g));
}

/* KML: bien formado y con el texto escapado */
{
  const k = N.kml(capas, { nombre: "Riego & pruebas" });
  assert.ok(k.startsWith("<?xml") && k.includes("<kml") && k.trim().endsWith("</kml>"));
  assert.ok(k.includes("Riego &amp; pruebas") && k.includes("Terciaria &lt;1&gt;") && !k.includes("<1>"));
  const abre = (k.match(/<Placemark>/g) || []).length, cierra = (k.match(/<\/Placemark>/g) || []).length;
  assert.strictEqual(abre, cierra);
  assert.ok(k.includes("-4.7,41.65,0"), "lon,lat,alt");
}

/* DXF R12: secciones, capas, entidades en UTM y solo ASCII */
{
  const d = N.dxf(capas, { nombre: "Parcela Ñandú" });
  const t = d.texto, l = t.split("\r\n");
  assert.strictEqual(d.zona, 30); assert.strictEqual(d.epsg, 25830);
  assert.ok(/^[\x20-\x7E\r\n]*$/.test(t), "solo ASCII");
  assert.strictEqual(l[l.length - 2], "EOF");
  for (const s of ["HEADER", "TABLES", "ENTITIES"]) assert.ok(t.includes(`SECTION\r\n2\r\n${s}\r\n`), s);
  for (const c of ["PARCELA", "TOMA", "ASPERSORES", "VENTOSAS", "SECTOR1"]) assert.ok(l.includes(c), `capa ${c}`);
  assert.ok(!l.includes("SECTOR2"), "la línea de un punto no crea capa con dibujo"); 
  assert.ok(t.includes("Parcela Nandu"), "texto sin acentos");
  // el primer vértice de la parcela, en UTM
  const u = N.utm(-4.70, 41.65, 30), i = l.indexOf("VERTEX");
  cerca(Number(l[i + 4]), u.x, 0.001, "X del vértice"); cerca(Number(l[i + 6]), u.y, 0.001, "Y del vértice");
  // pares código-valor: número par de líneas antes de EOF
  assert.strictEqual((l.length - 1) % 2, 0);
}

/* Cuaderno */
{
  const anillo = capas.parcela;
  assert.strictEqual(N.idParcela(anillo), N.idParcela(anillo.map(p => [p[0] + 1e-7, p[1]])), "estable ante redondeos");
  assert.notStrictEqual(N.idParcela(anillo), N.idParcela(anillo.map(p => [p[0] + 1e-3, p[1]])));
  const reg = [N.registroValido({ fecha: "2025-07-01", sector: "S1", ha: 2, m3: 600, horas: 5 }), N.registroValido({ fecha: "2025-07-01", sector: "S2", ha: 2, m3: 400 }),
    N.registroValido({ fecha: "2025-07-04", ha: 4, m3: 1200, nota: 'con "comillas"' })];
  const d = N.riegosPorDia(reg, 4);
  cerca(d["2025-07-01"], 25, 1e-9, "1000 m³ en 4 ha = 25 mm"); cerca(d["2025-07-04"], 30, 1e-9, "30 mm");
  const csv = N.csvCuaderno(reg, { superficie: 4 });
  assert.ok(csv.startsWith("﻿") && csv.includes("Fecha;Sector o zona"));
  assert.ok(csv.includes('2025-07-01;"S1";2;5;600;30;""'), csv);
  assert.ok(csv.includes('"con ""comillas"""'));
  assert.ok(csv.includes("Total;;;5;2200;55;"));
  assert.throws(() => N.registroValido({ fecha: "", ha: 1, m3: 1 }), /fecha/);
  assert.throws(() => N.registroValido({ fecha: "2025-07-01", ha: 1, m3: 0 }), /metros cúbicos/);
  assert.throws(() => N.registroValido({ fecha: "2025-07-01", ha: 0, m3: 5 }), /superficie/);
}

/* Proyectos */
{
  const ok = { version: N.VERSION_PROYECTO, anillo: capas.parcela, campos: {} };
  assert.strictEqual(N.proyectoValido(ok), ok);
  assert.throws(() => N.proyectoValido({ ...ok, version: 99 }), /versión/);
  assert.throws(() => N.proyectoValido({ ...ok, anillo: [[1, 2]] }), /contorno/);
  assert.throws(() => N.proyectoValido({ ...ok, anillo: [[-74, 40.7], [-74, 40.8], [-73.9, 40.8]] }), /fuera de España/);
  assert.throws(() => N.proyectoValido(null));
}

console.log("entregables: OK");
