"use strict";
/* Mercado › Mundo: Castilla y León frente al resto de España, la UE y el mundo.
   Lee data/mundo.json (scraper/mundo.py): precios semanales de cereales que publica la Comisión Europea y el informe
   mensual WASDE del USDA. Solo fuentes públicas que permiten reutilizar sus datos; los futuros van como enlaces. */
const RUTA_MUNDO = "data/mundo.json";
const MUNDO = { datos: null, cargando: null, error: false, prod: "trigo-pienso", cultivo: "trigo" };

const ENLACES_FUTUROS = [
  ["Trigo panificable · Euronext París", "La referencia de Europa, en €/t", "https://live.euronext.com/en/product/commodities-futures/EBM-DPAR"],
  ["Cereales y soja · CME Chicago", "Maíz, trigo y soja de EE. UU., en centavos de dólar por bushel", "https://www.cmegroup.com/markets/agriculture/grains.html"],
  ["AMIS Market Monitor (FAO y otros)", "Resumen mensual del mercado mundial de trigo, maíz, arroz y soja", "https://www.amis-outlook.org/market-monitor"],
  ["Informe WASDE del USDA", "El informe mensual que más mueve los futuros", "https://www.usda.gov/oce/commodity/wasde"],
];
const ENLACES_LONJAS = [
  ["Lonja del Ebro (Zaragoza)", "Cereal del valle del Ebro y del noreste", "https://www.ebro.org/"],
  ["Mercolleida (Lleida)", "Referencia nacional del porcino, también vacuno, ovino y cereal", "https://www.mercolleida.com/"],
];

const mNum1 = v => Number(v).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mNum0 = v => Number(v).toLocaleString("es-ES", { maximumFractionDigits: 0 });
function numOk(v, min, max) { return typeof v === "number" && isFinite(v) && v >= min && v <= max ? v : null; }

function sanearMundo(c) {
  if (!c || typeof c !== "object") throw new Error("Formato no válido");
  const out = { generado: fechaOk(c.generado), europa: null, wasde: null };
  const e = c.europa;
  if (e && Array.isArray(e.productos) && e.semana) {
    const productos = [];
    for (const p of e.productos.slice(0, 12)) {
      if (!p || !RE_ID.test(String(p.id || ""))) continue;
      const espana = (Array.isArray(p.espana) ? p.espana : []).slice(0, 40).map(x => ({
        plaza: texto(x && x.plaza, 40), cyl: !!(x && x.cyl), precio: numOk(x && x.precio, 10, 2000),
        ant: numOk(x && x.ant, 10, 2000), fase: texto(x && x.fase, 40),
      })).filter(x => x.plaza && x.precio != null);
      const paises = (Array.isArray(p.paises) ? p.paises : []).slice(0, 30).map(x => ({
        pais: texto(x && x.pais, 30), precio: numOk(x && x.precio, 10, 2000), dif: numOk(x && x.dif, -500, 500),
        plazas: Math.max(0, Math.min(99, Number(x && x.plazas) || 0)),
        fases: (Array.isArray(x && x.fases) ? x.fases : []).slice(0, 4).map(f => texto(f, 40)).filter(Boolean),
        semana: fechaOk(x && x.semana),
      })).filter(x => x.pais && x.precio != null);
      if (espana.length || paises.length) productos.push({ id: p.id, nombre: texto(p.nombre, 40), espana, paises });
    }
    const ini = fechaOk(e.semana.ini), fin = fechaOk(e.semana.fin);
    if (productos.length && fin) out.europa = { ini, fin, productos, url: urlHttps(e.url) };
  }
  const w = c.wasde;
  if (w && Array.isArray(w.cultivos)) {
    const cultivos = [];
    for (const k of w.cultivos.slice(0, 6)) {
      if (!k || !RE_ID.test(String(k.id || ""))) continue;
      const filas = (Array.isArray(k.filas) ? k.filas : []).slice(0, 15).map(f => ({
        zona: texto(f && f.zona, 30), prod: numOk(f && f.prod, 0, 5000), prodAnt: numOk(f && f.prod_ant, 0, 5000),
        stocks: numOk(f && f.stocks, 0, 5000), stocksAnt: numOk(f && f.stocks_ant, 0, 5000), exp: numOk(f && f.export, 0, 5000),
      })).filter(f => f.zona && f.prod != null);
      const a = k.anterior;
      const anterior = a && numOk(a.prod, 0, 5000) != null ? { campana: texto(a.campana, 9), prod: a.prod, stocks: numOk(a.stocks, 0, 5000) } : null;
      if (filas.length) cultivos.push({ id: k.id, nombre: texto(k.nombre, 20), campana: texto(k.campana, 9), filas, anterior });
    }
    const mes = /^\d{4}-\d{2}$/.test(String(w.mes || "")) ? w.mes : null;
    const url = urlHttps(w.url);
    if (cultivos.length && mes) out.wasde = { mes, numero: Number(w.numero) || null, cultivos, url: url && /^https:\/\/www\.usda\.gov\//.test(url) ? url : null };
  }
  return out;
}

function cargarMundo() {
  if (MUNDO.datos || MUNDO.cargando) return MUNDO.cargando;
  MUNDO.cargando = fetch(RUTA_MUNDO, { cache: "no-cache" })
    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(j => { MUNDO.datos = sanearMundo(j); MUNDO.error = false; })
    .catch(() => { MUNDO.error = true; })
    .finally(() => { MUNDO.cargando = null; if (location.hash.slice(1) === "mundo") router(); });
  return MUNDO.cargando;
}

/** Diferencia con signo y flecha: «▲ +3,0», «▼ −1,5», «= 0». */
function difTxt(d, dec = 1) {
  if (d == null) return '<span class="pastilla p-igual">—</span>';
  if (Math.abs(d) < (dec ? 0.05 : 0.5)) return '<span class="pastilla p-igual">= repite</span>';
  const t = (d > 0 ? "▲ +" : "▼ −") + (dec ? mNum1(Math.abs(d)) : mNum0(Math.abs(d)));
  return `<span class="pastilla ${d > 0 ? "p-sube" : "p-baja"}">${t}</span>`;
}
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function bloqueEspana(p, eu) {
  if (!p.espana.length) return `<div class="vacio sin-borde">Esta semana España no ha notificado precios de ${esc(p.nombre.toLowerCase())}.</div>`;
  const max = Math.max(...p.espana.map(x => x.precio));
  const fases = [...new Set(p.espana.map(x => x.fase).filter(Boolean))];
  return `<div class="tabla-mundo" role="table" aria-label="${esc(p.nombre)} en España por plazas">
      ${p.espana.map(x => `<div class="fila-mundo${x.cyl ? " cyl" : ""}" role="row">
        <span role="cell" class="fm-nombre">${esc(x.plaza)}${x.cyl ? ' <span class="etq-cyl">CyL</span>' : ""}</span>
        <span role="cell" class="fm-barra" aria-hidden="true"><i data-w="${Math.round(x.precio / max * 100)}"></i></span>
        <span role="cell" class="num fm-precio">${mNum1(x.precio)}</span>
        <span role="cell">${difTxt(x.ant != null ? x.precio - x.ant : null)}</span>
      </div>`).join("")}
    </div>
    <p class="nota">€/t${fases.length ? ", " + esc(fases.join(" / ")) : ""}. Semana del ${fechaCorta(eu.ini)} al ${fechaCorta(eu.fin)}; la flecha compara con la semana anterior. <b>CyL</b> = plazas de Castilla y León.</p>`;
}

function bloquePaises(p) {
  if (!p.paises.length) return "";
  const max = Math.max(...p.paises.map(x => x.precio));
  return `<h3 class="mesa-suelta">En la Unión Europea</h3>
    <div class="tabla-mundo" role="table" aria-label="${esc(p.nombre)} por países de la UE">
      ${p.paises.map(x => `<div class="fila-mundo${x.pais === "España" ? " cyl" : ""}" role="row">
        <span role="cell" class="fm-nombre">${esc(x.pais)}<small>${x.plazas} plaza${x.plazas === 1 ? "" : "s"}${x.fases.length ? " · " + esc(x.fases.join(" / ")) : ""}</small></span>
        <span role="cell" class="fm-barra" aria-hidden="true"><i data-w="${Math.round(x.precio / max * 100)}"></i></span>
        <span role="cell" class="num fm-precio">${mNum1(x.precio)}</span>
        <span role="cell">${difTxt(x.dif)}</span>
      </div>`).join("")}
    </div>
    <p class="nota">Media de las plazas que notifica cada país, en €/t. Cada país informa en su propio punto de venta (almacén, puerto, explotación): un precio «puesto en puerto» lleva incluido el transporte hasta allí, así que compara con cuidado.</p>`;
}

function bloqueWasde(w) {
  const k = w.cultivos.find(c => c.id === MUNDO.cultivo) || w.cultivos[0];
  const [a, m] = w.mes.split("-").map(Number);
  const mundo = k.filas.find(f => f.zona === "Mundo") || k.filas[0];
  const mesAnt = MESES_LARGOS[(m + 10) % 12];
  const cambio = (act, ant) => ant == null ? "" : ` ${difTxt(act - ant)} <small>frente al informe de ${mesAnt}</small>`;
  const resto = k.filas.filter(f => f !== mundo);
  return `<div class="filtros" role="group" aria-label="Cultivo">${w.cultivos.map(c =>
      `<button class="chip" type="button" data-mundo-cultivo="${esc(c.id)}" aria-pressed="${c.id === k.id}">${esc(c.nombre)}</button>`).join("")}</div>
    <div class="cifras-mundo">
      <div><small>Cosecha mundial ${esc(k.campana)}</small><b class="num">${mNum1(mundo.prod)}</b> <small>millones de t</small><div>${cambio(mundo.prod, mundo.prodAnt)}</div>
        ${k.anterior ? `<small>Campaña ${esc(k.anterior.campana)}: ${mNum1(k.anterior.prod)} millones de t</small>` : ""}</div>
      ${mundo.stocks != null ? `<div><small>Existencias al final de la campaña</small><b class="num">${mNum1(mundo.stocks)}</b> <small>millones de t</small><div>${cambio(mundo.stocks, mundo.stocksAnt)}</div>
        ${k.anterior && k.anterior.stocks != null ? `<small>Campaña ${esc(k.anterior.campana)}: ${mNum1(k.anterior.stocks)} millones de t</small>` : ""}</div>` : ""}
    </div>
    <p class="nota">Cómo leerlo: si el mundo va a terminar la campaña con <b>más existencias</b> (más grano sobrante), los precios suelen tender a la baja; si con <b>menos</b>, al alza. No es una regla fija: también pesan el tiempo, el dólar y la demanda.</p>
    ${resto.length ? `<div class="tabla-mundo tabla-wasde" role="table" aria-label="Cosecha de ${esc(k.nombre.toLowerCase())} por zonas">
      <div class="fila-mundo cab" role="row"><span role="columnheader">Zona</span><span role="columnheader" class="num">Cosecha (millones de t)</span><span role="columnheader">Cambio</span></div>
      ${resto.map(f => `<div class="fila-mundo${f.zona === "Unión Europea" ? " cyl" : ""}" role="row">
        <span role="cell" class="fm-nombre">${esc(f.zona)}</span>
        <span role="cell" class="num fm-precio">${mNum1(f.prod)}</span>
        <span role="cell">${difTxt(f.prodAnt != null ? f.prod - f.prodAnt : null)}</span></div>`).join("")}
    </div>` : ""}
    <p class="fuente">Fuente: <a href="${esc(w.url || "https://www.usda.gov/oce/commodity/wasde")}" target="_blank" rel="noopener noreferrer">informe WASDE del USDA de ${MESES_LARGOS[m - 1]} de ${a}</a> (Departamento de Agricultura de EE. UU.). Sale una vez al mes.</p>`;
}

function vistaMundo() {
  if (!MUNDO.datos) {
    if (!MUNDO.error) { cargarMundo(); return '<div class="vacio"><b>Cargando…</b></div>'; }
    return '<div class="vacio"><b>No se han podido cargar los mercados de fuera</b>Comprueba la conexión y vuelve a intentarlo.</div>';
  }
  const { europa: eu, wasde: w } = MUNDO.datos;
  const p = eu ? (eu.productos.find(x => x.id === MUNDO.prod) || eu.productos[0]) : null;
  const enlaces = lista => `<div class="enlaces-mundo">${lista.map(([t, d, u]) =>
    `<a class="fila-mod" href="${u}" target="_blank" rel="noopener noreferrer"><span><b>${t}</b><small>${d}</small></span><span class="fm-ir" aria-hidden="true">↗</span></a>`).join("")}</div>`;
  return `<section class="seccion">
    <div class="cab-lonja"><h2>Europa y mundo</h2>
      <div class="meta">Dónde está el precio de Castilla y León frente al resto de España, la UE y el mercado mundial.</div></div>

    <h3 class="mesa-suelta">España, plaza a plaza</h3>
    ${eu && p ? `<div class="filtros" role="group" aria-label="Producto">${eu.productos.map(x =>
        `<button class="chip" type="button" data-mundo-prod="${esc(x.id)}" aria-pressed="${x.id === p.id}">${esc(x.nombre)}</button>`).join("")}</div>
      ${bloqueEspana(p, eu)}
      ${bloquePaises(p)}
      <p class="fuente">Fuente: <a href="${esc(eu.url || "https://agridata.ec.europa.eu/extensions/DataPortal/cereals.html")}" target="_blank" rel="noopener noreferrer">Comisión Europea, portal de datos agroalimentarios</a>. Son los precios que cada país notifica a Bruselas cada semana (los de España, el Ministerio de Agricultura). No son los de las lonjas de la app y llegan con unos días de retraso.</p>`
    : '<div class="vacio sin-borde">Aún no hay precios europeos descargados. El robot los busca cada mañana.</div>'}

    <h3 class="mesa-suelta">Cosechas del mundo</h3>
    ${w ? bloqueWasde(w) : '<div class="vacio sin-borde">Aún no hay datos del informe mundial. El robot los busca cada mañana.</div>'}

    <h3 class="mesa-suelta">Mercados de futuros</h3>
    <p class="nota">En los futuros se pone hoy precio al grano que se entregará dentro de unos meses: es lo que el mercado espera que valga. Sus cotizaciones tienen dueño y no se pueden copiar en la app sin licencia, así que aquí tienes el enlace a cada una.</p>
    ${enlaces(ENLACES_FUTUROS)}

    <h3 class="mesa-suelta">Otras lonjas de referencia</h3>
    <p class="nota">Sus precios son de cada lonja y no se copian en la app sin su permiso: aquí tienes su web. Algunas de sus plazas (Zaragoza, Lleida, Albacete…) sí aparecen arriba, con los precios oficiales que notifica el Ministerio.</p>
    ${enlaces(ENLACES_LONJAS)}
  </section>`;
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-mundo-prod], [data-mundo-cultivo]");
  if (!b) return;
  if (b.hasAttribute("data-mundo-prod")) MUNDO.prod = b.dataset.mundoProd;
  else MUNDO.cultivo = b.dataset.mundoCultivo;
  router();
});
