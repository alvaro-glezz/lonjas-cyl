"use strict";
/* Relojes de Vercel que arrancan las tareas de GitHub (el «_» hace que Vercel no lo publique como dirección).

   Por qué: desde el 3 dic 2026 GitHub lanza las tareas programadas con horas de retraso o no las lanza
   (la de precios pasó de 3 pasadas al día a 1 o 2, a deshoras; la de órdenes, de 64 a menos de 5), y la
   publicación de la mañana y el reel del mediodía dejaron de salir porque llegaban fuera de su hora.

   Vercel (plan gratuito) permite 100 relojes por proyecto, cada uno una vez al día y «dentro de la hora indicada»
   (UTC: puede saltar en cualquier minuto de esa hora). Por eso cada tarea tiene varios relojes, uno por hora, y las
   tareas deciden solas qué toca: «Redes sociales» publica la primera franja pendiente (redes.franja_pendiente) y no
   repite; «Actualizar precios» no cambia nada si no hay sesión nueva; las que mandan mensajes llevan un candado
   para no mandarlos dos veces (scraper/una_vez.py). Los relojes de GitHub siguen puestos, de reserva.

   Cada fila: [expresión cron en UTC, tarea]. La expresión tiene que ser ÚNICA: Vercel manda en la cabecera
   «x-vercel-cron-schedule» la que ha saltado, y así se sabe qué tarea arrancar. vercel.json lleva exactamente
   estas expresiones (lo comprueba scraper/pruebas/js/test_disparar_api.js). Horas UTC: en invierno, España = +1. */
const RELOJ = [
  // Precios: 13, 17 y 21 h en España, de lunes a sábado (los de GitHub eran a las 13:40, 17:40 y 21:40)
  ["40 12 * * 1-6", "precios"],
  ["40 16 * * 1-6", "precios"],
  ["40 20 * * 1-6", "precios"],
  // Redes: una pasada cada hora útil; cada una publica lo primero que toque y falte (ventanas en scraper/redes.py)
  ["50 6 * * *", "redes"],    // 7–8 h: publicación de la mañana
  ["5 7 * * *", "redes"],     // 8–9 h: mañana (si la anterior saltó antes de las 7:40)
  ["15 9 * * *", "redes"],    // 10–11 h: recuperación de la mañana
  ["10 11 * * *", "redes"],   // 12–13 h: patatas / alubias de León (jueves y viernes)
  ["20 12 * * *", "redes"],   // 13–14 h: reel
  ["10 13 * * *", "redes"],   // 14–15 h: reel o reel extra programado
  ["10 15 * * *", "redes"],   // 16–17 h: recuperación del mediodía
  ["35 17 * * *", "redes"],   // 18–19 h: reel con historia (L–V)
  ["5 18 * * *", "redes"],    // 19–20 h: historia o publicación de la tarde
  ["5 19 * * *", "redes"],    // 20–21 h: tarde
  ["5 20 * * *", "redes"],    // 21–22 h: reel diario 3D
  ["5 21 * * *", "redes"],    // 22–23 h: recuperación de la tarde
  // Una vez al día
  ["17 7 * * *", "normativa"],     // 8 h: BOCYL y BOE
  ["7 8 * * *", "recordatorios"],  // 9 h: plazos de la PAC y seguros en el canal
  ["41 9 * * *", "mundo"],         // 10 h: mercados de Europa y del mundo
  ["30 9 * * 6", "informe"],       // sábado 10 h: comentario semanal
  ["3 18 * * *", "tratar"],        // 19 h: horas buenas para tratar mañana
];

/* Qué arranca cada tarea: archivo de la tarea de GitHub y lo que se le pasa (lo mismo que hace su reloj de GitHub).
   «probar=no»: a mano, esas dos tareas hacen una prueba por defecto. «origen=reloj»: las que mandan mensajes se
   comportan como con su reloj de GitHub (solo a su hora y una vez: scraper/una_vez.py), no como un envío a mano. */
const TAREAS = {
  precios: { archivo: "actualizar-precios.yml", entradas: {} },
  redes: { archivo: "redes.yml", entradas: {} },
  normativa: { archivo: "normativa.yml", entradas: {} },
  recordatorios: { archivo: "recordatorios.yml", entradas: { probar: "no", origen: "reloj" } },
  mundo: { archivo: "mundo.yml", entradas: {} },
  informe: { archivo: "informe.yml", entradas: { origen: "reloj" } },
  tratar: { archivo: "tratar.yml", entradas: { probar: "no", origen: "reloj" } },
  ordenes: { archivo: "ordenes.yml", entradas: {} },        // la lanza el robot de Telegram al recibir una orden
};

/** Tarea de un reloj por su expresión (cabecera x-vercel-cron-schedule), o null. */
function tareaDeReloj(expresion) {
  const e = String(expresion || "").trim().replace(/\s+/g, " ");
  const fila = RELOJ.find(([c]) => c === e);
  return fila ? fila[1] : null;
}

module.exports = { RELOJ, TAREAS, tareaDeReloj };
