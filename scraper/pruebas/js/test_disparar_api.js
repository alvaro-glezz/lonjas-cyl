// Pruebas de los relojes de Vercel (api/_reloj.js, api/_github.js, api/disparar.js y la lista «crons» de vercel.json).
// Uso: node scraper/pruebas/js/test_disparar_api.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const RAIZ = path.resolve(__dirname, "../../..");
const { RELOJ, TAREAS, tareaDeReloj } = require(path.join(RAIZ, "api/_reloj.js"));

// 1) vercel.json lleva exactamente los relojes de la tabla, todos hacia /api/disparar, y Vercel gratis los acepta
const vj = JSON.parse(fs.readFileSync(path.join(RAIZ, "vercel.json"), "utf8"));
assert.ok(Array.isArray(vj.crons), "vercel.json sin «crons»");
assert.deepStrictEqual(vj.crons.map(c => c.schedule).sort(), RELOJ.map(r => r[0]).sort(), "vercel.json y api/_reloj.js no coinciden");
assert.ok(vj.crons.every(c => c.path === "/api/disparar"));
assert.strictEqual(new Set(RELOJ.map(r => r[0])).size, RELOJ.length, "dos relojes con la misma expresión: no se sabría qué tarea arrancar");
assert.ok(RELOJ.length <= 100, "Vercel admite 100 relojes por proyecto");
for (const [e, t] of RELOJ) {
  const [min, hora, dm, mes, ds] = e.split(" ");
  // Plan gratuito: como mucho una vez al día (minuto y hora fijos)
  assert.ok(/^\d{1,2}$/.test(min) && +min < 60 && /^\d{1,2}$/.test(hora) && +hora < 24, `${e}: minuto y hora deben ser fijos`);
  assert.ok(dm === "*" && mes === "*" && /^(\*|[0-6](-[0-6])?)$/.test(ds), `${e}: día no admitido`);
  assert.ok(TAREAS[t], `${e}: tarea ${t} desconocida`);
  assert.strictEqual(tareaDeReloj(e), t);
}
assert.strictEqual(tareaDeReloj("  40   12 * * 1-6 "), "precios");
assert.strictEqual(tareaDeReloj("0 0 * * *"), null);

// 2) Cada tarea existe, se puede lanzar a mano y lo que se le pasa son entradas que la tarea tiene
for (const [nombre, t] of Object.entries(TAREAS)) {
  const yml = fs.readFileSync(path.join(RAIZ, ".github/workflows", t.archivo), "utf8");
  assert.ok(/^\s*workflow_dispatch:/m.test(yml), `${t.archivo} sin workflow_dispatch`);
  const disp = yml.slice(yml.indexOf("workflow_dispatch:"));
  for (const k of Object.keys(t.entradas)) assert.ok(new RegExp(`^\\s{6}${k}:`, "m").test(disp), `${t.archivo}: no tiene la entrada «${k}» (${nombre})`);
}
// Las de prueba por defecto se lanzan en serio, y las que mandan mensajes, como automáticas (candado y hora)
assert.strictEqual(TAREAS.tratar.entradas.probar, "no");
assert.strictEqual(TAREAS.recordatorios.entradas.probar, "no");
for (const t of ["tratar", "recordatorios", "informe"]) {
  assert.strictEqual(TAREAS[t].entradas.origen, "reloj");
  const yml = fs.readFileSync(path.join(RAIZ, ".github/workflows", TAREAS[t].archivo), "utf8");
  assert.ok(yml.includes("inputs.origen == 'reloj'") && yml.includes("scraper/una_vez.py reservar"), `${t}: sin candado`);
}

// 3) La dirección: autorización, qué tarea según el reloj, y la llamada a GitHub
let llamadas = [], respuestaGitHub = 204, upstash = [];
global.fetch = async (url, op) => {
  if (String(url).startsWith("https://redis.example")) { upstash.push(...JSON.parse(op.body)); return { ok: true, json: async () => JSON.parse(op.body).map(() => ({ result: "OK" })) }; }
  llamadas.push({ url: String(url), op });
  return { ok: respuestaGitHub < 300, status: respuestaGitHub, json: async () => ({}) };
};
function llamar(h, { metodo = "GET", cab = {}, url = "/api/disparar" } = {}) {
  return new Promise(resolve => {
    const res = { _s: 200, h: {}, status(s) { this._s = s; return this; }, json(j) { resolve({ s: this._s, j, h: this.h }); return this; }, end() { resolve({ s: this._s, h: this.h }); return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } };
    h({ method: metodo, url, query: Object.fromEntries(new URL(url, "https://x").searchParams), headers: cab }, res);
  });
}
(async () => {
  delete process.env.CRON_SECRET; delete process.env.GITHUB_DISPARO_TOKEN;
  const disparar = require(path.join(RAIZ, "api/disparar.js"));
  const OK = { authorization: "Bearer un-secreto-de-reloj-largo" };
  // Sin CRON_SECRET no arranca nada (y no se llama a GitHub)
  assert.strictEqual((await llamar(disparar, { cab: OK })).s, 503);
  process.env.CRON_SECRET = "corto";
  assert.strictEqual((await llamar(disparar, { cab: { authorization: "Bearer corto" } })).s, 503);
  process.env.CRON_SECRET = "un-secreto-de-reloj-largo";
  assert.strictEqual((await llamar(disparar, { metodo: "POST", cab: OK })).s, 405);
  assert.strictEqual((await llamar(disparar, { cab: { "x-vercel-cron-schedule": "40 12 * * 1-6" } })).s, 401);
  assert.strictEqual((await llamar(disparar, { cab: { authorization: "Bearer otro-secreto-de-reloj-xx", "x-vercel-cron-schedule": "40 12 * * 1-6" } })).s, 401);
  assert.strictEqual(llamadas.length, 0);
  // Reloj que no está en la tabla, o tarea inventada
  assert.strictEqual((await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "1 2 * * *" } })).s, 400);
  assert.strictEqual((await llamar(disparar, { cab: OK, url: "/api/disparar?t=borrar-todo" })).s, 400);
  // Sin token de GitHub: lo dice, sin llamar a GitHub
  let r = await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "40 12 * * 1-6" } });
  assert.strictEqual(r.s, 503); assert.match(r.j.motivo, /GITHUB_DISPARO_TOKEN/); assert.strictEqual(llamadas.length, 0);
  // Con todo: arranca «Actualizar precios» en main, con el token y sin enseñarlo
  process.env.GITHUB_DISPARO_TOKEN = "github_pat_secreto_de_prueba";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example"; process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  r = await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "40 12 * * 1-6" } });
  assert.strictEqual(r.s, 200); assert.deepStrictEqual(r.j, { tarea: "precios", ok: true, motivo: "lanzada" });
  assert.strictEqual(r.h["cache-control"], "no-store");
  assert.strictEqual(llamadas.length, 1);
  assert.strictEqual(llamadas[0].url, "https://api.github.com/repos/alvaro-glezz/lonjas-cyl/actions/workflows/actualizar-precios.yml/dispatches");
  assert.strictEqual(llamadas[0].op.method, "POST");
  assert.strictEqual(llamadas[0].op.headers.authorization, "Bearer github_pat_secreto_de_prueba");
  assert.deepStrictEqual(JSON.parse(llamadas[0].op.body), { ref: "main", inputs: {} });
  assert.ok(!JSON.stringify(r.j).includes("secreto"), "la respuesta no enseña ningún secreto");
  assert.ok(upstash.some(c => c[0] === "HSET" && c[1] === "reloj:estado" && c[2] === "precios"));
  // «Horas para tratar» se lanza en serio (probar=no)
  llamadas = [];
  r = await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "3 18 * * *" } });
  assert.deepStrictEqual(JSON.parse(llamadas[0].op.body), { ref: "main", inputs: { probar: "no", origen: "reloj" } });
  // A mano (?t=), con la misma autorización
  llamadas = [];
  r = await llamar(disparar, { cab: OK, url: "/api/disparar?t=redes" });
  assert.strictEqual(r.s, 200); assert.match(llamadas[0].url, /redes\.yml\/dispatches$/);
  // Token caducado: falla (502 para que Vercel lo marque) y queda apuntado para avisar al dueño
  respuestaGitHub = 401; upstash = [];
  r = await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "5 20 * * *" } });
  assert.strictEqual(r.s, 502); assert.strictEqual(r.j.ok, false); assert.match(r.j.motivo, /caducado/);
  assert.ok(upstash.some(c => c[0] === "SET" && c[1] === "reloj:fallo"));
  // Al volver a funcionar, se borra el aviso
  respuestaGitHub = 204; upstash = [];
  await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "5 20 * * *" } });
  assert.ok(upstash.some(c => c[0] === "DEL" && c[1] === "reloj:fallo"));
  // GitHub que no contesta
  global.fetch = async (url, op) => { if (String(url).startsWith("https://redis")) return { ok: true, json: async () => [] }; const e = new Error("x"); e.name = "AbortError"; throw e; };
  r = await llamar(disparar, { cab: { ...OK, "x-vercel-cron-schedule": "5 20 * * *" } });
  assert.strictEqual(r.s, 504); assert.match(r.j.motivo, /no respondió/);
  console.log("test_disparar_api: OK");
})().catch(e => { console.error(e); process.exit(1); });
