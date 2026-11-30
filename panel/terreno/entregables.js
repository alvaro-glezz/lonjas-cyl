/* Entregables: exportación del proyecto (GeoJSON, KML, DXF en UTM ETRS89), cuaderno de riegos (CSV) y proyectos guardados.

   - UTM: proyección transversa de Mercator con las series de Krüger hasta n⁴ (precisión submilimétrica en la zona), elipsoide
     GRS80 (ETRS89). La zona se elige por la longitud del centro de la parcela y se usa la misma para todo el dibujo.
   - DXF: formato R12 en ASCII (lo abren AutoCAD, QGIS, LibreCAD, BricsCAD), con una capa por elemento.
   - Capas que entran: { parcela [[lon,lat]], toma [lon,lat], puntos [{ lon, lat, capa, props }], lineas [{ coords [[lon,lat]],
     capa, props }], poligonos [{ coords, capa, props }] }. */

/* ───────── UTM (ETRS89 / GRS80) ───────── */

const A_GRS80 = 6378137, F_GRS80 = 1 / 298.257222101, K0 = 0.9996;

export const zonaUTM = lon => Math.floor((lon + 180) / 6) + 1;

/** Geográficas (grados) → UTM { x, y, zona } en la zona dada (o la que toque). Hemisferio norte. */
export function utm(lon, lat, zona = zonaUTM(lon)) {
  const n = F_GRS80 / (2 - F_GRS80), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  const A = A_GRS80 / (1 + n) * (1 + n2 / 4 + n4 / 64);
  const al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
  const lam0 = ((zona - 1) * 6 - 180 + 3) * Math.PI / 180, phi = lat * Math.PI / 180, dl = lon * Math.PI / 180 - lam0;
  const e = 2 * Math.sqrt(n) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 4; j++) { x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return { x: 500000 + K0 * A * x, y: K0 * A * y, zona };
}

/* ───────── GeoJSON ───────── */

const cerrar = c => (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1]) ? [...c, c[0]] : c);
const r7 = v => Math.round(v * 1e7) / 1e7;
const pt = p => [r7(p[0]), r7(p[1])];

export function geojson(capas, meta = {}) {
  const f = [];
  if (capas.parcela) f.push({ type: "Feature", properties: { capa: "parcela", ...meta }, geometry: { type: "Polygon", coordinates: [cerrar(capas.parcela).map(pt)] } });
  if (capas.toma) f.push({ type: "Feature", properties: { capa: "toma" }, geometry: { type: "Point", coordinates: pt(capas.toma) } });
  for (const p of capas.poligonos || []) f.push({ type: "Feature", properties: { capa: p.capa, ...p.props }, geometry: { type: "Polygon", coordinates: [cerrar(p.coords).map(pt)] } });
  for (const l of capas.lineas || []) if (l.coords.length > 1) f.push({ type: "Feature", properties: { capa: l.capa, ...l.props }, geometry: { type: "LineString", coordinates: l.coords.map(pt) } });
  for (const p of capas.puntos || []) f.push({ type: "Feature", properties: { capa: p.capa, ...p.props }, geometry: { type: "Point", coordinates: pt([p.lon, p.lat]) } });
  return { type: "FeatureCollection", name: meta.nombre || "riego", features: f };
}

/* ───────── KML ───────── */

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const COLORES_KML = { parcela: "ff2f7d1f", toma: "ffb56f1f", principal: "ff111111", ventosa: "ffffffff", aspersor: "ff4b9d2a", pivot: "ffb56f1f" };

export function kml(capas, meta = {}) {
  const c = p => `${r7(p[0])},${r7(p[1])},0`;
  const desc = props => (props && Object.keys(props).length ? `<description>${esc(Object.entries(props).map(([k, v]) => `${k}: ${v}`).join("; "))}</description>` : "");
  const estilo = (id, color, ancho = 2, relleno = false) => `<Style id="${id}"><LineStyle><color>${color}</color><width>${ancho}</width></LineStyle><PolyStyle><fill>${relleno ? 1 : 0}</fill><color>40${color.slice(2)}</color></PolyStyle><IconStyle><color>${color}</color><scale>0.6</scale></IconStyle></Style>`;
  const capasUsadas = new Set(["parcela", "toma", ...(capas.lineas || []).map(l => l.capa), ...(capas.puntos || []).map(p => p.capa), ...(capas.poligonos || []).map(p => p.capa)]);
  const est = [...capasUsadas].map(k => estilo(k, COLORES_KML[k] || (k.startsWith("sector") ? ["ffb56f1f", "ff0f41c2", "ff3d8015", "ffed3a7c", "ff0953b4", "ff74e00e", "ff3c12be", "ff0f7c4d"][Number(k.replace(/\D/g, "")) % 8 || 0] : "ff666666"), k === "principal" ? 3 : 2, k === "parcela")).join("");
  const pm = [];
  if (capas.parcela) pm.push(`<Placemark><name>${esc(meta.nombre || "Parcela")}</name><styleUrl>#parcela</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${cerrar(capas.parcela).map(c).join(" ")}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
  if (capas.toma) pm.push(`<Placemark><name>Toma</name><styleUrl>#toma</styleUrl><Point><coordinates>${c(capas.toma)}</coordinates></Point></Placemark>`);
  for (const p of capas.poligonos || []) pm.push(`<Placemark><name>${esc(p.props?.nombre || p.capa)}</name>${desc(p.props)}<styleUrl>#${p.capa}</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${cerrar(p.coords).map(c).join(" ")}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
  for (const l of capas.lineas || []) if (l.coords.length > 1) pm.push(`<Placemark><name>${esc(l.props?.nombre || l.capa)}</name>${desc(l.props)}<styleUrl>#${l.capa}</styleUrl><LineString><tessellate>1</tessellate><coordinates>${l.coords.map(c).join(" ")}</coordinates></LineString></Placemark>`);
  const grupos = {};
  for (const p of capas.puntos || []) (grupos[p.capa] ||= []).push(`<Placemark>${desc(p.props)}<styleUrl>#${p.capa}</styleUrl><Point><coordinates>${c([p.lon, p.lat])}</coordinates></Point></Placemark>`);
  const carpetas = Object.entries(grupos).map(([k, v]) => `<Folder><name>${esc(k)}</name>${v.join("")}</Folder>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(meta.nombre || "Riego")}</name>${est}${pm.join("")}${carpetas}</Document></kml>\n`;
}

/* ───────── DXF R12 ───────── */

/** Colores ACI por capa. */
const ACI = { PARCELA: 3, TOMA: 5, PRINCIPAL: 7, VENTOSAS: 7, ASPERSORES: 3, PIVOT: 5, EMISORES: 3 };

export function dxf(capas, meta = {}) {
  const centro = capas.parcela ? capas.parcela.reduce((a, p) => [a[0] + p[0] / capas.parcela.length, a[1] + p[1] / capas.parcela.length], [0, 0]) : capas.toma;
  const zona = zonaUTM(centro[0]), u = p => utm(p[0], p[1], zona);
  const out = [], g = (code, v) => out.push(String(code), typeof v === "number" ? v.toFixed(3) : String(v));
  const nombreCapa = k => k.toUpperCase().replace(/[^A-Z0-9_]/g, "_").replace(/^ASPERSOR$/, "ASPERSORES").replace(/^VENTOSA$/, "VENTOSAS");
  const usadas = new Set(["PARCELA", "TEXTOS"]);
  if (capas.toma) usadas.add("TOMA");
  for (const x of [...(capas.lineas || []).filter(l => l.coords.length > 1), ...(capas.puntos || []), ...(capas.poligonos || [])]) usadas.add(nombreCapa(x.capa));
  // cabecera y capas
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, usadas.size);
  let i = 0;
  for (const k of usadas) { g(0, "LAYER"); g(2, k); g(70, 0); g(62, ACI[k] || (k.startsWith("SECTOR") ? 1 + (Number(k.replace(/\D/g, "")) % 6) : 8 + (i++ % 2))); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const poli = (coords, capa, cerrada) => {
    g(0, "POLYLINE"); g(8, capa); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, cerrada ? 1 : 0);
    for (const p of coords) { const q = u(p); g(0, "VERTEX"); g(8, capa); g(10, q.x); g(20, q.y); g(30, 0); }
    g(0, "SEQEND"); g(8, capa);
  };
  const punto = (p, capa, radio) => { const q = u(p); g(0, "CIRCLE"); g(8, capa); g(10, q.x); g(20, q.y); g(30, 0); g(40, radio); };
  const texto = (p, capa, t, alto = 2) => { const q = u(p); g(0, "TEXT"); g(8, capa); g(10, q.x); g(20, q.y); g(30, 0); g(40, alto); g(1, String(t).replace(/[^\x20-\x7E]/g, c => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u", ñ: "n", Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ñ: "N", "·": "-", "³": "3", "²": "2" }[c] || "?"))); };
  if (capas.parcela) { poli(capas.parcela, "PARCELA", true); texto(centro, "TEXTOS", meta.nombre || "Parcela", 4); }
  if (capas.toma) { punto(capas.toma, "TOMA", 1.5); texto(capas.toma, "TEXTOS", "Toma", 2); }
  for (const p of capas.poligonos || []) poli(p.coords, nombreCapa(p.capa), true);
  for (const l of capas.lineas || []) if (l.coords.length > 1) poli(l.coords, nombreCapa(l.capa), false);
  for (const p of capas.puntos || []) punto([p.lon, p.lat], nombreCapa(p.capa), p.capa === "aspersor" ? 0.5 : 1);
  g(0, "ENDSEC"); g(0, "EOF");
  return { texto: out.join("\r\n") + "\r\n", zona, epsg: 25800 + zona };
}

/* ───────── Cuaderno de riegos ───────── */

/** Identificador estable de una parcela por su contorno (djb2 sobre las coordenadas redondeadas a ~1 m). */
export function idParcela(anillo) {
  const s = anillo.map(p => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(";");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * Riegos del cuaderno → mm brutos por día en toda la superficie (para el balance). Cada registro: { fecha, m3, ha (regadas),
 * horas, nota }. Se reparte el volumen del día sobre la superficie total: el balance es de la parcela entera.
 */
export function riegosPorDia(registros, superficie) {
  const d = {};
  for (const r of registros) if (r.m3 > 0) d[r.fecha] = (d[r.fecha] || 0) + r.m3 / (10 * superficie);
  return d;
}

/** CSV con separador «;» y coma decimal (lo abre bien Excel en español). */
export function csvCuaderno(registros, meta = {}) {
  const n = v => (v == null || v === "" ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [["Fecha", "Sector o zona", "Superficie regada (ha)", "Horas", "Volumen (m3)", "Lamina (mm)", "Nota"].join(";")];
  for (const r of [...registros].sort((a, b) => a.fecha.localeCompare(b.fecha)))
    filas.push([r.fecha, q(r.sector || ""), n(r.ha), n(r.horas), n(r.m3), n(r.ha > 0 ? r.m3 / (10 * r.ha) : null), q(r.nota || "")].join(";"));
  const total = registros.reduce((s, r) => s + (r.m3 || 0), 0);
  filas.push(["Total", "", "", n(registros.reduce((s, r) => s + (r.horas || 0), 0)), n(total), meta.superficie ? n(total / (10 * meta.superficie)) : "", ""].join(";"));
  return "﻿" + filas.join("\r\n") + "\r\n";
}

/** Valida y normaliza un registro del cuaderno. */
export function registroValido(r) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha || "")) throw new Error("Pon la fecha del riego.");
  if (!(r.m3 > 0)) throw new Error("Pon los metros cúbicos del contador (lectura final − inicial).");
  if (!(r.ha > 0)) throw new Error("Pon la superficie regada en ese riego.");
  return { fecha: r.fecha, sector: String(r.sector || "").slice(0, 40), ha: r.ha, horas: r.horas > 0 ? r.horas : null, m3: r.m3, nota: String(r.nota || "").slice(0, 120) };
}

/* ───────── Proyectos ───────── */

export const VERSION_PROYECTO = 1;

/** Comprueba un proyecto leído de un fichero o del almacenamiento. */
export function proyectoValido(p) {
  if (!p || typeof p !== "object" || p.version !== VERSION_PROYECTO) throw new Error("No es un proyecto de esta herramienta (o es de otra versión).");
  if (!Array.isArray(p.anillo) || p.anillo.length < 3 || !p.anillo.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)))
    throw new Error("El proyecto no trae un contorno de parcela válido.");
  if (p.anillo.some(([lon, lat]) => lon < -20 || lon > 6 || lat < 27 || lat > 45)) throw new Error("La parcela del proyecto está fuera de España.");
  if (p.campos && typeof p.campos !== "object") throw new Error("Campos del proyecto no válidos.");
  return p;
}
