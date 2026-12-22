// Pruebas de /api/terreno y sus lectores (sin red). Uso: node scraper/pruebas/js/test_terreno_api.js
"use strict";
const assert = require("assert");
const path = require("path");
const zlib = require("zlib");
const raiz = path.resolve(__dirname, "../../../api");
const T = require(path.join(raiz, "_terreno.js"));
const api = require(path.join(raiz, "terreno.js"));

/* TIFF de una banda float32, en tiras, sin comprimir o con deflate */
function tiff(cols, rows, vals, deflate = false) {
  const datos = Buffer.alloc(cols * rows * 4);
  vals.forEach((v, i) => datos.writeFloatLE(v, i * 4));
  const tira = deflate ? zlib.deflateSync(datos) : datos;
  const entradas = [[256, 3, 1, cols], [257, 3, 1, rows], [258, 3, 1, 32], [259, 3, 1, deflate ? 8 : 1], [273, 4, 1, 0],
    [277, 3, 1, 1], [278, 3, 1, rows], [279, 4, 1, tira.length], [339, 3, 1, 3]];
  const ifd = 8, tamIfd = 2 + entradas.length * 12 + 4, off = ifd + tamIfd;
  const b = Buffer.alloc(off + tira.length);
  b.write("II", 0, "latin1"); b.writeUInt16LE(42, 2); b.writeUInt32LE(ifd, 4); b.writeUInt16LE(entradas.length, ifd);
  entradas.forEach(([tag, tipo, n, v], i) => {
    const e = ifd + 2 + i * 12;
    b.writeUInt16LE(tag, e); b.writeUInt16LE(tipo, e + 2); b.writeUInt32LE(n, e + 4);
    const valor = tag === 273 ? off : v;
    if (tipo === 3) b.writeUInt16LE(valor, e + 8); else b.writeUInt32LE(valor, e + 8);
  });
  tira.copy(b, off);
  return b;
}

(async () => {
  /* Lectores */
  const asc = T.leerAsc("ncols 3\nnrows 2\nxllcorner -4.7\nyllcorner 41.6\ncellsize 0.0001\nNODATA_value -9999\n700 701 702\n703 -9999 705\n");
  assert.deepStrictEqual([asc.cols, asc.rows, asc.valores[5], asc.nodata], [3, 2, 705, -9999]);
  assert.throws(() => T.leerAsc("hola"));
  const r = T.rejillaRespuesta(asc, [-4.7, 41.6, -4.6, 41.7], "prueba");
  assert.strictEqual(r.alturas[4], null); assert.strictEqual(r.alturas[0], 700);
  for (const def of [false, true]) {
    const t = T.leerTiff(tiff(4, 3, [...Array(12).keys()].map(i => 800 + i / 2), def));
    assert.deepStrictEqual([t.cols, t.rows, t.valores[11]], [4, 3, 805.5]);
  }
  assert.throws(() => T.leerTiff(Buffer.from("no soy un tiff ni de lejos")));
  assert.deepStrictEqual(T.leerCaja("-4.73,41.64,-4.71,41.66"), [-4.73, 41.64, -4.71, 41.66]);
  assert.strictEqual(T.leerCaja("-4.9,41.6,-4.7,41.7"), null);          // > 5 km
  assert.strictEqual(T.leerCaja("2,41,1,42"), null);
  assert.strictEqual(T.leerCaja("10,41,10.01,41.01"), null);            // fuera de España
  assert.deepStrictEqual(T.leerReferencia("47:900:0:0:1:23:1"), [47, 900, 0, 0, 1, 23, 1]);
  assert.strictEqual(T.leerReferencia("47:900:0:0:1:23"), null);
  assert.strictEqual(T.leerReferencia("99:1:0:0:1:1:1"), null);
  const w = T.leerWkt("MULTIPOLYGON(((0 0,1 0,1 1,0 1,0 0)),((5 5,9 5,9 9,5 9,5 5)))");
  assert.strictEqual(w.length, 2);

  /* SIGPAC: GeoJSON, lista con WKT y coordenadas al revés */
  const anillo = [[-4.72, 41.65], [-4.71, 41.65], [-4.71, 41.66], [-4.72, 41.66], [-4.72, 41.65]];
  const props = { provincia: 47, municipio: 900, agregado: 0, zona: 0, poligono: 1, parcela: 23, recinto: 1, uso_sigpac: "TA<b>", superficie: 1.52, pendiente_media: 13 };
  let rec = T.normalizarSigpac({ type: "FeatureCollection", features: [{ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [anillo] } }] });
  assert.strictEqual(rec.length, 1); assert.strictEqual(rec[0].anillo.length, 4); assert.strictEqual(rec[0].uso, "TAb");
  rec = T.normalizarSigpac([{ ...props, wkt: "POLYGON((41.65 -4.72,41.65 -4.71,41.66 -4.71,41.65 -4.72))" }]);
  assert.deepStrictEqual(rec[0].anillo[0], [-4.72, 41.65]);
  assert.strictEqual(T.normalizarSigpac({ type: "FeatureCollection", features: [{ properties: props, geometry: null }] }).length, 0);
  assert.strictEqual(T.normalizarSigpac("basura").length, 0);

  /* La función: contraseña, validación y servicios simulados */
  const pedidas = [];
  const hashInv = new Map();                       // Upstash simulado para las claves creadas desde Telegram
  global.fetch = async (url, op = {}) => {
    if (String(url) === "https://redis.example") {
      const [c, k, f, v] = JSON.parse(op.body); const h = k === "terreno:invitados" ? hashInv : new Map();
      const result = c === "HGET" ? (h.get(f) ?? null) : c === "HSET" ? (h.set(f, v), 1) : c === "HDEL" ? (h.delete(f), 1) : c === "HGETALL" ? [...h].flat() : null;
      return { ok: true, json: async () => ({ result }) };
    }
    const u = new URL(url); pedidas.push(u);
    const resp = (estado, tipo, cuerpo) => ({ ok: estado < 400, status: estado, headers: { get: () => tipo }, arrayBuffer: async () => Buffer.from(cuerpo) });
    if (u.hostname === "sigpac-hubcloud.es") return resp(200, "application/json", JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [anillo] } }] }));
    if (u.hostname === "servicios.idee.es") {
      if (u.searchParams.get("FORMAT") === "application/asc") return resp(200, "application/xml", "<ServiceExceptionReport/>");
      return resp(200, "image/tiff", tiff(2, 2, [700, 701, 702, 703]));
    }
    if (u.hostname === "www.ign.es") return resp(200, "image/jpeg", "\xff\xd8jpeg");
    if (u.hostname === "maps.isric.org") {
      if (globalThis.SG_VACIO) return resp(200, "image/tiff", tiff(3, 3, new Array(9).fill(0)));
      const prop = /map\/(\w+)\.map/.exec(u.search)[1], v = { clay: 250, sand: 400, soc: 120, cfvo: 80 }[prop];
      return resp(200, "image/tiff", tiff(3, 3, [v, v, v, v, v, v, v, v, 0]));
    }
    if (u.hostname === "archive-api.open-meteo.com" && u.searchParams.get("hourly")) {
      // verano: de día 4 m/s del noroeste (sopla hacia el sureste), de noche 1,5 m/s
      const time = [], v = [], d = [];
      for (let k = 0; k < 92 * 24; k++) { const h = k % 24; time.push(`2025-06-01T${String(h).padStart(2, "0")}:00`); v.push(h >= 9 && h <= 19 ? 4 : 1.5); d.push(315); }
      return resp(200, "application/json", JSON.stringify({ hourly: { time, wind_speed_10m: v, wind_direction_10m: d } }));
    }
    if (u.hostname === "api.open-meteo.com") return resp(200, "application/json", JSON.stringify({ latitude: 41.65, longitude: -4.72,
      daily: { time: ["2026-11-29", "2026-11-30"], et0_fao_evapotranspiration: [1.1, 0.9], precipitation_sum: [0, 4.2], wind_speed_10m_max: [3.33, 7] } }));
    if (u.hostname === "re.jrc.ec.europa.eu") return resp(200, "application/json", JSON.stringify({ inputs: { mounting_system: { fixed: { slope: { value: 36 }, azimuth: { value: -2 } } } },
      outputs: { monthly: { fixed: [2.74, 3.86, 4.36, 4.64, 4.98, 5.08, 5.46, 5.42, 4.96, 4.07, 3.04, 2.65].map((E_d, i) => ({ month: 12 - i, E_d })).reverse() }, totals: { fixed: { E_y: 1560.09 } } } }));
    if (u.hostname === "servicio.mapa.gob.es") {
      if (u.pathname.endsWith("/cifrarCadena")) return resp(200, "application/json", JSON.stringify("CIFRADO" + u.searchParams.get("cadena").length));
      if (u.pathname.endsWith("/obtenerToken")) return resp(200, "application/json", JSON.stringify("tok123"));
      if (u.pathname.endsWith("/Info/ESTACIONES")) return resp(200, "application/json", JSON.stringify({ datos: [
        { Estacion: "Valladolid", Codigo: "VA01", Longitud: "044300000W", Latitud: "413900000N", Altitud: 690 },
        { Estacion: "Lejana", Codigo: "SO01", Longitud: "022800000W", Latitud: "414600000N" }], MensajeRespuesta: null }));
      if (u.pathname.endsWith("/Datos/Diarios/ESTACION")) return resp(200, "application/json", JSON.stringify({ datos: [
        { Fecha: "2025-06-01T00:00:00", EtPMon: 5.5, Precipitacion: 0 }, { Fecha: "2025-06-02T00:00:00", EtPMon: 6.1, Precipitacion: 2.4 },
        { Fecha: "2025-06-03T00:00:00", EtPMon: 6.4, Precipitacion: 0 }], MensajeRespuesta: null }));
    }
    if (u.hostname === "archive-api.open-meteo.com") return resp(200, "application/json", JSON.stringify({ latitude: 41.65, longitude: -4.72,
      daily: { time: ["2025-06-01", "2025-06-02", "2025-06-03"], et0_fao_evapotranspiration: [5.12, null, 6.3], precipitation_sum: [0, 12.4, -3] } }));
    throw new Error("host inesperado " + u.hostname);
  };
  const llamar = (query, clave = "c".repeat(16), metodo = "GET") => new Promise(resolve => {
    const res = { _s: 200, _h: {}, setHeader(k, v) { this._h[k] = v; }, status(s) { this._s = s; return this; },
      json(j) { resolve({ s: this._s, j, h: this._h }); return this; }, send(b) { resolve({ s: this._s, b, h: this._h }); return this; } };
    api({ method: metodo, headers: { authorization: "Bearer " + clave }, query }, res);
  });
  process.env.TERRENO_CERRADO = "1";                                    // modo cerrado (con clave), como antes del 22 dic
  delete process.env.PANEL_CLAVE;
  assert.strictEqual((await llamar({ accion: "recinto" }, "")).s, 503);
  assert.strictEqual((await llamar({ accion: "recinto" })).s, 401);
  process.env.PANEL_CLAVE = "c".repeat(16);
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.7", lat: "41.6" }, "otra-clave-larga")).s, 401);
  assert.strictEqual(pedidas.length, 0);                                 // sin contraseña no se llama a nadie
  assert.strictEqual((await llamar({}, undefined, "POST")).s, 405);
  assert.strictEqual((await llamar({ accion: "recinto", lon: "2", lat: "60" })).s, 400);
  let x = await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" });
  assert.strictEqual(x.s, 200); assert.strictEqual(x.j.recintos[0].ref.parcela, 23);
  assert.match(pedidas.at(-1).pathname, /recinfobypoint\/4258\/-4\.7150000\/41\.6550000\.geojson$/);
  x = await llamar({ accion: "referencia", ref: "47-900-0-0-1-23-1" });
  assert.strictEqual(x.s, 200); assert.match(pedidas.at(-1).pathname, /recinfo\/47\/900\/0\/0\/1\/23\/1\.geojson$/);
  assert.strictEqual((await llamar({ accion: "referencia", ref: "x" })).s, 400);
  x = await llamar({ accion: "mdt", caja: "-4.72,41.65,-4.71,41.66", cols: "2", rows: "2" });
  assert.strictEqual(x.s, 400);                                          // malla demasiado pequeña
  x = await llamar({ accion: "mdt", caja: "-4.72,41.65,-4.71,41.66", cols: "20", rows: "20" });
  assert.strictEqual(x.s, 200); assert.deepStrictEqual(x.j.alturas, [700, 701, 702, 703]); assert.match(x.j.fuente, /MDT05/);
  x = await llamar({ accion: "orto", caja: "-4.72,41.65,-4.71,41.66", ancho: "512", alto: "512" });
  assert.strictEqual(x.s, 200); assert.strictEqual(x.h["Content-Type"], "image/jpeg"); assert.ok(Buffer.isBuffer(x.b));
  assert.strictEqual((await llamar({ accion: "orto", caja: "-4.72,41.65,-4.71,41.66", ancho: "99999", alto: "5" })).s, 400);
  x = await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2025-06-01", hasta: "2025-06-03" });
  assert.strictEqual(x.s, 200); assert.deepStrictEqual(x.j.fechas, ["2025-06-01", "2025-06-02", "2025-06-03"]);
  assert.deepStrictEqual(x.j.et0, [5.12, null, 6.3]); assert.deepStrictEqual(x.j.lluvia, [0, 12.4, null], "valores imposibles → hueco");
  assert.strictEqual(pedidas.at(-1).searchParams.get("daily"), "et0_fao_evapotranspiration,precipitation_sum");
  assert.strictEqual((await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2025-02-30", hasta: "2025-06-03" })).s, 400, "30 de febrero");
  assert.strictEqual((await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2023-01-01", hasta: "2025-06-03" })).s, 400, "más de 400 días");
  assert.strictEqual((await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2099-01-01", hasta: "2099-02-01" })).s, 400, "futuro");
  x = await llamar({ accion: "historico", lon: "-4.72", lat: "41.65", anos: "20" });
  assert.strictEqual(x.s, 200); assert.match(pedidas.at(-1).searchParams.get("start_date"), /^\d{4}-01-01$/);
  assert.strictEqual((await llamar({ accion: "historico", lon: "-4.72", lat: "41.65", anos: "50" })).s, 400);
  assert.deepStrictEqual(T.rangoAños(20, new Date(Date.UTC(2026, 10, 30))), ["2006-01-01", "2025-12-31"]);
  assert.deepStrictEqual(T.rangoAños(3, new Date(Date.UTC(2026, 0, 3))), ["2022-01-01", "2024-12-31"], "a primeros de enero el año pasado aún no está completo");
  assert.strictEqual(T.rangoAños("2.5"), null);
  /* Viento de verano y previsión */
  x = await llamar({ accion: "viento", lon: "-4.72", lat: "41.65" });
  assert.strictEqual(x.s, 200);
  assert.strictEqual(x.j.dia.mediana, 3); assert.strictEqual(x.j.noche.mediana, 1.1, "1,5 m/s a 10 m ≈ 1,1 a 2 m");
  assert.strictEqual(x.j.hacia, 135, "del noroeste → hacia el sureste");
  x = await llamar({ accion: "prevision", lon: "-4.72", lat: "41.65" });
  assert.strictEqual(x.s, 200); assert.deepStrictEqual(x.j.vientoMax, [3.3, 7]); assert.deepStrictEqual(x.j.lluvia, [0, 4.2]);
  assert.strictEqual(pedidas.at(-1).searchParams.get("past_days"), "10");
  /* SiAR: solo con credenciales en el entorno; estación a ≤ 30 km; días sin dato → hueco */
  process.env.SIAR_USUARIO = "00000000T"; process.env.SIAR_CONTRASENA = "x";
  x = await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2025-06-01", hasta: "2025-06-03" });
  assert.strictEqual(x.s, 200); assert.match(x.j.fuente, /SiAR, estación Valladolid \(VA01\)/);
  assert.deepStrictEqual(x.j.et0, [5.5, 6.1, 6.4]); assert.deepStrictEqual(x.j.lluvia, [0, 2.4, 0]);
  assert.ok(pedidas.some(p => p.pathname.endsWith("/Datos/Diarios/ESTACION") && p.searchParams.get("Id") === "VA01" && p.searchParams.get("DatosCalculados") === "true"));
  x = await llamar({ accion: "clima", lon: "-4.72", lat: "41.65", desde: "2025-06-01", hasta: "2025-06-10" });
  assert.match(x.j.fuente, /Open-Meteo/, "la estación tiene demasiados huecos → Open-Meteo");
  x = await llamar({ accion: "clima", lon: "-6.5", lat: "42.6", desde: "2025-06-01", hasta: "2025-06-03" });
  assert.match(x.j.fuente, /Open-Meteo/, "ninguna estación a menos de 30 km");
  delete process.env.SIAR_USUARIO; delete process.env.SIAR_CONTRASENA;
  assert.ok(Math.abs(T.dmsADecimal("391520000N") - (39 + 15 / 60 + 20 / 3600)) < 1e-12 && Math.abs(T.dmsADecimal("015512000W") + (1 + 55 / 60 + 12 / 3600)) < 1e-12);
  assert.ok(Number.isNaN(T.dmsADecimal("4130N")));

  x = await llamar({ accion: "pvgis", lon: "-4.72", lat: "41.65" });
  assert.strictEqual(x.s, 200); assert.strictEqual(x.j.Ed.length, 12); assert.strictEqual(x.j.inclinacion, 36); assert.strictEqual(x.j.anual, 1560.09);
  assert.ok(x.j.Ed[6] > x.j.Ed[0]);
  assert.strictEqual(pedidas.at(-1).searchParams.get("optimalangles"), "1");
  assert.throws(() => T.normalizarPvgis({ outputs: { monthly: { fixed: [] } } }), /12 meses/);

  /* Suelo: SoilGrids en su proyección nativa; celdas a 0 = sin dato */
  x = await llamar({ accion: "suelo", lon: "-4.72", lat: "41.65" });
  assert.strictEqual(x.s, 200); assert.strictEqual(x.j.disponible, true); assert.strictEqual(x.j.capas.length, 5);
  assert.deepStrictEqual(x.j.capas[0], { desde: 0, hasta: 5, arena: 40, arcilla: 25, mo: 2.07, grava: 8 });
  assert.deepStrictEqual(x.j.capas.at(-1).hasta, 100);
  const pedidaSG = pedidas.filter(p => p.hostname === "maps.isric.org").at(-1);
  assert.match(pedidaSG.search, /SUBSET=X\(436101\.4,436851\.4\)/, "coordenadas Goode homolosinas del punto");
  globalThis.SG_VACIO = true;
  x = await llamar({ accion: "suelo", lon: "-4.72", lat: "41.65" });
  assert.strictEqual(x.s, 200); assert.strictEqual(x.j.disponible, false);
  globalThis.SG_VACIO = false;
  // proyección contra PROJ (+proj=igh), al centímetro
  for (const [lon, lat, X, Y] of [[-4.72, 41.65, 436476.43, 4636193.52], [-9.2, 36, -190742.18, 4007501.67], [3.2, 43.7, 1144585.40, 4861836.22], [10, 60, 2042456.86, 6539970.86]]) {
    const [a, b] = T.igh(lon, lat); assert.ok(Math.abs(a - X) < 0.01 && Math.abs(b - Y) < 0.01, `igh ${lon},${lat}`);
  }
  assert.strictEqual(T.valorVentana({ valores: [0, -32768, 300, 100], nodata: -32768 }), 200);
  assert.ok(T.leerFechas("2025-06-03", "2025-06-01") === null && T.leerFechas("2025-6-1", "2025-06-03") === null);
  /* Clave de invitado (huella de prueba, no la real) */
  const crypto = require("crypto");
  const sal = "00112233445566778899aabbccddeeff", invitada = "abcd-efgh-jkmn-pqrs", invitada0 = invitada;
  api._invitados = [{ nombre: "prueba", sal, huella: crypto.scryptSync(invitada, Buffer.from(sal, "hex"), 32, { N: 16384, r: 8, p: 1 }).toString("hex") }];
  x = await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, invitada);
  assert.strictEqual(x.s, 200); assert.strictEqual(x.h["X-Terreno-Acceso"], "invitado");
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, "abcd-efgh-jkmn-pqrt")).s, 401);
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" })).h["X-Terreno-Acceso"], "propietario");
  /* Clave creada desde Telegram (guardada en el almacén): entra; quitada: ya no entra */
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example"; process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  const INV = require(path.join(raiz, "_invitados.js"));
  const cmdT = INV.cmdUpstash();
  const nueva = (await INV.crear(cmdT, "Pedro", "2026-12-01")).clave;
  x = await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, nueva);
  assert.strictEqual(x.s, 200); assert.strictEqual(x.h["X-Terreno-Acceso"], "invitado");
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, nueva.replace(/.$/, c => c === "a" ? "b" : "a"))).s, 401);
  await INV.quitar(cmdT, "pedro");
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, nueva)).s, 401);
  const otraNueva = (await INV.crear(cmdT, "Lucía", "2026-12-01")).clave;
  process.env.TERRENO_SIN_INVITADOS = "1";
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, otraNueva)).s, 401);   // corte general
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, invitada)).s, 401);
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" })).s, 200);   // el dueño sigue entrando
  delete process.env.TERRENO_SIN_INVITADOS;
  /* La clave de invitado NO abre el Estudio ni el panel de visitas */
  for (const otra of ["estudio.js", "estadisticas.js"]) for (const invitada of [invitada0, otraNueva]) {
    const f = require(path.join(raiz, otra));
    const r2 = await new Promise(resolve => {
      const res = { _s: 200, setHeader() {}, status(s) { this._s = s; return this; }, json(j) { resolve(this._s); return this; } };
      f({ method: "GET", headers: { authorization: "Bearer " + invitada }, query: {} }, res);
    });
    assert.strictEqual(r2, 401, otra);
  }
  /* Abierta a todos (desde el 22 dic): sin clave o con una clave vieja se entra como «publico»; el panel sigue cerrado */
  delete process.env.TERRENO_CERRADO;
  for (const clave of ["", "abcd-efgh-jkmn-pqrt"]) {
    const r = await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" }, clave);
    assert.strictEqual(r.s, 200); assert.strictEqual(r.h["X-Terreno-Acceso"], "publico");
  }
  assert.strictEqual((await llamar({ accion: "recinto", lon: "-4.715", lat: "41.655" })).h["X-Terreno-Acceso"], "propietario");
  for (const otra of ["estudio.js", "estadisticas.js"]) {
    const f = require(path.join(raiz, otra));
    const r2 = await new Promise(resolve => {
      const res = { _s: 200, setHeader() {}, status(s) { this._s = s; return this; }, json(j) { resolve(this._s); return this; } };
      f({ method: "GET", headers: { authorization: "Bearer " }, query: {} }, res);
    });
    assert.strictEqual(r2, 401, otra);
  }
  assert.ok(pedidas.every(u => ["sigpac-hubcloud.es", "servicios.idee.es", "www.ign.es", "archive-api.open-meteo.com", "maps.isric.org", "api.open-meteo.com", "servicio.mapa.gob.es", "re.jrc.ec.europa.eu"].includes(u.hostname)));
  assert.ok(pedidas.every(u => !String(u).includes("c".repeat(16))));    // la contraseña nunca sale hacia fuera
  console.log("terreno: todo bien");
})().catch(e => { console.error(e); process.exit(1); });
