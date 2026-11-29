/* Simulador de riego — fase 1: aspersión en cobertura y goteo (EN PRUEBAS).
   Puro (sin DOM): recibe el polígono, el relieve y la configuración, y devuelve emisores, presiones, caudales,
   lámina aplicada y métricas. Fundamentos y fuentes: documento «riego-investigacion» del proyecto.
   Unidades internas: metros, mca (1 bar = 10,2 mca), l/h y mm/h (1 l/m² = 1 mm). */
import { dentro } from "./geometria.js";

export const BAR = 10.2;

/* ───────── Catálogos orientativos (valores típicos de catálogo; el usuario puede usar «personalizado») ───────── */

export const SUELOS = {
  arenoso: { nombre: "Arenoso", infil: 35 },
  franco_arenoso: { nombre: "Franco arenoso", infil: 25 },
  franco: { nombre: "Franco", infil: 15 },
  franco_arcilloso: { nombre: "Franco arcilloso", infil: 7 },
  arcilloso: { nombre: "Arcilloso", infil: 3 },
};

/** Aspersores: caudal qn (l/h) y radio Rn (m) a la presión nominal pn (bar); rango recomendado [pmin, pmax] (bar). */
export const ASPERSORES = {
  imp44: { nombre: "Impacto 4,4 + 2,4 mm (cobertura típica)", pn: 3.5, qn: 1580, rn: 15.5, pmin: 2.5, pmax: 4.5 },
  imp40: { nombre: "Impacto 4,0 + 2,4 mm", pn: 3.5, qn: 1350, rn: 14.5, pmin: 2.5, pmax: 4.5 },
  imp48: { nombre: "Impacto 4,8 + 2,4 mm", pn: 3.5, qn: 1850, rn: 16.5, pmin: 2.5, pmax: 4.5 },
  imp63: { nombre: "Impacto grande 6,35 mm (marcos amplios)", pn: 3.45, qn: 2790, rn: 18.6, pmin: 2.75, pmax: 4.85 },
  baja44: { nombre: "Baja presión 4,4 mm con deflector", pn: 2.5, qn: 1330, rn: 14.0, pmin: 2.0, pmax: 3.0 },
};

/** Goteros: caudal nominal qn (l/h) a hn (mca); x = exponente; rango [hmin, hmax] mca; cv de fabricación. */
export const GOTEROS = {
  pc16: { nombre: "Autocompensante 1,6 l/h", qn: 1.6, x: 0.02, hn: 10, hmin: 5, hmax: 40, cv: 0.035, pc: true },
  pc22: { nombre: "Autocompensante 2,2 l/h", qn: 2.2, x: 0.02, hn: 10, hmin: 5, hmax: 40, cv: 0.035, pc: true },
  pc40: { nombre: "Autocompensante 4 l/h", qn: 4.0, x: 0.02, hn: 10, hmin: 5, hmax: 40, cv: 0.035, pc: true },
  pc80: { nombre: "Autocompensante 8 l/h", qn: 8.0, x: 0.02, hn: 10, hmin: 5, hmax: 40, cv: 0.04, pc: true },
  nc20: { nombre: "No compensante 2 l/h", qn: 2.0, x: 0.5, hn: 10, hmin: 5, hmax: 25, cv: 0.05, pc: false },
  nc40: { nombre: "No compensante 4 l/h", qn: 4.0, x: 0.5, hn: 10, hmin: 5, hmax: 25, cv: 0.05, pc: false },
};

/** Diámetro interior (mm) de las tuberías de los laterales. */
export const TUBOS = {
  aspersion: { pe32: { nombre: "PE 32 mm", di: 28.0 }, pe40: { nombre: "PE 40 mm", di: 35.2 }, pe50: { nombre: "PE 50 mm", di: 44.0 }, pe63: { nombre: "PE 63 mm", di: 55.4 } },
  goteo: { g16: { nombre: "16 mm", di: 13.8 }, g20: { nombre: "20 mm", di: 17.4 } },
};

/* ───────── Relieve y coordenadas locales ───────── */

/** Proyección local (m) centrada en un punto y lectura de la cota del MDT. */
export function crearContexto(rejilla, h, origen) {
  const [w, s, e, n] = rejilla.caja, lat0 = origen[1] * Math.PI / 180;
  const kx = 111320 * Math.cos(lat0), ky = 110574;
  const aLocal = ([lon, lat]) => [(lon - origen[0]) * kx, (lat - origen[1]) * ky];
  const aGeo = ([x, y]) => [origen[0] + x / kx, origen[1] + y / ky];
  const cota = (lon, lat) => {
    const fi = Math.min(rejilla.cols - 1.001, Math.max(0, (lon - w) / (e - w) * rejilla.cols - 0.5));
    const fj = Math.min(rejilla.rows - 1.001, Math.max(0, (n - lat) / (n - s) * rejilla.rows - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, c = rejilla.cols, k = j * c + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + c] * (1 - u) + h[k + c + 1] * u) * v;
  };
  return { aLocal, aGeo, cota, kx, ky };
}

/* ───────── Trazado de laterales ───────── */

/** Tramos donde la recta p + t·u corta al polígono (en local). Devuelve [[t0, t1], …]. */
function cortes(poly, p, u) {
  const ts = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den;
    const s = ((a[0] - p[0]) * u[1] - (a[1] - p[1]) * u[0]) / den;
    if (s >= 0 && s < 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const r = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 0.5) r.push([ts[i], ts[i + 1]]);
  return r;
}

/**
 * Coloca laterales paralelos (dirección «angulo», grados desde el este, antihorario) cada «sepLineas» m y emisores cada «sepEmisor» m,
 * los parte en tramos de como mucho «lMax» m y decide por dónde entra el agua («alto», «bajo» o «centro»).
 * Devuelve tramos [{ emisores: [{x, y, lon, lat, z, d}], entrada: {lon, lat, z} }] con los emisores ordenados desde la entrada.
 */
export function trazar(anilloGeo, ctx, { angulo = 0, sepLineas, sepEmisor, lMax = 100, tresbolillo = false, alimentacion = "alto", maxEmisores = 200000, agrupar = 1 }) {
  const poly = anilloGeo.map(ctx.aLocal);
  const a = angulo * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)];
  let vmin = Infinity, vmax = -Infinity;
  for (const p of poly) { const pv = p[0] * v[0] + p[1] * v[1]; vmin = Math.min(vmin, pv); vmax = Math.max(vmax, pv); }
  const j0 = Math.ceil((vmin - sepLineas / 2) / sepLineas), j1 = Math.floor((vmax + sepLineas / 2) / sepLineas);
  const lineas = [];
  for (let j = j0; j <= j1; j++) lineas.push(j);
  // muestreo de laterales si hay demasiados emisores (la estadística no cambia y el navegador no se atasca)
  let paso = 1;
  const estimados = lineas.length * (Math.max(...poly.map(p => Math.hypot(...p))) * 2 / (sepEmisor * agrupar));
  if (estimados > maxEmisores) paso = Math.ceil(estimados / maxEmisores);
  const tramos = [];
  let simulados = 0, totalLineas = 0, longitudTotal = 0;
  for (let n = 0; n < lineas.length; n++) {
    const j = lineas[n], off = j * sepLineas, p = [v[0] * off, v[1] * off];
    const shift = tresbolillo && (j & 1) ? 0.5 : 0;
    for (const [t0, t1] of cortes(poly, p, u)) {
      totalLineas++;
      longitudTotal += t1 - t0;
      if (n % paso) continue;
      const len = t1 - t0, m = Math.max(1, Math.ceil(len / lMax)), lt = len / m;
      for (let k = 0; k < m; k++) {
        const a0 = t0 + k * lt, a1 = a0 + lt, emis = [];
        for (let q = Math.ceil(a0 / sepEmisor - shift); ; q += agrupar) {
          const t = (q + shift) * sepEmisor;
          if (t > a1) break;
          if (t < a0) continue;
          const xy = [p[0] + u[0] * t, p[1] + u[1] * t], ll = ctx.aGeo(xy);
          if (!dentro(xy, poly)) continue;
          emis.push({ t, x: xy[0], y: xy[1], lon: ll[0], lat: ll[1], z: ctx.cota(ll[0], ll[1]) });
        }
        if (!emis.length) continue;
        const extremo = t => { const xy = [p[0] + u[0] * t, p[1] + u[1] * t], ll = ctx.aGeo(xy); return { t, lon: ll[0], lat: ll[1], z: ctx.cota(ll[0], ll[1]) }; };
        const A = extremo(a0), B = extremo(a1);
        const ordenar = (desde, lista) => lista.map(e => ({ ...e, d: Math.abs(e.t - desde.t) })).sort((x, y) => x.d - y.d);
        if (alimentacion === "centro" && emis.length > 1) {
          const C = extremo((a0 + a1) / 2);
          const izq = emis.filter(e => e.t < C.t), der = emis.filter(e => e.t >= C.t);
          for (const lado of [izq, der]) if (lado.length) tramos.push({ entrada: C, emisores: ordenar(C, lado), linea: n });
        } else {
          const entra = alimentacion === "bajo" ? (A.z <= B.z ? A : B) : (A.z >= B.z ? A : B);
          tramos.push({ entrada: entra, emisores: ordenar(entra, emis), linea: n });
        }
        simulados += emis.length;
      }
    }
  }
  return { tramos, paso, totalLineas, longitudTotal, simulados, u, v };
}

/* ───────── Hidráulica de un tramo ───────── */

/** Pérdida de carga unitaria (m/m) en tubería de plástico, Blasius: Q en l/h, D en mm. */
export const blasius = (Q, D) => 0.473 * Math.pow(Math.max(Q, 0), 1.75) * Math.pow(D, -4.75);

/**
 * Presión (mca) y caudal (l/h) de cada emisor de un tramo, de la entrada hacia el final.
 * emisor(H) → caudal; H0 = presión en la entrada (mca); di = diámetro interior (mm); mayorar = pérdidas singulares.
 */
export function resolverTramo(tramo, H0, di, emisor, mayorar = 1.15, iter = 6) {
  const e = tramo.emisores, n = e.length, H = new Float64Array(n), q = new Float64Array(n);
  for (let i = 0; i < n; i++) q[i] = emisor(H0);
  for (let it = 0; it < iter; it++) {
    let Q = 0;
    const Qtramo = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) { Q += q[i]; Qtramo[i] = Q; }
    let Hp = H0, zp = tramo.entrada.z, dp = 0;
    for (let i = 0; i < n; i++) {
      const L = e[i].d - dp;
      Hp = Hp - mayorar * blasius(Qtramo[i], di) * L - (e[i].z - zp);
      H[i] = Hp; zp = e[i].z; dp = e[i].d;
    }
    for (let i = 0; i < n; i++) q[i] = 0.5 * q[i] + 0.5 * emisor(H[i]);         // relajación: converge sin oscilar
  }
  const Qin = q.reduce((s, x) => s + x, 0);
  const vel = Qin / 3.6e6 / (Math.PI * (di / 1000) ** 2 / 4);                      // m/s en la entrada
  return { H, q, Qin, vel };
}

/** Presión de entrada (mca) de un tramo: fija si hay regulador; si no, la de la toma corregida por la cota. */
export function presionEntrada(tramo, cfg, toma) {
  return cfg.regulador ? cfg.presion * BAR : cfg.presion * BAR - (tramo.entrada.z - toma.z);
}

/* ───────── Estadística ───────── */

export function cuChristiansen(v) {
  if (!v.length) return NaN;
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  if (m <= 0) return 0;
  return 100 * (1 - v.reduce((s, x) => s + Math.abs(x - m), 0) / (v.length * m));
}
/** Media del cuarto más bajo / media (×100). */
export function duCuarto(v) {
  if (!v.length) return NaN;
  const o = [...v].sort((a, b) => a - b), k = Math.max(1, Math.floor(o.length / 4));
  const m = o.reduce((s, x) => s + x, 0) / o.length;
  return m > 0 ? 100 * (o.slice(0, k).reduce((s, x) => s + x, 0) / k) / m : 0;
}
const percentil = (v, p) => { const o = [...v].sort((a, b) => a - b); return o[Math.min(o.length - 1, Math.max(0, Math.round((o.length - 1) * p)))]; };

/* ───────── Aspersión en cobertura ───────── */

/** Patrón radial normalizado del aspersor según su presión (ρ = r/R entre 0 y 1). */
export function patron(rho, H, asp) {
  if (rho >= 1) return 0;
  const elip = Math.sqrt(1 - rho * rho), tri = 1 - rho;
  const base = 0.55 * elip + 0.45 * tri;
  const hmin = asp.pmin * BAR, hmax = asp.pmax * BAR;
  if (H < hmin) { const s = Math.min(1, (hmin - H) / (0.35 * hmin)); return (1 - s) * base + s * (0.3 * elip + Math.exp(-(((rho - 0.75) / 0.13) ** 2))); }
  if (H > hmax) { const s = Math.min(1, (H - hmax) / (0.35 * hmax)); return (1 - s) * base + s * Math.pow(tri, 1.6); }
  return base;
}
function integralPatron(H, asp) {
  let s = 0;
  const N = 64;
  for (let k = 0; k < N; k++) { const r = (k + 0.5) / N; s += patron(r, H, asp) * 2 * Math.PI * r / N; }
  return s;
}

/** Caudal (l/h) y radio (m) de un aspersor a una presión H (mca). */
export function aspersorA(asp, H) {
  const hn = asp.pn * BAR, Hp = Math.max(0, H);
  const q = asp.qn * Math.sqrt(Hp / hn);
  let r = asp.rn * Math.pow(Math.max(Hp, 0.2 * hn) / hn, 0.17);
  if (Hp > asp.pmax * BAR) r *= 1 - 0.12 * Math.min(1, (Hp - asp.pmax * BAR) / (0.35 * asp.pmax * BAR));
  return { q, r };
}

/** Pérdidas por evaporación y arrastre (%) — calibradas con las medias de cobertura fija del valle del Ebro. */
export const pea = (viento, nocturno) => Math.min(35, nocturno ? 2 + 1.0 * viento : 5 + 2.2 * viento);

/** Separación máxima recomendada (% del diámetro mojado) según viento (guía USDA NRCS 442). */
export function marcoMaximo(viento, tresbolillo) {
  const mph = viento * 2.237;
  const pct = mph <= 1 ? 65 : mph <= 5 ? 60 : mph <= 10 ? 50 : 45;
  return tresbolillo ? pct + 5 : pct;
}

/**
 * Simula una cobertura de aspersión sobre el polígono.
 * cfg: { aspersor, sepLaterales, sepAspersores, tresbolillo, angulo, lMax, alimentacion, tubo, presion (bar), regulador,
 *        viento (m/s), vientoHacia (grados brújula), nocturno, suelo, dosis (mm), toma: [lon, lat] }
 */
export function simularAspersion(anillo, rejilla, h, cfg) {
  const asp = cfg.aspersor, ctx = crearContexto(rejilla, h, cfg.toma);
  const toma = { z: ctx.cota(cfg.toma[0], cfg.toma[1]) };
  const traz = trazar(anillo, ctx, { angulo: cfg.angulo, sepLineas: cfg.sepLaterales, sepEmisor: cfg.sepAspersores, lMax: cfg.lMax,
    tresbolillo: cfg.tresbolillo, alimentacion: cfg.alimentacion, maxEmisores: 20000 });
  if (!traz.tramos.length) throw new Error("No cabe ningún aspersor con ese marco dentro de la zona.");
  const emisor = H => aspersorA(asp, H).q;
  const aspersores = [], avisos = [];
  let peorVariacion = 0, velMax = 0;
  for (const t of traz.tramos) {
    const H0 = presionEntrada(t, cfg, toma);
    const r = resolverTramo(t, H0, cfg.tubo.di, emisor);
    let hmin = Infinity, hmax = -Infinity;
    t.emisores.forEach((e, i) => {
      const { r: R } = aspersorA(asp, r.H[i]);
      aspersores.push({ lon: e.lon, lat: e.lat, x: e.x, y: e.y, z: e.z, H: r.H[i], q: r.q[i], R });
      hmin = Math.min(hmin, r.H[i]); hmax = Math.max(hmax, r.H[i]);
    });
    if (hmax > 0) peorVariacion = Math.max(peorVariacion, (hmax - hmin) / hmax);
    velMax = Math.max(velMax, r.vel);
    t.H0 = H0; t.Qin = r.Qin;
  }
  // lámina aplicada: superposición en una malla fina alineada con el norte
  const poly = anillo.map(ctx.aLocal);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const celda = Math.max(1.5, Math.sqrt((x1 - x0) * (y1 - y0) / 120000));
  const nx = Math.max(2, Math.ceil((x1 - x0) / celda)), ny = Math.max(2, Math.ceil((y1 - y0) / celda));
  const lamina = new Float32Array(nx * ny), dentroM = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (dentro([x0 + (i + 0.5) * celda, y1 - (j + 0.5) * celda], poly)) dentroM[j * nx + i] = 1;
  const V = Math.max(0, cfg.viento || 0), ang = (cfg.vientoHacia || 0) * Math.PI / 180, wv = [Math.sin(ang), Math.cos(ang)];
  const perdida = pea(V, cfg.nocturno) / 100;
  for (const s of aspersores) {
    if (s.q <= 0 || s.R <= 0.5) continue;
    const I = integralPatron(s.H, asp);
    const Rd = s.R * (1 + 0.04 * V), Ru = s.R * Math.max(0.5, 1 - 0.08 * V), Rc = s.R * Math.max(0.6, 1 - 0.05 * V);
    const cx = s.x + wv[0] * 0.07 * V * s.R, cy = s.y + wv[1] * 0.07 * V * s.R;
    const area = ((Rd + Ru) / 2) * Rc, k = s.q * (1 - perdida) / (I * area);
    const Rm = Math.max(Rd, Rc);
    const ia = Math.max(0, Math.floor((cx - Rm - x0) / celda)), ib = Math.min(nx - 1, Math.ceil((cx + Rm - x0) / celda));
    const ja = Math.max(0, Math.floor((y1 - (cy + Rm)) / celda)), jb = Math.min(ny - 1, Math.ceil((y1 - (cy - Rm)) / celda));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const dx = x0 + (i + 0.5) * celda - cx, dy = y1 - (j + 0.5) * celda - cy;
      const a = dx * wv[0] + dy * wv[1], c = -dx * wv[1] + dy * wv[0];
      const rho = Math.hypot(a / (a > 0 ? Rd : Ru), c / Rc);
      if (rho < 1) lamina[j * nx + i] += k * patron(rho, s.H, asp);
    }
  }
  // interior: puntos a más de un marco del borde (en los bordes irían aspersores sectoriales, que no se modelan)
  const borde = Math.max(cfg.sepLaterales, cfg.sepAspersores);
  const distBorde = (x, y) => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey;
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * ex, y - ay - t * ey));
    }
    return d;
  };
  const todos = [], interior = [];
  const pasoMuestra = Math.max(1, Math.round(Math.sqrt(nx * ny / 40000)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!dentroM[k]) continue;
    todos.push(lamina[k]);
    if (i % pasoMuestra === 0 && j % pasoMuestra === 0 && distBorde(x0 + (i + 0.5) * celda, y1 - (j + 0.5) * celda) >= borde) interior.push(lamina[k]);
  }
  const ref = interior.length >= 20 ? interior : todos;
  const media = ref.reduce((s, x) => s + x, 0) / ref.length;
  const infil = cfg.suelo.infil;
  const sobra = todos.filter(x => x > infil).length / todos.length;
  const H = aspersores.map(s => s.H), Q = aspersores.reduce((s, a) => s + a.q, 0);
  const fuera = aspersores.filter(s => s.H < asp.pmin * BAR || s.H > asp.pmax * BAR).length / aspersores.length;
  const diam = 2 * aspersorA(asp, asp.pn * BAR).r, maxPct = marcoMaximo(V, cfg.tresbolillo);
  const pctMarco = 100 * Math.max(cfg.sepLaterales, cfg.sepAspersores) / diam;
  const cu = cuChristiansen(ref), du = duCuarto(ref);
  if (pctMarco > maxPct) avisos.push(`Marco amplio para ese viento: el lado mayor es el ${Math.round(pctMarco)} % del diámetro mojado (máximo recomendado ${maxPct} %).`);
  if (fuera > 0.02) avisos.push(`${Math.round(fuera * 100)} % de los aspersores trabaja fuera de su rango de presión (${asp.pmin}–${asp.pmax} bar).`);
  if (peorVariacion > 0.2) avisos.push(`En algún lateral la presión varía un ${Math.round(peorVariacion * 100)} % (criterio de diseño: ≤ 20 %). Acorta los laterales, sube el diámetro o cambia por dónde entra el agua.`);
  if (sobra > 0.05) avisos.push(`La pluviometría supera la infiltración del suelo (${infil} mm/h) en el ${Math.round(sobra * 100)} % de la parcela: habrá encharcamientos y escorrentía.`);
  if (cu < 75) avisos.push(`Uniformidad baja (CU ${Math.round(cu)} %). Mínimos de referencia: 75 % en cultivos extensivos, 85 % en hortícolas o de alto valor.`);
  if (V > 4) avisos.push("Con más de 4 m/s de viento la uniformidad cae mucho: mejor regar de noche o con menos viento.");
  return {
    tipo: "aspersion", aspersores, tramos: traz.tramos, avisos,
    malla: { x0, y1, celda, nx, ny, lamina, dentro: dentroM }, ctx,
    metricas: {
      n: aspersores.length, laterales: traz.totalLineas, tramos: traz.tramos.length, caudalTotal: Q / 1000,
      presionMin: Math.min(...H) / BAR, presionMax: Math.max(...H) / BAR, presionMedia: H.reduce((s, x) => s + x, 0) / H.length / BAR,
      fueraRango: fuera, variacionMax: peorVariacion, velMax, pluviometria: media, pluvMax: percentil(todos, 0.98),
      cu, du, pea: perdida * 100, infil, sobreInfil: sobra, tiempo: media > 0 ? cfg.dosis / media : Infinity,
      pctMarco, maxPct, interior: ref === interior,
    },
  };
}

/* ───────── Goteo ───────── */

/** Caudal (l/h) de un gotero a la presión H (mca). */
export function goteroA(g, H) {
  if (H <= 0) return 0;
  if (g.pc) return H >= g.hmin ? g.qn * Math.pow(H / g.hn, g.x) : g.qn * Math.pow(g.hmin / g.hn, g.x) * Math.sqrt(H / g.hmin);
  return g.qn * Math.pow(H / g.hn, g.x);
}

/**
 * Simula laterales de goteo sobre el polígono.
 * cfg: { gotero, sepLineas, sepGoteros, angulo, lMax, alimentacion, tubo, presion (bar), regulador, dosis, toma, porPlanta }
 */
export function simularGoteo(anillo, rejilla, h, cfg) {
  const g = cfg.gotero, ctx = crearContexto(rejilla, h, cfg.toma);
  const toma = { z: ctx.cota(cfg.toma[0], cfg.toma[1]) };
  const porLinea = 2 * cfg.lMax / cfg.sepGoteros;
  const agrupar = Math.max(1, Math.ceil(porLinea / 600));                       // tramos muy largos: grupos de goteros contiguos
  const traz = trazar(anillo, ctx, { angulo: cfg.angulo, sepLineas: cfg.sepLineas, sepEmisor: cfg.sepGoteros, lMax: cfg.lMax,
    alimentacion: cfg.alimentacion, maxEmisores: 60000, agrupar });
  if (!traz.tramos.length) throw new Error("No cabe ningún lateral con esa separación dentro de la zona.");
  const emisor = H => goteroA(g, H) * agrupar;
  const avisos = [], caudales = [], presiones = [];
  let peorVarP = 0, peorVarQ = 0, velMax = 0, fuera = 0, total = 0;
  for (const t of traz.tramos) {
    const H0 = presionEntrada(t, cfg, toma);
    const r = resolverTramo(t, H0, cfg.tubo.di, emisor);
    let hmin = Infinity, hmax = -Infinity, qmin = Infinity, qmax = -Infinity;
    t.res = [];
    t.emisores.forEach((e, i) => {
      const q1 = r.q[i] / agrupar;
      caudales.push(q1); presiones.push(r.H[i]); t.res.push(q1);
      hmin = Math.min(hmin, r.H[i]); hmax = Math.max(hmax, r.H[i]); qmin = Math.min(qmin, q1); qmax = Math.max(qmax, q1);
      if (r.H[i] < g.hmin || r.H[i] > g.hmax) fuera++;
      total++;
    });
    if (hmax > 0) peorVarP = Math.max(peorVarP, (hmax - hmin) / hmax);
    if (qmax > 0) peorVarQ = Math.max(peorVarQ, (qmax - qmin) / qmax);
    velMax = Math.max(velMax, r.vel);
    t.H0 = H0; t.Qin = r.Qin;
  }
  const qmed = caudales.reduce((s, x) => s + x, 0) / caudales.length;
  const o = [...caudales].sort((a, b) => a - b), q25 = o.slice(0, Math.max(1, Math.floor(o.length / 4))).reduce((s, x) => s + x, 0) / Math.max(1, Math.floor(o.length / 4));
  const n = Math.max(1, cfg.porPlanta || 1);
  const ue = 100 * (1 - 1.27 * g.cv / Math.sqrt(n)) * q25 / qmed;
  const goterosReales = traz.longitudTotal / cfg.sepGoteros;
  const pluv = qmed / (cfg.sepLineas * cfg.sepGoteros);
  if (peorVarQ > 0.1) avisos.push(`El caudal varía hasta un ${Math.round(peorVarQ * 100)} % dentro de un lateral (criterio de diseño: ≤ 10 %).`);
  if (!g.pc && peorVarP > 0.2) avisos.push(`La presión varía hasta un ${Math.round(peorVarP * 100)} % en un lateral (≤ 20 % con goteros no compensantes).`);
  if (fuera / total > 0.02) avisos.push(`${Math.round(fuera / total * 100)} % de los goteros está fuera de su rango de presión (${(g.hmin / BAR).toFixed(1)}–${(g.hmax / BAR).toFixed(1)} bar).`);
  if (velMax > 1.5) avisos.push(`Velocidad de ${velMax.toFixed(1)} m/s a la entrada de algún lateral (máximo recomendado 1,5 m/s): acorta laterales o usa tubo de 20 mm.`);
  if (ue < 90) avisos.push(`Uniformidad de emisión ${Math.round(ue)} %: en goteo se busca ≥ 90 %.`);
  return {
    tipo: "goteo", tramos: traz.tramos, avisos, ctx, agrupar,
    metricas: {
      goteros: Math.round(goterosReales), simulados: total, laterales: traz.totalLineas, tramos: traz.tramos.length, muestreo: traz.paso,
      caudalTotal: goterosReales * qmed / 1000, qmed, qmin: o[0], qmax: o[o.length - 1], ue, cv: g.cv * 100,
      variacionQ: peorVarQ, variacionP: peorVarP, velMax, presionMin: Math.min(...presiones) / BAR, presionMax: Math.max(...presiones) / BAR,
      fueraRango: fuera / total, pluviometria: pluv, tiempo: pluv > 0 ? cfg.dosis / pluv : Infinity, longitud: traz.longitudTotal,
    },
  };
}

/* ───────── Para la vista 3D: agua por celda del MDT ───────── */

/** Lámina (mm/h) media en cada celda de la rejilla del relieve y fracción que escurre por exceder la infiltración. */
export function aRejilla(res, rejilla, infil, mascara = null) {
  const n = rejilla.cols * rejilla.rows, suma = new Float32Array(n), cuenta = new Uint16Array(n);
  const [w, s, e, nn] = rejilla.caja;
  const celdaDe = (lon, lat) => {
    const i = Math.floor((lon - w) / (e - w) * rejilla.cols), j = Math.floor((nn - lat) / (nn - s) * rejilla.rows);
    return i >= 0 && j >= 0 && i < rejilla.cols && j < rejilla.rows ? j * rejilla.cols + i : -1;
  };
  if (res.tipo === "aspersion") {
    const m = res.malla;
    for (let j = 0; j < m.ny; j++) for (let i = 0; i < m.nx; i++) {
      const k = j * m.nx + i;
      if (!m.dentro[k]) continue;
      const [lon, lat] = res.ctx.aGeo([m.x0 + (i + 0.5) * m.celda, m.y1 - (j + 0.5) * m.celda]);
      const c = celdaDe(lon, lat);
      if (c >= 0) { suma[c] += m.lamina[k]; cuenta[c]++; }
    }
  } else {
    for (const t of res.tramos) t.emisores.forEach((e, i) => { const c = celdaDe(e.lon, e.lat); if (c >= 0) { suma[c] += t.res[i]; cuenta[c]++; } });
  }
  const peso = new Float32Array(n), escorre = new Float32Array(n);
  for (let k = 0; k < n; k++) if (cuenta[k]) peso[k] = suma[k] / cuenta[k];
  if (res.tipo === "goteo" && mascara) {
    // en goteo solo se simulan algunas líneas: se reparte su caudal a las celdas vecinas de la parcela
    const c = rejilla.cols;
    for (let pasada = 0; pasada < 8; pasada++) {
      const prev = peso.slice();
      for (let k = 0; k < n; k++) {
        if (prev[k] > 0 || !mascara[k]) continue;
        let s2 = 0, m2 = 0;
        for (const d of [1, -1, c, -c]) { const v2 = prev[k + d]; if (v2 > 0) { s2 += v2; m2++; } }
        if (m2) peso[k] = s2 / m2;
      }
    }
  }
  for (let k = 0; k < n; k++) escorre[k] = res.tipo === "aspersion" && peso[k] > infil ? (peso[k] - infil) / peso[k] : 0;
  return { peso, escorre };
}
