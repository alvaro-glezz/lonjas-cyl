// Pruebas del robot de Telegram de Vercel (api/telegram.js). Uso: node scraper/pruebas/js/test_telegram_api.js
// Usa una copia fija de los precios (8 nov 2026) para que el resultado no cambie cada vez que cotiza una lonja.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const RAIZ = path.resolve(__dirname, "../../..");
const api = require(path.join(RAIZ, "api/telegram.js"));
const datos = JSON.parse(fs.readFileSync(path.join(__dirname, "datos/precios-8nov.json"), "utf8"));
let pedidas = 0;
const PLAN = { franjas: [
  { id: "manana", hora: "07:43", nombre: "Publicación de la mañana", dias: [0, 1, 2, 3, 4, 5, 6] },
  { id: "reel", hora: "13:13", nombre: "Reel del día", dias: [0, 1, 2, 3, 4, 5, 6] }] };
let ESTADO = { franjas: {} };
const redis = new Map(), sets = new Map(), hashes = new Map();
const REDIS_URL = "https://redis.example";
global.fetch = async (url, op = {}) => {
  if (String(url) === REDIS_URL) {                       // Upstash simulado (API REST: ["CMD", ...args])
    assert.strictEqual(op.headers.authorization, "Bearer tok");
    const [c, k, v] = JSON.parse(op.body);
    let result = null;
    if (c === "GET") result = redis.has(k) ? redis.get(k) : null;
    else if (c === "SET") { redis.set(k, v); result = "OK"; }
    else if (c === "DEL") { result = redis.delete(k) ? 1 : 0; }
    else if (c === "SADD") { (sets.get(k) || sets.set(k, new Set()).get(k)).add(v); result = 1; }
    else if (c === "SREM") { sets.get(k)?.delete(v); result = 1; }
    else if (c === "SCARD") { result = sets.get(k)?.size || 0; }
    else if (c === "HSET") { (hashes.get(k) || hashes.set(k, new Map()).get(k)).set(v, JSON.parse(op.body)[3]); result = 1; }
    else if (c === "HDEL") { hashes.get(k)?.delete(v); result = 1; }
    else if (c === "HLEN") { result = hashes.get(k)?.size || 0; }
    else if (c === "HGET") { result = hashes.get(k)?.get(v) ?? null; }
    else if (c === "HGETALL") { result = [...(hashes.get(k) || new Map())].flat(); }
    return { ok: true, json: async () => ({ result }) };
  }
  if (String(url).startsWith("https://geocoding-api.open-meteo.com/")) {
    const q = new URL(String(url)).searchParams.get("name");
    const res = q === "Peñafiel" ? [{ name: "Peñafiel", admin1: "Castilla y León", admin2: "Valladolid", latitude: 41.5996, longitude: -4.1172 }] : [{ name: q, admin1: "Galicia", latitude: 42, longitude: -8 }];
    return { ok: true, json: async () => ({ results: res }) };
  }
  if (String(url) === "https://lonjas.example/data/normativa.json") return { ok: true, json: async () => ({ items: [
    { fecha: "2026-11-26", boletin: "BOE", titulo: "Real Decreto 1059/2026", tema: "Ayudas y PAC", url: "https://www.boe.es/x" }] }) };
  if (String(url) === "https://lonjas.example/data/estudio-plan.json") return { ok: true, json: async () => PLAN };
  if (String(url) === "https://lonjas.example/data/instagram.json") return { ok: true, json: async () => ESTADO };
  pedidas++; assert.strictEqual(String(url), "https://lonjas.example/data/precios.json"); return { ok: true, json: async () => datos };
};

function llamar(body, cab = {}, metodo = "POST") {
  return new Promise(resolve => {
    const res = { _s: 200, status(s) { this._s = s; return this; }, json(j) { resolve({ s: this._s, j }); return this; } };
    api({ method: metodo, headers: { host: "lonjas.example", ...cab }, body }, res);
  });
}
const ok = { "x-telegram-bot-api-secret-token": "s".repeat(32) };
const msg = (text, type = "private") => ({ update_id: 1, message: { message_id: 7, chat: { id: 42, type }, text } });

(async () => {
  process.env.TELEGRAM_SECRETO = "s".repeat(32);
  assert.strictEqual((await llamar(msg("trigo"), {}, "GET")).s, 405);
  assert.strictEqual((await llamar(msg("trigo"), {})).s, 401);                                  // sin clave
  assert.strictEqual((await llamar(msg("trigo"), { "x-telegram-bot-api-secret-token": "mala-clave-de-32-caracteres-xxxx" })).s, 401);

  let r = await llamar(msg("Trigo"), ok);
  assert.strictEqual(r.s, 200); assert.strictEqual(r.j.method, "sendMessage"); assert.strictEqual(r.j.chat_id, 42);
  assert.match(r.j.text, /<b>Trigo<\/b> · €\/t/); assert.match(r.j.text, /Salamanca: <b>236<\/b> ▼ −2/);
  assert.match(r.j.text, /precio\/trigo\//);
  r = await llamar(msg("/maiz@LonjasCyLBot"), ok); assert.match(r.j.text, /<b>Maíz<\/b>/);
  r = await llamar(msg("león"), ok); assert.match(r.j.text, /Lonja de León<\/b> · sesión del 4 nov/); assert.match(r.j.text, /lonja\/leon\//);
  r = await llamar(msg("/lonjas"), ok); assert.match(r.j.text, /Lonja de Segovia: 5 nov/);
  r = await llamar(msg("corderos"), ok); assert.match(r.j.text, /Cordero/);
  r = await llamar(msg("alubias"), ok); assert.match(r.j.text, /León · Alubias · Canela: <b>1,30<\/b>/);
  r = await llamar(msg("<script>alert(1)</script>"), ok); assert.ok(!r.j.text.includes("<script>")); assert.match(r.j.text, /No he encontrado/);
  r = await llamar(msg("/start"), ok); assert.match(r.j.text, /Escríbeme un producto/);
  r = await llamar(msg("/miid"), ok); assert.match(r.j.text, /Tu número de chat es <code>42<\/code>/); assert.match(r.j.text, /TELEGRAM_ADMIN_CHAT/);
  r = await llamar(msg("hola a todos", "group"), ok); assert.deepStrictEqual(r.j, {});            // en grupos, solo comandos
  r = await llamar(msg("/trigo", "group"), ok); assert.strictEqual(r.j.reply_to_message_id, 7);
  r = await llamar({ update_id: 2, edited_message: {} }, ok); assert.deepStrictEqual(r.j, {});
  r = await llamar(JSON.stringify(msg("cebada")), ok); assert.match(r.j.text, /<b>Cebada<\/b>/);  // cuerpo como texto
  assert.strictEqual(pedidas, 1);                                                                // caché de 5 minutos

  // ---- avisos personales ----
  r = await llamar(msg("/aviso trigo salamanca 240"), ok); assert.match(r.j.text, /aún no están activados/);   // sin almacén
  process.env.UPSTASH_REDIS_REST_URL = REDIS_URL; process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  assert.deepStrictEqual(api.leerAviso("trigo salamanca más de 240"), { clave: "trigo", lonja: "salamanca", dir: "sube", umbral: 240 });
  assert.deepStrictEqual(api.leerAviso("cerdo selecto baja de 1,10"), { clave: "cerdo-selecto", lonja: null, dir: "baja", umbral: 1.1 });
  assert.deepStrictEqual(api.leerAviso("Cebada < 200 León"), { clave: "cebada", lonja: "leon", dir: "baja", umbral: 200 });
  assert.ok(api.leerAviso("salamanca 240").error);
  r = await llamar(msg("/aviso"), ok); assert.match(r.j.text, /Avisos de precio/);
  r = await llamar(msg("/aviso trigo salamanca 240"), ok);
  assert.match(r.j.text, /Aviso 1 creado: Trigo en Salamanca · suba a 240 €\/t o más/); assert.match(r.j.text, /Ahora: 236/);
  r = await llamar(msg("/aviso cerdo baja de 1,10"), ok); assert.match(r.j.text, /Aviso 2 creado: Cerdo normal en cualquier lonja · baje a 1,10 €\/kg vivo/);
  r = await llamar(msg("/aviso trigo 200"), ok); assert.match(r.j.text, /baje a 200/);              // sin dirección: por debajo del precio actual
  r = await llamar(msg("/aviso trigo 0,24"), ok); assert.match(r.j.text, /¿Seguro\?/);               // unidad equivocada
  r = await llamar(msg("/aviso trigo segovia sube a 220"), ok); assert.match(r.j.text, /Ya se cumple ahora/);
  const guardados = JSON.parse(redis.get("avisos:42"));
  assert.strictEqual(guardados.length, 4); assert.strictEqual(guardados[3].armado, false); assert.ok(sets.get("avisos:chats").has("42"));
  r = await llamar(msg("/avisos"), ok); assert.match(r.j.text, /1\. Trigo en Salamanca/); assert.match(r.j.text, /4\. Trigo en Segovia/);
  r = await llamar(msg("/borrar 2"), ok); assert.match(r.j.text, /Borrado: Cerdo normal/);
  assert.strictEqual(JSON.parse(redis.get("avisos:42")).length, 3);
  r = await llamar(msg("/borrar 9"), ok); assert.match(r.j.text, /No tienes el aviso 9/);
  r = await llamar(msg("/aviso trigo 240", "group"), ok); assert.match(r.j.text, /en privado/);
  r = await llamar(msg("/borrar todos"), ok); assert.match(r.j.text, /borrado todos/);
  assert.ok(!redis.has("avisos:42") && !sets.get("avisos:chats").has("42"));
  r = await llamar(msg("/avisos"), ok); assert.match(r.j.text, /No tienes avisos/);
  // ---- órdenes del dueño (solo el chat cuya huella está en admin:chat_sha) ----
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  r = await llamar(msg("estado"), ok); assert.match(r.j.text, /No he encontrado/);                 // aún no es el dueño
  r = await llamar(msg("no publiques el reel"), ok); assert.ok(!redis.has(`redes:pausa:${hoy}`));
  redis.set("admin:chat_sha", api.sha256("42"));
  r = await llamar(msg("no publiques el reel", "group"), ok); assert.ok(!redis.has(`redes:pausa:${hoy}`));   // en grupos, nunca
  r = await llamar(msg("No publiques el reel"), ok); assert.match(r.j.text, /hoy no se publica <b>Reel del día<\/b>/);
  assert.deepStrictEqual(JSON.parse(redis.get(`redes:pausa:${hoy}`)), ["reel"]);
  r = await llamar(msg("no publiques las patatas"), ok);
  assert.deepStrictEqual(JSON.parse(redis.get(`redes:pausa:${hoy}`)), ["reel", "hortalizas"]);
  ESTADO = { franjas: { [hoy]: ["manana"] } };
  r = await llamar(msg("estado"), ok);
  assert.match(r.j.text, /Publicación de la mañana: ✅ publicada/); assert.match(r.j.text, /Reel del día: ⏸️ no se publicará/);
  r = await llamar(msg("vuelve a publicar"), ok); assert.match(r.j.text, /hoy se publica con normalidad/); assert.ok(!redis.has(`redes:pausa:${hoy}`));
  r = await llamar(msg("no publiques nada mañana"), ok); assert.match(r.j.text, /mañana no se publica <b>nada<\/b>/);
  assert.ok([...redis.keys()].some(k => k.startsWith("redes:pausa:") && k !== `redes:pausa:${hoy}` && redis.get(k) === '["todo"]'));
  r = await llamar(msg("Prepara los reels de la semana"), ok); assert.match(r.j.text, /5 vistas previas/); assert.ok(redis.has("redes:preparar"));
  r = await llamar(msg("ordenes"), ok); assert.match(r.j.text, /Órdenes del dueño/);
  r = await llamar({ update_id: 3, message: { message_id: 8, chat: { id: 43, type: "private" }, text: "no publiques nada" } }, ok);
  assert.match(r.j.text, /No he encontrado/);                                                      // otra persona: nada

  // ---- invitados de la calculadora de riego (solo el dueño) ----
  r = await llamar({ update_id: 4, message: { message_id: 9, chat: { id: 43, type: "private" }, text: "invita a Pedro" } }, ok);
  assert.ok(!hashes.get("terreno:invitados")?.size);                                              // otra persona: no crea nada
  r = await llamar(msg("invitados"), ok); assert.match(r.j.text, /Aún no has invitado/);
  r = await llamar(msg("Invita a Pedro García"), ok);
  assert.match(r.j.text, /Acceso creado para <b>Pedro García<\/b>/);
  assert.match(r.j.text, /https:\/\/lonjas\.example\/panel\/terreno\.html/);
  const claveInv = /<code>(rg-[a-z2-9]{6}-[a-z2-9]{16})<\/code>/.exec(r.j.text)[1];
  const guardada = [...hashes.get("terreno:invitados").values()][0];
  assert.ok(!guardada.includes(claveInv.split("-")[2]));                                           // el secreto no se guarda
  r = await llamar(msg("invita a pedro garcia"), ok); assert.match(r.j.text, /ya tiene acceso/);     // mismo nombre (sin tildes)
  r = await llamar(msg("invita a ###"), ok); assert.match(r.j.text, /Pon un nombre corto/);
  r = await llamar(msg("invita a Lucía"), ok); assert.match(r.j.text, /Lucía/);
  // la calculadora acepta la clave de Pedro, no una inventada, y apunta el día de uso
  const terreno = require(path.join(__dirname, "..", "..", "..", "api", "terreno.js"));
  const inv = require(path.join(__dirname, "..", "..", "..", "api", "_invitados.js"));
  const cmdMock = async (...a) => { const res = await global.fetch(REDIS_URL, { method: "POST", headers: { authorization: "Bearer tok" }, body: JSON.stringify(a) }); return (await res.json()).result; };
  assert.strictEqual(await inv.comprobar(cmdMock, claveInv, "2026-12-01"), "Pedro García");
  assert.strictEqual(await inv.comprobar(cmdMock, claveInv.slice(0, -1) + (claveInv.endsWith("a") ? "b" : "a"), "2026-12-01"), null);
  assert.strictEqual(await inv.comprobar(cmdMock, "rg-zzzzzz-aaaaaaaaaaaaaaaa", "2026-12-01"), null);
  await new Promise(res => setTimeout(res, 20));
  r = await llamar(msg("invitados"), ok);
  assert.match(r.j.text, /Acceso a la calculadora de riego<\/b> \(2\)/); assert.match(r.j.text, /Pedro García<\/b> · desde el .* · entró por última vez el 1 dic/);
  assert.match(r.j.text, /Lucía<\/b> .* aún no ha entrado/);
  r = await llamar(msg("quita a Pedro García"), ok); assert.match(r.j.text, /Pedro García<\/b> ya no puede entrar/);
  assert.strictEqual(await inv.comprobar(cmdMock, claveInv, "2026-12-01"), null);                  // ya no entra
  r = await llamar(msg("quita a Nadie"), ok); assert.match(r.j.text, /No encuentro a «Nadie»/);
  r = await llamar(msg("ordenes"), ok); assert.match(r.j.text, /invita a Pedro/);
  assert.ok(typeof terreno === "function");

  // ---- plazos y seguros (lee data/plazos.json de la web) ----
  const PL = { plazos: [
    { id: "s", titulo: "Seguro de herbáceos de secano", tipo: "seguro", inicio: "2000-09-01", fin: "2999-12-20" },
    { id: "p", titulo: "Anticipo de la PAC", tipo: "cobro", inicio: "2000-10-16", fin: "2999-11-30" },
    { id: "v", titulo: "Viejo <b>", tipo: "seguro", inicio: "2000-01-01", fin: "2000-02-01" }] };
  const txt = api.textoPlazos(PL, "seguro", "2026-11-23", "https://lonjas.example/");
  assert.match(txt, /Seguro de herbáceos de secano/); assert.ok(!/Anticipo/.test(txt)); assert.ok(!/Viejo/.test(txt));
  assert.match(api.textoPlazos(PL, "pac", "2026-11-23", "w"), /Anticipo de la PAC/);
  assert.match(api.textoPlazos({ plazos: [] }, "", "2026-11-23", "w"), /No hay plazos próximos/);

  // ---- normativa ----
  const NOR = { items: [
    { fecha: "2026-11-26", boletin: "BOE", titulo: "Real Decreto 1059/2026 de ayudas <PAC>", tema: "Ayudas y PAC", url: "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-1" },
    { fecha: "2026-11-25", boletin: "BOCYL", titulo: "ORDEN AGR/1238/2026", tema: "Ayudas y PAC", url: "https://bocyl.jcyl.es/html/2026/11/25/html/x.do" },
    { fecha: "2026-11-27", boletin: "BOE", titulo: "Enlace raro", tema: "x", url: "https://malo.example/x" },
  ] };
  let tn = api.textoNormativa(NOR, "", "https://lonjas.example/");
  assert.match(tn, /Real Decreto 1059/); assert.match(tn, /&lt;PAC&gt;/); assert.ok(!/Enlace raro/.test(tn)); assert.match(tn, /#normativa/);
  assert.ok(!/ORDEN AGR/.test(api.textoNormativa(NOR, "BOE", "w")));
  assert.match(api.textoNormativa({ items: [] }, "", "w"), /No hay disposiciones/);
  r = await llamar(msg("normativa"), ok); assert.match(r.j.text, /Normativa agraria/); assert.match(r.j.text, /Real Decreto 1059/);
  r = await llamar(msg("/boe"), ok); assert.match(r.j.text, /Normativa agraria · BOE/);

  // ---- avisos de seguros: alta y baja ----
  r = await llamar(msg("Avísame de los seguros"), ok); assert.match(r.j.text, /Te escribiré por aquí/);
  assert.ok(sets.get("seguros:chats").has("42"));
  r = await llamar(msg("baja seguros"), ok); assert.match(r.j.text, /ya no te avisaré/); assert.ok(!sets.get("seguros:chats").has("42"));

  // ---- aviso de buenas horas para tratar ----
  r = await llamar(msg("Avísame para tratar en Peñafiel"), ok); assert.match(r.j.text, /Peñafiel<\/b> \(Valladolid\)/);
  assert.deepStrictEqual(JSON.parse(hashes.get("tratar:chats").get("42")), { n: "Peñafiel", p: "Valladolid", lat: 41.6, lon: -4.117 });
  r = await llamar(msg("avisame para tratar en Lugo"), ok); assert.match(r.j.text, /No encuentro/);
  r = await llamar(msg("baja tratar"), ok); assert.ok(!hashes.get("tratar:chats").has("42"));

  for (const t of ["trigo", "lechazo", "salamanca", "alubia", "vacas", "ovejas"]) {
    const x = (await llamar(msg(t), ok)).j.text; assert.ok(x.length < 4000, t); console.log(`— ${t}\n${x}\n`);
  }
  console.log("OK: todas las pruebas del robot de Telegram pasan");
})().catch(e => { console.error(e); process.exit(1); });
