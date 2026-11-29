"use strict";
/* Normativa agraria: lo que publican el BOCYL y el BOE que afecta al campo de Castilla y León.
   Lee data/normativa.json, que genera cada mañana el robot (scraper/normativa.py) con los datos abiertos
   de la Junta (BOCYL) y la API del BOE. Aquí solo se muestra: se valida todo antes de pintarlo. */
const RUTA_NORMATIVA = "data/normativa.json";
const NORMATIVA = { items: null, generado: null, dias: 90, cargando: null, error: false, tema: "", boletin: "", q: "" };
const HOSTS_NORMATIVA = /^https:\/\/(www\.)?(boe\.es|bocyl\.jcyl\.es)\//;

function sanearNormativa(crudo) {
  if (!crudo || typeof crudo !== "object" || !Array.isArray(crudo.items)) throw new Error("Formato no válido");
  const items = [];
  for (const it of crudo.items.slice(0, 400)) {
    if (!it || typeof it !== "object") continue;
    const fecha = fechaOk(it.fecha), titulo = texto(it.titulo, 600), url = urlHttps(it.url);
    if (!fecha || !titulo || !url || !HOSTS_NORMATIVA.test(url)) continue;
    items.push({ fecha, titulo, url, boletin: it.boletin === "BOE" ? "BOE" : "BOCYL",
      organismo: texto(it.organismo, 200), tema: texto(it.tema, 60) || "Otros asuntos agrarios" });
  }
  items.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { items, generado: fechaOk(crudo.generado), dias: Math.min(365, Math.max(1, Number(crudo.dias) || 90)) };
}

function cargarNormativa() {
  if (NORMATIVA.items || NORMATIVA.cargando) return NORMATIVA.cargando;
  NORMATIVA.cargando = fetch(RUTA_NORMATIVA, { cache: "no-cache" })
    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(j => { Object.assign(NORMATIVA, sanearNormativa(j)); NORMATIVA.error = false; })
    .catch(() => { NORMATIVA.error = true; })
    .finally(() => { NORMATIVA.cargando = null; if (location.hash.slice(1) === "normativa") router(); });
  return NORMATIVA.cargando;
}

/** Quita tildes y pasa a minúsculas para buscar «regadío» escribiendo «regadio». */
function normalNorm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

function filtrarNormativa() {
  const q = normalNorm(NORMATIVA.q).trim();
  return (NORMATIVA.items || []).filter(it =>
    (!NORMATIVA.tema || it.tema === NORMATIVA.tema) &&
    (!NORMATIVA.boletin || it.boletin === NORMATIVA.boletin) &&
    (!q || normalNorm(it.titulo + " " + it.organismo).includes(q)));
}

/** «ORDEN AGR/1238/2026, de 13 de noviembre, por la que…» → cabecera corta y el resto como texto. */
function partirTitulo(t) {
  const m = t.match(/^(.{6,90}?),\s+(por (?:la|el) que|relativo|sobre)\b/i);
  return m ? { cab: m[1], resto: t.slice(m[1].length + 1).trim() } : { cab: "", resto: t };
}

function filaNorma(it) {
  const { cab, resto } = partirTitulo(it.titulo);
  return `<a class="norma" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">
    <span class="norma-meta"><span class="pastilla ${it.boletin === "BOE" ? "p-dia" : "p-pend"}">${it.boletin}</span> ${esc(fechaCorta(it.fecha))} · ${esc(it.tema)}</span>
    ${cab ? `<b>${esc(cab)}</b>` : ""}
    <span class="norma-texto">${esc(resto.charAt(0).toUpperCase() + resto.slice(1))}</span>
  </a>`;
}

function vistaNormativa() {
  if (!NORMATIVA.items) {
    if (!NORMATIVA.error) { cargarNormativa(); return '<div class="vacio"><b>Cargando…</b></div>'; }
    return '<div class="vacio"><b>No se ha podido cargar la normativa</b>Comprueba la conexión y vuelve a intentarlo.</div>';
  }
  const temas = [...new Set(NORMATIVA.items.map(i => i.tema))].sort((a, b) =>
    NORMATIVA.items.filter(i => i.tema === b).length - NORMATIVA.items.filter(i => i.tema === a).length);
  const lista = filtrarNormativa();
  const chip = (attr, valor, actual, txt) => `<button class="chip" type="button" ${attr}="${esc(valor)}" aria-pressed="${valor === actual}">${esc(txt)}</button>`;
  return `<section class="seccion">
    <div class="cab-lonja"><h2>Normativa agraria</h2>
      <div class="meta">Lo que han publicado el BOCYL y el BOE sobre el campo en los últimos ${NORMATIVA.dias} días.${NORMATIVA.generado ? ` Revisado el ${fechaLarga(NORMATIVA.generado)}.` : ""}</div></div>
    <input class="buscar" type="search" data-norm-q placeholder="Buscar: PAC, ovino, regadío, seguro…" value="${esc(NORMATIVA.q)}" aria-label="Buscar en la normativa">
    <div class="filtros" role="group" aria-label="Boletín">${chip("data-norm-bol", "", NORMATIVA.boletin, "Todos")}${chip("data-norm-bol", "BOCYL", NORMATIVA.boletin, "BOCYL (Junta)")}${chip("data-norm-bol", "BOE", NORMATIVA.boletin, "BOE (Estado)")}</div>
    <div class="filtros" role="group" aria-label="Tema">${chip("data-norm-tema", "", NORMATIVA.tema, "Todos los temas")}${temas.map(t => chip("data-norm-tema", t, NORMATIVA.tema, t)).join("")}</div>
    <p class="nota" data-norm-cuenta>${lista.length} disposicion${lista.length === 1 ? "" : "es"}</p>
    <div class="normas" data-norm-lista>${lista.length ? lista.slice(0, 120).map(filaNorma).join("") : '<div class="vacio sin-borde">No hay nada con ese filtro.</div>'}</div>
    <p class="nota">Selección automática: se quedan fuera los nombramientos, oposiciones, la pesca marítima, los informes de impacto ambiental y los convenios. Puede haber algo que se cuele o que falte: lo que vale es el texto publicado en el boletín oficial. Fuentes: <a href="https://bocyl.jcyl.es/" target="_blank" rel="noopener noreferrer">BOCYL</a> (datos abiertos de la Junta de Castilla y León) y <a href="https://www.boe.es/" target="_blank" rel="noopener noreferrer">BOE</a> (API de datos abiertos).</p>
  </section>`;
}

/* Al escribir no se repinta toda la pantalla (se perdería el foco del cuadro): solo la lista y la cuenta. */
function repintarListaNormativa() {
  const lista = filtrarNormativa();
  const caja = document.querySelector("[data-norm-lista]"), cuenta = document.querySelector("[data-norm-cuenta]");
  if (caja) caja.innerHTML = lista.length ? lista.slice(0, 120).map(filaNorma).join("") : '<div class="vacio sin-borde">No hay nada con ese filtro.</div>';
  if (cuenta) cuenta.textContent = `${lista.length} disposicion${lista.length === 1 ? "" : "es"}`;
}

document.addEventListener("click", e => {
  const t = e.target.closest("[data-norm-tema], [data-norm-bol]");
  if (!t) return;
  if (t.hasAttribute("data-norm-tema")) NORMATIVA.tema = t.dataset.normTema;
  else NORMATIVA.boletin = t.dataset.normBol;
  router();
});
document.addEventListener("input", e => {
  if (!e.target.matches("[data-norm-q]")) return;
  NORMATIVA.q = e.target.value.slice(0, 80);
  repintarListaNormativa();
});
