"""Guiones de las historias 3D del simulador de riego (scraper/historias/historia.js).

Cada historia trae su mundo (relieve, parcelas, riego, pueblo, hora), sus personajes, sus acciones, bocadillos,
planos de cámara, el móvil con la app, el cierre y la locución. Las historias son inventadas y lo dicen; los
números concretos no salen: el móvil enseña lo que hace la herramienta, no resultados inventados.
"""
from __future__ import annotations

CIERRE = {"titulo": "Simulador de riego", "boton": "Enlace del perfil → Herramientas"}

# ------------------------------------------------------------------ 1. El pivot de Tomás (vega, agosto, mediodía)
TOMAS = {
    "ficcion": True, "duracion": 24,
    "mundo": {"tipo": "vega", "hora": "mediodia", "semilla": 4, "rio": {"z": -95, "curva": 12},
              "pivots": [{"x": 0, "z": 42, "r": 50, "tramos": 5, "vel": 0.06, "angulo": 1.2}],
              "maizales": [{"x0": -18, "x1": 20, "z0": -6, "z1": 14, "n": 3600, "alto": 2.3}],
              "zonas": [{"x": 0, "z": 42, "r": 56, "cultivo": "maiz"}],
              "caminos": [[-380, -31, 380, -27], [60, -29, 120, 220]],
              "vehiculos": [{"tipo": "pickup", "x": -12, "z": -32.5, "giro": 0.05, "color": 0xe9e6dc}],
              "pueblos": [{"x": 150, "z": 190, "r": 34, "n": 30, "silo": True}],
              "arboles": [{"tipo": "chopo", "x": -60, "z": 110, "n": 14, "r": 18}],
              "llanos": [{"x": 0, "z": 10, "r": 90, "h": 0.4}]},
    "personajes": [
        {"id": "tomas", "nombre": "Tomás", "x": 2.5, "z": -26.2, "rot": 0.15, "edad": "mayor", "sombrero": "boina", "colorSombrero": 0x2b2b2e,
         "camisa": 0x9a4a3a, "chaleco": 0x4d4a3c, "pantalon": 0x4a4436, "pelo": 0xa7a39b, "bigote": True, "piel": 0xc9926f, "colorNombre": "#9a4a3a"},
        {"id": "lucia", "nombre": "Lucía", "x": -9.5, "z": -30.8, "rot": 1.2, "sombrero": "gorra", "colorSombrero": 0x2f6b3a, "camisa": 0x2f6b9a,
         "pantalon": 0x2e3a4c, "peinado": "coleta", "pelo": 0x5a3a24, "mangaCorta": True, "altura": 0.96, "piel": 0xdcae8f, "colorNombre": "#2f6b9a"},
    ],
    "acciones": [
        {"quien": "lucia", "t0": 3.6, "t1": 7.4, "anda": [[-4, -29.6], [0.6, -27.4]]},
        {"quien": "tomas", "t0": 7.8, "mira": "lucia"},
        {"quien": "lucia", "t0": 7.4, "mira": "tomas", "t1": 11.6},
        {"quien": "tomas", "t0": 9.6, "t1": 11.8, "gesto": "rasca"},
        {"quien": "lucia", "t0": 11.6, "t1": 17.6, "gesto": "movil"},
        {"quien": "tomas", "t0": 12.2, "mira": [0.6, -27.4]},
        {"quien": "tomas", "t0": 18.0, "t1": 19.6, "gesto": "asiente"},
        {"quien": "lucia", "t0": 18.2, "mira": "tomas"},
        {"quien": "lucia", "t0": 19.8, "t1": 21.4, "gesto": "enseña"},
    ],
    "bocadillos": [
        {"quien": "lucia", "t0": 7.6, "t1": 9.8, "texto": "Papá, ¿cuánta agua le estás echando?"},
        {"quien": "tomas", "t0": 9.9, "t1": 12.0, "texto": "La de siempre. A ojo."},
        {"quien": "tomas", "t0": 18.0, "t1": 20.0, "texto": "Pues eso lo quiero yo."},
        {"quien": "lucia", "t0": 20.0, "t1": 21.8, "texto": "Es gratis, papá. Y sin clave.", "dx": -40},
    ],
    "rotulos": [{"t0": 0.6, "t1": 3.6, "texto": "Agosto. Vega del Duero.", "y": 1560}],
    "moviles": [{"t0": 12.4, "t1": 17.8, "sub": "Tu parcela · maíz · pivot", "nota": "Ejemplo de uso", "tarjetas": [
        {"titulo": "Tu parcela", "texto": "Recinto del SIGPAC y su relieve en 3D"},
        {"titulo": "Cultivo y sistema", "texto": "Maíz regado con pivot", "color": "#2f6b9a"},
        {"titulo": "Balance de la campaña", "texto": "Cuándo regar y cuánto agua cada vez", "color": "#b5762c"},
        {"titulo": "Bombeo y energía", "texto": "Lo que cuesta cada riego", "color": "#7a4a9a"}]}],
    "planos": [
        {"t0": 0, "t1": 3.8, "desde": [70, 48, -95], "hasta": [26, 22, -62], "mira": [0, 2, 42], "miraHasta": [2, 2, -20], "fov": 40},
        {"t0": 3.8, "t1": 7.6, "desde": [5.5, 2.5, -36.5], "hasta": [3.2, 2.2, -35.0], "mira": [0.5, 2.6, -8], "miraHasta": [0.2, 1.6, -24], "fov": 42},
        {"t0": 7.6, "t1": 9.9, "desde": {"de": "tomas", "off": [0.8, 1.78, -2.0]}, "mira": "@lucia", "fov": 34},
        {"t0": 9.9, "t1": 12.2, "desde": {"de": "lucia", "off": [-0.8, 1.7, -2.0]}, "mira": "@tomas", "fov": 33},
        {"t0": 12.2, "t1": 17.9, "desde": {"de": "lucia", "off": [0.5, 1.8, -1.1]}, "mira": {"de": "lucia", "off": [0.1, 1.25, 0.6]}, "fov": 44},
        {"t0": 17.9, "t1": 21.9, "desde": [6.4, 1.7, -34.4], "hasta": [5.7, 1.75, -33.4], "mira": [1.55, 1.25, -26.8], "fov": 38},
        {"t0": 21.9, "t1": 24, "desde": [5.7, 1.75, -33.4], "hasta": [12, 26, -44], "mira": [1.55, 1.45, -26.8], "miraHasta": [0, 2, 40], "fov": 42},
    ],
    "cierre": {**CIERRE, "t0": 21.8, "texto": "Tu parcela, tu cultivo y tu agua. Gratis y sin clave."},
    "locucion": ("Agosto, en la vega. Tomás riega como siempre: a ojo. Su hija le pregunta cuánta agua le está echando, y él no lo sabe. "
                 "Ella abre el simulador de riego: marca la parcela, elige maíz y pivot, y ve cuándo regar y cuánto cada vez. "
                 "Gratis y sin clave, en Lonjas Castilla y León."),
    "gancho": "¿Cuánta agua le echas al maíz? «La de siempre»",
    "texto": ["🌽 Agosto en la vega. Tomás riega su maíz como siempre: a ojo (historia inventada).",
              "Su hija abre el simulador de riego, marca la parcela del SIGPAC, elige maíz y pivot, y ve cuándo regar y cuánto agua cada vez."],
}

# ------------------------------------------------------------------ 2. La factura de la bomba (páramo, julio, atardecer)
FACTURA = {
    "ficcion": True, "duracion": 24,
    "mundo": {"tipo": "paramo", "hora": "atardecer", "semilla": 9, "cultivos": ["rastrojo", "seco", "barbecho", "girasol", "cebada"],
              "zonas": [{"x0": -70, "x1": -8, "z0": 4, "z1": 70, "cultivo": "remolacha"}],
              "coberturas": [{"x0": -64, "x1": -14, "z0": 10, "z1": 64, "marco": 12}],
              "pozos": [{"x": 0, "z": 0, "giro": 0.2, "poste": True, "pared": 0xe0d2b6}],
              "vehiculos": [{"tipo": "tractor", "x": 9, "z": -7, "giro": -0.6, "color": 0x2e6d3a}],
              "arboles": [{"tipo": "encina", "x": 40, "z": 30, "n": 9, "r": 30}, {"tipo": "encina", "x": -90, "z": -60, "n": 7, "r": 25}],
              "pueblos": [{"x": -170, "z": 210, "r": 30, "n": 24}], "caminos": [[-300, -18, 300, -14]],
              "llanos": [{"x": 0, "z": 0, "r": 40, "h": 0}, {"x": -38, "z": 36, "r": 45, "h": 0}], "nieblaCerca": 160, "nieblaLejos": 600},
    "personajes": [
        {"id": "andres", "nombre": "Andrés", "x": 2.6, "z": 3.6, "rot": 2.6, "sombrero": "gorra", "colorSombrero": 0xb03a2e, "camisa": 0x6f8f5a,
         "pantalon": 0x3c4a5a, "barba": True, "pelo": 0x2a1d14, "piel": 0xc8956f, "colorNombre": "#b03a2e"},
        {"id": "rosa", "nombre": "Rosa", "x": 16, "z": -12, "rot": -0.8, "sombrero": "paja", "camisa": 0x7a4a6a, "pantalon": 0x45403a,
         "peinado": "largo", "pelo": 0x6b4a32, "mangaCorta": True, "altura": 0.95, "piel": 0xdcae8f, "colorNombre": "#7a4a6a"},
    ],
    "acciones": [
        {"quien": "rosa", "t0": 3.4, "t1": 7.6, "anda": [[9, -4], [4.6, 2.4]]},
        {"quien": "andres", "t0": 6.8, "mira": "rosa"},
        {"quien": "rosa", "t0": 7.6, "mira": "andres"},
        {"quien": "rosa", "t0": 7.8, "t1": 10.0, "gesto": "brazos"},
        {"quien": "andres", "t0": 10.2, "t1": 12.2, "gesto": "jarras"},
        {"quien": "rosa", "t0": 12.0, "t1": 18.0, "gesto": "enseña"},
        {"quien": "andres", "t0": 12.6, "t1": 18.0, "gesto": "movil"},
        {"quien": "andres", "t0": 18.6, "t1": 20.6, "gesto": "señala", "mira": [0, 0]},
    ],
    "bocadillos": [
        {"quien": "rosa", "t0": 7.8, "t1": 10.1, "texto": "¿Has visto lo que nos ha venido de luz?"},
        {"quien": "andres", "t0": 10.2, "t1": 12.4, "texto": "Y no sé ni lo que me cuesta cada riego."},
        {"quien": "andres", "t0": 18.4, "t1": 21.4, "texto": "Así lo sé antes de encender la bomba."},
    ],
    "rotulos": [{"t0": 0.6, "t1": 3.4, "texto": "Julio. Páramo. Agua de pozo.", "y": 1560}],
    "moviles": [{"t0": 12.4, "t1": 18.2, "sub": "Bombeo y energía", "nota": "Ejemplo de uso", "tarjetas": [
        {"titulo": "Profundidad del agua", "texto": "A cuántos metros está la de tu pozo"},
        {"titulo": "Con qué bombeas", "texto": "Luz o gasóleo, y su precio", "color": "#b5762c"},
        {"titulo": "Sin saber el precio", "texto": "Usa la media del gasóleo B de la web", "color": "#2f6b9a"},
        {"titulo": "Te dice", "texto": "Horas de bomba y lo que cuesta cada riego", "color": "#b03a2e"}]}],
    "planos": [
        {"t0": 0, "t1": 3.6, "desde": [-30, 1.8, 2], "hasta": [-18, 9, -24], "mira": [-40, 1.5, 40], "miraHasta": [2, 2, 0], "fov": 44},
        {"t0": 3.6, "t1": 7.8, "desde": [-7, 2.4, -11], "hasta": [-5, 2.1, -9], "mira": [8, 1.5, -4], "miraHasta": [4, 1.4, 2.6], "fov": 42},
        {"t0": 7.8, "t1": 10.2, "desde": {"de": "andres", "off": [0.8, 1.78, -2.0]}, "mira": "@rosa", "fov": 34},
        {"t0": 10.2, "t1": 12.4, "desde": {"de": "rosa", "off": [-0.8, 1.7, -2.0]}, "mira": "@andres", "fov": 34},
        {"t0": 12.4, "t1": 18.2, "desde": {"de": "andres", "off": [-0.5, 1.85, -1.2]}, "mira": {"de": "andres", "off": [0.1, 1.3, 0.6]}, "fov": 44},
        {"t0": 18.2, "t1": 21.9, "desde": [7.8, 1.8, 10.0], "hasta": [7.2, 1.9, 9.0], "mira": [3.6, 1.3, 3.0], "fov": 38},
        {"t0": 21.9, "t1": 24, "desde": [7.2, 1.9, 9.0], "hasta": [20, 22, 24], "mira": [3.6, 1.3, 3.0], "miraHasta": [-36, 2, 36], "fov": 42},
    ],
    "cierre": {**CIERRE, "t0": 21.8, "texto": "Lo que cuesta cada riego, antes de encender la bomba. Gratis."},
    "locucion": ("Julio, en el páramo. Andrés y Rosa riegan con agua del pozo, y la factura no para de subir. ¿Cuánto cuesta cada riego? "
                 "En el simulador pones a qué profundidad está el agua, con qué bombeas y el precio, y te dice las horas de bomba "
                 "y lo que cuesta cada riego. Gratis, en Lonjas Castilla y León."),
    "gancho": "¿Cuánto te cuesta cada riego con agua de pozo?",
    "texto": ["⚡ Julio en el páramo: la factura de la bomba no para de subir (historia inventada).",
              "En el simulador de riego pones a qué profundidad está el agua, si bombeas con luz o con gasóleo y el precio, y te dice las horas de bomba y lo que cuesta cada riego."],
}

# ------------------------------------------------------------------ 3. El goteo de la abuela (huerta, primavera, mañana)
HUERTA = {
    "ficcion": True, "duracion": 24,
    "mundo": {"tipo": "huerta", "hora": "primavera", "semilla": 21, "cultivos": ["huerta", "verde", "alfalfa", "arado", "cebada"], "parcela": [22, 16],
              "zonas": [{"x0": -14, "x1": 14, "z0": -6, "z1": 16, "cultivo": "arado"}],
              "goteos": [{"x0": -10, "x1": 10, "z0": -3, "z1": 6, "entre": 1.2, "paso": 0.7, "estacas": True, "colorPlanta": 0x3f8a32, "tam": 0.34, "alto": 1.3},
                         {"x0": -10, "x1": 10, "z0": 7.5, "z1": 13, "entre": 0.9, "paso": 0.45, "colorPlanta": 0x7fb84a, "tam": 0.2, "alto": 0.6}],
              "balsas": [{"x": 18, "z": 4, "w": 6, "d": 5}],
              "pueblos": [{"x": 34, "z": 52, "r": 26, "n": 28}],
              "arboles": [{"tipo": "frutal", "x": -26, "z": 6, "n": 8, "r": 9}, {"tipo": "chopo", "x": -40, "z": 60, "n": 10, "r": 14}],
              "caminos": [[-200, -9, 200, -10]], "humedad": [], "llanos": [{"x": 0, "z": 4, "r": 30, "h": 0.2}], "nieblaCerca": 120, "nieblaLejos": 480},
    "personajes": [
        {"id": "maria", "nombre": "María", "x": -3, "z": -6.6, "rot": 0.3, "edad": "mayor", "sombrero": "panuelo", "colorSombrero": 0x5a3a6a,
         "camisa": 0x3f5a7a, "chaleco": 0x6a5a4a, "pantalon": 0x3a3a3a, "peinado": "largo", "pelo": 0xb8b4ac, "altura": 0.92, "piel": 0xd8a684, "colorNombre": "#5a3a6a"},
        {"id": "javi", "nombre": "Javi", "x": 6, "z": 1, "rot": 3.4, "camisa": 0xe09a2a, "pantalon": 0x2e3a52, "pelo": 0x24180f, "altura": 1.04,
         "piel": 0xe2b594, "colorNombre": "#c07a10"},
    ],
    "acciones": [
        {"quien": "javi", "t0": 3.2, "t1": 7.0, "anda": [[6.5, -6.2], [-1.2, -7.4]]},
        {"quien": "maria", "t0": 6.6, "mira": "javi"},
        {"quien": "javi", "t0": 7.0, "mira": "maria"},
        {"quien": "maria", "t0": 7.4, "t1": 9.8, "gesto": "rasca"},
        {"quien": "javi", "t0": 9.8, "t1": 11.6, "gesto": "señala", "mira": [0, 1]},
        {"quien": "javi", "t0": 11.8, "t1": 17.6, "gesto": "enseña", "mira": "maria"},
        {"quien": "maria", "t0": 12.0, "t1": 17.6, "gesto": "movil"},
        {"quien": "maria", "t0": 18.0, "t1": 20.0, "gesto": "niega"},
        {"quien": "javi", "t0": 20.0, "t1": 21.6, "gesto": "asiente"},
    ],
    "bocadillos": [
        {"quien": "maria", "t0": 7.4, "t1": 9.8, "texto": "¿Y cuánto rato abro el goteo?"},
        {"quien": "javi", "t0": 9.8, "t1": 11.9, "texto": "Depende de tu suelo, abuela. Mira."},
        {"quien": "maria", "t0": 18.0, "t1": 20.0, "texto": "En mis tiempos, a ojo y con la azada."},
        {"quien": "javi", "t0": 20.0, "t1": 21.8, "texto": "Y ahora, con el móvil."},
    ],
    "rotulos": [{"t0": 0.5, "t1": 3.2, "texto": "Primavera. La huerta del pueblo.", "y": 1560}],
    "moviles": [{"t0": 12.2, "t1": 17.8, "sub": "Suelo de la parcela · goteo", "nota": "Ejemplo de uso", "tarjetas": [
        {"titulo": "Tu suelo", "texto": "Arena, limo y arcilla, de los mapas de suelo"},
        {"titulo": "El agua que guarda", "texto": "Si es arenoso, riegos cortos y más seguidos", "color": "#b5762c"},
        {"titulo": "Diseño", "texto": "Goteros, marco y sectores", "color": "#2f6b9a"},
        {"titulo": "Cuaderno de riegos", "texto": "Apunta cada riego desde el móvil", "color": "#5a3a6a"}]}],
    "planos": [
        {"t0": 0, "t1": 3.4, "desde": [-2.5, 1.4, -4.5], "hasta": [-4, 2.2, -8.5], "mira": [1, 0.2, 2], "miraHasta": [0, 0.6, 3], "fov": 44},
        {"t0": 3.4, "t1": 7.4, "desde": [-9, 2.6, -14], "hasta": [-7, 2.2, -13], "mira": [1, 1, -4], "miraHasta": [-2, 1.2, -6.8], "fov": 40},
        {"t0": 7.4, "t1": 9.8, "desde": {"de": "javi", "off": [0.75, 1.82, -1.9]}, "mira": "@maria", "fov": 34},
        {"t0": 9.8, "t1": 12.0, "desde": {"de": "maria", "off": [-0.7, 1.55, -1.9]}, "mira": "@javi", "fov": 36},
        {"t0": 12.0, "t1": 17.8, "desde": {"de": "maria", "off": [0.45, 1.65, -1.0]}, "mira": {"de": "maria", "off": [0.1, 1.15, 0.5]}, "fov": 44},
        {"t0": 17.8, "t1": 21.9, "desde": [-2.5, 1.6, -15.5], "hasta": [-2.0, 1.7, -14.5], "mira": [-2.1, 1.2, -7.0], "fov": 36},
        {"t0": 21.9, "t1": 24, "desde": [-2.0, 1.7, -14.5], "hasta": [-6, 18, -26], "mira": [-2.1, 1.2, -7.0], "miraHasta": [0, 0, 6], "fov": 42},
    ],
    "cierre": {**CIERRE, "t0": 21.8, "texto": "Cuándo regar y cuánto, según tu suelo. Gratis y sin clave."},
    "locucion": ("Primavera, en la huerta del pueblo. Javi ha puesto goteo en los tomates de su abuela. ¿Cuánto rato hay que abrirlo? "
                 "Depende del suelo. El simulador mira la textura de tu parcela y cuánta agua guarda, y te dice cuándo regar "
                 "y cuánto cada vez. Gratis y sin clave, en Lonjas Castilla y León."),
    "gancho": "¿Cuánto rato hay que abrir el goteo?",
    "texto": ["🍅 Primavera en la huerta: Javi ha puesto goteo en los tomates de su abuela (historia inventada).",
              "¿Cuánto rato hay que abrirlo? Depende del suelo: el simulador de riego mira la textura de tu parcela y cuánta agua guarda, y te dice cuándo regar y cuánto cada vez."],
}

# ------------------------------------------------------------------ 4. La tormenta en la ladera (ladera, septiembre, tormenta)
LADERA = {
    "ficcion": True, "duracion": 24,
    "mundo": {"tipo": "ladera", "hora": "tormenta", "semilla": 33, "cultivos": ["arado", "rastrojo", "barbecho", "verde"], "parcela": [60, 40], "giroParcelas": 0.04,
              "zonas": [{"x0": -40, "x1": 30, "z0": -50, "z1": 50, "cultivo": "arado"}],
              "lluvia": {"x": 6, "z": 0, "ancho": 90, "n": 6000},
              "regueros": [{"puntos": [[-8, -48], [-6, -30], [-10, -12], [-6, 6], [-9, 24], [-7, 44]], "t0": 2, "t1": 12, "ancho": 0.55},
                           {"puntos": [[4, -46], [6, -26], [2, -8], [5, 10], [3, 30]], "t0": 4, "t1": 14, "ancho": 0.4},
                           {"puntos": [[-20, -40], [-18, -20], [-22, 0], [-17, 18]], "t0": 5, "t1": 15, "ancho": 0.35}],
              "humedad": [{"x": -7, "z": 40, "r": 12}, {"x": 3, "z": 28, "r": 8}],
              "arboles": [{"tipo": "encina", "x": 30, "z": -8, "n": 1}, {"tipo": "pino", "x": 60, "z": -40, "n": 14, "r": 26}],
              "vehiculos": [{"tipo": "pickup", "x": 24, "z": 14, "giro": 1.2, "color": 0x5a6a7a}],
              "pueblos": [{"x": -120, "z": 230, "r": 30, "n": 22}], "caminos": [[22, -200, 26, 200]], "nubes": [], "nieblaCerca": 70, "nieblaLejos": 330},
    "personajes": [
        {"id": "pedro", "nombre": "Pedro", "x": 14.6, "z": 6.6, "rot": -1.5, "sombrero": "gorra", "colorSombrero": 0x2a2a2a, "camisa": 0xe8c23a,
         "pantalon": 0x2f3540, "pelo": 0x1e1612, "piel": 0xd09a74, "colorNombre": "#b38a10"},
        {"id": "luis", "nombre": "Luis", "x": 22, "z": 12, "rot": -2.2, "sombrero": "boina", "colorSombrero": 0x3a3328, "camisa": 0x4f5f7f, "chaleco": 0x3a4a3a,
         "pantalon": 0x3b3b36, "bigote": True, "pelo": 0x5a4a3a, "piel": 0xc48f6a, "colorNombre": "#4f5f7f"},
    ],
    "acciones": [
        {"quien": "pedro", "t0": 4.2, "t1": 8.0, "gesto": "señala"},
        {"quien": "luis", "t0": 3.6, "t1": 7.4, "anda": [[19, 9.6], [16.4, 7.8]]},
        {"quien": "luis", "t0": 8.0, "mira": "pedro"},
        {"quien": "pedro", "t0": 8.2, "mira": "luis"},
        {"quien": "pedro", "t0": 7.8, "t1": 10.2, "gesto": "brazos"},
        {"quien": "luis", "t0": 12.0, "t1": 17.8, "gesto": "enseña"},
        {"quien": "pedro", "t0": 12.2, "t1": 17.8, "gesto": "movil"},
        {"quien": "pedro", "t0": 18.2, "t1": 20.4, "gesto": "asiente"},
    ],
    "bocadillos": [
        {"quien": "pedro", "t0": 7.8, "t1": 10.2, "texto": "Toda el agua baja por el mismo sitio."},
        {"quien": "luis", "t0": 10.2, "t1": 12.2, "texto": "Haz llover en el simulador y lo ves."},
        {"quien": "pedro", "t0": 18.2, "t1": 21.4, "texto": "Así sé dónde poner cada sector."},
    ],
    "rotulos": [{"t0": 0.5, "t1": 3.6, "texto": "Septiembre. Tormenta en la ladera.", "y": 1560}],
    "moviles": [{"t0": 12.2, "t1": 18.0, "sub": "Tu parcela en 3D · lluvia", "nota": "Ejemplo de uso", "tarjetas": [
        {"titulo": "Relieve en 3D", "texto": "El terreno del IGN, con curvas de nivel"},
        {"titulo": "Lluvia en 3D", "texto": "Haz llover y mira por dónde corre el agua", "color": "#2f6b9a"},
        {"titulo": "Zonas bajas", "texto": "Dónde se encharca la parcela", "color": "#b5762c"},
        {"titulo": "Diseño", "texto": "Sectores según la pendiente", "color": "#4f5f7f"}]}],
    "planos": [
        {"t0": 0, "t1": 3.8, "desde": [-2, 26, -70], "hasta": [6, 14, -44], "mira": [-6, 0, 10], "miraHasta": [-2, 0, 20], "fov": 44, "temblor": 0.08},
        {"t0": 3.8, "t1": 7.8, "desde": [20, 2.4, 1], "hasta": [19, 2.2, 2.5], "mira": [-6, -1, 18], "miraHasta": [15, 1.2, 7.5], "fov": 40},
        {"t0": 7.8, "t1": 10.2, "desde": {"de": "luis", "off": [-0.8, 1.75, -2.0]}, "mira": "@pedro", "fov": 34},
        {"t0": 10.2, "t1": 12.2, "desde": {"de": "pedro", "off": [0.8, 1.75, -2.0]}, "mira": "@luis", "fov": 34},
        {"t0": 12.2, "t1": 18.0, "desde": {"de": "pedro", "off": [0.45, 1.85, -1.1]}, "mira": {"de": "pedro", "off": [0.1, 1.3, 0.6]}, "fov": 44},
        {"t0": 18.0, "t1": 21.9, "desde": [8, 2.4, 14], "hasta": [9, 2.5, 13], "mira": [15.6, 1.4, 7.4], "fov": 40},
        {"t0": 21.9, "t1": 24, "desde": [9, 2.5, 13], "hasta": [30, 24, 30], "mira": [15.6, 1.4, 7.4], "miraHasta": [-6, 0, 10], "fov": 44},
    ],
    "cierre": {**CIERRE, "t0": 21.8, "texto": "Haz llover sobre tu parcela y mira por dónde corre el agua. Gratis."},
    "locucion": ("Tormenta de septiembre en la ladera. El agua baja toda por el mismo sitio y se lleva la tierra. "
                 "En el simulador de riego ves tu parcela en tres dimensiones, con su relieve, y puedes hacer llover para ver "
                 "por dónde corre el agua y dónde se encharca. Gratis y sin clave, en Lonjas Castilla y León."),
    "gancho": "Haz llover sobre tu parcela… en el móvil",
    "texto": ["⛈️ Tormenta en la ladera: el agua baja toda por el mismo sitio y se lleva la tierra (historia inventada).",
              "En el simulador de riego ves tu parcela en 3D con su relieve, puedes hacer llover para ver por dónde corre el agua y dónde se encharca, y diseñar los sectores según la pendiente."],
}

HISTORIAS = {"historia-tomas": TOMAS, "historia-factura": FACTURA, "historia-huerta": HUERTA, "historia-ladera": LADERA}


def estirar(spec: dict, segundos: float) -> dict:
    """Si la voz dura más que la historia, alarga todos los tiempos en la misma proporción (planos, acciones, bocadillos…)."""
    total = spec.get("duracion", 24)
    if segundos <= total:
        return spec
    f = segundos / total

    def esc(v, clave=""):
        if isinstance(v, dict):
            return {k: (round(x * f, 2) if k in ("t0", "t1", "duracion") and isinstance(x, (int, float)) else esc(x, k)) for k, x in v.items()}
        if isinstance(v, list):
            return [esc(x) for x in v]
        return v
    return esc(spec)


def spec(nombre: str) -> dict:
    """Lo que se le pasa a historia.js (sin los textos para Instagram)."""
    import copy
    h = copy.deepcopy(HISTORIAS[nombre])
    for k in ("locucion", "gancho", "texto"):
        h.pop(k, None)
    return h
