"use strict";
/* Análisis de terreno (/api/terreno) — EN PRUEBAS, solo con la contraseña del panel («Authorization: Bearer <PANEL_CLAVE>»).
   Hace de intermediario con servicios públicos oficiales (sin claves) para que el navegador no dependa de su CORS:
     GET ?accion=recinto&lon=-4.72&lat=41.65             Recinto SIGPAC que contiene el punto (FEGA, sigpac-hubcloud.es)
     GET ?accion=referencia&ref=47:900:0:0:1:23:1        Recinto SIGPAC por su referencia
     GET ?accion=mdt&caja=w,s,e,n&cols=120&rows=90       Malla de elevación MDT del IGN (5 m, o 25 m de reserva)
     GET ?accion=orto&caja=w,s,e,n&ancho=1024&alto=768   Ortofoto PNOA (JPEG) para la textura 3D
     GET ?accion=clima&lon=-4.72&lat=41.65&desde=2025-04-01&hasta=2025-10-31
                                                         ET0 FAO-56 y lluvia diarias (Open-Meteo, reanálisis ERA5)
     GET ?accion=historico&lon=-4.72&lat=41.65&anos=20    Lo mismo para los últimos años completos (diseño con año seco)
     GET ?accion=suelo&lon=-4.72&lat=41.65                 Textura, materia orgánica y piedras por capas (SoilGrids)
     GET ?accion=viento&lon=-4.72&lat=41.65                Viento de verano de día y de noche (3 últimos veranos)
     GET ?accion=prevision&lon=-4.72&lat=41.65             ET0, lluvia y viento: 10 días pasados y 7 de previsión
     GET ?accion=pvgis&lon=-4.72&lat=41.65                 Producción fotovoltaica media por kWp y mes (PVGIS, inclinación óptima)
     Clima e histórico usan el SiAR (estación a ≤ 30 km) si hay SIAR_USUARIO y SIAR_CONTRASENA en Vercel.
   Solo habla con los dominios de ORIGENES y nunca reenvía la contraseña. */
const crypto = require("crypto");
const T = require("./_terreno");
const INV = require("./_invitados");
const { hoyMadrid } = require("./_almacen");

const SIGPAC = "https://sigpac-hubcloud.es/servicioconsultassigpac/query";
const WCS_MDT = "https://servicios.idee.es/wcs-inspire/mdt";
const WMS_PNOA = "https://www.ign.es/wms-inspire/pnoa-ma";
const ORIGENES = new Set(["sigpac-hubcloud.es", "servicios.idee.es", "www.ign.es", "archive-api.open-meteo.com", "maps.isric.org", "api.open-meteo.com", "servicio.mapa.gob.es", "re.jrc.ec.europa.eu"]);
const CLIMA = "https://archive-api.open-meteo.com/v1/archive";
const PREVISION = "https://api.open-meteo.com/v1/forecast";
const SIAR = "https://servicio.mapa.gob.es/siarapi/API/V1";

/* SiAR: solo si el dueño pone SIAR_USUARIO (NIF) y SIAR_CONTRASENA en Vercel. Token y estaciones se guardan mientras
   la función siga viva. Cualquier fallo → se sigue con Open-Meteo. */
const siarCache = { token: null, caduca: 0, estaciones: null };
async function siarJson(url, ms = 12000) {
  const r = await traer(url, ms);
  if (!r.ok) throw new Error(`SiAR respondió ${r.estado}`);
  const j = JSON.parse(r.buf.toString("utf8"));
  if (j && j.MensajeRespuesta && !j.datos) throw new Error(`SiAR: ${String(j.MensajeRespuesta).slice(0, 120)}`);
  return j;
}
async function siarToken() {
  if (siarCache.token && Date.now() < siarCache.caduca) return siarCache.token;
  const usuario = process.env.SIAR_USUARIO, clave = process.env.SIAR_CONTRASENA;
  if (!usuario || !clave) return null;
  const cifrar = async t => { const j = await siarJson(`${SIAR}/Autenticacion/cifrarCadena?cadena=${encodeURIComponent(t)}`); return typeof j === "string" ? j : j.datos || j.cadena || j; };
  const u = await cifrar(usuario), c = await cifrar(clave);
  const j = await siarJson(`${SIAR}/Autenticacion/obtenerToken?Usuario=${encodeURIComponent(u)}&Password=${encodeURIComponent(c)}`);
  const token = typeof j === "string" ? j : j.datos || j.token;
  if (!token || typeof token !== "string") throw new Error("SiAR no dio token");
  siarCache.token = token; siarCache.caduca = Date.now() + 50 * 60 * 1000;
  return token;
}
/** Clima diario del SiAR para el punto, o null si no está configurado o no hay estación cerca. */
async function climaSiar(lon, lat, desde, hasta) {
  const token = await siarToken();
  if (!token) return null;
  if (!siarCache.estaciones) siarCache.estaciones = (await siarJson(`${SIAR}/Info/ESTACIONES?token=${encodeURIComponent(token)}`)).datos || [];
  const est = T.estacionCercana(siarCache.estaciones, lon, lat, 30);
  if (!est) return null;
  const j = await siarJson(`${SIAR}/Datos/Diarios/ESTACION?token=${encodeURIComponent(token)}&Id=${encodeURIComponent(est.codigo)}&FechaInicial=${desde}&FechaFinal=${hasta}&DatosCalculados=true`, 20000);
  const datos = T.normalizarSiar(j.datos, desde, hasta);
  const huecos = datos.et0.filter(v => v == null).length;
  if (huecos > datos.fechas.length * 0.2) return null;                       // estación con demasiados huecos: mejor Open-Meteo
  return { ...datos, fuente: `SiAR, estación ${est.nombre} (${est.codigo}) a ${est.km.toFixed(0)} km`, estacion: est };
}
/** Clima diario: SiAR si se puede; si no, Open-Meteo (archivo ERA5). */
async function climaDiario(lon, lat, desde, hasta) {
  let aviso = "";
  try { const s = await climaSiar(lon, lat, desde, hasta); if (s) return s; } catch (e) { aviso = `SiAR no disponible (${e.message}); `; }
  const p = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), start_date: desde, end_date: hasta,
    daily: "et0_fao_evapotranspiration,precipitation_sum", timezone: "Europe/Madrid" });
  const r = await traer(`${CLIMA}?${p}`, 20000);
  let datos;
  try { datos = JSON.parse(r.buf.toString("utf8")); } catch { throw new Error("Open-Meteo devolvió algo que no es JSON"); }
  if (!r.ok) throw new Error(`Open-Meteo respondió ${r.estado}${datos && datos.reason ? `: ${String(datos.reason).slice(0, 120)}` : ""}`);
  const n = T.normalizarClima(datos);
  return aviso ? { ...n, fuente: aviso + n.fuente } : n;
}
const COBERTURAS = [["Elevacion4258_5", "MDT05 (IGN, 5 m, LiDAR PNOA)"], ["Elevacion4258_25", "MDT25 (IGN, 25 m)"]];
const FORMATOS = ["application/asc", "ArcGrid", "GEOTIFFINT16"];   // comprobado 29-11-2026: asc da decímetros; INT16 solo metros enteros
let formatoBueno = null;                              // se recuerda mientras la función siga caliente

/* Claves de invitado: SOLO abren esta herramienta (nunca el panel ni el Estudio).
   - Las normales las crea y las quita el dueño desde Telegram («invita a Pedro», «quita a Pedro», «invitados»):
     viven en el almacén (api/_invitados.js), solo con su huella scrypt.
   - Esta lista fija es la primera que se dio a mano (huella scrypt, no la clave; la clave no está en el repositorio).
   Para cortar TODOS los accesos de invitados sin tocar código: variable TERRENO_SIN_INVITADOS=1 en Vercel (y volver
   a desplegar).
   Desde el 22 dic 2026 la herramienta está ABIERTA a todos (orden del dueño): sin clave se entra como «publico».
   Para volver a cerrarla sin tocar código: variable TERRENO_CERRADO=1 en Vercel y volver a desplegar. */
const abierto = () => process.env.TERRENO_CERRADO !== "1";
const INVITADOS = [
  { nombre: "amigo-1", sal: "639cfd4c05f75e4e22ff9601aa9892ea", huella: "48b90751bccb3c177a4b801ecafea27c696a57848408ebd865060d86b879ce8a" },
];

function igual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** "dueño" (PANEL_CLAVE), "invitado" (clave de Telegram o de INVITADOS) o null. */
async function quienEs(dada, invitados = INVITADOS, cmd = INV.cmdUpstash()) {
  const clave = process.env.PANEL_CLAVE || "";
  if (clave.length >= 12 && igual(dada, clave)) return "dueño";
  if (process.env.TERRENO_SIN_INVITADOS === "1" || !/^[a-z0-9-]{12,40}$/.test(dada)) return null;
  if (INV.RE_CLAVE.test(dada)) {
    try { return (await INV.comprobar(cmd, dada, hoyMadrid())) ? "invitado" : null; }
    catch { return null; }                              // almacén caído: mejor no dejar pasar
  }
  for (const inv of invitados) {
    const h = crypto.scryptSync(dada, Buffer.from(inv.sal, "hex"), 32, { N: 16384, r: 8, p: 1 });
    if (igual(h.toString("hex"), inv.huella)) return "invitado";
  }
  return null;
}

async function traer(url, ms = 9000) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !ORIGENES.has(u.hostname)) throw new Error("Dirección no permitida");
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(u, { signal: c.signal, redirect: "error", headers: { "user-agent": "LonjasCyL-terreno/1.0 (+https://lonjas-cyl-khaki.vercel.app)" } });
    const tipo = r.headers.get("content-type") || "";
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 12 * 1024 * 1024) throw new Error("Respuesta demasiado grande");
    return { ok: r.ok, estado: r.status, tipo, buf };
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "El servicio oficial tarda demasiado" : e.message);
  } finally { clearTimeout(t); }
}

const entero = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

async function recintos(url) {
  const r = await traer(url);
  if (r.estado === 404) return [];
  if (!r.ok) throw new Error(`SIGPAC respondió ${r.estado}`);
  let datos;
  try { datos = JSON.parse(r.buf.toString("utf8")); } catch { throw new Error("SIGPAC devolvió algo que no es JSON"); }
  return T.normalizarSigpac(datos);
}

async function mdt(caja, cols, rows) {
  const [w, s, e, n] = caja;
  const errores = [];
  const limite = Date.now() + 24000;                  // vercel.json da 30 s a esta función
  const formatos = formatoBueno ? [formatoBueno, ...FORMATOS.filter(f => f !== formatoBueno)] : FORMATOS;
  for (const [cob, nombre] of COBERTURAS) {
    for (const f of formatos) {
      if (Date.now() > limite - 3000) { errores.push("sin tiempo"); break; }
      const q = new URLSearchParams({ SERVICE: "WCS", VERSION: "1.0.0", REQUEST: "GetCoverage", COVERAGE: cob, CRS: "EPSG:4258",
        RESPONSE_CRS: "EPSG:4258", BBOX: `${w},${s},${e},${n}`, WIDTH: String(cols), HEIGHT: String(rows), FORMAT: f });
      try {
        const r = await traer(`${WCS_MDT}?${q}`, Math.min(8000, limite - Date.now()));
        if (!r.ok || /xml|html/i.test(r.tipo) || r.buf.length < 16) { errores.push(`${cob}/${f}: ${r.estado}`); continue; }
        const cabeza = r.buf.toString("latin1", 0, 2);
        const malla = cabeza === "II" || cabeza === "MM" ? T.leerTiff(r.buf) : T.leerAsc(r.buf.toString("latin1"));
        formatoBueno = f;
        return T.rejillaRespuesta(malla, caja, nombre);
      } catch (e) {
        errores.push(`${cob}/${f}: ${e.message}`);
        if (/tarda demasiado/.test(e.message)) break;          // no insistir con el mismo servidor lento
      }
    }
  }
  const err = new Error("No se pudo obtener el MDT del IGN");
  err.detalle = errores.slice(0, 8);
  throw err;
}

async function manejador(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") return res.status(405).json({ error: "solo GET" });
  const dada = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim().slice(0, 200);
  const quien = (await quienEs(dada, module.exports._invitados || INVITADOS)) || (abierto() ? "publico" : null);
  if (!quien) {
    if ((process.env.PANEL_CLAVE || "").length < 12 && !dada) return res.status(503).json({ error: "Falta la variable PANEL_CLAVE en Vercel" });
    await new Promise(r => setTimeout(r, 600));
    return res.status(401).json({ error: "Contraseña incorrecta" });
  }
  res.setHeader("X-Terreno-Acceso", quien === "dueño" ? "propietario" : quien);
  const q = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  try {
    if (q.accion === "recinto") {
      const lon = Number(q.lon), lat = Number(q.lat);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      const lista = await recintos(`${SIGPAC}/recinfobypoint/4258/${lon.toFixed(7)}/${lat.toFixed(7)}.geojson`);
      return res.status(200).json({ recintos: lista });
    }
    if (q.accion === "referencia") {
      const ref = T.leerReferencia(q.ref);
      if (!ref) return res.status(400).json({ error: "Referencia no válida: provincia:municipio:agregado:zona:polígono:parcela:recinto" });
      const lista = await recintos(`${SIGPAC}/recinfo/${ref.join("/")}.geojson`);
      return res.status(200).json({ recintos: lista });
    }
    if (q.accion === "mdt") {
      const caja = T.leerCaja(q.caja);
      const cols = entero(q.cols, 8, 256), rows = entero(q.rows, 8, 256);
      if (!caja) return res.status(400).json({ error: "Zona no válida (máximo 5 km de lado)" });
      if (!cols || !rows) return res.status(400).json({ error: "Tamaño de malla no válido (8–256)" });
      return res.status(200).json(await mdt(caja, cols, rows));
    }
    if (q.accion === "orto") {
      const caja = T.leerCaja(q.caja);
      const ancho = entero(q.ancho, 64, 2048), alto = entero(q.alto, 64, 2048);
      if (!caja || !ancho || !alto) return res.status(400).json({ error: "Petición de imagen no válida" });
      const p = new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: "OI.OrthoimageCoverage", STYLES: "",
        SRS: "EPSG:4326", BBOX: caja.join(","), WIDTH: String(ancho), HEIGHT: String(alto), FORMAT: "image/jpeg" });
      const r = await traer(`${WMS_PNOA}?${p}`, 9000);
      if (!r.ok || !/^image\/(jpeg|png)/i.test(r.tipo)) return res.status(502).json({ error: "El IGN no devolvió la ortofoto" });
      res.setHeader("Content-Type", r.tipo.split(";")[0]);
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.status(200).send(r.buf);
    }
    if (q.accion === "suelo") {
      const lon = Number(q.lon), lat = Number(q.lat);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      const pares = [];
      for (const p of T.SG_PROPIEDADES) for (const d of T.SG_PROFUNDIDADES) pares.push([p, d]);
      const valores = {};
      let fallos = 0;
      for (let i = 0; i < pares.length; i += 5) {               // de 5 en 5 para no saturar el servicio
        await Promise.all(pares.slice(i, i + 5).map(async ([p, d]) => {
          try {
            const r = await traer(T.urlSoilGrids(p, d, lon, lat), 8000);
            if (!r.ok || !/tiff/.test(r.tipo)) { fallos++; return; }
            valores[`${p}_${d}`] = T.valorVentana(T.leerTiff(r.buf));
          } catch { fallos++; }
        }));
      }
      const capas = T.capasSoilGrids(valores);
      res.setHeader("Cache-Control", "private, max-age=86400");
      if (!capas) return res.status(200).json({ disponible: false, motivo: fallos ? "SoilGrids no responde" : "SoilGrids no devuelve datos aquí ahora mismo (su servicio falla a ratos)" });
      return res.status(200).json({ disponible: true, capas, fuente: "SoilGrids 2.0 (ISRIC), celdas de 250 m" });
    }
    if (q.accion === "historico") {
      const lon = Number(q.lon), lat = Number(q.lat), rango = T.rangoAños(q.anos);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      if (!rango) return res.status(400).json({ error: "Número de años no válido (3–30)" });
      res.setHeader("Cache-Control", "private, max-age=604800");
      return res.status(200).json(await climaDiario(lon, lat, rango[0], rango[1]));
    }
    if (q.accion === "clima") {
      const lon = Number(q.lon), lat = Number(q.lat), fechas = T.leerFechas(q.desde, q.hasta);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      if (!fechas) return res.status(400).json({ error: "Fechas no válidas (AAAA-MM-DD, desde 1950, máximo 400 días)" });
      res.setHeader("Cache-Control", "private, max-age=21600");
      return res.status(200).json(await climaDiario(lon, lat, fechas[0], fechas[1]));
    }
    if (q.accion === "viento") {
      const lon = Number(q.lon), lat = Number(q.lat);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      const ultimo = new Date().getUTCFullYear() - 1;
      const series = await Promise.all([ultimo - 2, ultimo - 1, ultimo].map(async año => {
        const p = new URLSearchParams({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), start_date: `${año}-06-01`, end_date: `${año}-08-31`,
          hourly: "wind_speed_10m,wind_direction_10m", wind_speed_unit: "ms", timezone: "Europe/Madrid" });
        const r = await traer(`${CLIMA}?${p}`, 15000);
        if (!r.ok) throw new Error(`Open-Meteo respondió ${r.estado}`);
        return JSON.parse(r.buf.toString("utf8"));
      }));
      res.setHeader("Cache-Control", "private, max-age=604800");
      return res.status(200).json({ ...T.resumenViento(series), periodo: `junio–agosto ${ultimo - 2}–${ultimo}`, fuente: "Open-Meteo (ERA5), viento a 10 m pasado a 2 m" });
    }
    if (q.accion === "pvgis") {
      const lon = Number(q.lon), lat = Number(q.lat);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      const p = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), peakpower: "1", loss: "14", optimalangles: "1", outputformat: "json" });
      const r = await traer(`https://re.jrc.ec.europa.eu/api/v5_3/PVcalc?${p}`, 15000);
      if (!r.ok) throw new Error(`PVGIS respondió ${r.estado}`);
      res.setHeader("Cache-Control", "private, max-age=2592000");
      return res.status(200).json(T.normalizarPvgis(JSON.parse(r.buf.toString("utf8"))));
    }
    if (q.accion === "prevision") {
      const lon = Number(q.lon), lat = Number(q.lat);
      if (!T.puntoValido(lon, lat)) return res.status(400).json({ error: "Punto fuera de España" });
      const p = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), past_days: "10", forecast_days: "7",
        daily: "et0_fao_evapotranspiration,precipitation_sum,wind_speed_10m_max", wind_speed_unit: "ms", timezone: "Europe/Madrid" });
      const r = await traer(`${PREVISION}?${p}`, 12000);
      let datos;
      try { datos = JSON.parse(r.buf.toString("utf8")); } catch { throw new Error("Open-Meteo devolvió algo que no es JSON"); }
      if (!r.ok) throw new Error(`Open-Meteo respondió ${r.estado}`);
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.status(200).json(T.normalizarPrevision(datos));
    }
    return res.status(400).json({ error: "Acción desconocida" });
  } catch (e) {
    return res.status(502).json({ error: e.message || "Fallo del servicio oficial", detalle: e.detalle });
  }
}

module.exports = manejador;
