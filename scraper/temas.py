"""Temas de contenido compartidos por los reels 2D, los reels 3D y los posts de la campaña de diciembre.

Cada función devuelve una lista de escenas (mismo formato para el motor 2D y el 3D) y las líneas del texto de la
publicación, o None si hoy faltan datos. Las cifras salen siempre de los datos reales (data/*.json); los consejos son
textos fijos sacados de las guías de la app (guias.js, revisadas el 29 nov 2026), con su fuente.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

import redes
from instagram import NOMBRES, corto, nombre_corto
from paginas import num

RAIZ = Path(__file__).resolve().parent.parent


def _leer(nombre: str):
    try:
        return json.loads((RAIZ / "data" / nombre).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def n_(k: str) -> str:
    return NOMBRES.get(k, k).capitalize()


def cambio(p: dict) -> str:
    a, b = p.get("ant"), p.get("act")
    if a is None or b is None:
        return "sin referencia"
    return "repite" if abs(b - a) < 1e-9 else f"{redes.signo(b - a, 2 if abs(b - a) < 1 else 0)} {p.get('unidad', '')}".strip()


# ---------- precios de las lonjas ----------

def ranking_items(datos: dict, hoy: date, clave: str, maximo: int = 7):
    r = redes.ranking(datos, clave, hoy)
    if not r:
        return None
    filas = r["filas"][:maximo]
    items = [{"etiqueta": nombre_corto(l), "valor": p["act"], "texto": num(p["act"]), "destacar": i == 0} for i, (l, p) in enumerate(filas)]
    fechas = sorted({l["fecha"] for l, _ in filas})
    sub = f"{r['unidad']} · " + (f"sesiones del {corto(fechas[0])} al {corto(fechas[-1])}" if len(fechas) > 1 else f"sesión del {corto(fechas[0])}")
    lineas = [f"• {nombre_corto(l)}: {num(p['act'])} {r['unidad']} ({cambio(p)}, {corto(l['fecha'])})" for l, p in filas]
    dif = filas[0][1]["act"] - filas[-1][1]["act"]
    return {"r": r, "items": items, "sub": sub, "lineas": lineas, "nota": f"De la que más paga a la que menos: {num(dif)} {r['unidad']}"}


def ranking(datos, hoy, clave, tipo="barras", titulo=None):
    x = ranking_items(datos, hoy, clave)
    if not x:
        return None
    t = titulo or f"{n_(clave)}: ¿dónde se paga más?"
    if tipo == "podio":
        if len(x["items"]) < 3:
            tipo = "barras"
        else:
            return [{"tipo": "podio", "dur": 8, "titulo": t, "sub": x["sub"], "items": x["items"][:3], "nota": x["nota"]}], x["lineas"]
    return [{"tipo": tipo, "dur": 8, "titulo": t, "sub": x["sub"], "items": x["items"], "nota": x["nota"]}], x["lineas"]


def semana(datos, hoy, tipo="notas"):
    import reels30
    s = reels30.resumen_semana(datos, hoy)
    if not s:
        return None
    esc, lineas = s
    return [{**esc[0], "tipo": tipo, "items": esc[0]["items"][:6]}], lineas


def evolucion(datos, hoy, clave):
    import reels30
    s = reels30.serie(datos, clave, hoy)
    if not s or len(s[2]) < 4:
        return None
    nombre, u, pts = s
    v0, v1 = pts[0][1], pts[-1][1]
    esc = [{"tipo": "curva", "dur": 7, "titulo": f"{n_(clave)} en {nombre}", "sub": f"Últimas 8 semanas · {u}",
            "series": [{"nombre": n_(clave), "valores": [v for _, v in pts], "inicio": num(v0), "fin": f"{num(v1)} {u}", "color": "paja"}]}]
    return esc, [f"{n_(clave)} en {nombre}, del {corto(pts[0][0])} al {corto(pts[-1][0])}: {num(v0)} → {num(v1)} {u} "
                 f"({redes.signo((v1 - v0) / v0 * 100, 1)} %)."]


def camion(datos, hoy, tipo="dato"):
    r = redes.ranking(datos, "trigo", hoy)
    if not r or r["unidad"] != "€/t":
        return None
    (la, pa), (lb, pb) = r["filas"][0], r["filas"][-1]
    dif = (pa["act"] - pb["act"]) * 25
    lineas = [f"• {nombre_corto(la)}: 25 t × {num(pa['act'])} €/t = {num(pa['act'] * 25, 0)} €",
              f"• {nombre_corto(lb)}: 25 t × {num(pb['act'])} €/t = {num(pb['act'] * 25, 0)} €",
              "", "Cálculo con el precio publicado por cada lonja; no incluye portes ni calidad."]
    if tipo == "marcador":
        return [{"tipo": "marcador", "dur": 7, "titulo": "Un camión de 25 t de trigo", "sub": f"Diferencia entre {nombre_corto(la)} y {nombre_corto(lb)}",
                 "texto": num(dif, 0), "unidad": "euros por camión", "nota": f"{num(pa['act'])} €/t frente a {num(pb['act'])} €/t. Sin portes ni calidad."}], lineas
    return [{"tipo": "dato", "dur": 7, "titulo": "Un camión de 25 t de trigo", "valor": round(dif), "unidad": "euros de diferencia",
             "texto": f"Entre {nombre_corto(la)} ({num(pa['act'])} €/t) y {nombre_corto(lb)} ({num(pb['act'])} €/t). Sin portes ni calidad."}], lineas


def calendario(datos, tipo="pizarra"):
    import reels30
    c = reels30.calendario(datos)
    if not c:
        return None
    esc, lineas = c
    items = [{"etiqueta": it["titulo"], "texto": it["texto"].split(" (")[0].replace("Lonja de ", "").replace("Mercado de ", "")[:22]} for it in esc[0]["items"]][:8]
    if tipo == "pizarra":
        return [{"tipo": "pizarra", "dur": 9, "titulo": "¿Qué lonja cotiza cada día?", "sub": "Castilla y León", "items": items}], lineas
    return esc, lineas


# ---------- Europa y mundo (data/mundo.json) ----------

def europa(hoy, prod="trigo-pienso", tipo="barras"):
    m = _leer("mundo.json") or {}
    eu = m.get("europa") or {}
    p = next((x for x in eu.get("productos", []) if x["id"] == prod), None)
    if not p or len(p.get("paises", [])) < 4:
        return None
    paises = sorted(p["paises"], key=lambda x: -x["precio"])
    top = paises[:5]
    es = next((x for x in paises if x["cod"] == "ES"), None)
    if es and es not in top:
        top = paises[:4] + [es]
    sem = eu.get("semana", {})
    CORTO = {"Países Bajos": "P. Bajos", "República Checa": "Chequia", "Luxemburgo": "Luxemb."}
    items = [{"etiqueta": CORTO.get(x["pais"], x["pais"])[:10], "valor": x["precio"], "texto": num(x["precio"], 0), "destacar": x["cod"] == "ES"} for x in top]
    pos = paises.index(es) + 1 if es else None
    titulo = f"{p['nombre']}: España frente a Europa"
    sub = f"€/t · media por país · semana del {corto(sem.get('ini', ''))} al {corto(sem.get('fin', ''))}" if sem else "€/t · media por país"
    nota = f"España, {pos}.ª de {len(paises)} países" if pos else ""
    lineas = [f"• {x['pais']}: {num(x['precio'])} €/t" for x in top]
    lineas += ["", nota + "." if nota else "", "Fuente: Comisión Europea (precios semanales de cereales que notifica cada país)."]
    return [{"tipo": tipo, "dur": 8, "titulo": titulo, "sub": sub, "items": items, "nota": nota}], [x for x in lineas if x is not None]


def mundo(hoy, cultivo="trigo", tipo="dato"):
    m = _leer("mundo.json") or {}
    w = m.get("wasde") or {}
    c = next((x for x in w.get("cultivos", []) if x["id"] == cultivo), None)
    if not c:
        return None
    f = next((x for x in c["filas"] if x["zona"] == "Mundo"), None)
    if not f or not f.get("prod"):
        return None
    dif = f["prod"] - (f.get("prod_ant") or f["prod"])
    txt = (f"{redes.signo(dif, 1)} millones de t frente al informe anterior." if abs(dif) >= 0.05 else "Igual que en el informe anterior.")
    lineas = [f"Cosecha mundial de {c['nombre'].lower()} {c['campana']}: {num(f['prod'], 1)} millones de toneladas ({txt.rstrip('.').lower()}).",
              f"Existencias finales: {num(f['stocks'], 1)} millones de t.", "", f"Fuente: USDA, informe WASDE de {w.get('mes', '')}."]
    if tipo == "marcador":
        return [{"tipo": "marcador", "dur": 7, "titulo": f"{c['nombre']}: la cosecha del mundo", "sub": f"Campaña {c['campana']} · USDA (WASDE)",
                 "texto": num(f["prod"], 0), "unidad": "millones de toneladas", "nota": txt}], lineas
    return [{"tipo": "dato", "dur": 7, "titulo": f"{c['nombre']}: la cosecha del mundo", "valor": round(f["prod"], 1), "decimales": 1,
             "unidad": "millones de toneladas", "texto": f"Campaña {c['campana']}, según el USDA. {txt}"}], lineas


# ---------- gasóleo (data/gasoleo.json) ----------

def gasoleo(tipo="pizarra"):
    import reels30
    g = reels30.gas_provincias()
    if not g:
        return None
    esc, lineas = g
    items = [{**it, "texto": it["texto"] + " €"} for it in esc[0]["items"]]
    if tipo == "camino":
        items = items[:3] + items[-2:]
    return [{**esc[0], "tipo": tipo, "items": items, "titulo": "Gasóleo B: ¿dónde está más barato?" if tipo != "barras" else esc[0]["titulo"]}], lineas


def gasoleo_marcador():
    import semana as sem
    g = sem.datos_gasoleo(_leer("gasoleo.json"))
    if not g or not g.get("cyl"):
        return None
    p0, p1 = g["provincias"][0], g["provincias"][-1]
    return [{"tipo": "marcador", "dur": 7, "titulo": "El gasóleo B, hoy", "sub": f"Media de Castilla y León · {corto(g['fecha'][:10])}",
             "texto": num(g["cyl"], 3), "unidad": "€ por litro", "nota": f"Más barato: {p0['nombre']} ({num(p0['media'], 3)} €/l). Más caro: {p1['nombre']} ({num(p1['media'], 3)} €/l)."}], \
        [f"Media de Castilla y León: {num(g['cyl'], 3)} €/l.", f"Más barato: {p0['nombre']}, {num(p0['media'], 3)} €/l.",
         f"Más caro: {p1['nombre']}, {num(p1['media'], 3)} €/l.", "", "Precios del Ministerio para la Transición Ecológica."]


# ---------- plazos (data/plazos.json) ----------

def plazos(hoy, tipo="pizarra"):
    pl = (_leer("plazos.json") or {}).get("plazos", [])
    vivos = sorted((p for p in pl if p["fin"] >= hoy.isoformat() and p["inicio"] <= (hoy + timedelta(days=60)).isoformat()), key=lambda p: p["fin"])[:6]
    if len(vivos) < 2:
        return None
    items = [{"etiqueta": p["titulo"].replace("Seguro de ", "").replace("Seguros de ", "").split(" (")[0][:26],
              "texto": f"hasta {corto(p['fin'])}", "destacar": i == 0} for i, p in enumerate(vivos)]
    lineas = [f"• {p['titulo']}: hasta el {corto(p['fin'])} de {p['fin'][:4]}" + ("" if p.get("confirmado", True) else " (fecha prevista)") for p in vivos]
    return [{"tipo": tipo, "dur": 9, "titulo": "Plazos que cierran pronto", "sub": "Campo › Plazos, en la app", "items": items,
             "nota": "Confirma siempre la fecha con tu mediador o tu oficina."}], lineas + ["", "Fuentes oficiales en la app (BOE, Agroseguro, Junta)."]


# ---------- consejos fijos (de las guías de la app, guias.js) ----------

CONSEJOS = {
    "cuaderno": ("Cuaderno digital: lo que cambia en 2027", [
        {"titulo": "Desde el 1 de enero de 2027", "texto": "Los tratamientos fitosanitarios se apuntan en formato electrónico. En 2026 todavía vale el papel."},
        {"titulo": "El abonado, desde 2026", "texto": "Cada aporte de abono o materia orgánica se apunta como mucho un mes después, en papel o en digital."},
        {"titulo": "Hay uno gratis", "texto": "El Ministerio ofrece el «CUE público» sin coste. Pregunta también en tu cooperativa."}],
        "Ministerio de Agricultura y BOE (RD 34/2025 y RD 934/2025)"),
    "seguros": ("Seguros agrarios: lo básico", [
        {"titulo": "Te pagan parte", "texto": "El Estado (ENESA) y la Junta subvencionan parte de la prima. Se descuenta en la propia póliza."},
        {"titulo": "Si hay un siniestro", "texto": "Manda la declaración a Agroseguro antes de 7 días desde que lo conoces."},
        {"titulo": "Cada seguro, su plazo", "texto": "Los tienes en la app, en Campo › Plazos. Y el bot de Telegram te avisa."}],
        "ENESA y Agroseguro"),
    "siex": ("SIEX, REA y código SIEX", [
        {"titulo": "SIEX", "texto": "El sistema del Ministerio que junta los datos de tu explotación (PAC, ganadería, fitosanitarios…)."},
        {"titulo": "Adiós al REGEPA", "texto": "El antiguo código REGEPA ahora es el código SIEX de la explotación."},
        {"titulo": "Sin obligaciones nuevas", "texto": "Según el Ministerio, ordena en digital lo que ya existía."}],
        "BOE (RD 1054/2022) y Ministerio de Agricultura"),
    "negociar": ("La lonja no es lo que cobras", [
        {"titulo": "Calidad", "texto": "Peso específico, humedad, proteína… cambian el precio final."},
        {"titulo": "Portes y pago", "texto": "Quién lleva el grano, hasta dónde, y si pagan al contado o a plazo."},
        {"titulo": "Tu referencia", "texto": "Usa el precio de la lonja para negociar con datos, no como precio cerrado."}],
        ""),
    "unidades": ("€/t, €/kg vivo y €/kg canal", [
        {"titulo": "€/t", "texto": "Cereales y oleaginosas: por tonelada (1.000 kg)."},
        {"titulo": "€/kg vivo", "texto": "Ganado en vivo: por cada kilo que pesa el animal."},
        {"titulo": "€/kg canal", "texto": "Tras el sacrificio. Por eso es más alto que en vivo: compara siempre la misma unidad."}],
        ""),
    "leer": ("Cómo leer una lonja", [
        {"titulo": "Sube o baja", "texto": "Siempre frente a la sesión anterior de esa misma lonja."},
        {"titulo": "Repite", "texto": "El mismo precio que la semana pasada."},
        {"titulo": "s/c", "texto": "Sin cotización: no hubo acuerdo de precio para ese producto, o no hubo operaciones."}],
        ""),
    "avisos": ("Que la lonja te avise", [
        {"titulo": "Abre el robot", "texto": "Busca @lonjascyl_bot en Telegram y pulsa Iniciar."},
        {"titulo": "Escribe tu aviso", "texto": "Por ejemplo: «aviso trigo salamanca más de 240»."},
        {"titulo": "Y te escribe solo", "texto": "Cuando la lonja pase de ese precio, te llega el mensaje. Gratis."}],
        ""),
    "tratar": ("¿Hoy se puede tratar?", [
        {"titulo": "Mira el semáforo", "texto": "En la app, Campo › Tiempo: viento, lluvia, temperatura y delta T por horas."},
        {"titulo": "O que te avise", "texto": "Escribe al bot «avísame para tratar en» y el nombre de tu pueblo."},
        {"titulo": "Siempre la etiqueta", "texto": "Manda lo que diga la etiqueta del producto y tu asesor."}],
        ""),
    "errores": ("Tres errores al vender el cereal", [
        {"titulo": "Mirar una sola lonja", "texto": "Cada lonja cotiza su día y su zona. Mira varias antes de cerrar el trato."},
        {"titulo": "Olvidar los portes", "texto": "Un precio más alto lejos de casa puede quedarse en nada con el transporte."},
        {"titulo": "Comparar cosas distintas", "texto": "Trigo pienso no es trigo panificable. Y la tonelada no es el quintal."}],
        ""),
    "precios9": ("Mismo trigo, distinto precio", [
        {"titulo": "Cada lonja, su día", "texto": "Unas cotizan el lunes y otras a mitad de semana. El mercado se mueve entre medias."},
        {"titulo": "Cada lonja, su zona", "texto": "El precio recoge lo que se compra y se vende en esa comarca."},
        {"titulo": "Dónde se entrega", "texto": "No es lo mismo en almacén que en origen o puesto en destino."}],
        ""),
}


# ---------- historias del paisano (ficción, con el dato real de las lonjas al final) ----------
# Las personas son inventadas y se dice. Nunca llevan cifras: el precio sale de los datos del día en la escena siguiente.
HISTORIAS = {
    "comprador": ("La llamada del comprador", "ranking:trigo", [
        {"titulo": "El comprador", "texto": "«Te pago el trigo a lo que marca la lonja de aquí. ¿Cerramos?»"},
        {"titulo": "El paisano", "texto": "«Dame cinco minutos.» Y abre la app en el móvil."},
        {"titulo": "El paisano", "texto": "«Otra lonja paga más esta semana. Con ese dato hablamos.»"},
        {"titulo": "La moraleja", "texto": "No es vender más tarde. Es vender sabiendo."}]),
    "whatsapp": ("El grupo de WhatsApp del pueblo", "semana", [
        {"titulo": "El primo", "texto": "«En el grupo dicen que la cebada ha subido un montón.»"},
        {"titulo": "El vecino", "texto": "«Pues a mí me han dicho que ha bajado.»"},
        {"titulo": "El paisano", "texto": "«Yo miro lo que publica cada lonja. Y lo mando al grupo.»"},
        {"titulo": "Tu turno", "texto": "Manda esto al grupo de tu pueblo."}]),
    "vuelve": ("El comprador vuelve a llamar", "camion", [
        {"titulo": "El comprador", "texto": "«¿Lo has pensado?»"},
        {"titulo": "El paisano", "texto": "«Sí. Y lo he hecho en euros: un camión entero.»"},
        {"titulo": "El paisano", "texto": "«La diferencia entre lonjas, por 25 toneladas.»"}]),
    "navidad": ("La cena de Nochebuena", "ranking:lechazo", [
        {"titulo": "El cuñado", "texto": "«¿Y el lechazo de esta noche a cuánto ha salido?»"},
        {"titulo": "El paisano", "texto": "«Depende de la lonja. Te lo enseño.»"},
        {"titulo": "Feliz Navidad", "texto": "Y que nadie se pelee por los precios."}]),
    "2027": ("Propósito de año nuevo", "ranking:cebada", [
        {"titulo": "El paisano", "texto": "«Este año no vendo sin mirar dos lonjas.»"},
        {"titulo": "El vecino", "texto": "«¿Y lo del cuaderno digital?»"},
        {"titulo": "El paisano", "texto": "«Desde el 1 de enero, los tratamientos en digital. Hay uno gratis del Ministerio.»"}]),
}
AVISO_FICCION = "Historia inventada: las personas no existen. Los precios son los reales de las lonjas."


def historia(clave: str, datos, hoy, tres: bool = False):
    if clave not in HISTORIAS:
        return None
    titulo, tema_dato, items = HISTORIAS[clave]
    escena = {"tipo": "tarjetas" if tres else "consejo", "dur": 4 * len(items), "titulo": titulo, "items": items}
    if tres:
        escena["sub"] = "Historia inventada"
    tipo_dato = ("flechas" if tres else "notas") if tema_dato == "semana" else ("marcador" if tres else "dato") if tema_dato == "camion" else "barras"
    d = generar(tema_dato, datos, hoy, tipo=tipo_dato)
    if not d:
        return None                                   # sin el dato real, la historia no se cuenta
    lineas = [f"• {it['titulo']}: {it['texto']}" for it in items] + ["", *d[1], "", AVISO_FICCION]
    return [escena, *d[0]], lineas


# ---------- juegos y miradas atrás (siempre con los datos de la app) ----------

def adivina(datos, hoy, clave, tres: bool = False):
    """Pregunta por el precio de la lonja que más paga y lo descubre (cifra que cuenta o fichas que giran)."""
    x = ranking_items(datos, hoy, clave)
    if not x:
        return None
    (l, p) = x["r"]["filas"][0]
    dec = 0 if p["act"] >= 100 else 2
    art = "la" if clave in ("cebada", "avena", "colza") else "el"
    titulo = f"¿A cuánto se pagó {art} {NOMBRES.get(clave, clave).lower()} en {nombre_corto(l)}?"
    if tres:
        esc = {"tipo": "marcador", "dur": 7, "titulo": titulo, "sub": f"Sesión del {corto(l['fecha'])}", "texto": num(p["act"], dec),
               "unidad": p["unidad"], "nota": "¿Acertaste? Dilo en los comentarios."}
    else:
        esc = {"tipo": "dato", "dur": 7, "titulo": titulo, "valor": p["act"], "decimales": dec, "unidad": p["unidad"],
               "texto": f"Sesión del {corto(l['fecha'])}. ¿Acertaste? Dilo en los comentarios."}
    resto = ranking(datos, hoy, clave, tipo="barras", titulo=f"{n_(clave)}: el resto de lonjas")
    return [esc, *(resto[0] if resto else [])], [f"{n_(clave)} en {nombre_corto(l)}: {num(p['act'], dec)} {p['unidad']} ({corto(l['fecha'])}).", "", *x["lineas"]]


def tarde(datos, hoy, clave, tres: bool = False):
    """Diferencia entre la mejor y la peor semana de las últimas 8 en una lonja, en euros por un camión de 25 t."""
    import reels30
    s = reels30.serie(datos, clave, hoy)
    if not s or len(s[2]) < 4 or s[1] != "€/t":
        return None
    nombre, u, pts = s
    (fa, va), (fb, vb) = max(pts, key=lambda x: x[1]), min(pts, key=lambda x: x[1])
    if va - vb < 1:
        return None
    dif = (va - vb) * 25
    curva = {"tipo": "curva", "dur": 7, "titulo": f"{n_(clave)} en {nombre}", "sub": f"Últimas 8 semanas · {u}",
             "series": [{"nombre": n_(clave), "valores": [v for _, v in pts], "inicio": num(pts[0][1]), "fin": f"{num(pts[-1][1])} {u}", "color": "paja"}]}
    t = f"Vender en la peor semana ({corto(fb)}, {num(vb)} €/t) y no en la mejor ({corto(fa)}, {num(va)} €/t)"
    if tres:
        dato = {"tipo": "marcador", "dur": 7, "titulo": "Lo que cuesta elegir mal la semana", "sub": f"Un camión de 25 t en {nombre}",
                "texto": num(dif, 0), "unidad": "euros", "nota": f"{num(vb)} frente a {num(va)} €/t. Sin portes ni calidad."}
    else:
        dato = {"tipo": "dato", "dur": 7, "titulo": "Lo que cuesta elegir mal la semana", "valor": round(dif), "unidad": "€ en un camión de 25 t",
                "texto": t + ". Sin portes ni calidad."}
    return [curva, dato], [f"{n_(clave)} en {nombre}, últimas 8 semanas:", f"• Mejor semana: {corto(fa)}, {num(va)} €/t.",
                           f"• Peor semana: {corto(fb)}, {num(vb)} €/t.", f"• En un camión de 25 t: {num(dif, 0)} € de diferencia.", "",
                           "Cálculo con los precios publicados por la lonja; no incluye portes ni calidad."]


def desde_agosto(datos, hoy, clave):
    """La campaña desde el final de agosto (todo el historial de la app) en una curva."""
    import reels30
    s = reels30.serie(datos, clave, hoy, semanas=26)
    if not s or len(s[2]) < 6:
        return None
    nombre, u, pts = s
    (fa, va), (fb, vb) = max(pts, key=lambda x: x[1]), min(pts, key=lambda x: x[1])
    esc = [{"tipo": "curva", "dur": 9, "titulo": f"{n_(clave)} en {nombre}, desde {corto(pts[0][0])}", "sub": f"{u} · máximo {num(va)} ({corto(fa)}), mínimo {num(vb)} ({corto(fb)})",
            "series": [{"nombre": n_(clave), "valores": [v for _, v in pts], "inicio": num(pts[0][1]), "fin": f"{num(pts[-1][1])} {u}", "color": "paja"}]}]
    return esc, [f"{n_(clave)} en {nombre}, del {corto(pts[0][0])} al {corto(pts[-1][0])}: {num(pts[0][1])} → {num(pts[-1][1])} {u}.",
                 f"• Máximo: {num(va)} {u} ({corto(fa)}).", f"• Mínimo: {num(vb)} {u} ({corto(fb)})."]


def consejo(clave: str, tipo="consejo"):
    titulo, items, fuente = CONSEJOS[clave]
    lineas = [f"• {it['titulo']}: {it['texto']}" for it in items] + (["", f"Fuente: {fuente}."] if fuente else [])
    return [{"tipo": tipo, "dur": 4.5 * len(items), "titulo": titulo, "items": items}], lineas


def generar(tema: str, datos: dict, hoy: date, tipo: str | None = None):
    """tema = «ranking:trigo», «semana», «europa:maiz», «mundo:trigo», «gasoleo», «plazos», «calendario»,
    «camion», «evolucion:cebada», «consejo:cuaderno»… → (escenas, líneas) o None."""
    clase, _, arg = tema.partition(":")
    kw = {"tipo": tipo} if tipo else {}
    if clase == "ranking":
        return ranking(datos, hoy, arg, **kw)
    if clase == "semana":
        return semana(datos, hoy, **kw)
    if clase == "evolucion":
        return evolucion(datos, hoy, arg)
    if clase == "camion":
        return camion(datos, hoy, **kw)
    if clase == "calendario":
        return calendario(datos, **kw)
    if clase == "europa":
        return europa(hoy, arg or "trigo-pienso", **kw)
    if clase == "mundo":
        return mundo(hoy, arg or "trigo", **kw)
    if clase == "gasoleo":
        return gasoleo(**kw)
    if clase == "gasoleo-marcador":
        return gasoleo_marcador()
    if clase == "plazos":
        return plazos(hoy, **kw)
    if clase == "consejo":
        return consejo(arg, **kw) if arg in CONSEJOS else None
    tres = tipo in ("tarjetas", "marcador", "flechas", "podio")
    if clase == "historia":
        return historia(arg, datos, hoy, tres=tres)
    if clase == "adivina":
        return adivina(datos, hoy, arg, tres=tres)
    if clase == "tarde":
        return tarde(datos, hoy, arg, tres=tres)
    if clase == "agosto":
        return desde_agosto(datos, hoy, arg)
    raise ValueError(f"Tema desconocido: {tema}")
