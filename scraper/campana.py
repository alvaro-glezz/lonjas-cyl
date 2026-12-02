"""Campaña de diciembre de 2026 en Instagram y Facebook: del 2 al 31 de diciembre, cada día

  ~7:43 Madrid   franja «manana»  → 1 POST (carrusel). «Hoy en las lonjas» si hay sesiones nuevas; si no, el tema del día.
  ~13:13 Madrid  franja «reel»    → 1 REEL 2D con estética de dibujo animado (scraper/dos/, dos2d.py).
  21:00 Madrid   franja «diario»  → 1 REEL 3D (reels30.py, motor scraper/tres/), con un ambiente distinto cada día.

Mientras dura, el resto de franjas (historia, tarde, hortalizas, legumbres, extra) no publica. El 1 de enero vuelve sola
la programación de siempre. Para que el feed no se repita:
  · el post cambia de diseño cada día (6 diseños, posts.py) y de tema;
  · el reel 2D cambia de estilo (7 estilos), de tipo de escena principal y de tema;
  · el reel 3D cambia de ambiente (7) y de lado de cámara;
  · el mismo día, el 2D nunca trata el tema del 3D.
Si un tema no tiene datos ese día, entra uno de reserva con datos: nunca se inventa una cifra.
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

INICIO, FIN = date(2026, 12, 2), date(2026, 12, 31)
FRANJAS = ("manana", "reel", "diario")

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
    "2026-12-10": ("semana", "notas", "pizarra", "europa:cebada-pienso", "bloques"),
    "2026-12-11": ("mundo:trigo", "dato", "noche", "consejo:siex", "suave"),
    "2026-12-12": ("consejo:unidades", "consejo", "kraft", "ranking:trigo", "periodico"),
    "2026-12-13": ("ranking:maiz", "camino", "papel", "semana", "oscuro"),
    "2026-12-14": ("plazos", "pizarra", "menta", "consejo:negociar", "kraft"),
    "2026-12-15": ("evolucion:cebada", "curva", "cuaderno", "ranking:lechazo", "editorial"),
    "2026-12-16": ("consejo:siex", "consejo", "navidad", "gasoleo", "bloques"),
    "2026-12-17": ("europa:cebada-pienso", "barras", "noche", "consejo:leer", "suave"),
    "2026-12-18": ("camion", "dato", "papel", "ranking:cebada", "periodico"),
    "2026-12-19": ("ranking:trigo", "pizarra", "kraft", "europa:maiz", "oscuro"),
    "2026-12-20": ("consejo:tratar", "consejo", "menta", "semana", "kraft"),
    "2026-12-21": ("semana", "notas", "cuaderno", "consejo:avisos", "editorial"),
    "2026-12-22": ("gasoleo", "pizarra", "navidad", "ranking:maiz", "bloques"),
    "2026-12-23": ("ranking:lechazo", "camino", "papel", "consejo:cuaderno", "suave"),
    "2026-12-24": ("consejo:leer", "consejo", "navidad", "ranking:trigo", "periodico"),
    "2026-12-25": ("semana", "notas", "noche", "consejo:negociar", "oscuro"),
    "2026-12-26": ("ranking:cebada", "barras", "kraft", "europa:trigo-panificable", "kraft"),
    "2026-12-27": ("consejo:avisos", "consejo", "menta", "ranking:lechazo", "editorial"),
    "2026-12-28": ("ranking:maiz", "pizarra", "cuaderno", "semana", "bloques"),
    "2026-12-29": ("europa:maiz", "barras", "noche", "consejo:seguros", "suave"),
    "2026-12-30": ("camion", "dato", "papel", "ranking:trigo", "periodico"),
    "2026-12-31": ("plazos", "pizarra", "navidad", "consejo:cuaderno", "oscuro"),
}
RESERVA_2D = [("semana", "notas"), ("ranking:trigo", "barras"), ("ranking:cebada", "pizarra"), ("calendario", "pizarra"),
              ("consejo:leer", "consejo"), ("consejo:negociar", "consejo")]


def activa(hoy: date) -> bool:
    return INICIO <= hoy <= FIN


def ambiente_3d(hoy: date) -> tuple[str, bool] | None:
    """(ambiente, cámara en espejo) del reel 3D de hoy, o None fuera de la campaña."""
    if not activa(hoy):
        return None
    i = (hoy - INICIO).days
    return FIESTAS.get(hoy.isoformat(), AMBIENTES[i % len(AMBIENTES)]), i % 2 == 1


def plan(hoy: date) -> dict | None:
    p = PLAN.get(hoy.isoformat())
    if not p:
        return None
    t2, esc, estilo, tp, dis = p
    return {"tema_2d": t2, "escena_2d": esc, "estilo_2d": estilo, "post_tema": tp, "diseno": dis,
            "post_reserva": ["semana", "ranking:trigo", "consejo:leer"]}


def tema_3d(hoy: date) -> str:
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
    spec = {"estilo": p["estilo_2d"], "escenas": [portada_2d(titulo, hoy, "CONSEJO" if tema.startswith("consejo") else "HOY"), *escenas, {"tipo": "cierre", "dur": 3.5, "web": WEB.replace("https://", "").rstrip("/")}]}
    base = f"{hoy}-dibujo-{tema.replace(':', '-')}"
    texto = "\n".join([f"✏️ {titulo}", "", *lineas, "", pie_texto(WEB), "Precios orientativos.", "",
                       etiquetas("#reels", "#agricultura", "#campo")])[:2150]
    return {"tipo": "dibujo", "id": base, "texto": texto, "video": base + ".mp4", "spec": spec, "tema": tema}


def post(datos: dict, estado: dict, hoy: date) -> dict | None:
    p = plan(hoy)
    if not p:
        return None
    import posts
    t3 = tema_3d(hoy)
    if _choca(p["post_tema"], t3) or _choca(p["post_tema"], p["tema_2d"]):
        p = {**p, "post_tema": next(t for t in p["post_reserva"] if not _choca(t, t3) and not _choca(t, p["tema_2d"]))}
    return posts.contenido(p, datos, estado, hoy)


if __name__ == "__main__":
    datos = json.loads((Path(__file__).resolve().parent.parent / "data" / "precios.json").read_text(encoding="utf-8"))
    for f in sorted(PLAN):
        d = date.fromisoformat(f)
        r = reel_2d(datos, d)
        print(f, "| 3D:", tema_3d(d), ambiente_3d(d), "| 2D:", r and (r["tema"], r["spec"]["estilo"]), "| post:", plan(d)["post_tema"], plan(d)["diseno"])
