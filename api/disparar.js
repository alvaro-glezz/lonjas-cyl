"use strict";
/* /api/disparar — lo llaman los relojes de Vercel (vercel.json → crons) para arrancar las tareas de GitHub a su hora.

   Seguridad: solo responde con la cabecera «Authorization: Bearer <CRON_SECRET>», que Vercel añade sola a sus
   relojes cuando existe la variable CRON_SECRET (16 caracteres o más). Sin ella no arranca nada.
   Qué tarea: la del reloj que ha saltado (cabecera x-vercel-cron-schedule, tabla en api/_reloj.js). Para probar a
   mano, con la misma cabecera de autorización: /api/disparar?t=precios.
   El resultado de cada arranque queda en Upstash (reloj:estado) y, si falla por el token de GitHub, en reloj:fallo:
   la tarea «Órdenes de Telegram» lo ve y te avisa por privado (scraper/ordenes.py). */
const crypto = require("crypto");
const { tareaDeReloj, TAREAS } = require("./_reloj");
const { dispararTarea } = require("./_github");
const { config, pipeline } = require("./_almacen");

function igual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function apuntar(tarea, r) {
  if (!config()) return;
  const cuando = new Date().toISOString();
  const cmds = [["HSET", "reloj:estado", tarea, JSON.stringify({ cuando, ok: r.ok, codigo: r.codigo, motivo: r.motivo })]];
  if (!r.ok && [401, 403, 404, 503].includes(r.codigo)) cmds.push(["SET", "reloj:fallo", JSON.stringify({ cuando, tarea, motivo: r.motivo }), "EX", 259200]);
  if (r.ok) cmds.push(["DEL", "reloj:fallo"]);
  try { await pipeline(cmds); } catch { /* el registro nunca impide el arranque */ }
}

async function manejador(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") return res.status(405).json({ error: "solo GET" });
  const secreto = (process.env.CRON_SECRET || "").trim();
  if (secreto.length < 16) return res.status(503).json({ error: "Falta la variable CRON_SECRET en Vercel (16 caracteres o más)" });
  const dada = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!igual(dada, secreto)) return res.status(401).json({ error: "no autorizado" });

  const deReloj = req.headers["x-vercel-cron-schedule"];
  const tarea = deReloj ? tareaDeReloj(deReloj) : String(req.query?.t || "");
  if (!tarea || !TAREAS[tarea]) return res.status(400).json({ error: "tarea desconocida", reloj: deReloj || null });

  const r = await dispararTarea(tarea);
  console.log(`[reloj] ${tarea}${deReloj ? ` (${deReloj})` : " (a mano)"}: ${r.ok ? "lanzada" : `NO lanzada: ${r.motivo}`}`);
  await apuntar(tarea, r);
  return res.status(r.ok ? 200 : r.codigo >= 500 ? r.codigo : 502).json({ tarea, ok: r.ok, motivo: r.motivo });
}

module.exports = manejador;
module.exports.igual = igual;
