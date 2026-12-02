/* Proveedores de datos topográficos. Los dos cumplen el mismo contrato:
     recintoEnPunto(lon, lat)            → Promise<Recinto[]>
     recintoPorReferencia("pr:mu:ag:zo:po:pa:re") → Promise<Recinto[]>
     elevacion(caja, cols, rows)         → Promise<Rejilla>   { cols, rows, caja:[w,s,e,n], alturas:(number|null)[], fuente, simulado }
     ortofoto(caja, ancho, alto)         → Promise<Blob|null>
     clima(lon, lat, desde, hasta)       → Promise<{ fechas, et0, lluvia, fuente, simulado }>   ET0 FAO-56 y lluvia diarias
     historico(lon, lat, años)           → lo mismo para los últimos años completos
     pvgis(lon, lat)                     → { Ed: kWh/kWp·día por mes, anual, inclinacion }
     viento(lon, lat)                    → { dia:{mediana,p75}, noche:{mediana,p75}, hacia } (m/s a 2 m)
     prevision(lon, lat)                 → { fechas, et0, lluvia, vientoMax }: 10 días pasados y 7 previstos
     suelo(lon, lat)                     → Promise<{ disponible, capas:[{desde,hasta,arena,arcilla,mo,grava}], fuente }>
   - ProveedorReal: SIGPAC (FEGA) y MDT/PNOA (IGN) a través de /api/terreno, con la contraseña del panel.
   - ProveedorSimulado: relieve determinista inventado para probar sin red. Todo lo que devuelve lleva simulado: true. */

import { climaTipico, climaVariable } from "./balance.js";

const API = "/api/terreno";

export class ErrorClave extends Error {}

export class ProveedorReal {
  constructor(clave) { this.clave = clave; this.nombre = "real"; }

  async pedir(params, comoBlob = false, senal) {
    const r = await fetch(`${API}?${new URLSearchParams(params)}`, { headers: { authorization: "Bearer " + this.clave }, cache: "no-store", signal: senal });
    if (r.status === 401) throw new ErrorClave("Contraseña incorrecta");
    if (r.headers.get("x-terreno-acceso")) this.acceso = r.headers.get("x-terreno-acceso");
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const e = new Error(j.error || `Error ${r.status}`);
      e.detalle = j.detalle; e.estado = r.status;
      throw e;
    }
    return comoBlob ? r.blob() : r.json();
  }

  async recintoEnPunto(lon, lat) { return (await this.pedir({ accion: "recinto", lon: lon.toFixed(7), lat: lat.toFixed(7) })).recintos || []; }
  async recintoPorReferencia(ref) { return (await this.pedir({ accion: "referencia", ref })).recintos || []; }
  async pvgis(lon, lat) { return this.pedir({ accion: "pvgis", lon: lon.toFixed(3), lat: lat.toFixed(3) }); }
  async viento(lon, lat) { return this.pedir({ accion: "viento", lon: lon.toFixed(3), lat: lat.toFixed(3) }); }
  async prevision(lon, lat) { return this.pedir({ accion: "prevision", lon: lon.toFixed(3), lat: lat.toFixed(3) }); }
  async suelo(lon, lat) { return this.pedir({ accion: "suelo", lon: lon.toFixed(5), lat: lat.toFixed(5) }); }
  async historico(lon, lat, anos) { return { ...(await this.pedir({ accion: "historico", lon: lon.toFixed(3), lat: lat.toFixed(3), anos })), simulado: false }; }
  async clima(lon, lat, desde, hasta) { return { ...(await this.pedir({ accion: "clima", lon: lon.toFixed(4), lat: lat.toFixed(4), desde, hasta })), simulado: false }; }

  async elevacion(caja, cols, rows, senal) {
    const j = await this.pedir({ accion: "mdt", caja: caja.map(v => v.toFixed(7)).join(","), cols, rows }, false, senal);
    if (!Array.isArray(j.alturas) || j.alturas.length !== j.cols * j.rows) throw new Error("Malla de elevación corrupta");
    return { ...j, simulado: false };
  }

  async ortofoto(caja, ancho, alto, senal) {
    try { return await this.pedir({ accion: "orto", caja: caja.map(v => v.toFixed(7)).join(","), ancho, alto }, true, senal); }
    catch (e) { if (e.name === "AbortError" || e instanceof ErrorClave) throw e; return null; }
  }

  /** Manda una opinión al buzón (solo la leen los dueños). Lanza un Error con .estado si no se guarda. */
  async opinar(cuerpo) {
    const r = await fetch(`${API}?accion=opinion`, { method: "POST", headers: { authorization: "Bearer " + this.clave, "content-type": "application/json" }, body: JSON.stringify(cuerpo), cache: "no-store" });
    if (r.status === 401) throw new ErrorClave("Contraseña incorrecta");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { estado: r.status });
    return j;
  }

  /** Comprueba la contraseña con una consulta barata (un punto en Valladolid). */
  async comprobar() {
    await this.recintoEnPunto(-4.7245, 41.6523).catch(e => {
      if (e instanceof ErrorClave) throw e;
      if (e.estado === 503) throw new Error(e.message + ": en Vercel, marca «Preview» en esa variable y vuelve a desplegar.");
    });
  }
}

/* ───────── Relieve de respaldo (pruebas y desarrollo) ───────── */

function semilla(caja) {
  let h = 2166136261;
  for (const c of caja.map(v => Math.round(v * 1e4)).join(",")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function azar(n) { n = Math.imul(n ^ (n >>> 15), 2246822507); n = Math.imul(n ^ (n >>> 13), 3266489909); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function ruido(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const v = (a, b) => azar(s + a * 374761393 + b * 668265263);
  const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  return (v(xi, yi) * (1 - u) + v(xi + 1, yi) * u) * (1 - w) + (v(xi, yi + 1) * (1 - u) + v(xi + 1, yi + 1) * u) * w;
}

export class ProveedorSimulado {
  constructor() { this.nombre = "simulado"; }

  async recintoEnPunto(lon, lat) {
    const d = 0.0012;
    return [{ ref: { provincia: 0, municipio: 0, agregado: 0, zona: 0, poligono: 0, parcela: 0, recinto: 0 }, uso: "SIM", superficie: null,
      pendiente: null, altitud: null, regadio: null, simulado: true,
      anillo: [[lon - d, lat - d * 0.7], [lon + d * 1.1, lat - d * 0.8], [lon + d * 0.9, lat + d * 0.75], [lon - d * 0.8, lat + d * 0.6]] }];
  }
  async recintoPorReferencia() { throw new Error("La búsqueda por referencia necesita los datos reales de SIGPAC."); }

  async elevacion(caja, cols, rows) {
    const s = semilla(caja), alturas = new Array(cols * rows);
    const ang = azar(s) * Math.PI * 2, base = 720 + azar(s + 1) * 180;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i / cols, y = j / rows;
      const pendiente = (Math.cos(ang) * x + Math.sin(ang) * y) * 18;
      const vaguada = -9 * Math.exp(-(((x - 0.5) * Math.cos(ang + 1) + (y - 0.5) * Math.sin(ang + 1)) ** 2) / 0.02);
      const lomas = 10 * ruido(x * 3, y * 3, s) + 4 * ruido(x * 7, y * 7, s + 7) + 1.2 * ruido(x * 17, y * 17, s + 13);
      alturas[j * cols + i] = Math.round((base + pendiente + vaguada + lomas) * 100) / 100;
    }
    return { cols, rows, caja, alturas, fuente: "Relieve SIMULADO (no son datos reales)", simulado: true };
  }

  async ortofoto() { return null; }
  async clima(lon, lat, desde, hasta) { return { ...climaTipico(desde, hasta), simulado: true }; }
  async historico(lon, lat, anos) { return climaVariable(anos); }
  async pvgis() { return { Ed: [2.7, 3.8, 4.3, 4.6, 5.0, 5.1, 5.4, 5.4, 4.9, 4.0, 3.0, 2.6], anual: 1550, inclinacion: 36, fuente: "Producción inventada (modo simulado)" }; }
  async viento() { return { dia: { mediana: 2.6, p75: 3.6 }, noche: { mediana: 1.2, p75: 1.8 }, hacia: 135, periodo: "veranos inventados", fuente: "Viento inventado (modo simulado)" }; }
  async prevision() {
    const hoy = new Date(), fechas = [], et0 = [], lluvia = [], vientoMax = [];
    for (let k = -10; k < 7; k++) { const f = new Date(hoy.getTime() + k * 864e5).toISOString().slice(0, 10); const t = climaTipico(f, f);
      fechas.push(f); et0.push(t.et0[0]); lluvia.push(k === 3 ? 6 : 0); vientoMax.push(4); }
    return { fechas, et0, lluvia, vientoMax, fuente: "Previsión inventada (modo simulado)", simulado: true };
  }
  async suelo() {
    const capa = (desde, hasta, arena, arcilla, mo, grava) => ({ desde, hasta, arena, arcilla, mo, grava });
    return { disponible: true, simulado: true, fuente: "Suelo inventado (modo simulado)",
      capas: [capa(0, 5, 42, 19, 2.1, 6), capa(5, 15, 42, 20, 1.8, 6), capa(15, 30, 40, 22, 1.4, 8), capa(30, 60, 38, 26, 0.9, 10), capa(60, 100, 36, 28, 0.6, 12)] };
  }
}
