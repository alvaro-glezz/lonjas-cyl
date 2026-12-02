#!/usr/bin/env node
/* Claves de invitado para «Terreno y drenaje» (piloto con agricultores).

   Uso:  node scraper/herramientas/claves_invitado.js 20 agricultor [carpeta-de-salida]

   - Crea N claves al azar (16 letras y cifras sin las que se confunden: ≈ 79 bits), con nombres agricultor-01, -02…
   - Escribe las CLAVES en un CSV FUERA del repositorio (por defecto en la carpeta personal) para repartirlas a mano.
   - Imprime solo las HUELLAS scrypt, que son lo único que se pega en INVITADOS de api/terreno.js.
   - Se niega a escribir el CSV dentro del repositorio: las claves nunca deben subirse a git. */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";          // sin i, l, o, 0, 1

function clave() {
  const letras = [];
  while (letras.length < 16) {
    const b = crypto.randomBytes(1)[0];
    if (b < 248) letras.push(ALFABETO[b % ALFABETO.length]);        // 248 = 8 × 31: sin sesgo
  }
  return [0, 4, 8, 12].map(i => letras.slice(i, i + 4).join("")).join("-");
}

function huella(c) {
  const sal = crypto.randomBytes(16);
  return { sal: sal.toString("hex"), huella: crypto.scryptSync(c, sal, 32, { N: 16384, r: 8, p: 1 }).toString("hex") };
}

function main() {
  const n = Number(process.argv[2] || 20), prefijo = String(process.argv[3] || "agricultor").replace(/[^a-z0-9-]/gi, "").toLowerCase() || "agricultor";
  if (!Number.isInteger(n) || n < 1 || n > 100) { console.error("Número de claves entre 1 y 100"); process.exit(1); }
  const salida = path.resolve(process.argv[4] || os.homedir());
  const repo = path.resolve(__dirname, "..", "..");
  if (salida === repo || salida.startsWith(repo + path.sep)) { console.error("No escribo claves dentro del repositorio: elige otra carpeta."); process.exit(1); }
  const fecha = new Date().toISOString().slice(0, 10);
  const filas = [], lineas = [];
  for (let i = 1; i <= n; i++) {
    const nombre = `${prefijo}-${String(i).padStart(2, "0")}`, c = clave(), h = huella(c);
    filas.push(`${nombre},${c},,`);
    lineas.push(`  { nombre: "${nombre}", sal: "${h.sal}", huella: "${h.huella}" },`);
  }
  const fichero = path.join(salida, `claves-terreno-${prefijo}-${fecha}.csv`);
  fs.writeFileSync(fichero, "nombre,clave,persona,enviada\n" + filas.join("\n") + "\n", { mode: 0o600, flag: "wx" });
  console.log(`Claves (privadas) en: ${fichero}\n\nPega estas líneas dentro de INVITADOS en api/terreno.js:\n`);
  console.log(lineas.join("\n"));
}

if (require.main === module) main();
module.exports = { clave, huella, ALFABETO };
