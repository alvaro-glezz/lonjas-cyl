// Lonjas CyL · base común de los vídeos «de skill» (papel, plastilina, dominó, corte): render 1080×1920,
// rótulos dibujados encima del 3D y la misma interfaz que scraper/tres (montar(spec) / cuadro(t)) para tres3d.render.
// Cada escena llama a registrar({ seek(t), rotulos: [[t, "TEXTO"], ...] }). Todo depende solo de t.
import * as THREE from 'three';
export { THREE };

export const W = 1080, H = 1920, CICLO = 6.0;
window.DURATION = CICLO;

export function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const easeIn = (x) => Math.pow(clamp(x), 2.2);
export const easeIO = (k) => (k = clamp(k), k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const backOut = (x, s = 1.7) => { x = clamp(x); const c = s + 1; return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };
export const v3 = (...a) => new THREE.Vector3(...a);

export const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: !!window.PROFUNDIDAD_LOG });
gl.setPixelRatio(1); gl.setSize(W, H, false);
gl.outputColorSpace = THREE.SRGBColorSpace;
gl.toneMapping = THREE.NeutralToneMapping;
gl.shadowMap.enabled = true;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 400);

const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
lienzo.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain';
document.body.appendChild(lienzo);
const g2 = lienzo.getContext('2d');
export const FUENTE = '"Barlow Condensed", Inter, system-ui, sans-serif';

export function gradTex(stops) {
  const c = document.createElement('canvas'); c.width = 8; c.height = 512;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512);
  for (const [k, col] of stops) gr.addColorStop(k, col);
  g.fillStyle = gr; g.fillRect(0, 0, 8, 512);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}

function caja(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function etiqueta(g, x, y, texto, o = {}) {   // pastilla con texto (para «tags» dentro de la imagen)
  g.save(); g.font = `${o.peso || 700} ${o.tam || 40}px ${FUENTE}`; const tw = g.measureText(texto).width, pad = o.pad || 22, h = (o.tam || 40) * 1.45;
  g.fillStyle = o.fondo || 'rgba(255,255,255,.93)'; caja(g, x - tw / 2 - pad, y - h / 2, tw + pad * 2, h, h / 2); g.fill();
  g.fillStyle = o.color || '#1d2b24'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texto, x, y + 2); g.restore();
}
export function enPantalla(p) {      // Vector3 del mundo → píxeles del vídeo
  const q = p.clone().project(camera); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H, q.z];
}

let ESC = null, SPEC = {};
export function registrar(e) { ESC = e; }
export const datos = () => SPEC.datos || null;          // datos reales que manda el robot (o null: el vídeo de siempre)
const rotulos = () => (typeof ESC.rotulos === 'function' ? ESC.rotulos() : ESC.rotulos);
function subtitulo(t) { let s = ''; for (const [st, tx] of rotulos()) if (t >= st) s = tx; return s; }
function rotular(t, vuelta) {
  const g = g2;
  // marca arriba
  etiqueta(g, W / 2, 120, SPEC.marca || 'LONJAS CyL · SIMULADOR DE RIEGO', { tam: 36, peso: 600, fondo: 'rgba(20,40,32,.78)', color: '#f4efe2' });
  // subtítulo: 1–3 palabras, blanco con borde oscuro, en el tercio inferior; entra con un pequeño salto
  const s = subtitulo(t);
  if (s) {
    let st = 0; for (const [a, tx] of rotulos()) if (t >= a && tx === s) st = a;
    const k = backOut((t - st) / 0.18, 1.6);
    let alto = ESC.altoRotulo || 1450;
    if (vuelta > 0 && SPEC.llamada) alto = Math.min(alto, 1560);       // desde la 2.ª vuelta sale la llamada abajo: el subtítulo sube
    g.save(); g.translate(W / 2, alto); g.scale(lerp(0.8, 1, clamp(k)), lerp(0.8, 1, clamp(k)));
    g.font = `700 ${ESC.tamRotulo || 92}px ${FUENTE}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = 'rgba(15,20,18,.85)'; g.strokeText(s, 0, 0);
    g.fillStyle = '#ffffff'; g.fillText(s, 0, 0); g.restore();
  }
  if (ESC.dibujar2d) ESC.dibujar2d(g, t);
  // segunda vuelta: la llamada
  if (vuelta > 0 && SPEC.llamada) {
    const k = backOut((t - 0.2) / 0.3, 1.3);
    g.save(); g.translate(W / 2, 1745); g.scale(clamp(k), clamp(k));
    g.font = `700 46px ${FUENTE}`; const tw = Math.max(g.measureText(SPEC.llamada[0]).width, g.measureText(SPEC.llamada[1] || '').width);
    g.fillStyle = 'rgba(31,77,43,.95)'; caja(g, -tw / 2 - 40, -70, tw + 80, 140, 26); g.fill();
    g.fillStyle = '#fbf5e8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SPEC.llamada[0], 0, -24);
    g.font = `600 40px ${FUENTE}`; g.fillText(SPEC.llamada[1] || '', 0, 28); g.restore();
  }
  const nota = typeof ESC.nota === 'function' ? ESC.nota() : ESC.nota;
  if (nota) { g.font = `600 30px ${FUENTE}`; g.fillStyle = 'rgba(255,255,255,.9)'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.45)';
    g.strokeText(nota, W / 2, 1868); g.fillText(nota, W / 2, 1868); }
}
function dibujar(tt) {
  const vuelta = Math.floor(tt / CICLO), t = ((tt % CICLO) + CICLO) % CICLO;
  ESC.seek(t);
  if (ESC.render) ESC.render(); else gl.render(scene, camera);
  g2.clearRect(0, 0, W, H); g2.drawImage(gl.domElement, 0, 0);
  rotular(t, vuelta);
}
window.montar = (spec = {}) => { SPEC = { llamada: ['¿Quieres probar el simulador de riego?', 'Escríbenos por privado'], vueltas: 2, ...spec }; return CICLO * (SPEC.vueltas || 1); };
window.seek = (t) => dibujar(t);
window.cuadro = (t) => { dibujar(t); return lienzo.toDataURL('image/jpeg', 0.92); };
export async function listo() {
  await document.fonts.ready;
  try { await document.fonts.load(`700 40px "Barlow Condensed"`); await document.fonts.load(`600 40px "Barlow Condensed"`); } catch (e) { /* sin fuente propia */ }
  window.montar(window.SPEC_INICIAL || {}); dibujar(0); dibujar(2);
  window.listo = true;
  if (window.REPRODUCIR) { const t0 = performance.now(); const b = () => { dibujar((performance.now() - t0) / 1000); requestAnimationFrame(b); }; b(); }
}
