"use strict";
/* Arrancar una tarea de GitHub Actions desde Vercel («workflow_dispatch»).

   Variable de Vercel: GITHUB_DISPARO_TOKEN = un token «fine-grained» de GitHub limitado al repositorio
   lonjas-cyl con un único permiso: «Actions: Read and write». Con él solo se pueden lanzar (y ver) tareas: no
   puede tocar el código, ni los secretos, ni otros repositorios. Nunca se escribe en el código ni en el chat.
   Repositorio: el de Vercel (VERCEL_GIT_REPO_OWNER / _SLUG) o, si no, alvaro-glezz/lonjas-cyl. */
const { TAREAS } = require("./_reloj");

function repositorio() {
  const d = process.env.VERCEL_GIT_REPO_OWNER, n = process.env.VERCEL_GIT_REPO_SLUG;
  const r = d && n ? `${d}/${n}` : "alvaro-glezz/lonjas-cyl";
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r) ? r : "alvaro-glezz/lonjas-cyl";
}

/** Lanza la tarea `nombre` (clave de TAREAS). Devuelve { ok, codigo, motivo } sin datos secretos. */
async function dispararTarea(nombre, { espera = 10000 } = {}) {
  const t = TAREAS[nombre];
  if (!t) return { ok: false, codigo: 400, motivo: "tarea desconocida" };
  const token = (process.env.GITHUB_DISPARO_TOKEN || "").trim();
  if (!token) return { ok: false, codigo: 503, motivo: "falta GITHUB_DISPARO_TOKEN en Vercel" };
  const c = new AbortController();
  const reloj = setTimeout(() => c.abort(), espera);
  try {
    const r = await fetch(`https://api.github.com/repos/${repositorio()}/actions/workflows/${t.archivo}/dispatches`, {
      method: "POST", signal: c.signal,
      headers: {
        accept: "application/vnd.github+json", authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28", "user-agent": "lonjas-cyl-reloj", "content-type": "application/json",
      },
      body: JSON.stringify({ ref: "main", inputs: t.entradas }),
    });
    if (r.ok) return { ok: true, codigo: r.status, motivo: "lanzada" };
    // 401: token caducado o mal copiado · 403: sin permiso «Actions» · 404: repositorio o tarea que el token no ve
    const motivo = { 401: "token de GitHub no válido o caducado", 403: "el token no tiene permiso «Actions: Read and write»",
      404: "el token no ve el repositorio o la tarea", 422: "GitHub rechazó la orden (¿tarea sin workflow_dispatch?)" }[r.status];
    return { ok: false, codigo: r.status, motivo: motivo || `GitHub respondió ${r.status}` };
  } catch (e) {
    return { ok: false, codigo: 504, motivo: e.name === "AbortError" ? "GitHub no respondió a tiempo" : "no se pudo llamar a GitHub" };
  } finally {
    clearTimeout(reloj);
  }
}

module.exports = { dispararTarea, repositorio };
