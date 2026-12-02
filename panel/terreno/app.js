/* Terreno y drenaje (EN PRUEBAS, privado): une el mapa (Leaflet), los datos (proveedor.js), el análisis (analisis.js)
   y el visor 3D (visor3d.js). Estado en un único objeto «E»; la interfaz se repinta desde él. */
import * as G from "./geometria.js";
import * as A from "./analisis.js";
import { ProveedorReal, ProveedorSimulado, ErrorClave } from "./proveedor.js";
import { crearVisor, webglDisponible } from "./visor3d.js";
import * as RG from "./riego.js";
import * as BL from "./balance.js";
import * as DZ from "./diseno.js";
import * as SU from "./suelo.js";
import * as RED from "./red.js";
import * as BM from "./bombeo.js";
import * as OT from "./otros.js";
import * as CA from "./calidad.js";
import * as EV from "./evaluacion.js";
import * as EC from "./economia.js";
import * as EN from "./entregables.js";
import * as IN from "./incertidumbre.js";
import * as AS from "./asistente.js";

const $ = id => document.getElementById(id);
const fmt = (v, d = 1) => Number(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const CENTRO_INICIAL = [41.6523, -4.7245];

const E = {
  proveedor: null, simulado: false,
  modo: "nada",                 // nada | dibujo | sigpac
  borrador: [],                 // puntos mientras se dibuja, [lon, lat]
  anillo: null,                 // polígono terminado, [lon, lat]
  sigpac: null,                 // recinto SIGPAC elegido
  analisis: null,               // { rejilla, h, masc, pend, stats, dren, bajos }
  color: "elevacion",
  visor: null, peticion: null, turno3d: 0,
  toma: null,                   // punto de toma de agua [lon, lat] del simulador de riego
  riego: null,                  // último resultado del simulador
};

let mapa, capaPoligono, capaBorrador, capaAsas, capaCalor, capaCurvas, capaDrenaje, capaBajos, capaRiego, marcadorToma;

/* ───────── Mensajes y carga ───────── */

function estado(t) { $("estado").textContent = t || ""; }
function error(t, ofrecerSimulado = false) {
  $("error").textContent = t || "";
  $("error-acciones").hidden = !ofrecerSimulado || E.simulado;
}
function cargando(t) { $("cargando").hidden = !t; $("cargando-texto").textContent = t || ""; }

/* ───────── Acceso ───────── */

function leerClave() { try { return sessionStorage.getItem("panel-clave") || localStorage.getItem("panel-clave") || ""; } catch { return ""; } }
function guardarClave(c, recordar) { try { sessionStorage.setItem("panel-clave", c); if (recordar) localStorage.setItem("panel-clave", c); } catch { /* sin almacenamiento */ } }
function borrarClave() { try { sessionStorage.removeItem("panel-clave"); localStorage.removeItem("panel-clave"); } catch { /* nada */ } }

async function entrar(clave, recordar) {
  const p = new ProveedorReal(clave);
  $("acceso-error").textContent = "Comprobando…";
  try {
    await p.comprobar();
    guardarClave(clave, recordar);
    arrancar(p, false);
  } catch (e) {
    $("acceso").hidden = false;
    $("acceso-error").textContent = e instanceof ErrorClave ? "Contraseña incorrecta." : /PANEL_CLAVE/.test(e.message) ? e.message : "No hay conexión con la web: " + e.message;
    if (e instanceof ErrorClave) borrarClave();
  }
}

function arrancar(proveedor, simulado) {
  E.proveedor = proveedor; E.simulado = simulado;
  $("acceso").hidden = true; $("app").hidden = false; $("salir").hidden = false; $("as-abrir").hidden = !$("asistente").hidden;
  $("modo-datos").hidden = false; $("op-abrir").hidden = false;
  const invitado = !simulado && proveedor.acceso === "invitado";
  $("modo-datos").textContent = simulado ? "Datos simulados" : invitado ? "Invitado · datos reales SIGPAC + IGN" : "Datos reales SIGPAC + IGN";
  $("enlace-panel").hidden = simulado || invitado;
  $("modo-datos").classList.toggle("t-chip-aviso", simulado);
  iniciarMapa();
}

/* ───────── Mapa ───────── */

function iniciarMapa() {
  if (mapa) { mapa.invalidateSize(); return; }
  if (!window.L) { error("No se pudo cargar el mapa (Leaflet)."); return; }
  mapa = L.map("mapa", { preferCanvas: true, zoomControl: true, attributionControl: true }).setView(CENTRO_INICIAL, 15);
  mapa.attributionControl.setPrefix(false);
  const wmts = capa => `https://www.ign.es/wmts/${capa}&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}`;
  const orto = L.tileLayer(wmts("pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg"),
    { maxZoom: 20, maxNativeZoom: 19, attribution: "PNOA © IGN" }).addTo(mapa);
  const base = L.tileLayer(wmts("ign-base?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=IGNBaseTodo&Style=default&Format=image/png"),
    { maxZoom: 20, maxNativeZoom: 17, attribution: "IGN Base © IGN" });
  const recintos = L.tileLayer.wms("https://sigpac-hubcloud.es/wms", { layers: "AU.Sigpac:recinto", version: "1.3.0", format: "image/png", transparent: true, minZoom: 15, maxZoom: 20, attribution: "SIGPAC © FEGA" });
  L.control.layers({ "Ortofoto PNOA": orto, "Mapa IGN": base }, { "Linderos SIGPAC (WMS)": recintos }, { position: "bottomright" }).addTo(mapa);
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(mapa);

  capaBorrador = L.layerGroup().addTo(mapa);
  capaAsas = L.layerGroup().addTo(mapa);
  capaCalor = L.layerGroup().addTo(mapa);
  capaCurvas = L.layerGroup().addTo(mapa);
  capaDrenaje = L.layerGroup().addTo(mapa);
  capaBajos = L.layerGroup().addTo(mapa);
  capaRiego = L.layerGroup().addTo(mapa);
  mapa.on("click", alTocarMapa);
  estado("Dibuja una zona o toca «⌖ Recinto SIGPAC» y elige una parcela.");
}

async function alTocarMapa(ev) {
  if (E.modo === "dibujo") {
    E.borrador.push([ev.latlng.lng, ev.latlng.lat]);
    pintarBorrador();
    return;
  }
  if (E.modo === "toma") {
    ponerModo("nada");
    const p = [ev.latlng.lng, ev.latlng.lat];
    if (!E.anillo || !G.dentro(p, E.anillo)) { estado("La toma tiene que estar dentro de la zona."); return; }
    ponerToma(p); estado("Toma colocada. Pulsa «Simular riego».");
    return;
  }
  if (E.modo === "sigpac") {
    ponerModo("nada");
    await traerRecinto(() => E.proveedor.recintoEnPunto(ev.latlng.lng, ev.latlng.lat), [ev.latlng.lng, ev.latlng.lat]);
  }
}

function ponerModo(m) {
  E.modo = m;
  $("herr-inicio").hidden = m === "dibujo";
  $("herr-dibujo").hidden = m !== "dibujo";
  $("mapa").classList.toggle("t-cruz", m !== "nada");
  if (mapa) m === "dibujo" ? mapa.doubleClickZoom.disable() : mapa.doubleClickZoom.enable();
  $("b-sigpac").setAttribute("aria-pressed", String(m === "sigpac"));
  if (m === "sigpac") estado("Toca dentro de la parcela que quieres analizar.");
  if (m === "toma") estado("Toca dentro de la zona donde está la toma de agua (hidrante o cabezal).");
}

/* ───────── Dibujo y edición ───────── */

const aLatLng = ([lon, lat]) => [lat, lon];

function pintarBorrador() {
  capaBorrador.clearLayers();
  const pts = E.borrador.map(aLatLng);
  if (pts.length >= 2) L.polyline(pts.length >= 3 ? [...pts, pts[0]] : pts, { color: "#ffb703", weight: 3, dashArray: "6 6" }).addTo(capaBorrador);
  pts.forEach(p => L.circleMarker(p, { radius: 5, color: "#fff", weight: 2, fillColor: "#d9480f", fillOpacity: 1 }).addTo(capaBorrador));
  $("b-terminar").disabled = E.borrador.length < 3;
  $("b-deshacer").disabled = !E.borrador.length;
  estado(E.borrador.length < 3 ? `Toca el mapa para añadir puntos (${E.borrador.length} de 3 como mínimo).`
    : `${E.borrador.length} puntos · ${G.formatoArea(G.area(E.borrador))}. Pulsa «Terminar» cuando cierres la zona.`);
}

function empezarDibujo() {
  E.borrador = [];
  ponerModo("dibujo");
  pintarBorrador();
}

function terminarDibujo() {
  if (E.borrador.length < 3) { estado("Necesitas al menos 3 puntos."); return; }
  const fallo = G.validar(E.borrador);
  if (fallo) { estado(fallo); return; }
  const anillo = E.borrador;
  cancelarDibujo();
  ponerZona(anillo, null);
}

function cancelarDibujo() {
  E.borrador = [];
  capaBorrador.clearLayers();
  ponerModo("nada");
  estado(E.anillo ? "" : "Dibujo cancelado.");
}

function ponerZona(anillo, recinto) {
  const limpio = recinto ? G.paraEditar(anillo) : anillo;
  E.anillo = limpio.map(p => [...p]);
  E.sigpac = recinto;
  E.factorKc = 1; E.cultivoKc = null; E.calibracion = null;                                          // la calibración con sondas es de la parcela anterior
  if (recinto) $("nombre").value = recinto.simulado ? "Recinto de prueba" : `Recinto ${refTexto(recinto.ref)}`;
  pintarPoligono();
  mapa.invalidateSize();
  mapa.fitBounds(L.latLngBounds(E.anillo.map(aLatLng)), { padding: [30, 30], maxZoom: 18, animate: false });
  analizar();
}

function pintarPoligono(anilloTemporal) {
  const anillo = anilloTemporal || E.anillo;
  if (capaPoligono) capaPoligono.remove();
  capaPoligono = L.polygon(anillo.map(aLatLng), { color: "#ffb703", weight: 3, fill: false, interactive: false }).addTo(mapa);
  if (!anilloTemporal) pintarAsas();
}

function pintarAsas() {
  capaAsas.clearLayers();
  if (E.anillo.length > 200) { estado(`Contorno de ${E.anillo.length} vértices: se analiza tal cual, pero no se puede editar a mano.`); return; }
  const icono = cls => L.divIcon({ className: cls, iconSize: cls === "t-vertice" ? [16, 16] : [12, 12] });
  E.anillo.forEach((p, i) => {
    const m = L.marker(aLatLng(p), { draggable: true, icon: icono("t-vertice"), keyboard: false, title: "Arrastra para mover · doble clic para quitar" }).addTo(capaAsas);
    m.on("drag", ev => { const t = E.anillo.map(q => [...q]); t[i] = [ev.latlng.lng, ev.latlng.lat]; pintarPoligono(t); });
    m.on("dragend", () => { const ll = m.getLatLng(); cambiarAnillo(E.anillo.map((q, k) => k === i ? [ll.lng, ll.lat] : q)); });
    m.on("dblclick", ev => { L.DomEvent.stop(ev); if (E.anillo.length > 3) cambiarAnillo(E.anillo.filter((_, k) => k !== i)); });
  });
  E.anillo.forEach((p, i) => {
    const q = E.anillo[(i + 1) % E.anillo.length];
    const medio = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const m = L.marker(aLatLng(medio), { draggable: true, icon: icono("t-medio"), keyboard: false, opacity: 0.8, title: "Arrastra para añadir un vértice" }).addTo(capaAsas);
    const insertar = ll => [...E.anillo.slice(0, i + 1), [ll.lng, ll.lat], ...E.anillo.slice(i + 1)];
    m.on("drag", ev => pintarPoligono(insertar(ev.latlng)));
    m.on("dragend", () => cambiarAnillo(insertar(m.getLatLng())));
  });
}

let esperaAnalisis = 0;
function cambiarAnillo(nuevo) {
  const fallo = G.validar(nuevo);
  if (fallo) { estado(fallo + " Se deshace el cambio."); pintarPoligono(); return; }
  E.anillo = nuevo;
  E.sigpac = E.sigpac ? { ...E.sigpac, editado: true } : null;
  pintarPoligono();
  clearTimeout(esperaAnalisis);
  esperaAnalisis = setTimeout(analizar, 350);
}

/* ───────── SIGPAC ───────── */

const refTexto = r => [r.provincia, r.municipio, r.agregado, r.zona, r.poligono, r.parcela, r.recinto].join(":");

async function traerRecinto(consulta, punto) {
  error("");
  cargando("Consultando SIGPAC…");
  try {
    const lista = await consulta();
    if (!lista.length) { estado("Ahí no hay ningún recinto SIGPAC (o el servicio no respondió). Prueba otro punto o dibuja la zona."); return; }
    let r = lista[0];
    if (punto && lista.length > 1) r = lista.find(x => G.dentro(punto, x.anillo)) || r;
    const fallo = G.validar(r.anillo);
    if (fallo) { error(`Recinto ${refTexto(r.ref)}: ${fallo}`); return; }
    estado("");
    ponerZona(r.anillo, r);
  } catch (e) {
    if (e instanceof ErrorClave) return volverAlAcceso();
    error(e.estado === 503 ? e.message : "SIGPAC no respondió: " + e.message);
  } finally { cargando(""); }
}

/* ───────── Análisis ───────── */

async function analizar(forzarSimulado = false) {
  if (!E.anillo) return;
  const fallo = G.validar(E.anillo);
  if (fallo) { error(fallo); return; }
  error("");
  if (E.peticion) E.peticion.abort();
  const ctrl = new AbortController(); E.peticion = ctrl;
  const caja = G.caja(E.anillo, 0.06);
  const { cols, rows } = G.tamanoMalla(caja);
  cargando("Leyendo el relieve…");
  $("b-3d").disabled = true;
  try {
    const prov = forzarSimulado ? new ProveedorSimulado() : E.proveedor;
    const rejilla = await prov.elevacion(caja, cols, rows, ctrl.signal);
    if (ctrl.signal.aborted) return;
    const h = A.alturasLlenas(rejilla), masc = G.mascara(rejilla, E.anillo);
    if (!masc.some(Boolean)) throw new Error("La zona es más pequeña que una celda del modelo de elevación.");
    const pend = A.pendientes(h, rejilla), stats = A.estadisticas(rejilla, h, masc, pend);
    if (!stats) throw new Error("No hay datos de elevación dentro de la zona.");
    const dren = A.flujoSuperficial(rejilla, h, masc);
    E.analisis = { rejilla, h, masc, pend, stats, dren, bajos: A.puntosBajos(rejilla, h, masc, dren) };
    const nivel = $("r-nivel");
    nivel.min = stats.min.toFixed(1); nivel.max = stats.max.toFixed(1); nivel.value = (stats.min + stats.desnivel * 0.15).toFixed(1);
    quitarRiego();
    E.diseno = null; $("dz-res").hidden = true;                       // otra zona: el diseño anterior ya no vale
    quitarSueloParcela();
    if ($("rg-tipo").value === "pivot") ajustarPivot();
    else if (!E.toma || !G.dentro(E.toma, E.anillo)) ponerToma(tomaPorDefecto()); else ponerToma(E.toma);
    pintarCapas(); pintarPanel();
    $("b-3d").disabled = false;
  } catch (e) {
    if (e.name === "AbortError") return;
    if (e instanceof ErrorClave) return volverAlAcceso();
    E.analisis = null; limpiarCapas(); pintarPanel();
    error(`No se pudo leer el relieve: ${e.message}`, true);
  } finally {
    if (E.peticion === ctrl) { E.peticion = null; cargando(""); }
  }
}

function limpiarCapas() { for (const c of [capaCalor, capaCurvas, capaDrenaje, capaBajos]) c && c.clearLayers(); }

function pintarCapas() {
  limpiarCapas();
  const a = E.analisis;
  if (!a) return;
  const { rejilla, h, masc, pend, stats } = a;
  const [w, s, e, n] = rejilla.caja;
  const nivel = $("c-nivel").checked ? Number($("r-nivel").value) : null;
  if (E.color !== "no" || nivel !== null) {
    const pendMax = Math.max(5, Math.min(40, percentil(pend, masc, 0.98)));
    const lienzo = E.color === "pendiente" ? A.lienzoCalor(rejilla, pend, masc, 0, pendMax, A.colorPendiente, nivel, h)
      : E.color === "elevacion" ? A.lienzoCalor(rejilla, h, masc, stats.min, stats.max, A.colorElevacion, nivel, h)
      : A.lienzoCalor(rejilla, h, masc, 0, 1, () => [0, 0, 0], nivel, h);
    const op = E.color === "no" ? 0.7 : Number($("r-opacidad").value);
    L.imageOverlay(lienzo.toDataURL(), [[s, w], [n, e]], { opacity: op, interactive: false }).addTo(capaCalor);
    $("leyenda-barra").style.background = A.degradadoCss(E.color);
    $("leyenda-min").textContent = E.color === "pendiente" ? "0 %" : E.color === "elevacion" ? `${fmt(stats.min)} m` : "";
    $("leyenda-max").textContent = E.color === "pendiente" ? `≥ ${fmt(pendMax, 0)} %` : E.color === "elevacion" ? `${fmt(stats.max)} m` : "";
  }
  $("leyenda-barra").parentElement.hidden = E.color === "no";
  if (nivel !== null) {
    let bajo = 0;
    for (let k = 0; k < h.length; k++) if (masc[k] && h[k] <= nivel) bajo++;
    $("o-nivel").textContent = `${fmt(nivel)} m`;
    $("nota-nivel").textContent = `Con el agua a ${fmt(nivel)} m quedaría cubierto el ${fmt(bajo / stats.celdas * 100, 0)} % de la zona (en azul).`;
  }
  if ($("c-curvas").checked) {
    const paso = $("s-paso").value === "auto" ? A.pasoCurvas(stats.desnivel) : Number($("s-paso").value);
    const { menores, mayores } = A.curvas(rejilla, h, masc, paso);
    if (menores.length) L.polyline(menores, { color: "#fff", weight: 1, opacity: 0.75, interactive: false }).addTo(capaCurvas);
    if (mayores.length) L.polyline(mayores, { color: "#fff", weight: 2.4, opacity: 0.95, interactive: false }).addTo(capaCurvas);
    $("s-paso").title = `Curvas cada ${fmt(paso, paso < 1 ? 2 : 0)} m (gruesas cada ${fmt(paso * 5, paso < 1 ? 2 : 0)} m)`;
  }
  if ($("c-drenaje").checked) {
    A.tramosDrenaje(rejilla, a.dren, masc).forEach((tramos, c) => {
      if (tramos.length) L.polyline(tramos, { color: ["#9bd4ff", "#3d9be9", "#0b5cad"][c], weight: [1.5, 2.6, 4][c], opacity: 0.95, interactive: false, lineCap: "round" }).addTo(capaDrenaje);
    });
  }
  if ($("c-bajos").checked) {
    a.bajos.forEach(b => L.circleMarker([b.lat, b.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#0b5cad", fillOpacity: 1 })
      .bindTooltip(`Punto bajo · ${fmt(b.altura)} m · recoge agua de ~${G.formatoArea(b.celdas * celdaM2())}`).addTo(capaBajos));
  }
}

const celdaM2 = () => { const { dx, dy } = A.celdaM(E.analisis.rejilla); return dx * dy; };
function percentil(v, masc, p) { const l = []; for (let k = 0; k < v.length; k++) if (masc[k]) l.push(v[k]); l.sort((a, b) => a - b); return l[Math.floor((l.length - 1) * p)] || 0; }

function pintarPanel() {
  $("zona").hidden = !E.anillo; $("capas").hidden = !E.analisis; $("riego").hidden = !E.analisis; $("diseno").hidden = !E.analisis; $("suelo").hidden = !E.analisis; $("otros").hidden = !E.analisis; $("calidad").hidden = !E.analisis; $("evaluacion").hidden = !E.analisis; $("economia").hidden = !E.analisis; $("proyecto").hidden = !E.analisis; $("supuestos").hidden = !E.analisis; if (E.analisis) { asistenteParcela(); pintarCuaderno(); listarProyectos(); if (!$("sp-tabla").innerHTML) $("sp-tabla").innerHTML = tablaSupuestos(); }
  if (!E.anillo) return;
  const a = E.analisis, sup = G.area(E.anillo);
  const tile = (t, v, nota = "") => `<div class="tile"><span>${t}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const filas = [tile("Superficie", G.formatoArea(sup)), tile("Perímetro", `${fmt(G.perimetro(E.anillo), 0)} m`)];
  if (a) filas.push(tile("Cota mínima", `${fmt(a.stats.min)} m`), tile("Cota máxima", `${fmt(a.stats.max)} m`),
    tile("Cota media", `${fmt(a.stats.media)} m`), tile("Desnivel", `${fmt(a.stats.desnivel)} m`),
    tile("Pendiente media", `${fmt(a.stats.pendienteMedia)} %`), tile("Puntos bajos", String(a.bajos.length), "donde se para el agua"));
  $("metricas").innerHTML = filas.join("");
  const simulado = !!(a && a.rejilla.simulado);
  $("aviso-simulado").hidden = !simulado;
  const { dx } = a ? A.celdaM(a.rejilla) : { dx: 0 };
  $("fuente").textContent = a ? `Relieve: ${a.rejilla.fuente} · malla ${a.rejilla.cols}×${a.rejilla.rows}, celda ≈ ${fmt(dx, 1)} m.` : "";
  const r = E.sigpac, dl = $("sigpac");
  dl.hidden = !r || r.simulado;
  if (r && !r.simulado) {
    const supSig = r.superficie === null ? null : (r.superficie > sup / 10000 * 50 ? r.superficie / 10000 : r.superficie);
    const datos = [["Referencia", refTexto(r.ref)], ["Uso SIGPAC", r.uso || "—"], ["Superficie oficial SIGPAC", supSig === null ? "—" : `${fmt(supSig, 4)} ha`],
      ["Pendiente SIGPAC", r.pendiente === null ? "—" : `${fmt(r.pendiente > 100 ? r.pendiente / 10 : r.pendiente)} %`],
      ["Coef. regadío", r.regadio === null ? "—" : String(r.regadio)]];
    if (r.editado) datos.push(["Aviso", "polígono modificado a mano"]);
    dl.replaceChildren(...datos.flatMap(([k, v]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v; return [dt, dd]; }));
  }
}

/* ───────── 3D ───────── */

async function texturaPara(a, senal) {
  const { rejilla, h, masc, stats } = a;
  const { dx, dy } = A.celdaM(rejilla), proporcion = (dx * rejilla.cols) / (dy * rejilla.rows);
  const ancho = Math.round(Math.min(1536, 1536 * Math.min(1, proporcion))), alto = Math.round(Math.min(1536, 1536 * Math.min(1, 1 / proporcion)));
  const c = document.createElement("canvas"); c.width = ancho; c.height = alto;
  const ctx = c.getContext("2d");
  let foto = null;
  if (!rejilla.simulado) {
    const blob = await E.proveedor.ortofoto(rejilla.caja, ancho, alto, senal);
    if (blob) foto = await createImageBitmap(blob).catch(() => null);
  }
  if (foto) { ctx.drawImage(foto, 0, 0, ancho, alto); foto.close(); }
  else {
    const todo = new Uint8Array(masc.length).fill(1);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(A.lienzoCalor(rejilla, h, todo, stats.min, stats.max, A.colorElevacion), 0, 0, ancho, alto);
  }
  const [w, s, e, n] = rejilla.caja, px = ([lon, lat]) => [(lon - w) / (e - w) * ancho, (n - lat) / (n - s) * alto];
  ctx.save();                                           // oscurece lo que queda fuera de la zona
  ctx.beginPath(); ctx.rect(0, 0, ancho, alto);
  E.anillo.forEach((p, i) => { const [x, y] = px(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath(); ctx.fillStyle = "rgba(10,15,12,.55)"; ctx.fill("evenodd");
  ctx.restore();
  ctx.beginPath(); E.anillo.forEach((p, i) => { const [x, y] = px(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
  ctx.lineWidth = Math.max(2, ancho / 400); ctx.strokeStyle = "#ffb703"; ctx.stroke();
  return { lienzo: c, conFoto: !!foto };
}

async function abrir3d(conRiego = false) {
  const a = E.analisis;
  if (!a) return;
  if (!webglDisponible()) { error("Este navegador o dispositivo no permite WebGL: no se puede mostrar el 3D."); return; }
  const turno = ++E.turno3d, ctrl = new AbortController();
  E.peticion3d = ctrl;
  cargando("Preparando el relieve 3D…");
  try {
    const { lienzo, conFoto } = await texturaPara(a, ctrl.signal);
    if (turno !== E.turno3d) return;
    $("barra-mapa").hidden = true; $("visor").hidden = false;
    cerrarVisor();
    let riego = null;
    if (conRiego && E.riego) {
      const suelo = E.riego.cfg.suelo;                    // el de la simulación, aunque luego se haya cambiado el formulario
      riego = { ...RG.aRejilla(E.riego, a.rejilla, suelo.infil, a.masc), goteo: E.riego.tipo === "goteo" };
      if (E.riego.tipo === "pivot") riego.pivot = { centro: E.riego.cfg.toma, L: E.riego.L, R: E.riego.R,
        desde: E.riego.cfg.sectorDesde, hasta: E.riego.cfg.sectorHasta };
    }
    E.modo3d = riego ? E.riego.tipo : "lluvia";
    E.visor = crearVisor($("visor-lienzo"), { rejilla: a.rejilla, h: a.h, masc: a.masc, textura: lienzo, riego });
    $("r-exag").value = String(Math.round(E.visor.exageracion * 2) / 2); $("o-exag").textContent = `${fmt(E.visor.exageracion)}×`;
    E.visor.intensidad = $("r-intensidad").value; E.visor.velocidad = $("r-velocidad").value;
    marcarLluvia(false);
    $("ajustes-lluvia").open = window.matchMedia("(min-width: 861px)").matches;
    if (!conFoto && !a.rejilla.simulado) error("No llegó la ortofoto del IGN: el 3D se pinta con los colores de elevación.");
  } catch (e) {
    if (e.name === "AbortError") return;
    if (e instanceof ErrorClave) return volverAlAcceso();
    cerrar3d();
    error("No se pudo crear la vista 3D: " + e.message);
  } finally { if (turno === E.turno3d) cargando(""); }
}

function cerrarVisor() { if (E.visor) { E.visor.destruir(); E.visor = null; } }
function cerrar3d() {
  E.turno3d++;
  if (E.peticion3d) E.peticion3d.abort();
  cerrarVisor();
  $("visor").hidden = true; $("barra-mapa").hidden = false;
  cargando("");
  if (mapa) setTimeout(() => mapa.invalidateSize(), 0);
}
function marcarLluvia(on) {
  if (E.visor) E.visor.lluvia = on;
  $("b-lluvia").setAttribute("aria-pressed", String(on));
  const que = E.modo3d === "lluvia" || !E.modo3d ? "lluvia" : "riego";
  $("b-lluvia").textContent = on ? `■ Parar ${que}` : `▶ Empezar ${que}`;
}

/* ───────── Simulador de riego ───────── */

const fmtH = h => {
  if (!Number.isFinite(h)) return "—";
  const min = Math.round(h * 60);                                         // redondear antes de partir: nunca «2 h 60 min»
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
};
const DEFECTOS = {
  aspersion: { presion: 4.5, regulador: false, regulada: 3.5, qdisp: 150, lmax: 108, entrada: "alto" },
  goteo: { presion: 3.0, regulador: true, regulada: 1.5, qdisp: 100, lmax: 100, entrada: "alto" },
  pivot: { presion: 2.0, regulador: true, regulada: 1.4, qdisp: 300, lmax: 100, entrada: "alto" },
};

function poblarRiego() {
  const llenar = (id, obj, def) => { const sel = $(id); sel.replaceChildren(...Object.entries(obj).map(([k, v]) => new Option(v.nombre, k, k === def, k === def))); };
  llenar("rg-aspersor", RG.ASPERSORES, "imp44");
  llenar("rg-gotero", RG.GOTEROS, "pc22");
  llenar("rg-tubo-asp", RG.TUBOS.aspersion, "pe50");
  llenar("rg-tubo-got", RG.TUBOS.goteo, "g16");
  llenar("rg-emisor-piv", RG.EMISORES_PIVOT, "rotator");
  llenar("rg-tubo-piv", RG.TUBOS_PIVOT, "t8");
  llenarRed();
  $("rg-suelo").replaceChildren(...Object.entries(RG.SUELOS).map(([k, v]) => new Option(`${v.nombre} (≈ ${v.infil} mm/h)`, k, k === "franco", k === "franco")));
  cambiarTipoRiego();
}

/** Diámetros de la principal según el material elegido («Comparar» solo admite el automático). */
function llenarRed() {
  const m = $("rg-red-mat").value, mat = RED.TUBERIAS[m], antes = $("rg-red").value;
  const corto = { pvc: "PVC", aluminio: "Aluminio" }[m];
  $("rg-red").replaceChildren(new Option("Elegir el diámetro más barato que cumple", "auto", true, true),
    ...(mat ? mat.tubos.map(t => new Option(`${corto} ${t.dn} mm (Ø int. ${fmt(t.di, 1)})`, String(t.dn))) : []));
  if ([...$("rg-red").options].some(o => o.value === antes)) $("rg-red").value = antes;
}

/** Al pasar a microaspersión (o volver al gotero) cambian las separaciones y el tubo lógicos. */
function cambiarGotero() {
  const g = RG.GOTEROS[$("rg-gotero").value], eraMicro = $("rg-gotero").dataset.micro === "1";
  $("rg-sg-txt").textContent = g.micro ? "Entre microaspersores (m)" : "Entre goteros (m)";
  $("rg-porplanta-txt").textContent = g.micro ? "Emisores por planta" : "Goteros por planta";
  if (!!g.micro !== eraMicro) {
    if (g.micro) { $("rg-sll").value = "6"; $("rg-sg").value = "5"; $("rg-tubo-got").value = "pe25"; $("rg-enterrado").checked = false; }
    else { $("rg-sll").value = "1.5"; $("rg-sg").value = "0.5"; $("rg-tubo-got").value = "g16"; }
  }
  $("rg-enterrado").disabled = !!g.micro;
  $("rg-gotero").dataset.micro = g.micro ? "1" : "0";
}

function cambiarTipoRiego() {
  const tipo = $("rg-tipo").value, d = DEFECTOS[tipo];
  $("rg-asp").hidden = tipo !== "aspersion"; $("rg-got").hidden = tipo !== "goteo"; $("rg-piv").hidden = tipo !== "pivot";
  document.querySelectorAll(".solo-lineas").forEach(el => { el.hidden = tipo === "pivot"; });
  $("rg-regulador-txt").textContent = tipo === "pivot" ? "Reguladores en los emisores" : "Regulador en cada lateral";
  $("rg-toma").textContent = tipo === "pivot" ? "⊕ Mover pivot" : "⊕ Mover toma";
  $("rg-presion").value = d.presion; $("rg-regulador").checked = d.regulador; $("rg-lmax").value = d.lmax; $("rg-entrada").value = d.entrada;
  $("rg-regulada").value = d.regulada; $("rg-qdisp").value = d.qdisp; $("rg-cabezal").value = tipo === "goteo" ? 0.6 : 0.3;
  $("rg-presion-txt").textContent = tipo === "pivot" ? "Presión en el punto pivot (bar)" : "Presión en la toma (bar)";
  mostrarRegulada();
  if (tipo === "pivot" && E.analisis) ajustarPivot();
  actualizarTomaTxt();
  quitarRiego();
}

function mostrarRegulada() { $("fila-regulada").hidden = $("rg-tipo").value === "pivot" || !$("rg-regulador").checked; }

function tomaPorDefecto() {
  const c = E.anillo.reduce((s, p) => [s[0] + p[0] / E.anillo.length, s[1] + p[1] / E.anillo.length], [0, 0]);
  if (G.dentro(c, E.anillo)) return c;
  const a = E.anillo[0], b = E.anillo[Math.floor(E.anillo.length / 2)];         // punto interior aproximado
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return G.dentro(m, E.anillo) ? m : a;
}

function ponerToma(p) {
  E.toma = p;
  if (marcadorToma) marcadorToma.remove();
  marcadorToma = L.marker([p[1], p[0]], { draggable: true, icon: L.divIcon({ className: "t-toma", iconSize: [18, 18] }), title: "Toma de agua (arrastra para moverla)", zIndexOffset: 500 }).addTo(mapa);
  marcadorToma.on("dragend", () => {
    const ll = marcadorToma.getLatLng(), q = [ll.lng, ll.lat];
    if (!G.dentro(q, E.anillo)) { estado("La toma tiene que estar dentro de la zona."); marcadorToma.setLatLng([E.toma[1], E.toma[0]]); return; }
    E.toma = q; actualizarTomaTxt(); if (E.riego) simularRiego();
  });
  actualizarTomaTxt();
}
function actualizarTomaTxt() {
  if (!E.analisis || !E.toma) return;
  const ctx = RG.crearContexto(E.analisis.rejilla, E.analisis.h, E.toma);
  const que = $("rg-tipo").value === "pivot" ? "Punto pivot" : "Toma";
  $("rg-toma-txt").textContent = `${que} a ${fmt(ctx.cota(E.toma[0], E.toma[1]))} m (marcador azul)`;
}

/** Pone el pivot donde cabe el círculo más grande y ajusta el brazo para no regar fuera. */
function ajustarPivot() {
  const { rejilla, h } = E.analisis, mc = RG.mejorCentro(E.anillo, rejilla, h);
  const em = RG.EMISORES_PIVOT[$("rg-emisor-piv").value], canon = $("rg-canon").checked ? 18 : 0;
  const L = Math.floor(mc.distancia - canon - em.radio * 0.5);
  if (L < 50) { error("El recinto es demasiado estrecho para un pivot (cabe un brazo de menos de 50 m)."); return; }
  error("");
  const Lf = Math.min(800, L), Rr = Lf + canon + em.radio * 0.5;
  $("rg-long").value = Lf;
  $("rg-tubo-piv").value = RG.tuboPivotPara(Number($("rg-qesp").value || 1) * Math.PI * Rr * Rr / 1e4 * 3.6);
  ponerToma(mc.centro);
  try {                                                // presión necesaria en el punto pivot con este relieve
    const prueba = RG.simularPivot(E.anillo, rejilla, h, E.analisis.pend, leerConfigRiego());
    $("rg-presion").value = Math.min(8, Math.ceil(prueba.metricas.presionNecesaria * 10) / 10);
  } catch { /* si el formulario tiene algún valor no válido se deja la presión como está */ }
}

function leerNumero(id, min, max, nombre) {
  const v = Number(String($(id).value).replace(",", "."));
  if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${nombre}: escribe un valor entre ${String(min).replace(".", ",")} y ${String(max).replace(".", ",")}.`);
  return v;
}

function leerConfigRiego() {
  const tipo = $("rg-tipo").value;
  const comun = {
    angulo: Number($("rg-ang").value), lMax: leerNumero("rg-lmax", 10, 400, "Lateral máximo"), alimentacion: $("rg-entrada").value,
    presion: leerNumero("rg-presion", 0.3, 8, "Presión"), regulador: $("rg-regulador").checked, dosis: leerNumero("rg-dosis", 1, 100, "Dosis"),
    toma: E.toma, suelo: sueloRiego(),
  };
  if (tipo !== "pivot") {
    if (comun.regulador) comun.presionRegulada = leerNumero("rg-regulada", 0.3, 6, "Presión regulada");
    const material = $("rg-red-mat").value, elegida = $("rg-red").value;
    const tuboP = RED.TUBERIAS[material] ? RED.TUBERIAS[material].tubos.find(t => String(t.dn) === elegida) : null;
    comun.red = { caudal: leerNumero("rg-qdisp", 1, 5000, "Caudal disponible en la toma"), material, optimizar: elegida === "auto",
      economico: { horas: leerNumero("rg-horas-ano", 0, 8760, "Horas de bombeo al año"), precioKWh: leerNumero("rg-ekwh", 0, 1, "Energía media") },
      di: tuboP ? tuboP.di : undefined, cabezal: leerNumero("rg-cabezal", 0, 2, "Pérdidas en el cabezal"), cierre: leerNumero("rg-cierre", 0.5, 120, "Cierre de válvulas") };
  }
  if (tipo === "aspersion") return { tipo, ...comun, aspersor: RG.ASPERSORES[$("rg-aspersor").value],
    sepLaterales: leerNumero("rg-sl", 6, 40, "Separación entre laterales"), sepAspersores: leerNumero("rg-se", 6, 40, "Separación entre aspersores"),
    tresbolillo: $("rg-disp").value === "tres", tubo: RG.TUBOS.aspersion[$("rg-tubo-asp").value],
    viento: leerNumero("rg-viento", 0, 12, "Viento"), vientoHacia: Number($("rg-viento-dir").value), nocturno: $("rg-horario").value === "noche" };
  if (tipo === "pivot") {
    const a = leerNumero("rg-sec-a", 0, 359, "Sector desde"), b = leerNumero("rg-sec-b", 0, 359, "Sector hasta");
    return { tipo, ...comun, emisor: RG.EMISORES_PIVOT[$("rg-emisor-piv").value], longitud: leerNumero("rg-long", 50, 900, "Longitud del brazo"),
      sepSalidas: leerNumero("rg-sepsal", 1, 6, "Separación de salidas"),
      canon: $("rg-canon").checked, sectorDesde: a, sectorHasta: b, caudalEsp: leerNumero("rg-qesp", 0.3, 2.5, "Caudal por hectárea"),
      velocidad: leerNumero("rg-vel", 0.5, 5, "Velocidad de la última torre"), temporizador: leerNumero("rg-temp", 5, 100, "Temporizador"),
      tubo: RG.TUBOS_PIVOT[$("rg-tubo-piv").value], viento: leerNumero("rg-pviento", 0, 12, "Viento"), nocturno: $("rg-phorario").value === "noche" };
  }
  return { tipo, ...comun, gotero: RG.GOTEROS[$("rg-gotero").value], sepLineas: leerNumero("rg-sll", 0.2, 10, "Separación entre líneas"),
    sepGoteros: leerNumero("rg-sg", 0.1, 10, "Separación entre emisores"), tubo: RG.TUBOS.goteo[$("rg-tubo-got").value], porPlanta: leerNumero("rg-porplanta", 1, 12, "Goteros por planta"), enterrado: $("rg-enterrado").checked };
}

function simularRiego() {
  if (!E.analisis || !E.anillo) return;
  let cfg;
  try { cfg = leerConfigRiego(); } catch (e) { error(e.message); return; }
  error("");
  cargando("Calculando presiones y reparto del agua…");
  return new Promise(fin => setTimeout(() => {         // deja pintar el aviso de carga antes del cálculo
    try {
      const { rejilla, h } = E.analisis;
      E.riego = cfg.tipo === "aspersion" ? RG.simularAspersion(E.anillo, rejilla, h, cfg)
        : cfg.tipo === "pivot" ? RG.simularPivot(E.anillo, rejilla, h, E.analisis.pend, cfg)
        : RG.simularGoteo(E.anillo, rejilla, h, cfg);
      E.riego.cfg = cfg;
      pintarRiego();
      E.balance = null; $("bl-res").hidden = true; $("balance").hidden = false; $("bl-semana-res").hidden = true; $("bl-anos-res").hidden = true;
      $("bombeo").hidden = false; $("bm-res").hidden = true; E.bombeo = null; E.ultimaEconomia = null;
      pintarPlan();
    } catch (e) {
      E.riego = null; capaRiego.clearLayers(); $("rg-res").hidden = true;
      error("No se pudo simular el riego: " + e.message);
    } finally { cargando(""); fin(); }
  }, 30));
}

function quitarRiego() {
  E.riego = null; E.balance = null; E.bombeo = null;
  $("bombeo").hidden = true; $("bm-res").hidden = true;
  $("balance").hidden = true; $("bl-res").hidden = true;
  if (capaRiego) capaRiego.clearLayers();
  $("rg-res").hidden = true;
  E.ultimaEconomia = null; pintarPlan();
}

const tileRed = (m, tile) => (m.red && m.red.principal ? [tile("Red de tuberías", m.red.principal.clave === "aluminio" ? `Aluminio ${m.red.principal.dn}` : `PVC ${m.red.principal.dn} + PE`, `≈ ${fmt(m.red.costeTuberias, 0)} € de tubo · ${m.red.sectores.filter(x => x.cumple).length}/${m.red.sectores.length} sectores en tolerancia`)] : []);
const turnosTxt = m => m.turnos > 1 ? `${fmt(m.caudalTurno, 0)} m³/h por turno` : "en un solo turno";

const RAMPA_AGUA = [[0, [255, 255, 204]], [0.35, [161, 218, 180]], [0.6, [65, 182, 196]], [0.8, [44, 127, 184]], [1, [37, 52, 148]]];
function colorAgua(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < RAMPA_AGUA.length; i++) if (t <= RAMPA_AGUA[i][0]) {
    const [a, ca] = RAMPA_AGUA[i - 1], [b, cb] = RAMPA_AGUA[i], f = (t - a) / (b - a);
    return ca.map((c, k) => Math.round(c + (cb[k] - c) * f));
  }
  return RAMPA_AGUA.at(-1)[1];
}

function pintarRiego() {
  const r = E.riego, m = r.metricas, cfg = r.cfg;
  capaRiego.clearLayers();
  if (E.color !== "no") document.querySelector('[data-color="no"]').click();   // el color de elevación confunde bajo el riego
  const tile = (t, v, nota = "") => `<div class="tile"><span>${t}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const pct = v => `${fmt(v, 0)} %`, bar = v => fmt(v, 2);
  let filas, maxLeyenda, nota;
  if (r.tipo === "aspersion") {
    const g = r.malla, c = document.createElement("canvas");
    c.width = g.nx; c.height = g.ny;
    const ctx2 = c.getContext("2d"), img = ctx2.createImageData(g.nx, g.ny);
    maxLeyenda = Math.max(1, m.pluviometria * 2);
    for (let k = 0; k < g.lamina.length; k++) if (g.dentro[k]) img.data.set([...colorAgua(g.lamina[k] / maxLeyenda), 235], k * 4);
    ctx2.putImageData(img, 0, 0);
    const nw = r.ctx.aGeo([g.x0, g.y1]), se = r.ctx.aGeo([g.x0 + g.nx * g.celda, g.y1 - g.ny * g.celda]);
    L.imageOverlay(c.toDataURL(), [[se[1], nw[0]], [nw[1], se[0]]], { opacity: 0.85, interactive: false }).addTo(capaRiego);
    const asp = cfg.aspersor, hmin = asp.pmin * RG.BAR, hmax = asp.pmax * RG.BAR, hn = asp.pn * RG.BAR;
    for (const s of r.aspersores) {
      const color = s.H < hmin || s.H > hmax ? "#d62828" : Math.abs(s.H - hn) / hn > 0.1 ? "#f4a261" : "#2a9d4b";
      L.circleMarker([s.lat, s.lon], { radius: 3.5, color: "#fff", weight: 1, fillColor: color, fillOpacity: 1 })
        .bindTooltip(`${bar(s.H / RG.BAR)} bar · ${fmt(s.q, 0)} l/h · alcance ${fmt(s.R)} m`).addTo(capaRiego);
    }
    filas = [tile("Aspersores", fmt(m.n, 0), `${m.tramos} laterales`), tile("Caudal total", `${fmt(m.caudalTotal, 0)} m³/h`, turnosTxt(m)),
      tile("Pluviometría", `${fmt(m.pluvBruta, 1)} mm/h`, `llegan ${fmt(m.pluviometria, 1)} · suelo ≈ ${fmt(m.infil, 1)}`), tile("Uniformidad CU", pct(m.cu), `DU ${fmt(m.du, 0)} %${m.interior ? " · interior" : ""}`),
      tile("Presión", `${bar(m.presionMin)}–${bar(m.presionMax)} bar`, `red: −${bar(m.perdidaRed)} bar`), tile("Eficiencia de aplicación", pct(m.ea * 100), `evap. ${fmt(m.pea, 0)} % · escorr. ${fmt(m.escorrentia * 100, 0)} %`),
      tile(`Para ${fmt(cfg.dosis, 0)} mm netos`, fmtH(m.tiempo), `${fmt(m.dosisBruta, 1)} mm brutos${m.turnos > 1 ? " · por turno" : ""}`), tile("Tiempo total", fmtH(m.tiempoTotal), `${fmt(m.turnos, 0)} turno${m.turnos > 1 ? "s" : ""}`), ...tileRed(m, tile)];
    nota = `Puntos: aspersores (verde ±10 % de ${fmt(asp.pn, 1)} bar, naranja más desviados, rojo fuera de ${fmt(asp.pmin, 1)}–${fmt(asp.pmax, 1)} bar). El color de fondo es el agua que llega a cada punto. Dosis neta = lo que debe quedar en las raíces del cuarto más seco; bruta = neta ÷ eficiencia. Los bordes llevarían aspersores sectoriales, que no se simulan.`;
  } else if (r.tipo === "pivot") {
    const g = r.malla, c = document.createElement("canvas");
    c.width = g.nx; c.height = g.ny;
    const ctx2 = c.getContext("2d"), img = ctx2.createImageData(g.nx, g.ny);
    maxLeyenda = Math.max(1, m.dosisVuelta * 1.2);
    for (let k = 0; k < g.lamina.length; k++) {
      const cl = g.dentro[k];
      if (cl === 1) {
        const base = colorAgua(g.lamina[k] / maxLeyenda), e2 = Math.min(1, g.escorre[k] * 2.5);
        img.data.set([...base.map((v, i) => Math.round(v * (1 - e2) + [214, 40, 40][i] * e2)), 230], k * 4);
      } else if (cl === 2) img.data.set([244, 162, 97, 200], k * 4);
      else if (cl === 3) img.data.set([150, 150, 150, 215], k * 4);
    }
    ctx2.putImageData(img, 0, 0);
    const nw = r.ctx.aGeo([g.x0, g.y1]), se = r.ctx.aGeo([g.x0 + g.nx * g.celda, g.y1 - g.ny * g.celda]);
    L.imageOverlay(c.toDataURL(), [[se[1], nw[0]], [nw[1], se[0]]], { opacity: 0.8, interactive: false }).addTo(capaRiego);
    const centro = [cfg.toma[1], cfg.toma[0]];
    L.circle(centro, { radius: r.R, color: "#1f6fb5", weight: 2, fill: false, interactive: false }).addTo(capaRiego);
    r.torres.forEach(rt => L.circle(centro, { radius: rt, color: "#fff", weight: 1, opacity: 0.7, dashArray: "4 6", fill: false, interactive: false }).addTo(capaRiego));
    const ang = (cfg.sectorDesde === cfg.sectorHasta ? 0 : cfg.sectorDesde) * Math.PI / 180;
    const fin = r.ctx.aGeo([r.L * Math.sin(ang), r.L * Math.cos(ang)]);
    L.polyline([centro, [fin[1], fin[0]]], { color: "#1f6fb5", weight: 4, interactive: false }).addTo(capaRiego);
    const pctRec = m.recinto ? m.dentro / m.recinto * 100 : 0, horas = fmtH(m.tiempoVuelta), rc = m.recomendacion;
    const para = rc.tipo === "temporizador" ? `temporizador al ${fmt(rc.temporizador, 0)} %` : rc.tipo === "vueltas" ? `${fmt(rc.vueltas, 0)} vueltas al ${fmt(rc.temporizador, 0)} %`
      : rc.tipo === "maximo" ? `al 100 %: ${fmt(rc.netaAl100, 1)} mm` : "—";
    filas = [tile("Regado del recinto", `${fmt(m.dentro, 1)} ha`, `${fmt(pctRec, 0)} % del recinto`), tile("Sin regar", `${fmt(m.sinRegar, 1)} ha`, "esquinas (gris)"),
      tile("Caudal", `${fmt(m.caudal, 0)} m³/h`, m.factorMedio < 0.995 ? `diseño ${fmt(m.caudalDiseño, 0)} m³/h` : `${fmt(m.caudalEsp, 2)} l/s·ha`), tile("Vuelta", horas, `extremo a ${fmt(m.velocidadExtremo, 2)} m/min`),
      tile("Dosis neta por vuelta", `${fmt(m.dosisNeta, 1)} mm`, `bruta ${fmt(m.dosisVuelta, 1)} mm · Ea ${fmt(m.ea * 100, 0)} %`), tile("Pluviometría pico", `${fmt(m.pluvPico, 0)} mm/h`, "en el extremo"),
      tile("Escorrentía estimada", pct(m.escorrentia * 100), `${fmt(m.escorrentiaExterior * 100, 0)} % en el tercio exterior`), tile("Uniformidad CU", Number.isFinite(m.cu) ? pct(m.cu) : "—", Number.isFinite(m.cuPresion) ? `por presión ${fmt(m.cuPresion, 0)} %` : "sin solape con el recinto"),
      tile("Presión emisores", Number.isFinite(m.presionMin) ? `${bar(m.presionMin)}–${bar(m.presionMax)} bar` : "—", `necesaria en el pivot ≈ ${bar(m.presionNecesaria)} bar`), tile("Torres", fmt(m.torres, 0), `pendiente máx. ${fmt(m.pendMaxRodada, 0)} %`),
      tile(`Para ${fmt(cfg.dosis, 0)} mm netos`, para), tile("Fuera del recinto", `${fmt(m.fuera, 1)} ha`, "naranja"),
      tile("Carta de boquillas", `${fmt(m.carta.salidas, 0)} salidas`, `#${m.carta.nMin} a #${m.carta.nMax} · redondeo máx. ${fmt(m.carta.errorMax * 100, 1)} %`)];
    nota = "Color de fondo: agua por vuelta; en rojo, donde parte del agua escurre porque llueve más rápido de lo que el suelo infiltra. Gris: recinto sin regar. Naranja: riego fuera del recinto. Círculos discontinuos: rodadas de las torres." +
      (cfg.sectorDesde !== cfg.sectorHasta ? " En sector, la «vuelta» es una pasada del sector." : "");
  } else {
    maxLeyenda = null;
    const qref = m.qmed, paso = Math.max(1, Math.ceil(r.tramos.length / 2500));
    r.tramos.forEach((t, it) => {
      if (it % paso) return;
      const e = t.emisores, trozo = Math.max(2, Math.ceil(e.length / 12));
      for (let i = 0; i < e.length; i += trozo) {
        const fin = Math.min(e.length - 1, i + trozo);
        let qm = 0; for (let k = i; k <= fin; k++) qm += t.res[k]; qm /= fin - i + 1;
        const dev = Math.abs(qm - qref) / qref;
        const color = dev <= 0.05 ? "#2a9d4b" : dev <= 0.1 ? "#f4a261" : "#d62828";
        const pts = (i === 0 ? [[t.entrada.lat, t.entrada.lon]] : []).concat(e.slice(i, fin + 1).map(p => [p.lat, p.lon]));
        L.polyline(pts, { color, weight: 2, opacity: 0.9, interactive: false }).addTo(capaRiego);
      }
      L.circleMarker([t.entrada.lat, t.entrada.lon], { radius: 2.5, color: "#1f6fb5", weight: 1, fillOpacity: 1, interactive: false }).addTo(capaRiego);
    });
    filas = [tile(cfg.gotero.micro ? "Microaspersores" : "Goteros", fmt(m.goteros, 0), `${fmt(m.tramos, 0)} laterales`), tile("Caudal total", `${fmt(m.caudalTotal, 0)} m³/h`, turnosTxt(m)),
      tile("Pluviometría", `${fmt(m.pluviometria, 2)} mm/h`, "equivalente"), tile("Uniformidad UE", pct(m.ue), `= eficiencia · CV ${fmt(m.cv, 1)} %`),
      tile("Variación de caudal", pct(m.variacionQ * 100), "máx. en un lateral"), tile("Presión", `${bar(m.presionMin)}–${bar(m.presionMax)} bar`, `red: −${bar(m.perdidaRed)} bar`),
      tile(`Para ${fmt(cfg.dosis, 0)} mm netos`, fmtH(m.tiempo), `${fmt(m.dosisBruta, 1)} mm brutos${m.turnos > 1 ? " · por turno" : ""}`), tile("Tiempo total", fmtH(m.tiempoTotal), `${fmt(m.turnos, 0)} turno${m.turnos > 1 ? "s" : ""} · entrada ${fmt(m.velMax, 2)} m/s`), ...tileRed(m, tile)];
    nota = `Líneas: verde si el caudal está a ±5 % de la media (${fmt(m.qmed, 2)} l/h), naranja hasta ±10 %, rojo más. Punto azul: entrada de cada lateral.` +
      (m.muestreo > 1 ? ` Para no bloquear el navegador se calcula 1 de cada ${m.muestreo} líneas (el resultado estadístico es el mismo).` : "") +
      (r.agrupar > 1 ? ` Los goteros se agrupan de ${r.agrupar} en ${r.agrupar}.` : "") + " En goteo no hay evaporación en el aire ni escorrentía: la eficiencia es la uniformidad de emisión.";
  }
  $("rg-metricas").innerHTML = filas.join("");
  const lista = r.avisos.length ? r.avisos : ["Cumple los criterios de diseño comprobados."];
  $("rg-avisos").replaceChildren(...lista.map(t => { const li = document.createElement("li"); li.textContent = t; if (!r.avisos.length) li.className = "t-ok"; return li; }));
  $("rg-leyenda").hidden = !maxLeyenda;
  if (maxLeyenda) {
    $("rg-leyenda-barra").style.background = `linear-gradient(90deg, ${RAMPA_AGUA.map(([t, c]) => `rgb(${c}) ${t * 100}%`).join(", ")})`;
    const ud = r.tipo === "pivot" ? "mm" : "mm/h";
    $("rg-leyenda-min").textContent = `0 ${ud}`; $("rg-leyenda-max").textContent = `${fmt(maxLeyenda, 1)} ${ud}`;
  }
  pintarRed(r, cfg);
  const fuente = r.tipo === "aspersion" ? cfg.aspersor.fuente : r.tipo === "goteo" ? cfg.gotero.fuente : null;
  $("rg-nota").textContent = nota + (fuente ? ` Datos del emisor: ${fuente}.` : "");
  // dosis variable (VRI): sectores de 10° del pivot donde escurre, con la velocidad propuesta
  $("rg-vri-det").hidden = r.tipo !== "pivot";
  if (r.tipo === "pivot") {
    const v = OT.vriPivot(r.malla, 10), td = x => `<td>${x}</td>`, con = v.filter(x => x.velocidad > 1);
    $("rg-vri").innerHTML = `<p class="nota">${con.length ? `En ${con.length} de ${v.length} sectores escurre agua: con control por sectores (VRI de velocidad) el pivot iría más deprisa allí, echando menos por pasada.` : "No hace falta: en ningún sector se estima escorrentía apreciable."} Velocidad relativa a la de la vuelta normal (máximo ×2).</p>` +
      `<table><thead><tr><th>Sector (°)</th><th>Dosis bruta (mm)</th><th>Escorrentía</th><th>Velocidad</th></tr></thead><tbody>` +
      v.map(x => `<tr>${td(`${x.desde}–${x.hasta}`)}${td(fmt(x.dosis, 1))}${td(`${fmt(x.escorrentia * 100, 0)} %`)}${td(`×${fmt(x.velocidad, 2)}`)}</tr>`).join("") + `</tbody></table>`;
  }
  // carta de boquillas del pivot: tabla de salidas
  const det = $("rg-carta-det");
  det.hidden = r.tipo !== "pivot";
  if (r.tipo === "pivot") {
    const c = m.carta, td = x => `<td>${x}</td>`;
    $("rg-carta").innerHTML = `<p class="nota">Boquillas en 1/128" para ${fmt(cfg.emisor.preg, 1)} bar en el emisor, coeficiente de descarga 0,95 (supuesto): contrasta con la carta del fabricante. ` +
      `Cerca del centro, donde no llega a la boquilla #${cfg.emisor.boquillaMin}, las salidas se espacian más.</p>` +
      `<table><thead><tr><th>Salida a (m)</th><th>Boquilla</th><th>Necesario (l/h)</th><th>Da (l/h)</th><th>Error</th></tr></thead><tbody>` +
      c.lista.map(x => `<tr>${td(fmt(x.r, 1))}${td(`#${x.n}`)}${td(fmt(x.qNecesario, 0))}${td(fmt(x.qReal, 0))}${td(`${fmt((x.qReal / x.qNecesario - 1) * 100, 1)} %`)}</tr>`).join("") + `</tbody></table>`;
  }
  $("rg-res").hidden = false;
  if (marcadorToma) marcadorToma.setZIndexOffset(1000);
}

/** Red de tuberías: en el mapa (principal, terciarias por sector y ventosas) y en una tabla. */
const COLORES_SECTOR = ["#1f6fb5", "#c2410c", "#15803d", "#7c3aed", "#b45309", "#0e7490", "#be123c", "#4d7c0f"];
function pintarRed(r, cfg) {
  const red = r.metricas && r.metricas.red, det = $("rg-red-det");
  det.hidden = !(red && red.principal);
  if (!red || !red.principal) return;
  red.sectores.forEach((x, i) => {
    if (x.linea && x.linea.length > 1) L.polyline(x.linea, { color: COLORES_SECTOR[i % COLORES_SECTOR.length], weight: 4, opacity: 0.85, interactive: false }).addTo(capaRiego);
  });
  if (red.perfil && red.perfil.length > 1) L.polyline(red.perfil.map(p => [p.lat, p.lon]), { color: "#111", weight: 3, dashArray: "8 6", opacity: 0.8, interactive: false }).addTo(capaRiego);
  for (const v of red.ventosas) if (Number.isFinite(v.lat)) L.circleMarker([v.lat, v.lon], { radius: 5, color: "#111", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(capaRiego);
  const td = x => `<td>${x}</td>`, p = red.principal, g = red.golpe;
  $("rg-red-tabla").innerHTML =
    `<p class="nota">Línea negra discontinua: principal hasta el sector más lejano; líneas de colores: terciaria de cada sector; círculos blancos: ventosas. ` +
    `Pérdidas con Darcy-Weisbach (Colebrook) y +10 % en piezas; ${fmt(red.cabezal, 2)} bar en el cabezal. ${red.optimizado ? "Diámetros agrandados donde hacía falta presión o uniformidad." : ""}</p>` +
    `<table class="t-compacta"><thead><tr><th>Sector</th><th>Lat.</th><th>m³/h</th><th>Terciaria</th><th>m/s</th><th>ΔP bar</th><th>Ok</th></tr></thead><tbody>` +
    red.sectores.map((x, i) => `<tr>${td(`<span class="t-sec t-sec${i % COLORES_SECTOR.length}">■</span> ${i + 1}`)}${td(fmt(x.laterales, 0))}${td(fmt(x.Q, 1))}${td(`${red.materialTerciaria.startsWith("Aluminio") ? "Al" : "PE"} ${x.terciaria.dn}, ${fmt(x.Lterciaria, 0)} m`)}${td(fmt(x.vTerciaria, 2))}${td(fmt(x.dH / RG.BAR, 2))}${td(x.cumple ? "✓" : "✗")}</tr>`).join("") +
    `</tbody></table>` +
    `<table><tbody><tr><th>Principal</th>${td(`${p.material.split(" (")[0]} ${p.dn} mm · ${fmt(p.L, 0)} m · ${fmt(p.v, 2)} m/s`)}</tr>` +
    `<tr><th>Tuberías (orientativo)</th>${td(`${fmt(red.costeTuberias, 0)} € (principal ${fmt(p.coste, 0)} €, terciarias ${fmt(red.costeTerciarias, 0)} €; solo tubo, sin zanja ni montaje)`)}</tr>` +
    `<tr><th>Golpe de ariete</th>${td(`onda a ${fmt(g.a, 0)} m/s; cerrando en ${fmt(g.cierre, 1)} s: +${fmt(g.sobrepresion / RG.BAR, 2)} bar (cierre brusco +${fmt(g.brusco / RG.BAR, 2)}); máx. ${fmt((g.hEstMax + g.sobrepresion) / RG.BAR, 1)} de PN ${fmt(g.pn / RG.BAR, 0)} bar ${g.cumple ? "✓" : "✗"}`)}</tr>` +
    `<tr><th>Ventosas</th>${td(red.ventosas.length ? red.ventosas.map(v => `a ${fmt(v.d, 0)} m (${v.motivo})`).join(", ") : "ninguna necesaria en el perfil")}</tr>` +
    (red.economico ? `<tr><th>Diámetro económico</th>${td(`${red.economico.cambios ? `${red.economico.cambios} tubería${red.economico.cambios > 1 ? "s" : ""} agrandada${red.economico.cambios > 1 ? "s" : ""}: ahorra ${fmt(red.economico.ahorro, 0)} €/año` : "los diámetros mínimos ya son los económicos"}; coste anual ${fmt(red.economico.costeAnual, 0)} € (amortización ${fmt(red.economico.amortizacion, 0)} € + fricción ${fmt(red.economico.energiaAnual, 0)} €, ${fmt(red.economico.kWh, 0)} kWh con ${fmt(red.economico.horas, 0)} h a ${fmt(red.economico.precioKWh, 3)} €/kWh)`)}</tr>` : "") +
    (red.comparacion ? `<tr><th>Materiales comparados</th>${td(red.comparacion.map(c => `${c.material.split(" (")[0]}: ${fmt(c.coste, 0)} €${c.anual != null ? ` (${fmt(c.anual, 0)} €/año)` : ""}${c.cumple ? "" : " (no cumple)"}`).join(" · ") + ` → ${p.material.split(" (")[0]}`)}</tr>` : "") +
    `</tbody></table>` + (p.clave === "aluminio" ? `<p class="nota">Aluminio: tubos de 6 m de enganche rápido, en superficie y movibles. Pérdidas con la rugosidad equivalente a C = 120 de Hazen-Williams (incluye los acoples). Es más rígido que el plástico: el golpe de ariete es mayor, cierra las válvulas despacio.</p>` : "");
}

/** Fracción de la superficie que moja el riego (FAO-56 tabla 20): goteo 0,1–0,4; enterrado casi nada; microaspersión su círculo. */
function fwRiego() {
  if (!E.riego || E.riego.tipo !== "goteo") return 1;
  if (E.riego.cfg.enterrado) return 0.05;
  const P = E.diseno && E.diseno.res.P ? E.diseno.res.P / 100 : 0.5;
  return E.riego.cfg.gotero.micro ? Math.min(0.9, Math.max(0.2, P)) : Math.min(0.4, Math.max(0.1, P * 0.6));
}

/** Corrección del Kc de las sondas: solo para el cultivo con el que se calibró. */
function kcCorregido() { return E.factorKc && (!E.cultivoKc || E.cultivoKc === $("bl-cultivo").value) ? E.factorKc : 1; }

/** Cultivo con el que se calculó el balance (si lo hay) o el elegido en el selector. */
function claveCultivoActual() {
  if (E.balance) { const k = Object.keys(BL.CULTIVOS).find(x => BL.CULTIVOS[x] === E.balance.cultivo); if (k) return k; }
  return $("bl-cultivo").value;
}

/** Hectáreas que se riegan a la vez: un sector (aspersión y goteo) o el círculo dentro del recinto (pivot). */
function supTurno() {
  const r = E.riego, m = r && r.metricas;
  if (r && r.tipo === "pivot") return m.dentro;
  return G.area(E.anillo) / 1e4 / (m && m.turnos > 1 ? m.turnos : 1);
}

/* ───────── Asistente conversacional ───────── */

/** Estado del asistente: respuestas, orden en que se dieron y si espera la parcela o la confirmación. */
const ASI = { r: {}, orden: [], fase: "inicio", ocupado: false };
const NOMBRE_SISTEMA = { aspersion: "aspersión", goteo: "goteo", pivot: "pivot" };

const ctxAsistente = () => ({
  ha: E.anillo ? G.area(E.anillo) / 1e4 : 0,
  cultivos: Object.fromEntries(Object.entries(BL.CULTIVOS).map(([k, c]) => [k, c.nombre])),
  deficitario: Object.keys(BL.CULTIVOS).filter(k => BL.CULTIVOS[k].rdc && BL.CULTIVOS[k].rdc.some(f => f < 1)),
});

/* Respuestas recordadas por parcela, en este navegador */
const claveAsistente = () => (E.anillo ? `terreno-asistente:${EN.idParcela(E.anillo)}` : null);
function asGuardar() { const k = claveAsistente(); if (!k) return; try { localStorage.setItem(k, JSON.stringify({ r: ASI.r, orden: ASI.orden })); } catch { /* sin almacenamiento */ } }
function asRecordadas() {
  const k = claveAsistente(); if (!k) return null;
  try { const g = JSON.parse(localStorage.getItem(k) || "null"); return g && g.r && typeof g.r === "object" && Object.keys(g.r).length ? g : null; } catch { return null; }
}

/** Añade un mensaje (siempre como texto, nunca como HTML). */
function asDecir(texto, quien = "bot") {
  const li = document.createElement("li");
  li.className = { bot: "t-as-bot", yo: "t-as-yo", error: "t-as-error", rec: "t-as-rec" }[quien];
  li.textContent = texto;
  $("as-msjs").append(li);
  li.scrollIntoView({ block: "end" });
}
function asOpciones(lista) {
  $("as-opciones").replaceChildren(...lista.map(o => {
    const b = document.createElement("button");
    b.type = "button"; b.className = o.principal ? "" : o.ayuda ? "sec t-as-ayuda" : "sec"; b.textContent = o.etiqueta;
    b.addEventListener("click", () => o.accion ? o.accion() : asResponder(o.valor, o.etiqueta));
    return b;
  }));
}

function asAbrir() {
  $("asistente").hidden = false; $("as-abrir").hidden = true; $("as-abrir").setAttribute("aria-expanded", "true");
  if (!$("as-msjs").children.length) {
    asDecir("¡Hola! Dejo el simulador preparado para tu caso: riego, agua de la campaña, bombeo y costes.\nPuedes contármelo en una frase (por ejemplo: «maíz con pivot, pozo a 40 m y gasóleo») o ir respondiendo. Si no sabes algo, pulsa «No lo sé».");
    if (E.analisis) asParcelaLista(); else asContinuar();
  } else if (ASI.fase === "parcela" && E.analisis) {                          // eligió la parcela con el asistente cerrado (móvil)
    asParcelaLista();
  }
  $("as-texto").focus();
}
function asCerrar() { $("asistente").hidden = true; $("as-abrir").hidden = false; $("as-abrir").setAttribute("aria-expanded", "false"); $("as-abrir").focus(); }

/** Parcela elegida: si hay respuestas de otra vez para esta parcela, se ofrecen. */
function asParcelaLista() {
  asDecir(`Parcela lista: ${fmt(G.area(E.anillo) / 1e4, 2)} ha.`);
  const g = asRecordadas();
  if (g && !Object.keys(ASI.r).length) {
    ASI.fase = "recordar";
    asDecir(`La última vez me contaste ${Object.keys(g.r).length} cosas sobre esta parcela. ¿Las uso?`);
    asOpciones([
      { etiqueta: "Sí, usa mis respuestas", principal: true, accion: () => { ASI.r = { ...g.r }; ASI.orden = [...(g.orden || Object.keys(g.r))]; asDecir("Sí, usa mis respuestas", "yo"); asContinuar(); } },
      { etiqueta: "Empezar de cero", accion: () => { asDecir("Empezar de cero", "yo"); asContinuar(); } },
    ]);
    return;
  }
  asContinuar();
}

/** Siguiente paso del diálogo: pedir la parcela, la siguiente pregunta o la confirmación. */
function asContinuar() {
  if (!E.analisis) {
    ASI.fase = "parcela";
    asDecir("Primero elige tu parcela en el mapa: pulsa «Recinto SIGPAC» y toca dentro de ella, o dibújala. Cuando esté, sigo yo.");
    asOpciones([]); $("as-paso").textContent = "";
    return;
  }
  const ctx = ctxAsistente(), p = AS.siguiente(ASI.r, ctx);
  if (p) {
    ASI.fase = "pregunta"; ASI.pregunta = p;
    const v = AS.presentar(p, ASI.r, ctx);
    $("as-paso").textContent = `${v.numero} de ${v.total}`;
    asDecir(v.texto);
    const extra = [];
    if (v.ayuda) extra.push({ etiqueta: "¿Por qué lo preguntas?", ayuda: true, accion: () => asDecir(v.ayuda) });
    // modo rápido: con el cultivo ya dicho y varias preguntas por delante
    if (ASI.r.cultivo && v.total - v.numero >= 2) extra.push({ etiqueta: "Usa valores típicos para el resto", ayuda: true, accion: asRapido });
    asOpciones([...v.opciones, ...extra]);
    $("as-texto").placeholder = v.libre ? `Escribe un número (${v.unidad}) o una frase` : "Escribe una respuesta o una frase";
    return;
  }
  ASI.fase = "confirmar"; $("as-paso").textContent = "listo";
  const cfg = AS.configuracion(ASI.r, ctx);
  asDecir("Esto es lo que tengo:\n• " + AS.resumen(ASI.r, ctx).join("\n• "));
  for (const n of cfg.notas) if (!n.startsWith("Te propongo") || ASI.rapido) asDecir(n);
  asDecir("¿Lo calculo?");
  asOpciones([{ etiqueta: "Sí, calcúlalo", principal: true, accion: () => asCalcular() },
    { etiqueta: "Compara los tres sistemas", accion: () => asComparar() },
    { etiqueta: "Cambiar la última respuesta", accion: asAtras }, { etiqueta: "Empezar de nuevo", accion: asReiniciar }]);
}

/** Modo rápido: rellena lo que falte con valores típicos y pasa a confirmar. */
function asRapido() {
  if (ASI.ocupado) return;
  const { respuestas, rellenadas } = AS.completarConTipicos(ASI.r, ctxAsistente());
  asDecir("Usa valores típicos para el resto", "yo");
  ASI.r = respuestas; ASI.orden.push(...rellenadas); ASI.rapido = true; asGuardar();
  asDecir("Hecho: he puesto valores típicos de Castilla y León en lo que faltaba. Puedes cambiar cualquiera con «Atrás» o en la página.");
  asContinuar();
}

/** El usuario responde (botón o texto). El texto libre puede traer varias respuestas a la vez. */
function asResponder(entrada, etiqueta) {
  if (ASI.ocupado) return;
  if (ASI.fase === "confirmar") {
    const t = String(entrada).toLowerCase();
    if (/^(s[ií]|vale|ok|calcula)/.test(t)) { asCalcular(String(entrada)); return; }
    if (/compar/.test(t)) { asComparar(String(entrada)); return; }
  }
  const ctx = ctxAsistente();
  // texto escrito: busca todas las respuestas que traiga la frase
  if (etiqueta === undefined && ASI.fase !== "parcela") {
    const ext = AS.extraer(entrada, ctx), nuevas = Object.keys(ext.respuestas);
    if (nuevas.length) {
      asDecir(String(entrada), "yo");
      ASI.r = { ...ASI.r, ...ext.respuestas };
      for (const id of nuevas) if (!ASI.orden.includes(id)) ASI.orden.push(id);
      asGuardar();
      asDecir(`Entendido: ${ext.etiquetas.join(" · ")}.`);
      asContinuar();
      return;
    }
  }
  if (ASI.fase === "confirmar") { asDecir(etiqueta || String(entrada), "yo"); asDecir("Pulsa «Sí, calcúlalo», «Compara los tres sistemas», «Cambiar la última respuesta» o «Empezar de nuevo».", "error"); return; }
  if (ASI.fase !== "pregunta" || !ASI.pregunta) return;
  const res = AS.responder(ASI.r, ASI.pregunta, entrada, ctx);
  asDecir(etiqueta || String(entrada), "yo");
  if (!res.ok) { asDecir(res.error, "error"); return; }
  ASI.r = res.respuestas; ASI.orden.push(ASI.pregunta.id); asGuardar();
  if (ASI.pregunta.id === "sistema" && ASI.r.sistema === "nose") {
    const rec = AS.recomendarSistema(ASI.r, ctx);
    asDecir(`Te recomiendo ${NOMBRE_SISTEMA[rec.sistema]}: ${rec.porque}. Al final puedo comparar los tres.`);
  }
  asContinuar();
}
function asAtras() {
  if (ASI.ocupado || !ASI.orden.length) return;
  ({ respuestas: ASI.r, orden: ASI.orden } = AS.deshacer(ASI.r, ASI.orden));
  asGuardar();
  asDecir("Vale, cambiamos la última respuesta.");
  asContinuar();
}
function asReiniciar() {
  if (ASI.ocupado) return;
  ASI.r = {}; ASI.orden = []; ASI.rapido = false; asGuardar(); $("as-msjs").replaceChildren();
  asDecir("Empezamos de nuevo. Cuéntamelo en una frase o ve respondiendo.");
  asContinuar();
}

/** Cuando el usuario elige parcela con el asistente esperando, se sigue con las preguntas. */
function asistenteParcela() {
  if (ASI.fase === "parcela" && !$("asistente").hidden) asParcelaLista();
}

/** Pone los campos y calcula riego, balance, bombeo y economía para un sistema. Devuelve los datos o un error. */
async function asEjecutar(sistema, avisar) {
  const ctx = ctxAsistente(), cfg = AS.configuracion({ ...ASI.r, sistema }, ctx);
  const poner = (id, v) => { const el = $(id); if (!el) return; el.value = String(v); el.dispatchEvent(new Event("change")); };
  poner("rg-tipo", cfg.sistema);                                            // pone sus valores por defecto (y ajusta el pivot)
  for (const [id, v] of Object.entries(cfg.campos)) if (id !== "rg-tipo") poner(id, v);
  if (avisar) asDecir(`Simulando ${NOMBRE_SISTEMA[cfg.sistema]}…`);
  await simularRiego();
  if (!E.riego) return { error: `no he podido simular ${NOMBRE_SISTEMA[cfg.sistema]}: ${$("error").textContent || "revisa los datos"}` };
  await calcularBalance();
  if (!E.balance) return { error: `el balance no ha salido: ${$("error").textContent}` };
  if (cfg.bombea) await calcularBombeo();
  await calcularEconomia();
  const t = E.balance.res.totales, m = E.riego.metricas, bm = E.bombeo, ha = E.balance.inst.superficie;
  return { cfg, t, m, bm, ha, eco: E.ultimaEconomia || null,
    fila: { sistema: cfg.sistema, volumen: t.volumen / Math.max(ha, 0.01), porHa: E.ultimaEconomia ? E.ultimaEconomia.porHa : NaN,
      inversionHa: E.ultimaEconomia ? E.ultimaEconomia.inversionHa : NaN, merma: t.mermaFases ?? t.mermaRendimiento ?? 0,
      horasHa: EC.SISTEMAS[cfg.sistema === "goteo" && E.riego.cfg.gotero.cinta ? "cinta" : cfg.sistema].horas,
      uniformidad: cfg.sistema === "goteo" ? m.ue : m.cu } };
}

/** Explica un resultado y deja los siguientes pasos. */
function asExplicar(d) {
  const c = AS.conclusiones(ASI.r, { sistema: E.riego.tipo, m: d.m, t: d.t, ha: d.ha, L: E.riego.L, cultivo: BL.CULTIVOS[ASI.r.cultivo].nombre,
    bombeo: d.bm ? { motor: d.bm.motor, electrico: d.bm.electrico, diesel: d.bm.diesel } : null, eco: d.eco });
  asDecir("Hecho. En resumen:");
  for (const x of c.mensajes) asDecir(x);
  if (c.recomendaciones.length) { asDecir("Te recomiendo:"); for (const x of c.recomendaciones) asDecir(x, "rec"); }
  asDecir("Tienes todos los detalles en la página; puedes cambiar cualquier dato a mano y volver a calcular.");
  asOpciones([
    { etiqueta: "Compara los tres sistemas", accion: () => asComparar() },
    { etiqueta: "Ver el riego en el mapa", accion: () => { $("riego").scrollIntoView({ behavior: "smooth" }); } },
    { etiqueta: "Sacar la memoria (PDF)", accion: memoria },
    { etiqueta: "Empezar de nuevo", accion: asReiniciar },
  ]);
}

async function asCalcular(eco = "Sí, calcúlalo") {
  if (ASI.ocupado) return;
  ASI.ocupado = true; asOpciones([]);
  asDecir(eco, "yo");
  try {
    const d = await asEjecutar(AS.sistemaFinal(ASI.r, ctxAsistente()), true);
    if (d.error) { asDecir(`Lo siento, ${d.error}. Cambia la respuesta que no cuadre con «Atrás».`, "error"); asOpciones([{ etiqueta: "Cambiar la última respuesta", accion: asAtras }, { etiqueta: "Empezar de nuevo", accion: asReiniciar }]); return; }
    asExplicar(d);
  } catch (e) {
    asDecir(`Algo ha fallado: ${e.message}`, "error");
  } finally { ASI.ocupado = false; }
}

/** Calcula los tres sistemas con las mismas respuestas y los ordena según la prioridad del usuario. */
async function asComparar(eco = "Compara los tres sistemas") {
  if (ASI.ocupado) return;
  ASI.ocupado = true; asOpciones([]);
  asDecir(eco, "yo");
  try {
    const ctx = ctxAsistente(), sistemas = ["aspersion", "goteo", ...(ctx.ha >= 3 ? ["pivot"] : [])], filas = [], fallos = [];
    if (ctx.ha < 3) asDecir("La parcela es pequeña para un pivot: comparo aspersión y goteo.");
    for (const s of sistemas) {
      asDecir(`Calculando ${NOMBRE_SISTEMA[s]}…`);
      const d = await asEjecutar(s, false);
      if (d.error) fallos.push(`${NOMBRE_SISTEMA[s]}: ${d.error}`); else filas.push(d.fila);
    }
    for (const f of fallos) asDecir(f, "error");
    if (!filas.length) { asDecir("No he podido calcular ningún sistema.", "error"); return; }
    const { orden, criterio } = AS.ordenarComparacion(filas, ASI.r.prioridad);
    const n0 = v => fmt(v, 0);
    asDecir(`Comparación (ordenada por ${criterio}, que es lo que más te importa):\n` + orden.map((x, i) =>
      `${i + 1}. ${NOMBRE_SISTEMA[x.sistema]}: ${n0(x.volumen)} m³/ha · ${n0(x.porHa)} €/ha al año · inversión ${n0(x.inversionHa)} €/ha · ` +
      `uniformidad ${n0(x.uniformidad)} % · merma ${n0(x.merma * 100)} %`).join("\n"));
    const mejor = orden[0];
    asDecir(`Para ti, el mejor es ${NOMBRE_SISTEMA[mejor.sistema]}. Lo dejo calculado en la página.`, "rec");
    if (mejor.sistema !== sistemas[sistemas.length - 1] || fallos.length) await asEjecutar(mejor.sistema, false);   // la página muestra el recomendado
    ASI.r = { ...ASI.r, sistema: mejor.sistema }; asGuardar();
    asOpciones([
      ...orden.map((x, i) => ({ etiqueta: `Quedarme con ${NOMBRE_SISTEMA[x.sistema]}`, principal: i === 0,
        accion: () => { ASI.r = { ...ASI.r, sistema: x.sistema }; asGuardar(); asCalcular(`Quedarme con ${NOMBRE_SISTEMA[x.sistema]}`); } })),
      { etiqueta: "Empezar de nuevo", accion: asReiniciar },
    ]);
  } catch (e) {
    asDecir(`Algo ha fallado: ${e.message}`, "error");
  } finally { ASI.ocupado = false; }
}

/* ───────── Proyecto y entregables (bloque 11) ───────── */

/** Descarga un texto como fichero. */
function descargar(nombre, texto, tipo) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nombre; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const nombreFichero = ext => `${($("nombre").value || "riego").trim().replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40) || "riego"}.${ext}`;
const prEstado = t => { $("pr-estado").textContent = t; };

/** Elementos del proyecto en geográficas para exportar. */
function capasProyecto() {
  const capas = { parcela: E.anillo, toma: E.toma, puntos: [], lineas: [], poligonos: [] }, r = E.riego;
  if (!r) return capas;
  const m = r.metricas, red = m && m.red;
  if (r.tipo === "aspersion") for (const a of r.aspersores) capas.puntos.push({ lon: a.lon, lat: a.lat, capa: "aspersor", props: { presion_bar: Math.round(a.H / RG.BAR * 100) / 100, caudal_lh: Math.round(a.q) } });
  if (r.tipo === "pivot") {
    const anillo = [];
    for (let k = 0; k <= 72; k++) { const t = k / 72 * 2 * Math.PI; anillo.push(r.ctx.aGeo([r.R * Math.sin(t), r.R * Math.cos(t)])); }
    capas.poligonos.push({ coords: anillo, capa: "pivot", props: { nombre: "Círculo regado", radio_m: Math.round(r.R), largo_m: Math.round(r.L) } });
  }
  if (red && red.principal) {
    red.sectores.forEach((x, i) => { if (x.linea && x.linea.length > 1) capas.lineas.push({ coords: x.linea.map(p => [p[1], p[0]]), capa: `sector${i + 1}`, props: { nombre: `Terciaria sector ${i + 1}`, caudal_m3h: Math.round(x.Q * 10) / 10, tubo: `${red.materialTerciaria.startsWith("Aluminio") ? "Aluminio" : "PE"} ${x.terciaria.dn}`, longitud_m: Math.round(x.Lterciaria) } }); });
    if (red.perfil && red.perfil.length > 1) capas.lineas.push({ coords: red.perfil.map(p => [p.lon, p.lat]), capa: "principal", props: { nombre: "Tubería principal", tubo: `${red.principal.material.split(" (")[0]} ${red.principal.dn}`, longitud_m: Math.round(red.principal.L) } });
    for (const v of red.ventosas) if (Number.isFinite(v.lat)) capas.puntos.push({ lon: v.lon, lat: v.lat, capa: "ventosa", props: { motivo: v.motivo } });
  }
  return capas;
}

function exportar(formato) {
  if (!E.anillo) return;
  const capas = capasProyecto(), meta = { nombre: $("nombre").value || "Riego", ha: Math.round(G.area(E.anillo) / 100) / 100 };
  if (formato === "geojson") descargar(nombreFichero("geojson"), JSON.stringify(EN.geojson(capas, meta), null, 1), "application/geo+json");
  else if (formato === "kml") descargar(nombreFichero("kml"), EN.kml(capas, meta), "application/vnd.google-earth.kml+xml");
  else { const d = EN.dxf(capas, meta); descargar(nombreFichero("dxf"), d.texto, "application/dxf"); prEstado(`DXF en ETRS89 / UTM huso ${d.zona} (EPSG:${d.epsg}), en metros.`); return; }
  prEstado(`${formato === "kml" ? "KML" : "GeoJSON"} descargado: parcela, toma${E.riego ? ", red y emisores" : ""}, en ETRS89 (longitud, latitud).`);
}

/* Cuaderno de riegos: en este navegador, por parcela */
const claveCuaderno = () => `terreno-cuaderno:${EN.idParcela(E.anillo)}`;
function leerCuaderno() { try { return JSON.parse(localStorage.getItem(claveCuaderno()) || "[]"); } catch { return []; } }
function guardarCuaderno(v) { try { localStorage.setItem(claveCuaderno(), JSON.stringify(v)); return true; } catch { error("No se pudo guardar el cuaderno en este navegador."); return false; } }
function pintarCuaderno() {
  if (!E.anillo) return;
  const v = leerCuaderno(), td = x => `<td>${x}</td>`;
  if (!$("cu-ha").value) $("cu-ha").value = supTurno().toFixed(2);
  if (!$("cu-fecha").value) $("cu-fecha").value = BL.aFecha(Date.now());
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  $("cu-tabla").innerHTML = v.length ? `<table class="t-compacta t-cuaderno"><thead><tr><th>Fecha</th><th>Sector</th><th>ha</th><th>h</th><th>m³</th><th>mm</th><th></th></tr></thead><tbody>` +
    v.map((r, i) => ({ r, i })).sort((a, b) => b.r.fecha.localeCompare(a.r.fecha)).map(({ r, i }) => `<tr>${td(fechaCorta(r.fecha))}${td(esc(r.sector || "—"))}${td(fmt(r.ha, 2))}${td(r.horas ? fmt(r.horas, 1) : "—")}${td(fmt(r.m3, 0))}${td(fmt(r.m3 / (10 * r.ha), 1))}<td><button type="button" class="sec" data-borrar="${i}" title="Borrar ${esc(r.fecha)}">✕</button></td></tr>`).join("") +
    `</tbody></table><p class="nota">${v.length} riego${v.length === 1 ? "" : "s"}, ${fmt(v.reduce((s, r) => s + r.m3, 0), 0)} m³. En el balance, elige «Los riegos apuntados en el cuaderno» para comparar con lo que de verdad se regó.</p>`
    : `<p class="nota">Aún no hay riegos apuntados en esta parcela.</p>`;
}
function apuntarRiego() {
  error("");
  try {
    const opc = id => ($(id).value.trim() === "" ? null : Number($(id).value));
    const r = EN.registroValido({ fecha: $("cu-fecha").value, sector: $("cu-sector").value, ha: opc("cu-ha"), horas: opc("cu-horas"), m3: opc("cu-m3"), nota: $("cu-nota").value });
    const v = leerCuaderno(); v.push(r);
    if (guardarCuaderno(v)) { $("cu-m3").value = ""; $("cu-horas").value = ""; $("cu-nota").value = ""; pintarCuaderno(); }
  } catch (e) { error(e.message); }
}

/* Proyectos: los campos de todos los pasos, la parcela y la toma */
const CLAVE_PROYECTOS = "terreno-proyectos";
const camposProyecto = () => [...$("app").querySelectorAll("input[id], select[id], textarea[id]")].filter(el => el.type !== "file" && !/^(cu|pr)-/.test(el.id));
function leerCampos() { const c = {}; for (const el of camposProyecto()) c[el.id] = el.type === "checkbox" ? el.checked : el.value; return c; }
function ponerCampos(c, eventos = false) {
  for (const el of camposProyecto()) {
    if (!(el.id in c)) continue;
    if (el.type === "checkbox") el.checked = !!c[el.id];
    else if (el.tagName === "SELECT") { if ([...el.options].some(o => o.value === c[el.id])) el.value = c[el.id]; }
    else el.value = String(c[el.id]).slice(0, 2000);
  }
  if (eventos) for (const id of ["rg-red-mat", "rg-tipo", "rg-gotero", "ev-tipo", "ot-sistema", "dz-tipo", "bl-cultivo", "rg-regulador"]) if ($(id)) $(id).dispatchEvent(new Event("change"));
}
function proyectoActual() {
  return { version: EN.VERSION_PROYECTO, guardado: new Date().toISOString(), nombre: $("nombre").value || "Proyecto", anillo: E.anillo, toma: E.toma,
    sigpac: E.sigpac && !E.sigpac.simulado ? { ref: E.sigpac.ref } : null, campos: leerCampos(), factorKc: E.factorKc || 1, cultivoKc: E.cultivoKc || null, asistente: { respuestas: ASI.r, orden: ASI.orden },
    calculado: { suelo: !!E.suelo, riego: !!E.riego } };
}
function leerProyectos() { try { return JSON.parse(localStorage.getItem(CLAVE_PROYECTOS) || "[]"); } catch { return []; } }
function listarProyectos() {
  const v = leerProyectos();
  $("pr-lista").replaceChildren(...(v.length ? v.map((p, i) => new Option(`${p.nombre} · ${fechaCorta(p.guardado.slice(0, 10))}`, String(i))) : [new Option("No hay proyectos guardados", "")]));
}
function guardarProyecto() {
  if (!E.anillo) return;
  const p = proyectoActual(), v = leerProyectos().filter(x => x.nombre !== p.nombre);
  v.unshift(p);
  try { localStorage.setItem(CLAVE_PROYECTOS, JSON.stringify(v.slice(0, 30))); prEstado(`Guardado «${p.nombre}» en este navegador (si ya había uno con ese nombre, se ha sustituido).`); }
  catch { error("No cabe en el almacenamiento del navegador: descarga el proyecto como fichero."); }
  listarProyectos();
}
async function cargarProyecto(p) {
  EN.proyectoValido(p);
  error("");
  ponerCampos(p.campos || {}, true); ponerCampos(p.campos || {});
  E.factorKc = p.factorKc > 0 ? p.factorKc : 1; E.cultivoKc = p.cultivoKc || null;
  if (p.asistente && p.asistente.respuestas && typeof p.asistente.respuestas === "object") {
    ASI.r = { ...p.asistente.respuestas }; ASI.orden = Array.isArray(p.asistente.orden) ? p.asistente.orden.filter(x => typeof x === "string") : Object.keys(ASI.r);
  }
  E.anillo = p.anillo.map(q => [...q]); E.sigpac = p.sigpac || null; E.toma = p.toma;
  $("nombre").value = p.nombre || "Proyecto";
  pintarPoligono(); mapa.invalidateSize();
  mapa.fitBounds(L.latLngBounds(E.anillo.map(aLatLng)), { padding: [30, 30], maxZoom: 18, animate: false });
  await analizar();
  if (!E.analisis) return;
  ponerCampos(p.campos || {});                                     // el análisis reinicia algunos campos (nivel, pivot)
  if (p.toma && G.dentro(p.toma, E.anillo)) ponerToma(p.toma);
  if (p.calculado && p.calculado.suelo) { calcularSuelo(); if (p.campos && p.campos["rg-suelo"]) $("rg-suelo").value = p.campos["rg-suelo"]; }
  pintarCuaderno(); listarProyectos();
  prEstado(`Proyecto «${p.nombre}» cargado.${p.calculado && p.calculado.riego ? " Simulando el riego…" : ""} Vuelve a calcular los pasos que necesites.`);
  if (p.calculado && p.calculado.riego) simularRiego();
}

/** Memoria: copia de los resultados visibles de cada paso, con un plano esquemático, lista para imprimir o guardar en PDF. */
function planoSvg() {
  const capas = capasProyecto(), todos = [...E.anillo, ...(capas.poligonos[0] ? capas.poligonos[0].coords : [])];
  const cx = todos.reduce((a, p) => a + p[0], 0) / todos.length, zona = EN.zonaUTM(cx);
  const u = p => EN.utm(p[0], p[1], zona), U = todos.map(u);
  const x0 = Math.min(...U.map(q => q.x)), x1 = Math.max(...U.map(q => q.x)), y0 = Math.min(...U.map(q => q.y)), y1 = Math.max(...U.map(q => q.y));
  const W = 700, H = 460, m = 20, esc = Math.min((W - 2 * m) / (x1 - x0 || 1), (H - 2 * m - 20) / (y1 - y0 || 1));
  const P = p => { const q = u(p); return [(m + (q.x - x0) * esc).toFixed(1), (H - m - 20 - (q.y - y0) * esc).toFixed(1)]; };
  const ruta = (c, cerrar) => c.map((p, i) => `${i ? "L" : "M"}${P(p).join(" ")}`).join("") + (cerrar ? "Z" : "");
  let svg = `<path class="p-parcela" d="${ruta(E.anillo, true)}"/>`;
  for (const pg of capas.poligonos) svg += `<path class="p-pivot" d="${ruta(pg.coords, true)}"/>`;
  for (const l of capas.lineas) svg += `<path class="${l.capa === "principal" ? "p-principal" : `p-sector ps${(Number(l.capa.replace(/\D/g, "")) - 1) % 8}`}" d="${ruta(l.coords)}"/>`;
  const asp = capas.puntos.filter(p => p.capa === "aspersor");
  for (const a of asp.length > 3000 ? [] : asp) { const [x, y] = P([a.lon, a.lat]); svg += `<circle class="p-asp" cx="${x}" cy="${y}" r="1.6"/>`; }
  for (const v of capas.puntos.filter(p => p.capa === "ventosa")) { const [x, y] = P([v.lon, v.lat]); svg += `<circle class="p-ventosa" cx="${x}" cy="${y}" r="4"/>`; }
  if (E.toma) { const [x, y] = P(E.toma); svg += `<circle class="p-toma" cx="${x}" cy="${y}" r="6"/>`; }
  // barra de escala redonda
  const objetivo = (W - 2 * m) / 4 / esc, paso = [10, 20, 50, 100, 200, 500, 1000, 2000].find(v => v >= objetivo) || 5000;
  svg += `<path d="M${m} ${H - 12}h${(paso * esc).toFixed(1)}" stroke="#333" stroke-width="3"/><text x="${m}" y="${H - 16}">${paso} m</text><text x="${W - m}" y="${H - 8}" text-anchor="end">N ↑ · ETRS89 UTM ${zona}</text>`;
  return `<svg class="t-plano" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Plano esquemático de la parcela">${svg}</svg>`;
}
function memoria() {
  if (!E.anillo || !E.analisis) return;
  const mem = $("memoria"), st = E.analisis.stats, ha = G.area(E.anillo) / 1e4;
  const c = E.anillo.reduce((a, p) => [a[0] + p[0] / E.anillo.length, a[1] + p[1] / E.anillo.length], [0, 0]), uc = EN.utm(c[0], c[1]);
  const ut = E.toma ? EN.utm(E.toma[0], E.toma[1], uc.zona) : null;
  const esc = t => String(t).replace(/[&<>"]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[x]));
  let html = `<h1>Memoria de riego · ${esc($("nombre").value || "Parcela")}</h1>` +
    `<p class="nota">Generada el ${fechaCorta(BL.aFecha(Date.now()))} con el simulador de riego de Lonjas CyL. Documento orientativo: no sustituye un proyecto firmado por un técnico competente.</p>` +
    `<h2>1. Parcela</h2><div class="tiles">` +
    [["Superficie", `${fmt(ha, 2)} ha`], ["Referencia SIGPAC", E.sigpac && E.sigpac.ref ? esc(refTexto(E.sigpac.ref)) : "—"],
      ["Centro (UTM " + uc.zona + ")", `X ${fmt(uc.x, 0)} · Y ${fmt(uc.y, 0)}`], ["Toma (UTM " + uc.zona + ")", ut ? `X ${fmt(ut.x, 0)} · Y ${fmt(ut.y, 0)}` : "—"],
      ["Cotas", `${fmt(st.min, 1)}–${fmt(st.max, 1)} m`], ["Desnivel", `${fmt(st.desnivel, 1)} m`]].map(([a, b]) => `<div class="tile"><span>${a}</span><b>${b}</b></div>`).join("") +
    `</div>${planoSvg()}`;
  const pasos = [["suelo", "su-res"], ["diseno", "dz-res"], ["riego", "rg-res"], ["balance", "bl-res"], ["bombeo", "bm-res"], ["calidad", "ca-res"], ["economia", "ec-res"], ["evaluacion", "ev-res"], ["otros", "ot-res"]];
  let n = 2;
  const cuerpo = document.createElement("div");
  for (const [sec, res] of pasos) {
    const r = $(res);
    if (!r || r.hidden || $(sec).hidden) continue;
    const s = document.createElement("section"), h = document.createElement("h2");
    h.textContent = `${n++}. ${$(sec).querySelector("h2").textContent}`;
    const copia = r.cloneNode(true);
    copia.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
    copia.querySelectorAll("details").forEach(d => { d.open = true; });
    copia.querySelectorAll("button, input, select, .t-tip, [hidden]").forEach(el => el.remove());
    // los gráficos de lienzo pasan a imagen
    const lienzos = r.querySelectorAll("canvas"), copias = copia.querySelectorAll("canvas");
    copias.forEach((cv, i) => { try { const img = document.createElement("img"); img.src = lienzos[i].toDataURL("image/png"); img.alt = lienzos[i].getAttribute("aria-label") || "Gráfico"; cv.replaceWith(img); } catch { cv.remove(); } });
    s.append(h, copia); cuerpo.append(s);
  }
  const reg = leerCuaderno();
  if (reg.length) {
    const s = document.createElement("section");
    s.innerHTML = `<h2>${n++}. Cuaderno de riegos</h2>`;
    const t = $("cu-tabla").cloneNode(true); t.removeAttribute("id"); t.querySelectorAll("button").forEach(b => b.closest("td").remove());
    s.append(t); cuerpo.append(s);
  }
  mem.innerHTML = html;
  mem.append(cuerpo);
  const sup = document.createElement("section");
  sup.innerHTML = `<h2>${n++}. Supuestos, fuentes y validación</h2>${tablaSupuestos()}`;
  mem.append(sup);
  const fin = document.createElement("p"); fin.className = "nota";
  fin.textContent = "Fuentes: relieve MDT del IGN (PNOA), recintos SIGPAC (FEGA), tiempo de Open-Meteo/ERA5 o SiAR, suelo de SoilGrids (ISRIC) o del análisis; métodos FAO-56, FAO-29, FAO-33, FAO-45, Keller y Bliesner, Pizarro, ISO 11545 y los indicados en cada apartado.";
  mem.append(fin);
  window.print();
}

/* ───────── Economía (bloque 10) ───────── */

/** Cotizaciones de la propia web, una vez por sesión (mismo origen). */
let preciosLonja;
async function cargarPreciosLonja() {
  if (preciosLonja !== undefined) return preciosLonja;
  try { const r = await fetch("/data/precios.json", { cache: "no-store" }); preciosLonja = r.ok ? await r.json() : null; } catch { preciosLonja = null; }
  return preciosLonja;
}

async function calcularEconomia() {
  error(""); E.ultimaEconomia = null;
  try {
    const r = E.riego, m = r && r.metricas, bal = E.balance && E.balance.res.totales;
    // superficie regada: la del balance (en el pivot, el círculo dentro del recinto), si no la de la parcela
    const ha = E.balance ? E.balance.inst.superficie : r && r.tipo === "pivot" ? m.dentro : G.area(E.anillo) / 1e4;
    const interes = leerNumero("ec-interes", 0, 15, "Interés") / 100, precioAgua = leerNumero("ec-agua", 0, 2, "Agua"), cuotaHa = leerNumero("ec-cuota", 0, 2000, "Cuota");
    const precioHora = leerNumero("ec-hora", 0, 100, "Mano de obra"), precioKWh = leerNumero("ec-kwh", 0, 1, "Energía");
    const claveCultivo = claveCultivoActual(), cultivo = BL.CULTIVOS[claveCultivo];
    const tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    const eur = v => `${fmt(v, 0)} €`, filas = [], avisos = [];
    // precio de la cosecha: el escrito, la mediana de las lonjas de la web o uno orientativo
    let precio = leerOpcional("ec-precio", 1, 5000, "Precio"), origenPrecio = "escrito";
    if (precio == null) {
      const l = EC.precioDeLonjas(await cargarPreciosLonja(), claveCultivo);
      if (l) { precio = l.precio; origenPrecio = `mediana de ${l.n} lonja${l.n > 1 ? "s" : ""} de la web`; } else { precio = EC.PRECIO_COSECHA[claveCultivo]; origenPrecio = "orientativo"; }
    }
    const cosecha = leerOpcional("ec-cosecha", 0.5, 150, "Cosecha") ?? CA.EXTRACCION[claveCultivo].t;
    const netaMm = bal ? bal.riegoNeto : null;
    let coste = null, inv = null;
    if (r) {
      const tipoInv = r.tipo, goteo = r.tipo === "goteo";
      const bm = E.bombeo, diesel = !!(bm && bm.motor === "gasoleo"), kW = bm ? (diesel ? bm.Pn : bm.an.motor) : 0;
      inv = EC.inversion({ tipo: tipoInv, ha, red: m.red && m.red.principal ? m.red.costeTuberias : null, redMaterial: m.red && m.red.principal ? m.red.principal.clave : null, aspersores: m.n || 0,
        metrosLateral: goteo ? (m.longitud || m.goteros * r.cfg.sepGoteros) : 0, nEmisores: goteo ? m.goteros : 0, gotero: goteo ? r.cfg.gotero : null,
        Lpivot: r.tipo === "pivot" ? r.L : 0, Q: m.caudalTurno || m.caudal || m.caudalTotal, sectores: m.turnos || 1, kW, diesel, variador: bm && !diesel ? bm.variador : false, kWp: bm && !diesel ? bm.kWp : 0 });
      const volumen = bal ? bal.volumen : 0;
      // la fotovoltaica ahorra energía, no el término de potencia contratada
      // eléctrico: la fotovoltaica ahorra energía, no el término de potencia; gasóleo: combustible y mantenimiento
      const energia = bm ? (diesel ? bm.diesel.total : bm.electrico) : volumen * EC.kWhPorM3(r.cfg.presion || 3, 15) * precioKWh;
      const sist = r.tipo === "goteo" ? (r.cfg.gotero.cinta ? "cinta" : "goteo") : r.tipo;
      coste = EC.costeAnual({ partidas: inv.partidas, interes, energia, volumen, precioAgua, cuotaHa, ha, horasHa: EC.SISTEMAS[sist].horas, precioHora });
      E.ultimaEconomia = { porHa: coste.porHa, inversionHa: inv.porHa };
      filas.push(tile("Inversión", eur(inv.total), `${eur(inv.porHa)}/ha`), tile("Coste anual del riego", `${eur(coste.porHa)}/ha`, `${eur(coste.total)} en total`),
        tile("Coste del agua aplicada", coste.porM3 != null ? `${fmt(coste.porM3, 3)} €/m³` : "—", bal ? `${fmt(bal.volumen, 0)} m³ en la campaña` : "calcula el balance"),
        tile("Energía", `${eur(coste.energia / ha)}/ha`, bm ? (diesel ? "gasóleo y mantenimiento del motor" : bm.fv ? "con la fotovoltaica" : "del cálculo de bombeo") : "estimada (sin calcular el bombeo)"));
      const td = x => `<td>${x}</td>`;
      $("ec-partidas").innerHTML = `<table><thead><tr><th>Partida</th><th>Inversión</th><th>Vida (años)</th><th>Amortización/año</th><th>Mantenimiento/año</th></tr></thead><tbody>` +
        coste.filas.map(f => `<tr>${td(f.nombre)}${td(eur(f.eur))}${td(f.vida)}${td(eur(f.amortizacion))}${td(eur(f.mantenimiento))}</tr>`).join("") +
        `<tr>${td("<b>Energía</b>")}${td("")}${td("")}${td(eur(coste.energia))}${td("")}</tr><tr>${td("<b>Agua y cuota</b>")}${td("")}${td("")}${td(eur(coste.agua))}${td("")}</tr>` +
        `<tr>${td("<b>Mano de obra</b>")}${td("")}${td("")}${td(eur(coste.manoObra))}${td("")}</tr><tr>${td("<b>Total</b>")}${td(`<b>${eur(inv.total)}</b>`)}${td("")}${td(`<b>${eur(coste.total)}</b>`)}${td("")}</tr></tbody></table>`;
    } else $("ec-partidas").innerHTML = `<p class="nota">Simula el riego (paso 2) para ver la inversión por partidas.</p>`;
    // valor de la cosecha y margen sobre el coste del riego
    if (bal) {
      const merma = bal.mermaFases ?? bal.mermaRendimiento ?? 0, ingreso = cosecha * (1 - merma) * precio;
      filas.push(tile("Valor de la cosecha", `${eur(ingreso)}/ha`, `${fmt(cosecha * (1 - merma), 1)} t/ha a ${fmt(precio, 0)} €/t (${origenPrecio})`));
      if (coste) filas.push(tile("Margen sobre el riego", `${eur(ingreso - coste.porHa)}/ha`, "valor de la cosecha − coste del riego (sin otros gastos)"));
      if (bal.volumen > 0) filas.push(tile("Productividad del agua", `${fmt(cosecha * (1 - merma) * 1000 / (bal.volumen / ha), 2)} kg/m³`, `${fmt(ingreso / (bal.volumen / ha), 2)} €/m³`));
    }
    // comparador
    if (netaMm != null) {
      const cmp = EC.comparar({ ha, netaMm, hAsp: E.bombeo ? E.bombeo.hAsp : 15, precioKWh, interes, precioAgua, cuotaHa, precioHora, simulado: r ? { tipo: r.tipo === "goteo" ? (r.cfg.gotero.cinta ? "cinta" : "goteo") : r.tipo } : null });
      if (coste) { const s = cmp.find(x => x.simulado); if (s) { s.total = coste.total; s.porHa = coste.porHa; s.porM3 = coste.porM3; s.inversion = inv.total; s.nombre += " (simulado)"; } }
      const mejor = Math.min(...cmp.map(x => x.porHa)), td = x => `<td>${x}</td>`;
      $("ec-comparar").innerHTML = `<p class="nota">Misma necesidad neta (${fmt(netaMm, 0)} mm) con la eficiencia, presión, inversión y horas de trabajo típicas de cada sistema.</p>` +
        `<table><thead><tr><th>Sistema</th><th>Ea</th><th>Riego bruto (mm)</th><th>Inversión (€/ha)</th><th>Coste (€/ha·año)</th><th>€/m³</th></tr></thead><tbody>` +
        cmp.map(x => `<tr>${td(x.porHa === mejor ? `<b>${x.nombre}</b>` : x.nombre)}${td(`${fmt(x.ea * 100, 0)} %`)}${td(fmt(x.bruto, 0))}${td(fmt(x.inversion / ha, 0))}${td(fmt(x.porHa, 0))}${td(x.porM3 != null ? fmt(x.porM3, 3) : "—")}</tr>`).join("") + `</tbody></table>`;
    } else $("ec-comparar").innerHTML = `<p class="nota">Calcula el balance de la campaña (paso 3) para comparar sistemas con la misma necesidad de agua.</p>`;
    // concesión
    const volHa = leerOpcional("ec-vol", 0, 20000, "Volumen concedido"), qLs = leerOpcional("ec-caudal", 0, 5000, "Caudal concedido");
    if ((volHa || qLs) && (bal || r)) {
      const c = EC.concesion({ volumenHa: volHa, caudalLs: qLs, volumenCampañaHa: bal ? bal.volumen / ha : 0, caudalPuntaM3h: r ? (m.caudalTurno || m.caudal || m.caudalTotal) : 0 });
      if (c.usoVolumen != null && bal) filas.push(tile("Volumen de la concesión", `${fmt(c.usoVolumen * 100, 0)} %`, `${fmt(bal.volumen / ha, 0)} de ${fmt(volHa, 0)} m³/ha`));
      if (c.usoCaudal != null && r) filas.push(tile("Caudal de la concesión", `${fmt(c.usoCaudal * 100, 0)} %`, `${fmt(c.caudalLs, 1)} de ${fmt(qLs, 1)} l/s`));
      avisos.push(...c.avisos);
    }
    if (!r && !bal) throw new Error("Simula el riego (paso 2) o calcula el balance (paso 3) para tener algo que valorar.");
    $("ec-metricas").innerHTML = filas.join("");
    $("ec-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
    $("ec-nota").textContent = `Amortización con interés del ${fmt(interes * 100, 1)} % y la vida útil de cada partida; mantenimiento 0,5–3 % de la inversión al año. ` +
      `Precios unitarios orientativos (pivot ≈ ${fmt(EC.PRECIOS.pivotFijo, 0)} € + ${fmt(EC.PRECIOS.pivotM, 0)} €/m; aspersión ≈ ${fmt(EC.PRECIOS.aspersor, 0)} € por aspersor instalado): pide presupuesto para decidir. ${cultivo ? cultivo.nombre : ""}.`;
    $("ec-res").hidden = false;
  } catch (e) { $("ec-res").hidden = true; error(e.message); }
  pintarPlan();
}

/* ───────── Evaluación en campo y calibración (bloque 9) ───────── */

function calcularEvaluacion() {
  error("");
  $("ev-aplicar").hidden = true;
  try {
    const tipo = $("ev-tipo").value, r = E.riego, m = r && r.metricas;
    const tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    const sim = (t, v, f) => (r && r.tipo === t && Number.isFinite(v) ? f(v) : "sin simular este sistema");
    let filas = [], avisos = [], tabla = "", nota = "";
    if (tipo === "aspersion") {
      const e = EV.pluviometrosAspersion({ lecturas: EV.leerNumeros($("ev-a-lect").value), diametro: leerNumero("ev-a-diam", 50, 300, "Boca"), horas: leerNumero("ev-a-horas", 0.25, 24, "Duración"), enMm: $("ev-a-mm").checked });
      filas = [tile("CU medido", `${fmt(e.cu, 0)} %`, sim("aspersion", m && m.cu, v => `simulado ${fmt(v, 0)} %`)), tile("DU medido", `${fmt(e.du, 0)} %`, sim("aspersion", m && m.du, v => `simulado ${fmt(v, 0)} %`)),
        tile("Lámina media", `${fmt(e.media, 1)} mm`, `${e.mm.length} pluviómetros`), tile("Pluviometría", `${fmt(e.pluviometria, 1)} mm/h`, sim("aspersion", m && m.pluviometria, v => `simulada ${fmt(v, 1)} mm/h`))];
      avisos = e.avisos;
      nota = "CU de Christiansen y DU del cuarto más bajo (UNE-EN ISO 15886-3). Haz el ensayo entre 4 aspersores interiores, con poco viento, y anota la presión de esos aspersores.";
    } else if (tipo === "pivot") {
      const e = EV.pluviometrosPivot({ puntos: EV.leerPuntos($("ev-p-puntos").value), diametro: leerNumero("ev-p-diam", 50, 300, "Boca"), enMm: $("ev-p-mm").checked });
      filas = [tile("CU Heermann-Hein", `${fmt(e.cuHH, 0)} %`, sim("pivot", m && m.cu, v => `simulado ${fmt(v, 0)} %`)), tile("Lámina media ponderada", `${fmt(e.mediaPonderada, 1)} mm`, sim("pivot", m && m.dosisVuelta, v => `por vuelta simulada ${fmt(v, 1)} mm`)),
        tile("Tercio exterior", e.exterior != null ? `${fmt(e.exterior, 1)} mm` : "—"), tile("CU sin ponderar", `${fmt(e.cuSimple, 0)} %`)];
      avisos = e.avisos;
      nota = "ISO 11545: cada pluviómetro pesa según su distancia al centro, porque representa un anillo de superficie proporcional a ella. Compara la lámina con la del temporizador al que iba el pivot.";
    } else if (tipo === "goteo") {
      const g = r && r.tipo === "goteo" ? r.cfg.gotero : null;
      const pres = EV.leerNumeros($("ev-g-pres").value);
      const e = EV.ensayoGoteo({ volumenes: EV.leerNumeros($("ev-g-vol").value), minutos: leerNumero("ev-g-min", 0.5, 60, "Tiempo"), presiones: pres.length ? pres : null,
        qn: g ? g.qn : null, hmin: g ? g.hmin / RG.BAR : null, pc: g ? g.pc : false });
      filas = [tile("UE de campo", `${fmt(e.ue, 0)} %`, `${e.clasificacion}${r && r.tipo === "goteo" ? ` · simulada ${fmt(m.ue, 0)} %` : ""}`), tile("Caudal medio", `${fmt(e.qmedio, 2)} l/h`, g ? `nominal ${fmt(g.qn, 2)} l/h` : "sin gotero simulado"),
        tile("Cuarto más bajo", `${fmt(e.q25, 2)} l/h`), tile("Diagnóstico", { bien: "Correcto", presion: "Falta presión", obturacion: "Obturación" }[e.diagnostico])];
      avisos = e.avisos;
      nota = "Método de Merriam y Keller: 4 laterales de la subunidad (el primero, a 1/3, a 2/3 y el último) y en cada uno 4 goteros (al principio, a 1/3, a 2/3 y al final), recogiendo el agua el mismo tiempo.";
    } else if (tipo === "caudal") {
      const qd = m ? (m.caudalTurno || m.caudalTotal || m.caudal) : null;
      const sup = supTurno();
      const e = EV.caudalimetro({ inicial: leerNumero("ev-c-ini", 0, 1e9, "Contador al empezar"), final: leerNumero("ev-c-fin", 0, 1e9, "Contador al acabar"), horas: leerNumero("ev-c-horas", 0.1, 500, "Horas"), superficie: sup, qDiseño: qd });
      filas = [tile("Caudal real", `${fmt(e.Q, 1)} m³/h`, qd ? `simulado ${fmt(qd, 1)} m³/h` : "sin riego simulado"), tile("Volumen", `${fmt(e.volumen, 1)} m³`),
        tile("Pluviometría real", e.pluviometria != null ? `${fmt(e.pluviometria, 2)} mm/h` : "—", sup ? `en ${fmt(sup, 2)} ha por turno` : ""), tile("Diferencia", e.diferencia != null ? `${e.diferencia > 0 ? "+" : ""}${fmt(e.diferencia * 100, 0)} %` : "—")];
      avisos = e.avisos;
      nota = "Lee el contador con la instalación estable (al menos 15 minutos después de arrancar) y regando un solo sector.";
    } else if (tipo === "presion") {
      if (!r) throw new Error("Simula antes el riego (paso 2) para comparar las presiones.");
      const pts = [];
      const opc = (id, nombre, simulado) => { const v = $(id).value.trim(); if (v !== "" && Number.isFinite(simulado)) pts.push({ nombre, medido: leerNumero(id, 0, 20, nombre), simulado }); };
      opc("ev-m-toma", "Toma", r.cfg.presion);
      opc("ev-m-lejos", "Emisor más alejado", m.presionMin); opc("ev-m-cerca", "Emisor más cercano", m.presionMax);
      if (!pts.length) throw new Error("Escribe al menos una presión medida.");
      const e = EV.manometros(pts), td = x => `<td>${x}</td>`;
      filas = [tile("Desfase medio", `${e.desfase > 0 ? "+" : ""}${fmt(e.desfase, 2)} bar`), tile("Dispersión", `${fmt(e.dispersion, 2)} bar`)];
      tabla = `<table><thead><tr><th>Punto</th><th>Medido</th><th>Simulado</th><th>Diferencia</th></tr></thead><tbody>` +
        e.puntos.map(p => `<tr>${td(p.nombre)}${td(fmt(p.medido, 2))}${td(fmt(p.simulado, 2))}${td(`${p.dif > 0 ? "+" : ""}${fmt(p.dif, 2)}`)}</tr>`).join("") + `</tbody></table>`;
      avisos = e.avisos;
      nota = "Usa un manómetro de glicerina con toma de aguja (para emisores) y mide con el sector estable.";
    } else {
      if (!E.balance) throw new Error("Calcula antes el balance de la campaña (paso 3) con el año en que tomaste las lecturas.");
      const lect = EV.leerLecturas($("ev-s-lect").value), base = E.balance.cfg;
      const cal = EV.calibrarConSondas(f => BL.simularBalance({ ...base, factorKc: f }), lect, base.suelo.cc);
      const td = x => `<td>${x}</td>`;
      filas = [tile("Factor de Kc", `×${fmt(cal.factor, 2)}`, cal.factor === 1 ? "el balance ya cuadra" : cal.factor > 1 ? "el cultivo gasta más de lo previsto" : "el cultivo gasta menos de lo previsto"),
        tile("Error antes", `${fmt(cal.antes.rmse, 0)} mm`, `sesgo ${fmt(cal.antes.sesgo, 0)} mm`), tile("Error después", `${fmt(cal.despues.rmse, 0)} mm`), tile("Lecturas usadas", fmt(cal.antes.pares.length, 0), `de ${lect.length}`)];
      tabla = `<table><thead><tr><th>Fecha</th><th>Agotamiento medido (mm)</th><th>Simulado (mm)</th><th>Ajustado (mm)</th></tr></thead><tbody>` +
        cal.antes.pares.map((p, i) => `<tr>${td(fechaCorta(p.fecha))}${td(fmt(p.medido, 0))}${td(fmt(p.simulado, 0))}${td(fmt(cal.despues.pares[i].simulado, 0))}</tr>`).join("") + `</tbody></table>`;
      if (cal.factor <= 0.6 || cal.factor >= 1.4) avisos.push("El factor ha llegado al límite: más que el Kc, revisa la profundidad de la sonda, la capacidad de campo del suelo o si el riego real coincide con el simulado.");
      if (cal.antes.pares.length < 3) avisos.push("Con menos de 3 lecturas el ajuste es poco fiable.");
      $("ev-aplicar").hidden = cal.factor === (E.factorKc || 1);
      E.calibracion = cal;
      nota = `Agotamiento = (capacidad de campo ${fmt(base.suelo.cc * 100, 0)} % − humedad medida) × profundidad de raíces ese día. La sonda debe estar en la zona de raíces y bien instalada; el balance supone el riego de la estrategia elegida.`;
    }
    $("ev-metricas").innerHTML = filas.join("");
    $("ev-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
    $("ev-tabla").innerHTML = tabla;
    $("ev-nota").textContent = nota;
    $("ev-res").hidden = false;
  } catch (e) { $("ev-res").hidden = true; error(e.message); }
}

/* ───────── Calidad del agua, filtrado y fertirrigación (bloque 8) ───────── */

/** Número opcional de un campo: null si está vacío. */
function leerOpcional(id, min, max, nombre) { return $(id).value.trim() === "" ? null : leerNumero(id, min, max, nombre); }

function calcularCalidad() {
  error("");
  try {
    const a = { cea: leerNumero("ca-cea", 0.05, 15, "CEa"), ph: leerOpcional("ca-ph", 4, 10, "pH"), na: leerOpcional("ca-na", 0, 100, "Sodio"),
      ca: leerOpcional("ca-ca", 0, 100, "Calcio"), mg: leerOpcional("ca-mg", 0, 100, "Magnesio"), cl: leerOpcional("ca-cl", 0, 100, "Cloruro"),
      hco3: leerOpcional("ca-hco3", 0, 30, "Bicarbonato"), b: leerOpcional("ca-b", 0, 20, "Boro"), no3n: leerOpcional("ca-no3", 0, 200, "N nítrico"),
      ss: leerOpcional("ca-ss", 0, 2000, "Sólidos"), fe: leerOpcional("ca-fe", 0, 50, "Hierro"), mn: leerOpcional("ca-mn", 0, 50, "Manganeso") };
    const riego = E.riego ? E.riego.tipo : $("rg-tipo").value, goteo = riego === "goteo";
    const claveCultivo = claveCultivoActual();
    const an = CA.analizarAgua(a, { cultivo: claveCultivo, riego });
    // lavado: lo que ya percola según el balance de la campaña, si está calculado
    const t = E.balance && E.balance.res.totales;
    const flNatural = t ? Math.min(0.5, Math.max(0.02, (t.dp + 0.5 * t.perdidasRiego) / Math.max(1, t.riegoBruto + t.efectiva))) : 0.1;
    const sal = CA.salinidad(a.cea, claveCultivo, { riego, flNatural });
    const caudal = E.riego ? (E.riego.metricas.caudalTurno || E.riego.metricas.caudalTotal || E.riego.metricas.caudal) : null;
    const fil = CA.filtrado({ Q: caudal || 50, origen: $("ca-origen").value, algas: $("ca-algas").checked, arena: $("ca-arena").checked, goteo,
      paso: goteo && E.riego && E.riego.cfg.gotero.micro ? CA.PASO_EMISOR.micro : goteo && E.riego && /cinta|T-Tape/i.test(E.riego.cfg.gotero.nombre) ? CA.PASO_EMISOR.cinta : undefined });
    const tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    const filas = [tile("Peor riesgo", ["Sin problemas", "Ligero a moderado", "Severo"][an.peor], `${an.riesgos.length} parámetros evaluados`),
      tile("RAS", an.ras != null ? fmt(an.ras, 1) : "—", "relación de adsorción de sodio")];
    const avisos = [];
    if (sal) {
      filas.push(tile("Salinidad del suelo esperada", `${fmt(sal.ceeNatural, 1)} dS/m`, `CEe con lavado natural ${fmt(flNatural * 100, 0)} % · rendimiento ${fmt(sal.rendimientoNatural, 0)} %`));
      filas.push(tile("Fracción de lavado necesaria", Number.isFinite(sal.fl) ? `${fmt(sal.fl * 100, 0)} %` : "imposible", `umbral del cultivo ${fmt(sal.tolerancia.a, 1)} dS/m${sal.tolerancia.aproximado ? " (aprox.)" : ""}`));
      if (!Number.isFinite(sal.fl)) avisos.push("Con esta agua ni lavando se mantiene el cultivo sin pérdidas: busca otra agua, mézclala o cambia a un cultivo más tolerante.");
      else if (sal.fl > flNatural + 0.02) {
        // agua que hay que infiltrar = ETa/(1 − FL): el extra es la diferencia entre la FL necesaria y la que ya hay
        const extra = t ? t.eta * (1 / (1 - sal.fl) - 1 / (1 - flNatural)) : null;
        avisos.push(`Hace falta lavar más de lo que ya percola (${fmt(flNatural * 100, 0)} % → ${fmt(sal.fl * 100, 0)} %)${extra != null ? `: ≈ +${fmt(extra, 0)} mm de agua en la campaña` : ""}, mejor en riegos de lavado fuera de la punta o con la lluvia de invierno.`);
      }
    }
    filas.push(tile("Filtrado", fil.equipos.map(e => e.tipo).join(" + "), fil.equipos.map(e => e.detalle).join(" · ")));
    if (a.hco3 != null && goteo) {
      const ac = CA.acidoPara(a.hco3, $("ca-acido").value);
      filas.push(tile("Ácido para pH ≈ 6,5", `${fmt(ac.litrosPor1000m3, 0)} l por 1000 m³`, `${CA.ACIDOS[$("ca-acido").value].nombre}; neutraliza ${fmt(ac.meqL, 1)} meq/l`));
    }
    // fertirrigación por fases con el agua del balance
    const cultivo = BL.CULTIVOS[claveCultivo], cosecha = leerOpcional("ca-cosecha", 0.5, 150, "Cosecha");
    const ufDef = CA.ufPorCosecha(claveCultivo, cosecha ?? undefined);
    const uf = { n: leerOpcional("ca-n", 0, 600, "N") ?? ufDef.n, p: leerOpcional("ca-p", 0, 400, "P₂O₅") ?? ufDef.p, k: leerOpcional("ca-k", 0, 600, "K₂O") ?? ufDef.k };
    let planHtml = `<p class="nota">Calcula antes el balance de la campaña (paso 3): el abono se reparte con el agua de cada fase.</p>`;
    if (E.balance) {
      const dias = E.balance.res.dias, agua = [0, 0, 0, 0], etc = [0, 0, 0, 0];
      for (const d of dias) if (d.fase >= 0) { agua[d.fase] += d.riegoBruto * 10; etc[d.fase] += d.etc; }
      const aportes = { n: a.no3n ? a.no3n * agua.reduce((x, y) => x + y, 0) / 1000 : 0 };
      const plan = CA.planFertirriego({ uf, aguaFases: agua, etcFases: etc, aportes });
      const td = x => `<td>${x}</td>`, nombres = ["Inicial", "Desarrollo", "Media", "Final"], abonos = Object.keys(plan.kilos);
      planHtml = `<p class="nota">UF: ${fmt(uf.n, 0)} N · ${fmt(uf.p, 0)} P₂O₅ · ${fmt(uf.k, 0)} K₂O kg/ha${ufDef && leerOpcional("ca-n", 0, 600, "N") == null ? ` (orientativo para ${fmt(ufDef.cosecha, 1)} t/ha: N de extracción, P y K de mantenimiento; ajústalo con el análisis de suelo)` : ""}` +
        `${aportes.n > 0.5 ? `; el agua ya aporta ${fmt(aportes.n, 0)} kg de N` : ""}. Abonos: ${abonos.map(k => `${CA.ABONOS[k].nombre} ${fmt(plan.kilos[k], 0)} kg/ha`).join(", ")}.</p>` +
        `<table><thead><tr><th>Fase</th><th>Agua (m³/ha)</th>${abonos.map(k => `<th>${CA.ABONOS[k].nombre.split(" ")[0]} (kg/ha)</th>`).join("")}<th>N-P-K (kg/ha)</th><th>g/l</th></tr></thead><tbody>` +
        plan.fases.map((f, i) => `<tr>${td(nombres[i])}${td(fmt(f.agua, 0))}${abonos.map(k => td(fmt(f.kg[k], 0))).join("")}${td(`${fmt(f.n, 0)}-${fmt(f.p, 0)}-${fmt(f.k, 0)}`)}${td(Number.isFinite(f.gL) ? fmt(f.gL, 2) : "—")}</tr>`).join("") + `</tbody></table>`;
      avisos.push(...plan.avisos);
      if (cultivo && claveCultivo === "alfalfa" && uf.n > 0) avisos.push("La alfalfa fija su nitrógeno: solo pide N en la implantación.");
    }
    avisos.push(...fil.avisos);
    $("ca-metricas").innerHTML = filas.join("");
    const tdR = x => `<td>${x}</td>`, colores = ["t-g0", "t-g1", "t-g2"];
    $("ca-riesgos").innerHTML = `<table><thead><tr><th>Parámetro</th><th>Grado</th><th>Valor</th></tr></thead><tbody>` +
      an.riesgos.map(r => `<tr>${tdR(r.tema)}<td class="${colores[r.nivel]}">${r.grado}</td>${tdR(r.txt.replace(/(\d)\.(\d)/g, "$1,$2"))}</tr>`).join("") + `</tbody></table>`;
    $("ca-plan").innerHTML = planHtml;
    $("ca-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
    $("ca-nota").textContent = `Criterios: Ayers y Westcot (FAO-29, 1985) y Maas-Hoffman para la salinidad; Nakayama y Bucks (1986) para la obturación; malla que retiene 1/7 del paso del emisor. ` +
      `Fracción de lavado con el reparto de extracción 40-30-20-10 %. Riego ${riego === "goteo" ? "localizado" : riego}${caudal ? `, ${fmt(caudal, 0)} m³/h para el filtrado` : " (sin simular: filtrado para 50 m³/h)"}.`;
    $("ca-res").hidden = false;
  } catch (e) { $("ca-res").hidden = true; error(e.message); }
}

/* ───────── Otros sistemas (bloque 7) ───────── */

function calcularOtros() {
  error("");
  try {
    const sis = $("ot-sistema").value, suelo = sueloRiego(), tile = (t, v, nota = "") => `<div class="tile"><span>${t}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    let filas = [], avisos = [], nota = "";
    const ha = E.anillo ? G.area(E.anillo) / 1e4 : null;
    if (sis === "canon") {
      const o = { Q: leerNumero("ot-c-q", 5, 300, "Caudal"), radio: leerNumero("ot-c-radio", 10, 80, "Alcance"), sep: leerNumero("ot-c-sep", 10, 150, "Separación"),
        vel: leerNumero("ot-c-vel", 5, 200, "Avance"), viento: leerNumero("ot-c-viento", 0, 12, "Viento"), infil: suelo.infil };
      const r = OT.canon(o);
      filas = [tile("Uniformidad CU", `${fmt(r.cu, 0)} %`, `DU ${fmt(r.du, 0)} %`), tile("Dosis por pasada", `${fmt(r.dosis, 1)} mm`, "bruta"),
        tile("Pluviometría media", `${fmt(r.pluvMedia, 0)} mm/h`, `suelo ≈ ${fmt(suelo.infil, 0)} mm/h`), tile("Separación recomendada", `≤ ${fmt(r.recomendada, 0)} m`, `con ${fmt(o.viento, 1)} m/s`),
        tile("Tiempo por hectárea", fmtH(r.horasPorHa), ha ? `parcela: ${fmtH(r.horasPorHa * ha)}` : "")];
      avisos = r.avisos;
      nota = "Patrón elíptico de cañón de gran caudal, superpuesto con los pasillos vecinos; el viento acorta el alcance de forma orientativa (NRCS NEH 623 cap. 11). Los cañones gastan mucha presión (5–7 bar en el cañón) y energía.";
    } else if (sis === "avance") {
      const o = { largoLateral: leerNumero("ot-a-lat", 50, 1000, "Largo del lateral"), largoCampo: leerNumero("ot-a-campo", 50, 3000, "Largo del campo"),
        Q: leerNumero("ot-a-q", 10, 800, "Caudal"), vel: leerNumero("ot-a-vel", 0.1, 5, "Velocidad"), radio: leerNumero("ot-a-radio", 1, 20, "Radio del emisor") };
      const r = OT.lateralAvance(o);
      filas = [tile("Dosis por pasada", `${fmt(r.dosis, 1)} mm`), tile("Pluviometría pico", `${fmt(r.pluvPico, 0)} mm/h`, `suelo ≈ ${fmt(suelo.infil, 0)} mm/h`),
        tile("Pasada", fmtH(r.horasPasada), `${fmt(r.ha, 1)} ha`), tile("Caudal específico", `${fmt(r.caudalEsp, 2)} l/s·ha`)];
      if (r.pluvPico > suelo.infil * 3) avisos.push(`La pluviometría pico (${fmt(r.pluvPico, 0)} mm/h) triplica la infiltración: con dosis grandes por pasada escurrirá; sube la velocidad o usa emisores de más alcance.`);
      nota = "En el lateral de avance todos los emisores son iguales (no crece hacia el extremo como en el pivot): la pluviometría es la misma en todo el ancho.";
    } else if (sis === "esquina") {
      const L = leerNumero("ot-e-l", 50, 800, "Largo del pivot"), f = leerNumero("ot-e-f", 50, 100, "Esquinas cubiertas") / 100;
      const r = OT.pivotEsquina(L, f);
      filas = [tile("Cuadrado de lado 2L", `${fmt(r.cuadrado, 1)} ha`), tile("Sin brazo de esquina", `${fmt(r.circulo, 1)} ha`, `${fmt(r.pctSin, 1)} %`),
        tile("Con brazo de esquina", `${fmt(r.conEsquina, 1)} ha`, `${fmt(r.pctCon, 1)} % · +${fmt(r.ganancia, 1)} ha`), tile("Caudal con el brazo extendido", `×${fmt(r.factorCaudalMax, 2)}`, "frente al pivot solo")];
      nota = "El brazo de esquina se abre en las esquinas y el caudal sube con el cuadrado del radio regado: la bomba y la tubería deben poder darlo, o se riega con menos dosis allí.";
    } else {
      const tablar = sis === "tablar";
      // Green-Ampt: la del suelo de la parcela o, con un suelo tipo, la de su textura típica (Saxton-Rawls)
      const ga = suelo.ga || SU.perfil([{ desde: 0, hasta: 100, ...SU.TEXTURAS_TIPO[$("rg-suelo").value] }], { profundidad: 1 }).ga;
      const k = OT.kostiakovDeGreenAmpt(ga.ks, ga.psiDt);
      const o = { L: leerNumero("ot-s-l", 20, 800, "Longitud"), S: leerNumero("ot-s-pend", 0, 3, "Pendiente") / 100, Q0: leerNumero("ot-s-q", 0.1, 200, "Caudal"),
        sep: leerNumero("ot-s-sep", 0.3, 50, "Separación"), tco: leerNumero("ot-s-tco", 5, 2000, "Corte"), zReq: leerNumero("ot-s-req", 5, 200, "Dosis"),
        cerrado: $("ot-s-cerrado").checked, n: tablar ? 0.15 : 0.04, kost: k, b: tablar ? leerNumero("ot-s-sep", 0.3, 50, "Anchura") : 0.1, talud: tablar ? 0 : 1 };
      const r = OT.surcos(o);
      if (!r.llega) throw new Error("El agua no llega al final: aumenta el caudal o acorta la longitud.");
      filas = [tile("Llega al final", fmtH(r.tL / 60), `${fmt(r.tL, 0)} min`), tile("Uniformidad DU", `${fmt(r.du, 0)} %`, `mínimo ${fmt(r.minimo, 0)} mm`),
        tile("Eficiencia de aplicación", `${fmt(r.ea, 0)} %`, `aplicado ${fmt(r.aplicado, 0)} mm`), tile("Percolación profunda", `${fmt(r.percolacion, 0)} mm`),
        tile("Escorrentía al final", `${fmt(r.escorrentia, 0)} mm`, o.cerrado ? "cerrado" : "desagüe"), tile("Corte recomendado", `${fmt(r.tcoRecomendado, 0)} min`, "para que el final reciba la dosis")];
      if (!r.adecuado) avisos.push(`El final del ${tablar ? "tablar" : "surco"} recibe ${fmt(r.minimo, 0)} mm, menos de los ${fmt(o.zReq, 0)} pedidos: alarga el corte (≈ ${fmt(r.tcoRecomendado, 0)} min) o sube el caudal.`);
      if (r.tL > o.tco) avisos.push("Se corta el agua antes de que llegue al final.");
      if (r.tL > o.tco / 4 && r.adecuado) avisos.push("El avance tarda más de ¼ del riego (regla de Criddle): poca uniformidad; sube el caudal si el surco no erosiona.");
      if (!tablar && o.S > 0.005 && o.Q0 > 0.63 / (o.S * 100)) avisos.push(`Caudal por encima del máximo no erosivo (≈ ${fmt(0.63 / (o.S * 100), 2)} l/s con ${fmt(o.S * 100, 2)} % de pendiente).`);
      nota = `Balance de volumen (Walker y Skogerboe, FAO 45) con infiltración Kostiakov-Lewis ajustada al suelo (k ${fmt(k.k * 1000, 1)} mm/min^a, a ${fmt(k.a, 2)}, f0 ${fmt(k.f0 * 60000, 1)} mm/h). Recesión vertical: orientativo, contrasta con un ensayo de avance en campo.`;
    }
    $("ot-metricas").innerHTML = filas.join("");
    $("ot-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
    $("ot-nota").textContent = nota;
    $("ot-res").hidden = false;
  } catch (e) { $("ot-res").hidden = true; error(e.message); }
}

/* ───────── Bombeo y energía (bloque 6) ───────── */

/** Sectores para el bombeo: los de la red (aspersión y goteo) o el pivot entero. */
function sectoresBombeo() {
  const r = E.riego, m = r.metricas;
  if (r.tipo === "pivot") return [{ Q: m.caudal, presionToma: m.presionNecesaria * RG.BAR, energiaReq: m.caudal * m.presionNecesaria * RG.BAR }];
  return m.red.sectores.map(x => ({ Q: x.Q, presionToma: x.presionToma, energiaReq: x.energiaReq }));
}

async function calcularBombeo() {
  if (!E.riego) return;
  if (!E.balance) { error("Calcula primero el balance de la campaña: de ahí salen los metros cúbicos de cada día."); return; }
  const hAsp = leerNumeroSeguro("bm-hasp", 0, 300, "Altura de aspiración"), eta = leerNumeroSeguro("bm-eta", 40, 90, "Rendimiento de la bomba");
  const precio = leerNumeroSeguro("bm-precio", 0, 1, "Energía de mercado"), kWp = leerNumeroSeguro("bm-kwp", 0, 5000, "Fotovoltaica");
  if ([hAsp, eta, precio, kWp].includes(null)) return;
  error("");
  const sect = sectoresBombeo(), variador = $("bm-variador").checked, horario = $("bm-horario").value, motor = $("bm-motor").value;
  const mant = leerNumeroSeguro("bm-mant", 0, 0.2, "Mantenimiento del motor de gasóleo");
  if (mant == null) return;
  let precioL = $("bm-gasoleo").value.trim() === "" ? null : leerNumeroSeguro("bm-gasoleo", 0.3, 3, "Gasóleo B"), origenGasoleo = "escrito";
  if (precioL == null) {
    if ($("bm-gasoleo").value.trim() !== "") return;
    const g = await cargarGasoleo();
    if (g) { precioL = g.precio; origenGasoleo = g.origen; } else { precioL = 1.3; origenGasoleo = "orientativo (sin datos de la web)"; }
  }
  const an = BM.analizarBombeo(sect, hAsp, { variador, etaMax: eta / 100 });
  // gasóleo: el motor mueve la bomba directamente (sin motor eléctrico ni variador; el acelerador hace de variador)
  const anD = BM.analizarBombeo(sect, hAsp, { variador, etaMax: eta / 100, etaMotor: 1, etaVariador: 1 });
  const sup = E.balance.inst.superficie, vol = {};
  for (const d of E.balance.res.dias) if (d.riegoBruto > 0) vol[d.fecha] = d.riegoBruto * 10 * sup;          // mm·ha·10 = m³
  const Qmedio = sect.reduce((a, x) => a + x.Q * x.Q, 0) / sect.reduce((a, x) => a + x.Q, 0);
  const hMax = Number($("bl-horas").value) || 24;
  const coste = BM.costeCampaña(vol, { Q: Qmedio, kWhm3: an.kWhm3, P: an.Pmax, horario, precioMercado: precio, hMax });
  const otro = BM.costeCampaña(vol, { Q: Qmedio, kWhm3: an.kWhm3, P: an.Pmax, horario: horario === "barato" ? "continuo" : "barato", precioMercado: precio, hMax });
  let fv = null, pv = null;
  if (kWp > 0) {
    cargando("Pidiendo la producción fotovoltaica a PVGIS…");
    try { const [lon, lat] = centroAnillo(E.anillo); pv = await E.proveedor.pvgis(lon, lat); fv = BM.fotovoltaica(vol, an.kWhm3, pv.Ed, kWp); } catch (e) {
      if (e instanceof ErrorClave) { volverAlAcceso(); return; }
      error("No se pudo consultar PVGIS: " + e.message);
    } finally { cargando(""); }
  }
  const Pn = BM.motorDiesel(anD.Pmax);
  const diesel = BM.costeGasoleo(vol, { Q: Qmedio, kWhm3: anD.kWhm3, Pn, precioL, mantenimiento: mant, hMax });
  const electrico = fv ? coste.total - coste.energia.reduce((a, x) => a + x, 0) * fv.fraccion : coste.total;
  E.bombeo = { an, coste, otro, fv, pv, kWp, vol, sup, horario, variador, hAsp, precio, motor, anD, Pn, diesel, precioL, origenGasoleo, electrico };
  E.ultimaEconomia = null;
  pintarBombeo(); pintarPlan();
}

/** Precio del gasóleo B de la propia web: mediana de la provincia de la parcela (o media de CyL / España); el JSON se lee una vez por sesión. */
let datosGasoleo;
async function cargarGasoleo() {
  if (datosGasoleo === undefined) {
    try { const r = await fetch("/data/gasoleo.json", { cache: "no-store" }); datosGasoleo = r.ok ? await r.json() : null; } catch { datosGasoleo = null; }
  }
  const d = datosGasoleo;
  if (!d) return null;
  const cuando = fechaCorta(String(d.fecha).slice(0, 10));
  // la provincia de la parcela: por su referencia SIGPAC o, si se dibujó a mano, la de las gasolineras más cercanas
  const provs = (d.provincias || []).filter(p => p.mediana > 0 || p.media > 0);
  let prov = E.sigpac && E.sigpac.ref ? provs.find(p => Number(p.id) === Number(E.sigpac.ref.provincia)) : null;
  if (!prov && E.anillo && provs.length) {
    const c = E.anillo.reduce((a, q) => [a[0] + q[0] / E.anillo.length, a[1] + q[1] / E.anillo.length], [0, 0]);
    let mejor = Infinity;
    for (const p of provs) {
      const g = (p.baratas || []).filter(b => Number.isFinite(b.lat) && Number.isFinite(b.lon));
      if (!g.length) continue;
      const dist = Math.min(...g.map(b => (b.lat - c[1]) ** 2 + ((b.lon - c[0]) * Math.cos(c[1] * Math.PI / 180)) ** 2));
      if (dist < mejor) { mejor = dist; prov = p; }
    }
    if (mejor > 0.5 ** 2) prov = null;                                         // a más de ~55 km de cualquier gasolinera conocida
  }
  if (prov) return { precio: prov.mediana || prov.media, origen: `mediana de ${prov.nombre} en gasolineras, ${cuando}` };
  const m = d.cyl && d.cyl.media > 0 ? d.cyl.media : d.espana && d.espana.media;
  return m > 0 ? { precio: m, origen: `media de ${d.cyl && d.cyl.media > 0 ? "Castilla y León" : "España"} en gasolineras, ${cuando}` } : null;
}

function pintarBombeo() {
  const { an, coste, otro, fv, pv, kWp, vol, sup, horario, variador, hAsp, precio, motor, anD, Pn, diesel, precioL, origenGasoleo, electrico } = E.bombeo;
  const tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const V = Object.values(vol).reduce((a, x) => a + x, 0), eur = x => `${fmt(x, 0)} €`;
  $("bm-fuente").textContent = `Campaña del balance: ${fmt(V, 0)} m³ en ${fmt(sup, 2)} ha. Tarifa: ${BM.TARIFA_61TD_2026.fuente}; energía de mercado ${fmt(precio, 3)} €/kWh; sin impuestos. ` +
    `Gasóleo: ${fmt(precioL, 3)} €/l (${origenGasoleo}); consumo con la recta de Willans (230 g/kWh a plena carga).` +
    (pv ? ` Fotovoltaica: ${pv.fuente}, inclinación ${fmt(pv.inclinacion, 0)}°, ${fmt(pv.anual, 0)} kWh/kWp al año.` : "");
  const filas = [
    tile("Bomba", `${fmt(an.bomba.Qd, 0)} m³/h · ${fmt(an.bomba.Hd, 0)} m`, `motor ${fmt(an.motor, 1)} kW${variador ? " con variador" : ""}`),
    tile("Energía por m³", `${fmt(an.kWhm3, 3)} kWh/m³`, `media de los sectores, ${fmt(an.bomba.Hd, 0)} m de altura máxima`),
    tile("Eficiencia del bombeo (EEB)", `${fmt(an.EEB * 100, 0)} % · ${an.letraEEB}`, "IDAE: A > 65 %, E < 45 %"),
    tile("Eficiencia general (EEG)", `${fmt(an.EEG * 100, 0)} % · ${an.letraEEG}`, `suministro (ESE) ${fmt(an.ESE * 100, 0)} %`),
    tile("Energía de la campaña", `${fmt(coste.kWhTotal, 0)} kWh`, `${fmt(coste.kWhTotal / sup, 0)} kWh/ha`),
    tile("Coste eléctrico", eur(coste.total), `${fmt(coste.total / Math.max(V, 1), 3)} €/m³ · ${eur(coste.total / sup)}/ha`),
    tile(horario === "barato" ? "Ahorro por horario" : "Si regaras en horas baratas", eur(Math.abs(otro.total - coste.total)), horario === "barato" ? "frente a regar a cualquier hora" : `costaría ${eur(otro.total)}`),
  ];
  if (fv) filas.push(tile("Fotovoltaica", `${fmt(fv.fraccion * 100, 0)} % del bombeo`, `${fmt(kWp, 0)} kWp; para cubrir el mes punta: ${fmt(fv.kWpNecesarios, 0)} kWp`));
  // gasóleo y comparación
  const filasD = [
    tile("Motor de gasóleo", `${fmt(Pn, 1)} kW`, `continuo al 85 %; trabaja al ${fmt(diesel.carga * 100, 0)} % de carga`),
    tile("Gasóleo de la campaña", `${fmt(diesel.litros, 0)} l`, `${fmt(diesel.lPorHora, 1)} l/h · ${fmt(diesel.lPorKWh, 3)} l/kWh en el eje`),
    tile("Coste con gasóleo", eur(diesel.total), `${fmt(precioL, 3)} €/l (${origenGasoleo}); mantenimiento ${eur(diesel.mantenimiento)}`),
    tile("CO₂ del gasóleo", `${fmt(diesel.co2 / 1000, 1)} t`, `${fmt(diesel.co2 / Math.max(V, 1) * 1000, 0)} g/m³`),
  ];
  const mejor = diesel.total < electrico ? "gasóleo" : "eléctrico", dif = Math.abs(diesel.total - electrico);
  const comparar = tile("Gasóleo frente a eléctrico", `${mejor === "gasóleo" ? "Gasóleo" : "Eléctrico"} −${eur(dif)}`, `eléctrico ${eur(electrico)}${fv ? " con FV" : ""} · gasóleo ${eur(diesel.total)} al año (solo energía y mantenimiento)`);
  $("bm-metricas").innerHTML = (motor === "gasoleo" ? [filas[0].replace(`motor ${fmt(an.motor, 1)} kW${variador ? " con variador" : ""}`, `motor de gasóleo ${fmt(Pn, 1)} kW`), ...filasD, tile("Rendimiento en el eje", `${fmt(anD.EEB * 100, 0)} %`, "bomba sola, sin motor"), comparar] : [...filas, comparar]).join("");
  const avisos = [];
  if (an.EEB < 0.6) avisos.push(`El bombeo rinde poco (${fmt(an.EEB * 100, 0)} %): revisa la bomba elegida, su punto de trabajo y el motor.`);
  if (!variador && an.puntos.some(p => p.sobra > 10)) avisos.push(`Sin variador, en algún sector sobran ${fmt(Math.max(...an.puntos.map(p => p.sobra)), 0)} m de presión que se pierden en válvulas: un variador ahorraría energía.`);
  if (an.ESE < 0.7) avisos.push(`Los sectores piden presiones muy distintas (ESE ${fmt(an.ESE * 100, 0)} %): agrupar sectores de presión parecida o rebombear los altos ahorra energía.`);
  if (coste.horasFaltan > 0) avisos.push(`Algunos días haría falta bombear más horas de las ${fmt(Number($("bl-horas").value), 0)} disponibles (${fmt(coste.horasFaltan, 0)} h en la campaña).`);
  if (motor === "gasoleo" && diesel.carga < 0.5) avisos.push(`El motor de gasóleo trabajaría al ${fmt(diesel.carga * 100, 0)} % de su potencia: a poca carga gasta más por kWh. Un motor más pequeño o sectores más iguales ahorran gasóleo.`);
  if (motor === "gasoleo" && diesel.horasFaltan > 0) avisos.push(`Algunos días haría falta más horas de motor de las disponibles (${fmt(diesel.horasFaltan, 0)} h en la campaña).`);
  if (motor === "gasoleo") avisos.push("Con gasóleo B se puede pedir la devolución del impuesto de hidrocarburos que corresponda; el precio de la web es el de gasolinera con impuestos.");
  if (fv && fv.fraccion < 0.99) avisos.push("La fotovoltaica solo ayuda si se bombea de día: el horario más barato de la red (noche) y el solar compiten; el reparto real necesita un estudio horario.");
  $("bm-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
  const td = x => `<td>${x}</td>`;
  $("bm-tabla").innerHTML = `<p class="nota">Altura de aspiración y tubería hasta la toma: ${fmt(hAsp, 0)} m. Bomba con el mejor rendimiento en el caudal de diseño y altura a válvula cerrada un 20 % mayor.</p>` +
    `<table class="t-compacta"><thead><tr><th>Sector</th><th>m³/h</th><th>Pide (m)</th><th>Da (m)</th><th>Velocidad</th><th>η total</th><th>kW</th></tr></thead><tbody>` +
    an.puntos.map((p, i) => `<tr>${td(i + 1)}${td(fmt(p.Q, 1))}${td(fmt(p.Hneed, 1))}${td(fmt(p.H, 1))}${td(`${fmt(p.n * 100, 0)} %`)}${td(`${fmt(p.etaTotal * 100, 0)} %`)}${td(fmt(p.P, 1))}</tr>`).join("") + `</tbody></table>` +
    `<table class="t-compacta"><thead><tr><th>Periodo</th><th>kWh</th><th>Energía</th><th>Potencia contratada</th><th>Término de potencia</th></tr></thead><tbody>` +
    coste.kWh.map((k, i) => `<tr>${td(`P${i + 1}`)}${td(fmt(k, 0))}${td(eur(coste.energia[i]))}${td(`${fmt(coste.contratada[i], 1)} kW`)}${td(eur(coste.potencia[i]))}</tr>`).join("") + `</tbody></table>` +
    `<p class="nota">Potencias en escalones crecientes (P1 ≤ … ≤ P6), como exige la 6.1TD. El término de potencia es anual.</p>`;
  $("bm-res").hidden = false;
}

/* ───────── Clima de la zona (bloque 3) ───────── */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaCorta = f => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}`;

async function vientoZona() {
  if (!E.anillo) return;
  error(""); cargando("Mirando el viento de los últimos veranos…");
  try {
    const pivot = $("rg-tipo").value === "pivot";
    const [lon, lat] = centroAnillo(E.anillo), v = await E.proveedor.viento(lon, lat), noche = $(pivot ? "rg-phorario" : "rg-horario").value === "noche";
    const usado = Math.min(12, Math.round((noche ? v.noche.mediana : v.dia.mediana) * 2) / 2);
    $("rg-viento").value = usado; $("rg-pviento").value = usado; $("rg-viento-dir").value = String(v.hacia);
    const txt = $(pivot ? "rg-pviento-txt" : "rg-viento-txt");
    txt.textContent = `Verano (${v.periodo}), a 2 m: de día ${fmt(v.dia.mediana, 1)} m/s (1 de cada 4 horas pasa de ${fmt(v.dia.p75, 1)}), de noche ${fmt(v.noche.mediana, 1)} m/s. ` +
      (v.dia.mediana > v.noche.mediana * 1.6 ? "Regar de noche gana bastante uniformidad y pierde menos agua." : "El viento cambia poco entre el día y la noche.") + ` ${v.fuente}.`;
    txt.hidden = false;
  } catch (e) {
    if (e instanceof ErrorClave) { volverAlAcceso(); return; }
    error("No se pudo consultar el viento: " + e.message);
  } finally { cargando(""); }
}

/** Siembra de este año (la del formulario con el año actual) y si la campaña está en marcha hoy. */
function campañaEnCurso() {
  const c = BL.CULTIVOS[$("bl-cultivo").value], hoy = BL.aFecha(Date.now());
  const mmdd = ($("bl-siembra").value || `2000-${c.siembra}`).slice(5);
  for (const año of [Number(hoy.slice(0, 4)), Number(hoy.slice(0, 4)) - 1]) {
    const siembra = `${año}-${mmdd}`, camp = BL.campaña(c, siembra);
    if (siembra <= hoy && camp.hasta >= hoy) return { c, siembra, camp, hoy };
  }
  return { c, hoy, fuera: true, mmdd };
}

async function semanaRiego() {
  if (!E.riego) return;
  const cc = campañaEnCurso();
  if (cc.fuera) { error(`Hoy no hay campaña de ${cc.c.nombre.toLowerCase()} con siembra el ${Number(cc.mmdd.slice(3))}/${Number(cc.mmdd.slice(0, 2))}: la recomendación semanal es para la campaña en marcha.`); return; }
  const horas = leerNumeroSeguro("bl-horas", 1, 24, "Horas de riego al día");
  if (horas === null) return;
  error(""); cargando("Bajando el tiempo de la campaña y la previsión…");
  try {
    const [lon, lat] = centroAnillo(E.anillo), corte = BL.sumarDias(cc.hoy, -6);
    const fin = BL.sumarDias(cc.hoy, 6) < cc.camp.hasta ? BL.sumarDias(cc.hoy, 6) : cc.camp.hasta;
    const [archivo, prev] = await Promise.all([
      corte >= cc.siembra ? E.proveedor.clima(lon, lat, cc.siembra, corte).catch(() => null) : Promise.resolve(null),
      E.proveedor.prevision(lon, lat)]);
    let clima = BL.unirClima(archivo, prev, corte);
    const falta = BL.climaTipico(cc.siembra, fin);                 // días sin dato de ninguna fuente → típicos
    clima = BL.rellenarClima(BL.unirClima(falta, clima, "9999-12-31"));
    const inst = instalacionParaBalance(), fw = fwRiego();
    const res = BL.simularBalance({ cultivo: cc.c, suelo: sueloAgua(), siembra: cc.siembra, clima, hasta: fin, factorKc: kcCorregido(), metodo: $("bl-metodo").value, fw, localizado: E.riego.tipo === "goteo",
      riego: { estrategia: $("bl-estrategia").value === "secano" ? "rellenar" : $("bl-estrategia").value, ea: inst.ea, dosisNeta: inst.dosisNeta, tasaNeta: inst.tasaNeta, capacidadDia: inst.tasaNeta * horas } });
    const rec = BL.recomendacionSemana(res, cc.hoy), mm = v => `${fmt(v, 0)} mm`;
    const tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    $("bl-semana-fuente").textContent = `${cc.c.nombre}, sembrado el ${fechaCorta(cc.siembra)}. Hasta hace 6 días: ${archivo ? archivo.fuente : "sin datos de archivo"}; después: ${prev.fuente}. ` +
      `Supone que se ha regado como dice la estrategia elegida: si no, ajusta «Suelo al empezar».`;
    $("bl-semana-metricas").innerHTML = [
      tile("Agua útil hoy", mm(rec.aguaUtil), `de ${mm(rec.adt)} · ${rec.estres ? `con estrés (${fmt(rec.ks * 100, 0)} %)` : "sin estrés"}`),
      tile("Margen hasta el estrés", mm(Math.max(0, rec.afa - rec.agotamiento)), `agua fácil ${mm(rec.afa)}`),
      tile("Consumo previsto", mm(rec.consumoPrevisto), `en ${rec.dias} días`),
      tile("Lluvia prevista", mm(rec.lluviaPrevista)),
    ].join("");
    const lista = rec.riegos.length
      ? rec.riegos.map(r => `Regar ${fmt(r.neto, 0)} mm netos (${fmt(r.bruto, 0)} brutos, ≈ ${fmtH(r.neto / inst.tasaNeta)}) ${r.desde === r.hasta ? `el ${fechaCorta(r.desde)}` : `del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}`}.`)
      : [rec.dias ? `No hace falta regar en los próximos ${rec.dias} días.` : "La campaña termina hoy."];
    $("bl-semana-lista").replaceChildren(...lista.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
    $("bl-semana-res").hidden = false;
  } catch (e) {
    if (e instanceof ErrorClave) { volverAlAcceso(); return; }
    error("No se pudo preparar la recomendación: " + e.message);
  } finally { cargando(""); }
}

async function añosAnteriores() {
  if (!E.riego) return;
  const c = BL.CULTIVOS[$("bl-cultivo").value], mmdd = ($("bl-siembra").value || `2000-${c.siembra}`).slice(5);
  const horas = leerNumeroSeguro("bl-horas", 1, 24, "Horas de riego al día"), anos = Number($("dz-anos").value) || 20;
  if (horas === null) return;
  error(""); cargando(`Simulando la campaña en ${anos} años…`);
  try {
    const [lon, lat] = centroAnillo(E.anillo);
    let clima;
    try { clima = await E.proveedor.historico(lon, lat, Math.min(30, Math.max(5, anos))); } catch (e) {
      if (e instanceof ErrorClave) { volverAlAcceso(); return; }
      clima = BL.climaVariable(anos);
    }
    clima = BL.rellenarClima(clima);
    const inst = instalacionParaBalance(), fw = fwRiego();
    const v = BL.variosAños(clima, { cultivo: c, suelo: sueloAgua(), metodo: $("bl-metodo").value, fw, factorKc: kcCorregido(), localizado: E.riego.tipo === "goteo", inicial: Number($("bl-inicial").value),
      superficie: inst.superficie, riego: { estrategia: $("bl-estrategia").value, ea: inst.ea, dosisNeta: inst.dosisNeta, tasaNeta: inst.tasaNeta, capacidadDia: inst.tasaNeta * horas } }, mmdd);
    if (!v.n) throw new Error("ninguna campaña completa con esos datos");
    const mm = x => `${fmt(x, 0)} mm`, tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
    const m3 = x => `${fmt(x * 10, 0)} m³/ha`;
    $("bl-anos-fuente").textContent = `${c.nombre}, siembra el ${Number(mmdd.slice(3))}/${Number(mmdd.slice(0, 2))} en ${v.n} años (${v.filas[0].año}–${v.filas.at(-1).año}). ${clima.fuente}.`;
    $("bl-anos-metricas").innerHTML = [
      tile("Riego neto medio", mm(v.neto.media), `brutos ${mm(v.bruto.media)} · ${m3(v.bruto.media)}`),
      tile("Año seco (1 de cada 5)", mm(v.neto.p80), `brutos ${mm(v.bruto.p80)} · ${m3(v.bruto.p80)}`),
      tile("Rango", `${fmt(v.neto.min, 0)}–${fmt(v.neto.max, 0)} mm`, "netos, del año más húmedo al más seco"),
      tile("Merma media", `${fmt(v.merma.media * 100, 0)} %`, `peor año ${fmt(v.merma.max * 100, 0)} %`),
    ].join("");
    const td = x => `<td>${x}</td>`;
    $("bl-anos-tabla").innerHTML = `<table><thead><tr><th>Año</th><th>Lluvia</th><th>ETc</th><th>Riego neto</th><th>Bruto</th><th>Días estrés</th><th>Merma</th></tr></thead><tbody>` +
      v.filas.map(f => `<tr>${td(f.año)}${td(fmt(f.lluvia, 0))}${td(fmt(f.etc, 0))}${td(fmt(f.neto, 0))}${td(fmt(f.bruto, 0))}${td(fmt(f.estres, 0))}${td(`${fmt(f.merma * 100, 0)} %`)}</tr>`).join("") +
      `</tbody></table><p class="nota">Todo en mm salvo días y merma.</p>`;
    $("bl-anos-res").hidden = false;
  } catch (e) { error("No se pudo comparar con otros años: " + e.message); } finally { cargando(""); }
}

/* ───────── Suelo de la parcela (paso 0) ───────── */

const usaParcela = () => $("rg-suelo").value === "parcela" && !!E.suelo;
/** Suelo para el simulador (nombre, infiltración y, con el de la parcela, Green-Ampt). */
function sueloRiego() { return usaParcela() ? { nombre: E.suelo.nombre, infil: E.suelo.infil, ga: E.suelo.ga } : RG.SUELOS[$("rg-suelo").value]; }
/** Suelo para el balance (agua por capas con el de la parcela). */
function sueloAgua() { return usaParcela() ? E.suelo : BL.SUELOS_AGUA[$("rg-suelo").value]; }
/** Suelo para el diseño: perfil o clave del catálogo. */
function sueloDiseno() { return usaParcela() ? E.suelo : $("rg-suelo").value; }

function quitarSueloParcela() {
  E.suelo = null; $("su-res").hidden = true;
  const op = $("rg-suelo").querySelector('option[value="parcela"]');
  if (op) { op.remove(); $("rg-suelo").value = "franco"; }
}

const CAMPOS_SUELO = ["arena1", "arcilla1", "mo1", "grava1", "arena2", "arcilla2", "mo2", "grava2"];

async function buscarSuelo() {
  if (!E.anillo) return;
  error(""); cargando("Buscando el suelo en SoilGrids…");
  try {
    const [lon, lat] = centroAnillo(E.anillo);
    const r = await E.proveedor.suelo(lon, lat);
    if (!r.disponible) { error(`${r.motivo || "SoilGrids no tiene datos"}: escribe tu análisis o elige una textura en el simulador.`); return; }
    // dos capas del formulario: media ponderada por espesor de las capas de SoilGrids
    const media = (desde, hasta, k) => {
      const cs = r.capas.filter(c => c.desde < hasta && c.hasta > desde);
      const peso = c => Math.min(c.hasta, hasta) - Math.max(c.desde, desde);
      return cs.reduce((a, c) => a + c[k] * peso(c), 0) / cs.reduce((a, c) => a + peso(c), 0);
    };
    for (const [n, d, h] of [[1, 0, 30], [2, 30, 100]]) {
      $(`su-arena${n}`).value = Math.round(media(d, h, "arena")); $(`su-arcilla${n}`).value = Math.round(media(d, h, "arcilla"));
      $(`su-mo${n}`).value = media(d, h, "mo").toFixed(1); $(`su-grava${n}`).value = Math.round(media(d, h, "grava"));
    }
    E.sueloFuente = r.fuente + (r.simulado ? "" : ". Revísalo con un análisis: a 250 m el mapa no ve diferencias dentro de la finca.");
    calcularSuelo();
  } catch (e) {
    if (e instanceof ErrorClave) { volverAlAcceso(); return; }
    error(`No se pudo consultar SoilGrids (${e.message}): escribe tu análisis.`);
  } finally { cargando(""); }
}

function calcularSuelo() {
  const v = {};
  for (const k of CAMPOS_SUELO) {
    const max = k.startsWith("mo") ? 8 : k.startsWith("grava") ? 80 : 100;
    const x = leerNumeroSeguro(`su-${k}`, 0, max, k.startsWith("mo") ? "Materia orgánica" : k.startsWith("grava") ? "Piedras" : k.startsWith("arena") ? "Arena" : "Arcilla");
    if (x === null) return;
    v[k] = x;
  }
  for (const n of [1, 2]) if (v[`arena${n}`] + v[`arcilla${n}`] > 100) { error(`Capa ${n === 1 ? "0–30" : "30–100"} cm: arena y arcilla suman más del 100 %.`); return; }
  const prof = leerNumeroSeguro("su-prof", 0.1, 2, "Profundidad útil");
  if (prof === null) return;
  error("");
  const capas = SU.PROFUNDIDADES.map(([desde, hasta]) => {
    const n = desde < 30 ? 1 : 2;
    return { desde, hasta, arena: v[`arena${n}`], arcilla: v[`arcilla${n}`], mo: v[`mo${n}`], grava: v[`grava${n}`] };
  });
  E.suelo = SU.perfil(capas, { profundidad: prof, costra: $("su-costra").checked });
  let op = $("rg-suelo").querySelector('option[value="parcela"]');
  if (!op) { op = new Option("", "parcela"); $("rg-suelo").prepend(op); }
  op.textContent = `De la parcela: ${E.suelo.clase} (≈ ${fmt(E.suelo.infil, 1)} mm/h)`;
  $("rg-suelo").value = "parcela";
  pintarSuelo();
}

function pintarSuelo() {
  const s = E.suelo, tile = (n, x, nota = "") => `<div class="tile"><span>${n}</span><b>${x}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const au1 = SU.aguaUtilHasta(s, 1), sup = s.capas[0];
  $("su-fuente").textContent = (E.sueloFuente || "Con tu análisis de suelo.") + " Agua del suelo por Saxton y Rawls (2006).";
  E.sueloFuente = "";
  $("su-metricas").innerHTML = [
    tile("Textura en superficie", s.clase, `arena ${fmt(sup.arena, 0)} % · limo ${fmt(sup.limo, 0)} % · arcilla ${fmt(sup.arcilla, 0)} %`),
    tile("Agua útil", `${fmt(au1, 0)} mm`, `en el primer metro${s.profundidad < 1 ? ` (solo ${fmt(s.profundidad, 2)} m útiles)` : ""}`),
    tile("Capacidad de campo", `${fmt(sup.cc * 100, 0)} %`, `marchitez ${fmt(sup.pm * 100, 0)} % · saturación ${fmt(sup.sat * 100, 0)} %`),
    tile("Infiltración básica", `${fmt(s.infil, 1)} mm/h`, s.costra ? "con costra (la mitad)" : `Ks de la superficie`),
    tile("Grupo hidrológico", s.grupo, `número de curva ${s.cn} (cultivo en hileras)`),
    tile("Agua fácil de evaporar", `${fmt(s.rew, 0)} mm`, "capa de 10 cm (FAO-56)"),
  ].join("");
  const avisos = [];
  if (s.profundidad < 0.6) avisos.push(`Solo ${fmt(s.profundidad, 2)} m de suelo útil: riegos cortos y frecuentes; la reserva no da para muchos días.`);
  if (s.infil < 5) avisos.push(`Infiltra muy poco (${fmt(s.infil, 1)} mm/h): en aspersión hará falta poca pluviometría o habrá escorrentía; el goteo encaja mejor.`);
  if (s.capas.some(c => c.grava > 30)) avisos.push("Más del 30 % de piedras: el agua útil baja en la misma proporción.");
  if (s.capas.some(c => c.desde >= 30 && c.ks < sup.ks / 5)) avisos.push("La capa profunda es mucho menos permeable que la superficie: riesgo de encharcamiento con riegos largos.");
  $("su-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
  const td = x => `<td>${x}</td>`;
  $("su-tabla").innerHTML = `<table><thead><tr><th>Capa (cm)</th><th>Textura</th><th>CC %</th><th>PM %</th><th>Agua útil mm/m</th><th>Ks mm/h</th></tr></thead><tbody>` +
    s.capas.map(c => `<tr>${td(`${c.desde}–${c.hasta}`)}${td(c.clase)}${td(fmt(c.cc * 100, 0))}${td(fmt(c.pm * 100, 0))}${td(fmt(c.au, 0))}${td(fmt(c.ks, 1))}</tr>`).join("") + `</tbody></table>`;
  $("su-res").hidden = false;
}

/* ───────── Diseño agronómico (paso 1) ───────── */


const EA_TIPICA = { aspersion: 0.8, pivot: 0.85, goteo: 0.9 };

function poblarDiseno() {
  $("dz-cultivo").replaceChildren(...Object.entries(BL.CULTIVOS).map(([k, c]) => new Option(c.nombre, k, k === "maiz", k === "maiz")));
  camposDiseno();
}
function camposDiseno() {
  const goteo = $("rg-tipo").value === "goteo", lenoso = !!BL.CULTIVOS[$("dz-cultivo").value].lenoso;
  document.querySelectorAll(".dz-goteo").forEach(x => { x.hidden = !goteo; });
  document.querySelectorAll(".dz-lenoso").forEach(x => { x.hidden = !(goteo && lenoso); });
}

async function calcularDiseno() {
  if (!E.analisis || !E.anillo) return;
  const anos = leerNumeroSeguro("dz-anos", 5, 30, "Años de clima"), horas = leerNumeroSeguro("dz-horas", 4, 24, "Horas de riego al día");
  const rl = leerNumeroSeguro("dz-rl", 0, 50, "Fracción de lavado");
  if (anos === null || horas === null || rl === null) return;
  const tipo = $("rg-tipo").value, cultivo = BL.CULTIVOS[$("dz-cultivo").value], suelo = sueloDiseno();
  let goteo;
  if (tipo === "goteo") {
    const sombra = leerNumeroSeguro("dz-sombra", 5, 100, "Suelo sombreado");
    if (sombra === null) return;
    goteo = { q: RG.GOTEROS[$("rg-gotero").value].qn, radio: RG.GOTEROS[$("rg-gotero").value].radio, sepLineas: Number($("rg-sll").value), sepGoteros: Number($("rg-sg").value), sombra: sombra / 100 };
    if (cultivo.lenoso) {
      const filas = leerNumeroSeguro("dz-filas", 0.5, 12, "Separación entre filas"), plantas = leerNumeroSeguro("dz-plantas", 0.3, 12, "Separación entre plantas");
      if (filas === null || plantas === null) return;
      goteo.marco = { filas, plantas };
    }
  }
  const ea = E.riego && E.riego.tipo === tipo ? E.riego.metricas.ea : EA_TIPICA[tipo];
  error("");
  cargando(`Bajando ${anos} años de clima…`);
  try {
    const [lon, lat] = centroAnillo(E.anillo);
    let clima, aviso = "";
    try { clima = await E.proveedor.historico(lon, lat, anos); } catch (e) {
      if (e instanceof ErrorClave) { volverAlAcceso(); return; }
      clima = BL.climaVariable(anos); aviso = `No se pudo bajar el clima real (${e.message}): se usan años inventados.`;
    }
    clima = BL.rellenarClima(clima);
    const res = DZ.disenar({ cultivo, suelo, tipo, clima, ea, horas, rl: rl / 100, probabilidad: Number($("dz-prob").value), goteo });
    E.diseno = { res, clima, cultivo, tipo, aviso, eaDeSimulacion: !!(E.riego && E.riego.tipo === tipo), sup: G.area(E.anillo) / 1e4, goteo };
    pintarDiseno();
  } catch (e) { error("No se pudo calcular el diseño: " + e.message); } finally { cargando(""); }
}

function pintarDiseno() {
  const { res: r, clima, cultivo, tipo, aviso, eaDeSimulacion, sup } = E.diseno;
  const tile = (n, v, nota = "") => `<div class="tile"><span>${n}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const prob = Number($("dz-prob").value), anios = r.puntas.map(x => x.año);
  $("dz-fuente").textContent = `${cultivo.nombre} con ${tipo === "goteo" ? "goteo" : tipo === "pivot" ? "pivot" : "aspersión"} en suelo ${sueloRiego().nombre.toLowerCase()}. ` +
    `Clima ${Math.min(...anios)}–${Math.max(...anios)}: ${clima.fuente}. Eficiencia ${fmt(r.ea * 100, 0)} % ${eaDeSimulacion ? "(de tu simulación)" : "(típica del sistema; simula el riego para usar la tuya)"}.`;
  const m3h = r.caudalNecesario * 3.6 * sup;
  const filas = [
    tile("Necesidad punta", `${fmt(r.netaPunta, 1)} mm/día`, `neta, ${prob === 0.5 ? "año medio" : `1 de cada ${Math.round(1 / (1 - prob))} años`} · media de ${r.ventana} días`),
    tile("Agua fácil del suelo", `${fmt(r.afa, 0)} mm`, `de ${fmt(r.adt, 0)} mm útiles con ${fmt(cultivo.zr[1], 1)} m de raíz`),
    tile("Intervalo", `${fmt(r.intervalo, 0)} día${r.intervalo === 1 ? "" : "s"}`, `máximo ${fmt(r.intervaloMax, 0)} días`),
    tile("Dosis por riego", `${fmt(r.dosisNeta, 1)} mm netos`, `${fmt(r.dosisBruta, 1)} mm brutos (máx. ${fmt(r.dosisMax, 0)} netos)`),
    tile("Caudal necesario", `${fmt(r.caudalNecesario, 2)} l/s·ha`, `${fmt(m3h, 0)} m³/h para ${fmt(sup, 2)} ha · ${fmt(r.horas, 0)} h/día`),
    tile("Caudal continuo", `${fmt(r.caudalContinuo, 2)} l/s·ha`, `regando 24 h · ${fmt(r.brutaDia, 1)} mm brutos/día`),
  ];
  if (r.goteo) {
    filas.push(tile("Suelo mojado", `${fmt(r.P, 0)} %`, `bulbo de ${fmt(r.bulbo.diametro, 2)} m · Kr ${fmt(r.kr, 2)}`));
    filas.push(tile("Horas de goteo en punta", fmtH(r.goteo.horasDia), `${fmt(r.goteo.pluviometria, 2)} mm/h`));
    if (r.goteo.litrosPlantaDia !== null) filas.push(tile("Por planta", `${fmt(r.goteo.litrosPlantaDia, 1)} l/día`, `${fmt(r.goteo.emisoresPlanta, 0)} goteros de ${fmt(E.diseno.goteo.q, 1)} l/h`));
  }
  $("dz-metricas").innerHTML = filas.join("");
  const avisos = [...(aviso ? [aviso] : []), ...(clima.simulado || clima.tipico ? ["Clima inventado: no es la serie real de tu parcela."] : []), ...r.avisos];
  if (E.riego && E.riego.tipo === tipo) {
    const m = E.riego.metricas;
    const capacidad = tipo === "pivot" ? m.caudal / 3.6 / Math.max(m.dentro, 1e-9) : (E.riego.metricas.caudalTotal / Math.max(m.turnos, 1)) / 3.6 / sup;
    if (capacidad < r.caudalNecesario * 0.97) avisos.push(`La instalación simulada da unos ${fmt(capacidad, 2)} l/s·ha y el diseño pide ${fmt(r.caudalNecesario, 2)}: no cubre la punta con ${fmt(r.horas, 0)} h al día.`);
    if (tipo !== "pivot" && m.pluvBruta && m.infil && m.pluvBruta > m.infil) avisos.push(`La pluviometría de la instalación (${fmt(m.pluvBruta, 1)} mm/h) supera la infiltración del suelo.`);
  }
  $("dz-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
  $("dz-grafico-txt").textContent = `Necesidad neta punta (mm/día) de cada año. La línea de trazos es la de diseño: solo la superan ${prob === 0.5 ? "la mitad de los años" : `1 de cada ${Math.round(1 / (1 - prob))} años`}.`;
  $("dz-tabla").innerHTML = `<table><thead><tr><th>Año</th><th>Punta (mm/día)</th><th>Fecha</th></tr></thead><tbody>` +
    r.puntas.map(x => `<tr><td>${x.año}</td><td>${fmt(x.punta, 1)}</td><td>${fechaCorta(x.fecha)}</td></tr>`).join("") + `</tbody></table>`;
  $("dz-res").hidden = false;
  dibujarDiseno();
}

function dibujarDiseno(resaltar = -1) {
  if (!E.diseno) return;
  const cv = $("dz-grafico"), r = E.diseno.res, puntas = r.puntas, n = puntas.length;
  const ancho = cv.clientWidth || 320, alto = 160, ppp = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(ancho * ppp)) { cv.width = Math.round(ancho * ppp); cv.height = Math.round(alto * ppp); }
  const g = cv.getContext("2d"), css = getComputedStyle($("diseno")), color = v => css.getPropertyValue(v).trim();
  g.setTransform(ppp, 0, 0, ppp, 0, 0); g.clearRect(0, 0, ancho, alto);
  const m = { i: 30, d: 8, a: 10, b: 20 }, w = ancho - m.i - m.d, h = alto - m.a - m.b;
  const yMax = Math.ceil(Math.max(2, ...puntas.map(x => x.punta)) / 2) * 2, Y = v => m.a + h * (1 - v / yMax);
  g.font = "11px system-ui, sans-serif"; g.textAlign = "right"; g.textBaseline = "middle";
  for (let v = 0; v <= yMax; v += 2) { g.strokeStyle = color("--linea"); g.lineWidth = 1; g.beginPath(); g.moveTo(m.i, Y(v) + 0.5); g.lineTo(m.i + w, Y(v) + 0.5); g.stroke(); g.fillStyle = color("--tenue"); g.fillText(String(v), m.i - 5, Y(v)); }
  const bw = Math.max(2, w / n - 2);
  puntas.forEach((x, i) => {
    const cx = m.i + (i + 0.5) * w / n;
    g.fillStyle = x.punta > r.netaPunta + 1e-9 ? color("--riegoc") : color("--lluvia");
    if (i === resaltar) g.globalAlpha = 0.7;
    g.beginPath(); g.roundRect(cx - bw / 2, Y(x.punta), bw, Y(0) - Y(x.punta), [Math.min(3, bw / 2), Math.min(3, bw / 2), 0, 0]); g.fill(); g.globalAlpha = 1;
    if (n <= 12 || i % Math.ceil(n / 8) === 0) { g.fillStyle = color("--tenue"); g.textAlign = "center"; g.textBaseline = "top"; g.fillText(`’${String(x.año).slice(2)}`, cx, m.a + h + 5); }
  });
  g.setLineDash([5, 4]); g.strokeStyle = color("--tinta"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(m.i, Y(r.netaPunta)); g.lineTo(m.i + w, Y(r.netaPunta)); g.stroke(); g.setLineDash([]);
  E.diseno.ejes = { m, w, n };
}

function tipDiseno(ev) {
  if (!E.diseno || !E.diseno.ejes) return;
  const caja = $("dz-grafico").getBoundingClientRect(), { m, w, n } = E.diseno.ejes, px = ev.clientX - caja.left, i = Math.floor((px - m.i) / w * n);
  const tip = $("dz-tip");
  if (i < 0 || i >= n) { tip.hidden = true; dibujarDiseno(); return; }
  const x = E.diseno.res.puntas[i];
  dibujarDiseno(i);
  tip.innerHTML = `<b>${x.año}</b><br>Punta ${fmt(x.punta, 1)} mm/día<br>hacia el ${fechaCorta(x.fecha)}`;
  tip.hidden = false;
  const tw = tip.offsetWidth; tip.style.left = `${Math.max(0, px + 12 + tw > caja.width ? px - 12 - tw : px + 12)}px`;
}

/** Lleva el diseño al simulador (dosis, caudal, goteros) y al balance (cultivo, horas). */
function aplicarDiseno() {
  if (!E.diseno) return;
  const { res: r, cultivo, sup, tipo } = E.diseno;
  $("rg-dosis").value = Math.max(1, Math.min(100, Math.round(r.dosisNeta)));
  // hacia arriba, para que el redondeo no deje la instalación justo por debajo de lo necesario
  if (tipo !== "pivot") $("rg-qdisp").value = Math.max(1, Math.ceil(r.caudalNecesario * 3.6 * sup));
  else $("rg-qesp").value = Math.min(2.5, Math.max(0.3, Math.ceil(r.caudalNecesario * 20) / 20));
  if (r.goteo && r.goteo.emisoresPlanta) $("rg-porplanta").value = r.goteo.emisoresPlanta;
  const clave = Object.keys(BL.CULTIVOS).find(k => BL.CULTIVOS[k] === cultivo);
  $("bl-cultivo").value = clave; siembraPorDefecto(); $("bl-horas").value = r.horas;
  estado("Diseño llevado al simulador: vuelve a simular el riego para comprobarlo.");
}

/* ───────── Balance hídrico de la campaña (fase 3) ───────── */


function poblarBalance() {
  $("bl-cultivo").replaceChildren(...Object.entries(BL.CULTIVOS).map(([k, c]) => new Option(c.nombre, k, k === "maiz", k === "maiz")));
  siembraPorDefecto();
}

/** Última campaña completa con datos (el archivo de Open-Meteo va unos 5 días por detrás). */
function siembraPorDefecto() {
  const c = BL.CULTIVOS[$("bl-cultivo").value], limite = BL.sumarDias(BL.aFecha(Date.now()), -6);
  let año = new Date().getUTCFullYear();
  while (BL.campaña(c, `${año}-${c.siembra}`).hasta > limite) año--;
  $("bl-siembra").value = `${año}-${c.siembra}`;
}

/** Lo que el balance toma de la instalación simulada: eficiencia, dosis neta y mm netos por hora en toda la superficie. */
function instalacionParaBalance() {
  const r = E.riego, m = r.metricas;
  if (r.tipo === "pivot") return { ea: m.ea, dosisNeta: m.dosisNeta, tasaNeta: m.dosisNeta / m.tiempoVuelta, superficie: m.dentro, nombre: "pivot" };
  return { ea: m.ea, dosisNeta: r.cfg.dosis, tasaNeta: m.dosisNeta / m.tiempoTotal, superficie: G.area(E.anillo) / 1e4, nombre: r.tipo === "goteo" ? "goteo" : "aspersión" };
}

async function calcularBalance() {
  if (!E.riego) return;
  const c = BL.CULTIVOS[$("bl-cultivo").value], siembra = $("bl-siembra").value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(siembra)) { error("Pon la fecha de siembra."); return; }
  const { desde, hasta } = BL.campaña(c, siembra), limite = BL.sumarDias(BL.aFecha(Date.now()), -6);
  if (hasta > limite) { error(`Con esa siembra la campaña acaba el ${fechaCorta(hasta)} y aún no hay datos de tiempo: elige un año anterior.`); return; }
  if (desde < "1950-01-01") { error("El archivo de tiempo empieza en 1950."); return; }
  const horas = leerNumeroSeguro("bl-horas", 1, 24, "Horas de riego al día");
  if (horas === null) return;
  error("");
  cargando("Bajando el tiempo de la campaña…");
  try {
    const [lon, lat] = centroAnillo(E.anillo);
    let clima, avisoClima = "";
    try { clima = await E.proveedor.clima(lon, lat, desde, hasta); } catch (e) {
      if (e instanceof ErrorClave) { volverAlAcceso(); return; }
      clima = BL.climaTipico(desde, hasta); avisoClima = `No se pudo bajar el tiempo real (${e.message}): se usa un año típico de la meseta.`;
    }
    clima = BL.rellenarClima(clima);
    const inst = instalacionParaBalance();
    const estrategia = $("bl-estrategia").value;
    // en superficie el goteo moja bastante menos que el bulbo en profundidad (FAO-56 tabla 20: 0,3–0,4)
    const fw = fwRiego();
    const cfg = { cultivo: c, suelo: sueloAgua(), siembra, clima, inicial: Number($("bl-inicial").value), factorKc: kcCorregido(),
      metodo: $("bl-metodo").value, fw, localizado: E.riego.tipo === "goteo",
      superficie: inst.superficie, riego: { estrategia, ea: inst.ea, dosisNeta: inst.dosisNeta, tasaNeta: inst.tasaNeta, capacidadDia: inst.tasaNeta * horas } };
    if (estrategia === "cuaderno") {
      const reg = leerCuaderno();
      if (!reg.length) { error("El cuaderno de esta parcela está vacío: apunta los riegos en el paso 8."); return; }
      cfg.riegosReales = EN.riegosPorDia(reg, inst.superficie);
      if (!reg.some(r => r.fecha >= desde && r.fecha <= hasta)) { error(`Ningún riego del cuaderno cae entre el ${fechaCorta(desde)} y el ${fechaCorta(hasta)}: revisa la fecha de siembra.`); return; }
    }
    const res = BL.simularBalance(cfg);
    E.balance = { res, clima, inst, cultivo: c, horas, avisoClima, estrategia, cfg };
    if (E.bombeo) { E.bombeo = null; $("bm-res").hidden = true; }            // el bombeo usaba los volúmenes del balance anterior
    E.ultimaEconomia = null;
    pintarBalance(); pintarPlan();
  } catch (e) { error("No se pudo calcular el balance: " + e.message); } finally { cargando(""); }
}

function leerNumeroSeguro(id, min, max, nombre) {
  const v = Number(String($(id).value).replace(",", "."));
  if (!Number.isFinite(v) || v < min || v > max) { error(`${nombre}: escribe un valor entre ${String(min).replace(".", ",")} y ${String(max).replace(".", ",")}.`); return null; }
  return v;
}
function centroAnillo(anillo) {
  const n = anillo.length;
  return [anillo.reduce((a, p) => a + p[0], 0) / n, anillo.reduce((a, p) => a + p[1], 0) / n];
}

/** Supuestos del simulador en una tabla (también va en la memoria). */
function tablaSupuestos() {
  const td = x => `<td>${x}</td>`;
  return `<p class="nota">Lo que el simulador da por hecho en cada paso y cómo se ha comprobado (pruebas automáticas en el repositorio). Es una herramienta orientativa: las decisiones de obra necesitan medidas en la parcela.</p>` +
    `<table><thead><tr><th>Paso</th><th>Supuestos y fuentes</th><th>Comprobado con</th></tr></thead><tbody>` +
    IN.SUPUESTOS.map(x => `<tr>${td(x.paso)}${td(x.supuestos)}${td(x.comprobado)}</tr>`).join("") + `</tbody></table>`;
}

/** Monte Carlo del balance: rango probable de riego y merma con la incertidumbre del suelo, el Kc y la eficiencia. */
function pintarIncertidumbre() {
  const b = E.balance;
  if (!b || !b.cfg || b.estrategia === "secano") { $("bl-inc-det").hidden = true; return; }
  const inc = IN.incertidumbreBalance(BL.simularBalance, b.cfg, { n: 60 });
  const tile = (n, v, nota = "") => `<div class="tile"><span>${n}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const r = (x, d = 0, u = " mm") => `${fmt(x.p10, d)}–${fmt(x.p90, d)}${u}`;
  const inf = inc.influencia, orden = [["el suelo", inf.suelo], ["el Kc", inf.kc], ["la eficiencia", inf.eficiencia]].sort((a, c) => Math.abs(c[1]) - Math.abs(a[1]));
  $("bl-inc").innerHTML = `<div class="tiles t-tiles">` +
    tile("Riego neto", r(inc.neto), `mediana ${fmt(inc.neto.p50, 0)} mm`) + tile("Riego bruto", r(inc.bruto), `${fmt(inc.volumen.p10, 0)}–${fmt(inc.volumen.p90, 0)} m³`) +
    tile("Merma", `${fmt(inc.merma.p10 * 100, 0)}–${fmt(inc.merma.p90 * 100, 0)} %`, `mediana ${fmt(inc.merma.p50 * 100, 0)} %`) +
    tile("Lo que más pesa", orden[0][0], `luego ${orden[1][0]}`) + `</div>` +
    `<p class="nota">Percentiles 10 y 90 de ${inc.n} repeticiones del balance con el agua útil del suelo ±15 %, el Kc ±8 % y la eficiencia ±4 puntos (desviaciones típicas). No incluye la variación del tiempo entre años: para eso, «Años anteriores».</p>`;
  $("bl-inc-det").hidden = false;
}

function pintarBalance() {
  const { res, clima, inst, cultivo, horas, avisoClima, estrategia } = E.balance, t = res.totales;
  pintarIncertidumbre();
  const tile = (n, v, nota = "") => `<div class="tile"><span>${n}</span><b>${v}</b>${nota ? `<small>${nota}</small>` : ""}</div>`;
  const mm = v => `${fmt(v, 0)} mm`, sup = inst.superficie;
  $("bl-fuente").textContent = `${cultivo.nombre}, ${fechaCorta(res.desde)} → ${fechaCorta(res.hasta)}. Tiempo: ${clima.fuente}` +
    (clima.rellenos ? ` (${clima.rellenos} datos que faltaban, completados con valores típicos)` : "") +
    (kcCorregido() !== 1 ? `. Kc corregido ×${fmt(kcCorregido(), 2)} con las sondas` : "") + ".";
  const filas = [
    tile("Riego neto", mm(t.riegoNeto), estrategia === "secano" ? "secano" : `${fmt(t.riegos, 0)} riego${t.riegos === 1 ? "" : "s"} · ${fmt(t.diasRiego, 0)} días regando`),
    tile("Riego bruto", mm(t.riegoBruto), `${fmt(t.volumen / Math.max(sup, 1e-9), 0)} m³/ha · Ea ${fmt(inst.ea * 100, 0)} %`),
    tile("Agua total", `${fmt(t.volumen, 0)} m³`, `${fmt(sup, 2)} ha con ${inst.nombre}`),
    tile("Horas de riego", t.horas === null ? "—" : fmtH(t.horas), `máx. ${fmt(horas, 0)} h/día`),
    tile("Lluvia", mm(t.lluvia), `entran ${mm(t.efectiva)} · escurren ${mm(t.escorrentia)}`),
    tile("Consumo del cultivo", mm(t.eta), `de ${mm(t.etc)} posibles · ET0 ${mm(t.et0)}`),
    tile("Días con estrés", fmt(t.diasEstres, 0), `de ${fmt(res.dias.length, 0)} días`),
    tile("Merma estimada", `${fmt(t.mermaFases * 100, 0)} %`, `por fases (Ky FAO-33) · campaña ${fmt(t.mermaRendimiento * 100, 0)} %`),
    tile("Pérdidas de aplicación", mm(t.perdidasRiego), "evaporación, escorrentía y desuniformidad"),
    tile("Drenaje profundo", mm(t.dp), "baja por debajo de las raíces"),
    ...($("bl-metodo").value === "dual" ? [tile("Evaporación del suelo", mm(t.evaporacion), `${fmt(t.eta > 0 ? t.evaporacion / t.eta * 100 : 0, 0)} % del consumo`)] : []),
  ];
  $("bl-metricas").innerHTML = filas.join("");
  const avisos = [];
  if (avisoClima) avisos.push(avisoClima);
  if (clima.tipico || clima.simulado) avisos.push("Tiempo inventado a partir de medias de la meseta: no es un año real.");
  const tope = res.dias.reduce((a, x) => Math.max(a, x.etc), 0);
  if (estrategia !== "secano" && t.diasEstres > 5)
    avisos.push(`La instalación no da abasto: como mucho aporta ${fmt(inst.tasaNeta * horas, 1)} mm netos al día y el cultivo llega a gastar ${fmt(tope, 1)} mm. Sube las horas, el caudal o reparte en más sectores.`);
  if (estrategia === "deficitario")
    avisos.push(`Riego deficitario: se deja secar el suelo hasta que la planta consume el ${cultivo.rdc.map(f => fmt(f * 100, 0)).join(" / ")} % (fases inicial / desarrollo / media / final). La merma es en kilos: en viña y leñosos el objetivo suele ser la calidad.`);
  if (t.dp > 0.15 * (t.riegoNeto + t.efectiva) && t.dp > 30) avisos.push(`${mm(t.dp)} se van por debajo de las raíces: riegos más cortos y frecuentes aprovecharían mejor el agua.`);
  const afaMax = res.dias.reduce((a, x) => Math.max(a, x.afa), 0);
  if (estrategia === "fija" && inst.dosisNeta > afaMax * 1.2) avisos.push(`La dosis de ${mm(inst.dosisNeta)} es mayor que el agua fácil del suelo (${mm(afaMax)}): parte se pierde por drenaje.`);
  $("bl-avisos").replaceChildren(...avisos.map(x => { const li = document.createElement("li"); li.textContent = x; return li; }));
  $("bl-grafico-txt").textContent = `Agua útil en las raíces cada día (eje en mm): baja con el consumo y sube con la lluvia y el riego. Por debajo de la línea de trazos la planta empieza a sufrir; ` +
    `la franja sombreada son los días con estrés. ${t.diasEstres ? `Hubo ${t.diasEstres} días con estrés.` : "No hubo días con estrés."}`;
  pintarTablaBalance(res);
  $("bl-res").hidden = false;
  dibujarBalance();
}

function pintarTablaBalance(res) {
  const meses = new Map();
  for (const x of res.dias) {
    const k = x.fecha.slice(0, 7), m = meses.get(k) || { et0: 0, etc: 0, eta: 0, lluvia: 0, riego: 0, estres: 0 };
    m.et0 += x.et0; m.etc += x.etc; m.eta += x.eta; m.lluvia += x.lluvia; m.riego += x.riego; m.estres += x.ks < 0.999 ? 1 : 0;
    meses.set(k, m);
  }
  const td = v => `<td>${fmt(v, 0)}</td>`;
  $("bl-tabla").innerHTML = `<table><thead><tr><th>Mes</th><th>ET0</th><th>ETc</th><th>Consumo</th><th>Lluvia</th><th>Riego neto</th><th>Días estrés</th></tr></thead><tbody>` +
    [...meses].map(([k, m]) => `<tr><td>${MESES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}</td>${td(m.et0)}${td(m.etc)}${td(m.eta)}${td(m.lluvia)}${td(m.riego)}${td(m.estres)}</tr>`).join("") +
    `</tbody></table><p class="nota">Todo en mm salvo los días.</p>`;
}

/** Gráfico de un solo eje (mm): agua útil (línea), umbral (trazos), lluvia y riego (barras), estrés (franjas). */
function dibujarBalance(resaltar = -1) {
  if (!E.balance) return;
  const cv = $("bl-grafico"), dias = E.balance.res.dias, n = dias.length;
  const ancho = cv.clientWidth || 320, alto = 220, ppp = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(ancho * ppp)) { cv.width = Math.round(ancho * ppp); cv.height = Math.round(alto * ppp); }
  const g = cv.getContext("2d"), css = getComputedStyle($("balance"));
  const color = v => css.getPropertyValue(v).trim();
  g.setTransform(ppp, 0, 0, ppp, 0, 0); g.clearRect(0, 0, ancho, alto);
  const m = { i: 34, d: 8, a: 10, b: 22 }, w = ancho - m.i - m.d, h = alto - m.a - m.b;
  const tope = Math.max(10, ...dias.map(x => x.adt), ...dias.map(x => x.efectiva + x.riego));
  const paso = tope > 150 ? 50 : tope > 60 ? 25 : 10, yMax = Math.ceil(tope / paso) * paso;
  const X = i => m.i + (i + 0.5) * w / n, Y = v => m.a + h * (1 - v / yMax), bw = Math.max(1, w / n - 1);
  g.font = "11px system-ui, sans-serif"; g.textBaseline = "middle"; g.textAlign = "right";
  for (let v = 0; v <= yMax; v += paso) {                                   // rejilla discreta
    g.strokeStyle = color("--linea"); g.lineWidth = 1; g.beginPath(); g.moveTo(m.i, Y(v) + 0.5); g.lineTo(m.i + w, Y(v) + 0.5); g.stroke();
    g.fillStyle = color("--tenue"); g.fillText(String(v), m.i - 5, Y(v));
  }
  g.fillStyle = color("--estres");
  dias.forEach((x, i) => { if (x.ks < 0.999) g.fillRect(m.i + i * w / n, m.a, Math.ceil(w / n), h); });
  g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = color("--tenue");
  let ultimaEtiqueta = -Infinity;
  dias.forEach((x, i) => {
    if (!(x.fecha.endsWith("-01") || (i === 0 && Number(x.fecha.slice(8, 10)) < 20))) return;
    const px = Math.min(m.i + w - 12, Math.max(m.i + 12, X(i)));
    if (px - ultimaEtiqueta < 28) return;                                  // sin etiquetas montadas
    g.fillText(MESES[Number(x.fecha.slice(5, 7)) - 1], px, m.a + h + 6); ultimaEtiqueta = px;
  });
  for (const [k, c] of [["efectiva", "--lluvia"], ["riego", "--riegoc"]]) {           // barras desde la base, 2 px redondeados arriba
    g.fillStyle = color(c);
    let base = k === "riego" ? "efectiva" : null;
    dias.forEach((x, i) => {
      const v = x[k]; if (!(v > 0.05)) return;
      const y0 = base ? Y(x[base]) : Y(0), y1 = base ? Y(x[base] + v) : Y(v);
      g.beginPath(); g.roundRect(X(i) - bw / 2, y1, bw, Math.max(1, y0 - y1), [Math.min(2, bw / 2), Math.min(2, bw / 2), 0, 0]); g.fill();
    });
  }
  g.setLineDash([5, 4]); g.strokeStyle = color("--tenue"); g.lineWidth = 1.5; g.beginPath();
  dias.forEach((x, i) => { const y = Y(x.adt - x.afa); i ? g.lineTo(X(i), y) : g.moveTo(X(i), y); }); g.stroke(); g.setLineDash([]);
  g.strokeStyle = color("--tinta"); g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
  dias.forEach((x, i) => { const y = Y(x.adt - x.dr); i ? g.lineTo(X(i), y) : g.moveTo(X(i), y); }); g.stroke();
  if (resaltar >= 0) {
    const x = dias[resaltar];
    g.strokeStyle = color("--tenue"); g.lineWidth = 1; g.beginPath(); g.moveTo(X(resaltar) + 0.5, m.a); g.lineTo(X(resaltar) + 0.5, m.a + h); g.stroke();
    g.fillStyle = color("--hoja"); g.strokeStyle = color("--tinta"); g.lineWidth = 2;
    g.beginPath(); g.arc(X(resaltar), Y(x.adt - x.dr), 4.5, 0, 2 * Math.PI); g.fill(); g.stroke();
  }
  E.balance.ejes = { X, m, w, n };
}

function tipBalance(ev) {
  if (!E.balance || !E.balance.ejes) return;
  const cv = $("bl-grafico"), caja = cv.getBoundingClientRect(), { m, w, n } = E.balance.ejes;
  const px = ev.clientX - caja.left, i = Math.floor((px - m.i) / w * n);
  const tip = $("bl-tip");
  if (i < 0 || i >= n) { tip.hidden = true; dibujarBalance(); return; }
  const x = E.balance.res.dias[i];
  dibujarBalance(i);
  tip.innerHTML = `<b>${fechaCorta(x.fecha)}</b><br>Agua útil ${fmt(x.adt - x.dr, 0)} de ${fmt(x.adt, 0)} mm<br>Consumo ${fmt(x.eta, 1)} mm (Kc ${fmt(x.kc, 2)})` +
    (x.lluvia ? `<br>Lluvia ${fmt(x.lluvia, 1)} mm` : "") + (x.riego ? `<br>Riego ${fmt(x.riego, 1)} mm netos` : "") + (x.ks < 0.999 ? `<br>Estrés: rinde al ${fmt(x.ks * 100, 0)} %` : "");
  tip.hidden = false;
  const tw = tip.offsetWidth, left = px + 12 + tw > caja.width ? px - 12 - tw : px + 12;
  tip.style.left = `${Math.max(0, left)}px`;
}

/* ───────── Vista sencilla o profesional, «Tu plan» y opiniones ───────── */

const CLAVE_VISTA = "terreno-vista";
function leerVista() {
  const url = new URLSearchParams(location.search).get("vista");
  if (url === "pro" || url === "sencillo") return url;
  try { return localStorage.getItem(CLAVE_VISTA) === "pro" ? "pro" : "sencillo"; } catch { return "sencillo"; }
}
/** Sencillo: solo lo que decide un agricultor (sistema, marco, presión, cultivo, motor, precios). Profesional: todo. */
function ponerVista(v, guardar = true) {
  v = v === "pro" ? "pro" : "sencillo";
  document.body.classList.toggle("t-sencillo", v === "sencillo");
  for (const b of document.querySelectorAll("#modo-vista [data-modo]")) b.setAttribute("aria-pressed", String(b.dataset.modo === v));
  if (guardar) try { localStorage.setItem(CLAVE_VISTA, v); } catch { /* sin almacenamiento */ }
}

/** Resumen en lenguaje llano de todo lo calculado; se rehace tras cada cálculo. */
function pintarPlan() {
  const r = E.riego;
  $("plan").hidden = !r;
  if (!r) return;
  const bal = E.balance, b = E.bombeo, eco = E.ultimaEconomia;
  const c = AS.conclusiones(ASI.r || {}, { sistema: r.tipo, m: r.metricas, t: bal ? bal.res.totales : null, ha: bal ? bal.inst.superficie : G.area(E.anillo) / 1e4,
    L: r.L, cultivo: bal ? bal.cultivo.nombre.toLowerCase() : "", bombeo: b ? { motor: b.motor, electrico: b.electrico, diesel: b.diesel } : null, eco });
  const falta = [!bal && "cuánta agua pide la campaña", !b && (ASI.r || {}).origen !== "comunidad" && "el coste de bombear", !eco && "lo que cuesta al año"].filter(Boolean);
  const li = (t, clase) => { const x = document.createElement("li"); x.textContent = t; if (clase) x.className = clase; return x; };
  $("plan-lista").replaceChildren(...c.mensajes.map(t => li(t)), ...(falta.length ? [li(`Falta calcular ${falta.length > 1 ? falta.slice(0, -1).join(", ") + " y " + falta.at(-1) : falta[0]}.`)] : []));
  $("plan-rec").replaceChildren(...c.recomendaciones.map(t => li(t)));
  $("plan-rec-tit").hidden = !c.recomendaciones.length;
  $("plan-estado").textContent = falta.length ? "A medias" : "Completo";
  $("plan-todo").hidden = !falta.length;
}

/** «Calcular lo que falta»: balance, bombeo y economía con lo que haya en la página. */
async function planTodo() {
  if (!E.riego || $("plan-todo").disabled) return;
  $("plan-todo").disabled = true;
  try {
    if (!E.balance) await calcularBalance();
    if (E.balance && !E.bombeo && (ASI.r || {}).origen !== "comunidad") await calcularBombeo();
    if (E.balance) await calcularEconomia();
  } finally { $("plan-todo").disabled = false; pintarPlan(); }
}

function pasoActual() { return E.ultimaEconomia ? "economia" : E.bombeo ? "bombeo" : E.balance ? "balance" : E.riego ? "riego" : E.anillo ? "parcela" : "inicio"; }

function abrirOpinion() {
  $("op-estado").textContent = ""; $("op-copia").hidden = true; $("op-enviar").disabled = false;
  if (!$("op-cultivo").value && ASI.r && ASI.r.cultivo && BL.CULTIVOS[ASI.r.cultivo]) $("op-cultivo").value = BL.CULTIVOS[ASI.r.cultivo].nombre;
  if (!$("op-sistema").value && E.riego) $("op-sistema").value = E.riego.tipo;
  if (!$("op-ha").value && E.anillo) $("op-ha").value = String(Math.round(G.area(E.anillo) / 1e4));
  if (typeof $("opinion").showModal === "function") $("opinion").showModal(); else $("opinion").setAttribute("open", "");
}
function cerrarOpinion() { if (typeof $("opinion").close === "function") $("opinion").close(); else $("opinion").removeAttribute("open"); }

async function enviarOpinion() {
  const val = document.querySelector('input[name="op-val"]:checked');
  const cuerpo = {
    valoracion: val ? Number(val.value) : null, util: $("op-util").value.trim(), mejorar: $("op-mejorar").value.trim(),
    perfil: { cultivo: $("op-cultivo").value.trim(), sistema: $("op-sistema").value, ha: $("op-ha").value === "" ? null : Number($("op-ha").value), comarca: $("op-comarca").value.trim() },
    permiteContacto: $("op-permite").checked, contacto: $("op-permite").checked ? $("op-contacto").value.trim() : "",
    vista: document.body.classList.contains("t-sencillo") ? "sencillo" : "pro", pantalla: `${innerWidth}×${innerHeight}`, paso: pasoActual(),
  };
  if (!cuerpo.valoracion && !cuerpo.util && !cuerpo.mejorar) { $("op-estado").textContent = "Pon una valoración o escribe algo."; return; }
  const copiar = motivo => {
    $("op-estado").textContent = `${motivo} Cópialo y mándanoslo por el mismo canal por el que te llegó la clave:`;
    $("op-copia").value = [`Valoración: ${cuerpo.valoracion || "—"}/5`, `Me sirve: ${cuerpo.util || "—"}`, `Mejoraría: ${cuerpo.mejorar || "—"}`,
      `Cultivo: ${cuerpo.perfil.cultivo || "—"} · riego: ${cuerpo.perfil.sistema || "—"} · ${cuerpo.perfil.ha ?? "—"} ha · ${cuerpo.perfil.comarca || "—"}`].join("\n");
    $("op-copia").hidden = false; $("op-copia").select();
  };
  if (E.simulado || typeof E.proveedor.opinar !== "function") { copiar("En el modo de prueba sin clave no se puede enviar."); return; }
  $("op-enviar").disabled = true; $("op-estado").textContent = "Enviando…";
  try {
    await E.proveedor.opinar(cuerpo);
    $("op-estado").textContent = "¡Recibido, gracias! Lo leemos todo.";
    for (const id of ["op-util", "op-mejorar"]) $(id).value = "";
    if (val) val.checked = false;
    setTimeout(cerrarOpinion, 1500);
  } catch (e) {
    $("op-enviar").disabled = false;
    if (e instanceof ErrorClave) { cerrarOpinion(); volverAlAcceso(); return; }
    if (e.estado === 400 || e.estado === 429) { $("op-estado").textContent = e.message; return; }
    copiar(`No se ha podido enviar (${e.message}).`);
  }
}

/* ───────── Sesión ───────── */

function volverAlAcceso() {
  cerrar3d(); borrarClave();
  $("app").hidden = true; $("acceso").hidden = false; $("salir").hidden = true; $("modo-datos").hidden = true; $("as-abrir").hidden = true; $("op-abrir").hidden = true; $("asistente").hidden = true;
  $("acceso-error").textContent = "La contraseña ya no es válida. Vuelve a escribirla.";
}

/* ───────── Eventos ───────── */

function conectar() {
  $("acceso").addEventListener("submit", ev => { ev.preventDefault(); entrar($("clave").value, $("recordar").checked); });
  $("simulado").addEventListener("click", () => arrancar(new ProveedorSimulado(), true));
  $("salir").addEventListener("click", () => { borrarClave(); location.reload(); });
  $("b-dibujar").addEventListener("click", empezarDibujo);
  $("b-sigpac").addEventListener("click", () => ponerModo(E.modo === "sigpac" ? "nada" : "sigpac"));
  $("b-deshacer").addEventListener("click", () => { E.borrador.pop(); pintarBorrador(); });
  $("b-cancelar").addEventListener("click", cancelarDibujo);
  $("b-terminar").addEventListener("click", terminarDibujo);
  $("b-ubicacion").addEventListener("click", () => {
    if (!navigator.geolocation) return estado("Este navegador no da la ubicación.");
    estado("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(p => { mapa.setView([p.coords.latitude, p.coords.longitude], 17); estado(""); },
      () => estado("No se pudo obtener la ubicación (permiso denegado o sin señal)."), { enableHighAccuracy: true, timeout: 10000 });
  });
  $("f-ref").addEventListener("submit", ev => {
    ev.preventDefault();
    const ref = $("ref").value.trim();
    if (!/^\d{1,2}([\s:\-/.]+\d{1,5}){6}$/.test(ref)) return error("Escribe las 7 cifras de la referencia: provincia:municipio:agregado:zona:polígono:parcela:recinto.");
    traerRecinto(() => E.proveedor.recintoPorReferencia(ref));
  });
  $("b-simular").addEventListener("click", () => { error(""); analizar(true); });
  $("b-3d").addEventListener("click", () => abrir3d(false));
  $("b-volver").addEventListener("click", cerrar3d);
  $("b-camara").addEventListener("click", () => E.visor && E.visor.reiniciarCamara());
  $("b-lluvia").addEventListener("click", () => marcarLluvia(!(E.visor && E.visor.lluvia)));
  $("b-vaciar").addEventListener("click", () => E.visor && E.visor.vaciarAgua());
  $("r-intensidad").addEventListener("input", ev => { if (E.visor) E.visor.intensidad = ev.target.value; });
  $("r-velocidad").addEventListener("input", ev => { if (E.visor) E.visor.velocidad = ev.target.value; });
  $("r-exag").addEventListener("input", ev => { if (E.visor) { E.visor.exageracion = ev.target.value; $("o-exag").textContent = `${fmt(E.visor.exageracion)}×`; } });
  document.querySelectorAll("[data-color]").forEach(b => b.addEventListener("click", () => {
    E.color = b.dataset.color;
    document.querySelectorAll("[data-color]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    pintarCapas();
  }));
  for (const id of ["c-curvas", "c-drenaje", "c-bajos", "s-paso"]) $(id).addEventListener("change", pintarCapas);
  $("c-nivel").addEventListener("change", () => { $("fila-nivel").hidden = $("nota-nivel").hidden = !$("c-nivel").checked; pintarCapas(); });
  let espera = 0;
  const pronto = () => { clearTimeout(espera); espera = setTimeout(pintarCapas, 60); };
  $("r-nivel").addEventListener("input", pronto);
  $("r-opacidad").addEventListener("input", () => capaCalor && capaCalor.eachLayer(l => l.setOpacity(Number($("r-opacidad").value))));
  document.addEventListener("keydown", ev => {
    if (E.modo === "dibujo" && ev.key === "Escape") cancelarDibujo();
    else if (E.modo === "dibujo" && ev.key === "Enter") terminarDibujo();
    else if (E.modo === "dibujo" && (ev.key === "Backspace" || (ev.key === "z" && (ev.ctrlKey || ev.metaKey)))) { ev.preventDefault(); E.borrador.pop(); pintarBorrador(); }
    else if ((E.modo === "sigpac" || E.modo === "toma") && ev.key === "Escape") { ponerModo("nada"); estado(""); }
  });
  window.addEventListener("pagehide", cerrarVisor);
  poblarRiego();
  $("rg-tipo").addEventListener("change", cambiarTipoRiego);
  $("rg-gotero").addEventListener("change", cambiarGotero);
  $("rg-red-mat").addEventListener("change", llenarRed);
  $("f-riego").addEventListener("submit", ev => { ev.preventDefault(); simularRiego(); });
  $("rg-toma").addEventListener("click", () => ponerModo(E.modo === "toma" ? "nada" : "toma"));
  $("rg-ang").addEventListener("input", () => { $("rg-ang-o").textContent = `${$("rg-ang").value}°`; });
  $("rg-3d").addEventListener("click", () => abrir3d(true));
  $("rg-quitar").addEventListener("click", quitarRiego);
  $("rg-regulador").addEventListener("change", mostrarRegulada);
  poblarBalance();
  poblarDiseno();
  $("su-buscar").addEventListener("click", buscarSuelo);
  $("f-bombeo").addEventListener("submit", ev => { ev.preventDefault(); calcularBombeo(); });
  $("f-otros").addEventListener("submit", ev => { ev.preventDefault(); calcularOtros(); });
  $("f-calidad").addEventListener("submit", ev => { ev.preventDefault(); calcularCalidad(); });
  $("f-eval").addEventListener("submit", ev => { ev.preventDefault(); calcularEvaluacion(); });
  $("f-eco").addEventListener("submit", ev => { ev.preventDefault(); calcularEconomia(); });
  $("as-abrir").addEventListener("click", asAbrir);
  $("as-cerrar").addEventListener("click", asCerrar);
  $("as-atras").addEventListener("click", asAtras);
  $("as-reiniciar").addEventListener("click", asReiniciar);
  $("as-form").addEventListener("submit", ev => { ev.preventDefault(); const v = $("as-texto").value.trim(); if (!v) return; $("as-texto").value = ""; asResponder(v); });
  $("asistente").addEventListener("keydown", ev => { if (ev.key === "Escape") asCerrar(); });
  $("pr-guardar").addEventListener("click", guardarProyecto);
  $("pr-exportar").addEventListener("click", () => { if (E.anillo) descargar(nombreFichero("json"), JSON.stringify(proyectoActual(), null, 1), "application/json"); });
  $("pr-importar").addEventListener("change", async ev => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = "";
    if (!f) return;
    if (f.size > 5e6) { error("El fichero es demasiado grande para ser un proyecto."); return; }
    try { await cargarProyecto(JSON.parse(await f.text())); } catch (e) { error(`No se pudo abrir el proyecto: ${e.message}`); }
  });
  $("pr-cargar").addEventListener("click", async () => {
    const p = leerProyectos()[Number($("pr-lista").value)];
    if (p) try { await cargarProyecto(p); } catch (e) { error(`No se pudo cargar: ${e.message}`); }
  });
  $("pr-borrar").addEventListener("click", () => {
    const i = Number($("pr-lista").value), v = leerProyectos();
    if (!v[i]) return;
    const nombre = v[i].nombre; v.splice(i, 1);
    try { localStorage.setItem(CLAVE_PROYECTOS, JSON.stringify(v)); } catch { /* nada */ }
    listarProyectos(); prEstado(`Borrado «${nombre}» de este navegador.`);
  });
  $("pr-memoria").addEventListener("click", memoria);
  $("pr-geojson").addEventListener("click", () => exportar("geojson"));
  $("pr-kml").addEventListener("click", () => exportar("kml"));
  $("pr-dxf").addEventListener("click", () => exportar("dxf"));
  $("f-cuaderno").addEventListener("submit", ev => { ev.preventDefault(); apuntarRiego(); });
  $("cu-tabla").addEventListener("click", ev => {
    const b = ev.target.closest("[data-borrar]");
    if (!b) return;
    const v = leerCuaderno(); v.splice(Number(b.dataset.borrar), 1);
    if (guardarCuaderno(v)) pintarCuaderno();
  });
  $("cu-csv").addEventListener("click", () => { if (E.anillo) descargar(nombreFichero("csv").replace(/\.csv$/, "-cuaderno.csv"), EN.csvCuaderno(leerCuaderno(), { superficie: G.area(E.anillo) / 1e4 }), "text/csv"); });
  $("ev-tipo").addEventListener("change", () => {
    document.querySelectorAll("[data-ev]").forEach(g => { g.hidden = g.dataset.ev !== $("ev-tipo").value; });
    $("ev-res").hidden = true;
  });
  $("ev-aplicar").addEventListener("click", () => {
    if (!E.calibracion) return;
    E.factorKc = E.calibracion.factor; E.cultivoKc = claveCultivoActual(); $("ev-aplicar").hidden = true;
    if (E.balance) calcularBalance();
  });
  $("ot-sistema").addEventListener("change", () => {
    const v = $("ot-sistema").value === "tablar" ? "surcos" : $("ot-sistema").value;
    document.querySelectorAll("[data-ot]").forEach(g => { g.hidden = g.dataset.ot !== v; });
    $("ot-res").hidden = true;
  });
  $("rg-viento-zona").addEventListener("click", vientoZona);
  $("rg-pviento-zona").addEventListener("click", vientoZona);
  $("bl-semana").addEventListener("click", semanaRiego);
  ponerVista(leerVista(), false);
  $("modo-vista").addEventListener("click", ev => { const b = ev.target.closest("[data-modo]"); if (b) ponerVista(b.dataset.modo); });
  $("plan-todo").addEventListener("click", planTodo);
  $("plan-semana").addEventListener("click", async () => { await semanaRiego(); if (!$("bl-semana-res").hidden) $("bl-semana-res").scrollIntoView({ behavior: "smooth", block: "center" }); });
  $("plan-memoria").addEventListener("click", memoria);
  $("op-abrir").addEventListener("click", abrirOpinion);
  $("op-cerrar").addEventListener("click", cerrarOpinion);
  $("op-permite").addEventListener("change", () => { $("op-contacto-fila").hidden = !$("op-permite").checked; });
  $("f-opinion").addEventListener("submit", ev => { ev.preventDefault(); enviarOpinion(); });
  $("bl-anos").addEventListener("click", añosAnteriores);
  $("f-suelo").addEventListener("submit", ev => { ev.preventDefault(); calcularSuelo(); });
  $("dz-cultivo").addEventListener("change", camposDiseno);
  $("rg-tipo").addEventListener("change", camposDiseno);
  $("f-diseno").addEventListener("submit", ev => { ev.preventDefault(); calcularDiseno(); });
  $("dz-aplicar").addEventListener("click", aplicarDiseno);
  $("dz-grafico").addEventListener("pointermove", tipDiseno);
  $("dz-grafico").addEventListener("pointerleave", () => { $("dz-tip").hidden = true; dibujarDiseno(); });
  window.addEventListener("resize", () => dibujarDiseno());
  $("bl-cultivo").addEventListener("change", siembraPorDefecto);
  $("f-balance").addEventListener("submit", ev => { ev.preventDefault(); calcularBalance(); });
  $("bl-grafico").addEventListener("pointermove", tipBalance);
  $("bl-grafico").addEventListener("pointerleave", () => { $("bl-tip").hidden = true; dibujarBalance(); });
  window.addEventListener("resize", () => dibujarBalance());
  $("rg-ajustar").addEventListener("click", () => { if (E.analisis) { ajustarPivot(); if (E.riego) simularRiego(); } });
}

conectar();
const guardada = leerClave();
if (guardada) entrar(guardada, false); else $("acceso").hidden = false;
