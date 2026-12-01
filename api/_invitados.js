"use strict";
/* Claves de invitado para «Terreno y riego» (/panel/terreno.html). Las crea y las quita el dueño desde Telegram
   («invita a Pedro», «quita a Pedro», «invitados»). Solo abren esa herramienta: nunca el panel ni el Estudio.

   Formato de la clave: «rg-<id>-<secreto>», p. ej. rg-k3m9q2-ab12cd34ef56gh78 (id de 6 y secreto de 16 caracteres en
   base 32: 80 bits al azar). En el almacén (hash «terreno:invitados», campo = id) solo se guarda el nombre, la fecha y
   la huella scrypt del secreto con su sal: la clave entera no se guarda en ningún sitio. «terreno:uso» (hash, campo
   = id) guarda el último día que entró cada invitado.
   El «_» del nombre hace que Vercel no lo publique como dirección propia. */
const crypto = require("crypto");
const { config } = require("./_almacen");

const HASH = "terreno:invitados", USO = "terreno:uso";
const MAX_INVITADOS = 500;
const ALFABETO = "abcdefghijkmnpqrstuvwxyz23456789";          // sin l, o, 0, 1: no se confunden al copiarlas
const RE_CLAVE = /^rg-([a-z2-9]{6})-([a-z2-9]{16})$/;
const SCRYPT = { N: 16384, r: 8, p: 1 };

function azar(n) {
  const b = crypto.randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += ALFABETO[b[i] & 31];   // 32 símbolos: 5 bits exactos por byte, sin sesgo
  return s;
}

function huella(secreto, salHex) {
  return new Promise((ok, mal) => crypto.scrypt(secreto, Buffer.from(salHex, "hex"), 32, SCRYPT, (e, h) => e ? mal(e) : ok(h.toString("hex"))));
}

/** Comando de Upstash por su API REST (["HGET", ...]). null si el almacén no está configurado. */
function cmdUpstash() {
  const c = config();
  if (!c) return null;
  return async (...args) => {
    const r = await fetch(c.url, { method: "POST", headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" }, body: JSON.stringify(args) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error("almacén");
    return j.result;
  };
}

/** Nombre limpio para mostrar: letras, números, espacios, puntos y guiones; 1–40 caracteres. */
function limpiarNombre(s) {
  const n = String(s || "").replace(/[<>&"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return /^[\p{L}\p{N} .\-_]{1,40}$/u.test(n) ? n : "";
}
const igualNombre = (a, b) => a.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() ===
  b.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

async function listar(cmd) {
  const crudo = (await cmd("HGETALL", HASH)) || [];
  const usos = (await cmd("HGETALL", USO)) || [];
  const uso = {};
  for (let i = 0; i + 1 < usos.length; i += 2) uso[usos[i]] = usos[i + 1];
  const lista = [];
  for (let i = 0; i + 1 < crudo.length; i += 2) {
    try { const d = JSON.parse(crudo[i + 1]); lista.push({ id: crudo[i], nombre: d.nombre, creado: d.creado, uso: uso[crudo[i]] || null }); }
    catch { /* entrada estropeada: se ignora */ }
  }
  return lista.sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
}

/** Crea la clave de una persona. Devuelve { clave } o { error }. */
async function crear(cmd, nombreCrudo, hoy) {
  const nombre = limpiarNombre(nombreCrudo);
  if (!nombre) return { error: "nombre" };
  const lista = await listar(cmd);
  if (lista.some(x => igualNombre(x.nombre, nombre))) return { error: "repetido", nombre };
  if (lista.length >= MAX_INVITADOS) return { error: "lleno" };
  let id = azar(6);
  while (lista.some(x => x.id === id)) id = azar(6);
  const secreto = azar(16), sal = crypto.randomBytes(16).toString("hex");
  await cmd("HSET", HASH, id, JSON.stringify({ nombre, creado: hoy, sal, huella: await huella(secreto, sal) }));
  return { clave: `rg-${id}-${secreto}`, nombre };
}

/** Quita el acceso de una persona por su nombre. Devuelve el nombre quitado o null. */
async function quitar(cmd, nombreCrudo) {
  const nombre = limpiarNombre(nombreCrudo);
  if (!nombre) return null;
  const x = (await listar(cmd)).find(i => igualNombre(i.nombre, nombre));
  if (!x) return null;
  await cmd("HDEL", HASH, x.id);
  await cmd("HDEL", USO, x.id);
  return x.nombre;
}

/** ¿Es una clave válida? Devuelve el nombre del invitado o null. Apunta el día de uso. */
async function comprobar(cmd, clave, hoy) {
  const m = RE_CLAVE.exec(String(clave || ""));
  if (!m || !cmd) return null;
  const crudo = await cmd("HGET", HASH, m[1]);
  if (!crudo) return null;
  let d;
  try { d = JSON.parse(crudo); } catch { return null; }
  if (!d || !/^[0-9a-f]{32}$/.test(d.sal || "") || !/^[0-9a-f]{64}$/.test(d.huella || "")) return null;
  const h = await huella(m[2], d.sal);
  const ok = crypto.timingSafeEqual(Buffer.from(h, "hex"), Buffer.from(d.huella, "hex"));
  if (!ok) return null;
  if (hoy) cmd("HSET", USO, m[1], hoy).catch(() => {});   // no hace falta esperar
  return d.nombre || "invitado";
}

module.exports = { crear, quitar, listar, comprobar, cmdUpstash, limpiarNombre, RE_CLAVE, HASH, USO };
