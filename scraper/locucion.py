"""Locución de los reels de la campaña (2D y 3D): un texto corto, hablado, hecho con las mismas escenas que se ven.

  guion(escenas, gancho) → texto para la voz (Kokoro em_santa; Piper de respaldo, redes.voz)

Lo que se oye sale de las escenas (datos reales del día, consejos de las guías, historias marcadas como ficción): nunca se
añade una cifra que no esté en pantalla. Las unidades y abreviaturas se escriben como se dicen («euros la tonelada»).
"""
from __future__ import annotations

import re

MESES = {"ene": "enero", "feb": "febrero", "mar": "marzo", "abr": "abril", "may": "mayo", "jun": "junio", "jul": "julio",
         "ago": "agosto", "sep": "septiembre", "oct": "octubre", "nov": "noviembre", "dic": "diciembre"}
UNIDADES = [("€/kg vivo", "euros el kilo vivo"), ("€/kg canal", "euros el kilo canal"), ("€/100 kg", "euros los cien kilos"),
            ("€/kg", "euros el kilo"), ("€/t", "euros la tonelada"), ("€/l", "euros el litro"), ("€/ud", "euros la unidad"),
            ("€ por litro", "euros el litro"), ("€", "euros")]
ORDINALES = ["", "primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima", "octava", "novena", "décima", "undécima",
             "duodécima", "decimotercera", "decimocuarta", "decimoquinta", "decimosexta", "decimoséptima", "decimoctava",
             "decimonovena", "vigésima"]
CIERRE = "Todos los precios, gratis, en Lonjas Castilla y León."
MAX_FRASES = 9


def decir(texto: str) -> str:
    """Pasa abreviaturas, unidades, signos y fechas a palabras."""
    t = str(texto or "")
    t = t.replace("«", "").replace("»", "").replace("—", ", ").replace("·", ",").replace("→", "a").replace("…", ",")
    t = re.sub(r"\bs/c\b", "sin cotización", t)
    t = re.sub(r"\b(\d{1,2})\.ª", lambda m: ORDINALES[int(m.group(1))] if int(m.group(1)) < len(ORDINALES) else m.group(0), t)
    t = t.replace("el USDA", "USDA").replace("USDA", "el Departamento de Agricultura de Estados Unidos").replace("WASDE", "")
    t = t.replace("(", ", ").replace(")", "").replace(",)", "")
    t = re.sub(r"\b(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\b", lambda m: f"{m.group(1)} de {MESES[m.group(2)]}", t)
    for a, b in UNIDADES:
        t = t.replace(a, b)
    t = re.sub(r"(?<![\w])\+\s?(\d)", r"más \1", t)
    t = re.sub(r"(?<![\w])[−-]\s?(\d)", r"menos \1", t)
    t = re.sub(r"(\d) %", r"\1 por ciento", t)
    t = re.sub(r"\b(\d+) t\b", r"\1 toneladas", t).replace(" de t ", " de toneladas ")
    t = re.sub(r"\s+", " ", t).replace(" ,", ",").replace(",,", ",").replace(", .", ".").strip()
    return t


def _frase(t: str) -> str:
    t = decir(t).strip().rstrip(".:;, ")
    if not t:
        return ""
    return t[0].upper() + t[1:] + ("" if t.endswith(("?", "!")) else ".")


def _unidad(e: dict) -> str:
    sub = str(e.get("sub") or "")
    u = sub.split("·")[0].strip()
    return u if u.startswith("€") else ""


def _escena(e: dict) -> list[str]:
    tipo, titulo = e.get("tipo"), e.get("titulo", "")
    if tipo in ("portada", "cierre"):
        return []
    datos = tipo in ("barras", "podio", "camino", "pizarra", "curva", "flechas", "notas")
    out = [_frase(titulo)] if titulo and not (datos and _con_gancho) and tipo != "curva" else []
    items = e.get("items") or []
    if tipo == "mesa" and e.get("sub"):                    # la mesa del bar: el título y lo que se discute
        out.append(_frase(e["sub"]))
    if tipo in ("consejo", "tarjetas", "movil"):
        for it in items[:4]:
            quien, dice = it.get("titulo", ""), it.get("texto", "")
            out.append(_frase(f"{quien}: {dice}" if quien and not quien.startswith(("La moraleja", "Tu turno", "Feliz")) else dice))
    elif tipo in ("barras", "podio", "camino", "pizarra") and items:
        u = _unidad(e)
        con_valor = [it for it in items if it.get("texto")]
        if con_valor and u:
            a = con_valor[0]
            out.append(_frase(f"{a['etiqueta']}, {a['texto']} {u}"))
            resto = [f"{it['etiqueta']}, {it['texto']}" for it in con_valor[1:3]]
            if resto:
                out.append(_frase("Después, " + " y ".join(resto)))
        else:
            out += [_frase(f"{it.get('etiqueta', '')}: {it.get('texto', '')}") for it in items[:3]]
        if e.get("nota"):
            out.append(_frase(e["nota"]))
    elif tipo in ("flechas", "notas"):
        out += [_frase(f"{it.get('etiqueta', '')}: {str(it.get('texto', '')).replace(' · ', ' en ')}") for it in items[:3]]
    elif tipo == "dato":
        v = e.get("valor")
        if v is not None:
            dec = e.get("decimales", 0)
            cifra = f"{v:,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")
            out.append(_frase(f"{cifra} {e.get('unidad', '')}"))
        if e.get("texto"):
            out.append(_frase(e["texto"]))
    elif tipo == "marcador":
        out.append(_frase(f"{e.get('texto', '')} {e.get('unidad', '').lower()}"))
        if e.get("nota"):
            out.append(_frase(e["nota"]))
    elif tipo == "curva":
        for s in (e.get("series") or [])[:2]:
            out.append(_frase(f"{titulo or s.get('nombre', '')}: de {s.get('inicio', '')} a {s.get('fin', '')}"))
    return [x for x in out if x]


_con_gancho = False


def guion(escenas: list[dict], gancho: str = "", ficcion: bool = False, maximo: int = MAX_FRASES,
          aviso: str = "Una historia inventada, con precios de verdad.", cierre: str = "") -> str:
    global _con_gancho
    _con_gancho = bool(gancho)
    frases = [_frase(gancho)] if gancho else []
    if ficcion:
        frases.append(aviso)
    for e in escenas:
        for f in _escena(e):
            if f not in frases:
                frases.append(f)
    frases = frases[:maximo]
    frases.append(cierre or CIERRE)
    return " ".join(frases)
