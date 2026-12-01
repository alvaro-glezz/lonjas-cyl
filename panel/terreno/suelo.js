/* Suelo de la parcela: de la textura (arena, arcilla, materia orgánica, piedras) a las propiedades que usan el balance,
   el diseño y el simulador.

   - Agua: Saxton y Rawls (2006), «Soil water characteristic estimates by texture and organic matter for hydrologic
     solutions», SSSAJ 70:1569-1578. θ a −33 kPa (capacidad de campo), −1500 kPa (marchitez), saturación y Ks.
   - Clase textural USDA. Succión del frente húmedo de Green-Ampt por clase (Rawls, Brakensiek y Miller, 1983).
   - Grupo hidrológico (NRCS NEH 630 cap. 7) por la Ks de la capa menos permeable hasta 1 m → número de curva.
   - Infiltración de Green-Ampt con lluvia constante: tiempo de encharcamiento y escorrentía de un riego.
   - Varias capas (las profundidades de SoilGrids) y profundidad útil (roca, suela de labor): el agua útil se integra
     capa a capa hasta las raíces o hasta la profundidad útil. */

export const PROFUNDIDADES = [[0, 5], [5, 15], [15, 30], [30, 60], [60, 100]];   // cm, las de SoilGrids

/** Saxton y Rawls (2006). arena, arcilla en fracción (0–1), mo en %. Devuelve fracciones volumétricas y Ks en mm/h. */
export function saxtonRawls(arena, arcilla, mo, densidad = 1) {
  const S = arena, C = arcilla, OM = Math.min(8, Math.max(0, mo));
  const t1500t = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * S * OM - 0.013 * C * OM + 0.068 * S * C + 0.031;
  const t1500 = t1500t + (0.14 * t1500t - 0.02);
  const t33t = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * S * OM - 0.027 * C * OM + 0.452 * S * C + 0.299;
  const t33 = t33t + (1.283 * t33t * t33t - 0.374 * t33t - 0.015);
  const ts33t = 0.278 * S + 0.034 * C + 0.022 * OM - 0.018 * S * OM - 0.027 * C * OM - 0.584 * S * C + 0.078;
  const ts33 = ts33t + (0.636 * ts33t - 0.107);
  let ts = t33 + ts33 - 0.097 * S + 0.043;
  // fuera del rango de ajuste (arenas casi puras con poca materia orgánica) las ecuaciones dan θ1500 ≤ 0:
  // se acota a valores físicos (marchitez ≥ 0,01, capacidad de campo ≥ marchitez + 0,01, saturación ≥ CC + 0,05)
  let pm = Math.max(0.01, t1500), cc = Math.max(pm + 0.01, t33);
  ts = Math.max(ts, cc + 0.05);
  if (densidad !== 1) {
    // ajuste por compactación (ec. 6–10): densidad = factor sobre la densidad normal (0,9–1,3)
    const rhoN = (1 - ts) * 2.65, rhoDF = rhoN * densidad, tsDF = 1 - rhoDF / 2.65;
    cc = Math.max(pm + 0.01, cc - 0.2 * (ts - tsDF)); ts = Math.max(tsDF, cc + 0.02);
  }
  const B = (Math.log(1500) - Math.log(33)) / (Math.log(cc) - Math.log(pm)), lambda = 1 / B;
  const ks = 1930 * Math.max(0, ts - cc) ** (3 - lambda);
  return { cc, pm, sat: ts, ks, lambda };
}

/** Clase textural USDA (porcentajes). */
export function claseTextural(arena, limo, arcilla) {
  const s = arena, si = limo, c = arcilla;
  if (si + 1.5 * c < 15) return "arenosa";
  if (si + 1.5 * c >= 15 && si + 2 * c < 30) return "arenoso franca";
  if ((c >= 7 && c < 20 && s > 52 && si + 2 * c >= 30) || (c < 7 && si < 50 && si + 2 * c >= 30)) return "franco arenosa";
  if (c >= 7 && c < 27 && si >= 28 && si < 50 && s <= 52) return "franca";
  if ((si >= 50 && c >= 12 && c < 27) || (si >= 50 && si < 80 && c < 12)) return "franco limosa";
  if (si >= 80 && c < 12) return "limosa";
  if (c >= 20 && c < 35 && si < 28 && s > 45) return "franco arcillo arenosa";
  if (c >= 27 && c < 40 && s > 20 && s <= 45) return "franco arcillosa";
  if (c >= 27 && c < 40 && s <= 20) return "franco arcillo limosa";
  if (c >= 35 && s > 45) return "arcillo arenosa";
  if (c >= 40 && si >= 40) return "arcillo limosa";
  return "arcillosa";
}

/** Succión del frente húmedo de Green-Ampt (mm) por clase (Rawls et al., 1983) y clave equivalente de los catálogos simples. */
export const CLASES = {
  "arenosa": { psi: 49.5, clave: "arenoso", rew: 4 },
  "arenoso franca": { psi: 61.3, clave: "arenoso", rew: 5 },
  "franco arenosa": { psi: 110.1, clave: "franco_arenoso", rew: 7 },
  "franca": { psi: 88.9, clave: "franco", rew: 9 },
  "franco limosa": { psi: 166.8, clave: "franco", rew: 10 },
  "limosa": { psi: 166.8, clave: "franco", rew: 10 },
  "franco arcillo arenosa": { psi: 218.5, clave: "franco_arcilloso", rew: 9 },
  "franco arcillosa": { psi: 208.8, clave: "franco_arcilloso", rew: 10 },
  "franco arcillo limosa": { psi: 273.0, clave: "franco_arcilloso", rew: 10 },
  "arcillo arenosa": { psi: 239.0, clave: "arcilloso", rew: 10 },
  "arcillo limosa": { psi: 292.2, clave: "arcilloso", rew: 11 },
  "arcillosa": { psi: 316.3, clave: "arcilloso", rew: 11 },
};

/** Grupo hidrológico por la Ks (mm/h) de la capa menos permeable y número de curva para cultivo en hileras. */
export function grupoHidrologico(ksMin) {
  const g = ksMin > 144 ? "A" : ksMin > 36 ? "B" : ksMin > 3.6 ? "C" : "D";
  return { grupo: g, cn: { A: 67, B: 78, C: 85, D: 89 }[g] };
}

/**
 * Escorrentía (mm) de una aplicación a intensidad constante `r` (mm/h) durante `T` horas sobre un suelo de Green-Ampt
 * (Ks en mm/h, psiDt = succión · déficit de humedad en mm). Mein y Larson (1973) para el encharcamiento.
 */
export function escorrentiaGreenAmpt(r, T, ks, psiDt) {
  const D = r * T;
  if (!(D > 0) || r <= ks) return 0;
  const Fp = ks * psiDt / (r - ks), tp = Fp / r;
  if (tp >= T) return 0;
  // tras encharcar: Ks·(t − tp + t'p) = F − psiDt·ln(1 + F/psiDt), con t'p el tiempo de infiltrar Fp encharcado
  const G = F => F - psiDt * Math.log(1 + F / psiDt);
  const objetivo = ks * (T - tp) + G(Fp);
  let F = Math.max(Fp, ks * T);
  for (let i = 0; i < 60; i++) {
    const f = G(F) - objetivo, d = F / (psiDt + F);         // dG/dF
    const nuevo = Math.max(Fp, F - f / d);
    if (Math.abs(nuevo - F) < 1e-9) { F = nuevo; break; }
    F = nuevo;
  }
  return Math.max(0, D - Math.min(F, D));
}

/**
 * Perfil de suelo a partir de capas.
 * @param {{desde:number, hasta:number, arena:number, arcilla:number, mo:number, grava?:number}[]} capas  cm y %
 * @param {object} [o] { profundidad (m, útil), costra (bool), densidad (factor, 1 = normal), nombre }
 */
export function perfil(capas, o = {}) {
  const prof = Math.min(2, Math.max(0.1, o.profundidad ?? 1.5));
  const cs = capas.map(c => {
    const limo = Math.max(0, 100 - c.arena - c.arcilla);
    const sx = saxtonRawls(c.arena / 100, c.arcilla / 100, c.mo, o.densidad ?? 1);
    const grava = Math.min(0.9, Math.max(0, (c.grava || 0) / 100));
    return { ...c, limo, clase: claseTextural(c.arena, limo, c.arcilla), ...sx, grava,
      au: 1000 * (sx.cc - sx.pm) * (1 - grava) };                            // agua útil, mm por m de suelo
  });
  const arriba = cs.filter(c => c.desde < 15);                                // capa evaporable y superficie: 0–15 cm
  const media = k => arriba.reduce((s, c) => s + c[k] * (Math.min(15, c.hasta) - c.desde), 0) / arriba.reduce((s, c) => s + Math.min(15, c.hasta) - c.desde, 0);
  const sup = cs[0], clase = CLASES[claseTextural(media("arena"), 100 - media("arena") - media("arcilla"), media("arcilla"))];
  const hasta1m = cs.filter(c => c.desde < 100);
  const { grupo, cn } = grupoHidrologico(Math.min(...hasta1m.map(c => c.ks)));
  const ksSup = sup.ks * (o.costra ? 0.5 : 1);
  const thetaInicial = sup.pm + 0.5 * (sup.cc - sup.pm);                     // antes de regar: a media reserva
  return {
    nombre: o.nombre || `De la parcela (${sup.clase})`, capas: cs, profundidad: prof,
    cc: media("cc"), pm: media("pm"), rew: clase.rew, cn, grupo, clave: clase.clave, clase: sup.clase,
    infil: Math.max(1, Math.round(ksSup * 10) / 10),                         // infiltración básica (mm/h) ≈ Ks de la superficie
    ga: { ks: ksSup, psiDt: CLASES[sup.clase].psi * Math.max(0.02, sup.sat - thetaInicial) },
    costra: !!o.costra,
  };
}

/** Agua útil (mm) entre la superficie y `z` metros, capa a capa, sin pasar de la profundidad útil. */
export function aguaUtilHasta(s, z) {
  const tope = Math.min(z, s.profundidad ?? Infinity);
  if (!s.capas) return 1000 * (s.cc - s.pm) * tope;
  let mm = 0;
  for (const c of s.capas) {
    const a = c.desde / 100, b = Math.min(c.hasta / 100, tope);
    if (b > a) mm += c.au * (b - a);
  }
  const ultima = s.capas.at(-1);                                              // por debajo de la última capa se repite
  if (tope > ultima.hasta / 100) mm += ultima.au * (tope - ultima.hasta / 100);
  return mm;
}

/** Perfil homogéneo de una textura típica (cuando no hay datos de la parcela). */
export const TEXTURAS_TIPO = {
  arenoso: { arena: 88, arcilla: 5, mo: 0.8 },
  franco_arenoso: { arena: 65, arcilla: 10, mo: 1.2 },
  franco: { arena: 40, arcilla: 20, mo: 1.8 },
  franco_arcilloso: { arena: 30, arcilla: 34, mo: 2 },
  arcilloso: { arena: 20, arcilla: 50, mo: 2 },
};
