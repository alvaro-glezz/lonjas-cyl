"use strict";
/* Guías de obligaciones del campo: textos fijos, cortos y con su fuente oficial (BOE, MAPA, ENESA, Junta).
   Revisadas el 29 nov 2026. Si cambia la norma, se cambia aquí y la fecha de revisión. */
const GUIAS_REVISADAS = "2026-11-29";
const GUIAS = [
  {
    id: "cuaderno",
    titulo: "Cuaderno de explotación: qué cambia en 2027",
    resumen: "Los tratamientos fitosanitarios se apuntan en digital desde el 1 de enero de 2027. El abonado, desde 2026.",
    puntos: [
      "<b>Llevar el registro de tratamientos no es nuevo.</b> Desde 2013, quien aplica fitosanitarios de uso profesional tiene que apuntar cada tratamiento: producto, plaga, fecha, dosis, parcela, cultivo, aplicador, asesor y equipo.",
      "<b>Lo nuevo es el formato.</b> A partir del <b>1 de enero de 2027</b> ese registro de tratamientos tiene que estar en formato electrónico (un cuaderno digital compatible). Durante todo 2026 vale el papel: el Gobierno aplazó la fecha un año en noviembre de 2025, después de que la Comisión Europea lo permitiera.",
      "<b>Abonado:</b> desde el 1 de enero de 2026 hay que apuntar en la sección «Fertilización» del cuaderno cada aporte de abono o materia orgánica, como mucho un mes después de hacerlo. Aquí sigue valiendo papel o digital.",
      "<b>El resto del cuaderno digital (el CUE) es voluntario por ahora.</b> La norma prevé que sea obligatorio en el próximo periodo de la PAC para las explotaciones de más de 30 ha, más de 5 ha de regadío o más de 0,1 ha de invernadero.",
      "<b>Hay un cuaderno digital gratuito:</b> el Ministerio ofrece el «CUE público» sin coste. También hay cuadernos comerciales; pregunta a tu cooperativa u organización agraria cuál usan.",
    ],
    fuentes: [
      ["Ministerio de Agricultura: información sobre el cuaderno digital (PDF)", "https://www.mapa.gob.es/dam/mapa/contenido/reforma-de-la-pac/postura-espanola/informacion-sobre-cuaderno-digital.pdf"],
      ["Ministerio de Agricultura: aplazamiento a 1 de enero de 2027 (nota de prensa, 18 nov 2025)", "https://www.mapa.gob.es/es/prensa/ultimas-noticias/detalle_noticias/el-gobierno-aprueba-mejoras-en-la-gesti-n-de-ayudas-al-intercambio-de-conocimiento-y-al-asesoramiento-para-la-transici-n-digital-del-sector-agroalimentario/406ad14d-47d5-4ee1-bb19-fe20e3e225aa"],
      ["Reglamento de Ejecución (UE) 2025/2203 (BOE, DOUE)", "https://www.boe.es/doue/2025/2203/L00001-00002.pdf"],
      ["Real Decreto 34/2025 (BOE): CUE voluntario y quién estará obligado", "https://www.boe.es/eli/es/rd/2025/01/21/34"],
      ["Real Decreto 934/2025 (BOE): sección de fertilización", "https://www.boe.es/boe/dias/2025/10/22/pdfs/BOE-A-2025-21211.pdf"],
    ],
  },
  {
    id: "siex",
    titulo: "SIEX, REA y código SIEX: qué son",
    resumen: "Es el sistema que junta los datos de tu explotación. No añade obligaciones nuevas.",
    puntos: [
      "<b>SIEX</b> es el Sistema de Información de Explotaciones Agrícolas y Ganaderas del Ministerio. Reúne en un solo sitio datos que ya están en distintos registros (PAC, ganadería, fitosanitarios…), para no tener que darlos varias veces.",
      "<b>REA</b> es el Registro Autonómico de Explotaciones Agrícolas: lo lleva cada comunidad, en tu caso la Junta de Castilla y León.",
      "<b>CUE</b> es el Cuaderno Digital de Explotación: el tuyo, el que rellenas tú o tu técnico (mira la guía del cuaderno).",
      "<b>El antiguo código REGEPA</b> se ha sustituido por el <b>código SIEX</b> de la explotación. Si un papel te pide el REGEPA, es ese código.",
      "Según el Ministerio, SIEX <b>no crea obligaciones nuevas</b>: ordena en digital las que ya existían.",
    ],
    fuentes: [
      ["Real Decreto 1054/2022 (BOE): SIEX, REA y CUE", "https://www.boe.es/buscar/pdf/2022/BOE-A-2022-23054-consolidado.pdf"],
      ["Ministerio de Agricultura: REGEPA sustituido por el código SIEX", "https://www.mapa.gob.es/es/agricultura/temas/sanidad-vegetal/higiene_y_trazabilidad/registro_general_de_la_produccion_agricola_regepa"],
    ],
  },
  {
    id: "seguros",
    titulo: "Seguros agrarios: lo básico",
    resumen: "El Estado y la Junta pagan parte de la prima. Si hay daño, avisa antes de 7 días.",
    puntos: [
      "<b>Cada año el Gobierno aprueba el Plan de Seguros Agrarios Combinados</b>, a propuesta de ENESA. Ahí se fijan los seguros que hay y cuánto se subvenciona cada uno.",
      "<b>Subvención:</b> ENESA (Estado) paga una parte de la prima, y la Junta de Castilla y León añade otra ayuda, un porcentaje de la prima, para las pólizas que ya tienen la del Estado. Se descuenta en la propia póliza.",
      "<b>Plazos de contratación:</b> cada seguro tiene su ventana. Los tienes en <a href=\"#plazos\">Plazos</a>, y el bot de Telegram te avisa si le escribes «avísame de los seguros».",
      "<b>Cuándo empieza a cubrir:</b> en general, a las cero horas del día siguiente a pagar la prima, y siempre que el daño no haya empezado ya. Algunos seguros tienen además un periodo de carencia: míralo en las condiciones de tu línea.",
      "<b>Si hay un siniestro</b> (pedrisco, helada, fauna…): manda la Declaración de Siniestro a Agroseguro <b>antes de 7 días</b> desde que lo conoces. Te la facilita tu tomador o mediador. Indica la fecha prevista de cosecha.",
      "Hay que asegurar todas las parcelas de la misma clase que tengas, salvo casos justificados.",
    ],
    fuentes: [
      ["ENESA: derechos y obligaciones del asegurado (PDF)", "https://servicio.mapama.gob.es/eu/enesa/publicaciones/1_derechosyobligacionesasegurados_tcm35-130411.pdf"],
      ["ENESA: «¿Y ahora qué hago?», qué hacer ante un siniestro (PDF)", "https://servicio.mapa.gob.es/en/enesa/publicaciones/3_follyahoraquehago_tcm38-130407.pdf"],
      ["Agroseguro: condiciones generales de los seguros agrícolas (PDF)", "https://agroseguro.es/wp-content/uploads/2022/11/CGA-000-00-3.0.pdf"],
      ["Junta de Castilla y León: ayudas a la suscripción de seguros agrarios 2026", "https://www.tramitacastillayleon.jcyl.es/web/jcyl/AdministracionElectronica/es/Plantilla100Detalle/1251181050732/101/1285644012206/Propuesta"],
      ["Ley 87/1978 y Plan anual: convenio ENESA–Castilla y León (BOE, oct 2026)", "https://www.boe.es/boe/dias/2026/10/17/pdfs/BOE-A-2026-21661.pdf"],
    ],
  },
  {
    id: "leer-lonja",
    titulo: "Cómo leer una tablilla de lonja",
    resumen: "Unidades, flechas, «sin cotizar» y por qué dos lonjas no dan el mismo precio.",
    puntos: [
      "<b>Es un precio de referencia, no una oferta.</b> La lonja recoge a cuánto se ha comprado y vendido esa semana. Te sirve para negociar, pero lo que te paguen depende de tu calidad, del punto de entrega y del porte.",
      "<b>Unidades:</b> el cereal va en €/t (euros por tonelada). La Junta lo publica en €/100 kg; aquí se pasa a €/t multiplicando por 10. El ganado va en €/kg vivo, €/kg canal o €/unidad, según la mesa.",
      "<b>▲ sube, ▼ baja, = repite:</b> se compara con la sesión anterior de la misma lonja, no con otra lonja.",
      "<b>«Sin cotizar»:</b> esa semana no hubo precio para ese producto (no hubo operaciones o la mesa no lo fijó). Se muestra el último precio que hubo y su fecha.",
      "<b>«Aún sin publicar»:</b> la lonja todavía no ha subido esa mesa en la sesión de esta semana (la de León publica cada mesa por separado, a veces al día siguiente). Mientras, se muestra el último precio y su fecha.",
      "<b>Mínimo–máximo:</b> algunas mesas dan un rango en vez de un precio. En ese caso la app enseña el punto medio y, al lado, el rango.",
      "<b>Comparar lonjas con cuidado:</b> «trigo pienso sobre almacén» y «trigo tipo III en origen» no son lo mismo. Compara la misma descripción y la misma unidad; para eso está <a href=\"#comparar\">Comparar</a>.",
    ],
    fuentes: [
      ["Lonjas CyL: fuentes y método", "#metodo"],
    ],
  },
];

function vistaGuias() {
  const abierta = location.hash.slice(1).startsWith("guia-") ? location.hash.slice(6) : "";
  const tarjeta = g => `<details class="guia" id="guia-${g.id}"${g.id === abierta ? " open" : ""}>
      <summary><b>${g.titulo}</b><small>${g.resumen}</small></summary>
      <ul>${g.puntos.map(p => `<li>${p}</li>`).join("")}</ul>
      <p class="fuente">Fuentes: ${g.fuentes.map(([t, u]) => u.startsWith("#")
        ? `<a href="${u}">${t}</a>` : `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`).join(" · ")}</p>
    </details>`;
  return `<section class="seccion">
    <div class="cab-lonja"><h2>Guías del campo</h2>
      <div class="meta">Obligaciones y trámites explicados en corto, con el enlace a la norma oficial. Revisadas el ${fechaLarga(GUIAS_REVISADAS)}.</div></div>
    <div class="guias">${GUIAS.map(tarjeta).join("")}</div>
    <p class="nota">Son resúmenes para orientarte, no asesoramiento legal. Lo que vale es la norma publicada y lo que te diga tu técnico, tu entidad colaboradora o tu mediador de seguros. Las novedades que salen en el BOCYL y el BOE las tienes en <a href="#normativa">Normativa</a>.</p>
  </section>`;
}
