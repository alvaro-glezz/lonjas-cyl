// Motor 2D de los reels de Lonjas CyL con estética de dibujo animado (canvas 2D, sin librerías).
// Se abre en Chromium sin pantalla desde scraper/dos2d.py:  await montar(spec) -> segundos;  cuadro(t) -> JPEG (dataURL).
// Todo lo que se ve sale del «spec» que prepara Python (cifras reales): aquí no se inventa ningún dato.
// Trazo «a mano»: cada línea tiembla un poco y se vuelve a dibujar 8 veces por segundo (como la animación clásica «a doses»).
"use strict";

const W = 1080, H = 1920, TRANS = 0.45, BOIL = 8;
const lienzo = document.getElementById("lienzo");
const g = lienzo.getContext("2d");

// ---------- estilos (paleta + fondo). Python elige uno distinto cada día ----------
const ESTILOS = {
  papel:    { fondo: "#f6efdf", tinta: "#2b2a26", a1: "#d9902b", a2: "#3f7a52", nota: "#fff3a8", sube: "#2f8a4c", baja: "#c8442f", suave: "#e8dcc0", titulo: "#2b2a26" },
  cuaderno: { fondo: "#fbfbf7", tinta: "#1f2f4a", a1: "#e0563b", a2: "#2c7fb8", nota: "#ffe9a8", sube: "#2e8b57", baja: "#d23c3c", suave: "#cfe0f2", titulo: "#1f2f4a" },
  pizarra:  { fondo: "#26413a", tinta: "#f2f1e8", a1: "#f4cf5a", a2: "#9fd8b5", nota: "#f7e8a0", sube: "#9fe0a8", baja: "#ff9d86", suave: "#36564d", titulo: "#ffffff" },
  noche:    { fondo: "#1b2340", tinta: "#f4f1e6", a1: "#ffc857", a2: "#7fd1c7", nota: "#ffe08a", sube: "#8ee59b", baja: "#ff8a7a", suave: "#2b3660", titulo: "#ffffff" },
  navidad:  { fondo: "#8f1d22", tinta: "#fff8ec", a1: "#ffd166", a2: "#7cc38f", nota: "#fff4d6", sube: "#9fe3a6", baja: "#ffc2b0", suave: "#a83a3e", titulo: "#ffffff" },
  kraft:    { fondo: "#c9a77a", tinta: "#2a2117", a1: "#fff6e3", a2: "#2f5d46", nota: "#fff6c7", sube: "#245f3a", baja: "#9e2f20", suave: "#b8935f", titulo: "#2a2117" },
  menta:    { fondo: "#dff1e7", tinta: "#173b2e", a1: "#ff7a59", a2: "#2a9d8f", nota: "#fffbe0", sube: "#1f8a4c", baja: "#d1452f", suave: "#bfe3cf", titulo: "#173b2e" },
  trigal:   { fondo: "#f3dc94", tinta: "#3a2a12", a1: "#b5522b", a2: "#3f6b2a", nota: "#fff7cf", sube: "#2f7a3c", baja: "#b23a26", suave: "#e6c46f", titulo: "#3a2a12" },
  cielo:    { fondo: "#dcebf7", tinta: "#1d2e44", a1: "#f08a24", a2: "#2f6fa6", nota: "#fff4c2", sube: "#2c8a4f", baja: "#cf3f33", suave: "#bcd6ec", titulo: "#1d2e44" },
  terracota:{ fondo: "#ecbea6", tinta: "#3b1f14", a1: "#8e2c14", a2: "#2f5f4f", nota: "#fff0d2", sube: "#235f3c", baja: "#8f2416", suave: "#dca587", titulo: "#3b1f14" },
  lavanda:  { fondo: "#e8e2f4", tinta: "#2a2340", a1: "#e0702f", a2: "#5b4b9a", nota: "#fff6cc", sube: "#2d8a52", baja: "#c93d36", suave: "#d3c9ea", titulo: "#2a2340" },
  periodico:{ fondo: "#ecebe6", tinta: "#161616", a1: "#c0392b", a2: "#1f4e79", nota: "#fff8c4", sube: "#1e7a3e", baja: "#b52a1f", suave: "#d6d4cc", titulo: "#111111" },
  invierno: { fondo: "#20333f", tinta: "#eef6fb", a1: "#ffd27a", a2: "#8fd3f0", nota: "#f4f0c8", sube: "#9be3ad", baja: "#ff9b8a", suave: "#2f4a5a", titulo: "#ffffff" },
};
let E = ESTILOS.papel, ESTILO = "papel";

// ---------- azar con semilla (el mismo dibujo en cada pasada) ----------
function azar(semilla) {
  let s = (semilla * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
let marcoBoil = 0;
const hash = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const r01 = id => azar(hash(id) + marcoBoil * 7919);          // temblor que cambia 8 veces por segundo
const fijo = id => azar(hash(id));                            // azar que no cambia

const ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
const rebote = p => { p = Math.min(1, Math.max(0, p)); return 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2); };
const tramo = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));

// ---------- trazo a mano ----------
function trazo(pts, { color = E.tinta, ancho = 6, id = "t", temblor = 3, cerrado = false, relleno = null, doble = true } = {}) {
  const rnd = r01(id);
  const lado = () => (rnd() - 0.5) * 2 * temblor;
  const camino = () => {
    g.beginPath();
    const q = pts.map(([x, y]) => [x + lado(), y + lado()]);
    g.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) {
      const [x0, y0] = q[i - 1], [x1, y1] = q[i];
      g.quadraticCurveTo(x0 + (x1 - x0) / 2 + lado(), y0 + (y1 - y0) / 2 + lado(), x1, y1);
    }
    if (cerrado) g.closePath();
  };
  if (relleno) { camino(); g.fillStyle = relleno; g.fill(); }
  g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = color;
  g.lineWidth = ancho; camino(); g.stroke();
  if (doble) { g.lineWidth = Math.max(1.5, ancho * 0.45); camino(); g.stroke(); }
}
function caja(x, y, w, h, o = {}) {
  const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  trazo(densificar(pts, 60), { cerrado: true, ...o });
}
function densificar(pts, paso = 40) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(d / paso));
    for (let k = 1; k <= n; k++) out.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
  }
  return out;
}
function elipse(cx, cy, rx, ry, o = {}) {
  const n = Math.max(14, Math.round((rx + ry) / 9)), pts = [];
  const vuelta = o.vuelta ?? 1;
  for (let i = 0; i <= n * vuelta; i++) { const a = i / n * Math.PI * 2 + (o.giro || 0); pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  trazo(pts, { cerrado: vuelta === 1, ...o });
}
/** Relleno de rotulador: rayas en zigzag dentro de un rectángulo. */
function rayado(x, y, w, h, color, id, { paso = 18, ancho = 9, angulo = 0.9 } = {}) {
  if (w <= 2 || h <= 2) return;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const rnd = r01(id + "r");
  g.strokeStyle = color; g.lineWidth = ancho; g.lineCap = "round";
  g.beginPath();
  const d = w + h;
  for (let k = -h; k < w + paso; k += paso) {
    const j = (rnd() - 0.5) * 6;
    g.moveTo(x + k + j, y + h + 4); g.lineTo(x + k + h * angulo + j, y - 4);
  }
  g.stroke(); g.restore();
  void d;
}
function mancha(x, y, w, h, color, id) {               // fondo plano con borde irregular (como pintura)
  const rnd = fijo(id), pts = [];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, rr = 1 + (rnd() - 0.5) * 0.08;
    pts.push([x + w / 2 + Math.cos(a) * w / 2 * rr * 1.04, y + h / 2 + Math.sin(a) * h / 2 * rr * 1.04]);
  }
  g.save(); g.fillStyle = color;
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  pts.forEach(([px, py]) => g.lineTo(Math.max(x - 8, Math.min(x + w + 8, px)), Math.max(y - 8, Math.min(y + h + 8, py))));
  g.closePath(); g.fill(); g.restore();
}

// ---------- texto ----------
const F_TIT = '"Caveat"', F_TXT = '"Patrick Hand"';
function partir(texto, ancho, fuente) {
  g.font = fuente;
  const out = [];
  for (const par of String(texto ?? "").split("\n")) {
    let l = "";
    for (const p of par.split(/\s+/).filter(Boolean)) {
      const t = l ? l + " " + p : p;
      if (g.measureText(t).width > ancho && l) { out.push(l); l = p; } else l = t;
    }
    out.push(l);
  }
  return out;
}
/** Texto con un leve giro de rotulador. `ver` (0..1) lo va escribiendo letra a letra. */
function rotulo(texto, x, y, { tam = 60, fuente = F_TXT, color = E.tinta, alinear = "left", ver = 1, giro = 0, id = "x", base = "alphabetic", sombra = null } = {}) {
  const s = String(texto ?? "");
  const n = Math.ceil(s.length * Math.min(1, Math.max(0, ver)));
  if (!n) return;
  const rnd = fijo(id);
  g.save(); g.translate(x, y); g.rotate(giro + (rnd() - 0.5) * 0.02);
  g.font = `${fuente === F_TIT ? 700 : 400} ${tam}px ${fuente}`;
  g.textAlign = alinear; g.textBaseline = base;
  if (sombra) { g.fillStyle = sombra; g.fillText(s.slice(0, n), 4, 5); }
  g.fillStyle = color; g.fillText(s.slice(0, n), 0, 0);
  g.restore();
}
function ajustarTam(texto, ancho, tam, fuente, minimo = 30) {
  while (tam > minimo) { g.font = `${fuente === F_TIT ? 700 : 400} ${tam}px ${fuente}`; if (g.measureText(texto).width <= ancho) break; tam -= 2; }
  return tam;
}

// ---------- fondos ----------
function fondo(t) {
  g.fillStyle = E.fondo; g.fillRect(0, 0, W, H);
  const rnd = fijo("fondo" + ESTILO);
  if (ESTILO === "cuaderno") {
    g.strokeStyle = "rgba(44,127,184,.18)"; g.lineWidth = 2;
    for (let y = 60; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = 60; x < W; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    g.strokeStyle = "rgba(224,86,59,.45)"; g.lineWidth = 3; g.beginPath(); g.moveTo(110, 0); g.lineTo(110, H); g.stroke();
  } else if (ESTILO === "pizarra") {
    for (let i = 0; i < 26; i++) {                 // borrones de tiza
      g.fillStyle = `rgba(255,255,255,${0.025 + rnd() * 0.03})`;
      g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 80 + rnd() * 220, 30 + rnd() * 80, rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = "#7a5a3a"; g.lineWidth = 26; g.strokeRect(13, 13, W - 26, H - 26);
  } else if (ESTILO === "noche") {
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * H, b = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.8 + rnd() * 2) + i));
      g.fillStyle = `rgba(255,244,214,${b * 0.8})`; g.beginPath(); g.arc(x, y, 1.5 + rnd() * 2.5, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = "rgba(255,236,170,.9)"; g.beginPath(); g.arc(900, 170, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = E.fondo; g.beginPath(); g.arc(930, 150, 64, 0, Math.PI * 2); g.fill();
  } else if (ESTILO === "navidad") {
    for (let i = 0; i < 70; i++) {                 // nieve que cae
      const x0 = rnd() * W, v = 60 + rnd() * 90, y = (rnd() * H + t * v) % (H + 40) - 20;
      const x = x0 + Math.sin(t * 1.3 + i) * 18, r = 3 + rnd() * 6;
      g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  } else if (ESTILO === "kraft") {
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(60,40,20,${rnd() * 0.12})`; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
  } else if (ESTILO === "menta") {
    g.fillStyle = "rgba(42,157,143,.10)";
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 90 + rnd() * 160, 0, Math.PI * 2); g.fill(); }
  } else if (ESTILO === "trigal") {                // espigas al fondo
    g.strokeStyle = "rgba(150,105,30,.22)"; g.lineWidth = 5;
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = H - rnd() * 520, h = 90 + rnd() * 120, b = Math.sin(t * 1.2 + i) * 8;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + b, y - h / 2, x + b * 2, y - h); g.stroke();
      g.fillStyle = "rgba(170,120,35,.25)"; g.beginPath(); g.ellipse(x + b * 2, y - h - 18, 9, 26, 0, 0, Math.PI * 2); g.fill();
    }
  } else if (ESTILO === "cielo") {                 // nubes que pasan
    g.fillStyle = "rgba(255,255,255,.75)";
    for (let i = 0; i < 6; i++) {
      const x = ((rnd() * W + t * (14 + rnd() * 20)) % (W + 400)) - 200, y = 120 + rnd() * (H - 300);
      [[0, 0, 70], [60, -20, 60], [120, 0, 65], [60, 18, 60]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); });
    }
  } else if (ESTILO === "terracota") {             // baldosas
    g.strokeStyle = "rgba(120,50,25,.16)"; g.lineWidth = 3;
    for (let y = 0; y < H; y += 120) for (let x = (y / 120) % 2 ? -60 : 0; x < W; x += 120) g.strokeRect(x + 6, y + 6, 108, 108);
  } else if (ESTILO === "lavanda") {               // rayas en diagonal
    g.strokeStyle = "rgba(91,75,154,.10)"; g.lineWidth = 22;
    for (let k = -H; k < W; k += 90) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + H, H); g.stroke(); }
  } else if (ESTILO === "periodico") {             // columnas de periódico
    g.fillStyle = "rgba(0,0,0,.05)";
    for (let c = 0; c < 3; c++) for (let y = 80; y < H; y += 28) g.fillRect(60 + c * 330, y, 290 - (rnd() < 0.15 ? 120 : 0), 10);
  } else if (ESTILO === "invierno") {              // escarcha y estrellas quietas
    for (let i = 0; i < 60; i++) {
      const x = rnd() * W, y = rnd() * H, r = 6 + rnd() * 10;
      g.strokeStyle = "rgba(200,230,250,.35)"; g.lineWidth = 2;
      for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + t * 0.2; g.beginPath(); g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke(); }
    }
  } else {
    for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(120,90,40,${rnd() * 0.08})`; g.fillRect(rnd() * W, rnd() * H, 3, 3); }
  }
}
function marca(p) {
  const k = ease(tramo(p, 0, 0.15));
  g.globalAlpha = k;
  rotulo("LONJAS CyL", 70, 190, { tam: 54, fuente: F_TIT, color: E.a2 === "#7fd1c7" || ESTILO === "pizarra" || ESTILO === "navidad" || ESTILO === "invierno" ? E.a1 : E.a2, id: "marca" });
  trazo([[70, 205], [300, 200]], { color: E.a1, ancho: 5, id: "marca-l" });
  g.globalAlpha = 1;
}
function titular(titulo, sub, p, { y = 330 } = {}) {
  const ver = tramo(p, 0.02, 0.18);
  let tam = 104;
  const lineas = partir(titulo, 940, `700 ${tam}px ${F_TIT}`).slice(0, 2);
  lineas.forEach((l, i) => rotulo(l, 70, y + i * 100, { tam, fuente: F_TIT, color: E.titulo, ver: ver * 1.6 - i * 0.5, id: "tit" + i }));
  const yb = y + (lineas.length - 1) * 100 + 26;
  if (ver > 0.4) trazo(densificar([[70, yb], [70 + 600 * ease(tramo(p, 0.08, 0.22)), yb + 6]], 50), { color: E.a1, ancho: 10, id: "subraya", temblor: 2 });
  if (sub) partir(sub, 940, `400 44px ${F_TXT}`).slice(0, 2).forEach((l, i) =>
    rotulo(l, 72, yb + 68 + i * 52, { tam: 44, color: E.tinta, ver: tramo(p, 0.12, 0.26), id: "sub" + i }));
  return yb + 68 + (sub ? 52 * 2 : 0);
}

// Lo que va sobre papel claro (personaje, pósits, bocadillos, carteles) usa siempre tinta oscura, sea cual sea el estilo.
const PAPEL = { tinta: "#2b2a26", sube: "#1f7a3e", baja: "#b3402a", a2: "#2f6b48" };
function sobrePapel(fn) { const antes = E; E = { ...E, ...PAPEL }; try { fn(); } finally { E = antes; } }

// ---------- dibujos ----------
function espiga(x, y, alto, oscila, id, color = E.a1) {
  const tallo = [[x, y], [x + oscila * 0.5, y - alto * 0.5], [x + oscila, y - alto]];
  trazo(tallo, { color: E.a2, ancho: 6, id: id + "t" });
  for (let i = 0; i < 6; i++) {
    const f = 0.55 + i * 0.075, cx = x + oscila * f, cy = y - alto * f;
    elipse(cx - 14, cy, 10, 20, { color, ancho: 4, id: id + "g" + i, relleno: color, giro: -0.6 });
    elipse(cx + 14, cy, 10, 20, { color, ancho: 4, id: id + "h" + i, relleno: color, giro: 0.6 });
  }
}
function sol(cx, cy, r, t, id) {
  elipse(cx, cy, r, r, { color: E.a1, ancho: 8, relleno: E.a1, id });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + t * 0.4;
    trazo([[cx + Math.cos(a) * (r + 18), cy + Math.sin(a) * (r + 18)], [cx + Math.cos(a) * (r + 52), cy + Math.sin(a) * (r + 52)]], { color: E.a1, ancho: 8, id: id + i });
  }
  rotulo("◡", cx, cy + 22, { tam: 60, color: E.tinta, alinear: "center", id: id + "boca" });
  elipse(cx - 18, cy - 10, 5, 7, { color: E.tinta, relleno: E.tinta, ancho: 2, id: id + "o1" });
  elipse(cx + 18, cy - 10, 5, 7, { color: E.tinta, relleno: E.tinta, ancho: 2, id: id + "o2" });
}
function estrella(cx, cy, r, color, id, giro = 0) {
  const pts = [];
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5 + giro, rr = i % 2 ? r * 0.45 : r; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  trazo(pts, { color: E.tinta, relleno: color, ancho: 5, id, cerrado: true });
}
function flechaMano(x, y, dir, tam, id) {
  const color = dir > 0 ? E.sube : dir < 0 ? E.baja : E.tinta;
  if (dir === 0) { trazo([[x - tam / 2, y], [x + tam / 2, y]], { color, ancho: 12, id }); trazo([[x - tam / 2, y + 22], [x + tam / 2, y + 22]], { color, ancho: 12, id: id + "b" }); return; }
  const s = dir > 0 ? -1 : 1;
  trazo([[x, y - s * tam / 2], [x, y + s * tam / 2]], { color, ancho: 12, id });
  trazo([[x - tam * 0.32, y + s * tam * 0.18], [x, y + s * tam / 2], [x + tam * 0.32, y + s * tam * 0.18]], { color, ancho: 12, id: id + "p" });
}
/** El personaje de la marca: un agricultor con gorra (diseño propio). habla 0..1 mueve la boca. */
function paisano(cx, cy, esc, t, { habla = 0, saluda = 0, id = "pa" } = {}) {
  g.save(); g.translate(cx, cy); g.scale(esc, esc);
  const resp = Math.sin(t * 2.2) * 4;
  // cuerpo con peto
  trazo([[-110, 300], [-120, 120 + resp], [120, 120 + resp], [110, 300]], { color: E.tinta, relleno: "#3b6ea8", ancho: 7, id: id + "cu", cerrado: true });
  trazo([[-60, 120 + resp], [-50, 210], [50, 210], [60, 120 + resp]], { color: E.tinta, relleno: "#e9e2cf", ancho: 5, id: id + "ca", cerrado: true });
  trazo([[-48, 130], [-40, 205]], { color: "#2b4f7c", ancho: 8, id: id + "ti1" }); trazo([[48, 130], [40, 205]], { color: "#2b4f7c", ancho: 8, id: id + "ti2" });
  // brazo que saluda
  const ang = -0.4 - saluda * (0.9 + Math.sin(t * 9) * 0.35);
  g.save(); g.translate(110, 150 + resp); g.rotate(ang);
  trazo([[0, 0], [70, -10], [120, -40]], { color: E.tinta, ancho: 34, id: id + "br", doble: false });
  trazo([[0, 0], [70, -10], [120, -40]], { color: "#3b6ea8", ancho: 24, id: id + "br2", doble: false });
  elipse(128, -46, 22, 22, { color: E.tinta, relleno: "#f1c7a0", ancho: 5, id: id + "ma" });
  g.restore();
  trazo([[-110, 150 + resp], [-150, 230], [-140, 290]], { color: E.tinta, ancho: 34, id: id + "bi", doble: false });
  trazo([[-110, 150 + resp], [-150, 230], [-140, 290]], { color: "#3b6ea8", ancho: 24, id: id + "bi2", doble: false });
  // cabeza
  elipse(0, 20 + resp, 105, 112, { color: E.tinta, relleno: "#f1c7a0", ancho: 7, id: id + "ca2" });
  elipse(-104, 30 + resp, 18, 26, { color: E.tinta, relleno: "#e9b48d", ancho: 5, id: id + "or1" });
  elipse(104, 30 + resp, 18, 26, { color: E.tinta, relleno: "#e9b48d", ancho: 5, id: id + "or2" });
  // gorra
  trazo([[-108, -20 + resp], [-96, -90 + resp], [0, -118 + resp], [96, -90 + resp], [108, -20 + resp]], { color: E.tinta, relleno: "#2f7a4f", ancho: 7, id: id + "go", cerrado: true });
  trazo([[-20, -26 + resp], [150, -30 + resp], [160, -10 + resp], [-10, -8 + resp]], { color: E.tinta, relleno: "#2f7a4f", ancho: 6, id: id + "vi", cerrado: true });
  rotulo("L", -2, -50 + resp, { tam: 52, fuente: F_TIT, color: "#ffd166", alinear: "center", id: id + "lg" });
  // ojos (parpadea cada ~3 s)
  const cierra = (t % 3.1) < 0.12;
  [-38, 38].forEach((ox, i) => {
    if (cierra) trazo([[ox - 14, 28 + resp], [ox + 14, 28 + resp]], { color: E.tinta, ancho: 6, id: id + "oj" + i });
    else { elipse(ox, 26 + resp, 12, 16, { color: E.tinta, relleno: "#fff", ancho: 4, id: id + "oj" + i }); elipse(ox + 3, 30 + resp, 6, 8, { color: E.tinta, relleno: E.tinta, ancho: 2, id: id + "pu" + i }); }
  });
  // bigote y boca
  trazo([[-56, 70 + resp], [-20, 58 + resp], [0, 66 + resp], [20, 58 + resp], [56, 70 + resp], [20, 78 + resp], [0, 72 + resp], [-20, 78 + resp]], { color: E.tinta, relleno: "#5b4030", ancho: 4, id: id + "bi3", cerrado: true });
  const abre = habla ? Math.abs(Math.sin(t * 14)) * 12 * habla : 0;
  elipse(0, 96 + resp, 20, 5 + abre, { color: E.tinta, relleno: abre > 4 ? "#7a2e2e" : null, ancho: 5, id: id + "bo" });
  elipse(-62, 70 + resp, 14, 9, { color: "rgba(220,90,80,.0)", relleno: "rgba(230,120,100,.35)", ancho: 1, id: id + "me1", doble: false });
  elipse(62, 70 + resp, 14, 9, { color: "rgba(220,90,80,.0)", relleno: "rgba(230,120,100,.35)", ancho: 1, id: id + "me2", doble: false });
  g.restore();
}
function tractor(x, y, esc, t, id = "tr") {
  g.save(); g.translate(x, y); g.scale(esc, esc);
  const bote = Math.abs(Math.sin(t * 10)) * 3;
  g.translate(0, -bote);
  trazo([[-150, -40], [-150, -170], [-40, -170], [-30, -60]], { color: E.tinta, relleno: "#c8442f", ancho: 7, id: id + "ca", cerrado: true });
  trazo([[-135, -155], [-135, -95], [-55, -95], [-58, -155]], { color: E.tinta, relleno: "#bfe3f2", ancho: 5, id: id + "vt", cerrado: true });
  trazo([[-160, -40], [-160, -10], [150, -10], [150, -70], [-30, -70], [-30, -40]], { color: E.tinta, relleno: "#c8442f", ancho: 7, id: id + "mo", cerrado: true });
  trazo([[80, -70], [80, -130]], { color: E.tinta, ancho: 12, id: id + "es" });
  for (let i = 0; i < 3; i++) {                    // humo
    const k = ((t * 1.2 + i / 3) % 1);
    g.globalAlpha = 1 - k;
    elipse(80 - k * 90, -150 - k * 120, 14 + k * 26, 12 + k * 20, { color: E.tinta, relleno: "#dcdcdc", ancho: 3, id: id + "hu" + i });
    g.globalAlpha = 1;
  }
  const rueda = (cx, cy, r, k) => {
    elipse(cx, cy, r, r, { color: E.tinta, relleno: "#333", ancho: 7, id: id + "r" + k });
    elipse(cx, cy, r * 0.5, r * 0.5, { color: E.tinta, relleno: "#ffd166", ancho: 5, id: id + "rr" + k });
    for (let i = 0; i < 4; i++) { const a = -t * 6 + i * Math.PI / 2; trazo([[cx, cy], [cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5]], { color: E.tinta, ancho: 4, id: id + "ra" + k + i }); }
  };
  rueda(-95, 10, 85, 1); rueda(110, 30, 52, 2);
  g.restore();
}
function nube(cx, cy, s, id) {
  [[0, 0, 70], [60, -20, 60], [120, 0, 65], [60, 20, 55]].forEach(([dx, dy, r], i) =>
    elipse(cx + dx * s, cy + dy * s, r * s, r * 0.75 * s, { color: E.tinta, relleno: "#ffffff", ancho: 5, id: id + i }));
}
function bocadillo(x, y, w, h, colaX, colaY, id, color = "#ffffff") {
  trazo(densificar([[x + 30, y], [x + w - 30, y], [x + w, y + 30], [x + w, y + h - 30], [x + w - 30, y + h], [x + w * 0.35, y + h],
    [colaX, colaY], [x + w * 0.22, y + h], [x + 30, y + h], [x, y + h - 30], [x, y + 30], [x + 30, y]], 70),
  { color: E.tinta, relleno: color, ancho: 7, id, cerrado: true });
}
function nota(x, y, w, h, giro, color, id) {
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(giro);
  g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(-w / 2 + 10, -h / 2 + 12, w, h);
  g.fillStyle = color; g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(-60, -h / 2 - 16, 120, 34);         // celo
  caja(-w / 2, -h / 2, w, h, { color: "rgba(0,0,0,.35)", ancho: 3, id, doble: false });
  g.restore();
}
function confeti(t, id, n = 40) {
  const rnd = fijo(id), cols = [E.a1, E.a2, E.sube, E.baja, E.nota];
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, v = 120 + rnd() * 200, y = ((rnd() * 600 + t * v) % (H + 100)) - 50, a = t * (2 + rnd() * 3) + i;
    g.save(); g.translate(x + Math.sin(t * 2 + i) * 20, y); g.rotate(a);
    g.fillStyle = cols[i % cols.length]; g.fillRect(-9, -4, 18, 8); g.restore();
  }
}

// ---------- tipos de escena: cada uno es { dibujar(p, t, local) } ----------
const TIPOS = {
  portada(e) {
    return { dibujar(p, t) {
      if (ESTILO === "noche" || ESTILO === "invierno") estrella(860, 400, 80, "#ffd166", "est", Math.sin(t) * 0.2); else sol(860, 380, 85, t, "sol");
      const y0 = 860;
      partir(e.titulo, 900, `700 140px ${F_TIT}`).slice(0, 3).forEach((l, i, a) => {
        const tam = ajustarTam(l, 940, 140, F_TIT, 80);
        rotulo(l, 70, y0 + i * 138 - (a.length - 1) * 30, { tam, fuente: F_TIT, color: E.titulo, ver: tramo(p, 0.05 + i * 0.12, 0.35 + i * 0.12), id: "pt" + i, sombra: "rgba(0,0,0,.12)" });
      });
      if (e.sub) rotulo(e.sub, 72, y0 + 330, { tam: 48, color: E.tinta, ver: tramo(p, 0.4, 0.7), id: "ps" });
      for (let i = 0; i < 9; i++) espiga(80 + i * 120, 1880, 260 + (i % 3) * 50, Math.sin(t * 1.6 + i) * 30, "es" + i, i % 2 ? E.a1 : "#e8b84a");
      marca(p);
      const k = rebote(tramo(p, 0.55, 0.85));
      g.save(); g.translate(820, 1230); g.rotate(-0.12); g.scale(k, k);
      caja(-150, -50, 300, 100, { color: E.baja, ancho: 7, id: "sello", relleno: null });
      rotulo(e.sello || "HOY", 0, 20, { tam: 56, fuente: F_TIT, color: E.baja, alinear: "center", id: "sello-t" });
      g.restore();
    } };
  },

  barras(e) {
    const items = (e.items || []).slice(0, 7), n = Math.max(1, items.length);
    const vals = items.map(i => i.valor), vmin = Math.min(...vals), vmax = Math.max(...vals);
    const base = 1480, altoMax = 640;
    const altoDe = v => vmax === vmin ? altoMax * 0.7 : altoMax * (0.25 + 0.75 * (v - vmin) / (vmax - vmin));
    const ancho = 880 / n, bw = Math.min(150, ancho * 0.62);
    const colores = [E.a2, "#7b6cd9", "#e07a5f", "#3d9fd6", "#5fb36b", "#c49a3a", "#d46aa0"];
    return { dibujar(p, t) {
      marca(p); titular(e.titulo, e.sub, p);
      trazo(densificar([[80, base], [1000, base]], 60), { color: E.tinta, ancho: 7, id: "eje" });
      items.forEach((it, i) => {
        const cx = 100 + ancho * (i + 0.5), k = ease(tramo(p, 0.15 + i * 0.06, 0.5 + i * 0.06));
        const h = altoDe(it.valor) * k, col = it.destacar ? E.a1 : colores[(i + 1) % colores.length];
        rayado(cx - bw / 2, base - h, bw, h, col, "b" + i, { paso: 16, ancho: 10 });
        if (h > 6) caja(cx - bw / 2, base - h, bw, h, { color: E.tinta, ancho: 6, id: "bc" + i });
        const tl = ajustarTam(it.etiqueta, ancho - 8, 40, F_TXT, 24);
        rotulo(it.etiqueta, cx, base + 56, { tam: tl, alinear: "center", color: E.tinta, id: "be" + i, ver: tramo(p, 0.1, 0.2), giro: n > 4 ? -0.08 : 0 });
        const vk = tramo(p, 0.45 + i * 0.06, 0.55 + i * 0.06);
        if (vk > 0) {
          const tv = ajustarTam(it.texto, ancho + 10, it.destacar ? 60 : 50, F_TIT, 30);
          g.globalAlpha = vk;
          rotulo(it.texto, cx, base - h - 26, { tam: tv, fuente: F_TIT, alinear: "center", color: E.tinta, id: "bv" + i });
          g.globalAlpha = 1;
        }
        if (it.destacar && k > 0.98) estrella(cx, base - h - 120 - Math.sin(t * 4) * 8, 44, "#ffd166", "st" + i, Math.sin(t * 3) * 0.2);
      });
      if (e.nota) rotulo(e.nota, 80, 1620, { tam: 46, color: E.tinta, ver: tramo(p, 0.7, 0.85), id: "nota", giro: -0.015 });
    } };
  },

  pizarra(e) {                                       // lista numerada escrita a mano (ranking, calendario…)
    const items = (e.items || []).slice(0, 8), n = items.length;
    return { dibujar(p) {
      marca(p);
      const y0 = titular(e.titulo, e.sub, p) + 40, paso = Math.min(130, (1600 - y0) / Math.max(1, n));
      items.forEach((it, i) => {
        const y = y0 + i * paso + paso * 0.6, ver = tramo(p, 0.14 + i * 0.08, 0.3 + i * 0.08);
        if (ver <= 0) return;
        rotulo(`${i + 1}.`, 80, y, { tam: 64, fuente: F_TIT, color: E.a1, id: "pn" + i, ver: 1 });
        const izq = it.etiqueta ?? it.titulo, der = it.texto ?? "";
        const te = ajustarTam(izq, 520, 58, F_TXT, 30);
        rotulo(izq, 170, y, { tam: te, color: E.tinta, ver: ver * 1.5, id: "pe" + i });
        const td = ajustarTam(der, 380, 58, F_TIT, 30);
        rotulo(der, 1010, y, { tam: td, fuente: F_TIT, alinear: "right", color: it.destacar ? E.a1 : E.tinta, ver: tramo(ver, 0.4, 1), id: "pv" + i });
        if (it.destacar && ver > 0.9) elipse(820, y - 18, 220, 52, { color: E.baja, ancho: 6, id: "pc" + i, vuelta: 1.08, giro: 0.3 });
      });
      if (e.nota) rotulo(e.nota, 80, 1640, { tam: 44, color: E.tinta, ver: tramo(p, 0.75, 0.9), id: "pz-n" });
    } };
  },

  notas(e) {                                         // pósits con flechas (sube / baja / repite)
    const items = (e.items || []).slice(0, 6), n = items.length;
    const cols = n > 3 ? 2 : 1, w = cols === 2 ? 440 : 760, h = cols === 2 ? 300 : 260;
    const colores = [E.nota, "#ffd6e0", "#c9f0d8", "#cfe6ff", "#ffe2b8", "#e9d8ff"];
    return { dibujar(p) {
      marca(p);
      const y0 = titular(e.titulo, e.sub, p) + 50;
      items.forEach((it, i) => {
        const col = cols === 2 ? i % 2 : 0, fila = cols === 2 ? Math.floor(i / 2) : i;
        const x = cols === 2 ? 70 + col * 500 : 160, y = y0 + fila * (h + 40);
        const k = rebote(tramo(p, 0.12 + i * 0.08, 0.32 + i * 0.08));
        if (k <= 0.01) return;
        const giro = (fijo("ng" + i)() - 0.5) * 0.12;
        g.save(); g.translate(x + w / 2, y + h / 2); g.scale(k, k); g.translate(-(x + w / 2), -(y + h / 2));
        nota(x, y, w, h, giro, colores[i % colores.length], "nt" + i);
        g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(giro); g.translate(-(x + w / 2), -(y + h / 2));
        sobrePapel(() => flechaMano(x + 70, y + h / 2, it.dir ?? 0, 110, "nf" + i));
        const te = ajustarTam(it.etiqueta, w - 160, 54, F_TIT, 30);
        rotulo(it.etiqueta, x + 140, y + h / 2 - 20, { tam: te, fuente: F_TIT, color: "#2b2a26", id: "nte" + i });
        partir(it.texto || "", w - 160, `400 36px ${F_TXT}`).slice(0, 2).forEach((l, j) =>
          rotulo(l, x + 140, y + h / 2 + 34 + j * 40, { tam: 36, color: it.dir > 0 ? "#1f6b3a" : it.dir < 0 ? "#a5301f" : "#555", id: "ntt" + i + j }));
        g.restore(); g.restore();
      });
    } };
  },

  consejo(e) {                                       // el paisano cuenta 1–4 cosas con bocadillos
    const items = (e.items || []).slice(0, 4), n = Math.max(1, items.length);
    return { dibujar(p, t) {
      marca(p);
      rotulo(e.titulo, 70, 330, { tam: ajustarTam(e.titulo, 940, 96, F_TIT, 60), fuente: F_TIT, color: E.titulo, ver: tramo(p, 0, 0.1), id: "ct" });
      const i = Math.min(n - 1, Math.floor(p * n)), q = p * n - i;
      const it = items[i] || {};
      const entra = rebote(tramo(q, 0, 0.18));
      sobrePapel(() => paisano(300, 1250, 1.25, t, { habla: q < 0.75 ? 1 : 0, saluda: i === 0 ? tramo(q, 0, 0.3) * (1 - tramo(q, 0.5, 0.7)) : 0 }));
      g.save(); g.translate(560, 820); g.scale(entra, entra); g.translate(-560, -820);
      sobrePapel(() => bocadillo(90, 470, 920, 560, 360, 1130, "bo" + i));
      rotulo(it.titulo || "", 140, 580, { tam: ajustarTam(it.titulo || "", 820, 78, F_TIT, 44), fuente: F_TIT, color: PAPEL.a2, id: "cot" + i });
      partir(it.texto || "", 820, `400 58px ${F_TXT}`).slice(0, 6).forEach((l, j) =>
        rotulo(l, 140, 680 + j * 66, { tam: 58, color: "#2b2a26", ver: tramo(q, 0.1 + j * 0.06, 0.4 + j * 0.06), id: "cox" + i + j }));
      g.restore();
      for (let k = 0; k < n; k++) elipse(860 + k * 44 - (n - 1) * 22, 1700, 12, 12, { color: E.tinta, relleno: k === i ? E.a1 : null, ancho: 4, id: "cp" + k });
    } };
  },

  camino(e) {                                        // un tractor recorre la carretera y pasa junto a carteles con cada dato
    const items = (e.items || []).slice(0, 6), n = Math.max(1, items.length), sep = 620;
    return { dibujar(p, t) {
      const recorrido = (n - 1) * sep + 200, desp = 120 + ease(p) * recorrido;
      marca(p); titular(e.titulo, e.sub, p, { y: 330 });
      g.save();
      g.translate(-desp, 0);
      for (let k = 0; k < 6; k++) { const hx = 200 + k * 520; elipse(hx, 1500, 420, 160, { color: E.tinta, relleno: k % 2 ? E.suave : E.a2 + "55", ancho: 5, id: "co" + k, doble: false }); }
      g.fillStyle = "#5e5a55"; g.fillRect(-200, 1540, recorrido + 1600, 140);
      for (let x = -200; x < recorrido + 1400; x += 120) { g.fillStyle = "#f4f1e6"; g.fillRect(x, 1604, 60, 10); }
      items.forEach((it, i) => {
        const sx = 600 + i * sep;
        trazo([[sx, 1540], [sx, 1190]], { color: "#6b4a2b", ancho: 16, id: "pp" + i });
        trazo(densificar([[sx - 230, 900], [sx + 230, 900], [sx + 230, 1190], [sx - 230, 1190]], 70), { color: PAPEL.tinta, relleno: it.destacar ? "#ffd166" : "#fffaf0", ancho: 7, id: "cart" + i, cerrado: true });
        rotulo(it.etiqueta, sx, 990, { tam: ajustarTam(it.etiqueta, 420, 54, F_TXT, 30), alinear: "center", color: "#2b2a26", id: "ce" + i });
        rotulo(it.texto, sx, 1120, { tam: ajustarTam(it.texto, 420, 96, F_TIT, 40), fuente: F_TIT, alinear: "center", color: it.destacar ? "#b3402a" : "#2b2a26", id: "cv" + i });
      });
      g.restore();
      sobrePapel(() => tractor(330, 1585, 1.05, t));
      if (e.nota) rotulo(e.nota, 80, 1790, { tam: 42, color: E.tinta, ver: tramo(p, 0.8, 0.95), id: "cn" });
    } };
  },

  dato(e) {                                          // una cifra gigante que cuenta hasta su valor
    return { dibujar(p, t) {
      marca(p);
      rotulo(e.titulo, 70, 360, { tam: ajustarTam(e.titulo, 940, 92, F_TIT, 50), fuente: F_TIT, color: E.titulo, ver: tramo(p, 0, 0.12), id: "dt" });
      const k = ease(tramo(p, 0.1, 0.55));
      const v = e.valor ?? 0, dec = e.decimales ?? 0;
      const mostrado = (v * k).toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const texto = (e.prefijo || "") + mostrado;
      const tam = ajustarTam(texto, 900, 300, F_TIT, 120);
      rotulo(texto, W / 2, 1060, { tam, fuente: F_TIT, alinear: "center", color: E.a1 === "#fff6e3" ? E.a2 : E.a1, id: "dv", sombra: "rgba(0,0,0,.15)" });
      rotulo(e.unidad || "", W / 2, 1170, { tam: 64, fuente: F_TIT, alinear: "center", color: E.tinta, id: "du", ver: tramo(p, 0.5, 0.6) });
      if (k > 0.99) elipse(W / 2, 980, 470, 230, { color: E.baja, ancho: 9, id: "dc", vuelta: 1.06, giro: -0.4 });
      partir(e.texto || "", 900, `400 50px ${F_TXT}`).slice(0, 4).forEach((l, i) =>
        rotulo(l, W / 2, 1340 + i * 60, { tam: 50, alinear: "center", color: E.tinta, ver: tramo(p, 0.58 + i * 0.05, 0.75 + i * 0.05), id: "dx" + i }));
      if (k > 0.99) confeti(t, "dcf", 30);
    } };
  },

  curva(e) {                                         // gráfico de líneas dibujado con rotulador
    const series = (e.series || []).slice(0, 2);
    const todos = series.flatMap(s => s.valores), vmin = Math.min(...todos), vmax = Math.max(...todos);
    const x0 = 120, x1 = 960, y0 = 1450, y1 = 800;
    const cols = [E.a1, E.a2];
    return { dibujar(p, t) {
      marca(p); titular(e.titulo, e.sub, p);
      trazo(densificar([[x0, y1 - 40], [x0, y0], [x1 + 30, y0]], 60), { color: E.tinta, ancho: 6, id: "ej" });
      series.forEach((s, k) => {
        const n = s.valores.length, pts = s.valores.map((v, i) => [x0 + 30 + (x1 - x0 - 30) * i / Math.max(1, n - 1), y0 - 40 - (y0 - y1 - 40) * (vmax === vmin ? 0.5 : (v - vmin) / (vmax - vmin))]);
        const vis = ease(tramo(p, 0.12, 0.65)) * (n - 1), m = Math.floor(vis), f = vis - m;
        const parte = pts.slice(0, m + 1);
        if (m < n - 1) parte.push([pts[m][0] + (pts[m + 1][0] - pts[m][0]) * f, pts[m][1] + (pts[m + 1][1] - pts[m][1]) * f]);
        if (parte.length > 1) trazo(parte, { color: cols[k], ancho: 12, id: "cu" + k, temblor: 2 });
        parte.forEach(([x, y], i) => { if (i <= m) elipse(x, y, 11, 11, { color: E.tinta, relleno: cols[k], ancho: 4, id: "cpt" + k + i }); });
        const yl = 1580 + k * 64;
        rotulo(`${s.nombre}: ${s.inicio} → ${s.fin}`, 80, yl, { tam: ajustarTam(`${s.nombre}: ${s.inicio} → ${s.fin}`, 920, 48, F_TXT, 28), color: cols[k] === "#fff6e3" ? E.tinta : cols[k], ver: tramo(p, 0.6, 0.75), id: "cl" + k });
        if (p > 0.66) { const [lx, ly] = pts[n - 1]; rotulo(s.fin, lx, ly - 34, { tam: 52, fuente: F_TIT, alinear: "right", color: E.tinta, id: "cfin" + k }); }
      });
      void t;
    } };
  },

  cierre(e) {
    return { dibujar(p, t) {
      const k = rebote(tramo(p, 0.05, 0.35));
      g.save(); g.translate(W / 2, 760); g.rotate(-0.05); g.scale(k, k);
      caja(-400, -150, 800, 300, { color: E.a1 === "#fff6e3" ? E.a2 : E.a1, ancho: 12, id: "cs" });
      rotulo("LONJAS CyL", 0, 50, { tam: 170, fuente: F_TIT, alinear: "center", color: E.titulo, id: "cl" });
      g.restore();
      partir(e.texto || "Todos los precios de las lonjas de Castilla y León, gratis.", 900, `400 52px ${F_TXT}`).slice(0, 3).forEach((l, i) =>
        rotulo(l, W / 2, 1040 + i * 62, { tam: 52, alinear: "center", color: E.tinta, ver: tramo(p, 0.25, 0.5), id: "cx" + i }));
      rotulo(e.web || "", W / 2, 1290, { tam: 60, fuente: F_TIT, alinear: "center", color: E.tinta, ver: tramo(p, 0.4, 0.6), id: "cw" });
      rotulo("¡Síguenos para no perderte ninguna lonja!", W / 2, 1420, { tam: 46, alinear: "center", color: E.tinta, ver: tramo(p, 0.55, 0.75), id: "cg" });
      trazo([[540, 1460], [560, 1560], [520, 1540], [560, 1560], [585, 1525]], { color: E.baja, ancho: 9, id: "cfl" });
      rotulo("Precios orientativos · fuente: cada lonja", W / 2, 1660, { tam: 34, alinear: "center", color: E.tinta, id: "cf" });
      sobrePapel(() => paisano(860, 1640, 0.55, t, { saluda: 1, id: "pc" }));
    } };
  },
};
TIPOS.flechas = TIPOS.notas;                           // mismos datos que la escena 3D de flechas
TIPOS.tarjetas = TIPOS.consejo;                        // tarjetas → el paisano las cuenta
TIPOS.movil = TIPOS.consejo;

// ---------- línea de tiempo ----------
let partes = [], total = 0;
window.montar = async spec => {
  await document.fonts.load(`700 40px ${F_TIT}`); await document.fonts.load(`400 40px ${F_TXT}`);
  ESTILO = ESTILOS[spec.estilo] ? spec.estilo : "papel"; E = ESTILOS[ESTILO];
  partes = []; total = 0;
  for (const e of spec.escenas) {
    const hacer = TIPOS[e.tipo];
    if (!hacer) throw new Error("Tipo de escena 2D desconocido: " + e.tipo);
    partes.push({ ...hacer(e), ini: total, dur: e.dur });
    total += e.dur;
  }
  return total;
};
function telon(k, t) {                                 // cortinilla: una pincelada que barre la pantalla
  if (k <= 0) return;
  const x = -200 + k * (W + 400);
  g.save(); g.fillStyle = E.a1 === "#fff6e3" ? E.a2 : E.a1;
  g.beginPath(); g.moveTo(-50, -50);
  for (let y = -50; y <= H + 50; y += 80) g.lineTo(x + Math.sin(y * 0.01 + t * 3) * 60, y);
  g.lineTo(-50, H + 50); g.closePath(); g.fill(); g.restore();
}
window.cuadro = t => {
  marcoBoil = Math.floor(t * BOIL);
  let i = partes.findIndex(p => t < p.ini + p.dur);
  if (i === -1) i = partes.length - 1;
  const a = partes[i], local = Math.min(a.dur, t - a.ini), p = local / a.dur;
  fondo(t);
  a.dibujar(p, t, local);
  const entra = a.ini > 0 ? 1 - Math.min(1, local / TRANS) : 0;
  const sale = a.ini + a.dur < total ? Math.max(0, (local - (a.dur - TRANS)) / TRANS) : 0;
  telon(Math.max(entra, sale), t);
  return lienzo.toDataURL("image/jpeg", 0.9);
};
window.listo = true;
