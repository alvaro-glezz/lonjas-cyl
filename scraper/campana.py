"""Campaña de diciembre de 2026 en Instagram y Facebook: del 2 de diciembre al 8 de enero, cada día

  ~7:43 Madrid   franja «manana»  → 1 POST (carrusel). «Hoy en las lonjas» si hay sesiones nuevas; si no, el tema del día.
  ~13:13 Madrid  franja «reel»    → 1 REEL 2D con estética de dibujo animado (scraper/dos/, dos2d.py).
  21:00 Madrid   franja «diario»  → 1 REEL 3D (reels30.py, motor scraper/tres/), con un ambiente distinto cada día.

Mientras dura, el resto de franjas (historia, tarde, hortalizas, legumbres, extra) no publica. El 9 de enero vuelve sola
la programación de siempre.

Del 10 dic al 8 ene sigue el «Plan de crecimiento de @lonjas.cyl» (Claude Doc, 9 dic): reels con hook en la portada,
historias del paisano (ficción, con el dato real al final), adivina el precio, la peor semana para vender… Cada vídeo
lleva una plantilla distinta: el 2D, una combinación (estilo, escena) que no se repite en los 30 días (13 estilos); el
3D, una (ambiente, cámara, escena principal) que tampoco se repite (13 ambientes). Lo comprueba test_campana. Para que el feed no se repita:
  · el post cambia de diseño cada día (6 diseños, posts.py) y de tema;
  · el reel 2D cambia de estilo (7 estilos), de tipo de escena principal y de tema;
  · el reel 3D cambia de ambiente (7) y de lado de cámara;
  · el mismo día, el 2D nunca trata el tema del 3D.
Si un tema no tiene datos ese día, entra uno de reserva con datos: nunca se inventa una cifra.
"""
from __future__ import annotations

import json
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

INICIO, FIN = date(2026, 12, 2), date(2027, 1, 10)
INICIO_TRIPLE = date(2026, 12, 30)        # 3 reels 3D al día hasta el 10 ene (orden del 30 dic): historias/fabrica.py
FRANJAS_TRIPLE = ("extra", "tarde", "diario")
FRANJAS = ("manana", "reel", "diario")
INICIO_CONV = date(2026, 12, 15)          # plan de conversión (informe del 14 dic): ver al final del archivo
FRANJAS_CONV = ("tarde", "diario")

# Tema principal del reel 3D de cada día (para que el 2D y el post no lo repitan). n → tema
TEMA_3D = {11: "cerdo", 12: "consejo:avisos", 13: "maiz", 14: "semana", 15: "consejo:negociar", 16: "gasoleo", 17: "lechazo",
           18: "evolucion", 19: "app", 20: "diferencias", 21: "semana", 22: "camion", 23: "girasol", 24: "app", 25: "centeno",
           26: "trigo", 27: "lechones", 28: "semana", 29: "gasoleo", 30: "app", 31: "trigo", 32: "europa", 33: "lechazo", 34: "app",
           35: "gasoleo", 36: "mundo", 37: "consejo:cuaderno", 38: "cebada", 39: "semana", 40: "app"}

AMBIENTES = ["noche", "dorado", "nieve", "atardecer", "menta", "campo", "navidad"]
FIESTAS = {"2026-12-24": "navidad", "2026-12-25": "nieve", "2026-12-31": "navidad"}

# fecha: (tema 2D, escena principal, estilo 2D, tema del post, diseño del post)
PLAN = {
    "2026-12-03": ("ranking:trigo", "camino", "cuaderno", "europa:trigo-pienso", "editorial"),
    "2026-12-04": ("consejo:cuaderno", "consejo", "kraft", "ranking:cebada", "bloques"),
    "2026-12-05": ("europa:trigo-pienso", "barras", "noche", "consejo:seguros", "suave"),
    "2026-12-06": ("ranking:lechazo", "pizarra", "papel", "semana", "periodico"),
    "2026-12-07": ("consejo:seguros", "consejo", "menta", "ranking:trigo", "oscuro"),
    "2026-12-08": ("ranking:cebada", "barras", "navidad", "consejo:unidades", "kraft"),
    "2026-12-09": ("gasoleo", "camino", "cuaderno", "ranking:maiz", "editorial"),
}
# ---------- 10 dic – 8 ene: plan de crecimiento (un elemento por día, en orden) ----------
INICIO_PLAN = date(2026, 12, 10)
ESTILOS_2D = ["papel", "trigal", "noche", "cuaderno", "terracota", "cielo", "kraft", "lavanda", "pizarra", "periodico", "menta", "invierno"]   # «navidad», solo en Nochebuena
AMBIENTES_3D = ["dorado", "niebla", "amanecer", "cielo", "noche", "trigal", "lluvia", "atardecer", "menta", "invierno", "campo", "nieve"]   # + navidad en Nochevieja
DISENOS = ["editorial", "bloques", "suave", "periodico", "oscuro", "kraft"]
# (tema del reel 2D, escena principal, hook de la portada)
PLAN_2D = [
    ("historia:comprador", "consejo", "Tu comprador ya sabe este dato. ¿Y tú?"),
    ("ranking:cebada", "camino", "¿Dónde se paga más la cebada esta semana?"),
    ("adivina:trigo", "dato", "Tres segundos: ¿a cuánto se pagó el trigo?"),
    ("consejo:precios9", "consejo", "El mismo trigo, un precio en cada lonja. ¿Por qué?"),
    ("evolucion:trigo", "curva", "Así se ha movido el trigo en ocho semanas"),
    ("historia:whatsapp", "consejo", "Mándaselo al que siempre vende el primero"),
    ("gasoleo", "pizarra", "Gasóleo B: ¿dónde está más barato?"),
    ("consejo:errores", "consejo", "El error que más dinero cuesta al vender el grano"),
    ("ranking:lechazo", "barras", "¿Cuánto vale hoy un lechazo? Depende de dónde lo vendas"),
    ("consejo:tratar", "consejo", "No trates mañana sin mirar esto"),
    ("tarde:cebada", "dato", "Si vendiste la cebada en la peor semana, mira esto"),
    ("historia:vuelve", "consejo", "El comprador vuelve a llamar. Esta vez, con números"),
    ("ranking:trigo", "camino", "Antes de Nochebuena: ¿dónde se paga más el trigo?"),
    ("semana", "notas", "Lo que se movió de verdad esta semana"),
    ("historia:navidad", "consejo", "¿Cuánto ha costado el lechazo de esta noche?"),
    ("camion", "dato", "Navidad en euros: un camión de trigo, lonja a lonja"),
    ("europa:trigo-pienso", "barras", "En Europa el trigo se paga distinto. ¿Dónde está España?"),
    ("consejo:negociar", "consejo", "La lonja no es lo que cobras"),
    ("mundo:trigo", "dato", "Todos dicen que va a subir. Esto dice el USDA"),
    ("consejo:seguros", "consejo", "Si te cae una piedra, tienes 7 días"),
    ("agosto:trigo", "curva", "El trigo desde agosto, de un vistazo"),
    ("ranking:cebada", "pizarra", "Último precio del año: la cebada, lonja a lonja"),
    ("consejo:avisos", "consejo", "Que el móvil te avise cuando llegue tu precio"),
    ("adivina:cebada", "dato", "Tres segundos: ¿a cuánto se pagó la cebada?"),
    ("consejo:cuaderno", "consejo", "En 2027 cambia cómo apuntas los tratamientos"),
    ("calendario", "pizarra", "¿Qué lonja cotiza cada día?"),
    ("historia:2027", "consejo", "Propósito de año nuevo: no vender sin mirar esto"),
    ("ranking:maiz", "camino", "¿Dónde se paga más el maíz?"),
    ("ranking:trigo", "pizarra", "Primera semana del año: ¿dónde se paga más el trigo?"),
    ("europa:cebada-pienso", "barras", "La cebada en Europa: ¿cómo está España?"),
]
# (tema del reel 3D, escena principal, hook de la portada)
PLAN_3D = [
    ("semana", "flechas", "La semana en las lonjas, en 20 segundos"),
    ("consejo:tratar", "tarjetas", "No trates el fin de semana sin mirar esto"),
    ("ranking:maiz", "podio", "El podio del maíz"),
    ("camion", "marcador", "Este camión de trigo vale más en otra lonja"),
    ("ranking:cebada", "barras", "La cebada, lonja a lonja"),
    ("mundo:maiz", "marcador", "El maíz del mundo: lo que dice el USDA"),
    ("ranking:trigo", "podio", "El podio del trigo"),
    ("tarde:trigo", "curva", "Lo que cuesta vender el trigo en la peor semana"),
    ("consejo:leer", "tarjetas", "Cómo leer una tablilla en 20 segundos"),
    ("adivina:maiz", "marcador", "¿Adivinas a cuánto se pagó el maíz?"),
    ("europa:maiz", "barras", "El maíz: España frente a Europa"),
    ("ranking:lechazo", "podio", "Lechazo para Navidad: ¿quién paga más?"),
    ("evolucion:cebada", "curva", "La cebada en ocho semanas"),
    ("gasoleo-marcador", "marcador", "El gasóleo B, antes de las fiestas"),
    ("fijo:feliz-navidad", "navidad", "Feliz Navidad"),
    ("ranking:trigo", "barras", "Navidad: ¿quién paga más el trigo?"),
    ("consejo:siex", "tarjetas", "SIEX: qué es y qué cambia para ti"),
    ("semana", "flechas", "La semana en las lonjas"),
    ("tarde:maiz", "curva", "Lo que cuesta vender el maíz en la peor semana"),
    ("ranking:cebada", "podio", "El podio de la cebada"),
    ("camion", "marcador", "El último camión del año: ¿dónde vale más?"),
    ("fijo:adios", "adios", "Adiós 2026, hola 2027"),
    ("gasoleo-marcador", "marcador", "Año nuevo: el gasóleo B, hoy"),
    ("ranking:trigo", "podio", "El primer podio del trigo de 2027"),
    ("europa:trigo-pienso", "barras", "El trigo: España frente a Europa"),
    ("agosto:cebada", "curva", "La cebada desde agosto, de un vistazo"),
    ("ranking:lechazo", "barras", "El lechazo, pasadas las fiestas"),
    ("mundo:trigo", "marcador", "Lo que dice el mundo del trigo"),
    ("semana", "flechas", "La semana en las lonjas"),
    ("consejo:tratar", "tarjetas", "¿Se puede tratar con helada? Míralo antes"),
]
POST_PLAN = ["consejo:siex", "europa:trigo-pienso", "semana", "ranking:cebada", "consejo:leer", "ranking:trigo", "consejo:negociar",
             "ranking:maiz", "consejo:seguros", "semana", "ranking:trigo", "consejo:cuaderno", "ranking:maiz", "consejo:avisos",
             "ranking:cebada", "semana", "consejo:tratar", "ranking:lechazo", "gasoleo", "europa:cebada-pienso", "consejo:siex",
             "semana", "ranking:maiz", "consejo:seguros", "ranking:lechazo", "gasoleo", "ranking:trigo", "consejo:negociar",
             "ranking:cebada", "consejo:avisos"]
FIESTAS_2D = {"2026-12-24": "navidad", "2026-12-31": "noche"}        # Nochebuena y Nochevieja
FIESTAS_3D = {"2026-12-24": "nieve", "2026-12-31": "navidad"}


def _repartir() -> tuple[list[str], list[str]]:
    """Estilo 2D y ambiente 3D de cada día: ninguna plantilla (estilo + escena; ambiente + cámara + escena) se repite en
    los 30 días, ningún estilo ni ambiente se repite en 3 días seguidos y el 2D y el 3D del mismo día no comparten nombre."""
    estilos, ambientes, usados2, usados3 = [], [], set(), set()
    for i, ((_, esc2, _), (_, esc3, _)) in enumerate(zip(PLAN_2D, PLAN_3D)):
        dia = (INICIO_PLAN + timedelta(days=i)).isoformat()
        recientes2, recientes3 = estilos[-2:], ambientes[-2:]
        e = FIESTAS_2D.get(dia) or next(x for k in range(len(ESTILOS_2D)) for x in [ESTILOS_2D[(i + k) % len(ESTILOS_2D)]]
                                        if (x, esc2) not in usados2 and x not in recientes2)
        espejo = i % 2 == 1
        a = FIESTAS_3D.get(dia) or next(x for k in range(len(AMBIENTES_3D)) for x in [AMBIENTES_3D[(i + k) % len(AMBIENTES_3D)]]
                                     if (x, espejo, esc3) not in usados3 and x not in recientes3 and x != e)
        estilos.append(e); ambientes.append(a); usados2.add((e, esc2)); usados3.add((a, espejo, esc3))
    return estilos, ambientes


def _i(hoy: date) -> int | None:
    i = (hoy - INICIO_PLAN).days
    return i if 0 <= i < len(PLAN_2D) else None


def estilo_2d(hoy: date) -> str:
    return _REPARTO[0][_i(hoy)]


def plan_3d(hoy: date) -> dict | None:
    """Reel 3D del plan de crecimiento: tema, escena principal, hook, ambiente y cámara."""
    if conversion(hoy):
        return plan_conv(hoy)
    i = _i(hoy)
    if i is None:
        return None
    tema, tipo, gancho = PLAN_3D[i]
    amb = _REPARTO[1][i]
    return {"tema": tema, "tipo": tipo, "gancho": gancho, "ambiente": amb, "espejo": i % 2 == 1}


_REPARTO = _repartir()

RESERVA_2D = [("semana", "notas"), ("ranking:trigo", "barras"), ("ranking:cebada", "pizarra"), ("calendario", "pizarra"),
              ("consejo:leer", "consejo"), ("consejo:negociar", "consejo")]


def activa(hoy: date) -> bool:
    return INICIO <= hoy <= FIN


def franjas(hoy: date) -> tuple[str, ...]:
    """Franjas que publican hoy durante la campaña."""
    if triple(hoy):
        return FRANJAS_TRIPLE
    return FRANJAS_CONV if conversion(hoy) else FRANJAS


def triple(hoy: date) -> bool:
    """30 dic – 10 ene: tres reels 3D al día (14:30 vídeo de plugin, 18:47 historia de riego, 21:00 historia con precios)."""
    return INICIO_TRIPLE <= hoy <= FIN


def ambiente_3d(hoy: date) -> tuple[str, bool] | None:
    """(ambiente, cámara en espejo) del reel 3D de hoy, o None fuera de la campaña."""
    if not activa(hoy):
        return None
    p3 = plan_3d(hoy)
    if p3:
        return p3["ambiente"], p3["espejo"]
    i = (hoy - INICIO).days
    return FIESTAS.get(hoy.isoformat(), AMBIENTES[i % len(AMBIENTES)]), i % 2 == 1


def plan(hoy: date) -> dict | None:
    if conversion(hoy):                                  # desde el 15 dic: ni post de relleno ni reel 2D
        return None
    i = _i(hoy)
    if i is not None:
        t2, esc, gancho = PLAN_2D[i]
        return {"tema_2d": t2, "escena_2d": esc, "estilo_2d": estilo_2d(hoy), "post_tema": POST_PLAN[i], "diseno": DISENOS[(i + 1) % len(DISENOS)],
                "post_reserva": ["semana", "ranking:trigo", "consejo:leer", "consejo:negociar"], "gancho": gancho}
    p = PLAN.get(hoy.isoformat())
    if not p:
        return None
    t2, esc, estilo, tp, dis = p
    return {"tema_2d": t2, "escena_2d": esc, "estilo_2d": estilo, "post_tema": tp, "diseno": dis,
            "post_reserva": ["semana", "ranking:trigo", "consejo:leer"]}


def tema_3d(hoy: date) -> str:
    p3 = plan_3d(hoy)
    if p3:
        return p3["tema"]
    import reels30
    g = reels30.de_hoy(hoy)
    return TEMA_3D.get(g["n"], "") if g else ""


def _choca(tema: str, otro: str) -> bool:
    if not otro:
        return False
    a, b = tema.split(":")[-1], otro.split(":")[-1]
    return a == b or tema == otro or (tema.startswith("ranking:") and a == b)


# ---------- reel 2D ----------

def portada_2d(titulo: str, hoy: date, sello: str = "HOY") -> dict:
    from reels30 import DIAS
    from instagram import corto
    return {"tipo": "portada", "dur": 3, "titulo": titulo, "sub": f"{DIAS[hoy.weekday()]} {corto(hoy.isoformat())}", "sello": sello}


def escenas_2d(tema: str, escena: str, datos: dict, hoy: date):
    """(escenas, líneas, título) del reel 2D, o None. Añade una segunda escena distinta cuando hay datos para ella."""
    import temas
    c = temas.generar(tema, datos, hoy, tipo=escena)
    if not c:
        return None
    escenas, lineas = list(c[0]), list(c[1])
    titulo = escenas[0]["titulo"]
    clase, _, arg = tema.partition(":")
    if clase == "ranking":                              # el podio en barras/pizarra/camino + cuánto se mueve en 8 semanas
        e = temas.evolucion(datos, hoy, arg)
        if e:
            escenas += e[0]
            lineas += ["", *e[1]]
        titulo = f"{temas.n_(arg)}: ¿quién paga más?"
    elif clase == "camion":
        r = temas.ranking(datos, hoy, "trigo", tipo="pizarra", titulo="Trigo por lonja")
        if r:
            escenas += r[0]
    elif clase == "mundo":
        e = temas.europa(hoy, "trigo-pienso", tipo="barras")
        if e:
            escenas += e[0]
            lineas += ["", *e[1]]
    return escenas, lineas, titulo


def reel_2d(datos: dict, hoy: date, estado: dict | None = None) -> dict | None:
    p = plan(hoy)
    if not p:
        return None
    t3 = tema_3d(hoy)
    candidatos = [(p["tema_2d"], p["escena_2d"])] + [x for x in RESERVA_2D if x[0] != p["tema_2d"]]
    for tema, esc in candidatos:
        if _choca(tema, t3) or _choca(tema, p["post_tema"]) and tema != p["tema_2d"]:
            continue
        c = escenas_2d(tema, esc, datos, hoy)
        if c:
            break
    else:
        return None
    escenas, lineas, titulo = c
    from paginas import WEB
    from instagram import etiquetas, pie_texto
    gancho = p.get("gancho") if tema == p["tema_2d"] else None        # el hook solo si sale el tema previsto
    sello = "HISTORIA" if tema.startswith("historia") else "JUEGO" if tema.startswith("adivina") else "CONSEJO" if tema.startswith("consejo") else "HOY"
    spec = {"estilo": p["estilo_2d"], "escenas": [portada_2d(gancho or titulo, hoy, sello), *escenas, {"tipo": "cierre", "dur": 3.5, "web": WEB.replace("https://", "").rstrip("/")}]}
    base = f"{hoy}-dibujo-{tema.replace(':', '-')}"
    cabeza = [f"✏️ {gancho}", titulo] if gancho and gancho != titulo else [f"✏️ {titulo}"]
    import locucion
    import redes
    texto = "\n".join([*cabeza, "", *lineas, "", "Si conoces a alguien que vaya a vender, mándaselo.", "", pie_texto(WEB), redes.aviso_voz(),
                       "Precios orientativos.", "", etiquetas("#reels", "#agricultura", "#campo")])[:2150]
    guion = locucion.guion(escenas, gancho or titulo, ficcion=tema.startswith("historia:"))
    return {"tipo": "dibujo", "id": base, "texto": texto, "video": base + ".mp4", "spec": spec, "tema": tema, "voz": True, "guion": guion}


# ---------- reel 3D del plan de crecimiento ----------
RESERVA_3D = [("semana", "flechas"), ("consejo:leer", "tarjetas"), ("consejo:negociar", "tarjetas")]


def escenas_3d(tema: str, tipo: str, datos: dict, hoy: date):
    """(escenas, líneas, título) del reel 3D, o None si faltan datos."""
    import reels30
    import temas
    if tema == "fijo:feliz-navidad":
        return reels30.NAVIDAD, ["Feliz Navidad de parte de Lonjas CyL: precios de todas las lonjas de Castilla y León, comparador, "
                                 "Europa y mundo y avisos por Telegram. Gratis."], "Feliz Navidad"
    if tema == "fijo:adios":
        return reels30.ADIOS, ["Gracias por seguirnos en 2026. Desde el 1 de enero de 2027 los tratamientos fitosanitarios se apuntan en "
                               "cuaderno digital. Feliz año nuevo."], "Adiós 2026, hola 2027"
    if tema == "gasoleo-marcador":
        c = temas.gasoleo_marcador()
    elif tema.startswith("consejo:"):
        c = temas.consejo(tema.split(":", 1)[1], tipo="tarjetas")
        if c:
            c = ([{**c[0][0], "dur": 4.5 * len(c[0][0]["items"])}], c[1])
    elif tema.startswith("evolucion:") or tema.startswith("agosto:"):
        c = temas.generar(tema, datos, hoy)
    elif tema.startswith(("tarde:", "adivina:")):
        c = temas.generar(tema, datos, hoy, tipo="marcador")          # versión 3D: fichas que giran, no cifra dibujada
    elif tema.startswith("historia:"):
        c = temas.generar(tema, datos, hoy, tipo="tarjetas")
    else:
        c = temas.generar(tema, datos, hoy, tipo=tipo)
    if not c:
        return None
    return list(c[0]), list(c[1]), c[0][0].get("titulo", "")


def reel_3d(datos: dict, hoy: date) -> dict | None:
    """El reel 3D de hoy según el plan de crecimiento (10 dic – 8 ene), o None si hoy no hay plan."""
    p3 = plan_3d(hoy)
    if not p3:
        return None
    import reels30
    from instagram import corto, etiquetas, pie_texto
    from paginas import WEB
    tema, gancho = p3["tema"], p3["gancho"]
    c = escenas_3d(tema, p3["tipo"], datos, hoy)
    if not c:
        for t, tp in RESERVA_3D:
            if t != tema and not _choca(t, (plan(hoy) or {}).get("tema_2d", "")):
                c = escenas_3d(t, tp, datos, hoy)
                if c:
                    print(f"[campana] Reel 3D «{tema}»: faltan datos; sale el de reserva «{t}».")
                    tema, gancho = t, None
                    break
    if not c:
        return None
    escenas, lineas, titulo = c
    conv = p3.get("conversion", False)
    if conv:                                             # plan de conversión: reel corto, la cifra cuanto antes
        escenas = escenas[:MAX_ESCENAS_CONV]
    portada = {"tipo": "portada", "dur": 2 if conv else 3, "titulo": gancho or titulo, "sub": f"Lonjas CyL · {reels30.DIAS[hoy.weekday()].lower()} {corto(hoy.isoformat())}"}
    cierre = {"tipo": "cierre", "dur": 3 if conv else 3.5, "web": WEB.replace("https://", "").rstrip("/")}
    if conv:                                             # como mucho ~20 s: se acortan las escenas del medio
        medio = sum(e.get("dur", 0) for e in escenas)
        sobra = medio - (SEGUNDOS_CONV - portada["dur"] - cierre["dur"])
        if medio and sobra > 0:
            f = 1 - sobra / medio
            escenas = [{**e, "dur": round(e.get("dur", 0) * f, 2)} if e.get("dur") else e for e in escenas]
    spec = {"escenas": [portada, *escenas, cierre], "ambiente": p3["ambiente"], "espejo": p3["espejo"]}
    base = f"{hoy}-diario-{tema.replace(':', '-')}"
    cabeza = [f"🎬 {gancho}", titulo] if gancho and titulo and gancho != titulo else [f"🎬 {gancho or titulo}"]
    import locucion
    import redes
    texto = "\n".join([*cabeza, "", *lineas, "", "Mándaselo a quien le pueda servir.", "", pie_texto(WEB), redes.aviso_voz(),
                       "Precios orientativos.", "", etiquetas("#reels", "#lonjas", "#agricultura")])[:2150]
    if conv:
        texto = texto_conv(cabeza, lineas, "Mándaselo a quien vaya a vender esta semana.")
    guion = locucion.guion(escenas, gancho or titulo, ficcion=tema.startswith("historia:"), **({"maximo": FRASES_CONV} if conv else {}))
    return {"tipo": "tres", "n": 0, "id": base, "texto": texto, "video": base + ".mp4", "spec": spec, "voz": True, "guion": guion, "tema": tema}


def post(datos: dict, estado: dict, hoy: date) -> dict | None:
    p = plan(hoy)
    if not p:
        return None
    import posts
    t3 = tema_3d(hoy)
    if _choca(p["post_tema"], t3) or _choca(p["post_tema"], p["tema_2d"]):
        p = {**p, "post_tema": next(t for t in p["post_reserva"] if not _choca(t, t3) and not _choca(t, p["tema_2d"]))}
    return posts.contenido(p, datos, estado, hoy)


# ---------- 15 dic – 8 ene: plan de conversión (informe de Instagram del 14 dic) ----------
# Qué dijo el informe (14 nov–13 dic): visualizaciones ×3, pero toques al enlace −35 % (de 9,1 a 1,9 por cada 1.000
# visualizaciones) y casi ningún seguidor nuevo en diciembre con 3–4 piezas al día. Lo que funciona: historia con euros
# (Julián, 65 seguidores), gasóleo B por provincias, camión de trigo en euros y educativo visual. Lo que no: el post de
# relleno, el reel 2D diario, las comparativas genéricas y publicar las sesiones a las 23:00.
# Por eso, desde el 15 dic: UN reel al día a las 21:00 (lunes a sábado; el domingo, descanso) y el carrusel de sesión a
# las 18:47 SOLO cuando hay sesión nueva. Reels más cortos (portada de 2 s, como mucho 2 escenas, voz de 5 frases) y
# un solo llamado a la acción: la app («Precios de hoy», en el enlace del perfil). Telegram, solo en historias.
# fecha: (tema, escena principal, hook de la portada) — None = no se publica reel
PLAN_CONV = {
    "2026-12-15": ("gasoleo-marcador", "marcador", "Gasóleo B: ¿en qué provincia te sale más barato?"),
    "2026-12-16": ("camion", "marcador", "Este camión de trigo vale más en otra lonja"),
    "2026-12-17": ("historia:comprador", "tarjetas", "Vendió el trigo en cinco minutos. ¿Hizo bien?"),
    "2026-12-18": ("gasoleo-marcador", "marcador", "Gasóleo B esta semana: ¿en qué provincia te sale más barato?"),  # el del 15 no salió (GitHub)
    "2026-12-19": ("tarde:cebada", "curva", "Lo que pierdes vendiendo la cebada en la peor semana"),
    "2026-12-20": None,
    "2026-12-21": ("historia:whatsapp", "tarjetas", "Mándaselo al que siempre vende el primero"),
    "2026-12-22": ("gasoleo-marcador", "marcador", "Gasóleo B antes de Navidad: provincia a provincia"),
    "2026-12-23": ("camion", "marcador", "Un camión de trigo: ¿cuántos euros de diferencia?"),
    "2026-12-24": ("historia:navidad", "tarjetas", "¿Cuánto ha costado el lechazo de esta noche?"),
    "2026-12-25": ("fijo:feliz-navidad", "navidad", "Feliz Navidad"),
    "2026-12-26": ("tarde:trigo", "curva", "Lo que pierdes vendiendo el trigo en la peor semana"),
    "2026-12-27": None,
    "2026-12-28": ("historia:vuelve", "tarjetas", "El comprador vuelve a llamar. Esta vez, con números"),
    "2026-12-29": ("gasoleo-marcador", "marcador", "Gasóleo B: la provincia más barata para cerrar el año"),
    "2026-12-30": ("camion", "marcador", "El último camión del año: ¿dónde vale más?"),
    "2026-12-31": ("fijo:adios", "adios", "Adiós 2026, hola 2027"),
    "2027-01-01": None,
    "2027-01-02": ("consejo:leer", "tarjetas", "Sube, baja, repite, s/c: la lonja en 15 segundos"),
    "2027-01-03": None,
    "2027-01-04": ("historia:2027", "tarjetas", "Propósito para 2027: no vender sin mirar esto"),
    "2027-01-05": ("gasoleo-marcador", "marcador", "Primer gasóleo B de 2027, provincia a provincia"),
    "2027-01-06": ("camion", "marcador", "Primer camión de trigo de 2027: ¿dónde vale más?"),
    "2027-01-07": ("adivina:trigo", "marcador", "Tres segundos: ¿a cuánto se pagó el trigo?"),
    "2027-01-08": ("consejo:errores", "tarjetas", "El error que más dinero cuesta al vender el grano"),
}
MAX_ESCENAS_CONV, FRASES_CONV, SEGUNDOS_CONV = 2, 5, 20
FIESTAS_CONV = {"2026-12-24": "nieve", "2026-12-25": "navidad", "2026-12-31": "navidad"}


def conversion(hoy: date) -> bool:
    return INICIO_CONV <= hoy <= FIN


def descanso(hoy: date) -> bool:
    """¿Día sin reel en el plan de conversión? (domingos y Año Nuevo)."""
    return conversion(hoy) and PLAN_CONV.get(hoy.isoformat(), 0) is None


def _repartir_conv() -> dict[str, tuple[str, bool]]:
    """Ambiente y cámara de cada reel: ninguna plantilla (ambiente + cámara + escena) se repite y ningún ambiente sale en
    dos reels seguidos ni con dos de distancia."""
    out, usados, recientes = {}, set(), []
    for k, dia in enumerate(sorted(d for d, v in PLAN_CONV.items() if v)):
        tipo = PLAN_CONV[dia][1]
        espejo = k % 2 == 1
        a = FIESTAS_CONV.get(dia) or next(x for j in range(len(AMBIENTES_3D)) for x in [AMBIENTES_3D[(k + j) % len(AMBIENTES_3D)]]
                                          if (x, espejo, tipo) not in usados and x not in recientes[-2:])
        out[dia] = (a, espejo)
        usados.add((a, espejo, tipo)); recientes.append(a)
    return out


_REPARTO_CONV = _repartir_conv()


def plan_conv(hoy: date) -> dict | None:
    p = PLAN_CONV.get(hoy.isoformat())
    if not p:
        return None
    tema, tipo, gancho = p
    amb, espejo = _REPARTO_CONV[hoy.isoformat()]
    return {"tema": tema, "tipo": tipo, "gancho": gancho, "ambiente": amb, "espejo": espejo, "conversion": True}


LLAMADA = "👉 Todas las lonjas, comparadas y gratis: enlace del perfil, «Precios de hoy»."


def texto_conv(cabeza: list[str], lineas: list[str], extra: str = "", voz: bool = True) -> str:
    """Pie del plan de conversión: el gancho, UNA llamada a la acción arriba (la app), los datos y pocas etiquetas."""
    from instagram import etiquetas
    import redes
    partes = [*cabeza, "", LLAMADA, "", *lineas, ""]
    if extra:
        partes += [extra, ""]
    partes += [*([redes.aviso_voz()] if voz else []), "Precios orientativos: confírmalos con tu lonja o comprador.", "",
               etiquetas("#lonjas", "#agricultura", "#castillayleon")]
    return "\n".join(partes)[:2150]


def post_sesiones(datos: dict, estado: dict, hoy: date) -> dict | None:
    """Carrusel de la tarde (18:47): solo si hay sesión nueva. Abre con el mayor cambio y lleva un solo llamado (la app)."""
    import posts
    it = posts.contenido({"post_tema": None, "diseno": DISENOS[hoy.toordinal() % len(DISENOS)]}, datos, estado, hoy, solo_sesiones=True)
    if not it:
        return None
    cab = it["texto"].split("\n", 1)[0]
    portada = it["slides"][0]
    if portada.get("grande"):                            # «Paja de cebada en León: +3 €/t» en vez de «sesión nueva»
        cab = f"📊 {portada['grande_pie'].split(':')[0]}: {portada['grande']}"
    cuerpo = [x for x in it.get("lineas", [])]
    while cuerpo and not cuerpo[-1]:
        cuerpo.pop()
    return {**it, "texto": texto_conv([cab], cuerpo, "Guárdalo para comparar el próximo día de lonja.", voz=False)}


if __name__ == "__main__":
    datos = json.loads((Path(__file__).resolve().parent.parent / "data" / "precios.json").read_text(encoding="utf-8"))
    for f in sorted(PLAN):
        d = date.fromisoformat(f)
        r = reel_2d(datos, d)
        print(f, "| 3D:", tema_3d(d), ambiente_3d(d), "| 2D:", r and (r["tema"], r["spec"]["estilo"]), "| post:", plan(d)["post_tema"], plan(d)["diseno"])
