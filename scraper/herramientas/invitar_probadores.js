#!/usr/bin/env node
/* Crea las claves de la calculadora de riego para los probadores elegidos y le manda al dueño, por su chat privado
   de Telegram, un mensaje por persona listo para reenviar (enlace, clave, para qué sirve, guía rápida y qué queremos saber).
   Lo lanza el workflow «Invitar probadores del riego» (invitar-probadores.yml).

   Entrada (variable LISTA, JSON): [{ "nombre": "Dani", "coste": "pregunta sobre su coste", "nota": "consejo para su caso" }, …]
   - Las claves se crean igual que con «invita a …» en el bot (api/_invitados.js): en Upstash solo queda la huella scrypt.
   - Las claves NO se escriben en el registro de la ejecución ni en el repositorio: solo van al chat privado del dueño.
   - Si alguien ya tenía clave, no se crea otra (se avisa: «quita a …» y vuelve a lanzarlo). */
"use strict";
const path = require("path");
const INV = require(path.join(__dirname, "..", "..", "api", "_invitados.js"));

const ENLACE = process.env.ENLACE || "https://lonjas-cyl-khaki.vercel.app/panel/terreno.html";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hoyMadrid = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());

function mensaje(p, clave) {
  return [
    `Hola, ${esc(p.nombre)} 👋 Soy Álvaro, de Lonjas CyL. ¡Gracias por apuntarte a probar el simulador de riego! Te hemos elegido 🙌`,
    "",
    "🔑 <b>Tu acceso</b>",
    `• Entra en: ${esc(ENLACE)}`,
    `• Tu clave: <code>${esc(clave)}</code>`,
    "Es solo para ti, no la compartas. Marca «Recordar en este dispositivo» y no tendrás que volver a escribirla.",
    "",
    "💧 <b>¿Para qué sirve?</b>",
    "Marcas tu parcela del SIGPAC y te calcula cuánta agua pide tu cultivo, cuándo y cuánto regar, lo que cuesta bombear (luz o gasóleo) y qué sistema te sale más a cuenta, con el clima y el suelo de tu zona.",
    "",
    "⚡ <b>Guía rápida (5 minutos)</b>",
    "1. Toca «⌖ Recinto SIGPAC» y luego tu parcela en el mapa (o escribe su referencia SIGPAC).",
    "2. Abre «💬 Asistente» y contesta sus preguntas. Si no sabes un dato, pulsa «No lo sé» o «Usa valores típicos para el resto».",
    "3. Mira los resultados: el riego, el agua de la campaña (m³/ha y número de riegos), el bombeo y lo que cuesta por hectárea.",
    "4. Si quieres, pulsa «Compara los tres sistemas» o saca la memoria en PDF.",
    ...(p.nota ? ["", `👉 ${esc(p.nota)}`] : []),
    "",
    "🎯 <b>Lo que necesitamos de ti</b>",
    "Está en pruebas y queremos saber dos cosas: si te resulta útil y si los números se parecen a la realidad de tu finca. Cuando la pruebes, contéstanos a este mensaje (vale una nota de voz):",
    "• ¿Los m³/ha y el número de riegos se parecen a lo que regaste esta campaña?",
    `• ${esc(p.coste || "¿Lo que calcula del coste de regar se parece a lo que pagas?")}`,
    "• ¿Qué te ha sobrado, qué te ha faltado o qué no has entendido?",
    "",
    "Los cálculos son orientativos y no sustituyen un proyecto de riego. Si quieres que borremos tus datos, dínoslo. ¡Gracias! 🌱",
  ].join("\n");
}

async function telegram(texto) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TOKEN}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.ADMIN, text: texto, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram: ${j.description || r.status}`);
}

async function main() {
  const lista = JSON.parse(process.env.LISTA || "[]");
  if (!Array.isArray(lista) || !lista.length) throw new Error("LISTA vacía");
  if (!process.env.TOKEN || !process.env.ADMIN) throw new Error("Faltan TELEGRAM_TOKEN o TELEGRAM_ADMIN_CHAT");
  const cmd = INV.cmdUpstash();
  if (!cmd) throw new Error("Falta el almacén (Upstash)");
  const hoy = hoyMadrid(), hechos = [], avisos = [];
  for (const p of lista) {
    const r = await INV.crear(cmd, p.nombre, hoy);
    if (r.error) { avisos.push(`${p.nombre}: ${r.error === "repetido" ? "ya tenía clave (escribe «quita a " + r.nombre + "» y vuelve a lanzarlo)" : r.error}`); continue; }
    hechos.push({ ...p, nombre: r.nombre, clave: r.clave });
  }
  await telegram([`🔑 <b>Claves de los probadores del simulador de riego</b> (${hechos.length})`, "",
    "Abajo va un mensaje por persona: reenvíaselo o cópialo y pégalo en WhatsApp, Instagram o correo.",
    ...(avisos.length ? ["", "⚠️ " + avisos.map(esc).join("\n⚠️ ")] : []), "",
    "Para quitar el acceso a alguien: <b>quita a</b> y su nombre. Para ver quién entra: <b>invitados</b>."].join("\n"));
  for (const p of hechos) await telegram(mensaje(p, p.clave));
  console.log(`Claves creadas: ${hechos.length} (${hechos.map((p) => p.nombre).join(", ")}). Avisos: ${avisos.length}. Las claves solo van al chat privado.`);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { mensaje };
