/* Buzón de opiniones de /api/terreno (accion=opinion / opiniones) y caché de claves de invitado.
   Upstash simulado en memoria: no toca ningún servicio real ni data/. */
"use strict";
const assert = require("assert");
const path = require("path");
const crypto = require("crypto");

const raiz = path.join(__dirname, "..", "..", "..", "api");
const api = require(path.join(raiz, "terreno.js"));
const T = require(path.join(raiz, "_terreno.js"));

const kv = new Map(), pedidas = [];
globalThis.fetch = async (url, op = {}) => {
  const u = new URL(String(url));
  if (u.hostname !== "redis.example") throw new Error("host inesperado " + u.hostname);
  const cmds = JSON.parse(op.body);
  pedidas.push(cmds);
  const out = cmds.map(([c, k, ...a]) => {
    if (c === "INCR") { kv.set(k, (kv.get(k) || 0) + 1); return { result: kv.get(k) }; }
    if (c === "EXPIRE") return { result: 1 };
    if (c === "LPUSH") { const l = kv.get(k) || []; l.unshift(a[0]); kv.set(k, l); return { result: l.length }; }
    if (c === "LTRIM") { kv.set(k, (kv.get(k) || []).slice(Number(a[0]), Number(a[1]) + 1)); return { result: "OK" }; }
    if (c === "LRANGE") return { result: (kv.get(k) || []).slice(Number(a[0]), Number(a[1]) + 1) };
    throw new Error("comando inesperado " + c);
  });
  return { ok: true, json: async () => out };
};

const llamar = (query, clave, metodo = "GET", body) => new Promise(resolve => {
  const res = { _s: 200, _h: {}, setHeader(k, v) { this._h[k] = v; }, status(s) { this._s = s; return this; },
    json(j) { resolve({ s: this._s, j, h: this._h }); return this; }, send(b) { resolve({ s: this._s, b, h: this._h }); return this; } };
  api({ method: metodo, headers: { authorization: "Bearer " + clave }, query, body }, res);
});

(async () => {
  process.env.PANEL_CLAVE = "d".repeat(16);
  const sal = "00112233445566778899aabbccddeeff", invitada = "abcd-efgh-jkmn-pqrs";
  const huella = crypto.scryptSync(invitada, Buffer.from(sal, "hex"), 32, { N: 16384, r: 8, p: 1 }).toString("hex");
  api._invitados = [{ nombre: "agricultor-01", sal, huella }];
  const dueño = "d".repeat(16);

  /* Validación pura */
  assert.ok(T.limpiarOpinion(null).error);
  assert.ok(T.limpiarOpinion([]).error);
  assert.ok(T.limpiarOpinion({}).error, "vacía");
  assert.ok(T.limpiarOpinion({ valoracion: 6 }).error);
  assert.ok(T.limpiarOpinion({ valoracion: 2.5 }).error);
  let o = T.limpiarOpinion({ valoracion: "5", util: "x".repeat(5000), contacto: "600 000 000", perfil: { sistema: "<b>", ha: -3 } }).opinion;
  assert.strictEqual(o.valoracion, 5); assert.strictEqual(o.util.length, 1500);
  assert.strictEqual(o.contacto, "", "sin permiso no se guarda el contacto");
  assert.strictEqual(o.perfil.sistema, "otro"); assert.strictEqual(o.perfil.ha, null);
  o = T.limpiarOpinion({ mejorar: "  más cultivos\u0000 ", permiteContacto: true, contacto: "@pepe", vista: "pro" }).opinion;
  assert.strictEqual(o.mejorar, "más cultivos"); assert.strictEqual(o.contacto, "@pepe"); assert.strictEqual(o.vista, "pro"); assert.strictEqual(o.valoracion, null);

  /* Sin Upstash: aviso claro, no un fallo */
  delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.KV_REST_API_URL;
  let x = await llamar({ accion: "opinion" }, invitada, "POST", { valoracion: 4 });
  assert.strictEqual(x.s, 503); assert.match(x.j.error, /no está configurado/);
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";

  /* Sin clave, nada */
  x = await llamar({ accion: "opinion" }, "mala-clave-de-prueba", "POST", { valoracion: 4 });
  assert.strictEqual(x.s, 401);
  /* POST solo para opinion */
  assert.strictEqual((await llamar({ accion: "recinto" }, dueño, "POST")).s, 405);
  assert.strictEqual((await llamar({ accion: "opinion" }, dueño, "PUT", {})).s, 405);

  /* Guardar */
  x = await llamar({ accion: "opinion" }, invitada, "POST", { valoracion: 4, util: "el balance", perfil: { cultivo: "maíz", sistema: "pivot", ha: 40 } });
  assert.strictEqual(x.s, 200, JSON.stringify(x.j)); assert.strictEqual(x.h["X-Terreno-Acceso"], "invitado");
  x = await llamar({ accion: "opinion" }, invitada, "POST", JSON.stringify({ mejorar: "texto en crudo" }));
  assert.strictEqual(x.s, 200, "cuerpo como texto");
  assert.strictEqual((await llamar({ accion: "opinion" }, invitada, "POST", "{no es json")).s, 400);
  assert.strictEqual((await llamar({ accion: "opinion" }, invitada, "POST", { valoracion: 9 })).s, 400);
  assert.strictEqual((await llamar({ accion: "opinion" }, invitada, "POST", "x".repeat(9000))).s, 400);

  /* Leer: solo el dueño */
  assert.strictEqual((await llamar({ accion: "opiniones" }, invitada)).s, 403);
  x = await llamar({ accion: "opiniones" }, dueño);
  assert.strictEqual(x.s, 200); assert.strictEqual(x.j.opiniones.length, 2);
  assert.strictEqual(x.j.opiniones[1].quien, "agricultor-01"); assert.strictEqual(x.j.opiniones[1].perfil.cultivo, "maíz");
  assert.ok(!JSON.stringify(x.j).includes(invitada), "la clave nunca se guarda");
  assert.ok(!JSON.stringify([...kv.keys()]).includes(invitada), "ni en las claves del almacén");

  /* Cupo diario por clave */
  let ultimo;
  for (let i = 0; i < 8; i++) ultimo = await llamar({ accion: "opinion" }, invitada, "POST", { valoracion: 3 });
  assert.strictEqual(ultimo.s, 429);
  assert.strictEqual((await llamar({ accion: "opinion" }, dueño, "POST", { valoracion: 5 })).s, 200, "el cupo es por clave");

  /* Caché de invitados: la segunda petición no repite el scrypt, y cortar invitados sigue funcionando */
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) await llamar({ accion: "opiniones" }, invitada);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 400, `20 peticiones de invitado en ${ms.toFixed(0)} ms: la caché no funciona`);
  process.env.TERRENO_SIN_INVITADOS = "1";
  assert.strictEqual((await llamar({ accion: "opiniones" }, invitada)).s, 401, "el corte manda sobre la caché");
  delete process.env.TERRENO_SIN_INVITADOS;
  api._invitados = [];
  assert.strictEqual((await llamar({ accion: "opiniones" }, invitada)).s, 401, "quitar al invitado manda sobre la caché");

  /* Generador de claves: formato que acepta la API, sin repetidas, y su huella abre la herramienta */
  const K = require(path.join(__dirname, "..", "..", "herramientas", "claves_invitado.js"));
  const vistas = new Set();
  for (let i = 0; i < 300; i++) { const c = K.clave(); assert.match(c, /^[a-hj-km-np-z2-9]{4}(-[a-hj-km-np-z2-9]{4}){3}$/); vistas.add(c); }
  assert.strictEqual(vistas.size, 300);
  const nueva = K.clave(); api._invitados = [{ nombre: "agricultor-02", ...K.huella(nueva) }];
  assert.strictEqual((await llamar({ accion: "opiniones" }, nueva)).s, 403, "entra como invitado (y no lee el buzón)");

  console.log("test_terreno_opinion: OK");
})().catch(e => { console.error(e); process.exit(1); });
