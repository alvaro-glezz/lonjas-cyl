/* Terreno y drenaje (EN PRUEBAS, privado): une el mapa (Leaflet), los datos (proveedor.js), el análisis (analisis.js)
   y el visor 3D (visor3d.js). Estado en un único objeto «E»; la interfaz se repinta desde él. */
import * as G from "./geometria.js";
import * as A from "./analisis.js";
import { ProveedorReal, ProveedorSimulado, ErrorClave } from "./proveedor.js";
import { crearVisor, webglDisponible } from "./visor3d.js";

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
};

let mapa, capaPoligono, capaBorrador, capaAsas, capaCalor, capaCurvas, capaDrenaje, capaBajos;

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
  $("acceso").hidden = true; $("app").hidden = false; $("salir").hidden = false;
  $("modo-datos").hidden = false;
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
  mapa.on("click", alTocarMapa);
  estado("Dibuja una zona o toca «⌖ Recinto SIGPAC» y elige una parcela.");
}

async function alTocarMapa(ev) {
  if (E.modo === "dibujo") {
    E.borrador.push([ev.latlng.lng, ev.latlng.lat]);
    pintarBorrador();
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
    const dren = A.drenaje(rejilla, h, masc);
    E.analisis = { rejilla, h, masc, pend, stats, dren, bajos: A.puntosBajos(rejilla, h, masc, dren) };
    const nivel = $("r-nivel");
    nivel.min = stats.min.toFixed(1); nivel.max = stats.max.toFixed(1); nivel.value = (stats.min + stats.desnivel * 0.15).toFixed(1);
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
  $("zona").hidden = !E.anillo; $("capas").hidden = !E.analisis;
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

async function abrir3d() {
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
    E.visor = crearVisor($("visor-lienzo"), { rejilla: a.rejilla, h: a.h, masc: a.masc, textura: lienzo });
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
  $("b-lluvia").textContent = on ? "■ Parar lluvia" : "▶ Empezar lluvia";
}

/* ───────── Sesión ───────── */

function volverAlAcceso() {
  cerrar3d(); borrarClave();
  $("app").hidden = true; $("acceso").hidden = false; $("salir").hidden = true; $("modo-datos").hidden = true;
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
  $("b-3d").addEventListener("click", abrir3d);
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
    else if (E.modo === "sigpac" && ev.key === "Escape") { ponerModo("nada"); estado(""); }
  });
  window.addEventListener("pagehide", cerrarVisor);
}

conectar();
const guardada = leerClave();
if (guardada) entrar(guardada, false); else $("acceso").hidden = false;
