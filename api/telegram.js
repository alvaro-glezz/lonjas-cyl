"use strict";
/* Robot de Telegram de Lonjas CyL (función de Vercel: /api/telegram).
   Telegram le manda cada mensaje que recibe el robot; contesta en la misma respuesta (sin usar el token).
   - Solo acepta peticiones con la cabecera secreta X-Telegram-Bot-Api-Secret-Token = variable TELEGRAM_SECRETO.
   - Lee los precios publicados (data/precios.json de esta misma web) y responde a: un producto (trigo, cebada,
     lechazo…), una lonja (Salamanca, León…), /lonjas, /ayuda o cualquier palabra de un producto (cordero, alubia…).
   - En grupos solo responde a comandos («/trigo»); en privado, a cualquier mensaje.
   - Avisos personales (solo en privado): «/aviso trigo salamanca 240», «/avisos», «/borrar 1». Se guardan en Upstash
     Redis (variables UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN, o las KV_REST_API_* que crea Vercel) y los
     comprueba el robot de GitHub después de cada lectura (scraper/avisos_telegram.py). Solo se guarda el número de
     chat y los avisos; «/borrar todos» lo elimina todo. */

const PRODUCTOS = [
  ["trigo", "Trigo", ["trigo"]], ["cebada", "Cebada", ["cebada"]], ["maiz", "Maíz", ["maiz"]], ["avena", "Avena", ["avena"]],
  ["centeno", "Centeno", ["centeno"]], ["triticale", "Triticale", ["triticale"]], ["girasol", "Girasol", ["girasol", "pipa"]],
  ["alfalfa", "Alfalfa", ["alfalfa"]], ["paja", "Paja", ["paja"]], ["cerdo-normal", "Cerdo normal", ["cerdo", "cerdo normal", "porcino"]],
  ["cerdo-selecto", "Cerdo selecto", ["cerdo selecto", "selecto"]], ["cerdo-graso", "Cerdo graso", ["cerdo graso", "graso"]],
  ["cerda-extra", "Cerda extra", ["cerda extra", "cerda", "cerdas", "cerda desvieje"]], ["lechones", "Lechones", ["lechon", "lechones"]],
  ["cochinillo", "Cochinillo sin hierro", ["cochinillo", "cochinillos"]],
  ["lechazo", "Lechazo", ["lechazo", "lechazos"]],
];
const LONJAS = { salamanca: "salamanca", leon: "leon", segovia: "segovia", lerma: "lerma", burgos: "lerma", zamora: "zamora",
  medina: "medina-del-campo", "medina del campo": "medina-del-campo" };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const RE_ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
const CACHE_MS = 5 * 60 * 1000;
let cache = { t: 0, datos: null };
const uso = require("./_almacen");

/** Cuenta mensajes y personas del robot para el panel (sin guardar el número de chat: solo un resumen diario). */
async function contarBot(chat) {
  const c = uso.config();
  if (!c) return;
  const dia = uso.hoyMadrid();
  const huella = require("crypto").createHash("sha256").update(`${dia}|${chat}|${c.token}`).digest("hex").slice(0, 20);
  try {
    await uso.pipeline([["HINCRBY", `uso:d:${dia}`, "bot:mensajes", 1], ["PFADD", `uso:b:${dia}`, huella],
      ["EXPIRE", `uso:d:${dia}`, 400 * 86400], ["EXPIRE", `uso:b:${dia}`, 400 * 86400]]);
  } catch { /* el recuento nunca debe impedir la respuesta */ }
}

const esc = s => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
const num = v => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7) ? v : null;
const fecha = iso => (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)) ? `${+iso.slice(8)} ${MESES[+iso.slice(5, 7) - 1]}` : "—";
function precio(v, u) {
  const dec = /€\/t/.test(u) || Math.abs(v) >= 100 ? (Number.isInteger(v) ? 0 : 2) : Math.max(2, Math.min((String(v).split(".")[1] || "").length, 3));
  return v.toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
function flecha(f) {
  if (f.ant == null) return "";
  const d = Math.round((f.act - f.ant) * 1e5) / 1e5;
  return d === 0 ? " =" : ` ${d > 0 ? "▲ +" : "▼ −"}${Math.abs(d).toLocaleString("es-ES", { maximumFractionDigits: 3 })}`;
}
const corto = n => n.replace(/^Lonja de(l)? /, "");

/** Datos limpios: lonjas activas con sus precios cotizados (como en la app, nada se da por bueno). */
function sanear(crudo) {
  if (!crudo || !Array.isArray(crudo.lonjas)) throw new Error("datos");
  return crudo.lonjas.filter(l => l && RE_ID.test(l.id) && l.estado !== "suspendida").map(l => ({
    id: l.id, nombre: String(l.nombre || l.id).slice(0, 80), fecha: l.fecha, dia: String(l.dia || "").slice(0, 20),
    precios: (Array.isArray(l.precios) ? l.precios : []).map(p => ({
      producto: String((p && p.producto) || "").slice(0, 100), cat: String((p && p.cat) || "").slice(0, 60), unidad: String((p && p.unidad) || "").slice(0, 20),
      clave: p && typeof p.clave === "string" ? p.clave : null, act: num(p && p.act), ant: num(p && p.ant) }))
      .filter(p => p.producto && p.act !== null),
  }));
}

function ayuda(web) {
  return ["<b>Lonjas CyL</b> · precios de las lonjas de Castilla y León", "",
    "Escríbeme un producto o una lonja:",
    "• <b>trigo</b>, <b>cebada</b>, <b>maíz</b>, <b>girasol</b>, <b>cerdo</b>, <b>lechones</b>, <b>lechazo</b>…",
    "• <b>Salamanca</b>, <b>León</b>, <b>Segovia</b>, <b>Lerma</b>",
    "• /lonjas: la última sesión de cada una",
    "• Cualquier otra palabra: <b>cordero</b>, <b>alubia</b>, <b>vacas</b>…", "",
    "🔔 <b>Avisos</b>: /aviso trigo salamanca 240 te escribe cuando el trigo de Salamanca llegue a 240 €/t. /avisos para verlos.",
    "📅 <b>Plazos</b>: escribe <b>seguros</b> (seguros agrarios) o <b>pac</b> para ver las fechas con su cuenta atrás.",
    "📜 <b>normativa</b>: lo último del BOCYL y el BOE sobre el campo.",
    "🛡️ <b>avísame de los seguros</b>: te escribo antes de que cierre cada plazo de contratación.",
    "🌱 <b>avísame para tratar en</b> y tu municipio: cada tarde, las buenas horas para tratar al día siguiente.", "",
    `Toda la información, avisos y calculadora: ${web}`, "Precios orientativos de cada lonja."].join("\n");
}

function responder(textoCrudo, lonjas, web) {
  const t = norm(String(textoCrudo || "").replace(/^\/([a-z_]+)(@\w+)?/i, "$1").replace(/_/g, " ")).slice(0, 80);
  if (!t || ["start", "ayuda", "help", "hola", "menu"].includes(t)) return ayuda(web);
  if (t === "lonjas" || t === "lonja") {
    return ["<b>Última sesión de cada lonja</b>", ...lonjas.map(l => `• ${esc(l.nombre)}: ${fecha(l.fecha)} · ${l.precios.length} precios · cotiza los ${esc(l.dia.toLowerCase())}`),
      "", "Escribe el nombre de una para ver sus precios."].join("\n");
  }
  const lid = LONJAS[t] || LONJAS[t.replace(/^lonja (de )?/, "")];
  if (lid) {
    const l = lonjas.find(x => x.id === lid);
    if (!l) return `La ${t === "zamora" ? "Lonja de Zamora" : "lonja"} no tiene cotizaciones ahora mismo. Escribe /lonjas para ver las activas.`;
    const orden = PRODUCTOS.map(p => p[0]);
    const ps = l.precios.filter(p => orden.includes(p.clave)).sort((a, b) => orden.indexOf(a.clave) - orden.indexOf(b.clave)).slice(0, 12);
    return [`📊 <b>${esc(l.nombre)}</b> · sesión del ${fecha(l.fecha)}`, "",
      ...(ps.length ? ps : l.precios.slice(0, 12)).map(p => `${esc(p.producto)}: <b>${precio(p.act, p.unidad)}</b> ${esc(p.unidad)}${flecha(p)}`),
      "", `Todos sus precios (${l.precios.length}): ${web}lonja/${l.id}/`].join("\n");
  }
  const prod = PRODUCTOS.find(([, , alias]) => alias.includes(t)) || PRODUCTOS.find(([c]) => c === t.replace(/ /g, "-"));
  if (prod) {
    const filas = lonjas.flatMap(l => l.precios.filter(p => p.clave === prod[0]).map(p => ({ ...p, l })));
    if (!filas.length) return `Ahora mismo ninguna lonja cotiza ${esc(prod[1].toLowerCase())}.`;
    const u = filas[0].unidad;
    const mismas = filas.filter(f => f.unidad === u).sort((a, b) => b.act - a.act);
    return [`📊 <b>${esc(prod[1])}</b> · ${esc(u)}`, "",
      ...mismas.map(f => `${esc(corto(f.l.nombre))}: <b>${precio(f.act, f.unidad)}</b>${flecha(f)} · ${esc(f.producto)}, ${fecha(f.l.fecha)}`),
      "", `Comparar y crear avisos: ${web}precio/${prod[0]}/`].join("\n");
  }
  const palabras = t.split(" ").filter(w => w.length >= 3).map(w => w.length > 4 ? w.replace(/(es|s)$/, "") : w);
  if (palabras.length) {
    const hallados = lonjas.flatMap(l => l.precios.filter(p => palabras.every(w => norm(p.cat + " " + p.producto).includes(w))).map(p => ({ ...p, l })));
    // Si la palabra solo está en la mesa («Alubias» -> «Canela»), se muestra también la mesa
    const nombre = p => palabras.every(w => norm(p.producto).includes(w)) ? p.producto : `${p.cat} · ${p.producto}`;
    if (hallados.length) {
      const mas = hallados.length > 15 ? `\n…y ${hallados.length - 15} más en ${web}precios/` : "";
      return [`🔎 <b>${esc(String(textoCrudo).slice(0, 40))}</b>`, "",
        ...hallados.slice(0, 15).map(f => `${esc(corto(f.l.nombre))} · ${esc(nombre(f))}: <b>${precio(f.act, f.unidad)}</b> ${esc(f.unidad)}${flecha(f)}`)].join("\n") + mas;
    }
  }
  return `No he encontrado «${esc(String(textoCrudo).slice(0, 40))}». Prueba con <b>trigo</b>, <b>lechazo</b>, <b>Salamanca</b> o /lonjas.`;
}

/* ---------- avisos personales ---------- */
const MAX_AVISOS_CHAT = 10;
const SUBE = new Set(["sube", "suba", "subir", "supera", "supere", "pase", "mas", "encima", "arriba", "mayor"]);
const BAJA = new Set(["baja", "baje", "bajar", "menos", "debajo", "abajo", "menor", "caiga", "cae"]);
const RELLENO = new Set(["de", "del", "el", "la", "los", "las", "si", "a", "en", "que", "cuando", "por", "euros", "eur", "e", "t", "kg", "lonja", "avisame", "aviso", "precio", "llegue", "llega"]);

function almacen() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").replace(/\/$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url) || !token) return null;
  const cmd = async (...args) => {
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(args) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error("almacén");
    return j.result;
  };
  return {
    cmd,
    async leer(chat) {
      try { const l = JSON.parse((await cmd("GET", `avisos:${chat}`)) || "[]"); return Array.isArray(l) ? l.slice(0, MAX_AVISOS_CHAT) : []; }
      catch (e) { if (e.message === "almacén") throw e; return []; }
    },
    async guardar(chat, lista) {
      if (lista.length) { await cmd("SET", `avisos:${chat}`, JSON.stringify(lista)); await cmd("SADD", "avisos:chats", String(chat)); }
      else { await cmd("DEL", `avisos:${chat}`); await cmd("SREM", "avisos:chats", String(chat)); }
    },
  };
}


/* ---------- órdenes del dueño ----------
   Solo para el chat privado cuya huella SHA-256 guarda GitHub en «admin:chat_sha» (scraper/ordenes.py, a partir del
   secreto TELEGRAM_ADMIN_CHAT). Las órdenes quedan en Upstash; el robot de redes las respeta (redes.py, ordenes.yml). */
const ADMIN_RE = /^(estado|resumen|como va|que se ha publicado|ordenes|comandos|prepara|preparame|no publiques|no publicar|no saques|pausa|cancela|reanuda|quita la pausa|vuelve a publicar|publica|invita|invitar|da acceso|dar acceso|quita a|quitale|quitar a|quita el acceso|quitar el acceso|invitados|accesos)\b/;
const INV = require("./_invitados");
const FRANJAS_ADMIN = [
  ["manana", "Publicación de la mañana", /(de|por) la manana|matinal|matutin|primera publicacion/],
  ["hortalizas", "Patatas de León", /patata|hortaliza/],
  ["legumbres", "Alubias de León", /alubia|legumbre/],
  ["historia", "Reel «La semana en las lonjas»", /historia|semana en las lonjas|reel de la tarde/],
  ["diario", "Reel 3D de las 21:00", /\b3d\b|de las (21|nueve)|de la noche/],
  ["reel", "Reel del día", /\breels?\b|video del dia/],
  ["tarde", "Publicación de la tarde", /(publicacion|post) de la tarde|ultima publicacion/],
];
const NOMBRE_FRANJA = Object.fromEntries(FRANJAS_ADMIN.map(([id, n]) => [id, n]));
const sha256 = s => require("crypto").createHash("sha256").update(String(s).trim()).digest("hex");
const diaMadrid = (dias = 0) => uso.hoyMadrid(new Date(Date.now() + dias * 86400000));
const semanaDe = iso => (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;     // lunes = 0

async function esAdmin(chat, alm) {
  if (!alm) return false;
  try { const h = await alm.cmd("GET", "admin:chat_sha"); return typeof h === "string" && h.length === 64 && h === sha256(chat); }
  catch { return false; }
}

/** Qué franjas nombra el mensaje (ninguna = todas). «reel de la tarde»/«historia» no cuentan como «reel». */
function franjasDe(t) {
  const hay = FRANJAS_ADMIN.filter(([, , re]) => re.test(t)).map(([id]) => id);
  const sinReel = (hay.includes("historia") || hay.includes("diario")) && !/\breels? del dia\b/.test(t);
  return sinReel ? hay.filter(x => x !== "reel") : hay;
}
/** «mañana» suelto = el día siguiente; «de la mañana» = la franja de la mañana. */
const diaDe = t => /\bmanana\b/.test(t.replace(/\b(de|por) la manana\b/g, "")) ? diaMadrid(1) : diaMadrid(0);

const AYUDA_ADMIN = ["🛠️ <b>Órdenes del dueño</b> (solo funcionan en tu chat)", "",
  "• <b>estado</b>: qué se ha publicado hoy y qué falta",
  "• <b>no publiques el reel</b> (o «el reel 3D», «las patatas», «la historia», «la de la tarde»…). Sin decir cuál: nada de hoy",
  "• <b>no publiques nada mañana</b>",
  "• <b>vuelve a publicar</b> (o «reanuda»): quita las pausas de hoy (o «… mañana»)",
  "• <b>prepara los reels de la semana</b>: te mando las 5 vistas previas (tarda de 15 a 30 min; no publica nada)", "",
  "🔑 <b>Calculadora de riego (acceso privado)</b>",
  "• <b>invita a Pedro</b>: creo una clave solo para Pedro y te la doy para que se la reenvíes",
  "• <b>quita a Pedro</b>: Pedro deja de poder entrar",
  "• <b>invitados</b>: quién tiene acceso y cuándo entró por última vez"].join("\n");

async function leerJSON(web, ruta) {
  const r = await fetch(new URL(ruta, web), { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

/** Nombre tras la orden, tal y como lo escribió el dueño (con tildes y mayúsculas). */
function nombreTras(crudo, re) {
  const m = re.exec(String(crudo || "").replace(/^\//, "").trim());
  return m ? m[m.length - 1].replace(/[.!¡¿?]+$/, "").trim() : "";
}

async function procesarInvitados(t, crudo, web, alm) {
  const cmd = (...a) => alm.cmd(...a);
  const enlace = new URL("panel/terreno.html", web).href;
  if (/^(invitados|accesos)\b/.test(t)) {
    const lista = await INV.listar(cmd);
    if (!lista.length) return "Aún no has invitado a nadie a la calculadora de riego. Escribe <b>invita a</b> y el nombre (p. ej. «invita a Pedro»).";
    return [`👥 <b>Acceso a la calculadora de riego</b> (${lista.length})`, "",
      ...lista.map(x => `• <b>${esc(x.nombre)}</b> · desde el ${fecha(x.creado)} · ${x.uso ? "entró por última vez el " + fecha(x.uso) : "aún no ha entrado"}`),
      "", "Para quitar a alguien: <b>quita a</b> y su nombre."].join("\n");
  }
  if (/^(quita a|quitale|quitar a|quita el acceso|quitar el acceso)\b/.test(t)) {
    const nombre = nombreTras(crudo, /^(?:quita(?:le)?|quitar)\s+(?:el\s+acceso\s+)?(?:a\s+)?(.+)$/i);
    if (!nombre) return "¿A quién? Escribe, por ejemplo: <b>quita a Pedro</b>.";
    const quitado = await INV.quitar(cmd, nombre);
    return quitado ? `🚫 Hecho: <b>${esc(quitado)}</b> ya no puede entrar en la calculadora de riego. Los demás siguen igual.`
      : `No encuentro a «${esc(nombre)}» entre tus invitados. Escribe <b>invitados</b> para ver la lista.`;
  }
  const nombre = nombreTras(crudo, /^(?:invitar?|dar?\s+acceso)\s+(?:a\s+)?(.+)$/i);
  if (!nombre) return "¿A quién invito? Escribe, por ejemplo: <b>invita a Pedro</b>.";
  const r = await INV.crear(cmd, nombre, diaMadrid(0));
  if (r.error === "nombre") return "Pon un nombre corto, solo con letras y números (por ejemplo: <b>invita a Pedro García</b>).";
  if (r.error === "repetido") return `<b>${esc(r.nombre)}</b> ya tiene acceso. Si ha perdido su clave: <b>quita a ${esc(r.nombre)}</b> y luego <b>invita a ${esc(r.nombre)}</b> otra vez.`;
  if (r.error === "lleno") return "Ya hay 500 invitados, el máximo. Quita a alguien que ya no lo use (escribe <b>invitados</b> para ver la lista).";
  return [`✅ Acceso creado para <b>${esc(r.nombre)}</b>.`, "", "Reenvíale el mensaje de abajo, o copia el enlace y la clave:", "",
    "— — — — —",
    `Hola, ${esc(r.nombre)}. Te doy acceso a la calculadora de riego de Lonjas CyL (está en pruebas).`,
    `1. Entra en ${esc(enlace)}`,
    `2. Escribe esta clave: <code>${esc(r.clave)}</code>`,
    "La clave es solo tuya: no la compartas. Los cálculos son orientativos y no sustituyen un proyecto de riego.",
    "— — — — —", "",
    `Para quitarle el acceso cuando quieras: <b>quita a ${esc(r.nombre)}</b>.`].join("\n");
}

async function procesarAdmin(t, web, alm, crudo = "") {
  if (/^(ordenes|comandos)\b/.test(t)) return AYUDA_ADMIN;
  if (/^(invita|invitar|da acceso|dar acceso|quita a|quitale|quitar a|quita el acceso|quitar el acceso|invitados|accesos)\b/.test(t)) return procesarInvitados(t, crudo, web, alm);
  if (/^(prepara|preparame)\b/.test(t)) {
    if (!/reel|semana|vista/.test(t)) return "¿Qué preparo? Escribe: <b>prepara los reels de la semana</b>.";
    await alm.cmd("SET", "redes:preparar", diaMadrid(0), "EX", 86400);
    // Al momento, si Vercel tiene el token de GitHub (api/_github.js); si no, la recoge la pasada de cada hora.
    const ya = await require("./_github").dispararTarea("ordenes").catch(() => ({ ok: false }));
    return `👍 Hecho. ${ya.ok ? "En unos 10–20 minutos" : "En cuanto arranque la tarea (puede tardar hasta una hora)"} te llegan aquí las <b>5 vistas previas</b> de «La semana en las lonjas». No se publica nada: cada reel sale en su día a las 18:37.`;
  }
  const dia = diaDe(t), clave = `redes:pausa:${dia}`, cuando = dia === diaMadrid(0) ? "hoy" : "mañana";
  const lista = JSON.parse((await alm.cmd("GET", clave)) || "[]");
  if (/^(no publiques|no publicar|no saques|pausa|cancela)\b/.test(t)) {
    const fr = franjasDe(t);
    const nueva = [...new Set([...(Array.isArray(lista) ? lista : []), ...(fr.length ? fr : ["todo"])])];
    await alm.cmd("SET", clave, JSON.stringify(nueva), "EX", 10 * 86400);
    const que = fr.length ? fr.map(f => NOMBRE_FRANJA[f]).join(", ") : "nada";
    return `⏸️ Entendido: ${cuando} no se publica <b>${esc(que)}</b>.${fr.length ? "" : " (ninguna publicación)"}\n` +
      "Si ya se había publicado, no se borra. Para deshacerlo: «vuelve a publicar" + (cuando === "mañana" ? " mañana" : "") + "».";
  }
  if (/^(reanuda|quita la pausa|vuelve a publicar|publica)\b/.test(t)) {
    await alm.cmd("DEL", clave);
    return `▶️ Hecho: ${cuando} se publica con normalidad.` + (cuando === "hoy" ? " Lo que se haya saltado ya no se recupera." : "");
  }
  // estado
  const [plan, est] = await Promise.all([leerJSON(web, "data/estudio-plan.json"), leerJSON(web, "data/instagram.json")]);
  const hoy = diaMadrid(0), d = semanaDe(hoy), hechas = (est.franjas || {})[hoy] || [], pausadasHoy = ((est.pausas || {})[hoy] || []);
  const pend = Array.isArray(lista) ? lista : [];
  const filas = plan.franjas.filter(f => f.dias.includes(d)).map(f => {
    const icono = pausadasHoy.includes(f.id) ? "⏸️ pausada" : hechas.includes(f.id) ? "✅ publicada"
      : (pend.includes("todo") || pend.includes(f.id)) ? "⏸️ no se publicará" : "⏳ pendiente";
    return `${esc(f.hora)} · ${esc(f.nombre)}: ${icono}`;
  });
  const err = est.error && est.error.fecha === hoy ? `\n⚠️ Error de hoy: ${esc(String(est.error.detalle).slice(0, 200))}` : "";
  return [`📋 <b>Estado de hoy</b> (${fecha(hoy)})`, "", ...(filas.length ? filas : ["Hoy no hay publicaciones programadas."]), err,
    "", "Escribe <b>ordenes</b> para ver lo que puedes pedirme."].filter(x => x !== "").join("\n");
}

/** Municipio de Castilla y León por su nombre (geocodificador de Open-Meteo, gratuito): { n, p, lat, lon } o null. */
async function buscarMunicipio(nombre) {
  const url = "https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&format=json&countryCode=ES&name=" + encodeURIComponent(nombre.slice(0, 60));
  const c = new AbortController(), tm = setTimeout(() => c.abort(), 6000);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) return null;
    const j = await r.json();
    const l = (Array.isArray(j.results) ? j.results : []).find(x => x && x.admin1 === "Castilla y León" && isFinite(x.latitude) && isFinite(x.longitude));
    return l ? { n: String(l.name).slice(0, 60), p: String(l.admin2 || "").slice(0, 30), lat: Math.round(l.latitude * 1000) / 1000, lon: Math.round(l.longitude * 1000) / 1000 } : null;
  } catch { return null; } finally { clearTimeout(tm); }
}

/** Plazos de la PAC y de los seguros agrarios (data/plazos.json): los en curso y los próximos, con su cuenta atrás. */
function textoPlazos(crudo, filtro, hoy, web) {
  const dias = (a, b) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000);
  const ok = f => typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f);
  const lista = (Array.isArray(crudo && crudo.plazos) ? crudo.plazos : [])
    .filter(p => p && ok(p.inicio) && ok(p.fin) && p.fin >= hoy && typeof p.titulo === "string")
    .filter(p => filtro === "seguro" ? p.tipo === "seguro" : filtro === "pac" ? p.tipo !== "seguro" : true)
    .map(p => ({ p, activo: p.inicio <= hoy }))
    .sort((a, b) => (a.activo ? a.p.fin : a.p.inicio).localeCompare(b.activo ? b.p.fin : b.p.inicio)).slice(0, 8);
  const titulo = filtro === "seguro" ? "Seguros agrarios" : filtro === "pac" ? "Plazos de la PAC" : "Plazos del campo (PAC y seguros)";
  if (!lista.length) return `<b>${titulo}</b>\nNo hay plazos próximos en el calendario.`;
  const fila = ({ p, activo }) => {
    const n = activo ? dias(p.fin, hoy) : dias(p.inicio, hoy);
    const cuenta = activo ? (n === 0 ? "⏰ último día" : `⏳ quedan ${n} día${n === 1 ? "" : "s"}`) : `🗓️ empieza en ${n} día${n === 1 ? "" : "s"}`;
    return `• <b>${esc(String(p.titulo).slice(0, 120))}</b>\n  ${fecha(p.inicio)} ${p.inicio.slice(0, 4)} – ${fecha(p.fin)} ${p.fin.slice(0, 4)} · ${cuenta}`;
  };
  return [`📅 <b>${titulo}</b>`, "", ...lista.map(fila), "",
    filtro === "seguro" || !filtro ? "Seguros: fechas de Castilla y León según el BOE o Agroseguro; confírmalas con tu tomador o mediador." : "",
    `Detalle y fuentes: ${web}#plazos`, "Escribe <b>seguros</b> o <b>pac</b> para ver solo unos.",
    filtro !== "pac" ? "🔔 ¿Quieres que te avise antes de que cierre cada seguro? Escribe <b>avísame de los seguros</b>." : ""].filter(x => x !== "").join("\n");
}

/** Lo último del BOCYL y el BOE sobre el campo (data/normativa.json, lo genera scraper/normativa.py). */
function textoNormativa(crudo, filtro, web) {
  const ok = it => it && typeof it.titulo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.fecha || "") &&
    /^https:\/\/(www\.)?(boe\.es|bocyl\.jcyl\.es)\//.test(it.url || "");
  const lista = (Array.isArray(crudo && crudo.items) ? crudo.items : []).filter(ok)
    .filter(it => !filtro || it.boletin === filtro).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  const titulo = filtro === "BOE" ? "Normativa agraria · BOE" : filtro === "BOCYL" ? "Normativa agraria · BOCYL" : "Normativa agraria (BOCYL y BOE)";
  if (!lista.length) return `<b>${titulo}</b>\nNo hay disposiciones recientes.`;
  const fila = it => `• ${fecha(it.fecha)} · <b>${esc(it.boletin === "BOE" ? "BOE" : "BOCYL")}</b> · ${esc(String(it.tema || "").slice(0, 40))}\n  <a href="${esc(it.url)}">${esc(it.titulo.slice(0, 170))}${it.titulo.length > 170 ? "…" : ""}</a>`;
  return [`📜 <b>${titulo}</b>`, "", ...lista.map(fila), "",
    `Todas, con buscador y filtros: ${web}#normativa`, "Escribe <b>normativa boe</b> o <b>normativa bocyl</b> para ver solo uno.",
    `Guías (cuaderno digital 2027, SIEX, seguros): ${web}#guias`].join("\n");
}

/** «trigo salamanca más de 240» -> { clave, lonja, dir, umbral }. Admite coma decimal, «>» y «<». */
function leerAviso(texto) {
  const t = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2").replace(/>/g, " mas ").replace(/</g, " menos ");
  const tokens = t.split(/[^a-z0-9.]+/).map(x => x.replace(/^\.+|\.+$/g, "")).filter(Boolean);
  const nums = tokens.filter(x => /^\d+(\.\d+)?$/.test(x));
  if (!nums.length) return { error: "falta el precio" };
  const umbral = Number(nums.at(-1));
  const dir = tokens.some(x => SUBE.has(x)) ? "sube" : tokens.some(x => BAJA.has(x)) ? "baja" : null;
  const lonja = tokens.map(x => LONJAS[x]).find(Boolean) || null;
  const resto = " " + tokens.filter(x => !/^\d/.test(x) && !SUBE.has(x) && !BAJA.has(x) && !LONJAS[x] && !RELLENO.has(x)).join(" ") + " ";
  let mejor = null;
  for (const [clave, , alias] of PRODUCTOS) for (const a of alias) {
    if (resto.includes(` ${a} `) && (!mejor || a.length > mejor.len)) mejor = { clave, len: a.length };
  }
  if (!mejor) return { error: "falta el producto" };
  if (!(umbral > 0 && umbral < 1e6)) return { error: "precio no válido" };
  return { clave: mejor.clave, lonja, dir, umbral };
}
/** Precio con el que se juzga un aviso: la lonja elegida o, si no hay, la que más paga (sube) o la que menos (baja). */
function evaluarAviso(a, lonjas) {
  const filas = lonjas.filter(l => !a.lonja || l.id === a.lonja)
    .flatMap(l => l.precios.filter(p => p.clave === a.clave && (!a.unidad || p.unidad === a.unidad)).map(p => ({ ...p, l })));
  if (!filas.length) return null;
  const f = filas.reduce((x, y) => (a.dir === "sube" ? (y.act > x.act ? y : x) : (y.act < x.act ? y : x)));
  return { fila: f, cumple: a.dir === "sube" ? f.act >= a.umbral : f.act <= a.umbral };
}
const nombreProd = c => (PRODUCTOS.find(p => p[0] === c) || [c, c])[1];
const nombreLonja = (id, lonjas) => { const l = lonjas.find(x => x.id === id); return l ? corto(l.nombre) : id; };
function textoAviso(a, lonjas) {
  return `${esc(nombreProd(a.clave))}${a.lonja ? ` en ${esc(nombreLonja(a.lonja, lonjas))}` : " en cualquier lonja"} · ${a.dir === "sube" ? "suba a" : "baje a"} ${precio(a.umbral, a.unidad)} ${esc(a.unidad)} ${a.dir === "sube" ? "o más" : "o menos"}`;
}
const AYUDA_AVISOS = ["🔔 <b>Avisos de precio</b>", "", "Escríbeme el producto, la lonja (si quieres) y el precio:",
  "• /aviso trigo salamanca 240", "• /aviso cebada más de 230", "• /aviso cerdo baja de 1,10", "",
  "Te escribiré cuando una sesión cruce ese precio. Ver los tuyos: /avisos · borrar: /borrar 1 o /borrar todos.",
  "Solo guardo tu número de chat y tus avisos (/borrar todos lo elimina)."].join("\n");

async function procesarAvisos(t, crudo, msg, lonjas, alm) {
  const chat = msg.chat.id;
  if (msg.chat.type !== "private") return "Los avisos personales se crean en privado: escríbeme directamente.";
  if (!alm) return "Los avisos personales aún no están activados. Mientras tanto puedes crearlos en la app: toca un producto y «Avisarme».";
  const lista = await alm.leer(chat);
  if (/^(avisos|mis avisos)$/.test(t)) {
    if (!lista.length) return "No tienes avisos. Crea uno así: /aviso trigo salamanca 240";
    return ["🔔 <b>Tus avisos</b>", "", ...lista.map((a, i) => {
      const e = evaluarAviso(a, lonjas);
      return `${i + 1}. ${textoAviso(a, lonjas)}${e ? ` · ahora ${precio(e.fila.act, e.fila.unidad)}` : ""}`;
    }), "", "Borrar: /borrar 1 · /borrar todos"].join("\n");
  }
  const mB = t.match(/^(?:borrar|quitar)(?: (todos|todo|\d{1,2}))?$/);
  if (mB) {
    if (!mB[1]) return "Dime cuál: /borrar 1 o /borrar todos. Mira los números con /avisos.";
    if (mB[1].startsWith("tod")) { await alm.guardar(chat, []); return "Hecho: he borrado todos tus avisos y tus datos."; }
    const n = Number(mB[1]);
    if (!(n >= 1 && n <= lista.length)) return `No tienes el aviso ${n}. Mira tus avisos con /avisos.`;
    const [quitado] = lista.splice(n - 1, 1);
    await alm.guardar(chat, lista);
    return `Borrado: ${textoAviso(quitado, lonjas)}.`;
  }
  const resto = String(crudo).replace(/^\s*\/?\s*(aviso|av[ií]same)(@\w+)?\s*/i, "").trim();
  if (!resto) return AYUDA_AVISOS;
  const p = leerAviso(resto);
  if (p.error) return `No lo he entendido (${p.error}).\n\n${AYUDA_AVISOS}`;
  if (lista.length >= MAX_AVISOS_CHAT) return `Ya tienes ${MAX_AVISOS_CHAT} avisos, el máximo. Borra alguno con /borrar 1.`;
  if (p.lonja && !lonjas.some(l => l.id === p.lonja)) return `La lonja de ${esc(p.lonja)} no tiene cotizaciones ahora mismo.`;
  const filas = lonjas.filter(l => !p.lonja || l.id === p.lonja).flatMap(l => l.precios.filter(x => x.clave === p.clave));
  if (!filas.length) return `${p.lonja ? esc(nombreLonja(p.lonja, lonjas)) : "Ninguna lonja"} no cotiza ${esc(nombreProd(p.clave).toLowerCase())} ahora mismo.`;
  const cuenta = {}; filas.forEach(x => { cuenta[x.unidad] = (cuenta[x.unidad] || 0) + 1; });
  const unidad = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
  const vals = filas.filter(x => x.unidad === unidad).map(x => x.act), ref = vals.reduce((s, x) => s + x, 0) / vals.length;
  if (p.umbral < ref / 3 || p.umbral > ref * 3) {
    return `¿Seguro? ${esc(nombreProd(p.clave))} está ahora a unos ${precio(Math.round(ref * 1000) / 1000, unidad)} ${esc(unidad)}. Escribe el precio en ${esc(unidad)}.`;
  }
  const a = { clave: p.clave, lonja: p.lonja, dir: p.dir || (p.umbral >= ref ? "sube" : "baja"), umbral: p.umbral, unidad, armado: true,
    creado: new Date().toISOString().slice(0, 10) };
  const e = evaluarAviso(a, lonjas);
  if (e && e.cumple) a.armado = false;
  lista.push(a);
  await alm.guardar(chat, lista);
  return [`✅ Aviso ${lista.length} creado: ${textoAviso(a, lonjas)}.`,
    e ? `Ahora: ${precio(e.fila.act, e.fila.unidad)} ${esc(e.fila.unidad)} (${esc(corto(e.fila.l.nombre))}, ${fecha(e.fila.l.fecha)}).` : "",
    a.armado ? "Te escribiré en cuanto una sesión llegue a ese precio." : "Ya se cumple ahora: te escribiré cuando vuelva a cruzar ese precio.",
    "Ver tus avisos: /avisos"].filter(Boolean).join("\n");
}

async function procesar(textoCrudo, msg, lonjas, web, alm) {
  const t = norm(String(textoCrudo || "").replace(/^\/([a-z_]+)(@\w+)?/i, "$1")).slice(0, 120);
  if (t === "miid") {
    return `Tu número de chat es <code>${esc(String(msg.chat.id))}</code>.\nPara recibir aquí lo que publica el robot de redes, guárdalo en GitHub como secreto <b>TELEGRAM_ADMIN_CHAT</b>. No es una contraseña, pero no hace falta compartirlo.`;
  }
  if (msg.chat.type === "private" && ADMIN_RE.test(t) && await esAdmin(msg.chat.id, alm)) {
    try { return await procesarAdmin(t, web, alm, textoCrudo); }
    catch { return "No he podido hacerlo ahora mismo (almacén o web sin respuesta). Prueba en unos minutos."; }
  }
  // Avisos personales de los plazos de los seguros agrarios (los manda scraper/recordatorios.py cada mañana)
  if (/^(alta seguros|avisame (de )?(los )?seguros|avisarme (de )?(los )?seguros|recuerdame (los )?seguros)\b/.test(t)) {
    if (!alm) return "Ahora mismo no puedo guardar avisos. Prueba en unos minutos.";
    try {
      const n = await alm.cmd("SCARD", "seguros:chats");
      if (n >= 5000) return "Ahora mismo no admito más avisos de seguros. Mira las fechas escribiendo <b>seguros</b>.";
      await alm.cmd("SADD", "seguros:chats", String(msg.chat.id));
      return ["✅ <b>Hecho.</b> Te escribiré por aquí, a las 9 de la mañana:", "• el día que <b>abra</b> un plazo de contratación de un seguro agrario,",
        "• cuando falten <b>7 días</b> y <b>1 día</b> para que <b>cierre</b>.", "",
        "Para ver ahora las fechas: <b>seguros</b>. Para dejar de recibirlos: <b>baja seguros</b>."].join("\n");
    } catch { return "No he podido guardar tu aviso ahora mismo. Prueba en unos minutos."; }
  }
  if (/^(baja seguros|no me avises (de )?(los )?seguros|quitar (aviso|avisos) (de )?(los )?seguros)\b/.test(t)) {
    if (!alm) return "Ahora mismo no puedo cambiar tus avisos. Prueba en unos minutos.";
    try { await alm.cmd("SREM", "seguros:chats", String(msg.chat.id)); return "Hecho: ya no te avisaré de los plazos de los seguros. Si cambias de idea: <b>avísame de los seguros</b>."; }
    catch { return "No he podido cambiar tus avisos ahora mismo. Prueba en unos minutos."; }
  }
  // Aviso diario (19:00) de las buenas horas para tratar mañana en un municipio (lo manda scraper/tratar.py)
  const mTratar = /^(?:alta tratar|avisame (?:para|de cuando|cuando) (?:se puede |pueda |puedo )?tratar|tratar avisame)(?: en)? (.{2,60})$/.exec(t);
  if (mTratar) {
    if (!alm) return "Ahora mismo no puedo guardar avisos. Prueba en unos minutos.";
    try {
      const crudo = String(textoCrudo || "").trim();
      const pedido = ((/tratar\s+en\s+(.{2,60})$/i.exec(crudo) || /tratar\s+(.{2,60})$/i.exec(crudo) || [])[1] || mTratar[1]).trim();
      const lugar = await buscarMunicipio(pedido);
      if (!lugar) return `No encuentro «${esc(pedido)}» en Castilla y León. Prueba con el nombre del municipio, por ejemplo: <b>avísame para tratar en Peñafiel</b>.`;
      if ((await alm.cmd("HLEN", "tratar:chats")) >= 5000) return "Ahora mismo no admito más avisos de tratamiento. Mira las horas en la web.";
      await alm.cmd("HSET", "tratar:chats", String(msg.chat.id), JSON.stringify(lugar));
      return [`✅ <b>Hecho.</b> Cada tarde, hacia las 19:00, te diré las buenas horas para tratar <b>al día siguiente</b> en <b>${esc(lugar.n)}</b> (${esc(lugar.p)}).`,
        "Se mira el viento, las rachas, la lluvia, la temperatura, la humedad y el delta T. Es orientativo: manda la etiqueta del producto.", "",
        "Para cambiar de municipio, vuelve a escribirlo. Para dejarlo: <b>baja tratar</b>."].join("\n");
    } catch { return "No he podido guardar tu aviso ahora mismo. Prueba en unos minutos."; }
  }
  if (/^(baja tratar|no me avises (de|para) tratar)\b/.test(t)) {
    if (!alm) return "Ahora mismo no puedo cambiar tus avisos. Prueba en unos minutos.";
    try { await alm.cmd("HDEL", "tratar:chats", String(msg.chat.id)); return "Hecho: ya no te mandaré las horas para tratar. Si cambias de idea: <b>avísame para tratar en</b> y tu municipio."; }
    catch { return "No he podido cambiar tus avisos ahora mismo. Prueba en unos minutos."; }
  }
  if (/^(tratar|tratamientos?|cuando trato|puedo tratar)\b/.test(t)) {
    return ["🌱 <b>¿Cuándo puedes tratar?</b>", "Te aviso cada tarde de las buenas horas del día siguiente en tu municipio.",
      "Escribe, por ejemplo: <b>avísame para tratar en Peñafiel</b>.", `Hora a hora y con tus propios límites: ${web}#tiempo`].join("\n");
  }
  if (/^(normativa|normas|bocyl|boe|novedades legales|leyes)\b/.test(t)) {
    try { return textoNormativa(await leerJSON(web, "data/normativa.json"), /\bboe\b/.test(t) ? "BOE" : /\bbocyl\b/.test(t) ? "BOCYL" : "", web); }
    catch { return "No he podido leer la normativa ahora mismo. Prueba en unos minutos."; }
  }
  if (/^(plazos|seguros?|seguros agrarios|pac|calendario)\b/.test(t)) {
    try { return textoPlazos(await leerJSON(web, "data/plazos.json"), /^seguro/.test(t) ? "seguro" : /^pac\b/.test(t) ? "pac" : "", diaMadrid(0), web); }
    catch { return "No he podido leer el calendario ahora mismo. Prueba en unos minutos."; }
  }
  if (/^(aviso|avisos|avisame|mis avisos|borrar|quitar)\b/.test(t)) {
    try { return await procesarAvisos(t, textoCrudo, msg, lonjas, alm); }
    catch { return "No he podido guardar o leer tus avisos ahora mismo. Prueba en unos minutos."; }
  }
  return responder(textoCrudo, lonjas, web);
}

async function cargar(origen) {
  if (cache.datos && Date.now() - cache.t < CACHE_MS) return cache.datos;
  const r = await fetch(new URL("data/precios.json", origen), { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  cache = { t: Date.now(), datos: sanear(await r.json()) };
  return cache.datos;
}

function origenDe(req) {
  if (process.env.LONJAS_WEB && /^https:\/\/[a-z0-9.-]+\/$/.test(process.env.LONJAS_WEB)) return process.env.LONJAS_WEB;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new Error("host");
  return `https://${host}/`;
}

async function manejador(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "solo POST" });
  const secreto = process.env.TELEGRAM_SECRETO || "";
  if (secreto.length < 16 || req.headers["x-telegram-bot-api-secret-token"] !== secreto) return res.status(401).json({ error: "no autorizado" });
  let cuerpo = req.body;
  if (typeof cuerpo === "string") { try { cuerpo = JSON.parse(cuerpo); } catch { cuerpo = null; } }
  const msg = cuerpo && cuerpo.message;
  if (!msg || !msg.chat || typeof msg.text !== "string") return res.status(200).json({});
  const privado = msg.chat.type === "private";
  if (!privado && !msg.text.startsWith("/")) return res.status(200).json({});
  await contarBot(msg.chat.id);
  let texto;
  try {
    const web = origenDe(req);
    texto = await procesar(msg.text, msg, await cargar(web), web, almacen());
  } catch {
    texto = "Ahora mismo no puedo leer los precios. Prueba en unos minutos.";
  }
  return res.status(200).json({ method: "sendMessage", chat_id: msg.chat.id, text: texto.slice(0, 4000), parse_mode: "HTML",
    disable_web_page_preview: true, ...(privado ? {} : { reply_to_message_id: msg.message_id }) });
}

module.exports = manejador;
module.exports.responder = responder;
module.exports.sanear = sanear;
module.exports.leerAviso = leerAviso;
module.exports.evaluarAviso = evaluarAviso;
module.exports.franjasDe = franjasDe;
module.exports.sha256 = sha256;
module.exports.textoPlazos = textoPlazos;
module.exports.textoNormativa = textoNormativa;
