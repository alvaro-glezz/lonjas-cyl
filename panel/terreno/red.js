/* Red de riego por niveles: principal → terciaria de cada sector → laterales.

   - Pérdidas: Darcy-Weisbach con el factor de fricción de Colebrook-White (Swamee-Jain como arranque y tres iteraciones),
     agua a 20 °C (ν = 1,01·10⁻⁶ m²/s), rugosidad absoluta PVC 0,0015 mm y PE 0,007 mm. Piezas especiales de la red
     (codos, tes, válvulas de sector): +10 % de la fricción. Cabezal (filtros, contador, válvula, fertirrigación): pérdida
     fija que da el usuario.
   - Sectores (turnos): laterales contiguos en el sentido de la terciaria, con el caudal repartido por igual entre turnos
     y ninguno por encima del caudal disponible. Solo riega un sector cada vez: la principal lleva el caudal de ese sector.
   - Terciaria: se alimenta en el punto más cercano a la toma y reparte hacia los dos lados; la pérdida se calcula tramo a
     tramo con el caudal real que queda aguas abajo.
   - Tolerancia de presiones en la subunidad (Keller-Karmeli; Pizarro): Δq ≤ 10 % → ΔH ≤ (0,1/x)·Hn (0,2·Hn en aspersión);
     en autocompensantes, todo el sector dentro del rango de compensación.
   - Golpe de ariete: celeridad de Allievi a = 1425/√(1 + K·D/(E·e)); cierre brusco ΔH = a·v/g (Joukowsky) y cierre lento
     ΔH = 2·L·v/(g·T) (Michaud). Comparado con el PN de la tubería.
   - Ventosas: en los puntos altos del perfil de la principal y, como mínimo, cada 500 m. */

const G = 9.81, NU = 1.01e-6, K_AGUA = 2.1e9;

/** Tuberías: diámetro exterior (mm), interior (mm), espesor (mm) y precio orientativo (€/m, solo tubo, 2026, sin IVA). */
export const TUBERIAS = {
  pvc: { nombre: "PVC-U PN10 (UNE-EN 1452)", rugosidad: 0.0015, E: 3.0e9, pn: 10, vida: 30, tubos: [
    { dn: 63, di: 57.0, e: 3.0, precio: 2.6 }, { dn: 75, di: 67.8, e: 3.6, precio: 3.4 }, { dn: 90, di: 81.4, e: 4.3, precio: 4.8 },
    { dn: 110, di: 101.6, e: 4.2, precio: 6.4 }, { dn: 125, di: 115.4, e: 4.8, precio: 8.2 }, { dn: 140, di: 129.2, e: 5.4, precio: 10.3 },
    { dn: 160, di: 147.6, e: 6.2, precio: 13.4 }, { dn: 200, di: 184.6, e: 7.7, precio: 20.8 }, { dn: 250, di: 230.8, e: 9.6, precio: 32.5 },
    { dn: 315, di: 290.8, e: 12.1, precio: 51.0 }] },
  pe: { nombre: "PE100 PN10 (SDR 17)", rugosidad: 0.007, E: 1.0e9, pn: 10, vida: 30, tubos: [
    { dn: 40, di: 35.2, e: 2.4, precio: 1.5 }, { dn: 50, di: 44.0, e: 3.0, precio: 2.3 }, { dn: 63, di: 55.4, e: 3.8, precio: 3.6 },
    { dn: 75, di: 66.0, e: 4.5, precio: 5.0 }, { dn: 90, di: 79.2, e: 5.4, precio: 7.2 }, { dn: 110, di: 96.8, e: 6.6, precio: 10.6 },
    { dn: 125, di: 110.2, e: 7.4, precio: 13.5 }, { dn: 160, di: 141.0, e: 9.5, precio: 22.0 }] },
  // Aluminio extruido de enganche rápido (coberturas móviles y tuberías generales en superficie): pared 1,7 mm, tubos de 6 m,
  // 0–10 bar (catálogos españoles). Rugosidad EQUIVALENTE 0,2 mm: reproduce el C = 120 de Hazen-Williams del aluminio con
  // acoplamientos (incluye la pérdida de cada acople). E = 70 GPa: más rígido que el plástico, más golpe de ariete.
  aluminio: { nombre: "Aluminio de enganche rápido (tubos de 6 m)", rugosidad: 0.2, E: 70e9, pn: 10, vida: 20, movil: true, tubos: [
    { dn: 50, di: 46.6, e: 1.7, precio: 7.0 }, { dn: 70, di: 66.6, e: 1.7, precio: 9.5 }, { dn: 89, di: 85.6, e: 1.7, precio: 12.0 },
    { dn: 108, di: 104.6, e: 1.7, precio: 15.0 }, { dn: 133, di: 129.6, e: 1.7, precio: 20.0 }, { dn: 159, di: 155.6, e: 1.7, precio: 26.0 }] },
};
export const V_MAX = 1.5;

/** Factor de recuperación del capital: anualidad de 1 € invertido a interés i durante n años. */
export const frc = (i, n) => (i <= 0 ? 1 / n : (i * (1 + i) ** n) / ((1 + i) ** n - 1));                                                       // m/s recomendado en principal y terciarias

/** Factor de fricción de Colebrook-White: arranca con Swamee-Jain y se refina con tres iteraciones (error < 0,01 %); laminar 64/Re. */
export function factorFriccion(Re, rugosidadMm, diMm) {
  if (Re < 2000) return 64 / Math.max(Re, 1);
  const eD = rugosidadMm / diMm;
  let x = -2 * Math.log10(eD / 3.7 + 5.74 / Re ** 0.9);                         // x = 1/√f con Swamee-Jain
  for (let i = 0; i < 3; i++) x = -2 * Math.log10(eD / 3.7 + 2.51 * x / Re);
  return 1 / (x * x);
}
/** Pérdida por fricción (m) de un caudal Q (m³/h) en L metros de tubería de diámetro interior di (mm). */
export function perdidaDW(Q, L, diMm, rugosidadMm) {
  if (!(Q > 0) || !(L > 0)) return 0;
  const D = diMm / 1000, v = Q / 3600 / (Math.PI * D * D / 4), Re = v * D / NU;
  return factorFriccion(Re, rugosidadMm, diMm) * L / D * v * v / (2 * G);
}
export const velocidad = (Q, diMm) => Q / 3600 / (Math.PI * (diMm / 1000) ** 2 / 4);

/**
 * Sectores de riego: reparte los laterales (ordenados por su posición a lo largo de la terciaria) en grupos contiguos
 * de caudal parecido. laterales: [{ pos (m), Q (m³/h) }]. Devuelve índices por sector.
 */
export function sectorizar(laterales, Qdisp) {
  const orden = laterales.map((l, i) => i).sort((a, b) => laterales[a].pos - laterales[b].pos);
  const total = laterales.reduce((s, l) => s + l.Q, 0);
  let turnos = Qdisp > 0 ? Math.max(1, Math.ceil(total / Qdisp - 1e-9)) : 1;
  for (; turnos <= laterales.length; turnos++) {
    const objetivo = total / turnos, grupos = Array.from({ length: turnos }, () => []);
    let acum = 0;
    for (const i of orden) {
      const medio = acum + laterales[i].Q / 2;
      grupos[Math.min(turnos - 1, Math.floor(medio / objetivo))].push(i);
      acum += laterales[i].Q;
    }
    const llenos = grupos.filter(g => g.length);
    if (!(Qdisp > 0) || llenos.every(g => g.reduce((s, i) => s + laterales[i].Q, 0) <= Qdisp * (1 + 1e-9))) return llenos;
  }
  return orden.map(i => [i]);
}

/**
 * Pérdidas en una terciaria alimentada en `entrada` (m a lo largo de ella) con salidas [{ pos, Q }]: tramo a tramo hacia
 * cada lado con el caudal que queda aguas abajo. Devuelve la pérdida (m) hasta cada salida y el caudal de entrada.
 */
export function perdidasTerciaria(salidas, entrada, diMm, rugosidadMm, singulares = 1.1) {
  const hf = new Float64Array(salidas.length);
  for (const lado of [1, -1]) {
    const idx = salidas.map((s, i) => i).filter(i => (salidas[i].pos - entrada) * lado >= 0 && (lado === 1 || salidas[i].pos !== entrada))
      .sort((a, b) => (salidas[a].pos - salidas[b].pos) * lado);
    let aguas = idx.reduce((s, i) => s + salidas[i].Q, 0), p = entrada, h = 0;
    for (const i of idx) {
      h += singulares * perdidaDW(aguas, Math.abs(salidas[i].pos - p), diMm, rugosidadMm);
      hf[i] = h; aguas -= salidas[i].Q; p = salidas[i].pos;
    }
  }
  return hf;
}

/** Tolerancia de presión (m) de una subunidad para el emisor: Δq 10 % (aspersión 20 % de Hn); autocompensantes, su rango. */
export function toleranciaSubunidad(emisor) {
  if (emisor.pc) return Math.max(0, emisor.hmax - emisor.hmin) * 0.8;
  const x = emisor.x ?? 0.5, hn = emisor.hn ?? emisor.Hn;
  return x > 0 ? Math.min(0.2, 0.1 / x) * hn : Infinity;
}

/** Celeridad de la onda (m/s) en una tubería de material `mat` (TUBERIAS) y tubo t. */
export function celeridad(mat, t) {
  return 1425 / Math.sqrt(1 + K_AGUA / mat.E * t.di / t.e);
}
/** Sobrepresión por golpe de ariete (m): cierre en T s de una tubería de L m con velocidad v. */
export function golpeAriete(mat, t, L, v, T) {
  const a = celeridad(mat, t), critico = 2 * L / a;
  const brusco = a * v / G, lento = 2 * L * v / (G * Math.max(T, 1e-3));
  return { a, tCritico: critico, sobrepresion: T <= critico ? brusco : Math.min(brusco, lento), brusco };
}

/** Puntos altos de un perfil [{ d, z }] donde poner ventosas (más 1 cada 500 m como mínimo). */
export function ventosas(perfil, salto = 0.5) {
  const res = [];
  for (let i = 1; i < perfil.length - 1; i++) {
    let izq = -Infinity, der = -Infinity;
    for (let j = i - 1; j >= 0 && perfil[i].d - perfil[j].d <= 60; j--) izq = Math.max(izq, perfil[j].z);
    for (let j = i + 1; j < perfil.length && perfil[j].d - perfil[i].d <= 60; j++) der = Math.max(der, perfil[j].z);
    if (perfil[i].z >= izq && perfil[i].z >= der && (perfil[i].z - Math.min(perfil[i - 1].z, perfil[i + 1].z) > 0 || i === 1)) {
      const bajada = Math.min(perfil[i].z - Math.min(...perfil.slice(Math.max(0, i - 6), i).map(p => p.z)),
        perfil[i].z - Math.min(...perfil.slice(i + 1, i + 7).map(p => p.z)));
      if (bajada >= salto) res.push({ d: perfil[i].d, z: perfil[i].z, lon: perfil[i].lon, lat: perfil[i].lat, motivo: "punto alto" });
    }
  }
  const total = perfil.at(-1).d;
  for (let d = 500; d < total; d += 500) {
    if (res.some(v => Math.abs(v.d - d) < 250)) continue;
    const p = perfil.reduce((m, x) => (Math.abs(x.d - d) < Math.abs(m.d - d) ? x : m), perfil[0]);
    res.push({ d, z: p.z, lon: p.lon, lat: p.lat, motivo: "cada 500 m" });
  }
  return res.sort((a, b) => a.d - b.d);
}

/** El tubo más pequeño de un material cuya velocidad con Q (m³/h) no pasa de vMax. */
export function tuboPorVelocidad(mat, Q, vMax = V_MAX) {
  return mat.tubos.find(t => velocidad(Q, t.di) <= vMax) || mat.tubos.at(-1);
}
export const siguienteTubo = (mat, t) => mat.tubos[mat.tubos.indexOf(t) + 1] || null;
