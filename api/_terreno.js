"use strict";
/* Utilidades de /api/terreno (el «_» hace que Vercel no lo publique como dirección propia).
   - Lectura de la malla de elevación del IGN (ESRI ASCII Grid o GeoTIFF sin comprimir, deflate o LZW).
   - Normalización de las respuestas del Servicio de Consultas SIGPAC (GeoJSON o JSON con WKT).
   No hace peticiones: todo es puro para poder probarlo sin red. */
const zlib = require("zlib");

/* ───────── Coordenadas y cajas ───────── */

/** Caja «oeste,sur,este,norte» en grados (ETRS89/WGS84) dentro de España. Devuelve [w,s,e,n] o null. */
function leerCaja(txt, maxLadoM = 5000) {
  const p = String(txt || "").split(",").map(Number);
  if (p.length !== 4 || p.some(x => !Number.isFinite(x))) return null;
  const [w, s, e, n] = p;
  if (!(w < e && s < n) || w < -19 || e > 5 || s < 27 || n > 44.5) return null;
  const { ancho, alto } = ladosM([w, s, e, n]);
  if (ancho > maxLadoM || alto > maxLadoM || ancho < 5 || alto < 5) return null;
  return [w, s, e, n];
}

/** Ancho y alto aproximados de la caja en metros. */
function ladosM([w, s, e, n]) {
  const lat = (s + n) / 2 * Math.PI / 180;
  return { ancho: (e - w) * 111320 * Math.cos(lat), alto: (n - s) * 110574 };
}

/** Punto (lon, lat) dentro de la España peninsular, Baleares, Canarias, Ceuta o Melilla. */
function puntoValido(lon, lat) {
  return Number.isFinite(lon) && Number.isFinite(lat) && lon >= -19 && lon <= 5 && lat >= 27 && lat <= 44.5;
}

/* ───────── ESRI ASCII Grid ───────── */

/** Devuelve { cols, rows, valores: Float32Array (fila 0 = norte), nodata } o lanza un error. */
function leerAsc(texto) {
  const t = String(texto);
  const cab = {};
  let pos = 0;
  for (let i = 0; i < 8; i++) {
    const m = /^\s*([A-Za-z_]+)\s+(\S+)[^\n]*\n/.exec(t.slice(pos));
    if (!m || !/^(ncols|nrows|xllcorner|yllcorner|xllcenter|yllcenter|cellsize|dx|dy|nodata_value)$/i.test(m[1])) break;
    cab[m[1].toLowerCase()] = Number(m[2]);
    pos += m[0].length;
  }
  const cols = cab.ncols, rows = cab.nrows;
  if (!(cols > 0 && rows > 0 && cols * rows <= 2_000_000)) throw new Error("ASC sin cabecera válida");
  const nums = t.slice(pos).trim().split(/\s+/);
  if (nums.length < cols * rows) throw new Error("ASC incompleto");
  const valores = new Float32Array(cols * rows);
  for (let i = 0; i < valores.length; i++) valores[i] = Number(nums[i]);
  return { cols, rows, valores, nodata: Number.isFinite(cab.nodata_value) ? cab.nodata_value : null };
}

/* ───────── GeoTIFF (lo justo para una banda) ───────── */

function lzw(entrada, tamano) {
  const salida = new Uint8Array(tamano);
  let o = 0, bitPos = 0, ancho = 9;
  let dic = [];
  const reiniciar = () => { dic = []; for (let i = 0; i < 256; i++) dic.push([i]); dic.push(null, null); ancho = 9; };
  const leer = () => {
    let v = 0;
    for (let i = 0; i < ancho; i++) {
      const byte = entrada[(bitPos + i) >> 3];
      if (byte === undefined) return 257;
      v = (v << 1) | ((byte >> (7 - ((bitPos + i) & 7))) & 1);
    }
    bitPos += ancho;
    return v;
  };
  reiniciar();
  let previo = null;
  for (;;) {
    const c = leer();
    if (c === 257) break;
    if (c === 256) { reiniciar(); previo = null; continue; }
    let palabra;
    if (c < dic.length && dic[c]) palabra = dic[c];
    else if (previo) palabra = previo.concat(previo[0]);
    else throw new Error("LZW roto");
    for (const b of palabra) { if (o < tamano) salida[o++] = b; }
    if (previo) dic.push(previo.concat(palabra[0]));
    previo = palabra;
    if (dic.length + 1 >= (1 << ancho) && ancho < 12) ancho++;
  }
  return salida;
}

/** Lee la primera banda de un GeoTIFF. Devuelve { cols, rows, valores, nodata }. */
function leerTiff(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length < 16) throw new Error("TIFF vacío");
  const le = b.toString("latin1", 0, 2) === "II";
  if (!le && b.toString("latin1", 0, 2) !== "MM") throw new Error("No es un TIFF");
  const u16 = o => le ? b.readUInt16LE(o) : b.readUInt16BE(o);
  const u32 = o => le ? b.readUInt32LE(o) : b.readUInt32BE(o);
  if (u16(2) !== 42) throw new Error("TIFF no admitido (BigTIFF)");
  const ifd = u32(4), n = u16(ifd), tags = {};
  const tamTipo = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), tipo = u16(e + 2), cuenta = u32(e + 4);
    const tam = (tamTipo[tipo] || 1) * cuenta, off = tam > 4 ? u32(e + 8) : e + 8;
    const vals = [];
    if (tipo === 2) { tags[tag] = b.toString("latin1", off, off + cuenta).replace(/\0+$/, ""); continue; }
    for (let k = 0; k < Math.min(cuenta, 100000); k++) {
      if (tipo === 3) vals.push(u16(off + k * 2));
      else if (tipo === 4) vals.push(u32(off + k * 4));
      else if (tipo === 12) vals.push(le ? b.readDoubleLE(off + k * 8) : b.readDoubleBE(off + k * 8));
      else if (tipo === 1) vals.push(b[off + k]);
    }
    tags[tag] = vals;
  }
  const cols = tags[256]?.[0], rows = tags[257]?.[0];
  const bits = tags[258]?.[0] || 1, formato = tags[339]?.[0] || 1, comp = tags[259]?.[0] || 1, pred = tags[317]?.[0] || 1;
  const muestras = tags[277]?.[0] || 1;
  if (!(cols > 0 && rows > 0 && cols * rows <= 2_000_000)) throw new Error("TIFF sin tamaño válido");
  if (![1, 5, 8, 32946].includes(comp)) throw new Error("Compresión TIFF no admitida");
  if (pred === 3) throw new Error("Predictor de coma flotante no admitido");
  const bpm = bits / 8, paso = bpm * muestras;
  const lectura = (d, o) => {
    if (formato === 3) return bits === 64 ? (le ? d.readDoubleLE(o) : d.readDoubleBE(o)) : (le ? d.readFloatLE(o) : d.readFloatBE(o));
    if (bits === 16) return formato === 2 ? (le ? d.readInt16LE(o) : d.readInt16BE(o)) : (le ? d.readUInt16LE(o) : d.readUInt16BE(o));
    if (bits === 32) return formato === 2 ? (le ? d.readInt32LE(o) : d.readInt32BE(o)) : (le ? d.readUInt32LE(o) : d.readUInt32BE(o));
    if (bits === 8) return formato === 2 ? d.readInt8(o) : d.readUInt8(o);
    throw new Error("Profundidad TIFF no admitida");
  };
  const descomprimir = (trozo, tam) => {
    if (comp === 1) return trozo;
    if (comp === 5) return Buffer.from(lzw(trozo, tam));
    return zlib.inflateSync(trozo);
  };
  const quitarPredictor = (d, ancho) => {
    if (pred !== 2) return d;
    const filas = Math.floor(d.length / (ancho * paso));
    for (let f = 0; f < filas; f++) for (let x = 1; x < ancho; x++) {
      const o = (f * ancho + x) * paso, p = o - paso;
      if (bits === 8) d[o] = (d[o] + d[p]) & 255;
      else if (bits === 16) { const v = (lectura(d, o) + lectura(d, p)) & 0xffff; le ? d.writeUInt16LE(v, o) : d.writeUInt16BE(v, o); }
      else { const v = (lectura(d, o) + lectura(d, p)) >>> 0; le ? d.writeUInt32LE(v, o) : d.writeUInt32BE(v, o); }
    }
    return d;
  };
  const valores = new Float32Array(cols * rows);
  if (tags[322]) {                                   // en teselas
    const tw = tags[322][0], th = tags[323][0], offs = tags[324], tams = tags[325];
    const porFila = Math.ceil(cols / tw);
    offs.forEach((off, i) => {
      const d = quitarPredictor(Buffer.from(descomprimir(b.subarray(off, off + tams[i]), tw * th * paso)), tw);
      const tx = (i % porFila) * tw, ty = Math.floor(i / porFila) * th;
      for (let y = 0; y < th && ty + y < rows; y++) for (let x = 0; x < tw && tx + x < cols; x++)
        valores[(ty + y) * cols + tx + x] = lectura(d, (y * tw + x) * paso);
    });
  } else {                                           // en tiras
    const offs = tags[273], tams = tags[279], fpt = tags[278]?.[0] || rows;
    let fila = 0;
    offs.forEach((off, i) => {
      const nf = Math.min(fpt, rows - fila);
      const d = quitarPredictor(Buffer.from(descomprimir(b.subarray(off, off + tams[i]), nf * cols * paso)), cols);
      for (let k = 0; k < nf * cols; k++) valores[fila * cols + k] = lectura(d, k * paso);
      fila += nf;
    });
  }
  const nd = typeof tags[42113] === "string" ? Number(tags[42113]) : NaN;
  return { cols, rows, valores, nodata: Number.isFinite(nd) ? nd : null };
}

/** Convierte la rejilla leída en la respuesta de la API: alturas redondeadas a cm, «null» donde no hay dato. */
function rejillaRespuesta(r, caja, fuente) {
  const alturas = new Array(r.valores.length);
  let validos = 0;
  for (let i = 0; i < r.valores.length; i++) {
    const v = r.valores[i];
    const malo = !Number.isFinite(v) || (r.nodata !== null && Math.abs(v - r.nodata) < 1e-6) || v < -500 || v > 5000;
    alturas[i] = malo ? null : Math.round(v * 100) / 100;
    if (!malo) validos++;
  }
  if (validos < Math.max(4, alturas.length * 0.2)) throw new Error("Casi sin datos de elevación en la zona");
  return { cols: r.cols, rows: r.rows, caja, alturas, fuente };
}

/* ───────── SIGPAC ───────── */

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const txt = (v, n = 40) => (v === null || v === undefined ? "" : String(v).replace(/[^\p{L}\p{N} .,:;()\-/]/gu, "").slice(0, n));

/** Polígono WKT (POLYGON o MULTIPOLYGON) → lista de polígonos, cada uno lista de anillos [[x,y],…]. */
function leerWkt(w) {
  const s = String(w || "").toUpperCase();
  if (!/^\s*(MULTI)?POLYGON/.test(s)) return [];
  const cuerpo = s.slice(s.indexOf("("));
  const polis = [];
  const grupos = /MULTI/.test(s) ? cuerpo.slice(1, -1).split(/\)\s*\)\s*,\s*\(\s*\(/) : [cuerpo.slice(1, -1)];
  for (const g of grupos) {
    const anillos = g.replace(/^\s*\(+|\)+\s*$/g, "").split(/\)\s*,\s*\(/).map(a =>
      a.replace(/[()]/g, "").split(",").map(p => p.trim().split(/\s+/).map(Number)).filter(p => p.length >= 2 && p.every(Number.isFinite)));
    polis.push(anillos.filter(a => a.length >= 3));
  }
  return polis.filter(p => p.length);
}

/** Área plana aproximada (grados², solo para comparar tamaños). */
function areaAnillo(a) {
  let s = 0;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) s += (a[j][0] + a[i][0]) * (a[j][1] - a[i][1]);
  return Math.abs(s / 2);
}

/** Anillo exterior del polígono mayor, en [lon, lat] (corrige el orden si viene lat, lon). */
function anilloPrincipal(geom) {
  let polis = [];
  if (!geom) return null;
  if (typeof geom === "string") polis = leerWkt(geom);
  else if (geom.type === "Polygon") polis = [geom.coordinates];
  else if (geom.type === "MultiPolygon") polis = geom.coordinates;
  let mejor = null;
  for (const p of polis) if (p && p[0] && p[0].length >= 3 && (!mejor || areaAnillo(p[0]) > areaAnillo(mejor))) mejor = p[0];
  if (!mejor) return null;
  const anillo = mejor.map(p => [Number(p[0]), Number(p[1])]).filter(p => p.every(Number.isFinite));
  if (anillo.length && anillo[0][0] > 25 && anillo[0][1] < 6) anillo.forEach(p => p.reverse());      // venía lat, lon
  if (anillo.length > 1) { const a = anillo[0], z = anillo[anillo.length - 1]; if (a[0] === z[0] && a[1] === z[1]) anillo.pop(); }
  if (anillo.length < 3 || anillo.length > 20000 || !anillo.every(([x, y]) => puntoValido(x, y))) return null;
  return anillo.map(([x, y]) => [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7]);
}

/** Respuesta del Servicio de Consultas SIGPAC (FeatureCollection, Feature o lista con «wkt») → recintos limpios. */
function normalizarSigpac(datos) {
  let lista = [];
  if (Array.isArray(datos)) lista = datos.map(d => ({ props: d, geom: d && (d.wkt || d.geometry) }));
  else if (datos && datos.type === "FeatureCollection" && Array.isArray(datos.features)) lista = datos.features.map(f => ({ props: f.properties || {}, geom: f.geometry }));
  else if (datos && datos.type === "Feature") lista = [{ props: datos.properties || {}, geom: datos.geometry }];
  const recintos = [];
  for (const { props: p, geom } of lista.slice(0, 20)) {
    if (!p || typeof p !== "object") continue;
    const anillo = anilloPrincipal(geom);
    if (!anillo) continue;
    const ref = {};
    for (const k of ["provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"]) ref[k] = num(p[k]);
    if (ref.provincia === null || ref.parcela === null) continue;
    recintos.push({
      ref,
      uso: txt(p.uso_sigpac ?? p.uso, 8),
      superficie: num(p.superficie ?? p.dn_surface),
      pendiente: num(p.pendiente_media),
      altitud: num(p.altitud),
      regadio: num(p.coef_regadio),
      anillo,
    });
  }
  return recintos;
}

/** «47:900:0:0:1:23:1» o con «-», «/» o espacios → códigos SIGPAC, o null. */
function leerReferencia(t) {
  const p = String(t || "").trim().split(/[\s:\-/.]+/).filter(Boolean);
  if (p.length !== 7 || !p.every(x => /^\d{1,5}$/.test(x))) return null;
  const v = p.map(Number);
  if (v[0] < 1 || v[0] > 52) return null;
  return v;
}

/* ───────── Suelo (SoilGrids 2.0, ISRIC) ───────── */
/* SoilGrids solo sirve bien en su proyección nativa: Goode homolosina interrumpida sobre la esfera de 6378137 m
   (comprobado contra PROJ +proj=igh al centímetro). Valores enteros: arcilla/arena en g/kg, carbono orgánico en dg/kg,
   gruesos en cm³/dm³. */
const R_IGH = 6378137, LIM_IGH = (40 + 44 / 60 + 11.8 / 3600) * Math.PI / 180, DY_IGH = 0.0528035274542;
function igh(lon, lat) {
  const l = lon * Math.PI / 180, f = lat * Math.PI / 180;
  const l0 = (lat >= 0 ? (lon < -40 ? -100 : 30) : (lon < -100 ? -160 : lon < -20 ? -60 : lon < 80 ? 20 : 140)) * Math.PI / 180;
  if (Math.abs(f) <= LIM_IGH) return [R_IGH * (l - l0) * Math.cos(f) + R_IGH * l0, R_IGH * f];
  let t = f; const k = Math.PI * Math.sin(f);
  for (let i = 0; i < 50; i++) { const d = -(2 * t + Math.sin(2 * t) - k) / (2 + 2 * Math.cos(2 * t)); t += d; if (Math.abs(d) < 1e-12) break; }
  return [R_IGH * 2 * Math.SQRT2 / Math.PI * (l - l0) * Math.cos(t) + R_IGH * l0, R_IGH * (Math.SQRT2 * Math.sin(t) - Math.sign(f) * DY_IGH)];
}
const SG_PROPIEDADES = ["clay", "sand", "soc", "cfvo"], SG_PROFUNDIDADES = ["0-5cm", "5-15cm", "15-30cm", "30-60cm", "60-100cm"];
/** URL WCS de una propiedad y profundidad: ventana de 3 × 3 celdas de 250 m centrada en el punto. */
function urlSoilGrids(prop, prof, lon, lat) {
  const [x, y] = igh(lon, lat), h = 375;
  return `https://maps.isric.org/mapserv?map=/map/${prop}.map&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage` +
    `&COVERAGEID=${prop}_${prof}_mean&FORMAT=image/tiff&SUBSET=X(${(x - h).toFixed(1)},${(x + h).toFixed(1)})&SUBSET=Y(${(y - h).toFixed(1)},${(y + h).toFixed(1)})`;
}
/** Valor representativo de una ventana: media de las celdas válidas (ni sin dato ni 0, que es lo que da cuando no hay datos). */
function valorVentana(m) {
  const v = Array.from(m.valores).filter(x => Number.isFinite(x) && x > 0 && x !== m.nodata && x < 32000);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
/** Junta las ventanas leídas en capas en unidades de uso (%, % de materia orgánica). Null si no hay textura en ninguna capa. */
function capasSoilGrids(valores) {
  const capas = SG_PROFUNDIDADES.map((p, i) => {
    const [desde, hasta] = p.replace("cm", "").split("-").map(Number);
    const v = k => valores[`${k}_${p}`];
    if (v("clay") == null || v("sand") == null) return null;
    const arcilla = v("clay") / 10, arena = v("sand") / 10;
    if (arcilla + arena > 100 || arcilla < 0.5) return null;
    return { desde, hasta, arena: +arena.toFixed(1), arcilla: +arcilla.toFixed(1),
      mo: v("soc") == null ? 1.5 : +(v("soc") / 10 * 1.724 / 10).toFixed(2),    // dg/kg → g/kg → % MO (factor de van Bemmelen)
      grava: v("cfvo") == null ? 0 : +(v("cfvo") / 10).toFixed(1), indice: i };
  });
  const buenas = capas.filter(Boolean);
  if (!buenas.length) return null;
  // capa sin dato: se copia la más cercana por encima (o, si no hay, por debajo)
  return capas.map((c, i) => {
    if (c) { const { indice, ...resto } = c; return resto; }
    const cerca = [...buenas].reverse().find(x => x.indice < i) || buenas.find(x => x.indice > i);
    const [desde, hasta] = SG_PROFUNDIDADES[i].replace("cm", "").split("-").map(Number);
    const { indice, ...resto } = cerca;
    return { ...resto, desde, hasta, copiada: true };
  });
}

/* ───────── SiAR (estaciones agroclimáticas del MAPA) ───────── */
/** «391520000N» / «015512000W» (GGMMSSsss + hemisferio) → grados decimales. */
function dmsADecimal(txt) {
  const m = /^(\d{2,3})(\d{2})(\d{2})(\d{3})([NSEW])$/.exec(String(txt || "").trim());
  if (!m) return NaN;
  const v = Number(m[1]) + Number(m[2]) / 60 + (Number(m[3]) + Number(m[4]) / 1000) / 3600;
  return m[5] === "S" || m[5] === "W" ? -v : v;
}
function distanciaKm(lon1, lat1, lon2, lat2) {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
/** Estación activa más cercana (null si ninguna a menos de maxKm). */
function estacionCercana(estaciones, lon, lat, maxKm = 30) {
  let mejor = null;
  for (const e of estaciones || []) {
    if (e.Fecha_Baja) continue;
    const elon = dmsADecimal(e.Longitud), elat = dmsADecimal(e.Latitud);
    if (!Number.isFinite(elon) || !Number.isFinite(elat)) continue;
    const d = distanciaKm(lon, lat, elon, elat);
    if (d <= maxKm && (!mejor || d < mejor.km)) mejor = { codigo: e.Codigo, nombre: e.Estacion, km: d, altitud: e.Altitud };
  }
  return mejor;
}
/** Datos diarios del SiAR → { fechas, et0, lluvia } con todos los días del rango (huecos a null). */
function normalizarSiar(datos, desde, hasta) {
  const porFecha = new Map();
  for (const d of datos || []) {
    const f = String(d.Fecha || "").slice(0, 10);
    if (FECHA.test(f)) porFecha.set(f, d);
  }
  const num = v => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 500 ? Math.round(v * 100) / 100 : null);
  const fechas = [], et0 = [], lluvia = [];
  for (let t = fechaUTC(desde).getTime(), fin = fechaUTC(hasta).getTime(); t <= fin; t += 864e5) {
    const f = new Date(t).toISOString().slice(0, 10), d = porFecha.get(f) || {};
    fechas.push(f); et0.push(num(d.EtPMon)); lluvia.push(num(d.Precipitacion));
  }
  return { fechas, et0, lluvia };
}

/* ───────── Viento de verano (Open-Meteo, horario) ───────── */
/** Resumen del viento horario a 10 m (m/s): mediana y percentil 75 de día (9–19 h) y de noche (21–7 h), y hacia dónde sopla
    de día. Pasado a 2 m con el perfil logarítmico de la FAO-56 (ec. 47: u2 = u10 · 4,87 / ln(67,8·10 − 5,42) = 0,748·u10). */
function resumenViento(series) {
  const dia = [], noche = [];
  let sx = 0, sy = 0;
  for (const s of series) {
    const hh = (s && s.hourly) || {}, t = hh.time || [], v = hh.wind_speed_10m || [], dir = hh.wind_direction_10m || [];
    for (let i = 0; i < t.length; i++) {
      const h = Number(String(t[i]).slice(11, 13)), u = v[i];
      if (!(typeof u === "number" && Number.isFinite(u) && u >= 0 && u < 60)) continue;
      if (h >= 9 && h <= 19) {
        dia.push(u);
        if (typeof dir[i] === "number") { const a = (dir[i] + 180) * Math.PI / 180; sx += u * Math.sin(a); sy += u * Math.cos(a); }   // «hacia»
      } else if (h >= 21 || h <= 7) noche.push(u);
    }
  }
  if (dia.length < 50 || noche.length < 50) throw new Error("Pocos datos de viento");
  const pc = (l, p) => { const o = [...l].sort((a, b) => a - b); return o[Math.min(o.length - 1, Math.floor(p * (o.length - 1)))]; };
  const a2 = x => Math.round(x * 0.748 * 10) / 10;
  const hacia = (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
  return { dia: { mediana: a2(pc(dia, 0.5)), p75: a2(pc(dia, 0.75)) }, noche: { mediana: a2(pc(noche, 0.5)), p75: a2(pc(noche, 0.75)) },
    hacia: Math.round(hacia / 45) % 8 * 45, horas: dia.length + noche.length };
}

/** Previsión diaria de Open-Meteo → { fechas, et0, lluvia, vientoMax } (m/s). */
function normalizarPrevision(datos) {
  const base = normalizarClima(datos), v = (datos.daily && datos.daily.wind_speed_10m_max) || [];
  return { ...base, vientoMax: base.fechas.map((_, i) => (typeof v[i] === "number" ? Math.round(v[i] * 10) / 10 : null)), fuente: "Previsión de Open-Meteo (modelos meteorológicos)" };
}

/** PVGIS PVcalc → { Ed: kWh/kWp·día por mes (12), anual (kWh/kWp), inclinacion, orientacion }. */
function normalizarPvgis(j) {
  const m = j && j.outputs && j.outputs.monthly && j.outputs.monthly.fixed;
  if (!Array.isArray(m) || m.length !== 12) throw new Error("PVGIS no devolvió los 12 meses");
  const Ed = m.sort((a, b) => a.month - b.month).map(x => Number(x.E_d));
  if (Ed.some(x => !(x >= 0 && x < 15))) throw new Error("PVGIS devolvió valores raros");
  const fijo = (j.inputs && j.inputs.mounting_system && j.inputs.mounting_system.fixed) || {};
  return { Ed, anual: Number(j.outputs.totals && j.outputs.totals.fixed && j.outputs.totals.fixed.E_y) || Ed.reduce((a, x) => a + x * 30.4, 0),
    inclinacion: fijo.slope && fijo.slope.value, orientacion: fijo.azimuth && fijo.azimuth.value, fuente: "PVGIS 5.3 (JRC, Comisión Europea), 14 % de pérdidas" };
}

/* ───────── Clima diario (Open-Meteo archive) ───────── */
const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
function fechaUTC(txt) {
  const m = FECHA.exec(String(txt || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}
/** Rango de fechas válido para el archivo histórico: [desde, hasta] como texto, o null. */
function leerFechas(desde, hasta, hoy = new Date()) {
  const a = fechaUTC(desde), b = fechaUTC(hasta);
  if (!a || !b || b < a || a.getUTCFullYear() < 1950) return null;
  if ((b - a) / 864e5 > 400 || b > hoy) return null;
  return [desde, hasta];
}
/** Años completos para el diseño: los `n` últimos terminados (máx. 30). Devuelve [desde, hasta] o null. */
function rangoAños(n, hoy = new Date()) {
  const k = Number(n);
  if (!Number.isInteger(k) || k < 3 || k > 30) return null;
  const ultimo = hoy.getUTCMonth() === 0 && hoy.getUTCDate() < 8 ? hoy.getUTCFullYear() - 2 : hoy.getUTCFullYear() - 1;
  return [`${ultimo - k + 1}-01-01`, `${ultimo}-12-31`];
}

/** Deja solo lo que usa el balance: fechas, ET0 (mm) y lluvia (mm); los huecos quedan como null. */
function normalizarClima(datos) {
  const d = (datos && datos.daily) || {};
  const fechas = Array.isArray(d.time) ? d.time.filter(t => FECHA.test(t)) : [];
  const num = v => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 500 ? Math.round(v * 100) / 100 : null);
  const et0 = fechas.map((_, i) => num((d.et0_fao_evapotranspiration || [])[i]));
  const lluvia = fechas.map((_, i) => num((d.precipitation_sum || [])[i]));
  if (!fechas.length) throw new Error("Open-Meteo no devolvió días");
  return { fechas, et0, lluvia, fuente: "Open-Meteo (reanálisis ERA5/ERA5-Land)", lat: datos.latitude, lon: datos.longitude };
}

/* ───────── Opiniones de quien prueba la herramienta ───────── */
const SISTEMAS_OPINION = new Set(["aspersion", "goteo", "pivot", "canon", "surcos", "otro", ""]);
const texto = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

/** Valida y recorta una opinión. { opinion } o { error }. Nada de HTML: se guarda como texto y así se lee. */
function limpiarOpinion(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return { error: "Opinión vacía" };
  const v = c.valoracion == null || c.valoracion === "" ? null : Number(c.valoracion);
  if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 5)) return { error: "La valoración va de 1 a 5" };
  const util = texto(c.util, 1500), mejorar = texto(c.mejorar, 1500);
  if (v === null && !util && !mejorar) return { error: "Escribe algo o pon una valoración" };
  const p = c.perfil && typeof c.perfil === "object" ? c.perfil : {};
  const ha = p.ha == null || p.ha === "" ? null : Number(p.ha);
  const sistema = texto(p.sistema, 20);
  const opinion = {
    valoracion: v, util, mejorar,
    perfil: { cultivo: texto(p.cultivo, 60), sistema: SISTEMAS_OPINION.has(sistema) ? sistema : "otro", ha: Number.isFinite(ha) && ha >= 0 && ha <= 100000 ? Math.round(ha * 100) / 100 : null,
      comarca: texto(p.comarca, 60) },
    contacto: c.permiteContacto === true ? texto(c.contacto, 120) : "",
    pantalla: texto(c.pantalla, 40), vista: c.vista === "pro" ? "pro" : "sencillo", paso: texto(c.paso, 40),
  };
  return { opinion };
}

module.exports = { limpiarOpinion, leerCaja, ladosM, puntoValido, leerAsc, leerTiff, rejillaRespuesta, leerWkt, anilloPrincipal, normalizarSigpac, leerReferencia,
  leerFechas, normalizarClima, rangoAños, igh, urlSoilGrids, valorVentana, capasSoilGrids, SG_PROPIEDADES, SG_PROFUNDIDADES,
  dmsADecimal, distanciaKm, estacionCercana, normalizarSiar, resumenViento, normalizarPrevision, normalizarPvgis };
