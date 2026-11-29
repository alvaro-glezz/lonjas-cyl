"""Normativa agraria de Castilla y León: disposiciones del BOCYL (datos abiertos de la Junta, CSV diario, CC BY 4.0)
y del BOE (API de datos abiertos, sumario diario en JSON) que tocan al campo de CyL.

  python scraper/normativa.py                actualiza data/normativa.json (últimos 90 días)
  python scraper/normativa.py --muestra      lee las fuentes y enseña su formato (para comprobarlo desde GitHub)
"""
from __future__ import annotations

import csv
import io
import json
import sys
from datetime import date, timedelta

BOCYL_CSV = "https://datosabiertos.jcyl.es/web/jcyl/risp/es/sector-publico/bocyl/1284948181134.csv"
BOE_API = "https://www.boe.es/datosabiertos/api/boe/sumario/{fecha}"
CABECERAS = {"User-Agent": "AppLonjasCyL/1.0 (+https://lonjas-cyl-khaki.vercel.app/)"}


def bajar(url: str, **kw):
    """GET normal; si el servidor no manda su certificado intermedio (le pasa a opendata.jcyl.es), se descarga de la
    dirección «CA Issuers» que trae el propio certificado y se verifica la conexión completa con él (nunca sin verificar)."""
    import requests
    try:
        return requests.get(url, headers={**CABECERAS, **kw.pop("headers", {})}, timeout=60, **kw)
    except requests.exceptions.SSLError as e:
        if "unable to get local issuer" not in str(e):
            raise
        fallo = getattr(e, "request", None)
        return requests.get(url, headers={**CABECERAS, **kw.pop("headers", {})}, timeout=60,
                            verify=_bundle_con_intermedio(fallo.url if fallo is not None else url), **kw)


_BUNDLES: dict[str, str] = {}


def _bundle_con_intermedio(url: str) -> str:
    import ssl
    import tempfile
    from urllib.parse import urlsplit

    import certifi
    import requests
    from cryptography import x509
    from cryptography.hazmat.primitives.serialization import Encoding
    from cryptography.x509.oid import AuthorityInformationAccessOID, ExtensionOID
    host = urlsplit(url).hostname
    if host in _BUNDLES:
        return _BUNDLES[host]
    pem, extra = ssl.get_server_certificate((host, 443)), []
    cert = x509.load_pem_x509_certificate(pem.encode())
    for _ in range(3):                                         # sube por la cadena hasta llegar a una raíz conocida
        try:
            aia = cert.extensions.get_extension_for_oid(ExtensionOID.AUTHORITY_INFORMATION_ACCESS).value
        except x509.ExtensionNotFound:
            break
        urls = [d.access_location.value for d in aia if d.access_method == AuthorityInformationAccessOID.CA_ISSUERS]
        if not urls:
            break
        der = requests.get(urls[0], timeout=30).content
        from cryptography.hazmat.primitives.serialization import pkcs7
        for cargar in (lambda b: [x509.load_der_x509_certificate(b)], lambda b: [x509.load_pem_x509_certificate(b)],
                       pkcs7.load_der_pkcs7_certificates, pkcs7.load_pem_pkcs7_certificates):
            try:
                lote = cargar(der)
                break
            except ValueError:
                lote = []
        if not lote:
            break
        extra += [c.public_bytes(Encoding.PEM).decode() for c in lote]
        cert = lote[-1]
        if cert.issuer == cert.subject:
            break
    f = tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False)
    f.write(open(certifi.where(), encoding="utf-8").read() + "\n" + "\n".join(extra))
    f.close()
    print(f"[normativa] {host}: añadido(s) {len(extra)} certificado(s) intermedio(s) de su emisor")
    _BUNDLES[host] = f.name
    return f.name


RAIZ = __import__("pathlib").Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "data" / "normativa.json"
DIAS = 90                     # lo que se guarda
DIAS_BOE_NUEVO = 7            # cada día se vuelven a mirar los últimos sumarios del BOE (por si salió un extraordinario)
MAX = 300

# Temas, por orden: la primera regla que casa con el título decide. Sin acentos y en minúsculas.
TEMAS = [
    ("Seguros agrarios", r"seguros? agrari|plan de seguros|enesa|agroseguro"),
    ("Ayudas y PAC", r"\bpac\b|politica agricola comun|ayudas? directas|pago basico|ayuda basica|ecorregim|solicitud unica|feaga|feader|"
                     r"intervencion sectorial|pago unico|jovenes agricultores|incorporacion de jovenes|ayudas? .*agricult|ayudas? .*ganad|"
                     r"subvencion.*(agrari|ganader|agricol|explotacion)"),
    ("Ganadería y sanidad animal", r"ganad|sanidad animal|lengua azul|tuberculosis bovina|brucelosis|enfermedad hemorragica|dermatosis nodular|"
                                   r"gripe aviar|influenza aviar|peste porcina|bienestar animal|porcino|bovino|ovino|caprino|explotaciones ganaderas|"
                                   r"identificacion animal|trashumancia|pastos"),
    ("Fitosanitarios y sanidad vegetal", r"fitosanitari|sanidad vegetal|plaga|xylella|langosta|topillo|cuaderno de explotacion|siex"),
    ("Regadío y agua", r"modernizacion de regadio|regadios?\b.*(ayuda|plan|obras de interes)|comunidades? de regantes|regadio social"),
    ("Concentración parcelaria", r"concentracion parcelaria|reemplazo"),
    ("Desarrollo rural", r"desarrollo rural|leader|grupos de accion local|zonas rurales"),
    ("Industria y mercados agrarios", r"lonja|mercados? de productos agrarios|cooperativa|industria agroalimentaria|denominacion de origen|"
                                     r"indicacion geografica|calidad diferenciada|vino|cereal|leche|lacteo|remolacha|patata"),
]
AGRARIO = r"agrari|agricol|agricult|ganad|rural|explotacion|cultivo|cosecha|forestal|montes? |regadio|fitosanit|veterinar|pecuari|semilla|abono|fertiliz"
EXCLUIR = r"oposicion|concurso de traslados|nombramiento|nombra |cese |proceso selectivo|bolsa de empleo|plazas? de personal|pesca maritima|" \
          r"buques?|caladero|acuicultura marina|flota pesquera|puertos? pesquer|recursos pesqueros|impacto ambiental|informe ambiental|" \
          r"autorizacion ambiental|cambio de titularidad|vias? pecuarias?|suelo rustico|sondeo|catalogacion|utilidad publica|recurso interpuesto|universidad|agregacion de parcelas|" \
          r"correccion de errores|confederacion hidrografica|emplazamiento|recurso contencioso|actas previas|expropiacion|" \
          r"relacion de personas beneficiarias|decaen|convenio|adenda|icex|consorcio|aprobacion inicial|tramite de audiencia de|" \
          r"normas urbanisticas|estudio de detalle|evaluacion ambiental|plan de restauracion|explotacion minera|aprovechamiento cinegetico|coto"


def _norm(t: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")


def sigue_valido(it: dict) -> bool:
    """Vuelve a pasar el filtro a lo guardado en ejecuciones anteriores (por si el filtro ha cambiado)."""
    import re
    t = tema(it.get("titulo", ""))
    if not t:
        return False
    it["tema"] = t
    if t == "Otros asuntos agrarios":
        org, rango = _norm(it.get("organismo", "")), _norm(it.get("rango", ""))
        return bool(re.search(r"agricultura", org) and re.match(r"(ley|decreto|orden|real decreto)", rango or _norm(it["titulo"])))
    return True


def tema(titulo: str) -> str | None:
    import re
    t = _norm(titulo)
    if re.search(EXCLUIR, t):
        return None
    for nombre, patron in TEMAS:
        if re.search(patron, t):
            return nombre
    return "Otros asuntos agrarios" if re.search(AGRARIO, t) else None


def leer_bocyl(texto: str, desde: date) -> list[dict]:
    """Filas del CSV del BOCYL (separado por «#») desde una fecha: Consejería de Agricultura, Ganadería y Desarrollo Rural
    (salvo personal) y, de otras consejerías, solo lo que trata de agricultura o ganadería."""
    import re
    out = []
    lector = csv.reader(io.StringIO(texto), delimiter="#")
    cab = [_norm(c) for c in next(lector, [])]
    col = lambda nombre: next((i for i, c in enumerate(cab) if c.startswith(nombre)), None)
    i_f, i_sec, i_sub, i_org, i_rango, i_tit, i_html, i_pdf = (col(x) for x in (
        "fecha publicacion", "seccion", "subseccion", "organismo", "rango", "titulo", "enlace fichero html", "enlace fichero pdf"))
    if None in (i_f, i_org, i_tit):
        raise RuntimeError(f"El CSV del BOCYL ha cambiado de columnas: {cab}")
    for fila in lector:
        if len(fila) <= max(i_f, i_org, i_tit):
            continue
        try:
            d, m, a = (int(x) for x in fila[i_f].split("/"))
            f = date(a, m, d)
        except ValueError:
            continue
        if f < desde:
            continue
        sec = _norm(fila[i_sec]) if i_sec is not None else ""
        sub = _norm(fila[i_sub]) if i_sub is not None else ""
        if not sec.startswith("i. ") or not (sub.startswith("a.") or sub.startswith("c.")):
            continue                       # solo disposiciones generales y otras disposiciones de la Junta
        titulo, org = fila[i_tit].strip(), fila[i_org].strip()
        t = tema(titulo)
        es_agri = "agricultura" in _norm(org)
        rango = _norm(fila[i_rango]) if i_rango is not None else ""
        if t == "Otros asuntos agrarios" and not (es_agri and re.match(r"(ley|decreto|orden)", rango)
                                                  and re.search(r"ayuda|subvencion|convoca|regula|bases|establece|aprueba", _norm(titulo))):
            continue
        if not t:
            continue
        url = (fila[i_html] if i_html is not None and len(fila) > i_html else "") or (fila[i_pdf] if i_pdf is not None and len(fila) > i_pdf else "")
        out.append({"fecha": f.isoformat(), "boletin": "BOCYL", "titulo": titulo[:400], "organismo": org.title()[:120],
                    "rango": (fila[i_rango].strip().capitalize() if i_rango is not None else "")[:40],
                    "tema": t or "Otros asuntos agrarios", "url": url.replace("http://", "https://", 1)})
    return out


def _lista(x):
    return x if isinstance(x, list) else [x] if isinstance(x, dict) else []


def _items_boe(j: dict):
    """(sección, departamento, item) del sumario del BOE (API de datos abiertos: diario › seccion › departamento ›
    [epigrafe ›] item)."""
    sumario = (j.get("data") or {}).get("sumario") or {}
    for diario in _lista(sumario.get("diario")):
        for sec in _lista(diario.get("seccion")):
            for dep in _lista(sec.get("departamento")):
                items = _lista(dep.get("item")) + [it for ep in _lista(dep.get("epigrafe")) for it in _lista(ep.get("item"))]
                for it in items:
                    yield str(sec.get("nombre", "")), str(dep.get("nombre", "")), it


def leer_boe(j: dict, fecha: date) -> list[dict]:
    out = []
    for seccion, depto, it in _items_boe(j):
        s, d = _norm(seccion), _norm(depto)
        if not (s.startswith("i.") or s.startswith("iii.")):
            continue                       # disposiciones generales y otras disposiciones
        titulo = str(it.get("titulo", "")).strip()
        t = tema(titulo)
        es_mapa = "agricultura, pesca y alimentacion" in d
        if not t and not es_mapa:
            continue
        import re
        tn = _norm(titulo)
        if es_mapa and not t:
            if re.search(EXCLUIR, tn) or re.search(r"\bpesc|convenio|marino|marisq", tn):
                continue
            t = "Otros asuntos agrarios"
        if t == "Otros asuntos agrarios" and not (es_mapa and re.search(r"real decreto|^orden|^ley", tn)):
            continue                       # «otros»: solo normas del Ministerio de Agricultura
        if re.search(r"convenio|adenda", tn) and "castilla y leon" not in tn:
            continue
        pdf = it.get("url_pdf")
        url = it.get("url_html") or (pdf.get("texto", "") if isinstance(pdf, dict) else pdf) or ""
        out.append({"fecha": fecha.isoformat(), "boletin": "BOE", "titulo": titulo[:400], "organismo": depto.title()[:120],
                    "rango": "", "tema": t, "url": str(url)})
    return out


def actualizar(hoy: date | None = None) -> dict:
    hoy = hoy or date.today()
    desde = hoy - timedelta(days=DIAS)
    previo = json.loads(SALIDA.read_text(encoding="utf-8")) if SALIDA.is_file() else {"items": []}
    items = {it["url"] or it["titulo"]: it for it in previo.get("items", [])
             if it.get("fecha", "") >= desde.isoformat() and sigue_valido(it)}
    r = bajar(BOCYL_CSV)
    r.raise_for_status()
    bocyl = leer_bocyl(r.content.decode("cp1252", errors="replace"), desde)
    print(f"[normativa] BOCYL: {len(bocyl)} disposiciones agrarias desde {desde}")
    dias_boe = DIAS if not any(i["boletin"] == "BOE" for i in items.values()) else DIAS_BOE_NUEVO
    boe = []
    for k in range(dias_boe):
        f = hoy - timedelta(days=k)
        rb = bajar(BOE_API.format(fecha=f.strftime("%Y%m%d")), headers={"Accept": "application/json"})
        if rb.status_code == 404:
            continue                       # domingos y días sin BOE
        rb.raise_for_status()
        boe += leer_boe(rb.json(), f)
    print(f"[normativa] BOE: {len(boe)} disposiciones agrarias en {dias_boe} días")
    for it in bocyl + boe:
        items[it["url"] or it["titulo"]] = it
    lista = sorted(items.values(), key=lambda x: (x["fecha"], x["boletin"]), reverse=True)[:MAX]
    out = {"generado": hoy.isoformat(), "dias": DIAS,
           "fuentes": [{"nombre": "BOCYL · datos abiertos de la Junta de Castilla y León (CC BY 4.0)", "url": "https://datosabiertos.jcyl.es/"},
                       {"nombre": "BOE · API de datos abiertos", "url": "https://www.boe.es/datosabiertos/"}],
           "items": lista}
    SALIDA.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    from collections import Counter
    print(f"[normativa] guardadas {len(lista)}: {dict(Counter(i['tema'] for i in lista))}")
    return out


def muestra():
    r = bajar(BOCYL_CSV)
    print("BOCYL", r.status_code, r.headers.get("content-type"), len(r.content), "bytes")
    txt = r.content.decode("utf-8-sig", errors="replace")
    for i, linea in enumerate(txt.splitlines()[:4]):
        print("  ", i, linea[:600])
    print("   filas:", txt.count("\n"))
    d = date.today()
    for _ in range(4):
        rb = bajar(BOE_API.format(fecha=d.strftime("%Y%m%d")), headers={"Accept": "application/json"})
        print("BOE", d, rb.status_code, len(rb.content))
        if rb.ok:
            j = rb.json()
            print(json.dumps(j, ensure_ascii=False)[:1500])
            break
        d -= timedelta(days=1)


if __name__ == "__main__":
    if "--muestra" in sys.argv:
        muestra()
    else:
        actualizar()
