"""Los reels diarios en 3D (data/reels-30.json: 1–30 del 22 nov al 21 dic de 2026 y 31–40 hasta el 31 dic), a las 21:00 de Madrid, SIN VOZ
(el dueño entregará su voz; hasta entonces, solo música). Las cifras salen de los datos reales del día; si faltan,
ese día no se publica nada (nunca se inventa un precio).

  python scraper/reels30.py N [carpeta]          crea el reel N (1-30) con los datos de hoy, sin publicar
  python scraper/reels30.py --spec N             muestra las escenas (JSON) del reel N
"""
from __future__ import annotations

import json
import math
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import redes  # noqa: E402
from instagram import NOMBRES, corto, etiquetas, nombre_corto, pie_texto  # noqa: E402
from paginas import WEB, num  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
GUIONES = RAIZ / "data" / "reels-30.json"
GAS_HIST = RAIZ / "data" / "gasoleo-historial.json"
DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
RESUMEN = ["trigo", "cebada", "maiz", "centeno", "girasol", "cerdo-normal", "lechazo", "lechones"]


def guiones() -> list[dict]:
    return json.loads(GUIONES.read_text(encoding="utf-8"))["reels"]


def de_hoy(hoy: date) -> dict | None:
    return next((r for r in guiones() if r["fecha"] == hoy.isoformat()), None)


def _leer(ruta: Path):
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _n(k: str) -> str:
    return NOMBRES.get(k, k).capitalize()


def _dir(p: dict) -> int:
    a, b = p.get("ant"), p.get("act")
    return 0 if a is None or b is None or abs(b - a) < 1e-9 else (1 if b > a else -1)


def _cambio(p: dict) -> str:
    a, b = p.get("ant"), p.get("act")
    if a is None or b is None:
        return "sin referencia"
    return "repite" if abs(b - a) < 1e-9 else f"{redes.signo(b - a, 2 if abs(b - a) < 1 else 0)} {p.get('unidad', '')}".strip()


# ---------- escenas con datos ----------

def barras_producto(datos, hoy, clave, forma="silo", color="paja", titulo=None, sub=None):
    r = redes.ranking(datos, clave, hoy)
    if not r:
        return None
    items = [{"etiqueta": nombre_corto(l), "valor": p["act"], "texto": num(p["act"]), "destacar": i == 0} for i, (l, p) in enumerate(r["filas"])]
    fechas = sorted({l["fecha"] for l, _ in r["filas"]})
    esc = {"tipo": "barras", "dur": 8, "forma": forma, "color": color, "titulo": titulo or f"{_n(clave)}: ¿dónde se paga más?",
           "sub": sub or f"{r['unidad']} · sesiones del {corto(fechas[0])} al {corto(fechas[-1])}" if len(fechas) > 1 else f"{r['unidad']} · sesión del {corto(fechas[0])}",
           "items": items, "nota": f"Diferencia: {num(r['filas'][0][1]['act'] - r['filas'][-1][1]['act'])} {r['unidad']}"}
    lineas = [f"• {nombre_corto(l)}: {num(p['act'])} {r['unidad']} ({_cambio(p)}, {corto(l['fecha'])})" for l, p in r["filas"]]
    return esc, lineas


def producto_y_evolucion(datos, hoy, clave, forma, color):
    """Ranking de lonjas (si hay al menos dos) y evolución de 8 semanas en la lonja con más historial."""
    escenas, lineas = [], []
    out = barras_producto(datos, hoy, clave, forma, color)
    if out:
        escenas.append(out[0]); lineas += out[1]
    s = serie(datos, clave, hoy)
    if s and len(s[2]) >= 4:
        nombre, u, pts = s
        v0, v1 = pts[0][1], pts[-1][1]
        escenas.append({"tipo": "curva", "dur": 7, "titulo": f"{_n(clave)} en {nombre}", "sub": f"Últimas 8 semanas · {u}",
                        "series": [{"nombre": _n(clave), "valores": [v for _, v in pts], "inicio": num(v0), "fin": f"{num(v1)} {u}",
                                    "color": "paja" if color in ("paja", "baja") else "pino"}]})
        lineas += ["", f"En {nombre}, del {corto(pts[0][0])} al {corto(pts[-1][0])}: {num(v0)} → {num(v1)} {u} ({redes.signo((v1 - v0) / v0 * 100, 1)} %)."]
    return (escenas, lineas) if escenas else None


def flechas_lonja(filas, titulo, sub=""):
    items = [{"etiqueta": p["producto"][:22], "dir": _dir(p), "texto": _cambio(p)} for p in filas[:8]]
    return {"tipo": "flechas", "dur": 6, "titulo": titulo, "sub": sub, "items": items}


def resumen_semana(datos, hoy):
    items, lineas = [], []
    for k in RESUMEN:
        r = redes.ranking(datos, k, hoy, dias=8)
        if not r:
            continue
        l, p = max(r["filas"], key=lambda x: abs((x[1].get("act") or 0) - (x[1].get("ant") or x[1].get("act") or 0)))
        items.append({"etiqueta": _n(k), "dir": _dir(p), "texto": f"{_cambio(p)} · {nombre_corto(l)}"})
        lineas.append(f"• {_n(k)}: {_cambio(p)} en {nombre_corto(l)} ({num(p['act'])} {p['unidad']})")
    if len(items) < 3:
        return None
    sube = [i["etiqueta"] for i in items if i["dir"] > 0]
    baja = [i["etiqueta"] for i in items if i["dir"] < 0]
    esc = [{"tipo": "flechas", "dur": 8, "titulo": "La semana en las lonjas", "sub": "El mayor cambio de cada producto, últimos 8 días", "items": items[:8]}]
    return esc, lineas + ["", f"Suben: {', '.join(sube) or 'ninguno'}. Bajan: {', '.join(baja) or 'ninguno'}."]


def serie(datos, clave, hoy, semanas=8):
    ev = redes.evolucion(datos, clave, hoy, semanas)
    if not ev:
        return None
    nombre, pts = max(ev["series"], key=lambda s: len(s[1]))
    return nombre, ev["unidad"], pts


def curva_trigo_cebada(datos, hoy):
    series, lineas = [], []
    for k, color in (("trigo", "paja"), ("cebada", "pino")):
        s = serie(datos, k, hoy)
        if not s or len(s[2]) < 4:
            continue
        nombre, u, pts = s
        v0, v1 = pts[0][1], pts[-1][1]
        series.append({"nombre": f"{_n(k)} · {nombre}", "valores": [v for _, v in pts], "inicio": num(v0), "fin": f"{num(v1)} {u}", "color": color})
        lineas.append(f"• {_n(k)} ({nombre}): {num(v0)} → {num(v1)} {u} ({redes.signo((v1 - v0) / v0 * 100, 1)} %), del {corto(pts[0][0])} al {corto(pts[-1][0])}")
    if not series:
        return None
    return [{"tipo": "curva", "dur": 9, "titulo": "Ocho semanas de mercado", "sub": "Lonja con más historial de cada producto", "series": series}], lineas


def gas_provincias():
    import semana
    g = semana.datos_gasoleo(_leer(RAIZ / "data" / "gasoleo.json"))
    if not g:
        return None
    items = [{"etiqueta": p["nombre"], "valor": p["media"], "texto": num(p["media"], 3), "destacar": i == 0} for i, p in enumerate(g["provincias"])]
    esc = [{"tipo": "barras", "dur": 9, "forma": "gota", "color": "pino", "titulo": "Gasóleo B por provincia",
            "sub": f"Precio medio · €/l · {corto(g['fecha'][:10])}", "items": items,
            "nota": f"Media de Castilla y León: {num(g['cyl'], 3)} €/l" if g.get("cyl") else ""}]
    lineas = [f"{i}. {p['nombre']}: {num(p['media'], 3)} €/l de media" for i, p in enumerate(g["provincias"], 1)]
    return esc, lineas + ["", f"Precios del Ministerio para la Transición Ecológica ({g['fecha'][:10]})."]


def gas_baratas():
    g = _leer(RAIZ / "data" / "gasoleo.json")
    if not g:
        return None
    todas = sorted(((b, p["nombre"]) for p in g.get("provincias", []) if p.get("cyl") for b in p.get("baratas", [])), key=lambda x: x[0]["precio"])[:5]
    if len(todas) < 3:
        return None
    items = [{"etiqueta": (b.get("municipio") or b.get("localidad") or "")[:18], "valor": b["precio"], "texto": num(b["precio"], 3), "destacar": i == 0}
             for i, (b, _) in enumerate(todas)]
    esc = [{"tipo": "barras", "dur": 9, "forma": "gota", "color": "pino", "titulo": "Las 5 más baratas", "sub": f"Gasóleo B en Castilla y León · €/l · {corto(g['fecha'][:10])}",
            "items": items, "nota": "Precio en cada gasolinera según el Ministerio"}]
    lineas = [f"{i}. {b.get('nombre', '')}, {b.get('municipio', '')} ({prov}): {num(b['precio'], 3)} €/l" for i, (b, prov) in enumerate(todas, 1)]
    return esc, lineas + ["", f"Precios del Ministerio para la Transición Ecológica ({g['fecha'][:10]}). Confírmalo antes de ir."]


def gas_mes(hoy):
    g, h = _leer(RAIZ / "data" / "gasoleo.json"), _leer(GAS_HIST)
    if not g or not h:
        return None
    ids = [p["id"] for p in g.get("provincias", []) if p.get("cyl")]
    desde = (hoy - timedelta(days=28)).isoformat()
    por_dia: dict[str, list[float]] = {}
    for i in ids:
        for f, media, *_ in h.get(i, []):
            if f >= desde and media:
                por_dia.setdefault(f, []).append(media)
    dias = sorted(f for f, v in por_dia.items() if len(v) == len(ids))
    if len(dias) < 7:
        return None
    vals = [sum(por_dia[f]) / len(ids) for f in dias]
    esc = [{"tipo": "curva", "dur": 9, "titulo": "El gasóleo B en un mes", "sub": "Media de las 9 provincias de Castilla y León · €/l",
            "series": [{"nombre": "Media CyL", "valores": vals, "inicio": num(vals[0], 3), "fin": f"{num(vals[-1], 3)} €/l", "color": "pino"}]}]
    return esc, [f"Del {corto(dias[0])} al {corto(dias[-1])}: de {num(vals[0], 3)} a {num(vals[-1], 3)} €/l ({redes.signo(vals[-1] - vals[0], 3)} €/l).",
                 "Media de las nueve provincias. Precios del Ministerio para la Transición Ecológica."]


def leon(datos, hoy, mesa, forma, color):
    import hortalizas
    r = hortalizas.patatas(datos, hoy, mesa)
    if not r:
        return None
    l, filas = r
    top = sorted(filas, key=lambda p: -p["act"])
    dec = 2 if any(not float(p["act"]).is_integer() for p in filas) else None
    items = [{"etiqueta": p["producto"][:14], "valor": p["act"], "texto": num(p["act"], dec), "destacar": i == 0} for i, p in enumerate(top[:7])]
    nombre = "Patatas" if mesa == "hortalizas" else "Alubias"
    esc = [{"tipo": "barras", "dur": 9, "forma": forma, "color": color, "titulo": f"{nombre} · Lonja de León",
            "sub": f"{filas[0]['unidad']} · sesión del {corto(l['fecha'])}", "items": items},
           flechas_lonja(filas, "Frente a la semana anterior", f"Sesión del {corto(l['fecha'])}")]
    return esc, [f"• {p['producto']}: {num(p['act'], dec)} {p['unidad']} ({_cambio(p)})" for p in filas] + ["", "Fuente: Lonja de León."]


def diferencias(datos, hoy):
    import semana
    filas = semana.datos_diferencias(datos, hoy)[:6]
    if len(filas) < 3:
        return None
    items = [{"etiqueta": _n(f["clave"]), "valor": f["dif"] / max(1e-9, f["alto"] if "alto" in f else 1), "texto": f"{num(f['dif'])} {f['unidad'].replace('€/', '€/')}"}
             for f in filas]
    # La altura es la diferencia en porcentaje del precio más bajo: así se comparan productos con unidades distintas.
    for it, f in zip(items, filas):
        r = redes.ranking(datos, f["clave"], hoy)
        it["valor"] = f["dif"] / r["filas"][-1][1]["act"] * 100
    items[max(range(len(items)), key=lambda i: items[i]["valor"])]["destacar"] = True
    esc = [{"tipo": "barras", "dur": 9, "forma": "columna", "color": "pino", "titulo": "¿Cuánto cambia según la lonja?",
            "sub": "De la que más paga a la que menos · altura = diferencia en %", "items": items}]
    return esc, [f"• {_n(f['clave'])}: {num(f['dif'])} {f['unidad']} ({f['alta']} › {f['baja']})" for f in filas] + ["", "Cada lonja cotiza su propia calidad."]


def camion(datos, hoy):
    r = redes.ranking(datos, "trigo", hoy)
    if not r or r["unidad"] != "€/t":
        return None
    (la, pa), (lb, pb) = r["filas"][0], r["filas"][-1]
    items = [{"etiqueta": nombre_corto(la), "valor": pa["act"] * 25, "texto": f"{num(pa['act'] * 25, 0)} €", "destacar": True},
             {"etiqueta": nombre_corto(lb), "valor": pb["act"] * 25, "texto": f"{num(pb['act'] * 25, 0)} €"}]
    esc = [{"tipo": "barras", "dur": 8, "forma": "columna", "color": "paja", "titulo": "Un camión de 25 t de trigo",
            "sub": f"Al precio de la lonja que más paga y de la que menos ({num(pa['act'])} y {num(pb['act'])} €/t)", "items": items,
            "nota": f"Diferencia: {num((pa['act'] - pb['act']) * 25, 0)} € por camión"}]
    return esc, [f"• {nombre_corto(la)}: 25 t × {num(pa['act'])} €/t = {num(pa['act'] * 25, 0)} €",
                 f"• {nombre_corto(lb)}: 25 t × {num(pb['act'])} €/t = {num(pb['act'] * 25, 0)} €",
                 "", "Cálculo con el precio publicado por cada lonja; no incluye portes ni calidad."]


def termometro(datos, hoy, clave="trigo"):
    s = serie(datos, clave, hoy, semanas=12)
    if not s or len(s[2]) < 6:
        return None
    nombre, u, pts = s
    vals = [v for _, v in pts]
    hoyv, lo, hi = vals[-1], min(vals), max(vals)
    pos = 0.5 if hi == lo else (hoyv - lo) / (hi - lo)
    donde = "en la parte alta" if pos >= 0.67 else "en la parte baja" if pos <= 0.33 else "en la zona media"
    items = [{"etiqueta": "Mínimo", "valor": lo, "texto": num(lo)}, {"etiqueta": "Hoy", "valor": hoyv, "texto": num(hoyv), "destacar": True},
             {"etiqueta": "Máximo", "valor": hi, "texto": num(hi)}]
    esc = [{"tipo": "barras", "dur": 8, "forma": "gota", "color": "baja" if pos >= 0.67 else "pino", "titulo": f"Termómetro del {NOMBRES.get(clave, clave)}",
            "sub": f"{nombre} · {u} · últimas 12 semanas", "items": items, "nota": f"Hoy está {donde} de su rango"}]
    return esc, [f"{_n(clave)} en {nombre}: hoy {num(hoyv)} {u}; en 12 semanas, mínimo {num(lo)} y máximo {num(hi)}. Está {donde}."]


def lechones(datos, hoy):
    out = barras_producto(datos, hoy, "lechones", forma="columna", color="pino2", titulo="Lechones por lonja")
    if not out:
        return None
    esc, lineas = out
    seg = next((l for l in datos.get("lonjas", []) if l["id"] == "segovia"), None)
    coch = next((p for p in (seg or {}).get("precios", []) if p.get("clave") == "cochinillo" and p.get("act") is not None), None)
    escenas = [esc]
    if coch and seg["fecha"] >= (hoy - timedelta(days=14)).isoformat():
        escenas.append({"tipo": "tarjetas", "dur": 4, "titulo": "Cochinillo de Segovia", "items": [
            {"titulo": f"{num(coch['act'])} {coch['unidad']}", "texto": f"{coch['producto']} · sesión del {corto(seg['fecha'])} · {_cambio(coch)}"}]})
        lineas.append(f"• Cochinillo (Segovia): {num(coch['act'])} {coch['unidad']} ({_cambio(coch)})")
    return escenas, lineas


def centeno_avena(datos, hoy):
    escenas, lineas = [], []
    for k, color in (("centeno", "pino2"), ("avena", "paja")):
        out = barras_producto(datos, hoy, k, forma="silo", color=color)
        if out:
            out[0]["dur"] = 6
            escenas.append(out[0]); lineas += [f"{_n(k)}:"] + out[1]
    return (escenas, lineas) if escenas else None


def calendario(datos):
    activas = [l for l in datos.get("lonjas", []) if l.get("estado") != "suspendida" and l.get("dia")]
    if not activas:
        return None
    orden = sorted(activas, key=lambda l: DIAS.index(l["dia"]) if l["dia"] in DIAS else 9)
    items = [{"titulo": l["dia"], "texto": f"{l.get('nombre', l['id'])} ({l.get('provincia', '')})"} for l in orden]
    return [{"tipo": "tarjetas", "dur": 2.6 * len(items), "titulo": "¿Qué lonja cotiza cada día?", "items": items}], \
        [f"• {l['dia']}: {l.get('nombre', l['id'])}" for l in orden]


# ---------- reels sin datos ----------

FIJOS = {
    1: ([{"tipo": "mesa", "dur": 8, "titulo": "Una mesa, dos partes", "sub": "Compradores y vendedores acuerdan un precio de referencia", "pizarra": "Precio de referencia"},
         {"tipo": "tarjetas", "dur": 8, "titulo": "¿Qué es una lonja?", "items": [
             {"titulo": "No es una subasta", "texto": "Es un acuerdo semanal que sirve de guía a todo el sector."},
             {"titulo": "Cada lonja, su día", "texto": "En Castilla y León cotizan en días distintos de la semana."},
             {"titulo": "Todas juntas", "texto": "Las ves en Lonjas CyL, gratis y en cuanto salen."}]}],
        ["En una lonja, compradores y vendedores se sientan a la misma mesa y acuerdan un precio de referencia.",
         "No es una subasta: es un acuerdo que sirve de guía a todo el sector. Cada lonja cotiza un día distinto."]),
    4: ([{"tipo": "tarjetas", "dur": 12, "titulo": "Tonelada, kilo vivo, kilo canal", "items": [
            {"titulo": "€/t", "texto": "Los cereales y las oleaginosas se cotizan por tonelada (1.000 kg)."},
            {"titulo": "€/kg vivo", "texto": "El ganado en vivo: por cada kilo que pesa el animal."},
            {"titulo": "€/kg canal", "texto": "Por cada kilo de canal, tras el sacrificio. Por eso es más alto que en vivo."},
            {"titulo": "Antes de comparar", "texto": "Mira siempre la unidad: si no coincide, no se puede comparar."}]}],
        ["€/t: cereales y oleaginosas, por tonelada.", "€/kg vivo: por cada kilo del animal.",
         "€/kg canal: por cada kilo de canal tras el sacrificio; por eso es más alto.", "Compara siempre con la misma unidad."]),
    10: ([{"tipo": "flechas", "dur": 6, "titulo": "Cómo leer una lonja", "sub": "Frente a la sesión anterior", "items": [
             {"etiqueta": "Sube", "dir": 1, "texto": "más que la semana pasada"}, {"etiqueta": "Baja", "dir": -1, "texto": "menos que la semana pasada"},
             {"etiqueta": "Repite", "dir": 0, "texto": "el mismo precio"}]},
          {"tipo": "tarjetas", "dur": 4, "titulo": "¿Y «s/c»?", "items": [{"titulo": "Sin cotización", "texto": "Ese día no hubo acuerdo de precio para ese producto, o no hubo operaciones."}]}],
         ["Sube / baja: frente a la sesión anterior.", "Repite: el mismo precio que la semana pasada.", "s/c: sin cotización ese día."]),
    12: ([{"tipo": "movil", "dur": 10, "titulo": "Avisos de precio por Telegram", "sub": "Gratis, en el robot @lonjascyl_bot", "items": [
             {"titulo": "Abre el robot", "texto": "Busca @lonjascyl_bot en Telegram y pulsa Iniciar."},
             {"titulo": "Escribe tu aviso", "texto": "Por ejemplo: «aviso trigo salamanca más de 240»."},
             {"titulo": "Te avisa solo", "texto": "Cuando la lonja pase de ese precio, te llega un mensaje."},
             {"titulo": "Tus avisos", "texto": "Escribe «avisos» para verlos y «borrar» para quitarlos."}]}],
         ["Abre @lonjascyl_bot en Telegram y escribe, por ejemplo: «aviso trigo salamanca más de 240».",
          "Cuando la lonja pase de ese precio, te llega un aviso. Gratis."]),
    15: ([{"tipo": "tarjetas", "dur": 12, "titulo": "El precio de la lonja no es el que cobras", "items": [
             {"titulo": "Calidad", "texto": "Peso específico, humedad, proteína… cambian el precio final."},
             {"titulo": "Portes", "texto": "Quién pone el transporte y hasta dónde."},
             {"titulo": "Pago", "texto": "Al contado o a plazo: no vale lo mismo."},
             {"titulo": "Úsalo para negociar", "texto": "La lonja es tu referencia para hablar con datos."}]}],
         ["El precio de la lonja es una referencia: al final cuentan la calidad, los portes, la forma y el plazo de pago y la cantidad.",
          "Úsalo para negociar con datos."]),
    19: ([{"tipo": "movil", "dur": 10, "titulo": "Mi pizarra", "sub": "Tus productos de un vistazo", "items": [
             {"titulo": "Toca la estrella", "texto": "En cada producto que te interese."},
             {"titulo": "Mi pizarra", "texto": "Al abrir Lonjas CyL los verás juntos, con su último precio."},
             {"titulo": "Sin registrarte", "texto": "Se guarda en tu móvil. Gratis."}]}],
         ["Toca la estrella en los productos que te interesan y aparecerán juntos en «Mi pizarra» al abrir Lonjas CyL.", "Sin registrarte y gratis."]),
    24: ([{"tipo": "movil", "dur": 10, "titulo": "Compara lonjas", "sub": "En la app, gratis", "items": [
             {"titulo": "Elige el producto", "texto": "Por ejemplo, trigo o lechazo."},
             {"titulo": "Pulsa comparar", "texto": "Verás todas las lonjas ordenadas de mayor a menor precio."},
             {"titulo": "Con su fecha", "texto": "Cada precio indica de qué sesión es."}]}],
         ["Elige el producto y pulsa comparar: todas las lonjas ordenadas, con la fecha de cada sesión."]),
    30: ([{"tipo": "tarjetas", "dur": 12, "titulo": "Todo Lonjas CyL", "items": [
             {"titulo": "Precios", "texto": "Todas las lonjas de Castilla y León, en cuanto salen."},
             {"titulo": "Comparar", "texto": "Qué lonja paga más por tu producto."},
             {"titulo": "Gasóleo B", "texto": "La gasolinera más barata de tu municipio."},
             {"titulo": "Avisos y comentario", "texto": "Avisos por Telegram y un comentario cada sábado."}]}],
         ["Precios de todas las lonjas de Castilla y León, comparador, gasóleo agrícola, avisos por Telegram y un comentario cada sábado. Gratis."]),
}


# ---------- reels extra (fuera de la serie de 30), programados en data/programados.json ----------

MESES_H = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
PROGRAMADOS = RAIZ / "data" / "programados.json"


def _fecha_h(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{redes.en_palabras(d.day)} de {MESES_H[d.month - 1]}"


def _seguros(hoy: date) -> list[dict]:
    pl = _leer(RAIZ / "data" / "plazos.json") or {}
    return sorted((p for p in pl.get("plazos", []) if p.get("tipo") == "seguro" and p["inicio"] <= hoy.isoformat() <= p["fin"]),
                  key=lambda p: p["fin"])


def extra(nombre: str, hoy: date) -> tuple[dict, list[str], str] | None:
    """(spec, líneas del texto, guion de la voz) de un reel extra, con las fechas reales de data/plazos.json."""
    seg = _seguros(hoy)
    if not seg:
        return None
    por_id = {p["id"]: p for p in seg}
    if nombre == "seguros-anuncio":
        CORTOS = {"seguro-herbaceos-secano-2027": "Secano", "seguro-herbaceos-regadio-2027": "Regadío", "seguro-ganado-plan-2026": "Ganado",
                  "seguro-girasol-regadio-2027": "Girasol", "seguro-herbaceos-modulo-p-2027": "Módulo P", "seguro-cereal-primavera-2027": "Maíz"}
        corto_t = lambda p: CORTOS.get(p["id"], p["titulo"].replace("Seguro de ", "").replace("Seguros de ", "").split(" (")[0][:10])
        items = [{"etiqueta": corto_t(p), "valor": (date.fromisoformat(p["fin"]) - hoy).days,
                  "texto": corto(p["fin"]), "destacar": i == 0} for i, p in enumerate(seg[:5])]
        primero = seg[0]
        escenas = [
            {"tipo": "barras", "dur": 8, "forma": "columna", "color": "pino", "titulo": "¿Hasta cuándo puedes contratar?",
             "sub": "Seguros agrarios en Castilla y León · altura = días que quedan", "items": items,
             "nota": f"El primero en cerrar: {corto(primero['fin'])} ({(date.fromisoformat(primero['fin']) - hoy).days} días)"},
            {"tipo": "tarjetas", "dur": 9, "titulo": "Nuevo en Lonjas CyL", "items": [
                {"titulo": "Calendario de seguros", "texto": "Herbáceos, cereal de regadío, maíz, girasol y ganado, con su cuenta atrás."},
                {"titulo": "Dónde verlo", "texto": "En la app: Campo › Plazos. Cada seguro con su fuente oficial (BOE o Agroseguro)."},
                {"titulo": "Confírmalo", "texto": "La fecha que vale es la que te dé tu tomador o mediador de seguros."}]},
        ]
        frases = [f"El que antes cierra es el de {primero['titulo'].replace('Seguro de ', '').split(' (')[0]}: se contrata hasta el {_fecha_h(primero['fin'])}."]
        if "seguro-herbaceos-regadio-2027" in por_id and "seguro-ganado-plan-2026" in por_id:
            frases.append(f"El de cereal en regadío y los de ganado, hasta el {_fecha_h(por_id['seguro-ganado-plan-2026']['fin'])}.")
        guion = ("Novedad en Lonjas CyL: ya tienes el calendario de los seguros agrarios de Castilla y León. " + " ".join(frases)
                 + " Lo encontrarás en Campo, Plazos, con la cuenta atrás de cada seguro y su fuente oficial. Y confirma siempre la fecha con tu mediador.")
        lineas = ["🛡️ Nuevo en la app: el calendario de los seguros agrarios de Castilla y León, con su cuenta atrás.", ""]
        lineas += [f"• {p['titulo']}: hasta el {corto(p['fin'])} de {p['fin'][:4]}" for p in seg]
        lineas += ["", "Lo tienes en Campo › Plazos. Fuentes: BOE (Orden APA/863/2026) y Agroseguro.",
                   "La fecha que vale es la que te confirme tu tomador o mediador; los plazos pueden ampliarse."]
        return {"escenas": [{"tipo": "portada", "dur": 3, "titulo": "Seguros agrarios: ya en la app", "sub": "Lonjas CyL · calendario con cuenta atrás"},
                            *escenas, {"tipo": "cierre", "dur": 3.5, "web": WEB.replace("https://", "").rstrip("/")}]}, lineas, guion
    if nombre == "seguros-bot":
        primero = seg[0]
        escenas = [
            {"tipo": "movil", "dur": 12, "titulo": "Te avisamos por Telegram", "sub": "Gratis, en el robot de Lonjas CyL", "items": [
                {"titulo": "Abre el robot", "texto": "Busca @lonjascyl_bot en Telegram y pulsa Iniciar."},
                {"titulo": "Escribe", "texto": "«avísame de los seguros». Y ya está: quedas apuntado."},
                {"titulo": "Te escribe a las 9:00", "texto": "El día que abre un plazo, y 7 días y 1 día antes de que cierre."},
                {"titulo": "¿Las fechas ahora?", "texto": "Escribe «seguros». Para dejarlo: «baja seguros»."}]},
            {"tipo": "tarjetas", "dur": 5, "titulo": "El próximo cierre", "items": [
                {"titulo": f"{corto(primero['fin'])} de {primero['fin'][:4]}", "texto": primero["titulo"] + ". Confírmalo con tu mediador."}]},
        ]
        guion = ("¿Quieres que te avisemos antes de que cierre el plazo de tu seguro agrario? Abre el robot de Lonjas CyL en Telegram "
                 "y escribe: avísame de los seguros. Te escribirá el día que abra cada plazo, y siete días y un día antes de que cierre. "
                 f"El próximo cierre es el {_fecha_h(primero['fin'])}, el de {primero['titulo'].replace('Seguro de ', '').split(' (')[0]}. "
                 "Para ver las fechas cuando quieras, escribe: seguros. Gratis.")
        lineas = ["🔔 Cómo pedir que te avisemos de los plazos de los seguros agrarios:", "",
                  "1. Abre @lonjascyl_bot en Telegram y pulsa Iniciar.", "2. Escribe: avísame de los seguros",
                  "3. Te escribirá a las 9:00 el día que abra cada plazo, y 7 días y 1 día antes de que cierre.", "",
                  "Para ver las fechas: escribe «seguros». Para dejar de recibirlos: «baja seguros».",
                  f"Próximo cierre: {primero['titulo']}, {corto(primero['fin'])} de {primero['fin'][:4]}.",
                  "La fecha que vale es la que te confirme tu tomador o mediador."]
        return {"escenas": [{"tipo": "portada", "dur": 3, "titulo": "¿Te avisamos de los seguros?", "sub": "Lonjas CyL · en Telegram, gratis"},
                            *escenas, {"tipo": "cierre", "dur": 3.5, "web": WEB.replace("https://", "").rstrip("/")}]}, lineas, guion
    return None


# ---------- Captación de 20 regantes para probar el simulador de riego (orden del dueño, 3 dic 2026) ----------
# Cuatro plantillas distintas (escenas y ambiente). Las dos historias son ficción y lo dicen («Imagina…»):
# sin personas reales, sin testimonios y sin cifras inventadas (las plazas por sistema son el reparto previsto).

FORM_RIEGO = "forms.gle/XpFvqszPUKThZmaq9"
CIERRE_RIEGO = "domingo 6 de diciembre"


def _cierre_riego(texto: str) -> dict:
    return {"tipo": "cierre", "dur": 4.5, "texto": texto, "web": FORM_RIEGO, "pie": f"Prueba gratuita · inscripciones hasta el {CIERRE_RIEGO}"}


def riego(nombre: str) -> tuple[dict, list[str]] | None:
    """(spec, líneas del texto) de los reels de captación de probadores del simulador de riego."""
    if nombre == "riego-plazas":            # plantilla 1: cuenta atrás (marcador + barras)
        spec = {"ambiente": "dorado", "escenas": [
            {"tipo": "portada", "dur": 3.5, "titulo": "Se buscan 20 regantes", "sub": "Prueba gratis el simulador de riego de Lonjas CyL"},
            {"tipo": "marcador", "dur": 6, "titulo": "Plazas para probarlo", "sub": "4 semanas, con tu propia parcela",
             "texto": "20", "unidad": "PLAZAS", "nota": f"Inscripciones abiertas hasta el {CIERRE_RIEGO}."},
            {"tipo": "barras", "dur": 8, "forma": "gota", "color": "pino", "titulo": "Queremos que haya de todo",
             "sub": "Plazas previstas por sistema de riego", "nota": "Otros: cañón, surcos o a manta. Elegimos a mano",
             "items": [{"etiqueta": "Pivot", "valor": 6, "texto": "6", "destacar": True}, {"etiqueta": "Cobertura", "valor": 6, "texto": "6"},
                       {"etiqueta": "Goteo", "valor": 5, "texto": "5"}, {"etiqueta": "Otros", "valor": 3, "texto": "3"}]},
            _cierre_riego("Apúntate en 2 minutos. A los elegidos les mandamos su clave por privado.")]}
        lineas = ["💧 Quedan 20 plazas para probar gratis nuestro simulador de riego.", "",
                  "Queremos que haya de todo: pivot, cobertura, goteo, cañón y surcos. Elegimos a mano entre los inscritos.",
                  f"Inscripciones hasta el {CIERRE_RIEGO}: {FORM_RIEGO}"]
    elif nombre == "riego-pasos":           # plantilla 2: el móvil con los pasos + tarjetas
        spec = {"ambiente": "menta", "espejo": True, "escenas": [
            {"tipo": "portada", "dur": 3.5, "titulo": "Tu riego, en 4 pasos", "sub": "Así funciona el simulador que buscamos probar"},
            {"tipo": "movil", "dur": 12, "titulo": "Cómo funciona", "sub": "Desde el móvil o el ordenador", "items": [
                {"titulo": "Marca tu parcela", "texto": "Toca tu recinto del SIGPAC en el mapa o escribe su referencia."},
                {"titulo": "Contesta 5 preguntas", "texto": "Cultivo, cómo riegas, de dónde sale el agua y con qué bombeas."},
                {"titulo": "Tu plan de riego", "texto": "Cuánta agua pide tu cultivo, cuándo regar y cuánto cada vez."},
                {"titulo": "Lo que cuesta", "texto": "Bombear con luz o con gasóleo, y qué sistema te sale más a cuenta."}]},
            {"tipo": "tarjetas", "dur": 8, "titulo": "A cambio, solo tu opinión", "items": [
                {"titulo": "Gratis", "texto": "Cuatro semanas de prueba, sin compromiso."},
                {"titulo": "Con tu finca", "texto": "Lo pruebas con tu parcela y tus datos reales."},
                {"titulo": "Tu voz cuenta", "texto": "Lo que nos digas cambia la herramienta antes de abrirla a todos."}]},
            _cierre_riego("Buscamos 20 regantes. Apúntate en 2 minutos.")]}
        lineas = ["📱 Así funciona el simulador de riego que estamos terminando:", "",
                  "1. Marcas tu parcela del SIGPAC.", "2. Contestas 5 preguntas.", "3. Te da tu plan de riego.",
                  "4. Ves lo que cuesta bombear (luz o gasóleo) y qué sistema te sale más a cuenta.", "",
                  "Buscamos 20 regantes que lo prueben gratis durante 4 semanas y nos digan qué mejorar.",
                  f"Apúntate hasta el {CIERRE_RIEGO}: {FORM_RIEGO}"]
    elif nombre == "riego-agosto":          # plantilla 3: historia (viñetas + antes/después)
        spec = {"ambiente": "atardecer", "escenas": [
            {"tipo": "portada", "dur": 3.5, "titulo": "Imagina una tarde de agosto", "sub": "Una historia inventada, con dudas muy reales"},
            {"tipo": "tarjetas", "dur": 13, "titulo": "Una tarde de agosto", "items": [
                {"titulo": "El pivot no para", "texto": "El maíz aprieta y el sol también. ¿Le estás echando poca agua o te pasas?"},
                {"titulo": "Llega la factura", "texto": "El gasóleo, por las nubes. ¿Cuánto te cuesta de verdad cada riego?"},
                {"titulo": "Sacas el móvil", "texto": "Marcas tu parcela del SIGPAC y contestas cinco preguntas."},
                {"titulo": "Dos minutos después", "texto": "Ves cuánta agua pide tu maíz, cada cuánto regar y lo que cuesta bombear."}]},
            {"tipo": "flechas", "dur": 7, "titulo": "Lo que buscamos", "sub": "Del riego a ojo al riego con números", "items": [
                {"dir": -1, "etiqueta": "Regar a ojo", "texto": "dudas cada semana"},
                {"dir": 1, "etiqueta": "Agua a medida", "texto": "según tu cultivo y tu suelo"},
                {"dir": -1, "etiqueta": "Sustos en la factura", "texto": "sin saber por qué"},
                {"dir": 1, "etiqueta": "Cuentas claras", "texto": "luz o gasóleo, antes de regar"}]},
            _cierre_riego("Ayúdanos a que esta historia sea verdad: buscamos 20 regantes que lo prueben gratis.")]}
        lineas = ["🌅 Imagina una tarde de agosto (historia inventada, dudas muy reales).", "",
                  "El pivot no para, el maíz aprieta y la factura del gasóleo también. ¿Poca agua o demasiada? ¿Cuánto cuesta cada riego?",
                  "Para eso estamos haciendo el simulador de riego de Lonjas CyL: tu parcela del SIGPAC, cinco preguntas y tus números.", "",
                  "Antes de abrirlo a todos buscamos 20 regantes que lo prueben gratis 4 semanas.",
                  f"Apúntate hasta el {CIERRE_RIEGO}: {FORM_RIEGO}"]
    elif nombre == "riego-debate":          # plantilla 4: historia (el bar del pueblo + podio de prioridades)
        spec = {"ambiente": "noche", "escenas": [
            {"tipo": "portada", "dur": 3.5, "titulo": "¿Pivot o cobertura?", "sub": "Una historia inventada de las que se oyen cada invierno"},
            {"tipo": "mesa", "dur": 7, "titulo": "En el bar del pueblo", "sub": "Cada uno defiende lo suyo y nadie trae números",
             "pizarra": "¿Pivot o cobertura?", "izquierda": "Pivot", "derecha": "Cobertura"},
            {"tipo": "podio", "dur": 7, "titulo": "Depende de lo que te importe", "sub": "El simulador ordena los sistemas según tu prioridad",
             "items": [{"etiqueta": "Agua", "texto": "m³/ha"}, {"etiqueta": "Dinero", "texto": "€/ha"},
                       {"etiqueta": "Trabajo", "texto": "h/ha"}],
             "nota": "Compara aspersión, goteo y pivot en tu parcela"},
            {"tipo": "tarjetas", "dur": 7, "titulo": "Al día siguiente", "items": [
                {"titulo": "Se acabó la discusión", "texto": "Compara los tres sistemas en su propia parcela: ya no hay opiniones, hay números."},
                {"titulo": "Ahora te toca a ti", "texto": "Buscamos 20 regantes que lo prueben gratis y nos digan si los números cuadran."}]},
            _cierre_riego("¿Te animas a probarlo con tu parcela? Apúntate en 2 minutos.")]}
        lineas = ["🍷 «¿Pivot o cobertura?» La discusión de cada invierno en el bar (historia inventada).", "",
                  "Nuestro simulador de riego compara aspersión, goteo y pivot en tu parcela y los ordena según lo que te importe: agua, dinero o trabajo.",
                  "Antes de abrirlo a todos buscamos 20 regantes que lo prueben gratis y nos digan si los números cuadran con su finca.",
                  f"Apúntate hasta el {CIERRE_RIEGO}: {FORM_RIEGO}"]
    elif nombre == "riego-bolsillo":        # 15 s: un riego de más → euros. Cifras con el modelo de bombeo de la herramienta
        # 40 ha de maíz con pivot, 25 mm = 10.000 m³; 200 m³/h a 80 m, bomba al 75 % → 58 kW en el eje, motor de 75 kW,
        # 0,282 l/kWh (recta de Willans de bombeo.js) → 50 h, 2.907 kWh, 819 l; gasóleo B 1,543 €/l (media CyL, 3 dic) → 1.264 €
        spec = {"ambiente": "campo", "espejo": True, "escenas": [
            {"tipo": "portada", "dur": 2.5, "titulo": "¿Te sobra un riego?", "sub": "Esto es lo que cuesta regar de más"},
            {"tipo": "flechas", "dur": 4, "titulo": "Regar a ojo sale caro", "sub": "Un riego de 25 mm en 40 ha de maíz", "items": [
                {"dir": 0, "etiqueta": "Agua de más", "texto": "10.000 m³"},
                {"dir": 0, "etiqueta": "Gasóleo", "texto": "819 litros"},
                {"dir": -1, "etiqueta": "Tu bolsillo", "texto": "lo pagas tú"}]},
            {"tipo": "marcador", "dur": 5, "titulo": "Un riego menos, en tu bolsillo", "sub": "Ejemplo orientativo", "texto": "1264", "unidad": "EUROS",
             "nota": "40 ha de maíz con pivot, 80 m de altura total y gasóleo B a 1,54 €/l (media de CyL)."},
            {"tipo": "cierre", "dur": 3.5, "texto": "El simulador te dice cuándo y cuánto regar. Pruébalo gratis: buscamos 20 regantes.",
             "web": FORM_RIEGO, "pie": "Ejemplo orientativo · cálculo con el simulador de Lonjas CyL"}]}
        lineas = ["💶 ¿Te sobra un riego? Esto es lo que cuesta.", "",
                  "Ejemplo orientativo: 40 ha de maíz con pivot. Un riego de 25 mm son 10.000 m³. Con 80 m de altura total y motor de gasóleo, "
                  "bombearlos gasta unos 819 litros: unos 1.264 € con el gasóleo B a 1,54 €/l (media de Castilla y León hoy).",
                  "Regar lo que pide el cultivo, ni más ni menos, es dinero que se queda en tu bolsillo.", "",
                  "Nuestro simulador de riego te dice cuándo y cuánto regar en tu parcela. Buscamos 20 regantes que lo prueben gratis.",
                  f"Apúntate hasta el {CIERRE_RIEGO}: {FORM_RIEGO}"]
    else:
        return None
    return spec, lineas


# ---------- El simulador de riego, abierto a todos (orden del dueño, 22 dic 2026) ----------
# Ocho vídeos 3D, uno al día del 23 al 30 dic a las 15:30 (franja «extra»), cada uno con su plantilla: ambiente, cámara
# y escenas distintas. Unos explican cómo se usa y otros cuentan una historia; las historias son inventadas y lo dicen.
# Sin cifras inventadas: solo lo que hace la herramienta (panel/terreno.html).
DONDE_RIEGO = "Herramientas → Simulador de riego"
LLAMADA_RIEGO = "👉 Gratis y sin clave: enlace del perfil → Herramientas → «Simulador de riego»."


def _cierre_uso(texto: str) -> dict:
    return {"tipo": "cierre", "dur": 3.5, "texto": texto, "web": WEB.replace("https://", "").rstrip("/"), "pie": DONDE_RIEGO}


USO_RIEGO = {
    "uso-abierto": dict(ficcion=False, gancho="El simulador de riego, gratis para todos", spec={"ambiente": "cielo", "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "Ya es de todos", "sub": "El simulador de riego de Lonjas CyL, gratis y sin clave"},
        {"tipo": "marcador", "dur": 5, "titulo": "Todo tu riego en un sitio", "sub": "Desde el móvil o el ordenador", "texto": "11", "unidad": "APARTADOS",
         "nota": "Sin registro y sin contraseña."},
        {"tipo": "tarjetas", "dur": 10, "titulo": "Lo que te dice", "items": [
            {"titulo": "Tu parcela", "texto": "El recinto del SIGPAC, su relieve en 3D y su suelo."},
            {"titulo": "Tu agua", "texto": "Cuánta pide tu cultivo, cuándo regar y cuánto cada vez."},
            {"titulo": "Tu bomba", "texto": "Lo que cuesta bombear, con luz o con gasóleo."},
            {"titulo": "Tu sistema", "texto": "Pivot, cobertura o goteo: cuál te sale más a cuenta."}]},
        _cierre_uso("Pruébalo con tu parcela. Gratis y sin clave.")]},
        lineas=["💧 El simulador de riego de Lonjas CyL ya está abierto a todos: gratis, sin registro y sin clave.", "",
                "Marcas tu parcela del SIGPAC y te dice cuánta agua pide tu cultivo, cuándo regar, lo que cuesta bombear y qué sistema te sale más a cuenta."]),
    "uso-empezar": dict(ficcion=False, gancho="Tu parcela, en el mapa en 30 segundos", spec={"ambiente": "invierno", "espejo": True, "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "Cómo se empieza", "sub": "El simulador de riego, paso a paso"},
        {"tipo": "movil", "dur": 14, "titulo": "Cuatro toques", "sub": DONDE_RIEGO, "items": [
            {"titulo": "Abre la app", "texto": "En Herramientas, pulsa «Simulador de riego»."},
            {"titulo": "Busca tu parcela", "texto": "Tócala en el mapa o escribe su referencia del SIGPAC."},
            {"titulo": "Mírala en 3D", "texto": "El relieve del IGN, las curvas de nivel y por dónde corre el agua."},
            {"titulo": "Contesta al asistente", "texto": "Cultivo, sistema, de dónde sale el agua y con qué bombeas."}]},
        _cierre_uso("Pruébalo ahora con tu parcela.")]},
        lineas=["📱 Cómo se empieza con el simulador de riego:", "", "1. Abre la app y entra en Herramientas → «Simulador de riego».",
                "2. Toca tu parcela en el mapa o escribe su referencia del SIGPAC.", "3. Mírala en 3D: relieve, curvas de nivel y por dónde corre el agua.",
                "4. Contesta al asistente: cultivo, sistema de riego, de dónde sale el agua y con qué bombeas."]),
    "uso-reyes": dict(ficcion=True, gancho="La carta a los Reyes de un regante", spec={"ambiente": "nieve", "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "Querido Melchor…", "sub": "La carta de un regante (historia inventada)"},
        {"tipo": "tarjetas", "dur": 12, "titulo": "Lo que pide", "items": [
            {"titulo": "Primero", "texto": "Saber cuánta agua necesita mi maíz, sin regar a ojo."},
            {"titulo": "Segundo", "texto": "Que la factura de la bomba no me dé un susto en agosto."},
            {"titulo": "Tercero", "texto": "Saber si el goteo me compensa antes de gastarme el dinero."},
            {"titulo": "La respuesta", "texto": "Todo eso ya lo hace el simulador de riego. Y es gratis."}]},
        {"tipo": "flechas", "dur": 6, "titulo": "Lo que cambia", "items": [
            {"dir": -1, "etiqueta": "Regar a ojo", "texto": "dudas cada semana"},
            {"dir": 1, "etiqueta": "Agua a medida", "texto": "según tu cultivo y tu suelo"},
            {"dir": 1, "etiqueta": "Cuentas claras", "texto": "antes de regar"}]},
        _cierre_uso("No hace falta esperar a Reyes. Pruébalo gratis.")]},
        lineas=["✉️ La carta a los Reyes de un regante (historia inventada).", "",
                "Pide saber cuánta agua necesita su maíz, que la factura de la bomba no le asuste en agosto y saber si el goteo le compensa.",
                "Todo eso ya lo hace el simulador de riego de Lonjas CyL, gratis."]),
    "uso-goteo": dict(ficcion=True, gancho="¿Goteo o pivot? Padre e hijo no se ponen de acuerdo", spec={"ambiente": "trigal", "espejo": True, "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "¿Goteo o pivot?", "sub": "Padre e hijo, en la cocina (historia inventada)"},
        {"tipo": "mesa", "dur": 7, "titulo": "La discusión de cada invierno", "sub": "El hijo quiere goteo. El padre, que el pivot ya funciona.",
         "pizarra": "¿Goteo o pivot?", "izquierda": "Goteo", "derecha": "Pivot"},
        {"tipo": "podio", "dur": 7, "titulo": "El simulador los compara", "sub": "En vuestra parcela, según lo que más os importe",
         "items": [{"etiqueta": "Agua", "texto": "la que gastas"}, {"etiqueta": "Dinero", "texto": "lo que pagas"},
                   {"etiqueta": "Trabajo", "texto": "tus horas"}],
         "nota": "Aspersión, goteo y pivot, con vuestros datos"},
        _cierre_uso("Que decidan los números. Pruébalo gratis.")]},
        lineas=["🍽️ ¿Goteo o pivot? Padre e hijo, en la cocina (historia inventada).", "",
                "El simulador de riego compara aspersión, goteo y pivot en tu parcela y los ordena según lo que más te importe: agua, dinero o trabajo."]),
    "uso-bomba": dict(ficcion=False, gancho="¿Cuánto te cuesta cada riego? Así se calcula", spec={"ambiente": "atardecer", "espejo": True, "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "Lo que cuesta regar", "sub": "Bombeo y energía, en el simulador"},
        {"tipo": "flechas", "dur": 9, "titulo": "Lo que le dices", "sub": "Bombeo y energía", "items": [
            {"dir": 0, "etiqueta": "El agua", "texto": "a qué profundidad está"},
            {"dir": 0, "etiqueta": "La bomba", "texto": "luz o gasóleo"},
            {"dir": 0, "etiqueta": "El precio", "texto": "o la media del gasóleo B de la web"}]},
        {"tipo": "tarjetas", "dur": 7, "titulo": "Lo que te dice", "items": [
            {"titulo": "Por riego", "texto": "Las horas de bomba y lo que cuesta cada riego."},
            {"titulo": "Por campaña", "texto": "Lo que te cuesta regar todo el año, por hectárea."}]},
        _cierre_uso("Haz la cuenta antes de encender la bomba.")]},
        lineas=["⛽ ¿Cuánto te cuesta cada riego? Así lo calcula el simulador:", "",
                "Le dices a qué profundidad está el agua, si bombeas con luz o con gasóleo y el precio (si no lo sabes, usa la media del gasóleo B de Castilla y León de la web).",
                "Te dice las horas de bomba, lo que cuesta cada riego y lo que te cuesta regar toda la campaña por hectárea."]),
    "uso-suelo": dict(ficcion=False, gancho="Tu suelo decide cada cuánto regar", spec={"ambiente": "lluvia", "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "Cada cuánto regar", "sub": "Lo decide tu suelo, y el simulador lo tiene en cuenta"},
        {"tipo": "tarjetas", "dur": 13, "titulo": "Cómo lo calcula", "items": [
            {"titulo": "Tu suelo", "texto": "Arena, limo y arcilla de tu parcela, de los mapas de suelo."},
            {"titulo": "El agua que guarda", "texto": "Un suelo arenoso guarda poca; uno arcilloso, mucha."},
            {"titulo": "El tiempo", "texto": "El calor y la lluvia de tu zona, día a día."},
            {"titulo": "Tu plan", "texto": "Cuándo regar y cuánto cada vez, sin que se pierda agua."}]},
        _cierre_uso("Mira qué suelo tiene tu parcela. Gratis.")]},
        lineas=["🌧️ Tu suelo decide cada cuánto regar.", "",
                "El simulador mira la textura de tu parcela (arena, limo y arcilla), cuánta agua guarda, y el calor y la lluvia de tu zona.",
                "Con eso te dice cuándo regar y cuánto cada vez, para que no se pierda agua."]),
    "uso-cuaderno": dict(ficcion=True, gancho="La libreta del abuelo y el cuaderno de riegos", spec={"ambiente": "amanecer", "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "La libreta del abuelo", "sub": "Una historia inventada"},
        {"tipo": "tarjetas", "dur": 12, "titulo": "Cuarenta años apuntando", "items": [
            {"titulo": "El abuelo", "texto": "Apuntaba cada riego en una libreta: el día, las horas y el contador."},
            {"titulo": "El nieto", "texto": "Lo apunta en el cuaderno de riegos del simulador, desde el móvil."},
            {"titulo": "La diferencia", "texto": "Ve si ha regado lo que pedía el cultivo y lo que lleva gastado."},
            {"titulo": "Lo que no cambia", "texto": "Apuntar sigue siendo la mejor costumbre del regante."}]},
        _cierre_uso("Empieza tu cuaderno de riegos. Gratis.")]},
        lineas=["📒 La libreta del abuelo (historia inventada).", "",
                "Cuarenta años apuntando cada riego a mano. Su nieto lo hace en el cuaderno de riegos del simulador, desde el móvil,",
                "y ve si ha regado lo que pedía el cultivo y lo que lleva gastado."]),
    "uso-repaso": dict(ficcion=False, gancho="Todo lo que hace el simulador de riego", spec={"ambiente": "niebla", "escenas": [
        {"tipo": "portada", "dur": 2.5, "titulo": "En 20 segundos", "sub": "Todo lo que hace el simulador de riego"},
        {"tipo": "movil", "dur": 13, "titulo": "De la parcela a la factura", "sub": DONDE_RIEGO, "items": [
            {"titulo": "Diseño", "texto": "Marco de aspersores, sectores y tuberías."},
            {"titulo": "Agua y abonado", "texto": "La calidad del agua, el filtrado y el abonado en el riego."},
            {"titulo": "Economía", "texto": "Lo que cuesta poner el sistema y regar cada año."},
            {"titulo": "Proyecto", "texto": "Un resumen para llevar a la cooperativa o al instalador."}]},
        _cierre_uso("Gratis, sin registro y sin clave.")]},
        lineas=["🧰 Todo lo que hace el simulador de riego, en 20 segundos:", "",
                "Diseño (aspersores, sectores y tuberías), calidad del agua y abonado, economía de la instalación y de la campaña,",
                "y un resumen del proyecto para llevar a la cooperativa o al instalador."]),
}
def _guiones_historias():
    import importlib.util
    mod = importlib.util.spec_from_file_location("guiones_historias", Path(__file__).parent / "historias" / "guiones.py")
    g = importlib.util.module_from_spec(mod); mod.loader.exec_module(g)
    return g


def historia_3d(nombre: str, hoy: date, hora_utc: str = "") -> dict | None:
    """Historias 3D con personajes y terrenos (orden del dueño, 27 dic): cada una con su mundo, sus personajes y su guion."""
    g = _guiones_historias()
    h = g.HISTORIAS.get(nombre)
    if not h:
        return None
    base = f"{hoy}-extra-{nombre}"
    t = "\n".join([h["texto"][0], "", LLAMADA_RIEGO, *h["texto"][1:], "",
                   "Historia inventada: las personas no existen; lo que hace la herramienta, sí.", redes.aviso_voz(), "",
                   etiquetas("#regadio", "#riego", "#agricultores", "#castillayleon")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "spec": g.spec(nombre), "pagina": "historias/escena.html",
            "voz": True, "guion": h["locucion"], **({"hora_utc": hora_utc} if hora_utc else {})}


def grabacion_app(nombre: str, hoy: date, hora_utc: str = "") -> dict | None:
    """Reel grabado en la propia app (grabar_app.py): el simulador de verdad, con una parcela real de regadío."""
    import grabar_app
    g = grabar_app.GRABACIONES.get(nombre)
    if not g:
        return None
    base = f"{hoy}-extra-{nombre}"
    t = "\n".join([g["texto"][0], "", LLAMADA_RIEGO, *g["texto"][1:], "", redes.aviso_voz(), "",
                   etiquetas("#regadio", "#riego", "#agricultores", "#castillayleon")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "grabacion": nombre, "spec": {},
            "voz": True, "guion": g["locucion"], **({"hora_utc": hora_utc} if hora_utc else {})}


FECHAS_USO = {"2026-12-23": "uso-abierto", "2026-12-24": "uso-empezar", "2026-12-25": "uso-reyes", "2026-12-26": "uso-goteo",
              "2026-12-27": "uso-bomba"}          # del 28 al 31, las historias 3D con personajes (FECHAS_HISTORIAS)
FECHAS_HISTORIAS = {"2026-12-28": "historia-tomas", "2026-12-29": "historia-factura", "2026-12-30": "historia-huerta", "2026-12-31": "historia-ladera"}
FECHAS_APP = {"2027-01-02": "app-parcela", "2027-01-03": "app-suelo"}   # grabados en la propia app (grabar_app.py)


def uso_riego(nombre: str, hoy: date, hora_utc: str = "") -> dict | None:
    """Reel 3D de uso del simulador de riego (con voz; una sola llamada: la herramienta)."""
    v = USO_RIEGO.get(nombre)
    if not v:
        return None
    import locucion
    spec = json.loads(json.dumps(v["spec"]))
    cuerpo = [e for e in spec["escenas"] if e["tipo"] not in ("portada", "cierre")]
    guion = locucion.guion(cuerpo, v["gancho"], ficcion=v["ficcion"], aviso="Una historia inventada; la herramienta, de verdad.",
                           cierre="El simulador de riego, gratis y sin clave, en Lonjas Castilla y León.")
    base = f"{hoy}-extra-{nombre}"
    t = "\n".join([v["lineas"][0], "", LLAMADA_RIEGO, *v["lineas"][1:], "",
                   *(["Historia inventada: las personas no existen; lo que hace la herramienta, sí."] if v["ficcion"] else []),
                   redes.aviso_voz(), "", etiquetas("#regadio", "#riego", "#agricultores", "#castillayleon")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "spec": spec, "voz": True, "guion": guion,
            **({"hora_utc": hora_utc} if hora_utc else {})}


MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def trigo_papel(hoy: date) -> dict | None:
    """Reel «papel»: un grano de trigo de la siembra a la lonja, con el último precio real de trigo blando."""
    try:
        datos = json.loads((Path(__file__).resolve().parent.parent / "data" / "precios.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    mejor = None
    for l in datos.get("lonjas", []):
        for p in l.get("precios", []):
            if p.get("clave") == "trigo" and "blando" in str(p.get("producto", "")).lower() and p.get("act") and l.get("fecha"):
                if not mejor or l["fecha"] > mejor[0]:
                    mejor = (l["fecha"], l["nombre"], float(p["act"]), p.get("unidad", "€/t"))
    if not mejor:
        return None
    f, lonja, precio, unidad = mejor
    d = date.fromisoformat(f)
    cifra = f"{precio:.0f}" if precio == int(precio) else f"{precio:.1f}".replace(".", ",")
    base = f"{hoy}-extra-trigo-papel"
    spec = {"vueltas": 2, "cartel": {"arriba": "TRIGO BLANDO", "grande": f"{cifra} {unidad}", "abajo": lonja,
                                      "fecha": f"Sesión del {d.day} de {MESES_ES[d.month - 1]}"}}
    texto = "\n".join([
        "🌾 Un grano de trigo: 8 meses en 6 segundos.", "",
        "Se siembra en octubre, nace en noviembre, aguanta la helada de enero, espiga en abril y se dora en junio. "
        "Y después de todo eso… llega a la lonja.", "",
        f"Último precio del trigo blando en Lonjas CyL: {cifra} {unidad} ({lonja}, sesión del {d.day} de {MESES_ES[d.month - 1]}).",
        "Sigue cada semana los precios de las lonjas de Castilla y León en Lonjas CyL.", "",
        etiquetas("#trigo", "#cereal", "#agricultura", "#castillayleon", "#lonjas")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": texto, "video": base + ".mp4", "spec": spec, "voz": False, "pagina": "papel/escena.html"}


# ---------- Cuatro vídeos «de skill» para animar a regantes a probar el simulador (10 dic 2026) ----------
VIDEOS_RIEGO = {
    "papel": ["🌽 ¿Cuánta agua necesita tu maíz de verdad?", "",
              "Con goteo, cada riego moja el bulbo justo bajo la planta y se seca antes del siguiente. Ni charcos ni sed.",
              "Nuestro simulador de riego calcula cuánto y cuándo regar en tu parcela."],
    "plastilina": ["🥤 ¿Toda la jarra de golpe? No cabe.", "",
                   "Lo que sobra, el cuerpo lo echa. A tu cultivo le pasa igual: el agua que no cabe en la zona de las raíces se pierde hacia abajo.",
                   "Nuestro simulador de riego calcula lo que cabe en tu suelo para que no riegues de más."],
    "domino": ["🧱 Un riego bien calculado y la cadena no para.", "",
               "Ejemplo orientativo: en 40 ha de maíz con pivot, un riego de 25 mm de menos son 10.000 m³ menos de agua, unas 50 h menos de bomba "
               "y unos 819 litros de gasóleo: ≈1.264 € que se quedan en tu bolsillo (gasóleo B a 1,54 €/l).",
               "Nuestro simulador de riego te dice cuándo y cuánto regar en tu parcela."],
    "corte": ["🕳️ ¿Qué hay bajo tu parcela?", "",
              "Las raíces del maíz llegan a 1–1,7 m. Si riegas de más, el agua pasa de largo por debajo de ellas y se pierde hacia el acuífero.",
              "Nuestro simulador de riego calcula lo que cabe en tu suelo."],
}


def video_riego(nombre: str, hoy: date) -> dict | None:
    n = nombre.removeprefix("video-")
    if n not in VIDEOS_RIEGO:
        return None
    base = f"{hoy}-extra-{nombre}"
    texto = "\n".join([*VIDEOS_RIEGO[n], "¿Quieres probarlo? Escríbenos por privado.", "",
                        etiquetas("#regadio", "#riego", "#agricultores", "#castillayleon")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": texto, "video": base + ".mp4", "spec": {"vueltas": 2}, "voz": False,
            "pagina": f"videos/{n}.html"}


def item_extra(nombre: str, hoy: date, hora_utc: str = "") -> dict | None:
    if nombre.startswith("video-"):
        return video_riego(nombre, hoy)
    if nombre == "trigo-papel":
        return trigo_papel(hoy)
    if nombre in USO_RIEGO:
        return uso_riego(nombre, hoy, hora_utc)
    if nombre.startswith("historia-"):
        return historia_3d(nombre, hoy, hora_utc)
    if nombre.startswith("app-"):
        return grabacion_app(nombre, hoy, hora_utc)
    r = riego(nombre)
    if r:
        spec, lineas = r
        base = f"{hoy}-extra-{nombre}"
        t = "\n".join([*lineas, "", etiquetas("#regadio", "#riego", "#agricultores", "#castillayleon")])[:2150]
        return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "spec": spec, "voz": False,
                **({"hora_utc": hora_utc} if hora_utc else {})}
    e = extra(nombre, hoy)
    if not e:
        return None
    spec, lineas, guion = e
    base = f"{hoy}-extra-{nombre}"
    t = "\n".join([*lineas, "", pie_texto(WEB), redes.aviso_voz(), "", etiquetas("#segurosagrarios", "#agricultura", "#ganaderia")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "spec": spec, "voz": True, "guion": guion,
            **({"hora_utc": hora_utc} if hora_utc else {})}


def programado_hoy(hoy: date, estado: dict) -> dict | None:
    """El reel extra programado para hoy (data/programados.json) que aún no se ha publicado."""
    lista = (_leer(PROGRAMADOS) or {}).get("programados", [])
    ya = {r.get("id") for r in estado.get("registro", [])}
    for p in lista:
        if p.get("fecha") == hoy.isoformat() and f"{hoy}-extra-{p['nombre']}" not in ya:
            return item_extra(p["nombre"], hoy, p.get("hora_utc", ""))
    return None


NAVIDAD = [{"tipo": "tarjetas", "dur": 12, "titulo": "Feliz Navidad del campo", "items": [
    {"titulo": "Precios", "texto": "Todas las lonjas de Castilla y León, en cuanto salen."},
    {"titulo": "Comparar", "texto": "Qué lonja paga más por tu producto, con la fecha de cada sesión."},
    {"titulo": "Europa y mundo", "texto": "Precios de la Comisión Europea y cosechas del USDA."},
    {"titulo": "Avisos", "texto": "Precio, seguros y días buenos para tratar, por Telegram. Gratis."}]}]
ADIOS = [{"tipo": "tarjetas", "dur": 13, "titulo": "Lo que te espera en 2027", "items": [
    {"titulo": "1 de enero", "texto": "Los tratamientos fitosanitarios, en cuaderno digital."},
    {"titulo": "Cada día", "texto": "Los precios de todas las lonjas, en Lonjas CyL."},
    {"titulo": "Cada semana", "texto": "El comentario del sábado y la semana en 30 segundos."},
    {"titulo": "Gracias", "texto": "Por seguirnos en 2026. ¡Feliz año nuevo!"}]}]


def contenido_nuevo(n: int, datos: dict, hoy: date):
    import temas
    if n == 31:
        return temas.ranking(datos, hoy, "trigo", tipo="podio", titulo="El podio del trigo")
    if n == 32:
        return temas.europa(hoy, "trigo-panificable") or temas.europa(hoy, "trigo-pienso")
    if n == 33:
        a = temas.ranking(datos, hoy, "lechazo", tipo="podio", titulo="Lechazo para Nochebuena")
        b = temas.evolucion(datos, hoy, "lechazo")
        if not a and not b:
            return None
        return [*(a[0] if a else []), *(b[0] if b else [])], [*(a[1] if a else []), "", *(b[1] if b else [])]
    if n == 34:
        return NAVIDAD, ["Feliz Navidad de parte de Lonjas CyL: precios de todas las lonjas de Castilla y León, comparador, "
                         "Europa y mundo y avisos por Telegram. Gratis."]
    if n == 35:
        return temas.gasoleo_marcador()
    if n == 36:
        return temas.mundo(hoy, "trigo", tipo="marcador")
    if n == 37:
        e = temas.consejo("cuaderno", tipo="tarjetas")
        return [{**e[0][0], "dur": 13}], e[1]
    if n == 38:
        return temas.ranking(datos, hoy, "cebada", tipo="podio", titulo="El podio de la cebada")
    if n == 39:
        return resumen_semana(datos, hoy)
    if n == 40:
        return ADIOS, ["Gracias por seguirnos en 2026. Desde el 1 de enero de 2027 los tratamientos fitosanitarios se apuntan en "
                       "cuaderno digital. Feliz año nuevo."]
    return None


def contenido(n: int, datos: dict, hoy: date):
    """(escenas, líneas del texto) del reel n con los datos de hoy, o None si faltan datos."""
    if n > 30:
        return contenido_nuevo(n, datos, hoy)
    if n in FIJOS:
        return FIJOS[n]
    if n == 8:
        return calendario(datos)
    if n in (2,):
        return gas_provincias()
    if n == 16:
        return gas_baratas()
    if n == 29:
        return gas_mes(hoy)
    producto = {3: ("trigo", "silo", "paja"), 9: ("cebada", "silo", "pino2"), 11: ("cerdo-normal", "columna", "baja"),
                13: ("maiz", "silo", "paja"), 17: ("lechazo", "columna", "pino"), 23: ("girasol", "silo", "paja")}
    if n in producto:
        return producto_y_evolucion(datos, hoy, *producto[n])
    if n == 5:
        return leon(datos, hoy, "hortalizas", "saco", "paja")
    if n == 6:
        return leon(datos, hoy, "legumbres", "tarro", "baja")
    if n in (7, 14, 21, 28):
        return resumen_semana(datos, hoy)
    if n == 18:
        return curva_trigo_cebada(datos, hoy)
    if n == 20:
        return diferencias(datos, hoy)
    if n == 22:
        return camion(datos, hoy)
    if n == 25:
        return centeno_avena(datos, hoy)
    if n == 26:
        return termometro(datos, hoy)
    if n == 27:
        return lechones(datos, hoy)
    return None


RESERVA = [("semana", "La semana en 30 segundos"), ("calendario", "El calendario de las lonjas"), ("leer", "Cómo leer una lonja")]


def reserva(datos: dict, hoy: date):
    """Si faltan los datos del reel del día, otro con datos que sí haya (en diciembre sale un reel 3D cada día sí o sí)."""
    for clave, titulo in RESERVA:
        c = resumen_semana(datos, hoy) if clave == "semana" else calendario(datos) if clave == "calendario" else FIJOS[10]
        if c:
            return titulo, c
    return None


def spec(n: int, datos: dict, hoy: date, web: str = WEB, ambiente: str = "", espejo: bool = False,
         con_reserva: bool = False) -> tuple[dict, list[str]] | None:
    g = next(r for r in guiones() if r["n"] == n)
    titulo, c = g["titulo"], contenido(n, datos, hoy)
    if not c and con_reserva:
        r = reserva(datos, hoy)
        if r:
            titulo, c = r
            print(f"[reels30] Reel {n}: faltan datos; sale el de reserva «{titulo}».")
    if not c:
        return None
    escenas, lineas = c
    portada = {"tipo": "portada", "dur": 3, "titulo": titulo, "sub": f"Lonjas CyL · {DIAS[hoy.weekday()].lower()} {corto(hoy.isoformat())}"}
    cierre = {"tipo": "cierre", "dur": 3.5, "web": web.replace("https://", "").rstrip("/")}
    out = {"escenas": [portada, *escenas, cierre]}
    if ambiente:
        out.update(ambiente=ambiente, espejo=espejo)
    return out, lineas, titulo


def texto(n: int, lineas: list[str], web: str = WEB, titulo: str = "") -> str:
    g = next(r for r in guiones() if r["n"] == n)
    fuente = (g.get("fuente") or "") if not titulo or titulo == g["titulo"] else ""
    cuerpo = [f"🎬 {titulo or g['titulo']}", "", *lineas, ""]
    if fuente and fuente != "—":
        cuerpo.append(f"Fuente: {fuente}.")
    cuerpo += [pie_texto(web), "Precios orientativos.", "", etiquetas("#reels", "#lonjas", "#agricultura")]
    return "\n".join(cuerpo)[:2150]


def item(datos: dict, hoy: date, n: int | None = None, con_voz: bool = False) -> dict | None:
    if n is None and not con_voz:
        import campana                                   # 10 dic – 8 ene: el reel 3D sale del plan de crecimiento
        if campana.descanso(hoy):                        # plan de conversión: domingos y Año Nuevo, sin reel
            return None
        if campana.plan_3d(hoy):
            return campana.reel_3d(datos, hoy)
    g = de_hoy(hoy) if n is None else next((r for r in guiones() if r["n"] == n), None)
    if not g:
        return None
    import campana
    amb = campana.ambiente_3d(hoy)                       # en diciembre, cada día un ambiente distinto
    s = spec(g["n"], datos, hoy, ambiente=amb[0] if amb else "", espejo=amb[1] if amb else False, con_reserva=bool(amb))
    if not s:
        print(f"[reels30] Reel {g['n']} («{g['titulo']}»): faltan datos hoy, no se publica.")
        return None
    base = f"{hoy}-diario-{g['n']:02d}" + ("-voz" if con_voz else "")
    t = texto(g["n"], s[1], titulo=s[2])
    if con_voz:
        if not guion_lleno(g["n"]):
            print(f"[reels30] Reel {g['n']}: su guion lleva datos del día y aún no tiene voz.")
            return None
        t = t.replace(pie_texto(WEB), pie_texto(WEB) + "\n" + redes.aviso_voz(), 1)
    return {"tipo": "tres", "n": g["n"], "id": base, "texto": t, "video": base + ".mp4", "spec": s[0], "voz": con_voz}


def guion_lleno(n: int) -> str | None:
    """Lo que lee la voz. Solo los guiones sin huecos {…} (aprender y app); los de datos aún no llevan voz."""
    g = next(r for r in guiones() if r["n"] == n)
    return None if "{" in g["guion"] else g["guion"]


def ajustar(spec: dict, segundos: float) -> dict:
    """Alarga las escenas centrales (no la portada ni el cierre) para que la voz quepa entera."""
    if "escenas" not in spec and "vueltas" in spec and "duracion" not in spec:   # vídeos «de skill» (videos/*.html): vueltas de 6 s
        return {**spec, "vueltas": max(int(spec["vueltas"]), math.ceil(segundos / 6.0))}
    if "escenas" not in spec:                                   # historias 3D con personajes (historias/historia.js)
        import importlib.util
        mod = importlib.util.spec_from_file_location("guiones_historias", Path(__file__).parent / "historias" / "guiones.py")
        g = importlib.util.module_from_spec(mod); mod.loader.exec_module(g)
        return g.estirar(spec, segundos)
    total = sum(e["dur"] for e in spec["escenas"])
    falta = segundos - total
    medio = spec["escenas"][1:-1]
    if falta <= 0 or not medio:
        return spec
    base = sum(e["dur"] for e in medio)
    return {**spec, "escenas": [spec["escenas"][0], *[{**e, "dur": round(e["dur"] * (base + falta) / base, 2)} for e in medio], spec["escenas"][-1]]}


def reel(it: dict, destino: Path) -> Path:
    if it.get("grabacion"):                                     # grabado en la propia app (grabar_app.py)
        import grabar_app
        return grabar_app.reel(it, destino)
    import tres3d
    spec, habla = it["spec"], None
    if it.get("voz"):
        texto_voz = it.get("guion") or guion_lleno(it["n"])
        habla = redes.voz(texto_voz, destino.with_name(destino.stem + "-voz.wav")) if texto_voz else None
        if habla:
            spec = ajustar(spec, redes.duracion_wav(habla) + 0.6 + 1.5)       # 0,6 s de entrada y 1,5 s de margen
        elif it.get("texto"):
            it["texto"] = redes.quitar_aviso(it["texto"])                     # sin voz, el texto no la anuncia
    try:
        if it.get("pagina"):                                                    # otra plantilla (p. ej. papel/escena.html)
            return tres3d.render(spec, destino, voz=habla, pagina=(Path(__file__).parent / it["pagina"]).resolve())
        return tres3d.render(spec, destino, voz=habla)
    finally:
        if habla:
            habla.unlink(missing_ok=True)


if __name__ == "__main__":
    datos = json.loads(redes.ig.DATOS.read_text(encoding="utf-8"))
    args = [a for a in sys.argv[1:] if not a.startswith("--") and a not in ("campo", "atardecer", "noche", "nieve", "navidad", "menta", "dorado")]
    n = int(args[0])
    g = next(r for r in guiones() if r["n"] == n)
    hoy = date.today()
    amb = sys.argv[sys.argv.index("--ambiente") + 1] if "--ambiente" in sys.argv else ""
    s = spec(n, datos, hoy, ambiente=amb, con_reserva=True)
    if not s:
        sys.exit(f"Reel {n}: faltan datos hoy.")
    if "--spec" in sys.argv:
        print(json.dumps(s[0], ensure_ascii=False, indent=1))
        print(texto(n, s[1]))
        sys.exit(0)
    carpeta = Path(args[1]) if len(args) > 1 else redes.SALIDA / "diario"
    print(reel({"spec": s[0]}, carpeta / f"{hoy}-diario-{n:02d}.mp4"))
